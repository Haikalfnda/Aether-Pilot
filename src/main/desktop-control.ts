import { app, screen } from 'electron';
import {
  normalizedToPhysicalPoint,
  physicalToNormalized,
  type DisplayGeometry
} from './coordinate-mapper';
import type { DesktopDriver, DriverResult } from './drivers/types';
import { Win32DesktopDriver } from './drivers/win32-driver';
import { MacOSDesktopDriver } from './drivers/macos-driver';
import { LinuxDesktopDriver } from './drivers/linux-driver';
import type { ExecutionSpeed, UIControlTarget } from '../shared/types';

function speedToDurationMs(speed: ExecutionSpeed): number {
  switch (speed) {
    case 'careful':
      return 260;
    case 'turbo':
      return 50;
    case 'balanced':
    default:
      return 115;
  }
}

export class DesktopController {
  private driver: DesktopDriver;

  constructor(scriptDir?: string) {
    if (process.platform === 'win32') {
      const dir = scriptDir || (app?.isReady?.() ? app.getPath('userData') : undefined);
      this.driver = new Win32DesktopDriver(dir);
    } else if (process.platform === 'darwin') {
      this.driver = new MacOSDesktopDriver();
    } else {
      this.driver = new LinuxDesktopDriver();
    }
  }

  async warmup(): Promise<void> {
    await this.driver.ensureStarted();
  }

  onDoubleEscape(handler: () => void): () => void {
    this.driver.on('double-escape', handler);
    return () => this.driver.off('double-escape', handler);
  }

  private toPhysical(normX: number, normY: number, display: DisplayGeometry): { x: number; y: number } {
    return normalizedToPhysicalPoint(normX, normY, display, (pt) => screen.dipToScreenPoint(pt));
  }

  async moveNormalized(
    normX: number,
    normY: number,
    display: DisplayGeometry,
    speed: ExecutionSpeed,
    detectTakeover: boolean
  ): Promise<DriverResult> {
    const pt = this.toPhysical(normX, normY, display);
    return this.driver.move(pt.x, pt.y, {
      durationMs: speedToDurationMs(speed),
      detectTakeover
    });
  }

  async clickNormalized(
    normX: number,
    normY: number,
    display: DisplayGeometry,
    opts: {
      button?: 'left' | 'right' | 'middle';
      double?: boolean;
      speed: ExecutionSpeed;
      detectTakeover: boolean;
    }
  ): Promise<DriverResult> {
    const pt = this.toPhysical(normX, normY, display);
    return this.driver.click(pt.x, pt.y, {
      button: opts.button,
      double: opts.double,
      durationMs: speedToDurationMs(opts.speed),
      detectTakeover: opts.detectTakeover
    });
  }

  async dragNormalized(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    display: DisplayGeometry,
    speed: ExecutionSpeed,
    detectTakeover: boolean
  ): Promise<DriverResult> {
    const from = this.toPhysical(fromX, fromY, display);
    const to = this.toPhysical(toX, toY, display);
    return this.driver.drag(from.x, from.y, to.x, to.y, {
      durationMs: Math.round(speedToDurationMs(speed) * 1.4),
      detectTakeover
    });
  }

  async typeText(
    text: string,
    opts?: { pressEnter?: boolean; clearFirst?: boolean }
  ): Promise<DriverResult> {
    return this.driver.typeText(text, opts);
  }

  async pressKeys(keys: string[]): Promise<DriverResult> {
    return this.driver.pressKeys(keys);
  }

  async scrollNormalized(
    normX: number,
    normY: number,
    deltaY: number,
    deltaX: number,
    display: DisplayGeometry
  ): Promise<DriverResult> {
    const pt = this.toPhysical(normX, normY, display);
    return this.driver.scroll(pt.x, pt.y, deltaY, deltaX);
  }

  async scanActiveControls(display: DisplayGeometry): Promise<UIControlTarget[]> {
    if (!this.driver.scanControls) return [];
    const raw = await this.driver.scanControls(process.pid);
    return raw.map((c) => {
      const center = physicalToNormalized(c.x, c.y, display, (pt) => screen.screenToDipPoint(pt));
      const wNorm = Math.round(((c.width / Math.max(1, display.scaleFactor)) / Math.max(1, display.bounds.width)) * 1000);
      const hNorm = Math.round(((c.height / Math.max(1, display.scaleFactor)) / Math.max(1, display.bounds.height)) * 1000);
      return {
        index: c.index,
        role: c.role,
        name: c.name,
        x: center.x,
        y: center.y,
        width: Math.max(20, Math.min(400, wNorm)),
        height: Math.max(18, Math.min(200, hNorm))
      };
    });
  }

  dispose(): void {
    this.driver.dispose();
  }
}
