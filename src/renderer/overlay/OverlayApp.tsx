import React, { useEffect, useState } from 'react';
import type { OverlayState, ScreenAnnotation } from '../../shared/types';

const INITIAL_OVERLAY: OverlayState = {
  active: false,
  status: 'idle',
  mode: 'autopilot',
  statusText: '',
  cursor: { x: 500, y: 500, visible: false, clicking: false, clickSeq: 0 },
  annotations: []
};

const COLOR_MAP: Record<
  NonNullable<ScreenAnnotation['color']>,
  { border: string; bg: string; glow: string; badge: string }
> = {
  cyan: {
    border: 'rgba(56, 189, 248, 0.95)',
    bg: 'rgba(56, 189, 248, 0.14)',
    glow: '0 0 28px rgba(56, 189, 248, 0.45)',
    badge: 'linear-gradient(135deg, #0284c7, #22d3ee)'
  },
  violet: {
    border: 'rgba(167, 139, 250, 0.95)',
    bg: 'rgba(139, 92, 246, 0.14)',
    glow: '0 0 28px rgba(139, 92, 246, 0.45)',
    badge: 'linear-gradient(135deg, #6d28d9, #a855f7)'
  },
  amber: {
    border: 'rgba(251, 191, 36, 0.98)',
    bg: 'rgba(245, 158, 11, 0.16)',
    glow: '0 0 32px rgba(245, 158, 11, 0.5)',
    badge: 'linear-gradient(135deg, #d97706, #fbbf24)'
  },
  emerald: {
    border: 'rgba(52, 211, 153, 0.95)',
    bg: 'rgba(16, 185, 129, 0.14)',
    glow: '0 0 28px rgba(16, 185, 129, 0.45)',
    badge: 'linear-gradient(135deg, #059669, #34d399)'
  },
  rose: {
    border: 'rgba(251, 113, 133, 0.95)',
    bg: 'rgba(244, 63, 94, 0.16)',
    glow: '0 0 28px rgba(244, 63, 94, 0.48)',
    badge: 'linear-gradient(135deg, #e11d48, #fb7185)'
  }
};

function frameGlowForState(state: OverlayState): string {
  if (state.status === 'awaiting_approval') {
    return 'inset 0 0 0 3px rgba(251, 191, 36, 0.85), inset 0 0 42px rgba(245, 158, 11, 0.35)';
  }
  if (state.status === 'paused') {
    return 'inset 0 0 0 2px rgba(148, 163, 184, 0.65), inset 0 0 28px rgba(148, 163, 184, 0.2)';
  }
  if (state.mode === 'guide') {
    return 'inset 0 0 0 3px rgba(34, 211, 238, 0.8), inset 0 0 40px rgba(56, 189, 248, 0.28)';
  }
  if (state.mode === 'ask') {
    return 'inset 0 0 0 2px rgba(52, 211, 153, 0.75), inset 0 0 32px rgba(16, 185, 129, 0.24)';
  }
  return 'inset 0 0 0 3px rgba(129, 140, 248, 0.85), inset 0 0 46px rgba(99, 102, 241, 0.32)';
}

