import type {
  AgentMode,
  AgentRunState,
  AppSettings,
  AudioInputPayload,
  ConnectionTestResult,
  DisplayInfo,
  LoadedPluginInfo,
  OverlayState,
  ProviderDefinition
} from './types';

export const IPC = {
  GET_SETTINGS: 'aether:get-settings',
  SAVE_SETTINGS: 'aether:save-settings',
  GET_PROVIDERS: 'aether:get-providers',
  TEST_PROVIDER: 'aether:test-provider',
  LIST_PROVIDER_MODELS: 'aether:list-provider-models',
  GET_DISPLAYS: 'aether:get-displays',
  GET_SCREEN_SOURCE: 'aether:get-screen-source',
  PRECAPTURE_SCREEN: 'aether:precapture-screen',
  CAPTURE_LIVE_FRAME_REQ: 'aether:capture-live-frame-req',
  CAPTURE_LIVE_FRAME_RES: 'aether:capture-live-frame-res',

  AGENT_START: 'aether:agent-start',
  AGENT_STOP: 'aether:agent-stop',
  AGENT_PAUSE: 'aether:agent-pause',
  AGENT_RESUME: 'aether:agent-resume',
  AGENT_APPROVE: 'aether:agent-approve',
  AGENT_REPLY: 'aether:agent-reply',
  AGENT_STATE_EVENT: 'aether:agent-state',
  AGENT_GET_STATE: 'aether:agent-get-state',

  OVERLAY_STATE_EVENT: 'aether:overlay-state',
  OVERLAY_CLEAR: 'aether:overlay-clear',
  OVERLAY_DEMO_PULSE: 'aether:overlay-demo',

  PLUGINS_LIST: 'aether:plugins-list',
  PLUGINS_TOGGLE: 'aether:plugins-toggle',
  PLUGINS_RELOAD: 'aether:plugins-reload',
  PLUGINS_IMPORT: 'aether:plugins-import',
  PLUGINS_OPEN_DIR: 'aether:plugins-open-dir',

  WINDOW_RESIZE_DOCK: 'aether:window-resize-dock',
  WINDOW_HIDE_DOCK: 'aether:window-hide-dock',
  OPEN_EXTERNAL: 'aether:open-external'
} as const;

export interface StartAgentRequest {
  goal: string;
  mode: AgentMode;
  audio?: AudioInputPayload;
  /** Optional live video frame captured synchronously in ~5ms from the Dock's continuous screen stream */
  liveFrameBase64?: string;
}

export interface ScreenSourceInfo {
  sourceId: string;
  displayId: number;
  width: number;
  height: number;
}

export interface AetherBridgeAPI {
  getSettings(): Promise<AppSettings>;
  saveSettings(partial: Partial<AppSettings>): Promise<AppSettings>;
  getProviders(): Promise<ProviderDefinition[]>;
  testProvider(providerId: string): Promise<ConnectionTestResult>;
  fetchLiveModels(providerId: string): Promise<{ ok: boolean; models: string[]; message: string }>;
  getDisplays(): Promise<DisplayInfo[]>;
  getScreenSource(): Promise<ScreenSourceInfo | null>;
  precaptureScreen(): Promise<void>;
  onLiveFrameRequest(cb: (requestId: string) => void): () => void;
  sendLiveFrameResponse(requestId: string, base64Jpeg: string | null): void;

  startAgent(req: StartAgentRequest): Promise<void>;
  stopAgent(reason?: string): Promise<void>;
  pauseAgent(): Promise<void>;
  resumeAgent(): Promise<void>;
  respondApproval(approvalId: string, approved: boolean): Promise<void>;
  replyToAgent(message: string): Promise<void>;
  getAgentState(): Promise<AgentRunState>;
  onAgentState(cb: (state: AgentRunState) => void): () => void;

  onOverlayState(cb: (state: OverlayState) => void): () => void;
  clearOverlay(): Promise<void>;
  previewOverlayDemo(): Promise<void>;

  listPlugins(): Promise<LoadedPluginInfo[]>;
  togglePlugin(pluginId: string, enabled: boolean): Promise<LoadedPluginInfo[]>;
  reloadPlugins(): Promise<LoadedPluginInfo[]>;
  importPluginFolder(): Promise<{ ok: boolean; message: string; plugins: LoadedPluginInfo[] }>;
  openPluginsDirectory(): Promise<void>;

  resizeDock(width: number, height: number): Promise<void>;
  hideDock(): Promise<void>;
  openExternal(url: string): Promise<void>;
}

declare global {
  interface Window {
    aether: AetherBridgeAPI;
  }
}
