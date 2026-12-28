import type { AppSettings, ProviderDefinition } from './types';

export const BUILTIN_PROVIDERS: ProviderDefinition[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    description:
      'Google Gemini Interactions API (/v1beta/interactions) with multimodal vision + native audio (1M context).',
    protocol: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-3.5-flash-lite',
    requiresApiKey: true,
    supportsNativeAudio: true,
    supportsLiveConversation: true,
    defaultLiveModel: 'gemini-4-live',
    liveModels: [
      { id: 'gemini-4-live', label: 'Gemini 4 Live (Real-Time Voice + Screen)', vision: true, nativeAudio: true, recommended: true },
      { id: 'gemini-3.8-live', label: 'Gemini 3.8 Live (Fast Real-Time)', vision: true, nativeAudio: true }
    ],
    apiKeyPlaceholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/apikey',
    badge: 'Interactions API · Native Audio',
    models: [
      {
        id: 'gemini-3.5-flash-lite',
        label: 'Gemini 3.5 Flash-Lite (Recommended Default)',
        vision: true,
        nativeAudio: true,
        recommended: true
      },
      {
        id: 'gemini-3.8-flash',
        label: 'Gemini 3.8 Flash (Workhorse GA)',
        vision: true,
        nativeAudio: true
      },
      {
        id: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen (Agentic Default)',
        vision: true,
        nativeAudio: true
      },
      {
        id: 'gemini-4-neon',
        label: 'Gemini 4 Neon (Fast Frontier)',
        vision: true,
        nativeAudio: true
      },
      {
        id: 'gemini-4-carbon',
        label: 'Gemini 4 Carbon (Flagship Reasoning)',
        vision: true,
        nativeAudio: true
      },
      {
        id: 'gemini-helium',
        label: 'Gemini Helium (High Efficiency)',
        vision: true,
        nativeAudio: true
      }
    ]
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    description:
      'Claude 5.6 / 5.5 family via Anthropic Messages API (anthropic-version: 2026-10-21, 1M context).',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-5-6',
    requiresApiKey: true,
    apiKeyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/',
    badge: 'Claude 5.6 · API 2026-10-21',
    models: [
      {
        id: 'claude-sonnet-5-6',
        label: 'Claude Sonnet 5.6 (Recommended)',
        vision: true,
        recommended: true
      },
      {
        id: 'claude-opus-5-6',
        label: 'Claude Opus 5.6 (Deep Spatial & Agent)',
        vision: true
      },
      {
        id: 'claude-fable-5-2',
        label: 'Claude Fable 5.2 (Long-Horizon)',
        vision: true
      },
      {
        id: 'claude-haiku-5-5',
        label: 'Claude Haiku 5.5 (Fast & Light)',
        vision: true
      }
    ]
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (100+ Models)',
    shortName: 'OpenRouter',
    description:
      'Single API key routing across Gemini 4, Claude 5.6, GPT-6, Grok 4.7, and Qwen3-VL.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-4-hydrogen',
    requiresApiKey: true,
    supportsLiveConversation: true,
    defaultLiveModel: 'google/gemini-3.8-live',
    liveModels: [
      { id: 'google/gemini-3.8-live', label: 'Gemini 3.8 Live (via OpenRouter Realtime)', vision: true, nativeAudio: true, recommended: true }
    ],
    apiKeyPlaceholder: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
    badge: 'Multi-Model Hub',
    models: [
      {
        id: 'google/gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen (via OpenRouter)',
        vision: true,
        recommended: true
      },
      {
        id: 'anthropic/claude-sonnet-5-6',
        label: 'Claude Sonnet 5.6 (via OpenRouter)',
        vision: true
      },
      {
        id: 'openai/gpt-6.1-terra',
        label: 'GPT-6.1 Terra (via OpenRouter)',
        vision: true
      },
      {
        id: 'x-ai/grok-4.7',
        label: 'Grok 4.7 (via OpenRouter)',
        vision: true
      },
      {
        id: 'qwen/qwen3-vl-235b-a22b-instruct',
        label: 'Qwen3-VL 235B (Open Weights)',
        vision: true
      }
    ]
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    shortName: 'Groq',
    description:
      'Ultra-low latency LPU vision inference with Qwen 3.8 Multimodal + Whisper Turbo voice STT.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'qwen/qwen3.8-27b',
    requiresApiKey: true,
    supportsWhisperStt: true,
    sttModel: 'whisper-large-v3-turbo',
    apiKeyPlaceholder: 'gsk_...',
    docsUrl: 'https://console.groq.com/keys',
    badge: 'LPU Fast + Whisper',
    models: [
      {
        id: 'qwen/qwen3.8-27b',
        label: 'Qwen 3.8 27B Vision (Recommended)',
        vision: true,
        recommended: true
      },
      {
        id: 'meta-llama/llama-4-maverick-17b-128e-instruct',
        label: 'Llama 4 Maverick 17B Vision',
        vision: true
      },
      {
        id: 'meta-llama/llama-4-scout-17b-16e-instruct',
        label: 'Llama 4 Scout 17B Vision',
        vision: true
      }
    ]
  },
  {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    description:
      'GPT-6 frontier multimodal family with native vision, computer-use precision, and Whisper STT.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6.1-terra',
    requiresApiKey: true,
    supportsWhisperStt: true,
    supportsLiveConversation: true,
    defaultLiveModel: 'gpt-realtime-2.1',
    liveModels: [
      { id: 'gpt-realtime-2.1', label: 'GPT-Realtime 2.1 (OpenAI Live)', vision: true, nativeAudio: true, recommended: true },
      { id: 'gpt-realtime-2.1-mini', label: 'GPT-Realtime 2.1 Mini (Low Cost)', vision: true, nativeAudio: true }
    ],
    sttModel: 'whisper-1',
    apiKeyPlaceholder: 'sk-proj-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    badge: 'GPT-6 Family',
    models: [
      {
        id: 'gpt-6.1-terra',
        label: 'GPT-6.1 Terra (Visual & Computer Use)',
        vision: true,
        recommended: true
      },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol (General Flagship)', vision: true },
      { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra (Max Reasoning)', vision: true },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna (Ultra Fast)', vision: true }
    ]
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    shortName: 'Grok',
    description: 'Grok 4.7 & 4.6 native multimodal vision models via xAI API (500K context).',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-4.7',
    requiresApiKey: true,
    apiKeyPlaceholder: 'xai-...',
    docsUrl: 'https://console.x.ai/',
    badge: 'Grok 4.7',
    models: [
      { id: 'grok-4.7', label: 'Grok 4.7 (Flagship Multimodal)', vision: true, recommended: true },
      { id: 'grok-4.7-latest', label: 'Grok 4.7 Latest Alias', vision: true },
      { id: 'grok-4.6', label: 'Grok 4.6', vision: true }
    ]
  },
  {
    id: 'ollama',
    name: 'Ollama (Local Private AI)',
    shortName: 'Ollama',
    description:
      'Run 100% locally with zero API fees using Qwen3-VL (top local GUI grounding) or Gemma 3.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen3-vl:8b',
    requiresApiKey: false,
    docsUrl: 'https://ollama.com/library/qwen3-vl',
    badge: 'Qwen3-VL · Free Local',
    models: [
      { id: 'qwen3-vl:8b', label: 'Qwen3-VL 8B (Best Local GUI Agent)', vision: true, recommended: true },
      { id: 'qwen3-vl:32b', label: 'Qwen3-VL 32B (High Precision)', vision: true },
      { id: 'qwen3-vl:4b', label: 'Qwen3-VL 4B (Lightweight)', vision: true },
      { id: 'gemma3:12b', label: 'Gemma 3 12B Vision', vision: true }
    ]
  },
  {
    id: 'lmstudio',
    name: 'LM Studio (Local)',
    shortName: 'LM Studio',
    description: 'Connect to any vision model hosted locally in LM Studio.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    requiresApiKey: false,
    docsUrl: 'https://lmstudio.ai/',
    badge: 'Local',
    models: [{ id: 'local-model', label: 'Active LM Studio Model', vision: true, recommended: true }]
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible API',
    shortName: 'Custom API',
    description:
      'Connect Together, Fireworks, SiliconFlow, DeepSeek, vLLM, LiteLLM, Azure, or any self-hosted Vision LLM.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'Qwen/Qwen3-VL-235B-A22B-Instruct',
    requiresApiKey: false,
    apiKeyPlaceholder: 'Optional API key...',
    badge: 'Any Endpoint',
    models: [
      {
        id: 'Qwen/Qwen3-VL-235B-A22B-Instruct',
        label: 'Qwen3-VL 235B (Editable)',
        vision: true,
        recommended: true
      }
    ]
  }
];

