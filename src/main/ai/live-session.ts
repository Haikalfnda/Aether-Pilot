import WebSocket from 'ws';
import type {
  AgentAction,
  LiveSessionState,
  ScreenAnnotation
} from '../../shared/types';
import type { AIRouter } from './router';
import type { ConfigStore } from '../config-store';
import type { PluginManager } from '../plugins/plugin-manager';
import { clampNormalized } from '../coordinate-mapper';

const DESKTOP_TOOL_SCHEMA = {
  type: 'object',
  properties: {
    statusMessage: {
      type: 'string',
      description: 'Short live HUD label describing what you are doing right now'
    },
    steps: {
      type: 'array',
      description: '1 to 6 deterministic desktop steps to execute immediately',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['click', 'move', 'drag', 'type', 'key', 'scroll', 'wait', 'annotate', 'plugin_tool']
          },
          x: { type: 'number', description: 'Normalized 0..1000 X coordinate' },
          y: { type: 'number', description: 'Normalized 0..1000 Y coordinate' },
          fromX: { type: 'number' },
          fromY: { type: 'number' },
          toX: { type: 'number' },
          toY: { type: 'number' },
          button: { type: 'string', enum: ['left', 'right', 'middle'] },
          double: { type: 'boolean' },
          label: { type: 'string' },
          text: { type: 'string' },
          pressEnter: { type: 'boolean' },
          clearFirst: { type: 'boolean' },
          keys: { type: 'array', items: { type: 'string' } },
          deltaY: { type: 'number' },
          ms: { type: 'number' },
          pluginId: { type: 'string' },
          toolName: { type: 'string' },
          args: { type: 'object' },
          riskLevel: { type: 'string', enum: ['safe', 'moderate', 'high'] },
          riskReason: { type: 'string' }
        },
        required: ['type']
      }
    }
  },
  required: ['steps']
};

export interface LiveToolExecutor {
  executeLiveBurst(params: {
    statusMessage: string;
    actions: AgentAction[];
    annotations: ScreenAnnotation[];
  }): Promise<{ summary: string; stopped?: boolean }>;
  grabCurrentFrame(): Promise<string | null>;
  clearOverlay(): void;
}

function buildLiveInstructions(pluginManager: PluginManager): string {
  const osName =
    process.platform === 'win32' ? 'Windows (Ctrl/Win)' : process.platform === 'darwin' ? 'macOS (Cmd)' : 'Linux (Ctrl)';
  const plugins = pluginManager
    .getEnabledPluginTools()
    .map((t) => `${t.pluginId}.${t.schema.name}(${Object.keys(t.schema.parameters).join(', ')})`)
    .join('; ');

  return `You are Aether Pilot, an ultra-fast real-time desktop AI copilot on ${osName}.
You receive live screen video frames and live microphone audio. Wait for a spoken or typed request — NEVER act on a screen change alone.
When the user asks you to do something, call the "desktop" tool IMMEDIATELY without narration!
Coordinates use a normalized 0..1000 grid (0,0 top-left; 500,500 center; 1000,1000 bottom-right).
Prefer fast plugin_tool calls (${plugins || 'builtin.launcher.launch_app, builtin.launcher.open_url'}) and chained steps (e.g. click + type + pressEnter) so tasks complete rapidly.
For destructive, financial, send-message, password, or shell actions, mark riskLevel:"high" and include riskReason.
After succeeding, reply in ONE short sentence in the user's language (Indonesian if Indonesian, English if English). Aether Pilot displays your replies as text.`;
}

