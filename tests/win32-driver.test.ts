import { describe, expect, it } from 'vitest';
import { Win32DesktopDriver } from '../src/main/drivers/win32-driver';

const describeWin = process.platform === 'win32' ? describe : describe.skip;

describeWin('Win32DesktopDriver (live Windows SendInput & UIA worker)', () => {
  it('starts the C# Win32 worker, reads cursor position, and runs UIA scanControls safely', async () => {
    const driver = new Win32DesktopDriver();
    try {
      await driver.ensureStarted();
      const pos = await driver.getCursorPosition();
      expect(typeof pos.x).toBe('number');
      expect(typeof pos.y).toBe('number');
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);

      const controls = await driver.scanControls(process.pid);
      expect(Array.isArray(controls)).toBe(true);
    } finally {
      driver.dispose();
    }
  }, 15000);
});
