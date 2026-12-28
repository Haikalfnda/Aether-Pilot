import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type AetherBridgeAPI, type StartAgentRequest } from '../shared/protocol';
import type { AgentRunState, AppSettings, OverlayState } from '../shared/types';

const api: AetherBridgeAPI = {
  getSettings: () => ipcRenderer.invoke(IPC.GET_SETTINGS),
  saveSettings: (partial: Partial<AppSettings>) => ipcRenderer.invoke(IPC.SAVE_SETTINGS, partial),
  getProviders: () => ipcRenderer.invoke(IPC.GET_PROVIDERS),
  testProvider: (providerId: string) => ipcRenderer.invoke(IPC.TEST_PROVIDER, providerId),
  fetchLiveModels: (providerId: string) => ipcRenderer.invoke(IPC.LIST_PROVIDER_MODELS, providerId),
  getDisplays: () => ipcRenderer.invoke(IPC.GET_DISPLAYS),
  getScreenSource: () => ipcRenderer.invoke(IPC.GET_SCREEN_SOURCE),
  precaptureScreen: () => ipcRenderer.invoke(IPC.PRECAPTURE_SCREEN),
  onLiveFrameRequest: (cb: (requestId: string) => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, requestId: string) => cb(requestId);
    ipcRenderer.on(IPC.CAPTURE_LIVE_FRAME_REQ, listener);
    return () => ipcRenderer.off(IPC.CAPTURE_LIVE_FRAME_REQ, listener);
  },
  sendLiveFrameResponse: (requestId: string, base64Jpeg: string | null) => {
    ipcRenderer.send(IPC.CAPTURE_LIVE_FRAME_RES, requestId, base64Jpeg);
  },

  startAgent: (req: StartAgentRequest) => ipcRenderer.invoke(IPC.AGENT_START, req),
  stopAgent: (reason?: string) => ipcRenderer.invoke(IPC.AGENT_STOP, reason),
  pauseAgent: () => ipcRenderer.invoke(IPC.AGENT_PAUSE),
  resumeAgent: () => ipcRenderer.invoke(IPC.AGENT_RESUME),
  respondApproval: (approvalId: string, approved: boolean) =>
    ipcRenderer.invoke(IPC.AGENT_APPROVE, approvalId, approved),
  replyToAgent: (message: string) => ipcRenderer.invoke(IPC.AGENT_REPLY, message),
  getAgentState: () => ipcRenderer.invoke(IPC.AGENT_GET_STATE),
  onAgentState: (cb: (state: AgentRunState) => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, state: AgentRunState) => cb(state);
    ipcRenderer.on(IPC.AGENT_STATE_EVENT, listener);
    return () => ipcRenderer.off(IPC.AGENT_STATE_EVENT, listener);
  },

  onOverlayState: (cb: (state: OverlayState) => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, state: OverlayState) => cb(state);
    ipcRenderer.on(IPC.OVERLAY_STATE_EVENT, listener);
    return () => ipcRenderer.off(IPC.OVERLAY_STATE_EVENT, listener);
  },
  clearOverlay: () => ipcRenderer.invoke(IPC.OVERLAY_CLEAR),
  previewOverlayDemo: () => ipcRenderer.invoke(IPC.OVERLAY_DEMO_PULSE),

  listPlugins: () => ipcRenderer.invoke(IPC.PLUGINS_LIST),
  togglePlugin: (pluginId: string, enabled: boolean) =>
    ipcRenderer.invoke(IPC.PLUGINS_TOGGLE, pluginId, enabled),
  reloadPlugins: () => ipcRenderer.invoke(IPC.PLUGINS_RELOAD),
  importPluginFolder: () => ipcRenderer.invoke(IPC.PLUGINS_IMPORT),
  openPluginsDirectory: () => ipcRenderer.invoke(IPC.PLUGINS_OPEN_DIR),

  resizeDock: (width: number, height: number) =>
    ipcRenderer.invoke(IPC.WINDOW_RESIZE_DOCK, width, height),
  hideDock: () => ipcRenderer.invoke(IPC.WINDOW_HIDE_DOCK),
  openExternal: (url: string) => ipcRenderer.invoke(IPC.OPEN_EXTERNAL, url)
};

contextBridge.exposeInMainWorld('aether', api);