function parseRawStep(raw: Record<string, unknown>): AgentAction {
  const type = String(raw.type || '').toLowerCase();
  switch (type) {
    case 'click':
      return {
        type: 'click',
        x: Math.round(clampNormalized(Number(raw.x ?? 500))),
        y: Math.round(clampNormalized(Number(raw.y ?? 500))),
        button: raw.button === 'right' || raw.button === 'middle' ? raw.button : 'left',
        double: Boolean(raw.double),
        label: typeof raw.label === 'string' ? raw.label : undefined
      };
    case 'move':
      return {
        type: 'move',
        x: Math.round(clampNormalized(Number(raw.x ?? 500))),
        y: Math.round(clampNormalized(Number(raw.y ?? 500))),
        label: typeof raw.label === 'string' ? raw.label : undefined
      };
    case 'drag':
      return {
        type: 'drag',
        fromX: Math.round(clampNormalized(Number(raw.fromX ?? 500))),
        fromY: Math.round(clampNormalized(Number(raw.fromY ?? 500))),
        toX: Math.round(clampNormalized(Number(raw.toX ?? 500))),
        toY: Math.round(clampNormalized(Number(raw.toY ?? 500))),
        label: typeof raw.label === 'string' ? raw.label : undefined
      };
    case 'type':
      return {
        type: 'type',
        text: String(raw.text ?? ''),
        pressEnter: Boolean(raw.pressEnter),
        clearFirst: Boolean(raw.clearFirst)
      };
    case 'key':
      return {
        type: 'key',
        keys: Array.isArray(raw.keys) ? raw.keys.map(String) : []
      };
    case 'scroll':
      return {
        type: 'scroll',
        x: Math.round(clampNormalized(Number(raw.x ?? 500))),
        y: Math.round(clampNormalized(Number(raw.y ?? 500))),
        deltaY: Number.isFinite(Number(raw.deltaY)) ? Number(raw.deltaY) : -400
      };
    case 'wait':
      return { type: 'wait', ms: Math.max(100, Math.min(5000, Number(raw.ms ?? 350))) };
    case 'plugin_tool':
      return {
        type: 'plugin_tool',
        pluginId: String(raw.pluginId ?? 'builtin.launcher'),
        toolName: String(raw.toolName ?? ''),
        args: (raw.args && typeof raw.args === 'object' ? raw.args : {}) as Record<string, unknown>
      };
    case 'annotate':
    default:
      return {
        type: 'annotate',
        annotations: [
          {
            id: `live-${Date.now()}`,
            kind: 'spotlight',
            x: Math.round(clampNormalized(Number(raw.x ?? 500))),
            y: Math.round(clampNormalized(Number(raw.y ?? 500))),
            width: 110,
            height: 44,
            label: typeof raw.label === 'string' ? raw.label : typeof raw.text === 'string' ? raw.text : 'Here',
            color: 'cyan'
          }
        ]
      };
  }
}

export function buildLiveEndpointConfig(params: {
  providerId: string;
  apiKey: string;
  model: string;
}): {
  protocol: 'gemini-bidi' | 'openai-realtime';
  url: string;
  headers: Record<string, string>;
  sampleRate: number;
} {
  if (params.providerId === 'gemini') {
    return {
      protocol: 'gemini-bidi',
      url: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(params.apiKey)}`,
      headers: {},
      sampleRate: 16000
    };
  }
  if (params.providerId === 'openrouter') {
    return {
      protocol: 'openai-realtime',
      url: `wss://openrouter.ai/api/alpha/realtime?model=${encodeURIComponent(params.model)}`,
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'HTTP-Referer': 'https://github.com/Haikalfnda/Aether-Pilot',
        'X-Title': 'Aether Pilot'
      },
      sampleRate: 24000
    };
  }
  return {
    protocol: 'openai-realtime',
    url: `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(params.model)}`,
    headers: {
      Authorization: `Bearer ${params.apiKey}`
    },
    sampleRate: 24000
  };
}

export class LiveSessionManager {
  private ws: WebSocket | null = null;
  private protocol: 'gemini-bidi' | 'openai-realtime' = 'gemini-bidi';
  private state: LiveSessionState = {
    status: 'disconnected',
    providerId: 'gemini',
    model: 'gemini-4-live',
    sampleRate: 16000,
    transcript: '',
    reply: ''
  };
  private ready = false;
  private lastVideoSentAt = 0;

  constructor(
    private configStore: ConfigStore,
    private aiRouter: AIRouter,
    private pluginManager: PluginManager,
    private executor: LiveToolExecutor,
    private onStateChange: (state: LiveSessionState) => void
  ) {}

  getState(): LiveSessionState {
    return structuredClone(this.state);
  }

  private emit(patch: Partial<LiveSessionState>): void {
    this.state = { ...this.state, ...patch };
    this.onStateChange(this.getState());
  }

