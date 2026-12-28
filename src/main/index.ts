import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  session,
  shell,
  Tray
} from 'electron';
import { IPC, type ScreenSourceInfo, type StartAgentRequest } from '../shared/protocol';
import type { AppSettings } from '../shared/types';
import { AgentEngine } from './agent/agent-engine';
import { AIRouter } from './ai/router';
import { ConfigStore } from './config-store';
import { DesktopController } from './desktop-control';
import { PluginManager } from './plugins/plugin-manager';
import { listDisplays, precaptureScreen, resolveDisplay } from './screen-capture';
import {
  createDockWindow,
  createOverlayWindow,
  resizeDockAnchoredBottom,
  syncOverlayBounds
} from './windows';

let dockWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let desktopController: DesktopController | null = null;
let agentEngine: AgentEngine | null = null;

const pendingLiveFrames = new Map<string, (frame: string | null) => void>();

function resolveAssetPath(filename: string): string {
  const candidates = [
    path.join(app.getAppPath(), 'assets', filename),
    path.join(process.resourcesPath, 'assets', filename),
    path.resolve(process.cwd(), 'assets', filename)
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function toggleDockVisibility(): void {
  if (!dockWindow || dockWindow.isDestroyed()) return;
  if (dockWindow.isVisible()) {
    dockWindow.hide();
  } else {
    dockWindow.show();
    dockWindow.focus();
  }
}

function setupTray(iconPath: string): void {
  const img = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
  tray = new Tray(img);
  tray.setToolTip('Aether Pilot — Multi-AI Desktop Copilot');
  const menu = Menu.buildFromTemplate([
    {
      label: 'Show / Hide Aether Pilot',
      click: () => toggleDockVisibility()
    },
    {
      label: 'Emergency Stop (Esc × 2)',
      click: () => agentEngine?.stop('Stopped from system tray.')
    },
    { type: 'separator' },
    {
      label: 'Clear Screen Annotations',
      click: () => agentEngine?.clearOverlay()
    },
    { type: 'separator' },
    {
      label: 'Quit Aether Pilot',
      click: () => {
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => toggleDockVisibility());
}

function registerHotkeys(toggleShortcut: string): void {
  globalShortcut.unregisterAll();
  try {
    globalShortcut.register(toggleShortcut || 'CommandOrControl+Shift+Space', () => {
      toggleDockVisibility();
    });
  } catch {
    globalShortcut.register('Alt+Space', () => toggleDockVisibility());
  }

  try {
    globalShortcut.register('CommandOrControl+Shift+Escape', () => {
      if (agentEngine?.isActive()) {
        agentEngine.stop('Emergency stopped via Ctrl+Shift+Esc.');
      }
    });
  } catch {
    // ignore if taken by OS
  }
}

function setupMediaPermissions(): void {
  const allowed = new Set(['media', 'audioCapture', 'microphone', 'display-capture', 'desktop-capture']);
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    return allowed.has(permission);
  });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(allowed.has(permission));
  });
}

function requestLiveFrameFromDock(timeoutMs = 350): Promise<string | null> {
  if (!dockWindow || dockWindow.isDestroyed()) return Promise.resolve(null);
  const reqId = crypto.randomUUID();
  return new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => {
      pendingLiveFrames.delete(reqId);
      resolve(null);
    }, timeoutMs);

    pendingLiveFrames.set(reqId, (frame) => {
      clearTimeout(timer);
      pendingLiveFrames.delete(reqId);
      resolve(frame);
    });

    dockWindow!.webContents.send(IPC.CAPTURE_LIVE_FRAME_REQ, reqId);
  });
}

async function resolveScreenSource(targetDisplayId?: number): Promise<ScreenSourceInfo | null> {
  const display = resolveDisplay(targetDisplayId);
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 1, height: 1 },
    fetchWindowIcons: false
  });
  if (sources.length === 0) return null;
  const targetStr = String(display.id);
  const matched =
    sources.find((s) => s.display_id === targetStr) ||
    sources.find((s) => s.id.includes(':0:')) ||
    sources[0];

  return {
    sourceId: matched.id,
    displayId: display.id,
    width: display.bounds.width,
    height: display.bounds.height
  };
}

