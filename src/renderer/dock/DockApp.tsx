import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Compass,
  Eraser,
  Eye,
  EyeOff,
  Hash,
  MessageSquare,
  Mic,
  Minus,
  Plug,
  Radio,
  Send,
  Settings,
  Sparkles,
  Square,
  X,
  Zap
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../shared/providers';
import type {
  AgentMode,
  AgentRunState,
  AppSettings,
  AudioInputPayload,
  DisplayInfo,
  ExecutionSpeed,
  LiveSessionState,
  LoadedPluginInfo,
  ProviderDefinition,
  SavedWorkflow
} from '../../shared/types';
import { LiveAudioStreamer } from './live-audio-streamer';
import { PluginsView } from './PluginsView';
import { SafetyApprovalCard } from './SafetyApprovalCard';
import { SettingsView } from './SettingsView';
import { TimelinePanel } from './TimelinePanel';
import { useLiveVision } from './useLiveVision';
import { SkydiveVoiceRecorder } from './voice-recorder';

type ActiveSheet = 'none' | 'reply' | 'timeline' | 'settings' | 'plugins';

const INITIAL_RUN: AgentRunState = {
  runId: null,
  status: 'idle',
  mode: 'autopilot',
  goal: '',
  currentStep: 0,
  maxSteps: 15,
  providerId: 'gemini',
  model: 'gemini-3.5-flash-lite',
  steps: []
};

const INITIAL_LIVE: LiveSessionState = {
  status: 'disconnected',
  providerId: 'gemini',
  model: 'gemini-4-live',
  sampleRate: 16000,
  transcript: '',
  reply: ''
};

const SPEED_CYCLE: ExecutionSpeed[] = ['turbo', 'balanced', 'careful'];

