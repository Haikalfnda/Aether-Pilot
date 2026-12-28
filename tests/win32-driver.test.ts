import { describe, expect, it } from 'vitest';
import { Win32DesktopDriver } from '../src/main/drivers/win32-driver';

const describeWin = process.platform === 'win32' ? describe : describe.skip;

describeWin('Win32DesktopDriver (live Windows SendInput worker)', () => {
  it('starts the C# Win32 worker and reads current cursor coordinates', async () => {
    const driver = new Win32DesktopDriver();
    try {
      await driver.ensureStarted();
      const pos = await driver.getCursorPosition();
      expect(typeof pos.x).toBe('number');
      expect(typeof pos.y).toBe('number');
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
    } finally {
      driver.dispose();
    }
  }, 15000);
});
