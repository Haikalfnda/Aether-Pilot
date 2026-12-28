import React from 'react';
import { AlertTriangle, Check, ShieldAlert, X } from 'lucide-react';
import type { PendingApproval } from '../../shared/types';

interface SafetyApprovalCardProps {
  approval: PendingApproval;
  onRespond: (approved: boolean) => void;
}

export function SafetyApprovalCard({ approval, onRespond }: SafetyApprovalCardProps) {
  return (
    <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-3.5 shadow-lg">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 rounded-lg bg-amber-500/20 p-1.5 text-amber-300">
          <ShieldAlert className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tracking-wide text-amber-200 uppercase">
              Safety Confirmation Required
            </span>
            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              Step {approval.stepNumber}
            </span>
          </div>
          <p className="mt-1 text-xs font-medium text-white">{approval.statusMessage}</p>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-200/85">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{approval.reason}</span>
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRespond(true)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Check className="h-3.5 w-3.5" />
              Approve &amp; Continue
            </button>
            <button
              type="button"
              onClick={() => onRespond(false)}
              className="flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
            >
              <X className="h-3.5 w-3.5" />
              Deny Action
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
