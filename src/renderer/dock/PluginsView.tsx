import React, { useState } from 'react';
import {
  AlertCircle,
  Cpu,
  FolderOpen,
  FolderPlus,
  Plug,
  RefreshCw,
  Wrench
} from 'lucide-react';
import type { LoadedPluginInfo } from '../../shared/types';

interface PluginsViewProps {
  plugins: LoadedPluginInfo[];
  onToggle: (pluginId: string, enabled: boolean) => Promise<void>;
  onReload: () => Promise<void>;
  onImport: () => Promise<{ ok: boolean; message: string }>;
  onOpenFolder: () => Promise<void>;
}

export function PluginsView({
  plugins,
  onToggle,
  onReload,
  onImport,
  onOpenFolder
}: PluginsViewProps) {
  const [banner, setBanner] = useState<{ ok: boolean; message: string } | null>(null);

  const handleImport = async () => {
    const res = await onImport();
    setBanner(res);
  };

  return (
    <div className="no-drag flex flex-1 flex-col gap-3 overflow-hidden border-t border-white/10 pt-3">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-white">Aether Plugin Ecosystem</h3>
          <p className="text-[11px] text-slate-400">
            Plug in custom AI APIs (Provider Plugins) or new desktop capabilities (Tool Plugins).
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleImport()}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-sky-100 ring-1 ring-sky-400/40 transition hover:bg-sky-500/35"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Import Plugin
          </button>
          <button
            type="button"
            onClick={() => void onOpenFolder()}
            title="Open local plugins folder"
            className="flex items-center gap-1 rounded-lg bg-white/8 px-2 py-1.5 text-[11px] text-slate-200 transition hover:bg-white/15"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Folder
          </button>
          <button
            type="button"
            onClick={() => void onReload()}
            title="Reload plugins"
            className="rounded-lg bg-white/8 p-1.5 text-slate-200 transition hover:bg-white/15"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            banner.ok
              ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200'
              : 'border-rose-400/35 bg-rose-500/12 text-rose-200'
          }`}
        >
          {banner.message}
        </div>
      )}

      {/* Plugin cards */}
      <div className="aether-scroll flex-1 space-y-2 overflow-y-auto pr-1">
        {plugins.map((plugin) => (
          <div
            key={plugin.id}
            className="rounded-xl border border-white/10 bg-white/[0.035] p-3 transition hover:border-white/18"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-white">{plugin.name}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    v{plugin.version}
                  </span>
                  <span
                    className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      plugin.kind === 'provider'
                        ? 'bg-purple-500/25 text-purple-200'
                        : 'bg-sky-500/20 text-sky-200'
                    }`}
                  >
                    {plugin.kind === 'provider' ? (
                      <Cpu className="h-2.5 w-2.5" />
                    ) : (
                      <Wrench className="h-2.5 w-2.5" />
                    )}
                    {plugin.kind}
                  </span>
                  {plugin.builtin ? (
                    <span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] text-slate-400">
                      Built-in
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                      External
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {plugin.description}
                </p>
                {plugin.tools.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {plugin.tools.map((t) => (
                      <span
                        key={t.name}
                        className="flex items-center gap-1 rounded-md border border-white/10 bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                      >
                        <Plug className="h-2.5 w-2.5 text-sky-400" />
                        {t.name}
                      </span>
                    ))}
                  </div>
                )}
                {plugin.error && (
                  <p className="mt-1.5 flex items-center gap-1 text-[11px] text-rose-300">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {plugin.error}
                  </p>
                )}
              </div>

              <label className="relative inline-flex cursor-pointer items-center">
                <input
                  type="checkbox"
                  checked={plugin.enabled}
                  disabled={Boolean(plugin.error)}
                  onChange={(e) => void onToggle(plugin.id, e.target.checked)}
                  className="peer sr-only"
                />
                <div className="h-5 w-9 rounded-full bg-slate-700 transition peer-checked:bg-sky-500 peer-disabled:opacity-40 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
              </label>
            </div>
          </div>
        ))}
      </div>

      {/* Plugin SDK hint */}
      <div className="rounded-lg border border-white/8 bg-slate-950/60 px-3 py-2 text-[10px] text-slate-400">
        Build your own AI Provider or Tool plugin by adding a folder with{' '}
        <code className="text-sky-300">aether-plugin.json</code> +{' '}
        <code className="text-sky-300">index.js</code>. Check{' '}
        <code className="text-slate-200">plugins-examples/</code> in the repository.
      </div>
    </div>
  );
}
