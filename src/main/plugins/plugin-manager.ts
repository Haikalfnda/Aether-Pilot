import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type {
  AgentPlanResponse,
  ConnectionTestResult,
  LoadedPluginInfo,
  PluginManifest,
  PluginToolSchema,
  ProviderDefinition
} from '../../shared/types';
import type { PlanStepRequest } from '../ai/adapter';
import { BUILTIN_PLUGINS, type PluginRuntimeToolHandler } from './builtin-plugins';

export interface ExternalProviderHandler {
  planStep(req: PlanStepRequest): Promise<AgentPlanResponse>;
  testConnection?: (params: {
    apiKey: string;
    baseUrl: string;
    model: string;
    customHeaders?: Record<string, string>;
  }) => Promise<ConnectionTestResult>;
}

interface InternalPluginRecord {
  info: LoadedPluginInfo;
  tools: Record<string, PluginRuntimeToolHandler>;
  providerDef?: ProviderDefinition;
  providerHandler?: ExternalProviderHandler;
}

export function validatePluginManifest(raw: unknown): { valid: boolean; error?: string; manifest?: PluginManifest } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Manifest must be a JSON object.' };
  }
  const m = raw as Partial<PluginManifest>;
  if (!m.id || typeof m.id !== 'string' || !/^[a-z0-9._-]+$/i.test(m.id)) {
    return { valid: false, error: 'Manifest requires a valid alphanumeric id (a-z, 0-9, ., _, -).' };
  }
  if (!m.name || typeof m.name !== 'string') {
    return { valid: false, error: 'Manifest requires a name string.' };
  }
  if (!m.version || typeof m.version !== 'string') {
    return { valid: false, error: 'Manifest requires a version string.' };
  }
  if (!m.kind || !['tool', 'provider', 'hybrid'].includes(m.kind)) {
    return { valid: false, error: 'Manifest kind must be "tool", "provider", or "hybrid".' };
  }
  return {
    valid: true,
    manifest: {
      id: m.id,
      name: m.name,
      version: m.version,
      description: m.description || '',
      author: m.author || 'Community',
      kind: m.kind,
      entry: m.entry,
      defaultEnabled: m.defaultEnabled ?? true,
      provider: m.provider,
      tools: Array.isArray(m.tools) ? m.tools : []
    }
  };
}

export class PluginManager {
  private pluginsDir: string;
  private records = new Map<string, InternalPluginRecord>();
  private enabledMap: Record<string, boolean>;

  constructor(pluginsDir: string, initialEnabled: Record<string, boolean> = {}) {
    this.pluginsDir = pluginsDir;
    this.enabledMap = { ...initialEnabled };
    fs.mkdirSync(this.pluginsDir, { recursive: true });
    this.reload();
  }

  getPluginsDirectory(): string {
    return this.pluginsDir;
  }

  setEnabledMap(enabled: Record<string, boolean>): void {
    this.enabledMap = { ...enabled };
    for (const rec of this.records.values()) {
      if (rec.info.id in this.enabledMap) {
        rec.info.enabled = Boolean(this.enabledMap[rec.info.id]);
      }
    }
  }

  togglePlugin(pluginId: string, enabled: boolean): LoadedPluginInfo[] {
    this.enabledMap[pluginId] = enabled;
    const rec = this.records.get(pluginId);
    if (rec) rec.info.enabled = enabled;
    return this.listPlugins();
  }

  reload(): LoadedPluginInfo[] {
    this.records.clear();

    // 1. Register built-in official plugins
    for (const bundle of BUILTIN_PLUGINS) {
      const m = bundle.manifest;
      const enabled =
        m.id in this.enabledMap ? Boolean(this.enabledMap[m.id]) : Boolean(m.defaultEnabled ?? true);
      this.records.set(m.id, {
        info: {
          id: m.id,
          name: m.name,
          version: m.version,
          description: m.description,
          author: m.author || 'Aether Pilot Core',
          kind: m.kind,
          builtin: true,
          enabled,
          tools: m.tools || []
        },
        tools: bundle.tools
      });
    }

    // 2. Discover external user plugins in ~/.aether-pilot / userData/plugins
    if (fs.existsSync(this.pluginsDir)) {
      const entries = fs.readdirSync(this.pluginsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const folder = path.join(this.pluginsDir, entry.name);
        this.loadExternalPlugin(folder);
      }
    }

    return this.listPlugins();
  }

