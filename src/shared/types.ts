export type AgentMode = 'autopilot' | 'guide' | 'ask';
export type ExecutionSpeed = 'careful' | 'balanced' | 'turbo';
export type ProviderProtocol = 'gemini' | 'anthropic' | 'openai-compatible' | 'plugin';

export interface ModelOption {
  id: string;
  label: string;
  vision: boolean;
  nativeAudio?: boolean;
  recommended?: boolean;
}

export interface ProviderDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  protocol: ProviderProtocol;
  defaultBaseUrl: string;
  defaultModel: string;
  models: ModelOption[];
  requiresApiKey: boolean;
  supportsNativeAudio?: boolean;
  supportsWhisperStt?: boolean;
  supportsLiveConversation?: boolean;
  defaultLiveModel?: string;
  liveModels?: ModelOption[];
  sttModel?: string;
  apiKeyPlaceholder?: string;
  docsUrl?: string;
  badge?: string;
  isPlugin?: boolean;
  pluginId?: string;
}

export interface ProviderUserConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  liveModel?: string;
  customHeaders?: Record<string, string>;
}

export interface AppSettings {
  activeProviderId: string;
  providers: Record<string, ProviderUserConfig>;
  mode: AgentMode;
  speed: ExecutionSpeed;
  liveConversation: boolean;
  maxSteps: number;
  confirmSensitiveActions: boolean;
  detectMouseTakeover: boolean;
  liveVision?: boolean;
  hideHudFromVision: boolean;
  voiceLanguage: string;
  hotkeyToggle: string;
  enabledPlugins: Record<string, boolean>;
  targetDisplayId?: number;
}

export interface ScreenAnnotation {
  id: string;
  kind: 'box' | 'arrow' | 'spotlight' | 'badge';
  /** Normalized 0..1000 X coordinate */
  x: number;
  /** Normalized 0..1000 Y coordinate */
  y: number;
  /** Normalized 0..1000 width (for box/spotlight) */
  width?: number;
  /** Normalized 0..1000 height (for box/spotlight) */
  height?: number;
  label?: string;
  stepNumber?: number;
  color?: 'cyan' | 'violet' | 'amber' | 'emerald' | 'rose';
}

export type AgentAction =
  | {
      type: 'click';
      x: number;
      y: number;
      button?: 'left' | 'right' | 'middle';
      double?: boolean;
      label?: string;
    }
  | {
      type: 'move';
      x: number;
      y: number;
      label?: string;
    }
  | {
      type: 'drag';
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      label?: string;
    }
  | {
      type: 'type';
      text: string;
      pressEnter?: boolean;
      clearFirst?: boolean;
    }
  | {
      type: 'key';
      keys: string[];
    }
  | {
      type: 'scroll';
      x: number;
      y: number;
      deltaY: number;
      deltaX?: number;
    }
  | {
      type: 'wait';
      ms: number;
    }
  | {
      type: 'annotate';
      annotations: ScreenAnnotation[];
      message?: string;
    }
  | {
      type: 'plugin_tool';
      pluginId: string;
      toolName: string;
      args: Record<string, unknown>;
    }
  | {
      type: 'done';
      summary: string;
      annotations?: ScreenAnnotation[];
    }
  | {
      type: 'ask_user';
      question: string;
      annotations?: ScreenAnnotation[];
    };

export type RiskLevel = 'safe' | 'moderate' | 'high';

export interface AgentPlanResponse {
  thought: string;
  statusMessage: string;
  transcript?: string;
  riskLevel: RiskLevel;
  riskReason?: string;
  requiresConfirmation?: boolean;
  annotations?: ScreenAnnotation[];
  /** Primary action (always populated for backward compatibility) */
  action: AgentAction;
  /** Optional multi-action burst executed rapidly in one roundtrip */
  actions?: AgentAction[];
  /** If true, finishes the run immediately after the burst succeeds without an extra LLM call */
  endAfterBatch?: boolean;
  /** Optional provider-side interaction ID for stateful caching (e.g. Gemini Interactions API) */
  interactionId?: string;
}

export interface PendingApproval {
  approvalId: string;
  stepNumber: number;
  action: AgentAction;
  riskLevel: RiskLevel;
  reason: string;
  statusMessage: string;
}

export interface RunStep {
  id: string;
  stepNumber: number;
  timestamp: number;
  thought: string;
  statusMessage: string;
  action: AgentAction;
  actionCount?: number;
  latencyMs?: number;
  riskLevel: RiskLevel;
  status: 'running' | 'awaiting_approval' | 'completed' | 'denied' | 'error' | 'stopped';
  resultSummary?: string;
  error?: string;
}

export type RunStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'awaiting_approval'
  | 'completed'
  | 'stopped'
  | 'error';

export interface AgentRunState {
  runId: string | null;
  status: RunStatus;
  mode: AgentMode;
  goal: string;
  currentStep: number;
  maxSteps: number;
  providerId: string;
  model: string;
  steps: RunStep[];
  awaitingReply?: boolean;
  pendingApproval?: PendingApproval;
  finalMessage?: string;
  errorMessage?: string;
}

export interface OverlayCursorState {
  x: number;
  y: number;
  visible: boolean;
  clicking?: boolean;
  clickSeq?: number;
  label?: string;
}

export interface OverlayState {
  active: boolean;
  status: RunStatus;
  mode: AgentMode;
  statusText: string;
  stepText?: string;
  cursor: OverlayCursorState;
  annotations: ScreenAnnotation[];
}

export interface PluginToolSchema {
  name: string;
  description: string;
  riskLevel?: RiskLevel;
  parameters: Record<
    string,
    {
      type: 'string' | 'number' | 'boolean' | 'object';
      description: string;
      required?: boolean;
    }
  >;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  kind: 'tool' | 'provider' | 'hybrid';
  entry?: string;
  defaultEnabled?: boolean;
  provider?: Omit<ProviderDefinition, 'isPlugin' | 'pluginId' | 'protocol'> & {
    protocol?: ProviderProtocol;
  };
  tools?: PluginToolSchema[];
}

export interface LoadedPluginInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  kind: 'tool' | 'provider' | 'hybrid';
  builtin: boolean;
  enabled: boolean;
  path?: string;
  tools: PluginToolSchema[];
  providerId?: string;
  error?: string;
}

export interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  modelUsed?: string;
}

export interface AudioInputPayload {
  base64: string;
  mimeType: string;
}

export interface UIControlTarget {
  index: number;
  role: string;
  name: string;
  /** Normalized 0..1000 center X */
  x: number;
  /** Normalized 0..1000 center Y */
  y: number;
  /** Normalized 0..1000 width */
  width: number;
  /** Normalized 0..1000 height */
  height: number;
}

export type LiveConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'acting'
  | 'error';

export interface LiveSessionState {
  status: LiveConnectionStatus;
  providerId: string;
  model: string;
  sampleRate: number;
  transcript: string;
  reply: string;
  error?: string;
}

export interface SavedWorkflow {
  name: string;
  steps: string[];
  createdAt: number;
}
