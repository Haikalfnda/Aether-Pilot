export interface DisplayGeometry {
  id: number;
  bounds: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export function clampNormalized(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1000, value));
}

/**
 * Converts normalized 0..1000 coordinates to logical DIP coordinates on the given display.
 * Used for positioning HUD elements inside the fullscreen transparent Overlay BrowserWindow.
 */
export function normalizedToLocalDip(
  normX: number,
  normY: number,
  display: DisplayGeometry
): Point2D {
  const nx = clampNormalized(normX);
  const ny = clampNormalized(normY);
  return {
    x: Math.round((nx / 1000) * display.bounds.width),
    y: Math.round((ny / 1000) * display.bounds.height)
  };
}

/**
 * Converts normalized 0..1000 coordinates to global logical DIP coordinates across all monitors.
 */
export function normalizedToGlobalDip(
  normX: number,
  normY: number,
  display: DisplayGeometry
): Point2D {
  const local = normalizedToLocalDip(normX, normY, display);
  return {
    x: display.bounds.x + local.x,
    y: display.bounds.y + local.y
  };
}

/**
 * Converts normalized 0..1000 coordinates to physical OS screen coordinates.
 * Accepts an optional Electron `dipToScreenPoint` converter for accurate multi-DPI Windows scaling.
 */
export function normalizedToPhysicalPoint(
  normX: number,
  normY: number,
  display: DisplayGeometry,
  dipToScreenPoint?: (pt: Point2D) => Point2D
): Point2D {
  const dip = normalizedToGlobalDip(normX, normY, display);
  if (dipToScreenPoint) {
    return dipToScreenPoint(dip);
  }
  return {
    x: Math.round(dip.x * display.scaleFactor),
    y: Math.round(dip.y * display.scaleFactor)
  };
}

/**
 * Converts a physical OS point back to normalized 0..1000 coordinates relative to the target display.
 */
export function physicalToNormalized(
  physX: number,
  physY: number,
  display: DisplayGeometry,
  screenToDipPoint?: (pt: Point2D) => Point2D
): Point2D {
  const dip = screenToDipPoint
    ? screenToDipPoint({ x: physX, y: physY })
    : { x: physX / display.scaleFactor, y: physY / display.scaleFactor };

  const relX = ((dip.x - display.bounds.x) / Math.max(1, display.bounds.width)) * 1000;
  const relY = ((dip.y - display.bounds.y) / Math.max(1, display.bounds.height)) * 1000;
  return {
    x: Math.round(clampNormalized(relX)),
    y: Math.round(clampNormalized(relY))
  };
}
