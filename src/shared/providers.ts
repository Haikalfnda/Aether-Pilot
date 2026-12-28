import type { AppSettings, ProviderDefinition } from './types';

export const BUILTIN_PROVIDERS: ProviderDefinition[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    description:
      'Multimodal vision + native audio understanding. Fast, accurate screen grounding with generous free/paid API tiers.',
    protocol: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    requiresApiKey: true,
    supportsNativeAudio: true,
    apiKeyPlaceholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/apikey',
    badge: 'Vision + Native Audio',
    models: [
      {
        id: 'gemini-2.5-flash',
        label: 'Gemini 2.5 Flash (Fast & Smart)',
        vision: true,
        nativeAudio: true,
        recommended: true
      },
      {
        id: 'gemini-2.5-pro',
        label: 'Gemini 2.5 Pro (Complex Tasks)',
        vision: true,
        nativeAudio: true
      },
      {
        id: 'gemini-2.0-flash',
        label: 'Gemini 2.0 Flash (Ultra Low Latency)',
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
      'Industry-leading desktop reasoning and UI precision via Anthropic Messages API.',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-5-20250929',
    requiresApiKey: true,
    apiKeyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/',
    badge: 'Best Precision',
    models: [
      {
        id: 'claude-sonnet-4-5-20250929',
        label: 'Claude Sonnet 4.5',
        vision: true,
        recommended: true
      },
      {
        id: 'claude-3-7-sonnet-latest',
        label: 'Claude 3.7 Sonnet',
        vision: true
      },
      {
        id: 'claude-3-5-haiku-latest',
        label: 'Claude 3.5 Haiku (Fast)',
        vision: true
      }
    ]
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (100+ Models)',
    shortName: 'OpenRouter',
    description:
      'Single API key to route across Gemini, Claude, Qwen2.5-VL, Llama 4, GPT, and open vision models.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    requiresApiKey: true,
    apiKeyPlaceholder: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
    badge: 'Multi-Model Hub',
    models: [
      {
        id: 'google/gemini-2.5-flash',
        label: 'Gemini 2.5 Flash (via OpenRouter)',
        vision: true,
        recommended: true
      },
      {
        id: 'anthropic/claude-sonnet-4.5',
        label: 'Claude Sonnet 4.5 (via OpenRouter)',
        vision: true
      },
      {
        id: 'qwen/qwen2.5-vl-72b-instruct',
        label: 'Qwen 2.5 VL 72B (Open Weights)',
        vision: true
      },
      {
        id: 'meta-llama/llama-4-maverick',
        label: 'Llama 4 Maverick Vision',
        vision: true
      },
      {
        id: 'openai/gpt-4.1',
        label: 'GPT-4.1 (via OpenRouter)',
        vision: true
      }
    ]
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    shortName: 'Groq',
    description:
      'Sub-second LPU vision inference with Llama 4 Vision + blazing fast Whisper voice transcription.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
    requiresApiKey: true,
    supportsWhisperStt: true,
    sttModel: 'whisper-large-v3-turbo',
    apiKeyPlaceholder: 'gsk_...',
    docsUrl: 'https://console.groq.com/keys',
    badge: 'Ultra Fast + Voice',
    models: [
      {
        id: 'meta-llama/llama-4-scout-17b-16e-instruct',
        label: 'Llama 4 Scout 17B Vision',
        vision: true,
        recommended: true
      },
      {
        id: 'meta-llama/llama-4-maverick-17b-128e-instruct',
        label: 'Llama 4 Maverick 17B Vision',
        vision: true
      }
    ]
  },
  {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    description: 'Direct OpenAI API support (optional alongside every other provider).',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1',
    requiresApiKey: true,
    supportsWhisperStt: true,
    sttModel: 'whisper-1',
    apiKeyPlaceholder: 'sk-proj-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    models: [
      { id: 'gpt-4.1', label: 'GPT-4.1', vision: true, recommended: true },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini', vision: true },
      { id: 'gpt-4o', label: 'GPT-4o', vision: true }
    ]
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    shortName: 'Grok',
    description: 'Grok multimodal vision models via xAI REST API.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-2-vision-latest',
    requiresApiKey: true,
    apiKeyPlaceholder: 'xai-...',
    docsUrl: 'https://console.x.ai/',
    models: [
      { id: 'grok-2-vision-latest', label: 'Grok 2 Vision', vision: true, recommended: true },
      { id: 'grok-4', label: 'Grok 4', vision: true }
    ]
  },
  {
    id: 'ollama',
    name: 'Ollama (Local Private AI)',
    shortName: 'Ollama',
    description:
      'Run 100% locally with zero API fees and complete privacy using Qwen2.5-VL, Llama 3.2 Vision, or Gemma 3.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5vl:7b',
    requiresApiKey: false,
    docsUrl: 'https://ollama.com/library',
    badge: 'Local & Free',
    models: [
      { id: 'qwen2.5vl:7b', label: 'Qwen 2.5 VL 7B (Best Local GUI)', vision: true, recommended: true },
      { id: 'gemma3:12b', label: 'Gemma 3 12B Vision', vision: true },
      { id: 'llama3.2-vision:11b', label: 'Llama 3.2 Vision 11B', vision: true },
      { id: 'llava:13b', label: 'LLaVA 13B', vision: true }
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
      'Connect Together, Fireworks, SiliconFlow, vLLM, LiteLLM, Azure proxy, or any self-hosted Vision LLM.',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    requiresApiKey: false,
    apiKeyPlaceholder: 'Optional API key...',
    badge: 'Any Endpoint',
    models: [
      {
        id: 'Qwen/Qwen2.5-VL-72B-Instruct',
        label: 'Custom Vision Model (Editable)',
        vision: true,
        recommended: true
      }
    ]
  }
];

export const DEFAULT_SETTINGS: AppSettings = {
  activeProviderId: 'gemini',
  providers: {
    gemini: { model: 'gemini-2.5-flash' },
    anthropic: { model: 'claude-sonnet-4-5-20250929' },
    openrouter: { model: 'google/gemini-2.5-flash' },
    groq: { model: 'meta-llama/llama-4-scout-17b-16e-instruct' },
    openai: { model: 'gpt-4.1' },
    xai: { model: 'grok-2-vision-latest' },
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5vl:7b' },
    lmstudio: { baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model' },
    custom: { baseUrl: 'https://api.together.xyz/v1', model: 'Qwen/Qwen2.5-VL-72B-Instruct' }
  },
  mode: 'autopilot',
  speed: 'balanced',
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
