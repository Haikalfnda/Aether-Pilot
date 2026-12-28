import path from 'node:path';
import { BrowserWindow, screen } from 'electron';
import { resolveDisplay } from './screen-capture';

const DOCK_DEFAULT_WIDTH = 440;
const DOCK_DEFAULT_HEIGHT = 74;

function getRendererUrl(view: 'dock' | 'overlay'): string {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    return `${devUrl}?view=${view}`;
  }
  return `file://${path.join(__dirname, '../renderer/index.html')}?view=${view}`;
}

export function createDockWindow(preloadPath: string, iconPath: string): BrowserWindow {
  const primary = screen.getPrimaryDisplay();
  const x = Math.round(primary.workArea.x + (primary.workArea.width - DOCK_DEFAULT_WIDTH) / 2);
  const y = Math.round(primary.workArea.y + primary.workArea.height - DOCK_DEFAULT_HEIGHT - 28);

  const win = new BrowserWindow({
    width: DOCK_DEFAULT_WIDTH,
    height: DOCK_DEFAULT_HEIGHT,
    x,
    y,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    icon: iconPath,
    title: 'Aether Pilot',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  void win.loadURL(getRendererUrl('dock'));
  return win;
}

export function createOverlayWindow(
  preloadPath: string,
  targetDisplayId?: number,
  hideFromVision = true
): BrowserWindow {
  const display = resolveDisplay(targetDisplayId);
  const win = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (hideFromVision) {
    try {
      win.setContentProtection(true);
    } catch {
      // Supported on Windows 10/11 & macOS
    }
  }

  void win.loadURL(getRendererUrl('overlay'));
  return win;
}

export function syncOverlayBounds(
  overlay: BrowserWindow | null,
  targetDisplayId?: number,
  hideFromVision = true
): void {
  if (!overlay || overlay.isDestroyed()) return;
  const display = resolveDisplay(targetDisplayId);
  overlay.setBounds(display.bounds);
  try {
    overlay.setContentProtection(hideFromVision);
  } catch {
    // ignore on platforms without content protection
  }
}

export function resizeDockAnchoredBottom(
  dock: BrowserWindow | null,
  width: number,
  height: number
): void {
  if (!dock || dock.isDestroyed()) return;
  const bounds = dock.getBounds();
  const display = screen.getDisplayMatching(bounds);
  const clampedW = Math.min(Math.max(320, Math.round(width)), display.workArea.width - 24);
  const clampedH = Math.min(Math.max(60, Math.round(height)), display.workArea.height - 24);

  const bottomEdge = bounds.y + bounds.height;
  const centerX = bounds.x + bounds.width / 2;

  let nextX = Math.round(centerX - clampedW / 2);
  let nextY = Math.round(bottomEdge - clampedH);

  nextX = Math.max(
    display.workArea.x + 12,
    Math.min(nextX, display.workArea.x + display.workArea.width - clampedW - 12)
  );
  nextY = Math.max(
    display.workArea.y + 12,
    Math.min(nextY, display.workArea.y + display.workArea.height - clampedH - 12)
  );

  dock.setBounds({ x: nextX, y: nextY, width: clampedW, height: clampedH }, false);
}
