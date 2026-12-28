import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, MicOff, Pause, Play, Square } from 'lucide-react';
import type { AgentMode, AudioInputPayload, RunStatus } from '../../shared/types';
import { SkydiveVoiceRecorder } from './voice-recorder';

interface CommandBarProps {
  mode: AgentMode;
  ready: boolean;
  compact: boolean;
  visible: boolean;
  awaitingReply?: boolean;
  status: RunStatus;
  onModeChange: (mode: AgentMode) => void;
  onSubmit: (goal: string, audio?: AudioInputPayload) => void;
  onStop: () => void;
  onPause: () => void;
  onResume: () => void;
}

export function CommandBar({
  mode,
  ready,
  compact,
  visible,
  awaitingReply,
  status,
  onModeChange,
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
  const field = useRef<HTMLInputElement>(null);
  const [starting, setStarting] = useState(false);
  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  const inputRef = useRef('');
  inputRef.current = input;

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      recorderRef.current = null;
    };
  }, []);

  const isRunning = status === 'running' || status === 'awaiting_approval';
  const isPaused = status === 'paused';
  const isBusy = isRunning || isPaused;

  useEffect(() => {
    if (!visible || isBusy) {
      recorderRef.current?.cancel();
      recorderRef.current = null;
      setRecording(false);
      setStarting(false);
      setSpeechHeard(false);
      return;
    }
    if (!compact || !ready) return;
    const focus = () => field.current?.focus();
    focus();
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [visible, compact, ready, isBusy]);

  const finishVoice = (recorder: SkydiveVoiceRecorder, payload: AudioInputPayload | null) => {
    if (recorderRef.current !== recorder) return;
    recorderRef.current = null;
    setRecording(false);
    setSpeechHeard(false);
    if (payload) {
      submitRef.current(inputRef.current.trim(), payload);
      setInput('');
    } else {
      setMicNote('Suara tidak terdeteksi. Coba lagi.');
    }
  };

  const handleSend = () => {
    if (isBusy || !ready || starting) return;
    const recorder = recorderRef.current;
    if (recording && recorder) {
      finishVoice(recorder, recorder.stop().payload);
      return;
    }
    const trimmed = input.trim();
    if (!trimmed) return;
    setMicNote(null);
    onSubmit(trimmed);
    setInput('');
  };

  const toggleVoice = async () => {
    setMicNote(null);
    if (recorderRef.current) {
      recorderRef.current.cancel();
      recorderRef.current = null;
      setStarting(false);
      setRecording(false);
      setSpeechHeard(false);
      field.current?.focus();
      return;
    }
    if (!ready || isBusy || !visible) return;

    setStarting(true);
    const recorder = new SkydiveVoiceRecorder(
      {
        onLevel: (lvl) => setVoiceLevel(lvl),
        onSpeechDetected: () => setSpeechHeard(true),
        onAutoFinish: (payload) => finishVoice(recorder, payload)
      },
      true
    );
    recorderRef.current = recorder;
    try {
      await recorder.start();
      if (recorderRef.current !== recorder) {
        recorder.cancel();
        return;
      }
      setStarting(false);
      setRecording(true);
      setSpeechHeard(false);
    } catch (err) {
      recorder.cancel();
      if (recorderRef.current !== recorder) return;
      recorderRef.current = null;
      setStarting(false);
      setMicNote(
        err instanceof Error
          ? `Mic error: ${err.message}`
          : 'Akses mikrofon ditolak. Cek izin Microphone di Windows.'
      );
      setRecording(false);
    }
  };

  const placeholder = starting
    ? 'Menyiapkan mikrofon…'
    : recording
      ? speechHeard
        ? 'Mendengarkan…'
        : 'Bicara sekarang…'
      : isBusy
        ? awaitingReply
          ? 'Jawab di panel aktivitas'
          : 'Esc dua kali untuk berhenti'
        : mode === 'autopilot'
          ? 'Ketik perintah, misalnya “buka Notepad”'
          : mode === 'guide'
            ? 'Apa yang ingin dipelajari?'
            : 'Tanyakan isi layar…';

  const micEnabled = starting || recording;
  const micLabel = micEnabled ? 'Matikan mikrofon dan batalkan rekaman' : 'Aktifkan mikrofon';
  const barMultipliers = [0.55, 0.9, 1.15, 0.85, 0.5];

  return (
    <div className="no-drag flex h-[42px] shrink-0 items-center gap-2 rounded-[14px] border border-white/10 bg-white/[0.045] p-1 focus-within:border-sky-300/50">
      <label className="relative flex shrink-0 items-center rounded-[10px] bg-white/8 text-xs font-medium text-sky-200 hover:bg-white/12">
        <select
          aria-label="Mode"
          value={mode}
          disabled={isBusy || recording || starting || !ready}
          onChange={(e) => onModeChange(e.target.value as AgentMode)}
          className="h-8 cursor-pointer appearance-none pl-2.5 pr-6 outline-none"
        >
          <option className="bg-slate-900" value="autopilot">
            Autopilot
          </option>
          <option className="bg-slate-900" value="guide">
            Panduan
          </option>
          <option className="bg-slate-900" value="ask">
            Tanya
          </option>
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 size-3" />
      </label>
      <input
        ref={field}
        type="text"
        aria-label="Perintah"
        disabled={isBusy || !ready}
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          setMicNote(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat) {
            e.preventDefault();
            handleSend();
          }
        }}
        title={micNote || placeholder}
        placeholder={micNote || placeholder}
        className="min-w-0 flex-1 bg-transparent pl-1 text-[13px] text-white placeholder-slate-400 outline-none"
      />
      {!isBusy && (
        <button
          type="button"
          disabled={!ready}
          aria-label={micLabel}
          aria-pressed={micEnabled}
          onClick={() => void toggleVoice()}
          title={micEnabled ? micLabel : 'Aktifkan mikrofon · Suara otomatis dikirim setelah jeda'}
          className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] transition ${
            micEnabled
              ? speechHeard
                ? 'bg-emerald-500 text-slate-950 shadow-[0_0_22px_rgba(16,185,129,0.7)]'
                : 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.65)]'
              : 'bg-white/8 text-slate-300 hover:bg-white/14 hover:text-white'
          }`}
        >
          {micEnabled ? (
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
            <MicOff className="h-4 w-4" />
          )}
        </button>
      )}
      {isBusy ? (
        <div className="flex items-center gap-1.5">
          {isPaused && !awaitingReply ? (
            <button
              type="button"
              onClick={onResume}
              title="Resume"
              className="flex h-8 items-center gap-1 rounded-xl bg-emerald-500/20 px-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
            >
              <Play className="h-3.5 w-3.5" />
              Lanjut
            </button>
          ) : status === 'running' ? (
            <button
              type="button"
              onClick={onPause}
              title="Pause"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-slate-200 transition hover:bg-white/20"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
          ) : null}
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
          disabled={!ready || starting || (!recording && !input.trim())}
          aria-label={recording ? 'Kirim rekaman' : 'Jalankan'}
          title={recording ? 'Kirim rekaman (Enter)' : 'Jalankan (Enter)'}
          className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-sky-300 text-slate-950 hover:bg-sky-200 disabled:opacity-50"
        >
          <ArrowUp className="size-[18px]" strokeWidth={2.5} />
        </button>
      )}
    </div>
  );
}
