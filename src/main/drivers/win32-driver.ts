import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { EventEmitter } from 'node:events';
import { WIN32_WORKER_SCRIPT } from './win32-worker-script';
import type { DesktopDriver, DriverResult, RawUIControl } from './types';

interface PendingRequest {
  resolve: (value: DriverResult & { controls?: RawUIControl[] }) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class Win32DesktopDriver extends EventEmitter implements DesktopDriver {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingRequest>();
  private reqCounter = 0;
  private scriptDir: string;

  constructor(scriptDir?: string) {
    super();
    this.scriptDir = scriptDir || os.tmpdir();
  }

  private ensureScriptFile(): string {
    const hash = crypto.createHash('sha256').update(WIN32_WORKER_SCRIPT).digest('hex').slice(0, 12);
    const filePath = path.join(this.scriptDir, `aether-win32-worker-${hash}.ps1`);
    if (!fs.existsSync(filePath)) {
      fs.mkdirSync(this.scriptDir, { recursive: true });
      fs.writeFileSync(filePath, WIN32_WORKER_SCRIPT, 'utf8');
    }
    return filePath;
  }

  async ensureStarted(): Promise<void> {
    if (this.proc && !this.proc.killed && this.readyPromise) {
      return this.readyPromise;
    }

    const scriptPath = this.ensureScriptFile();
    this.readyPromise = new Promise<void>((resolve, reject) => {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true
        }
      );

      this.proc = child;
      let isReady = false;

      const startupTimeout = setTimeout(() => {
        if (!isReady) {
          reject(new Error('Win32 desktop driver timed out while starting.'));
        }
      }, 15000);

      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) return;
        try {
          const msg = JSON.parse(trimmed) as {
            event?: string;
            id?: string;
            ok?: boolean;
            takeover?: boolean;
            x?: number;
            y?: number;
            error?: string;
            controls?: RawUIControl[];
          };

          if (msg.event === 'ready') {
            isReady = true;
            clearTimeout(startupTimeout);
            resolve();
            return;
          }

          if (msg.event === 'double_escape') {
            this.emit('double-escape');
            return;
          }

          if (msg.id && this.pending.has(msg.id)) {
            const entry = this.pending.get(msg.id)!;
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            entry.resolve({
              ok: Boolean(msg.ok),
              takeover: Boolean(msg.takeover),
              x: msg.x,
              y: msg.y,
              error: msg.error,
              controls: msg.controls
            });
          }
        } catch {
          // Ignore malformed stdout noise
        }
      });

      child.on('exit', () => {
        clearTimeout(startupTimeout);
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error('Win32 desktop driver exited unexpectedly.'));
        }
        this.pending.clear();
        this.proc = null;
        this.readyPromise = null;
      });

      child.on('error', (err) => {
        clearTimeout(startupTimeout);
        if (!isReady) reject(err);
      });
    });

    return this.readyPromise;
  }

  private async send(
    payload: Record<string, unknown>,
    timeoutMs = 10000
  ): Promise<DriverResult & { controls?: RawUIControl[] }> {
    await this.ensureStarted();
    if (!this.proc) {
      throw new Error('Win32 desktop driver is not running.');
    }
    const id = `req_${++this.reqCounter}`;
    const line = JSON.stringify({ ...payload, id }) + '\n';

    return new Promise<DriverResult & { controls?: RawUIControl[] }>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Win32 desktop command "${String(payload.cmd)}" timed out.`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.proc!.stdin.write(line, 'utf8');
    });
  }

  async scanControls(selfPid: number): Promise<RawUIControl[]> {
    const res = await this.send({ cmd: 'scan_controls', selfPid, maxControls: 45 }, 4000);
    return Array.isArray(res.controls) ? res.controls : [];
  }

  async getCursorPosition(): Promise<{ x: number; y: number }> {
    const res = await this.send({ cmd: 'get_cursor' });
    return { x: res.x ?? 0, y: res.y ?? 0 };
  }

  async move(
    x: number,
    y: number,
    opts?: { durationMs?: number; detectTakeover?: boolean }
  ): Promise<DriverResult> {
    return this.send({
      cmd: 'move',
      x,
      y,
      durationMs: opts?.durationMs ?? 180,
      detectTakeover: opts?.detectTakeover ?? true
    });
  }

  async click(
    x: number,
    y: number,
    opts?: {
      button?: 'left' | 'right' | 'middle';
      double?: boolean;
      durationMs?: number;
      detectTakeover?: boolean;
    }
  ): Promise<DriverResult> {
    return this.send({
      cmd: 'click',
      x,
      y,
      button: opts?.button ?? 'left',
      double: opts?.double ?? false,
      durationMs: opts?.durationMs ?? 160,
      detectTakeover: opts?.detectTakeover ?? true
    });
  }

  async drag(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    opts?: { durationMs?: number; detectTakeover?: boolean }
  ): Promise<DriverResult> {
    return this.send({
      cmd: 'drag',
      fromX,
      fromY,
      toX,
      toY,
      durationMs: opts?.durationMs ?? 240,
      detectTakeover: opts?.detectTakeover ?? true
    });
  }

  async typeText(
    text: string,
    opts?: { pressEnter?: boolean; clearFirst?: boolean }
  ): Promise<DriverResult> {
    return this.send({
      cmd: 'type',
      text,
      pressEnter: opts?.pressEnter ?? false,
      clearFirst: opts?.clearFirst ?? false
    });
  }

  async pressKeys(keys: string[]): Promise<DriverResult> {
    return this.send({ cmd: 'key', keys });
  }

  async scroll(x: number, y: number, deltaY: number, deltaX = 0): Promise<DriverResult> {
    return this.send({ cmd: 'scroll', x, y, deltaY, deltaX });
  }

  dispose(): void {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.write(JSON.stringify({ id: 'exit', cmd: 'exit' }) + '\n');
      } catch {
        // ignore
      }
      this.proc.kill();
    }
    this.proc = null;
    this.readyPromise = null;
  }
}
