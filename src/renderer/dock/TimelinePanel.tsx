import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Eraser,
  Loader2,
  MousePointerClick,
  PauseCircle,
  Plug,
  Sparkles,
  XCircle
} from 'lucide-react';
import type { AgentRunState } from '../../shared/types';
import { SafetyApprovalCard } from './SafetyApprovalCard';

interface TimelinePanelProps {
  runState: AgentRunState;
  onApprove: (approvalId: string, approved: boolean) => void;
  onReply: (message: string) => void;
  onClearOverlay: () => void;
}

export function TimelinePanel({
  runState,
  onApprove,
  onReply,
  onClearOverlay
}: TimelinePanelProps) {
  const [replyText, setReplyText] = useState('');

  const feed = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const latest = feed.current?.lastElementChild;
    if (latest) latest.scrollIntoView({ block: 'start' });
  }, [runState.steps.length, runState.status]);

  const sendReply = (custom?: string) => {
    const msg = (custom ?? replyText).trim();
    if (!msg) return;
    onReply(msg);
    setReplyText('');
  };

  return (
    <div className="no-drag flex flex-1 flex-col gap-2.5 overflow-hidden border-t border-white/10 pt-3">
      {/* Header summary */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate text-xs font-semibold text-slate-200">
            {runState.goal || 'Ready'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-medium text-slate-300">
            Step {runState.currentStep}/{runState.maxSteps} · {runState.model}
          </span>
          <button
            type="button"
            onClick={onClearOverlay}
            title="Clear HUD Annotations"
            className="flex items-center gap-1 rounded-lg bg-white/8 px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:bg-white/15 hover:text-white"
          >
            <Eraser className="h-3 w-3" />
            Clear HUD
          </button>
        </div>
      </div>

      {/* Pending safety approval banner */}
      {runState.pendingApproval && (
        <SafetyApprovalCard
          approval={runState.pendingApproval}
          onRespond={(ok) => onApprove(runState.pendingApproval!.approvalId, ok)}
        />
      )}

      {/* Steps feed */}
      <div ref={feed} className="aether-scroll flex-1 space-y-2 overflow-y-auto pr-1">
        {runState.steps.length === 0 && runState.status === 'running' && (
          <div className="flex items-center gap-2.5 rounded-xl border border-white/8 bg-white/4 p-3 text-xs text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
            <span>Capturing screen and planning next action with {runState.model}...</span>
          </div>
        )}

        {runState.steps.filter(step => step.action.type !== 'done' || step.status !== 'completed').map((step) => (
          <div
            key={step.id}
            className="rounded-xl border border-white/8 bg-white/[0.035] p-2.5 text-xs transition hover:border-white/15"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {step.status === 'running' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                ) : step.status === 'completed' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : step.status === 'denied' || step.status === 'error' ? (
                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                ) : (
                  <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span className="font-semibold text-slate-100">
                  #{step.stepNumber} {step.statusMessage}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {step.actionCount && step.actionCount > 1 && (
                  <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                    {step.actionCount}× burst
                  </span>
                )}
                {step.latencyMs !== undefined && (
                  <span className="rounded-md bg-white/6 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    {step.latencyMs}ms
                  </span>
                )}
                <span className="flex items-center gap-1 rounded-md bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                  {step.action.type === 'plugin_tool' ? (
                    <Plug className="h-2.5 w-2.5 text-purple-300" />
                  ) : (
                    <MousePointerClick className="h-2.5 w-2.5 text-sky-300" />
                  )}
                  {step.action.type}
                </span>
              </div>
            </div>
            <p className="mt-1 pl-5 text-[11px] leading-relaxed text-slate-400">{step.thought}</p>
            {(step.resultSummary || step.error) && (
              <p
                className={`mt-1 pl-5 text-[11px] font-medium ${
                  step.error ? 'text-rose-300' : 'text-sky-200/90'
                }`}
              >
                → {step.error || step.resultSummary}
              </p>
            )}
          </div>
        ))}

        {/* Final summary or Error banner */}
        {runState.status === 'completed' && runState.finalMessage && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 p-3 text-xs text-emerald-100">
            <div className="flex items-center gap-1.5 font-bold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {runState.mode === 'ask' ? 'Jawaban' : 'Selesai'}
            </div>
            <p className="mt-1 whitespace-pre-wrap leading-relaxed">{runState.finalMessage}</p>
          </div>
        )}

        {runState.status === 'error' && runState.errorMessage && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/12 p-3 text-xs text-rose-100">
            <div className="flex items-center gap-1.5 font-bold text-rose-300">
              <CircleAlert className="h-4 w-4" />
              Error
            </div>
            <p className="mt-1 leading-relaxed">{runState.errorMessage}</p>
          </div>
        )}
      </div>

      {/* Interactive Reply / Guide Next-Step bar when paused */}
      {runState.status === 'paused' && !runState.awaitingReply && (
        <p className="text-xs text-amber-200">{runState.finalMessage}</p>
      )}
      {runState.awaitingReply && (
        <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 p-2.5">
          {runState.finalMessage && (
            <p className="mb-2 text-xs text-sky-100">{runState.finalMessage}</p>
          )}
          <div className="flex items-center gap-2">
            <input
              type="text"
              autoFocus
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') sendReply();
              }}
              placeholder="Reply to Aether Pilot or give a redirect..."
              className="flex-1 rounded-lg border border-white/12 bg-slate-950/80 px-2.5 py-1.5 text-xs text-white placeholder-slate-400 outline-none focus:border-sky-400"
            />
            {runState.mode === 'guide' && (
              <button
                type="button"
                onClick={() => sendReply('Done, show me the next step.')}
                className="flex items-center gap-1 rounded-lg bg-cyan-400 px-2.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-300"
              >
                Next Step
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => sendReply()}
              className="rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25"
            >
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