async function bootstrap(): Promise<void> {
  setupMediaPermissions();

  const configStore = new ConfigStore();
  const settings = configStore.getSettings();
  const pluginsDir = path.join(app.getPath('userData'), 'plugins');
  const pluginManager = new PluginManager(pluginsDir, settings.enabledPlugins);
  const aiRouter = new AIRouter(configStore, pluginManager);
  desktopController = new DesktopController(app.getPath('userData'));

  // Pre-warm Win32 C# SendInput worker immediately at app boot so first command has 0ms cold start!
  void desktopController.warmup().catch(() => {
    // will retry on first autopilot action if needed
  });

  const preloadPath = path.join(__dirname, '../preload/index.js');
  const iconPath = resolveAssetPath(process.platform === 'win32' ? 'icon.ico' : 'icon.png');

  dockWindow = createDockWindow(preloadPath, iconPath);
  overlayWindow = createOverlayWindow(
    preloadPath,
    settings.targetDisplayId,
    settings.hideHudFromVision
  );

  agentEngine = new AgentEngine(
    configStore,
    aiRouter,
    desktopController,
    pluginManager,
    (runState) => {
      if (dockWindow && !dockWindow.isDestroyed()) {
        dockWindow.webContents.send(IPC.AGENT_STATE_EVENT, runState);
      }
    },
    (overlayState) => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send(IPC.OVERLAY_STATE_EVENT, overlayState);
      }
    },
    () => requestLiveFrameFromDock()
  );

  setupTray(iconPath);
  registerHotkeys(settings.hotkeyToggle);

  if (settings.hideHudFromVision) {
    try {
      dockWindow.setContentProtection(true);
    } catch {
      // ignore
    }
  }

  ipcMain.on(IPC.CAPTURE_LIVE_FRAME_RES, (_evt, reqId: string, base64Jpeg: string | null) => {
    const resolver = pendingLiveFrames.get(reqId);
    if (resolver) resolver(base64Jpeg);
  });

  ipcMain.handle(IPC.GET_SETTINGS, () => configStore.getSettings());
  ipcMain.handle(IPC.SAVE_SETTINGS, (_evt, partial: Partial<AppSettings>) => {
    const updated = configStore.updateSettings(partial);
    pluginManager.setEnabledMap(updated.enabledPlugins);
    syncOverlayBounds(overlayWindow, updated.targetDisplayId, updated.hideHudFromVision);
    try {
      dockWindow?.setContentProtection(updated.hideHudFromVision);
    } catch {
      // ignore
    }
    if (partial.hotkeyToggle) {
      registerHotkeys(updated.hotkeyToggle);
    }
    return updated;
  });

  ipcMain.handle(IPC.GET_PROVIDERS, () => aiRouter.getAllProviders());
  ipcMain.handle(IPC.TEST_PROVIDER, (_evt, providerId: string) =>
    aiRouter.testConnection(providerId)
  );
  ipcMain.handle(IPC.LIST_PROVIDER_MODELS, (_evt, providerId: string) =>
    aiRouter.listLiveModels(providerId)
  );
  ipcMain.handle(IPC.GET_DISPLAYS, () => listDisplays());
  ipcMain.handle(IPC.GET_SCREEN_SOURCE, () =>
    resolveScreenSource(configStore.getSettings().targetDisplayId)
  );
  ipcMain.handle(IPC.PRECAPTURE_SCREEN, () => {
    precaptureScreen(configStore.getSettings().targetDisplayId);
  });

  ipcMain.handle(IPC.AGENT_START, (_evt, req: StartAgentRequest) => {
    void agentEngine?.start(req.goal, req.mode, req.audio, req.liveFrameBase64);
  });
  ipcMain.handle(IPC.AGENT_STOP, (_evt, reason?: string) => {
    agentEngine?.stop(reason);
  });
  ipcMain.handle(IPC.AGENT_PAUSE, () => {
    agentEngine?.pause();
  });
  ipcMain.handle(IPC.AGENT_RESUME, () => {
    agentEngine?.resume();
  });
  ipcMain.handle(IPC.AGENT_APPROVE, (_evt, approvalId: string, approved: boolean) => {
    agentEngine?.respondApproval(approvalId, approved);
  });
  ipcMain.handle(IPC.AGENT_REPLY, (_evt, message: string) => {
    agentEngine?.replyToAgent(message);
  });
  ipcMain.handle(IPC.AGENT_GET_STATE, () => agentEngine?.getRunState());

  ipcMain.handle(IPC.OVERLAY_CLEAR, () => agentEngine?.clearOverlay());
  ipcMain.handle(IPC.OVERLAY_DEMO_PULSE, () => agentEngine?.previewOverlayDemo());

  ipcMain.handle(IPC.PLUGINS_LIST, () => pluginManager.listPlugins());
  ipcMain.handle(IPC.PLUGINS_TOGGLE, (_evt, pluginId: string, enabled: boolean) => {
    const next = pluginManager.togglePlugin(pluginId, enabled);
    const cur = configStore.getSettings();
    configStore.updateSettings({
      enabledPlugins: { ...cur.enabledPlugins, [pluginId]: enabled }
    });
    return next;
  });
  ipcMain.handle(IPC.PLUGINS_RELOAD, () => pluginManager.reload());
  ipcMain.handle(IPC.PLUGINS_IMPORT, async () => {
    if (!dockWindow) {
      return { ok: false, message: 'No active window', plugins: pluginManager.listPlugins() };
    }
    const picked = await dialog.showOpenDialog(dockWindow, {
      title: 'Select Aether Pilot Plugin Folder (containing aether-plugin.json)',
      properties: ['openDirectory']
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, message: 'Import canceled.', plugins: pluginManager.listPlugins() };
    }
    const res = pluginManager.importPluginFolder(picked.filePaths[0]);
    if (res.ok) {
      const cur = configStore.getSettings();
      const updatedMap = { ...cur.enabledPlugins };
      for (const p of res.plugins) {
        updatedMap[p.id] = p.enabled;
      }
      configStore.updateSettings({ enabledPlugins: updatedMap });
    }
    return res;
  });
  ipcMain.handle(IPC.PLUGINS_OPEN_DIR, async () => {
    await shell.openPath(pluginManager.getPluginsDirectory());
  });

  ipcMain.handle(IPC.WINDOW_RESIZE_DOCK, (_evt, width: number, height: number) => {
    resizeDockAnchoredBottom(dockWindow, width, height);
  });
  ipcMain.handle(IPC.WINDOW_HIDE_DOCK, () => {
    dockWindow?.hide();
  });
  ipcMain.handle(IPC.OPEN_EXTERNAL, async (_evt, url: string) => {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      await shell.openExternal(parsed.toString());
    }
  });

  dockWindow.on('closed', () => {
    dockWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }
    app.quit();
  });
}

const singleLock = app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (dockWindow) {
      if (!dockWindow.isVisible()) dockWindow.show();
      dockWindow.focus();
    }
  });

  app.whenReady().then(() => {
    void bootstrap();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    desktopController?.dispose();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
