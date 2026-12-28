import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  KeyRound,
  Loader2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wifi,
  XCircle
} from 'lucide-react';
import type {
  AppSettings,
  ConnectionTestResult,
  DisplayInfo,
  ExecutionSpeed,
  ProviderDefinition
} from '../../shared/types';

interface SettingsViewProps {
  settings: AppSettings;
  providers: ProviderDefinition[];
  displays: DisplayInfo[];
  onSave: (partial: Partial<AppSettings>) => Promise<void>;
  onTestProvider: (providerId: string) => Promise<ConnectionTestResult>;
}

export function SettingsView({
  settings,
  providers,
  displays,
  onSave,
  onTestProvider
}: SettingsViewProps) {
  const [selectedId, setSelectedId] = useState(settings.activeProviderId);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [syncingModels, setSyncingModels] = useState(false);
  const [liveModelsByProvider, setLiveModelsByProvider] = useState<Record<string, string[]>>({});
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  const selectedProvider =
    providers.find((p) => p.id === selectedId) || providers[0];
  const providerCfg = settings.providers[selectedProvider.id] || {};

  const updateProviderField = async (
    field: 'apiKey' | 'baseUrl' | 'model' | 'liveModel',
    value: string
  ) => {
    // OpenSky-style smart API key recognition when user pastes a key!
    if (field === 'apiKey' && value.trim().length > 12) {
      const k = value.trim();
      const detected =
        k.startsWith('AIza')
          ? 'gemini'
          : k.startsWith('sk-ant-')
            ? 'anthropic'
            : k.startsWith('sk-or-')
              ? 'openrouter'
              : k.startsWith('gsk_')
                ? 'groq'
                : k.startsWith('xai-')
                  ? 'xai'
                  : k.startsWith('sk-proj-')
                    ? 'openai'
                    : null;
      if (detected && detected !== selectedProvider.id && providers.some((p) => p.id === detected)) {
        setSelectedId(detected);
        await onSave({
          activeProviderId: detected,
          providers: {
            [detected]: {
              ...(settings.providers[detected] || {}),
              apiKey: k
            }
          }
        });
        setSavedFlash(true);
        setTimeout(() => setSavedFlash(false), 1400);
        return;
      }
    }

    await onSave({
      providers: {
        [selectedProvider.id]: {
          ...providerCfg,
          [field]: value
        }
      }
    });
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1200);
  };

  const activateProvider = async (providerId: string) => {
    setSelectedId(providerId);
    setTestResult(null);
    setSyncNote(null);
    await onSave({ activeProviderId: providerId });
  };

  const handleFetchLiveModels = async () => {
    setSyncingModels(true);
    setSyncNote(null);
    try {
      const res = await window.aether.fetchLiveModels(selectedProvider.id);
      if (res.ok && res.models.length > 0) {
        setLiveModelsByProvider((prev) => ({
          ...prev,
          [selectedProvider.id]: res.models
        }));
      }
      setSyncNote(res.message);
    } finally {
      setSyncingModels(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await onTestProvider(selectedProvider.id);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="no-drag flex flex-1 gap-3 overflow-hidden border-t border-white/10 pt-3">
      {/* Left sidebar: Multi-AI Provider list */}
      <div className="aether-scroll flex w-48 shrink-0 flex-col gap-1 overflow-y-auto pr-1">
        <div className="mb-1 px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          AI Providers ({providers.length})
        </div>
        {providers.map((p) => {
          const isSelected = p.id === selectedProvider.id;
          const isActive = p.id === settings.activeProviderId;
          const hasKey = Boolean(settings.providers[p.id]?.apiKey);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => void activateProvider(p.id)}
              className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition ${
                isSelected
                  ? 'border-sky-400/55 bg-sky-500/15 text-white'
                  : 'border-transparent bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="truncate text-xs font-semibold">{p.shortName}</span>
                {isActive && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                {p.isPlugin ? (
                  <span className="text-purple-300">Plugin</span>
                ) : !p.requiresApiKey ? (
                  <span className="text-emerald-300">Local / Free</span>
                ) : hasKey ? (
                  <span className="text-sky-300">Key saved</span>
                ) : (
                  <span>Needs key</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Right pane: Selected provider config + General Skydive behavior */}
      <div className="aether-scroll flex flex-1 flex-col gap-3.5 overflow-y-auto pr-1">
        {/* Provider card */}
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">{selectedProvider.name}</h3>
                {selectedProvider.badge && (
                  <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                    {selectedProvider.badge}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">{selectedProvider.description}</p>
            </div>
            {selectedProvider.docsUrl && (
              <button
                type="button"
                onClick={() => void window.aether.openExternal(selectedProvider.docsUrl!)}
                className="flex shrink-0 items-center gap-1 rounded-lg bg-white/8 px-2 py-1 text-[10px] font-medium text-sky-300 hover:bg-white/14"
              >
                Get Key <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="mt-3 space-y-2.5">
            {/* API Key */}
            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-300">
                <span className="flex items-center gap-1">
                  <KeyRound className="h-3 w-3 text-sky-400" />
                  API Key {selectedProvider.requiresApiKey ? '' : '(Optional for local)'}
                </span>
                {savedFlash && <span className="text-[10px] text-emerald-300">Encrypted &amp; Saved</span>}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={providerCfg.apiKey || ''}
                  onChange={(e) => void updateProviderField('apiKey', e.target.value)}
                  placeholder={selectedProvider.apiKeyPlaceholder || 'Paste API key...'}
                  className="flex-1 rounded-lg border border-white/12 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="rounded-lg border border-white/12 bg-white/6 p-1.5 text-slate-300 hover:bg-white/12"
                >
                  {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {/* Model selector + custom override */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-300">
                  <span>Vision Model</span>
                  <button
                    type="button"
                    onClick={() => void handleFetchLiveModels()}
                    disabled={syncingModels}
                    title="Fetch live models directly from this provider's /models API"
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/15 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${syncingModels ? 'animate-spin' : ''}`} />
                    Sync Live
                  </button>
                </label>
                {(() => {
                  const liveList = liveModelsByProvider[selectedProvider.id] || [];
                  const presetIds = new Set(selectedProvider.models.map((m) => m.id));
                  const extraLive = liveList.filter((id) => !presetIds.has(id));
                  const currentModel = providerCfg.model || selectedProvider.defaultModel;
                  const knownModel = presetIds.has(currentModel) || extraLive.includes(currentModel);
                  return (
                    <select
                      value={knownModel ? currentModel : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          void updateProviderField('model', e.target.value);
                        }
                      }}
                      className="w-full rounded-lg border border-white/12 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-sky-400"
                    >
                      <optgroup label="Recommended 2026 Models">
                        {selectedProvider.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </optgroup>
                      {extraLive.length > 0 && (
                        <optgroup label={`Live Synced (${extraLive.length})`}>
                          {extraLive.map((id) => (
                            <option key={id} value={id}>
                              {id}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <option value="__custom__">Custom model ID...</option>
                    </select>
                  );
                })()}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                  Model ID (Editable)
                </label>
                <input
                  type="text"
                  value={providerCfg.model ?? selectedProvider.defaultModel}
                  onChange={(e) => void updateProviderField('model', e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-400"
                />
              </div>
            </div>
            {syncNote && <p className="text-[10px] text-sky-300/90">{syncNote}</p>}

            {/* Live Conversation WebSocket Mode (Gemini Live / OpenAI Realtime / OpenRouter Live) */}
            {selectedProvider.supportsLiveConversation && (
              <div className="rounded-lg border border-sky-400/25 bg-sky-500/10 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-sky-100">
                      Live Conversation (Real-Time WebSocket)
                    </div>
                    <p className="text-[10px] text-sky-200/75">
                      Streams live voice + 1 FPS screen directly for instant Skydive-speed replies.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.liveConversation}
                    onChange={(e) => void onSave({ liveConversation: e.target.checked })}
                    className="h-4 w-4 accent-sky-400"
                  />
                </div>
                {settings.liveConversation && selectedProvider.liveModels && (
                  <div className="mt-2">
                    <select
                      value={providerCfg.liveModel || selectedProvider.defaultLiveModel || ''}
                      onChange={(e) => void updateProviderField('liveModel', e.target.value)}
                      className="w-full rounded-lg border border-white/12 bg-slate-950 px-2 py-1 text-xs text-white outline-none focus:border-sky-400"
                    >
                      {selectedProvider.liveModels.map((lm) => (
                        <option key={lm.id} value={lm.id}>
                          {lm.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Base URL */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-300">
                API Endpoint Base URL
              </label>
              <input
                type="text"
                value={providerCfg.baseUrl ?? selectedProvider.defaultBaseUrl}
                onChange={(e) => void updateProviderField('baseUrl', e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-slate-950/90 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-400"
              />
            </div>

            {/* Test Connection button */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleTest()}
                disabled={testing}
                className="flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30 disabled:opacity-50"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wifi className="h-3.5 w-3.5" />
                )}
                Test Connection
              </button>
              {testResult && (
                <div
                  className={`flex min-w-0 flex-1 items-center gap-1.5 text-[11px] ${
                    testResult.ok ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">{testResult.message}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Speed, Safety & Display controls */}
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3.5 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Pilot Behavior &amp; Safety
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-300">
                <Gauge className="h-3 w-3 text-sky-400" />
                Cursor Speed
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950/80 p-0.5">
                {(['careful', 'balanced', 'turbo'] as ExecutionSpeed[]).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => void onSave({ speed: sp })}
                    className={`rounded-md py-1 text-[11px] font-semibold capitalize transition ${
                      settings.speed === sp
                        ? 'bg-sky-500/30 text-sky-100'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-300">
                <Monitor className="h-3 w-3 text-sky-400" />
                Target Display
              </label>
              <select
                value={settings.targetDisplayId ?? ''}
                onChange={(e) =>
                  void onSave({
                    targetDisplayId: e.target.value ? Number(e.target.value) : undefined
                  })
                }
                className="w-full rounded-lg border border-white/12 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none"
              >
                <option value="">Primary Display (Auto)</option>
                {displays.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label} ({d.width}×{d.height})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] text-slate-300">
                Max Steps per Task ({settings.maxSteps})
              </label>
              <input
                type="range"
                min={3}
                max={40}
                value={settings.maxSteps}
                onChange={(e) => void onSave({ maxSteps: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-300">Voice Language</label>
              <select
                value={settings.voiceLanguage}
                onChange={(e) => void onSave({ voiceLanguage: e.target.value })}
                className="w-full rounded-lg border border-white/12 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none"
              >
                <option value="id-ID">Bahasa Indonesia (id-ID)</option>
                <option value="en-US">English (en-US)</option>
                <option value="ja-JP">日本語 (ja-JP)</option>
                <option value="zh-CN">中文 (zh-CN)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5 pt-1 text-xs">
            {[
              {
                key: 'confirmSensitiveActions' as const,
                label: 'Confirm high-risk actions before executing (delete, payments, messages, shell)'
              },
              {
                key: 'detectMouseTakeover' as const,
                label: 'Auto-pause immediately when you move your physical mouse'
              },
              {
                key: 'hideHudFromVision' as const,
                label: 'Exclude Aether HUD & Dock from AI screenshots (clean desktop vision)'
              }
            ].map((toggle) => (
              <label
                key={toggle.key}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 hover:bg-white/[0.06]"
              >
                <span className="text-[11px] text-slate-200">{toggle.label}</span>
                <input
                  type="checkbox"
                  checked={settings[toggle.key]}
                  onChange={(e) => void onSave({ [toggle.key]: e.target.checked })}
                  className="h-3.5 w-3.5 accent-sky-400"
                />
              </label>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-lg border border-sky-400/20 bg-sky-500/8 px-3 py-2 text-[11px] text-sky-200">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Global Toggle Hotkey: <strong className="font-mono">{settings.hotkeyToggle}</strong>
            </span>
            <button
              type="button"
              onClick={() => void window.aether.previewOverlayDemo()}
              className="rounded-md bg-sky-400/25 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-400/40"
            >
              Preview HUD Overlay
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
