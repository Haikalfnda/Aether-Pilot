import type { AgentPlanResponse, ConnectionTestResult } from '../../shared/types';
import {
  buildUserTurnPrompt,
  normalizeBaseUrl,
  parseAgentPlanResponse,
  parseHttpError,
  type PlanStepRequest,
  type ProviderAdapter
} from './adapter';

export class AnthropicAdapter implements ProviderAdapter {
  async planStep(req: PlanStepRequest): Promise<AgentPlanResponse> {
    if (!req.apiKey) {
      throw new Error(
        'Anthropic API key is missing. Add it in Settings or set ANTHROPIC_API_KEY.'
      );
    }

    const baseUrl = normalizeBaseUrl(req.baseUrl);
    const endpoint = `${baseUrl}/messages`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': req.apiKey,
        'anthropic-version': '2023-06-01',
        ...(req.customHeaders || {})
      },
      body: JSON.stringify({
        model: req.model,
        max_tokens: 1400,
        temperature: 0.2,
        system: req.systemPrompt,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: req.screenshotMimeType,
                  data: req.screenshotBase64
                }
              },
              {
                type: 'text',
                text: buildUserTurnPrompt(req)
              }
            ]
          }
        ]
      }),
      signal: req.signal
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Anthropic API Error (${parseHttpError(res.status, text)})`);
    }

    const json = JSON.parse(text) as {
      content?: Array<{ type?: string; text?: string }>;
    };

    const outputText =
      json.content
        ?.filter((c) => c.type === 'text')
        .map((c) => c.text || '')
        .join('\n')
        .trim() || '';

    return parseAgentPlanResponse(outputText, req.mode);
  }

  async testConnection(params: {
    apiKey: string;
    baseUrl: string;
    model: string;
    customHeaders?: Record<string, string>;
  }): Promise<ConnectionTestResult> {
    const start = Date.now();
    if (!params.apiKey) {
      return { ok: false, latencyMs: 0, message: 'API key is required for Anthropic Claude.' };
    }
    try {
      const baseUrl = normalizeBaseUrl(params.baseUrl);
      const res = await fetch(`${baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': params.apiKey,
          'anthropic-version': '2023-06-01',
          ...(params.customHeaders || {})
        },
        body: JSON.stringify({
          model: params.model,
          max_tokens: 12,
          messages: [{ role: 'user', content: 'Reply with OK' }]
        })
      });
      const body = await res.text();
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return { ok: false, latencyMs, message: parseHttpError(res.status, body) };
      }
      return {
        ok: true,
        latencyMs,
        modelUsed: params.model,
        message: `Connected to Anthropic (${params.model}) in ${latencyMs}ms.`
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: `Connection failed: ${err instanceof Error ? err.message : String(err)}`
      };
    }
  }
}
