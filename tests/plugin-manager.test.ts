import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  clipboard: {
    readText: async () => 'mock-clipboard',
    writeText: vi.fn(async () => undefined)
  },
  shell: {
    openExternal: vi.fn(),
    openPath: vi.fn()
  }
}));

import { PluginManager, validatePluginManifest } from '../src/main/plugins/plugin-manager';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-pilot-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('PluginManager', () => {
  it('validates plugin manifests cleanly', () => {
    expect(validatePluginManifest({ id: 'bad id!', name: 'X', version: '1.0', kind: 'tool' }).valid).toBe(
      false
    );
    expect(
      validatePluginManifest({ id: 'acme.helper', name: 'Helper', version: '1.0.0', kind: 'tool' }).valid
    ).toBe(true);
  });

  it('loads built-in plugins and executes clipboard tool', async () => {
    const dir = createTempDir();
    const pm = new PluginManager(dir);
    const list = pm.listPlugins();
    expect(list.some((p) => p.id === 'builtin.clipboard')).toBe(true);
    expect(list.some((p) => p.id === 'builtin.shell' && p.enabled === false)).toBe(true);

    const out = await pm.executeTool('builtin.clipboard', 'read_clipboard', {});
    expect(out).toContain('mock-clipboard');
  });

  it('imports and runs an external tool & provider plugin folder', async () => {
    const pluginsRoot = createTempDir();
    const srcPlugin = createTempDir();

    fs.writeFileSync(
      path.join(srcPlugin, 'aether-plugin.json'),
      JSON.stringify({
        id: 'community.echo-plugin',
        name: 'Echo Test Plugin',
        version: '1.2.0',
        kind: 'hybrid',
        entry: 'index.js',
        provider: {
          id: 'echo-ai',
          name: 'Echo AI',
          shortName: 'Echo',
          description: 'Test provider plugin',
          defaultBaseUrl: 'http://localhost:9999/v1',
          defaultModel: 'echo-v1',
          requiresApiKey: false,
          models: [{ id: 'echo-v1', label: 'Echo v1', vision: true }]
        },
        tools: [
          {
            name: 'ping_echo',
            description: 'Echoes message',
            parameters: { msg: { type: 'string', description: 'Message' } }
          }
        ]
      })
    );

    fs.writeFileSync(
      path.join(srcPlugin, 'index.js'),
      `module.exports = { tools: { async ping_echo(args) { return 'ECHO:' + args.msg; } } };`
    );

    const pm = new PluginManager(pluginsRoot);
    const imported = pm.importPluginFolder(srcPlugin);
    expect(imported.ok).toBe(true);
    expect(pm.getPluginProviders().some((p) => p.id === 'echo-ai')).toBe(true);

    const res = await pm.executeTool('community.echo-plugin', 'ping_echo', { msg: 'Aether' });
    expect(res).toBe('ECHO:Aether');

    pm.togglePlugin('community.echo-plugin', false);
    await expect(
      pm.executeTool('community.echo-plugin', 'ping_echo', { msg: 'Aether' })
    ).rejects.toThrow(/disabled/i);
  });
});
