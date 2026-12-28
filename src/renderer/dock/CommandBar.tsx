import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Gauge,
  MessageSquare,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Zap
} from 'lucide-react';
import type { AgentMode, AudioInputPayload, ExecutionSpeed, RunStatus } from '../../shared/types';
import { SkydiveVoiceRecorder } from './voice-recorder';

interface CommandBarProps {
  mode: AgentMode;
  speed: ExecutionSpeed;
  status: RunStatus;
  onModeChange: (mode: AgentMode) => void;
  onSpeedCycle: () => void;
  onSubmit: (goal: string, audio?: AudioInputPayload) => void;
  onStop: () => void;
  onPause: () => void;
  onResume: () => void;
}

const MODES: Array<{ id: AgentMode; label: string; hint: string; icon: React.ReactNode }> = [
  {
    id: 'autopilot',
    label: 'Autopilot',
    hint: 'Controls cursor & keyboard rapidly',
    icon: <Zap className="h-3.5 w-3.5" />
  },
  {
    id: 'guide',
    label: 'Guide',
    hint: 'Points & annotates on screen',
    icon: <Compass className="h-3.5 w-3.5" />
  },
  {
    id: 'ask',
    label: 'Ask Screen',
    hint: 'Visual Q&A without acting',
    icon: <MessageSquare className="h-3.5 w-3.5" />
  }
];

export function CommandBar({
  mode,
  speed,
  status,
  onModeChange,
  onSpeedCycle,
  onSubmit,
  onStop,
  onPause,
  onResume
}: CommandBarProps) {
  const [input, setInput] = useState('');
  const [recording, setRecording] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [speechHeard, setSpeechHeard] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const recorderRef = useRef<SkydiveVoiceRecorder | null>(null);
  const inputRef = useRef('');
  inputRef.current = input;

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  const isRunning = status === 'running' || status === 'awaiting_approval';
  const isPaused = status === 'paused';
  const isBusy = isRunning || isPaused;

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    setMicNote(null);
    onSubmit(trimmed);
    setInput('');
  };

  const toggleVoice = async () => {
    setMicNote(null);
    if (recording && recorderRef.current) {
      const { payload, noAudioDetected } = recorderRef.current.stop();
      recorderRef.current = null;
      setRecording(false);
      setSpeechHeard(false);
      if (payload) {
        onSubmit(inputRef.current.trim(), payload);
        setInput('');
      } else if (noAudioDetected) {
        setMicNote('Suara tidak terdeteksi — pastikan mic Windows tidak mute.');
      }
      return;
    }

    try {
      // Trigger speculative screen precapture if live stream isn't active
      void window.aether.precaptureScreen();
      const recorder = new SkydiveVoiceRecorder(
        {
          onLevel: (lvl) => setVoiceLevel(lvl),
          onSpeechDetected: () => setSpeechHeard(true),
          onAutoFinish: (payload) => {
            recorderRef.current = null;
            setRecording(false);
            setSpeechHeard(false);
            if (payload) {
              onSubmit(inputRef.current.trim(), payload);
              setInput('');
            } else {
              setMicNote('Suara terlalu pelan / tidak terdeteksi.');
            }
          }
        },
        true
      );
      await recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setSpeechHeard(false);
    } catch (err) {
      setMicNote(
        err instanceof Error
          ? `Mic error: ${err.message}`
          : 'Akses mikrofon ditolak. Cek izin Microphone di Windows.'
      );
      setRecording(false);
    }
  };

  const placeholder = recording
    ? speechHeard
      ? 'Mendengarkan suara Anda... (otomatis jalan saat selesai bicara)'
      : 'Bicara sekarang... (auto-kirim saat jeda, atau klik Mic)'
    : mode === 'autopilot'
      ? 'Perintahkan Aether Pilot... (mis. "Buka YouTube cari lofi" / "Buka Notepad tulis jadwal")'
      : mode === 'guide'
        ? 'Tanya cara melakukan sesuatu — Aether akan menyorot layar...'
        : 'Tanya apa saja tentang tampilan layar saat ini...';

  const barMultipliers = [0.55, 0.9, 1.15, 0.85, 0.5];

  return (
    <div className="no-drag flex flex-col gap-2">
      <div className="flex items-center gap-2 rounded-2xl border border-white/12 bg-slate-900/80 px-3 py-2 focus-within:border-sky-400/55 focus-within:ring-2 focus-within:ring-sky-400/20">
        <button
          type="button"
          onClick={() => void toggleVoice()}
          title={
            recording
              ? 'Klik untuk kirim suara sekarang (atau diam 1 detik untuk auto-kirim)'
              : 'Perintah Suara Live (16kHz WAV · Auto-detect akhir bicara)'
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
            recording
              ? speechHeard
                ? 'bg-emerald-500 text-slate-950 shadow-[0_0_22px_rgba(16,185,129,0.7)]'
                : 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.65)]'
              : 'bg-white/8 text-slate-300 hover:bg-white/14 hover:text-white'
          }`}
        >
          {recording ? (
            <div className="flex h-4 items-end gap-0.5">
              {barMultipliers.map((mult, i) => {
                const pct = Math.max(22, Math.min(100, Math.round(voiceLevel * mult * 100)));
                return (
                  <span
                    key={i}
                    className="w-0.5 rounded-full bg-current transition-all duration-75"
                    style={{ height: `${pct}%` }}
                  />
                );
              })}
            </div>
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (e.target.value.length === 1) {
              void window.aether.precaptureScreen();
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-slate-400 outline-none"
        />

        {isBusy ? (
          <div className="flex items-center gap-1.5">
            {isPaused ? (
              <button
                type="button"
                onClick={onResume}
                title="Resume"
                className="flex h-8 items-center gap-1 rounded-xl bg-emerald-500/20 px-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
              >
                <Play className="h-3.5 w-3.5" />
                Resume
              </button>
            ) : (
              <button
                type="button"
                onClick={onPause}
                title="Pause"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-slate-200 transition hover:bg-white/20"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onStop}
              title="Emergency Stop (Esc ×2)"
              className="flex h-8 items-center gap-1.5 rounded-xl bg-rose-500 px-3 text-xs font-bold text-white shadow-[0_0_18px_rgba(244,63,94,0.45)] transition hover:bg-rose-400"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleSend}
            disabled={!input.trim()}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400 px-3.5 text-xs font-bold text-slate-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Run
          </button>
        )}
      </div>

      {/* Mode segmented bar + Speed badge */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-xl bg-white/6 p-0.5">
            {MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.hint}
                  onClick={() => onModeChange(m.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? m.id === 'autopilot'
                        ? 'bg-indigo-500/35 text-indigo-100 ring-1 ring-indigo-400/50'
                        : m.id === 'guide'
                          ? 'bg-cyan-500/30 text-cyan-100 ring-1 ring-cyan-400/50'
                          : 'bg-emerald-500/30 text-emerald-100 ring-1 ring-emerald-400/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.icon}
                  {m.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onSpeedCycle}
            title="Click to cycle execution speed (Turbo / Balanced / Careful)"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold uppercase transition ${
              speed === 'turbo'
                ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40'
                : speed === 'balanced'
                  ? 'bg-sky-500/15 text-sky-200'
                  : 'bg-white/8 text-slate-300'
            }`}
          >
            <Gauge className="h-3 w-3" />
            {speed}
          </button>
        </div>

        <span className="truncate text-[10px] text-slate-400">
          {micNote ? (
            <span className="text-amber-300">{micNote}</span>
          ) : (
            'Esc ×2 stop · Move mouse to take over'
          )}
        </span>
      </div>
    </div>
  );
}
