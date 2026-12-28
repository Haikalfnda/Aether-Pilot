import React, { useRef, useState } from 'react';
import {
  Compass,
  Loader2,
  MessageSquare,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Zap
} from 'lucide-react';
import type { AgentMode, AudioInputPayload, RunStatus } from '../../shared/types';

interface CommandBarProps {
  mode: AgentMode;
  status: RunStatus;
  onModeChange: (mode: AgentMode) => void;
  onSubmit: (goal: string, audio?: AudioInputPayload) => void;
  onStop: () => void;
  onPause: () => void;
  onResume: () => void;
}

const MODES: Array<{ id: AgentMode; label: string; hint: string; icon: React.ReactNode }> = [
  {
    id: 'autopilot',
    label: 'Autopilot',
    hint: 'Controls cursor & keyboard',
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

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function CommandBar({
  mode,
  status,
  onModeChange,
  onSubmit,
  onStop,
  onPause,
  onResume
}: CommandBarProps) {
  const [input, setInput] = useState('');
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const isRunning = status === 'running' || status === 'awaiting_approval';
  const isPaused = status === 'paused';
  const isBusy = isRunning || isPaused;

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    setMicError(null);
    onSubmit(trimmed);
    setInput('');
  };

  const toggleVoice = async () => {
    setMicError(null);
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 200) return;
        const base64 = await blobToBase64(blob);
        onSubmit(input.trim(), { base64, mimeType: 'audio/webm' });
        setInput('');
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err) {
      setMicError(
        err instanceof Error ? err.message : 'Microphone access denied. Check OS mic permissions.'
      );
      setRecording(false);
    }
  };

  const placeholder =
    mode === 'autopilot'
      ? 'Tell Aether Pilot what to do on your screen... (e.g. "Buka Notepad dan tulis jadwal hari ini")'
      : mode === 'guide'
        ? 'Ask how to do something — Aether Pilot will highlight where to click...'
        : 'Ask anything about what is currently visible on your screen...';

  return (
    <div className="no-drag flex flex-col gap-2">
      {/* Main glass input row */}
      <div className="flex items-center gap-2 rounded-2xl border border-white/12 bg-slate-900/80 px-3 py-2 focus-within:border-sky-400/55 focus-within:ring-2 focus-within:ring-sky-400/20">
        <button
          type="button"
          onClick={() => void toggleVoice()}
          title={
            recording
              ? 'Stop recording & send voice command'
              : 'Voice command (Native Gemini Audio / Groq & OpenAI Whisper)'
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
            recording
              ? 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.65)]'
              : 'bg-white/8 text-slate-300 hover:bg-white/14 hover:text-white'
          }`}
        >
          {recording ? (
            <div className="flex items-center gap-0.5">
              <span className="voice-bar h-3.5 w-0.5 rounded-full bg-white" />
              <span className="voice-bar h-4 w-0.5 rounded-full bg-white [animation-delay:120ms]" />
              <span className="voice-bar h-3 w-0.5 rounded-full bg-white [animation-delay:240ms]" />
            </div>
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={recording ? 'Listening... click mic again to send' : placeholder}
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
            {status === 'running' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Run
          </button>
        )}
      </div>

      {/* Mode segmented bar */}
      <div className="flex items-center justify-between gap-2 px-0.5">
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

        <span className="text-[10px] text-slate-400">
          {micError ? (
            <span className="text-rose-300">{micError}</span>
          ) : (
            'Esc ×2 emergency stop · Move mouse to take over'
          )}
        </span>
      </div>
    </div>
  );
}
