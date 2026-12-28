import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { promisify } from 'node:util';
import type { DesktopDriver, DriverResult } from './types';

const execFileAsync = promisify(execFile);

function runPyQuartz(code: string): Promise<string> {
  return execFileAsync('python3', ['-c', code]).then((r) => r.stdout.trim());
}

/**
 * macOS desktop input driver using native Quartz CoreGraphics via system python3 or osascript.
 * Requires macOS Accessibility permission in System Settings > Privacy & Security > Accessibility.
 */
export class MacOSDesktopDriver extends EventEmitter implements DesktopDriver {
  async ensureStarted(): Promise<void> {
    // No persistent daemon required
  }

  async getCursorPosition(): Promise<{ x: number; y: number }> {
    try {
      const out = await runPyQuartz(
        'import Quartz; loc=Quartz.NSEvent.mouseLocation(); print(int(loc.x), int(loc.y))'
      );
      const [x, y] = out.split(/\s+/).map(Number);
      return { x: x || 0, y: y || 0 };
    } catch {
      return { x: 0, y: 0 };
    }
  }

  async move(x: number, y: number): Promise<DriverResult> {
    try {
      await runPyQuartz(
        `import Quartz; e=Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventMouseMoved, (${x}, ${y}), 0); Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)`
      );
      return { ok: true, x, y };
    } catch (err) {
      return { ok: false, error: `macOS move failed (check Accessibility permission): ${String(err)}` };
    }
  }

  async click(
    x: number,
    y: number,
    opts?: { button?: 'left' | 'right' | 'middle'; double?: boolean }
  ): Promise<DriverResult> {
    const isRight = opts?.button === 'right';
    const downType = isRight ? 'kCGEventRightMouseDown' : 'kCGEventLeftMouseDown';
    const upType = isRight ? 'kCGEventRightMouseUp' : 'kCGEventLeftMouseUp';
    const btnConst = isRight ? 'kCGMouseButtonRight' : 'kCGMouseButtonLeft';
    const clicks = opts?.double ? 2 : 1;

    try {
      await runPyQuartz(`
import time, Quartz
pt = (${x}, ${y})
for i in range(${clicks}):
  e1 = Quartz.CGEventCreateMouseEvent(None, Quartz.${downType}, pt, Quartz.${btnConst})
  Quartz.CGEventSetIntegerValueField(e1, Quartz.kCGMouseEventClickState, i + 1)
  Quartz.CGEventPost(Quartz.kCGHIDEventTap, e1)
  time.sleep(0.03)
  e2 = Quartz.CGEventCreateMouseEvent(None, Quartz.${upType}, pt, Quartz.${btnConst})
  Quartz.CGEventSetIntegerValueField(e2, Quartz.kCGMouseEventClickState, i + 1)
  Quartz.CGEventPost(Quartz.kCGHIDEventTap, e2)
  time.sleep(0.06)
`);
      return { ok: true, x, y };
    } catch (err) {
      return { ok: false, error: `macOS click failed: ${String(err)}` };
    }
  }

  async drag(fromX: number, fromY: number, toX: number, toY: number): Promise<DriverResult> {
    try {
      await runPyQuartz(`
import time, Quartz
e1 = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDown, (${fromX}, ${fromY}), Quartz.kCGMouseButtonLeft)
Quartz.CGEventPost(Quartz.kCGHIDEventTap, e1)
time.sleep(0.05)
e2 = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDragged, (${toX}, ${toY}), Quartz.kCGMouseButtonLeft)
Quartz.CGEventPost(Quartz.kCGHIDEventTap, e2)
time.sleep(0.05)
e3 = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseUp, (${toX}, ${toY}), Quartz.kCGMouseButtonLeft)
Quartz.CGEventPost(Quartz.kCGHIDEventTap, e3)
`);
      return { ok: true, x: toX, y: toY };
    } catch (err) {
      return { ok: false, error: `macOS drag failed: ${String(err)}` };
    }
  }

  async typeText(text: string, opts?: { pressEnter?: boolean; clearFirst?: boolean }): Promise<DriverResult> {
    try {
      const escaped = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const commands: string[] = [];
      if (opts?.clearFirst) {
        commands.push('keystroke "a" using command down', 'key code 51');
      }
      commands.push(`keystroke "${escaped}"`);
      if (opts?.pressEnter) {
        commands.push('key code 36');
      }
      const script = `tell application "System Events" to ${commands.join('\ntell application "System Events" to ')}`;
      await execFileAsync('osascript', ['-e', script]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `macOS typeText failed: ${String(err)}` };
    }
  }

  async pressKeys(keys: string[]): Promise<DriverResult> {
    const mods: string[] = [];
    let mainKey = '';
    for (const k of keys) {
      const low = k.toLowerCase();
      if (low === 'cmd' || low === 'command' || low === 'meta' || low === 'super') mods.push('command down');
      else if (low === 'ctrl' || low === 'control') mods.push('control down');
      else if (low === 'alt' || low === 'option') mods.push('option down');
      else if (low === 'shift') mods.push('shift down');
      else mainKey = low;
    }

    const keyCodes: Record<string, number> = {
      enter: 36,
      return: 36,
      tab: 48,
      space: 49,
      backspace: 51,
      escape: 53,
      esc: 53,
      left: 123,
      right: 124,
      down: 125,
      up: 126
    };

    try {
      const modClause = mods.length > 0 ? ` using {${mods.join(', ')}}` : '';
      const action =
        mainKey in keyCodes
          ? `key code ${keyCodes[mainKey]}${modClause}`
          : `keystroke "${mainKey.replace(/"/g, '\\"')}"${modClause}`;
      await execFileAsync('osascript', ['-e', `tell application "System Events" to ${action}`]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `macOS pressKeys failed: ${String(err)}` };
    }
  }

  async scroll(x: number, y: number, deltaY: number): Promise<DriverResult> {
    try {
      await this.move(x, y);
      const lines = Math.round(deltaY / 40);
      await runPyQuartz(
        `import Quartz; e=Quartz.CGEventCreateScrollWheelEvent(None, Quartz.kCGScrollEventUnitLine, 1, ${lines}); Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)`
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `macOS scroll failed: ${String(err)}` };
    }
  }

  dispose(): void {
    // nothing to dispose
  }
}
