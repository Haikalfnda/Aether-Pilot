import { describe, expect, it } from 'vitest';
import { buildLiveEndpointConfig } from '../src/main/ai/live-session';

describe('LiveSessionManager endpoint routing', () => {
  it('routes Google Gemini to BidiGenerateContent 16kHz WebSocket', () => {
    const cfg = buildLiveEndpointConfig({
      providerId: 'gemini',
      apiKey: 'AIza-live-test',
      model: 'gemini-4-live'
    });
    expect(cfg.protocol).toBe('gemini-bidi');
    expect(cfg.sampleRate).toBe(16000);
    expect(cfg.url).toContain('BidiGenerateContent?key=AIza-live-test');
  });

  it('routes OpenAI and OpenRouter to 24kHz Realtime WebSockets with Bearer auth', () => {
    const oa = buildLiveEndpointConfig({
      providerId: 'openai',
      apiKey: 'sk-proj-test',
      model: 'gpt-realtime-2.1'
    });
    expect(oa.protocol).toBe('openai-realtime');
    expect(oa.sampleRate).toBe(24000);
    expect(oa.headers.Authorization).toBe('Bearer sk-proj-test');

    const or = buildLiveEndpointConfig({
      providerId: 'openrouter',
      apiKey: 'sk-or-test',
      model: 'google/gemini-3.8-live'
    });
    expect(or.protocol).toBe('openai-realtime');
    expect(or.sampleRate).toBe(24000);
    expect(or.url).toContain('openrouter.ai/api/alpha/realtime');
  });
});