  private sendJson(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  async start(): Promise<LiveSessionState> {
    this.stop();

    const settings = this.configStore.getSettings();
    const resolved = this.aiRouter.resolveProvider(settings.activeProviderId);
    if (!resolved.def.supportsLiveConversation) {
      this.emit({
        status: 'error',
        providerId: resolved.def.id,
        model: resolved.model,
        error: `${resolved.def.name} uses On-Demand mode (Live WebSocket supports Google Gemini, OpenAI, and OpenRouter).`
      });
      return this.getState();
    }

    if (!resolved.apiKey) {
      this.emit({
        status: 'error',
        providerId: resolved.def.id,
        model: resolved.def.defaultLiveModel || resolved.model,
        error: `Add your ${resolved.def.name} API key in Settings first.`
      });
      return this.getState();
    }

    const liveModel =
      settings.providers[resolved.def.id]?.liveModel ||
      resolved.def.defaultLiveModel ||
      resolved.model;

    const cfg = buildLiveEndpointConfig({
      providerId: resolved.def.id,
      apiKey: resolved.apiKey,
      model: liveModel
    });

    this.protocol = cfg.protocol;
    this.ready = false;
    this.emit({
      status: 'connecting',
      providerId: resolved.def.id,
      model: liveModel,
      sampleRate: cfg.sampleRate,
      transcript: '',
      reply: '',
      error: undefined
    });

    const instructions = buildLiveInstructions(this.pluginManager);

    return new Promise<LiveSessionState>((resolve) => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          resolve(this.getState());
        }
      };

      const timeout = setTimeout(() => {
        if (!this.ready) {
          this.emit({ status: 'error', error: 'Live WebSocket connection timed out.' });
          this.stop(true);
          finish();
        }
      }, 14000);

      const ws = new WebSocket(cfg.url, {
        headers: cfg.headers,
        perMessageDeflate: false,
        handshakeTimeout: 10000
      });
      this.ws = ws;

      ws.on('open', () => {
        if (this.ws !== ws) return;
        if (this.protocol === 'gemini-bidi') {
          this.sendJson({
            setup: {
              model: liveModel.startsWith('models/') ? liveModel : `models/${liveModel}`,
              generationConfig: {
                responseModalities: ['AUDIO'],
                mediaResolution: 'MEDIA_RESOLUTION_HIGH'
              },
              systemInstruction: { parts: [{ text: instructions }] },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              realtimeInputConfig: {
                automaticActivityDetection: { silenceDurationMs: 280 }
              },
              contextWindowCompression: { slidingWindow: {} },
              tools: [
                {
                  functionDeclarations: [
                    {
                      name: 'desktop',
                      description:
                        'Execute 1 to 6 desktop actions (click, type, key, scroll, plugin_tool, annotate) immediately on screen.',
                      parametersJsonSchema: DESKTOP_TOOL_SCHEMA,
                      behavior: 'NON_BLOCKING'
                    }
                  ]
                }
              ]
            }
          });
        } else {
          this.sendJson({
            type: 'session.update',
            session: {
              type: 'realtime',
              output_modalities: resolved.def.id === 'openrouter' ? ['audio'] : ['text'],
              instructions,
              tools: [
                {
                  type: 'function',
                  name: 'desktop',
                  description:
                    'Execute 1 to 6 desktop actions (click, type, key, scroll, plugin_tool, annotate) immediately on screen.',
                  parameters: DESKTOP_TOOL_SCHEMA
                }
              ],
              audio: {
                input: {
                  format: { type: 'audio/pcm', rate: 24000 },
                  turn_detection: {
                    type: 'server_vad',
                    silence_duration_ms: 280
                  }
                }
              }
            }
          });
        }
      });

      ws.on('message', (raw) => {
        if (this.ws !== ws) return;
        try {
          const msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
          if (this.protocol === 'gemini-bidi') {
            void this.handleGeminiEvent(msg, () => {
              clearTimeout(timeout);
              finish();
            });
          } else {
            void this.handleRealtimeEvent(msg, () => {
              clearTimeout(timeout);
              finish();
            });
          }
        } catch {
          // ignore malformed frames
        }
      });

      ws.on('unexpected-response', (_req, res) => {
        clearTimeout(timeout);
        const code = res.statusCode || 0;
        const hint =
          code === 401 || code === 403
            ? `Check your ${resolved.def.name} API key and Live model access (${liveModel}).`
            : code === 429
              ? 'Live API rate limit reached. Try again shortly.'
              : `Live connection refused (HTTP ${code}).`;
        this.emit({ status: 'error', error: hint });
        this.stop(true);
        finish();
      });

      ws.on('error', (err) => {
        clearTimeout(timeout);
        if (this.ws !== ws) return;
        this.emit({
          status: 'error',
          error: `Live connection error: ${err.message || 'Check network & API key.'}`
        });
        this.stop(true);
        finish();
      });

      ws.on('close', (code, reasonBuf) => {
        clearTimeout(timeout);
        if (this.ws !== ws) return;
        const reason = reasonBuf?.toString('utf8') || '';
        this.ws = null;
        this.ready = false;
        if (this.state.status !== 'disconnected' && this.state.status !== 'error') {
          this.emit({
            status: code === 1000 ? 'disconnected' : 'error',
            error:
              code === 1000
                ? undefined
                : reason
                  ? `Live session closed (${code}): ${reason.slice(0, 140)}`
                  : `Live session disconnected (${code}). Click Mic to reconnect.`
          });
        }
        finish();
      });
    });
  }

  private async handleGeminiEvent(
    e: Record<string, unknown>,
    onReady: () => void
  ): Promise<void> {
    if (e.setupComplete) {
      this.ready = true;
      this.emit({ status: 'listening', error: undefined });
      onReady();
      // Immediately push initial screen frame so Gemini sees the desktop right away
      const frame = await this.executor.grabCurrentFrame();
      if (frame) this.sendVideoFrame(frame, true);
      return;
    }

    const serverContent = e.serverContent as Record<string, unknown> | undefined;
    if (serverContent) {
      const inTx = (serverContent.inputTranscription as { text?: string } | undefined)?.text;
      if (inTx) {
        this.emit({
          status: 'thinking',
          transcript: `${this.state.transcript}${inTx}`.trim()
        });
      }
      const outTx = (serverContent.outputTranscription as { text?: string } | undefined)?.text;
      if (outTx) {
        this.emit({ reply: `${this.state.reply}${outTx}`.trim() });
      }
      const modelTurn = serverContent.modelTurn as { parts?: Array<{ text?: string; thought?: boolean }> } | undefined;
      if (Array.isArray(modelTurn?.parts)) {
        const visible = modelTurn.parts
          .filter((p) => typeof p.text === 'string' && !p.thought)
          .map((p) => p.text)
          .join('');
        if (visible && !this.state.reply) {
          this.emit({ reply: visible.trim() });
        }
      }
      if (serverContent.turnComplete) {
        this.emit({ status: 'listening' });
      }
      if (serverContent.interrupted) {
        this.emit({ status: 'listening', reply: '' });
      }
    }

    const toolCall = e.toolCall as
      | { functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> }
      | undefined;
    if (toolCall?.functionCalls?.length) {
      await this.executeToolCallsGemini(toolCall.functionCalls);
    }
  }

  private async executeToolCallsGemini(
    calls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }>
  ): Promise<void> {
    this.emit({ status: 'acting', reply: '' });
    const responses: Array<Record<string, unknown>> = [];
    let stopped = false;

    for (const call of calls) {
      const args = call.args || {};
      const rawSteps = Array.isArray(args.steps) ? (args.steps as Record<string, unknown>[]) : [];
      const actions = rawSteps.slice(0, 6).map(parseRawStep);
      const statusMessage =
        typeof args.statusMessage === 'string' ? args.statusMessage : 'Executing live step...';
      const annotations: ScreenAnnotation[] = actions
        .filter((a): a is Extract<AgentAction, { type: 'click' | 'move' }> => a.type === 'click' || a.type === 'move')
        .map((a, idx) => ({
          id: `live-ann-${idx}`,
          kind: 'box',
          x: a.x,
          y: a.y,
          width: 90,
          height: 38,
          label: a.label || statusMessage,
          color: 'cyan'
        }));

      const outcome = await this.executor.executeLiveBurst({
        statusMessage,
        actions,
        annotations
      });
      if (outcome.stopped) stopped = true;

      responses.push({
        id: call.id,
        name: call.name || 'desktop',
        scheduling: 'SILENT',
        response: { output: outcome.summary }
      });
    }

    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.sendJson({ toolResponse: { functionResponses: responses } });
    if (!stopped) {
      const freshFrame = await this.executor.grabCurrentFrame();
      if (freshFrame) {
        this.sendJson({
          clientContent: {
            turns: [
              {
                role: 'user',
                parts: [
                  { inlineData: { mimeType: 'image/jpeg', data: freshFrame } },
                  {
                    text: 'Screen after that step. If the task is done, answer in one short sentence. Otherwise call desktop for the next step.'
                  }
                ]
              }
            ],
            turnComplete: true
          }
        });
      }
      this.emit({ status: 'thinking' });
    } else {
      this.emit({ status: 'listening' });
    }
  }

  private async handleRealtimeEvent(
    e: Record<string, unknown>,
    onReady: () => void
  ): Promise<void> {
    const type = String(e.type || '');
    if (type === 'session.updated' || type === 'session.created') {
      if (!this.ready) {
        this.ready = true;
        this.emit({ status: 'listening', error: undefined });
        onReady();
        const frame = await this.executor.grabCurrentFrame();
        if (frame) this.sendVideoFrame(frame, true);
      }
      return;
    }

    if (type === 'input_audio_buffer.speech_started') {
      this.emit({ status: 'listening', transcript: '', reply: '' });
      return;
    }

    if (type === 'input_audio_buffer.speech_stopped') {
      this.emit({ status: 'thinking' });
      return;
    }

    if (type === 'conversation.item.input_audio_transcription.completed') {
      const tx = String(e.transcript || '').trim();
      if (tx) this.emit({ transcript: tx });
      return;
    }

    if (type === 'response.output_text.delta' || type === 'response.output_audio_transcript.delta') {
      const delta = String(e.delta || '');
      if (delta) this.emit({ reply: `${this.state.reply}${delta}` });
      return;
    }

    if (type === 'response.done') {
      const resp = e.response as { output?: Array<Record<string, unknown>> } | undefined;
      const calls = (resp?.output || []).filter((o) => o.type === 'function_call');
      if (calls.length > 0) {
        this.emit({ status: 'acting' });
        for (const call of calls) {
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(String(call.arguments || '{}'));
          } catch {
            // ignore
          }
          const rawSteps = Array.isArray(parsed.steps) ? (parsed.steps as Record<string, unknown>[]) : [];
          const actions = rawSteps.slice(0, 6).map(parseRawStep);
          const outcome = await this.executor.executeLiveBurst({
            statusMessage: String(parsed.statusMessage || 'Executing...'),
            actions,
            annotations: []
          });
          this.sendJson({
            type: 'conversation.item.create',
            item: {
              type: 'function_call_output',
              call_id: call.call_id,
              output: outcome.summary
            }
          });
        }
        const freshFrame = await this.executor.grabCurrentFrame();
        if (freshFrame) this.sendVideoFrame(freshFrame, true);
        this.sendJson({ type: 'response.create' });
        this.emit({ status: 'thinking' });
      } else {
        this.emit({ status: 'listening' });
      }
    }
  }

  sendAudioChunk(pcmBase64: string): void {
    if (!this.ready || !pcmBase64) return;
    if (this.protocol === 'gemini-bidi') {
      this.sendJson({
        realtimeInput: {
          audio: { mimeType: 'audio/pcm;rate=16000', data: pcmBase64 }
        }
      });
    } else {
      this.sendJson({ type: 'input_audio_buffer.append', audio: pcmBase64 });
    }
  }

  sendVideoFrame(jpegBase64: string, force = false): void {
    if (!this.ready || !jpegBase64) return;
    const now = Date.now();
    if (!force && now - this.lastVideoSentAt < 950) return;
    this.lastVideoSentAt = now;

    if (this.protocol === 'gemini-bidi') {
      this.sendJson({
        realtimeInput: {
          video: { mimeType: 'image/jpeg', data: jpegBase64 }
        }
      });
    } else {
      this.sendJson({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_image', image_url: `data:image/jpeg;base64,${jpegBase64}` }]
        }
      });
    }
  }

  async sendText(text: string, jpegBase64?: string): Promise<void> {
    if (!this.ready) {
      const started = await this.start();
      if (started.status === 'error') return;
    }
    const frame = jpegBase64 || (await this.executor.grabCurrentFrame());
    this.emit({ status: 'thinking', transcript: text, reply: '' });

    if (this.protocol === 'gemini-bidi') {
      const parts: Array<Record<string, unknown>> = [];
      if (frame) parts.push({ inlineData: { mimeType: 'image/jpeg', data: frame } });
      parts.push({ text });
      this.sendJson({
        clientContent: {
          turns: [{ role: 'user', parts }],
          turnComplete: true
        }
      });
    } else {
      if (frame) this.sendVideoFrame(frame, true);
      this.sendJson({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text }]
        }
      });
      this.sendJson({ type: 'response.create' });
    }
  }

  stop(preserveError = false): void {
    this.ready = false;
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        sock.close(1000);
      } catch {
        // ignore
      }
    }
    if (!preserveError) {
      this.emit({
        status: 'disconnected',
        error: undefined
      });
    }
  }
}