  private loadExternalPlugin(folder: string): void {
    const manifestPath = path.join(folder, 'aether-plugin.json');
    if (!fs.existsSync(manifestPath)) return;

    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const check = validatePluginManifest(raw);
      if (!check.valid || !check.manifest) {
        throw new Error(check.error || 'Invalid manifest');
      }
      const m = check.manifest;
      if (this.records.get(m.id)?.info.builtin) throw new Error('Built-in plugin ID is reserved.');
      const enabled =
        m.id in this.enabledMap ? Boolean(this.enabledMap[m.id]) : Boolean(m.defaultEnabled ?? true);

      let tools: Record<string, PluginRuntimeToolHandler> = {};
      let providerHandler: ExternalProviderHandler | undefined;

      if (m.entry) {
        const entryPath = path.resolve(folder, m.entry);
        // Prevent path traversal outside plugin folder
        if (!entryPath.startsWith(path.resolve(folder))) {
          throw new Error('Plugin entry must be inside the plugin directory.');
        }
        const localRequire = createRequire(entryPath);
        delete localRequire.cache[localRequire.resolve(entryPath)];
        const mod = localRequire(entryPath) as {
          tools?: Record<string, PluginRuntimeToolHandler>;
          provider?: ExternalProviderHandler;
          default?: {
            tools?: Record<string, PluginRuntimeToolHandler>;
            provider?: ExternalProviderHandler;
          };
        };
        const resolved = mod.default || mod;
        if (resolved.tools && typeof resolved.tools === 'object') {
          tools = resolved.tools;
        }
        if (resolved.provider && typeof resolved.provider.planStep === 'function') {
          providerHandler = resolved.provider;
        }
      }

      let providerDef: ProviderDefinition | undefined;
      if (m.provider) {
        providerDef = {
          ...m.provider,
          protocol: providerHandler ? 'plugin' : m.provider.protocol || 'openai-compatible',
          isPlugin: true,
          pluginId: m.id,
          badge: m.provider.badge || 'Plugin'
        };
      }

      this.records.set(m.id, {
        info: {
          id: m.id,
          name: m.name,
          version: m.version,
          description: m.description,
          author: m.author || 'Community',
          kind: m.kind,
          builtin: false,
          enabled,
          path: folder,
          tools: m.tools || [],
          providerId: providerDef?.id
        },
        tools,
        providerDef,
        providerHandler
      });
    } catch (err) {
      const fallbackId = `invalid.${path.basename(folder)}`;
      this.records.set(fallbackId, {
        info: {
          id: fallbackId,
          name: path.basename(folder),
          version: '0.0.0',
          description: 'Failed to load plugin.',
          author: 'Unknown',
          kind: 'tool',
          builtin: false,
          enabled: false,
          path: folder,
          tools: [],
          error: err instanceof Error ? err.message : String(err)
        },
        tools: {}
      });
    }
  }

  importPluginFolder(sourceDir: string): { ok: boolean; message: string; plugins: LoadedPluginInfo[] } {
    const manifestPath = path.join(sourceDir, 'aether-plugin.json');
    if (!fs.existsSync(manifestPath)) {
      return {
        ok: false,
        message: 'Selected folder does not contain an aether-plugin.json manifest.',
        plugins: this.listPlugins()
      };
    }

    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const check = validatePluginManifest(raw);
      if (!check.valid || !check.manifest) {
        return {
          ok: false,
          message: check.error || 'Invalid plugin manifest.',
          plugins: this.listPlugins()
        };
      }

      const destDir = path.join(this.pluginsDir, check.manifest.id);
      fs.cpSync(sourceDir, destDir, { recursive: true, force: true });
      this.enabledMap[check.manifest.id] = true;
      const plugins = this.reload();
      return {
        ok: true,
        message: `Installed plugin "${check.manifest.name}" v${check.manifest.version}.`,
        plugins
      };
    } catch (err) {
      return {
        ok: false,
        message: `Failed to import plugin: ${err instanceof Error ? err.message : String(err)}`,
        plugins: this.listPlugins()
      };
    }
  }

  listPlugins(): LoadedPluginInfo[] {
    return Array.from(this.records.values()).map((r) => ({ ...r.info }));
  }

  getEnabledPluginTools(): Array<{ pluginId: string; pluginName: string; schema: PluginToolSchema }> {
    const out: Array<{ pluginId: string; pluginName: string; schema: PluginToolSchema }> = [];
    for (const rec of this.records.values()) {
      if (!rec.info.enabled || rec.info.error) continue;
      for (const schema of rec.info.tools) {
        out.push({ pluginId: rec.info.id, pluginName: rec.info.name, schema });
      }
    }
    return out;
  }

  getToolSchema(pluginId: string, toolName: string): PluginToolSchema | undefined {
    const rec = this.records.get(pluginId);
    if (!rec || !rec.info.enabled) return undefined;
    return rec.info.tools.find((t) => t.name === toolName);
  }

  async executeTool(
    pluginId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<string> {
    const rec = this.records.get(pluginId);
    if (!rec) throw new Error(`Plugin "${pluginId}" is not installed.`);
    if (!rec.info.enabled) throw new Error(`Plugin "${rec.info.name}" is currently disabled.`);
    const handler = rec.tools[toolName];
    if (!handler) throw new Error(`Tool "${toolName}" was not found in plugin "${pluginId}".`);
    return handler(args);
  }

  getPluginProviders(): ProviderDefinition[] {
    const out: ProviderDefinition[] = [];
    for (const rec of this.records.values()) {
      if (rec.info.enabled && rec.providerDef) {
        out.push(rec.providerDef);
      }
    }
    return out;
  }

  getExternalProviderHandler(providerId: string): ExternalProviderHandler | undefined {
    for (const rec of this.records.values()) {
      if (rec.info.enabled && rec.providerDef?.id === providerId && rec.providerHandler) {
        return rec.providerHandler;
      }
    }
    return undefined;
  }
}
