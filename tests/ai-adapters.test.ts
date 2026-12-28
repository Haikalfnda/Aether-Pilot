import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANTHROPIC_API_VERSION, AnthropicAdapter } from '../src/main/ai/anthropic-adapter';
import { GeminiAdapter } from '../src/main/ai/gemini-adapter';
import { OpenAICompatibleAdapter } from '../src/main/ai/openai-compat-adapter';

const mockPlanJson = JSON.stringify({
  thought: 'Observed screen.',
  statusMessage: 'Done',
  riskLevel: 'safe',
  action: { type: 'done', summary: 'All set.' }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('2026 AI Provider Adapters', () => {
  it('uses Anthropic API 2026-10-21 with Bearer auth and omits forbidden temperature param', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ content: [{ type: 'text', text: mockPlanJson }] })
    });
    vi.stubGlobal('fetch', fetchMock);

    const adapter = new AnthropicAdapter();
    await adapter.planStep({
      systemPrompt: 'sys',
      goal: 'test',
      mode: 'ask',
      screenshotBase64: 'AAAA',
      screenshotMimeType: 'image/jpeg',
      history: [],
      apiKey: 'sk-ant-test',
      baseUrl: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-5-6'
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['anthropic-version']).toBe(ANTHROPIC_API_VERSION);
    expect(headers.Authorization).toBe('Bearer sk-ant-test');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.temperature).toBeUndefined();
    expect(body.model).toBe('claude-sonnet-5-6');
  });

  it('uses Google Gemini Interactions API (/v1beta/interactions) with nested model_output content blocks', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          id: 'v1_int_123',
          status: 'completed',
          outputs: [
            { type: 'thought', text: 'internal reasoning' },
            {
              type: 'model_output',
              content: [{ type: 'text', text: mockPlanJson }]
            }
          ]
        })
    });
    vi.stubGlobal('fetch', fetchMock);

    const adapter = new GeminiAdapter();
    const result = await adapter.planStep({
      systemPrompt: 'sys',
      goal: 'test',
      mode: 'ask',
      screenshotBase64: 'AAAA',
      screenshotMimeType: 'image/jpeg',
      history: [],
      apiKey: 'AIza-test-key',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-3.5-flash-lite'
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(url).not.toContain('AIza-test-key');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('AIza-test-key');
    const body = JSON.parse(String(init.body)) as {
      model: string;
      input: Array<{ type: string }>;
      generation_config?: { thinking_level?: string };
      temperature?: number;
    };
    expect(body.model).toBe('gemini-3.5-flash-lite');
    expect(body.generation_config?.thinking_level).toBe('minimal');
    expect(body.temperature).toBeUndefined();
    expect(body.input.some((b) => b.type === 'image')).toBe(true);
    expect(result.action.type).toBe('done');
    expect(result.interactionId).toBe('v1_int_123');
  });

  it('uses max_completion_tokens for OpenAI GPT-6 models and omits temperature', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ choices: [{ message: { content: mockPlanJson } }] })
    });
    vi.stubGlobal('fetch', fetchMock);

    const adapter = new OpenAICompatibleAdapter();
    await adapter.planStep({
      systemPrompt: 'sys',
      goal: 'test',
      mode: 'ask',
      screenshotBase64: 'AAAA',
      screenshotMimeType: 'image/jpeg',
      history: [],
      apiKey: 'sk-proj-test',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-6.1-terra'
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.max_completion_tokens).toBe(2400);
    expect(body.max_tokens).toBeUndefined();
    expect(body.temperature).toBeUndefined();
  });
});
