import { desktopCapturer, screen } from 'electron';
import type { DisplayInfo } from '../shared/types';
import type { DisplayGeometry } from './coordinate-mapper';

export interface CapturedScreen {
  base64Jpeg: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  display: DisplayGeometry;
  capturedAt: number;
}

export function listDisplays(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, index) => ({
    id: d.id,
    label: d.label || `Display ${index + 1}${d.id === primaryId ? ' (Primary)' : ''}`,
    width: d.bounds.width,
    height: d.bounds.height,
    scaleFactor: d.scaleFactor,
    isPrimary: d.id === primaryId
  }));
}

export function resolveDisplay(targetDisplayId?: number): DisplayGeometry {
  const displays = screen.getAllDisplays();
  const matched =
    (targetDisplayId !== undefined && displays.find((d) => d.id === targetDisplayId)) ||
    screen.getPrimaryDisplay();

  return {
    id: matched.id,
    bounds: { ...matched.bounds },
    scaleFactor: matched.scaleFactor
  };
}

/**
 * Captures the target display as a crisp, compact JPEG (max 1280px wide) for low-latency Vision LLM calls.
 */
export async function captureScreen(targetDisplayId?: number): Promise<CapturedScreen> {
  const display = resolveDisplay(targetDisplayId);
  const aspect = display.bounds.height / Math.max(1, display.bounds.width);
  const captureWidth = Math.min(1280, Math.round(display.bounds.width * display.scaleFactor));
  const captureHeight = Math.max(1, Math.round(captureWidth * aspect));

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: captureWidth, height: captureHeight },
    fetchWindowIcons: false
  });

  if (sources.length === 0) {
    throw new Error(
      'Unable to capture desktop screen. Please grant Screen Recording permission to Aether Pilot.'
    );
  }

  const targetIdStr = String(display.id);
  const source =
    sources.find((s) => s.display_id === targetIdStr) ||
    sources.find((s) => s.id.includes(':0:')) ||
    sources[0];

  const jpegBuffer = source.thumbnail.toJPEG(80);
  const size = source.thumbnail.getSize();

  return {
    base64Jpeg: jpegBuffer.toString('base64'),
    mimeType: 'image/jpeg',
    width: size.width,
    height: size.height,
    display,
    capturedAt: Date.now()
  };
}