/**
 * Maps legacy 2025 default model IDs to their latest 2026 replacements during config migration.
 */
export const LEGACY_MODEL_MIGRATIONS: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'claude-sonnet-4-5-20250929': 'claude-sonnet-5-6',
  'claude-3-7-sonnet-latest': 'claude-sonnet-5-6',
  'claude-3-5-haiku-latest': 'claude-haiku-5-5',
  'google/gemini-2.5-flash': 'google/gemini-4-hydrogen',
  'anthropic/claude-sonnet-4.5': 'anthropic/claude-sonnet-5-6',
  'meta-llama/llama-4-scout-17b-16e-instruct': 'qwen/qwen3.8-27b',
  'gpt-4.1': 'gpt-6.1-terra',
  'gpt-4.1-mini': 'gpt-6-luna',
  'gpt-4o': 'gpt-6.2-sol',
  'grok-2-vision-latest': 'grok-4.7',
  'grok-4': 'grok-4.7',
  'qwen2.5vl:7b': 'qwen3-vl:8b',
  'Qwen/Qwen2.5-VL-72B-Instruct': 'Qwen/Qwen3-VL-235B-A22B-Instruct'
};

export const DEFAULT_SETTINGS: AppSettings = {
  activeProviderId: 'gemini',
  providers: {
    gemini: { model: 'gemini-3.5-flash-lite' },
    anthropic: { model: 'claude-sonnet-5-6' },
    openrouter: { model: 'google/gemini-4-hydrogen' },
    groq: { model: 'qwen/qwen3.8-27b' },
    openai: { model: 'gpt-6.1-terra' },
    xai: { model: 'grok-4.7' },
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen3-vl:8b' },
    lmstudio: { baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model' },
    custom: { baseUrl: 'https://api.together.xyz/v1', model: 'Qwen/Qwen3-VL-235B-A22B-Instruct' }
  },
  mode: 'autopilot',
  speed: 'turbo',
  liveConversation: true,
  maxSteps: 15,
  confirmSensitiveActions: true,
  detectMouseTakeover: true,
  hideHudFromVision: true,
  voiceLanguage: 'id-ID',
  hotkeyToggle: 'CommandOrControl+Shift+Space',
  enabledPlugins: {
    'builtin.clipboard': true,
    'builtin.launcher': true,
    'builtin.shell': false
  }
};
