import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/providers';
import type { AgentPlanResponse } from '../src/shared/types';
import { AgentEngine } from '../src/main/agent/agent-engine';
import { quickLaunch } from '../src/main/agent/quick-launch';
import type { ConfigStore } from '../src/main/config-store';
import type { AIRouter } from '../src/main/ai/router';
import type { DesktopController } from '../src/main/desktop-control';
import type { PluginManager } from '../src/main/plugins/plugin-manager';

vi.mock('electron', () => ({
  screen: {
    getPrimaryDisplay: () => ({ id: 7, bounds: { width: 1280, height: 720 } }),
    getAllDisplays: () => []
  }
}));

const done: AgentPlanResponse = {
  action: { type: 'done', summary: 'OK' },
  riskLevel: 'safe',
  statusMessage: 'Done',
  thought: ''
};

function deferred<T>() {
  let resolve!: (result: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function setup() {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const live = vi.fn(async () => 'live-jpeg');
  const execute = vi.fn(async () => 'opened');
  const schema = vi.fn<() => { riskLevel: string } | undefined>(() => ({ riskLevel: 'safe' }));
  const plan = vi.fn<() => Promise<AgentPlanResponse>>().mockResolvedValue(done);
  const transcribe = vi.fn();
  const resolved = { def: { id: 'test', shortName: 'Test', requiresApiKey: false }, apiKey: '' };
  const engine = new AgentEngine(
    { getSettings: () => settings } as unknown as ConfigStore,
    {
      resolveProvider: () => resolved,
      planStep: plan,
      transcribeIfNeeded: transcribe
    } as unknown as AIRouter,
    { onDoubleEscape: vi.fn() } as unknown as DesktopController,
    {
      getToolSchema: schema,
      getEnabledPluginTools: () => [],
      executeTool: execute
    } as unknown as PluginManager,
    vi.fn(),
    vi.fn(),
    live
  );
  return { engine, resolved, plan, transcribe, execute, schema, live };
}

describe('Quick launch', () => {
  it('accepts exact commands only, never arbitrary arguments or partial instructions', () => {
    expect(quickLaunch('Tolong bukakan aplikasi Kalkulator!', 'win32')?.action).toMatchObject({
      toolName: 'launch_app',
      args: { app: 'calc' }
    });
    expect(quickLaunch('Open Notepad.', 'win32')?.action).toMatchObject({ args: { app: 'notepad' } });
    expect(quickLaunch('open notepad', 'linux')).toBeUndefined();
    for (const goal of [
      'buka Notepad tulis pesan',
      'open cmd.exe',
      'buka chrome & calc',
      'open https://example.com',
      'buka constructor'
    ]) {
      expect(quickLaunch(goal, 'win32')).toBeUndefined();
    }
  });

  it('launches locally without an API key, frame request or AI call', async () => {
    const { engine, resolved, plan, execute, live } = setup();
    resolved.def.requiresApiKey = true;
    await engine.start('buka YouTube', 'autopilot');
    expect(execute).toHaveBeenCalledWith('builtin.launcher', 'open_url', {
      url: 'https://www.youtube.com/'
    });
    expect(live).not.toHaveBeenCalled();
    expect(plan).not.toHaveBeenCalled();
    expect(engine.getRunState()).toMatchObject({ status: 'completed', model: 'Lokal' });
  });

  it.each(['guide', 'ask'] as const)('does not launch in %s mode', async (mode) => {
    const { engine, plan, execute, live } = setup();
    await engine.start('buka YouTube', mode);
    expect(execute).not.toHaveBeenCalled();
    expect(live).toHaveBeenCalledExactlyOnceWith(7);
    expect(plan).toHaveBeenCalledWith(expect.objectContaining({ screenshotBase64: 'live-jpeg', mode }));
  });

  it('respects disabled launcher', async () => {
    const { engine, execute, schema } = setup();
    schema.mockReturnValue(undefined);
    await engine.start('buka YouTube', 'autopilot');
    expect(execute).not.toHaveBeenCalled();
  });

  it('reports a failed launch without retries or AI fallback', async () => {
    const { engine, plan, execute } = setup();
    execute.mockRejectedValue(new Error('Not installed'));
    await engine.start('buka YouTube', 'autopilot');
    expect(engine.getRunState()).toMatchObject({ status: 'error', errorMessage: 'Not installed' });
    expect(plan).not.toHaveBeenCalled();
  });
});

describe('Agent control', () => {
  it('ignores duplicate submits and pauses before executing a pending plan', async () => {
    const { engine, execute, plan } = setup();
    const pending = deferred<AgentPlanResponse>();
    plan.mockReturnValueOnce(pending.promise);
    const running = engine.start('test', 'autopilot');
    await vi.waitFor(() => expect(plan).toHaveBeenCalledOnce());
    await engine.start('open youtube', 'autopilot');
    engine.pause();
    pending.resolve(quickLaunch('open youtube', 'win32')!);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(execute).not.toHaveBeenCalled();
    engine.resume();
    await running;
    expect(execute).toHaveBeenCalledOnce();
  });

  it('keeps a user question paused until it receives a reply', async () => {
    const { engine, plan } = setup();
    plan.mockResolvedValueOnce({ ...done, action: { type: 'ask_user', question: 'Which?' } });
    const running = engine.start('test', 'guide');
    await vi.waitFor(() => expect(engine.getRunState().awaitingReply).toBe(true));
    engine.resume();
    expect(engine.getRunState().status).toBe('paused');
    engine.replyToAgent('next');
    await running;
    expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ userFeedback: 'next' }));
    expect(engine.getRunState().status).toBe('completed');
  });

  it('cannot complete a stopped run after a slow tool returns', async () => {
    const { engine, execute } = setup();
    const pending = deferred<string>();
    execute.mockReturnValue(pending.promise);
    const running = engine.start('open youtube', 'autopilot');
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    engine.stop();
    pending.resolve('opened');
    await running;
    expect(engine.getRunState().status).toBe('stopped');
  });

  it('discards late voice transcripts after stop', async () => {
    const { engine, transcribe, execute } = setup();
    const pending = deferred<{ goalText: string }>();
    transcribe.mockReturnValue(pending.promise);
    const running = engine.start('', 'autopilot', { base64: 'audio', mimeType: 'audio/wav' });
    engine.stop();
    pending.resolve({ goalText: 'buka YouTube' });
    await running;
    expect(engine.getRunState().goal).not.toContain('YouTube');
    expect(execute).not.toHaveBeenCalled();
  });
});
