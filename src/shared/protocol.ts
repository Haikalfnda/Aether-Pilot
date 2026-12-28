import type {
  AgentMode,
  AgentRunState,
  AppSettings,
  AudioInputPayload,
  ConnectionTestResult,
  DisplayInfo,
  LiveSessionState,
  LoadedPluginInfo,
  OverlayState,
  ProviderDefinition,
  SavedWorkflow
} from './types';

export const IPC = {
  GET_SETTINGS: 'aether:get-settings',
  SAVE_SETTINGS: 'aether:save-settings',
  GET_PROVIDERS: 'aether:get-providers',
  TEST_PROVIDER: 'aether:test-provider',
  LIST_PROVIDER_MODELS: 'aether:list-provider-models',
  GET_DISPLAYS: 'aether:get-displays',
  GET_SCREEN_SOURCE: 'aether:get-screen-source',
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

  LIVE_START: 'aether:live-start',
  LIVE_STOP: 'aether:live-stop',
  LIVE_AUDIO_CHUNK: 'aether:live-audio-chunk',
  LIVE_VIDEO_FRAME: 'aether:live-video-frame',
  LIVE_SEND_TEXT: 'aether:live-send-text',
  LIVE_STATE_EVENT: 'aether:live-state',
  LIVE_GET_STATE: 'aether:live-get-state',

  WORKFLOWS_LIST: 'aether:workflows-list',
  WORKFLOWS_SAVE: 'aether:workflows-save',
  WORKFLOWS_DELETE: 'aether:workflows-delete',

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
  onLiveFrameRequest(cb: (requestId: string, displayId: number) => void): () => void;
  sendLiveFrameResponse(requestId: string, base64Jpeg: string | null): void;

  startAgent(req: StartAgentRequest): Promise<void>;
  stopAgent(reason?: string): Promise<void>;
  pauseAgent(): Promise<void>;
  resumeAgent(): Promise<void>;
  respondApproval(approvalId: string, approved: boolean): Promise<void>;
  replyToAgent(message: string): Promise<void>;
  getAgentState(): Promise<AgentRunState>;
  onAgentState(cb: (state: AgentRunState) => void): () => void;

  startLiveSession(): Promise<LiveSessionState>;
  stopLiveSession(): Promise<void>;
  sendLiveAudioChunk(pcmBase64: string): void;
  sendLiveVideoFrame(jpegBase64: string): void;
  sendLiveText(text: string, jpegBase64?: string): Promise<void>;
  getLiveState(): Promise<LiveSessionState>;
  onLiveState(cb: (state: LiveSessionState) => void): () => void;

  listWorkflows(): Promise<SavedWorkflow[]>;
  saveWorkflow(name: string, steps: string[]): Promise<SavedWorkflow[]>;
  deleteWorkflow(name: string): Promise<SavedWorkflow[]>;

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
