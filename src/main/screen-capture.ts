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

/**
 * Rolling frame cache — populated speculatively while the user types/speaks so Step 1 fires with 0ms capture delay.
 */
let cachedFrame: CapturedScreen | null = null;
let inflightCapture: Promise<CapturedScreen> | null = null;
const FRESH_FRAME_TTL_MS = 1400;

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

export function invalidateCachedScreen(): void {
  cachedFrame = null;
}

/**
 * Speculatively captures the screen in the background while the user is typing or speaking.
 */
export function precaptureScreen(targetDisplayId?: number): void {
  if (inflightCapture) return;
  if (
    cachedFrame &&
    cachedFrame.display.id === resolveDisplay(targetDisplayId).id &&
    Date.now() - cachedFrame.capturedAt < 700
  ) {
    return;
  }
  void captureScreen(targetDisplayId, { allowCached: false }).catch(() => {
    // ignore speculative failures
  });
}

/**
 * Captures the target display as a compact, crisp JPEG (max 1024px wide, Q66 ~45-70KB)
 * for ultra-fast Vision LLM tokenization and network upload.
 */
export async function captureScreen(
  targetDisplayId?: number,
  opts?: { allowCached?: boolean }
): Promise<CapturedScreen> {
  const display = resolveDisplay(targetDisplayId);

  if (
    opts?.allowCached &&
    cachedFrame &&
    cachedFrame.display.id === display.id &&
    Date.now() - cachedFrame.capturedAt <= FRESH_FRAME_TTL_MS
  ) {
    const reused = cachedFrame;
    cachedFrame = null; // consume once so next step gets a fresh post-action frame
    return reused;
  }

  if (inflightCapture) {
    return inflightCapture;
  }

  inflightCapture = (async () => {
    const aspect = display.bounds.height / Math.max(1, display.bounds.width);
    const captureWidth = Math.min(1024, Math.round(display.bounds.width * display.scaleFactor));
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

    const jpegBuffer = source.thumbnail.toJPEG(66);
    const size = source.thumbnail.getSize();

    const frame: CapturedScreen = {
      base64Jpeg: jpegBuffer.toString('base64'),
      mimeType: 'image/jpeg',
      width: size.width,
      height: size.height,
      display,
      capturedAt: Date.now()
    };
    cachedFrame = frame;
    return frame;
  })();

  try {
    return await inflightCapture;
  } finally {
    inflightCapture = null;
  }
}
