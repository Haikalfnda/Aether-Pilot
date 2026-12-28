import { describe, expect, it } from 'vitest';
import {
  clampNormalized,
  normalizedToGlobalDip,
  normalizedToLocalDip,
  normalizedToPhysicalPoint,
  physicalToNormalized,
  type DisplayGeometry
} from '../src/main/coordinate-mapper';

const primaryHiDpi: DisplayGeometry = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  scaleFactor: 1.5
};

const secondaryDisplay: DisplayGeometry = {
  id: 2,
  bounds: { x: 1920, y: 0, width: 2560, height: 1440 },
  scaleFactor: 1
};

describe('coordinate-mapper', () => {
  it('clamps normalized coordinates safely to 0..1000', () => {
    expect(clampNormalized(-50)).toBe(0);
    expect(clampNormalized(1500)).toBe(1000);
    expect(clampNormalized(Number.NaN)).toBe(0);
    expect(clampNormalized(425)).toBe(425);
  });

  it('maps center (500, 500) accurately to local and global DIPs', () => {
    expect(normalizedToLocalDip(500, 500, primaryHiDpi)).toEqual({ x: 960, y: 540 });
    expect(normalizedToGlobalDip(500, 500, secondaryDisplay)).toEqual({ x: 3200, y: 720 });
  });

  it('scales physical coordinates using scaleFactor or dipToScreenPoint', () => {
    expect(normalizedToPhysicalPoint(500, 500, primaryHiDpi)).toEqual({ x: 1440, y: 810 });
    const custom = normalizedToPhysicalPoint(1000, 1000, primaryHiDpi, (pt) => ({
      x: pt.x * 2,
      y: pt.y * 2
    }));
    expect(custom).toEqual({ x: 3840, y: 2160 });
  });

  it('round-trips physical coordinates back to normalized coordinates', () => {
    const phys = normalizedToPhysicalPoint(250, 750, primaryHiDpi);
    const back = physicalToNormalized(phys.x, phys.y, primaryHiDpi);
    expect(back).toEqual({ x: 250, y: 750 });
  });
});
