import type { EventEmitter } from 'node:events';

export interface DriverResult {
  ok: boolean;
  takeover?: boolean;
  x?: number;
  y?: number;
  error?: string;
}

export interface RawUIControl {
  index: number;
  role: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopDriver extends EventEmitter {
  ensureStarted(): Promise<void>;
  getCursorPosition(): Promise<{ x: number; y: number }>;
  scanControls?(selfPid: number): Promise<RawUIControl[]>;
  move(
    x: number,
    y: number,
    opts?: { durationMs?: number; detectTakeover?: boolean }
  ): Promise<DriverResult>;
  click(
    x: number,
    y: number,
    opts?: {
      button?: 'left' | 'right' | 'middle';
      double?: boolean;
      durationMs?: number;
      detectTakeover?: boolean;
    }
  ): Promise<DriverResult>;
  drag(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    opts?: { durationMs?: number; detectTakeover?: boolean }
  ): Promise<DriverResult>;
  typeText(
    text: string,
    opts?: { pressEnter?: boolean; clearFirst?: boolean }
  ): Promise<DriverResult>;
  pressKeys(keys: string[]): Promise<DriverResult>;
  scroll(x: number, y: number, deltaY: number, deltaX?: number): Promise<DriverResult>;
  dispose(): void;
}