function MountainWaveform({ level, active }: { level: number; active: boolean }) {
  const amp = active ? Math.max(0.18, level) : 0.12;
  const h1 = Math.round(6 + amp * 12);
  const h2 = Math.round(9 + amp * 16);
  const h3 = Math.round(7 + amp * 13);
  return (
    <svg width="84" height="26" viewBox="0 0 84 26" className="shrink-0">
      <path
        d={`M2 23 Q 14 ${23 - h1} 24 23 T 44 ${23 - h2} T 64 ${23 - h3} T 82 23`}
        fill="none"
        stroke="url(#aetherWaveGrad)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient id="aetherWaveGrad" x1="0" y1="0" x2="84" y2="0">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#C084FC" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function DockApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [providers, setProviders] = useState<ProviderDefinition[]>([]);
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [plugins, setPlugins] = useState<LoadedPluginInfo[]>([]);
  const [workflows, setWorkflows] = useState<SavedWorkflow[]>([]);
  const [runState, setRunState] = useState<AgentRunState>(INITIAL_RUN);
  const [liveState, setLiveState] = useState<LiveSessionState>(INITIAL_LIVE);
  const [sheet, setSheet] = useState<ActiveSheet>('none');

  const [input, setInput] = useState('');
  const [typingFocused, setTypingFocused] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [vadRecording, setVadRecording] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);

  const liveStreamerRef = useRef<LiveAudioStreamer | null>(null);
  const vadRecorderRef = useRef<SkydiveVoiceRecorder | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const liveVisionEnabled = settings.liveVision !== false;
  const liveVision = useLiveVision(liveVisionEnabled, settings.targetDisplayId);

  const activeProvider =
    providers.find((p) => p.id === settings.activeProviderId) || providers[0];
  const canUseLiveWs = Boolean(
    settings.liveConversation && activeProvider?.supportsLiveConversation
  );
  const isLiveWsActive =
    liveState.status === 'connecting' ||
    liveState.status === 'listening' ||
    liveState.status === 'thinking' ||
    liveState.status === 'acting';
  const isAgentBusy =
    runState.status === 'running' ||
    runState.status === 'awaiting_approval' ||
    runState.status === 'paused';
  const isAnythingActive = isLiveWsActive || isAgentBusy || vadRecording;

  const refreshMeta = async () => {
    const [s, p, d, pl, st, lv, wf] = await Promise.all([
      window.aether.getSettings(),
      window.aether.getProviders(),
      window.aether.getDisplays(),
      window.aether.listPlugins(),
      window.aether.getAgentState(),
      window.aether.getLiveState(),
      window.aether.listWorkflows()
    ]);
    setSettings(s);
    setProviders(p);
    setDisplays(d);
    setPlugins(pl);
    setWorkflows(wf || []);
    if (st) setRunState(st);
    if (lv) setLiveState(lv);
  };

  useEffect(() => {
    void refreshMeta();
    const unsubAgent = window.aether.onAgentState((next) => {
      setRunState(next);
      if (next.status === 'awaiting_approval' || next.status === 'paused' || next.status === 'error') {
        setSheet('timeline');
      } else if (next.status === 'completed' && next.finalMessage) {
        setSheet((prev) => (prev === 'none' ? 'reply' : prev));
      }
    });
    const unsubLive = window.aether.onLiveState((next) => {
      setLiveState(next);
      if (next.status === 'error' || next.reply) {
        setSheet((prev) => (prev === 'none' ? 'reply' : prev));
      }
      if (next.status === 'disconnected' || next.status === 'error') {
        liveStreamerRef.current?.stop();
        liveStreamerRef.current = null;
        setVoiceLevel(0);
      }
    });
    return () => {
      unsubAgent();
      unsubLive();
      liveStreamerRef.current?.stop();
      vadRecorderRef.current?.cancel();
    };
  }, []);

  // Stream live 1 FPS JPEG screen frames while Live WebSocket session is active!
  useEffect(() => {
    if (!isLiveWsActive || liveState.status === 'connecting') return;
    const timer = window.setInterval(() => {
      const b64 = liveVision.grabFrameNow();
      if (b64) window.aether.sendLiveVideoFrame(b64);
    }, 1000);
    return () => clearInterval(timer);
  }, [isLiveWsActive, liveState.status, liveVision]);

  // OpenSky-style compact pill resizing: tiny ~430x66 pill when idle, expands smoothly only when needed!
  useEffect(() => {
    const isExpandedPill = typingFocused || input.length > 0 || isAnythingActive;
    const sizes: Record<ActiveSheet, [number, number]> = {
      none: [isExpandedPill ? 540 : 440, 74],
      reply: [560, 224],
      timeline: [680, 440],
      settings: [740, 560],
      plugins: [720, 520]
    };
    const [w, h] = sizes[sheet];
    void window.aether.resizeDock(w, h);
  }, [sheet, typingFocused, input.length, isAnythingActive]);

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const updated = await window.aether.saveSettings(partial);
    setSettings(updated);
    const latestProviders = await window.aether.getProviders();
    setProviders(latestProviders);
  };

  const stopEverything = async () => {
    setMicNote(null);
    liveStreamerRef.current?.stop();
    liveStreamerRef.current = null;
    vadRecorderRef.current?.cancel();
    vadRecorderRef.current = null;
    setVadRecording(false);
    setVoiceLevel(0);
    await window.aether.stopLiveSession();
    await window.aether.stopAgent();
  };

  const startLiveConversation = async () => {
    setMicNote(null);
    const started = await window.aether.startLiveSession();
    if (started.status === 'error') {
      setMicNote(started.error || 'Live session failed');
      setSheet('reply');
      return;
    }
    try {
      const streamer = new LiveAudioStreamer();
      await streamer.start(
        started.sampleRate || 16000,
        (chunk) => window.aether.sendLiveAudioChunk(chunk),
        (lvl) => setVoiceLevel(lvl)
      );
      liveStreamerRef.current = streamer;
    } catch (err) {
      setMicNote(err instanceof Error ? err.message : 'Microphone blocked');
      await window.aether.stopLiveSession();
    }
  };

  const startVadVoice = async () => {
    setMicNote(null);
    try {
      const rec = new SkydiveVoiceRecorder(
        {
          onLevel: (lvl) => setVoiceLevel(lvl),
          onSpeechDetected: () => {},
          onAutoFinish: (payload: AudioInputPayload | null) => {
            vadRecorderRef.current = null;
            setVadRecording(false);
            setVoiceLevel(0);
            if (payload) {
              setSheet('timeline');
              void window.aether.startAgent({ goal: input.trim(), mode: settings.mode, audio: payload });
              setInput('');
            } else {
              setMicNote('Suara tidak terdeteksi — cek mikrofon Windows.');
            }
          }
        },
        true
      );
      await rec.start();
      vadRecorderRef.current = rec;
      setVadRecording(true);
    } catch (err) {
      setMicNote(err instanceof Error ? err.message : 'Akses mikrofon ditolak');
      setVadRecording(false);
    }
  };

  const handleMicOrStop = async () => {
    if (isAnythingActive) {
      await stopEverything();
      return;
    }
    if (canUseLiveWs) {
      await startLiveConversation();
    } else {
      await startVadVoice();
    }
  };

  const handleSubmitText = async () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    setMicNote(null);
    setInput('');

    // If Live WebSocket is already listening, send text directly into the live stream!
    if (isLiveWsActive) {
      const frame = liveVision.grabFrameNow() || undefined;
      await window.aether.sendLiveText(trimmed, frame);
      return;
    }

    await window.aether.startAgent({ goal: trimmed, mode: settings.mode });
  };

  const toggleSheet = (target: ActiveSheet) => {
    setSheet((prev) => (prev === target ? 'none' : target));
  };

  const cycleMode = () => {
    const order: AgentMode[] = ['autopilot', 'guide', 'ask'];
    const next = order[(order.indexOf(settings.mode) + 1) % order.length];
    void handleSaveSettings({ mode: next });
  };

  const cycleSpeed = () => {
    const next = SPEED_CYCLE[(SPEED_CYCLE.indexOf(settings.speed) + 1) % SPEED_CYCLE.length];
    void handleSaveSettings({ speed: next });
  };

  const replyText =
    liveState.error ||
    liveState.reply ||
    runState.errorMessage ||
    runState.finalMessage ||
    micNote ||
    '';

  return (
    <div className="flex h-full w-full flex-col justify-end p-2">
      {/* Hidden continuous live desktop MediaStream (~6ms instant frame grabber) */}
      <video ref={liveVision.videoRef} muted playsInline className="hidden" />

      <div className="aether-glass flex max-h-full w-full flex-col overflow-hidden rounded-[22px] transition-all duration-200">
        {/* Expanding Night-Sky Sheet (ONLY rendered when open!) */}
        {sheet === 'reply' && (
          <div className="no-drag flex flex-col gap-2.5 border-b border-white/10 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
                <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                <span>
                  {liveState.status !== 'disconnected'
                    ? `Live · ${liveState.model}`
                    : runState.model === 'local-instant'
                      ? 'Instant Local Command'
                      : `${activeProvider?.shortName || 'AI'} · ${runState.model}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void window.aether.startAgent({ goal: 'show numbers', mode: 'autopilot' })}
                  title="Show numbered controls on active window"
                  className="flex items-center gap-1 rounded-lg bg-white/8 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/15"
                >
                  <Hash className="h-3 w-3 text-cyan-300" />
                  Numbers
                </button>
                <button
                  type="button"
                  onClick={() => void window.aether.clearOverlay()}
                  title="Clear HUD marks"
                  className="flex items-center gap-1 rounded-lg bg-white/8 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/15"
                >
                  <Eraser className="h-3 w-3" />
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setSheet('timeline')}
                  className="rounded-lg bg-white/8 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/15"
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => setSheet('none')}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {runState.pendingApproval && (
              <SafetyApprovalCard
                approval={runState.pendingApproval}
                onRespond={(ok) => void window.aether.respondApproval(runState.pendingApproval!.approvalId, ok)}
              />
            )}

            {liveState.transcript && (
              <div className="truncate text-[11px] text-slate-400">
                “{liveState.transcript}”
              </div>
            )}

            <div className="aether-scroll max-h-24 overflow-y-auto text-[13px] leading-relaxed text-slate-100 select-text">
              {replyText || 'Ready. Try “show numbers”, “scroll down”, “buka kalkulator”, or click Mic to talk live.'}
            </div>
          </div>
        )}

        {sheet === 'timeline' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-3 pb-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Live Activity &amp; Steps</span>
              <button
                type="button"
                onClick={() => setSheet('none')}
                className="no-drag rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <TimelinePanel
              runState={runState}
              onApprove={(id, ok) => void window.aether.respondApproval(id, ok)}
              onReply={(msg) => void window.aether.replyToAgent(msg)}
              onClearOverlay={() => void window.aether.clearOverlay()}
            />
          </div>
        )}

        {sheet === 'settings' && activeProvider && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-3 pb-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-bold text-white">AI Providers, Live Voice &amp; Safety</span>
              <button
                type="button"
                onClick={() => setSheet('none')}
                className="no-drag rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <SettingsView
              settings={settings}
              providers={providers}
              displays={displays}
              onSave={handleSaveSettings}
              onTestProvider={(id) => window.aether.testProvider(id)}
            />
          </div>
        )}

        {sheet === 'plugins' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-3 pb-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-bold text-white">Plugins &amp; Saved Workflows</span>
              <button
                type="button"
                onClick={() => setSheet('none')}
                className="no-drag rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {workflows.length > 0 && (
              <div className="no-drag mb-2 flex flex-wrap gap-1.5 border-b border-white/10 pb-2">
                {workflows.map((wf) => (
                  <button
                    key={wf.name}
                    type="button"
                    onClick={() => {
                      setSheet('reply');
                      void window.aether.startAgent({
                        goal: `run workflow ${wf.name}`,
                        mode: 'autopilot'
                      });
                    }}
                    className="rounded-lg border border-sky-400/30 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    ▶ {wf.name} ({wf.steps.length})
                  </button>
                ))}
              </div>
            )}
            <PluginsView
              plugins={plugins}
              onToggle={async (id, enabled) => {
                const next = await window.aether.togglePlugin(id, enabled);
                setPlugins(next);
                const latestProviders = await window.aether.getProviders();
                setProviders(latestProviders);
              }}
              onReload={async () => {
                const next = await window.aether.reloadPlugins();
                setPlugins(next);
                const latestProviders = await window.aether.getProviders();
                setProviders(latestProviders);
              }}
              onImport={async () => {
                const res = await window.aether.importPluginFolder();
                setPlugins(res.plugins);
                const latestProviders = await window.aether.getProviders();
                setProviders(latestProviders);
                return { ok: res.ok, message: res.message };
              }}
              onOpenFolder={() => window.aether.openPluginsDirectory()}
            />
          </div>
        )}

        {/* THE ICONIC OPENSKY-STYLE COMPACT FLOATING BAR (52px tall!) */}
        <div className="flex h-[54px] shrink-0 items-center gap-2 px-2.5">
          {/* Drag logo + live status dot */}
          <div
            className="drag-region relative flex h-8 w-8 shrink-0 cursor-grab items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-indigo-400 to-purple-500 text-slate-950 shadow-md"
            title="Drag Aether Pilot bar · Ctrl+Shift+Space to toggle"
          >
            <Sparkles className="h-4 w-4" />
            <span
              className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 ${
                isLiveWsActive
                  ? 'animate-pulse bg-emerald-400'
                  : liveVision.isLive
                    ? 'bg-sky-400'
                    : 'bg-slate-500'
              }`}
            />
          </div>

          {/* Live Voice Waveform OR Clean Command Input */}
          {isLiveWsActive || vadRecording ? (
            <div className="no-drag flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
              <MountainWaveform level={voiceLevel} active={true} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-sky-100">
                  {liveState.transcript ||
                    (liveState.status === 'connecting'
                      ? 'Connecting Live…'
                      : liveState.status === 'acting'
                        ? 'Acting on screen…'
                        : liveState.status === 'thinking'
                          ? 'Thinking…'
                          : 'Listening…')}
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {isLiveWsActive
                    ? `${liveState.model} · Live screen + voice`
                    : 'Auto-sends when you pause'}
                </div>
              </div>
            </div>
          ) : (
            <input
              ref={inputRef}
              type="text"
              value={input}
              onFocus={() => setTypingFocused(true)}
              onBlur={() => setTypingFocused(false)}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmitText();
                } else if (e.key === 'Escape') {
                  setSheet('none');
                  inputRef.current?.blur();
                }
              }}
              placeholder={
                micNote ||
                (settings.mode === 'guide'
                  ? 'Ask how to do something…'
                  : settings.mode === 'ask'
                    ? 'Ask about your screen…'
                    : 'Ask or say anything…')
              }
              className="no-drag min-w-0 flex-1 bg-transparent text-[14px] text-white placeholder-slate-400 outline-none select-text"
            />
          )}

          {/* Compact Action Controls */}
          <div className="no-drag flex shrink-0 items-center gap-1">
            {input.trim().length > 0 && !isAnythingActive && (
              <button
                type="button"
                onClick={() => void handleSubmitText()}
                title="Send command (Enter)"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-slate-950 transition hover:bg-sky-200"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Quick Mode pill (Autopilot / Guide / Ask) */}
            <button
              type="button"
              onClick={cycleMode}
              title={`Mode: ${settings.mode} (click to switch Autopilot / Guide / Ask)`}
              className="flex h-8 items-center gap-1 rounded-full bg-white/[0.07] px-2 text-[11px] font-semibold text-slate-200 transition hover:bg-white/14"
            >
              {settings.mode === 'autopilot' ? (
                <Zap className="h-3 w-3 text-indigo-300" />
              ) : settings.mode === 'guide' ? (
                <Compass className="h-3 w-3 text-cyan-300" />
              ) : (
                <MessageSquare className="h-3 w-3 text-emerald-300" />
              )}
            </button>

            {/* Quick Live Screen Stream toggle */}
            <button
              type="button"
              onClick={() => void handleSaveSettings({ liveVision: !liveVisionEnabled })}
              title={
                liveVision.isLive
                  ? 'Live Screen Vision ON (~6ms capture). Click to pause.'
                  : 'Live Screen Vision OFF. Click to turn on.'
              }
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                liveVision.isLive
                  ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  : 'bg-white/[0.06] text-slate-400 hover:bg-white/14'
              }`}
            >
              {liveVision.isLive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </button>

            {/* Timeline / Plugins / Settings icons */}
            <button
              type="button"
              onClick={() => toggleSheet('timeline')}
              title="Activity Timeline & Speed"
              onDoubleClick={cycleSpeed}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                sheet === 'timeline'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => toggleSheet('plugins')}
              title="Plugins & Saved Workflows"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                sheet === 'plugins'
                  ? 'bg-purple-500/25 text-purple-200'
                  : 'text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => toggleSheet('settings')}
              title="AI APIs, Live WebSocket & Safety Settings"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                sheet === 'settings'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void window.aether.hideDock()}
              title={`Hide bar (${settings.hotkeyToggle})`}
              className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-white/10 hover:text-white"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>

            {/* OpenSky Rule #6: White Stop circle in the EXACT same spot as Mic while active! */}
            <button
              type="button"
              onClick={() => void handleMicOrStop()}
              title={
                isAnythingActive
                  ? 'Stop immediately (Esc ×2)'
                  : canUseLiveWs
                    ? `Start Live Conversation (${activeProvider?.shortName} WebSocket)`
                    : 'Voice Command (16kHz WAV Hands-Free)'
              }
              className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                isAnythingActive
                  ? 'bg-white text-slate-950 shadow-[0_0_18px_rgba(255,255,255,0.5)] hover:bg-slate-200'
                  : canUseLiveWs
                    ? 'bg-gradient-to-br from-sky-400 via-indigo-500 to-purple-500 text-white shadow-[0_0_18px_rgba(56,189,248,0.4)] hover:brightness-110'
                    : 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/35'
              }`}
            >
              {isAnythingActive ? (
                <Square className="h-3.5 w-3.5 fill-current" />
              ) : canUseLiveWs ? (
                <Radio className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
