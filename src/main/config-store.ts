import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { DEFAULT_SETTINGS, LEGACY_MODEL_MIGRATIONS } from '../shared/providers';
import type { AppSettings, ProviderUserConfig } from '../shared/types';

const ENV_KEY_MAP: Record<string, string[]> = {
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  openrouter: ['OPENROUTER_API_KEY'],
  groq: ['GROQ_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  xai: ['XAI_API_KEY']
};

const ENC_PREFIX = 'enc:v1:';

function encryptSecret(plain: string): string {
  if (!plain) return '';
  try {
    if (safeStorage?.isEncryptionAvailable?.()) {
      const buf = safeStorage.encryptString(plain);
      return `${ENC_PREFIX}${buf.toString('base64')}`;
    }
  } catch {
    // Fallback to plain storage if OS keystore is unavailable
  }
  return plain;
}

function decryptSecret(stored?: string): string {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  try {
    if (safeStorage?.isEncryptionAvailable?.()) {
      const raw = Buffer.from(stored.slice(ENC_PREFIX.length), 'base64');
      return safeStorage.decryptString(raw);
    }
  } catch {
    return '';
  }
  return '';
}

export class ConfigStore {
  private filePath: string;
  private cache: AppSettings;

  constructor(customDir?: string) {
    const dir = customDir || app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    this.filePath = path.join(dir, 'settings.json');
    this.cache = this.loadFromDisk();
  }

  private loadFromDisk(): AppSettings {
    const base: AppSettings = structuredClone(DEFAULT_SETTINGS);
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<AppSettings>;
        const mergedProviders: Record<string, ProviderUserConfig> = { ...base.providers };
        if (raw.providers) {
          for (const [id, cfg] of Object.entries(raw.providers)) {
            const migratedModel =
              cfg.model && LEGACY_MODEL_MIGRATIONS[cfg.model]
                ? LEGACY_MODEL_MIGRATIONS[cfg.model]
                : cfg.model;
            mergedProviders[id] = {
              ...mergedProviders[id],
              ...cfg,
              model: migratedModel ?? mergedProviders[id]?.model,
              apiKey: decryptSecret(cfg.apiKey)
            };
          }
        }
        return {
          ...base,
          ...raw,
          providers: mergedProviders,
          enabledPlugins: {
            ...base.enabledPlugins,
            ...(raw.enabledPlugins || {})
          }
        };
      }
    } catch {
      // Return defaults if settings file is corrupted
    }
    return base;
  }

  private saveToDisk(settings: AppSettings): void {
    const encryptedProviders: Record<string, ProviderUserConfig> = {};
    for (const [id, cfg] of Object.entries(settings.providers)) {
      encryptedProviders[id] = {
        ...cfg,
        apiKey: cfg.apiKey ? encryptSecret(cfg.apiKey) : undefined
      };
    }
    const serialized: AppSettings = {
      ...settings,
      providers: encryptedProviders
    };
    fs.writeFileSync(this.filePath, JSON.stringify(serialized, null, 2), 'utf8');
  }

  getSettings(): AppSettings {
    return structuredClone(this.cache);
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const mergedProviders = { ...this.cache.providers };
    if (partial.providers) {
      for (const [id, cfg] of Object.entries(partial.providers)) {
        mergedProviders[id] = {
          ...mergedProviders[id],
          ...cfg
        };
      }
    }

    this.cache = {
      ...this.cache,
      ...partial,
      providers: mergedProviders,
      enabledPlugins: {
        ...this.cache.enabledPlugins,
        ...(partial.enabledPlugins || {})
      }
    };
    this.saveToDisk(this.cache);
    return this.getSettings();
  }

  resolveApiKey(providerId: string): string {
    const direct = this.cache.providers[providerId]?.apiKey?.trim();
    if (direct) return direct;
    const envNames = ENV_KEY_MAP[providerId] || [];
    for (const envName of envNames) {
      const val = process.env[envName]?.trim();
      if (val) return val;
    }
    return '';
  }
}
