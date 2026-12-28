import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { promisify } from 'node:util';
import type { DesktopDriver, DriverResult } from './types';

const execFileAsync = promisify(execFile);

/**
 * Linux desktop input driver using xdotool (X11 / XWayland).
 */
export class LinuxDesktopDriver extends EventEmitter implements DesktopDriver {
  async ensureStarted(): Promise<void> {
    // Stateless CLI calls
  }

  async getCursorPosition(): Promise<{ x: number; y: number }> {
    try {
      const { stdout } = await execFileAsync('xdotool', ['getmouselocation', '--shell']);
      const x = Number(/X=(\d+)/.exec(stdout)?.[1] ?? 0);
      const y = Number(/Y=(\d+)/.exec(stdout)?.[1] ?? 0);
      return { x, y };
    } catch {
      return { x: 0, y: 0 };
    }
  }

  async move(x: number, y: number): Promise<DriverResult> {
    try {
      await execFileAsync('xdotool', ['mousemove', '--sync', String(x), String(y)]);
      return { ok: true, x, y };
    } catch (err) {
      return { ok: false, error: `Linux xdotool move failed (install xdotool): ${String(err)}` };
    }
  }

  async click(
    x: number,
    y: number,
    opts?: { button?: 'left' | 'right' | 'middle'; double?: boolean }
  ): Promise<DriverResult> {
    const btn = opts?.button === 'right' ? '3' : opts?.button === 'middle' ? '2' : '1';
    const args = ['mousemove', '--sync', String(x), String(y), 'click'];
    if (opts?.double) args.push('--repeat', '2', '--delay', '60');
    args.push(btn);
    try {
      await execFileAsync('xdotool', args);
      return { ok: true, x, y };
    } catch (err) {
      return { ok: false, error: `Linux click failed: ${String(err)}` };
    }
  }

  async drag(fromX: number, fromY: number, toX: number, toY: number): Promise<DriverResult> {
    try {
      await execFileAsync('xdotool', [
        'mousemove',
        '--sync',
        String(fromX),
        String(fromY),
        'mousedown',
        '1',
        'mousemove',
        '--sync',
        String(toX),
        String(toY),
        'mouseup',
        '1'
      ]);
      return { ok: true, x: toX, y: toY };
    } catch (err) {
      return { ok: false, error: `Linux drag failed: ${String(err)}` };
    }
  }

  async typeText(text: string, opts?: { pressEnter?: boolean; clearFirst?: boolean }): Promise<DriverResult> {
    try {
      if (opts?.clearFirst) {
        await execFileAsync('xdotool', ['key', 'ctrl+a', 'BackSpace']);
      }
      await execFileAsync('xdotool', ['type', '--delay', '12', '--', text]);
      if (opts?.pressEnter) {
        await execFileAsync('xdotool', ['key', 'Return']);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Linux typeText failed: ${String(err)}` };
    }
  }

  async pressKeys(keys: string[]): Promise<DriverResult> {
    const map: Record<string, string> = {
      ctrl: 'ctrl',
      control: 'ctrl',
      alt: 'alt',
      shift: 'shift',
      win: 'super',
      meta: 'super',
      enter: 'Return',
      return: 'Return',
      esc: 'Escape',
      escape: 'Escape',
      tab: 'Tab',
      space: 'space',
      backspace: 'BackSpace',
      delete: 'Delete',
      up: 'Up',
      down: 'Down',
      left: 'Left',
      right: 'Right'
    };
    const combo = keys.map((k) => map[k.toLowerCase()] || k).join('+');
    try {
      await execFileAsync('xdotool', ['key', combo]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Linux pressKeys failed: ${String(err)}` };
    }
  }

  async scroll(x: number, y: number, deltaY: number): Promise<DriverResult> {
    try {
      await this.move(x, y);
      const btn = deltaY > 0 ? '4' : '5';
      const clicks = Math.max(1, Math.min(12, Math.round(Math.abs(deltaY) / 100)));
      await execFileAsync('xdotool', ['click', '--repeat', String(clicks), btn]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Linux scroll failed: ${String(err)}` };
    }
  }

  dispose(): void {
    // nothing to dispose
  }
}
