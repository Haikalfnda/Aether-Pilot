import React, { useEffect, useState } from 'react';
import {
  Activity,
  Eye,
  EyeOff,
  GripHorizontal,
  Minus,
  Plug,
  Settings,
  Sparkles
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../shared/providers';
import type {
  AgentMode,
  AgentRunState,
  AppSettings,
  AudioInputPayload,
  DisplayInfo,
  ExecutionSpeed,
  LoadedPluginInfo,
  ProviderDefinition
} from '../../shared/types';
import { CommandBar } from './CommandBar';
import { PluginsView } from './PluginsView';
import { SettingsView } from './SettingsView';
import { TimelinePanel } from './TimelinePanel';
import { useLiveVision } from './useLiveVision';

type ActiveTab = 'compact' | 'timeline' | 'settings' | 'plugins';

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

const SPEED_CYCLE: ExecutionSpeed[] = ['turbo', 'balanced', 'careful'];

export function DockApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [providers, setProviders] = useState<ProviderDefinition[]>([]);
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [plugins, setPlugins] = useState<LoadedPluginInfo[]>([]);
  const [runState, setRunState] = useState<AgentRunState>(INITIAL_RUN);
  const [tab, setTab] = useState<ActiveTab>('compact');

  const liveVision = useLiveVision(settings.targetDisplayId);

  const refreshMeta = async () => {
    const [s, p, d, pl, st] = await Promise.all([
      window.aether.getSettings(),
      window.aether.getProviders(),
      window.aether.getDisplays(),
      window.aether.listPlugins(),
      window.aether.getAgentState()
    ]);
    setSettings(s);
    setProviders(p);
    setDisplays(d);
    setPlugins(pl);
    if (st) setRunState(st);
  };

  useEffect(() => {
    void refreshMeta();
    const unsub = window.aether.onAgentState((next) => {
      setRunState(next);
      if (
        next.status === 'running' ||
        next.status === 'awaiting_approval' ||
        next.status === 'paused' ||
        next.status === 'error'
      ) {
        setTab((prev) => (prev === 'compact' ? 'timeline' : prev));
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    const sizes: Record<ActiveTab, [number, number]> = {
      compact: [690, 142],
      timeline: [690, 456],
      settings: [740, 560],
      plugins: [720, 510]
    };
    const [w, h] = sizes[tab];
    void window.aether.resizeDock(w, h);
  }, [tab]);

  const activeProvider =
    providers.find((p) => p.id === settings.activeProviderId) || providers[0];

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const updated = await window.aether.saveSettings(partial);
    setSettings(updated);
    const latestProviders = await window.aether.getProviders();
    setProviders(latestProviders);
  };

  const handleModeChange = (mode: AgentMode) => {
    void handleSaveSettings({ mode });
  };

  const handleSpeedCycle = () => {
    const idx = SPEED_CYCLE.indexOf(settings.speed);
    const next = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    void handleSaveSettings({ speed: next });
  };

  const handleSubmit = (goal: string, audio?: AudioInputPayload) => {
    // Grab live screen frame synchronously in ~5ms for instant 0ms first-step vision!
    const liveFrameBase64 = liveVision.grabFrameBase64() || undefined;
    setTab('timeline');
    void window.aether.startAgent({
      goal,
      mode: settings.mode,
      audio,
      liveFrameBase64
    });
  };

  const toggleTab = (target: ActiveTab) => {
    setTab((prev) => (prev === target ? 'compact' : target));
  };

  return (
    <div className="flex h-full w-full p-2">
      {/* Hidden continuous live screen video feed (~6ms instant frame grabber) */}
      <video ref={liveVision.videoRef} muted playsInline className="hidden" />

      <div className="aether-glass flex h-full w-full flex-col rounded-2xl px-3.5 py-2.5">
        {/* Top bar (draggable) */}
        <div className="drag-region mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 via-indigo-400 to-purple-500 text-slate-950 shadow-md">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <span className="text-xs font-bold tracking-wide text-white">Aether Pilot</span>

            {/* Live Screen Vision indicator pill */}
            <button
              type="button"
              onClick={() => void liveVision.toggleLive()}
              title={
                liveVision.isLive
                  ? `Live Screen Vision ACTIVE (${liveVision.resolution}) — ~6ms instant capture. Click to pause.`
                  : liveVision.error || 'Live Screen Vision paused — click to enable live stream'
              }
              className={`no-drag flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                liveVision.isLive
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : 'bg-white/8 text-slate-400 hover:bg-white/15'
              }`}
            >
              {liveVision.isLive ? (
                <>
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  <Eye className="h-3 w-3" />
                  LIVE
                </>
              ) : (
                <>
                  <EyeOff className="h-3 w-3" />
                  OFF
                </>
              )}
            </button>

            {/* Quick inline AI Provider switcher */}
            <select
              value={settings.activeProviderId}
              onChange={(e) => void handleSaveSettings({ activeProviderId: e.target.value })}
              className="no-drag max-w-[205px] cursor-pointer truncate rounded-lg border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-sky-200 outline-none hover:bg-white/12"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-950 text-white">
                  {p.shortName} · {(settings.providers[p.id]?.model || p.defaultModel).slice(0, 24)}
                </option>
              ))}
            </select>
          </div>

          <div className="no-drag flex items-center gap-1">
            <span className="drag-region mr-1 cursor-grab text-slate-500" title="Drag floating bar">
              <GripHorizontal className="h-4 w-4" />
            </span>

            <button
              type="button"
              onClick={() => toggleTab('timeline')}
              title="Live Run Timeline"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                tab === 'timeline'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              {runState.steps.length > 0 && <span>{runState.steps.length}</span>}
            </button>

            <button
              type="button"
              onClick={() => toggleTab('plugins')}
              title="Plugins (AI Providers & Tools)"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                tab === 'plugins'
                  ? 'bg-purple-500/25 text-purple-200'
                  : 'text-slate-400 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Plugins</span>
            </button>

            <button
              type="button"
              onClick={() => toggleTab('settings')}
              title="AI API & Safety Settings"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                tab === 'settings'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>APIs</span>
            </button>

            <button
              type="button"
              onClick={() => void window.aether.hideDock()}
              title={`Hide to Tray (${settings.hotkeyToggle})`}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Always-accessible Skydive Command Bar */}
        <CommandBar
          mode={settings.mode}
          speed={settings.speed}
          status={runState.status}
          onModeChange={handleModeChange}
          onSpeedCycle={handleSpeedCycle}
          onSubmit={handleSubmit}
          onStop={() => void window.aether.stopAgent()}
          onPause={() => void window.aether.pauseAgent()}
          onResume={() => void window.aether.resumeAgent()}
        />

        {/* Expandable content panel */}
        {tab === 'timeline' && (
          <TimelinePanel
            runState={runState}
            onApprove={(id, ok) => void window.aether.respondApproval(id, ok)}
            onReply={(msg) => void window.aether.replyToAgent(msg)}
            onClearOverlay={() => void window.aether.clearOverlay()}
          />
        )}

        {tab === 'settings' && activeProvider && (
          <SettingsView
            settings={settings}
            providers={providers}
            displays={displays}
            onSave={handleSaveSettings}
            onTestProvider={(id) => window.aether.testProvider(id)}
          />
        )}

        {tab === 'plugins' && (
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
        )}
      </div>
    </div>
  );
}
