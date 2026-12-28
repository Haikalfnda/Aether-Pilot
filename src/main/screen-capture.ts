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

// Never label another monitor's pixels with the selected display's coordinates.
export function matchScreenSource<T extends { display_id: string }>(sources: T[], id: number): T | undefined {
  return sources.find(source => source.display_id === String(id)) ??
    (sources.length === 1 && !sources[0].display_id && screen.getAllDisplays().length === 1
      ? sources[0] : undefined);
}

export async function captureScreen(targetDisplayId?: number): Promise<CapturedScreen> {
  const display = resolveDisplay(targetDisplayId);
  if (targetDisplayId != null && display.id !== targetDisplayId) {
    throw new Error('Monitor yang dipilih tidak terhubung. Pilih monitor lain di Pengaturan.');
  }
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

  const source = matchScreenSource(sources, display.id);
  if (!source || source.thumbnail.isEmpty()) {
    throw new Error('Layar tidak tersedia. Periksa monitor dan izin perekaman layar.');
  }

  const jpegBuffer = source.thumbnail.toJPEG(66);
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