function AnnotationElement({ ann }: { ann: ScreenAnnotation }) {
  const palette = COLOR_MAP[ann.color || 'cyan'];
  const leftPct = `${(ann.x / 10).toFixed(2)}%`;
  const topPct = `${(ann.y / 10).toFixed(2)}%`;
  const widthPct = `${((ann.width || 110) / 10).toFixed(2)}%`;
  const heightPct = `${((ann.height || 52) / 10).toFixed(2)}%`;

  if (ann.kind === 'arrow') {
    return (
      <div
        className="pointer-events-none fixed z-30"
        style={{ left: leftPct, top: topPct, transform: 'translate(-100%, -100%)' }}
      >
        <div className="guide-arrow-bounce flex flex-col items-end">
          {ann.label && (
            <div
              className="mb-1.5 flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-white shadow-xl"
              style={{
                background: 'rgba(10, 14, 26, 0.92)',
                border: `1.5px solid ${palette.border}`,
                boxShadow: palette.glow
              }}
            >
              {ann.stepNumber !== undefined && (
                <span
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white"
                  style={{ background: palette.badge }}
                >
                  {ann.stepNumber}
                </span>
              )}
              <span>{ann.label}</span>
            </div>
          )}
          <svg width="34" height="34" viewBox="0 0 34 34" fill="none">
            <path
              d="M4 4 L29 29 M29 29 L29 14 M29 29 L14 29"
              stroke={palette.border}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    );
  }

  if (ann.kind === 'badge') {
    return (
      <div
        className="pointer-events-none fixed z-30"
        style={{ left: leftPct, top: topPct, transform: 'translate(-50%, -50%)' }}
      >
        <div
          className="flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xl"
          style={{
            background: 'rgba(10, 14, 26, 0.94)',
            border: `1.5px solid ${palette.border}`,
            boxShadow: palette.glow
          }}
        >
          {ann.stepNumber !== undefined && (
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold"
              style={{ background: palette.badge }}
            >
              {ann.stepNumber}
            </span>
          )}
          <span>{ann.label || 'Look here'}</span>
        </div>
      </div>
    );
  }

  // 'box' or 'spotlight'
  return (
    <div
      className="pointer-events-none fixed z-20"
      style={{
        left: leftPct,
        top: topPct,
        width: widthPct,
        height: heightPct,
        transform: 'translate(-50%, -50%)'
      }}
    >
      <div
        className={`relative h-full w-full rounded-xl ${ann.kind === 'spotlight' ? 'animate-pulse' : ''}`}
        style={{
          border: `2px solid ${palette.border}`,
          background: palette.bg,
          boxShadow: palette.glow
        }}
      >
        {(ann.label || ann.stepNumber !== undefined) && (
          <div
            className="absolute -top-8 left-0 flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold text-white shadow-lg"
            style={{
              background: 'rgba(10, 14, 26, 0.94)',
              border: `1px solid ${palette.border}`
            }}
          >
            {ann.stepNumber !== undefined && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold"
                style={{ background: palette.badge }}
              >
                {ann.stepNumber}
              </span>
            )}
            <span>{ann.label}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function OverlayApp() {
  const [state, setState] = useState<OverlayState>(INITIAL_OVERLAY);
  const [rippleKey, setRippleKey] = useState(0);

  useEffect(() => {
    const unsubscribe = window.aether.onOverlayState((next) => {
      setState(next);
      if (next.cursor?.clicking && next.cursor.clickSeq) {
        setRippleKey(next.cursor.clickSeq);
      }
    });
    return unsubscribe;
  }, []);

  if (!state.active && state.annotations.length === 0 && !state.cursor.visible) {
    return null;
  }

  const cursorLeft = `${(state.cursor.x / 10).toFixed(2)}%`;
  const cursorTop = `${(state.cursor.y / 10).toFixed(2)}%`;

  return (
    <div className="pointer-events-none fixed inset-0 h-screen w-screen overflow-hidden">
      {/* Glowing Screen Edge Frame */}
      {state.active && (
        <div
          className="hud-frame-active pointer-events-none fixed inset-0 z-10 transition-all duration-300"
          style={{ boxShadow: frameGlowForState(state) }}
        />
      )}

      {/* Top-Center Live Status Capsule */}
      {state.active && state.statusText && (
        <div className="pointer-events-none fixed top-4 left-1/2 z-40 -translate-x-1/2">
          <div className="flex items-center gap-3 rounded-full border border-sky-400/35 bg-slate-950/90 px-4 py-2 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur-xl">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                state.status === 'awaiting_approval'
                  ? 'animate-ping bg-amber-400'
                  : state.status === 'paused'
                    ? 'bg-slate-400'
                    : 'animate-pulse bg-cyan-400'
              }`}
            />
            <span className="font-semibold tracking-wide text-cyan-300">Aether Pilot</span>
            {state.stepText && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-slate-300">
                {state.stepText}
              </span>
            )}
            <span className="max-w-md truncate text-slate-100">{state.statusText}</span>
            <span className="rounded border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
              Esc ×2 stop
            </span>
          </div>
        </div>
      )}

      {/* Visual UI Annotations (Boxes, Spotlights, Arrows, Step Badges) */}
      {state.annotations.map((ann) => (
        <AnnotationElement key={ann.id} ann={ann} />
      ))}

      {/* Animated Skydive Ghost AI Cursor */}
      {state.cursor.visible && (
        <div
          className="pointer-events-none fixed z-50"
          style={{
            left: cursorLeft,
            top: cursorTop,
            transition: 'left 220ms cubic-bezier(0.22, 1, 0.36, 1), top 220ms cubic-bezier(0.22, 1, 0.36, 1)'
          }}
        >
          {/* Sonar click ripple */}
          {rippleKey > 0 && (
            <div
              key={rippleKey}
              className="cursor-ripple absolute left-0 top-0 h-10 w-10 rounded-full border-2 border-cyan-300 bg-cyan-400/20"
            />
          )}

          {/* Soft glow halo */}
          <div
            className="absolute -left-4 -top-4 h-9 w-9 rounded-full blur-md"
            style={{ background: 'rgba(56, 189, 248, 0.45)' }}
          />

          {/* Aether Delta Pointer SVG */}
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            className="relative drop-shadow-[0_2px_10px_rgba(56,189,248,0.85)]"
          >
            <path
              d="M3 2 L24 12.5 L14.8 15.2 L12.2 24.5 Z"
              fill="url(#aetherCursorGrad)"
              stroke="#E0F2FE"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <defs>
              <linearGradient id="aetherCursorGrad" x1="3" y1="2" x2="24" y2="24">
                <stop stopColor="#38BDF8" />
                <stop offset="1" stopColor="#A855F7" />
              </linearGradient>
            </defs>
          </svg>

          {/* Cursor floating label */}
          {state.cursor.label && (
            <div className="ml-5 -mt-1 whitespace-nowrap rounded-lg border border-sky-400/40 bg-slate-950/92 px-2.5 py-1 text-[11px] font-semibold text-sky-100 shadow-lg">
              {state.cursor.label}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
