import { BUILTIN_PROVIDERS } from '../../shared/providers';
import type {
  AgentMode,
  AgentPlanResponse,
  AudioInputPayload,
  ConnectionTestResult,
  ProviderDefinition
} from '../../shared/types';
import type { ConfigStore } from '../config-store';
import type { PluginManager } from '../plugins/plugin-manager';
import type { HistorySummaryItem, LiveModelsResult, PlanStepRequest } from './adapter';
import { AnthropicAdapter } from './anthropic-adapter';
import { GeminiAdapter } from './gemini-adapter';
import { OpenAICompatibleAdapter } from './openai-compat-adapter';

export class AIRouter {
  private gemini = new GeminiAdapter();
  private anthropic = new AnthropicAdapter();
  private openaiCompat = new OpenAICompatibleAdapter();

  constructor(
    private configStore: ConfigStore,
    private pluginManager: PluginManager
  ) {}

  getAllProviders(): ProviderDefinition[] {
    return [...BUILTIN_PROVIDERS, ...this.pluginManager.getPluginProviders()];
  }

  resolveProvider(providerId: string): {
    def: ProviderDefinition;
    apiKey: string;
    baseUrl: string;
    model: string;
    customHeaders?: Record<string, string>;
  } {
    const all = this.getAllProviders();
    const def = all.find((p) => p.id === providerId) || BUILTIN_PROVIDERS[0];
    const settings = this.configStore.getSettings();
    const userCfg = settings.providers[def.id] || {};
    const apiKey = this.configStore.resolveApiKey(def.id);
    const baseUrl = (userCfg.baseUrl || def.defaultBaseUrl).trim();
    const model = (userCfg.model || def.defaultModel).trim();

    return {
      def,
      apiKey,
      baseUrl,
      model,
      customHeaders: userCfg.customHeaders
    };
  }

  /**
   * Resolves a voice command into text when the active provider does not support native audio input.
   * For Gemini, audio is passed natively inline alongside the screenshot!
   */
  async transcribeIfNeeded(
    providerId: string,
    audio: AudioInputPayload | undefined,
    language: string
  ): Promise<{ goalText?: string; passthroughAudio?: AudioInputPayload }> {
    if (!audio) return {};

    const resolved = this.resolveProvider(providerId);
    if (resolved.def.supportsNativeAudio) {
      return { passthroughAudio: audio };
    }

    // Try Whisper STT via active provider first, then Groq, then OpenAI if user configured one
    const candidates = [providerId, 'groq', 'openai'];
    for (const candidateId of candidates) {
      const candidate = this.resolveProvider(candidateId);
      if (candidate.def.supportsWhisperStt && candidate.apiKey && candidate.def.sttModel) {
        const transcript = await this.openaiCompat.transcribeAudio({
          audio,
          apiKey: candidate.apiKey,
          baseUrl: candidate.baseUrl,
          sttModel: candidate.def.sttModel,
          language
        });
        if (transcript) {
          return { goalText: transcript };
        }
      }
    }

    throw new Error(
      `Active provider (${resolved.def.name}) does not support native audio. Add a Gemini, Groq, or OpenAI key for voice commands, or type your command directly.`
    );
  }

  async planStep(params: {
    providerId: string;
    systemPrompt: string;
    goal: string;
    mode: AgentMode;
    screenshotBase64: string;
    screenshotMimeType: string;
    history: HistorySummaryItem[];
    userFeedback?: string;
    audio?: AudioInputPayload;
    previousInteractionId?: string;
    signal?: AbortSignal;
  }): Promise<AgentPlanResponse> {
    const resolved = this.resolveProvider(params.providerId);
    const req: PlanStepRequest = {
      systemPrompt: params.systemPrompt,
      goal: params.goal,
      mode: params.mode,
      screenshotBase64: params.screenshotBase64,
      screenshotMimeType: params.screenshotMimeType,
      history: params.history,
      userFeedback: params.userFeedback,
      audio: params.audio,
      previousInteractionId: params.previousInteractionId,
      apiKey: resolved.apiKey,
      baseUrl: resolved.baseUrl,
      model: resolved.model,
      customHeaders: resolved.customHeaders,
      signal: params.signal
    };

    if (resolved.def.protocol === 'plugin') {
      const customHandler = this.pluginManager.getExternalProviderHandler(resolved.def.id);
      if (!customHandler) {
        throw new Error(`Provider plugin "${resolved.def.name}" is missing a planStep() handler.`);
      }
      return customHandler.planStep(req);
    }

    switch (resolved.def.protocol) {
      case 'gemini':
        return this.gemini.planStep(req);
      case 'anthropic':
        return this.anthropic.planStep(req);
      case 'openai-compatible':
      default:
        return this.openaiCompat.planStep(req);
    }
  }

  async testConnection(providerId: string): Promise<ConnectionTestResult> {
    const resolved = this.resolveProvider(providerId);
    const testParams = {
      apiKey: resolved.apiKey,
      baseUrl: resolved.baseUrl,
      model: resolved.model,
      customHeaders: resolved.customHeaders
    };

    if (resolved.def.protocol === 'plugin') {
      const handler = this.pluginManager.getExternalProviderHandler(resolved.def.id);
      if (handler?.testConnection) {
        return handler.testConnection(testParams);
      }
      return {
        ok: true,
        latencyMs: 0,
        modelUsed: resolved.model,
        message: `Plugin provider "${resolved.def.name}" loaded (no custom testConnection hook).`
      };
    }

    switch (resolved.def.protocol) {
      case 'gemini':
        return this.gemini.testConnection(testParams);
      case 'anthropic':
        return this.anthropic.testConnection(testParams);
      case 'openai-compatible':
      default:
        return this.openaiCompat.testConnection(testParams);
    }
  }

  async listLiveModels(providerId: string): Promise<LiveModelsResult> {
    const resolved = this.resolveProvider(providerId);
    const params = {
      apiKey: resolved.apiKey,
      baseUrl: resolved.baseUrl,
      customHeaders: resolved.customHeaders
    };

    switch (resolved.def.protocol) {
      case 'gemini':
        return this.gemini.listModels(params);
      case 'anthropic':
        return this.anthropic.listModels(params);
      case 'openai-compatible':
      case 'plugin':
      default:
        return this.openaiCompat.listModels(params);
    }
  }
}
