import type { AgentPlanResponse, ConnectionTestResult } from '../../shared/types';
import {
  buildUserTurnPrompt,
  normalizeBaseUrl,
  parseAgentPlanResponse,
  parseHttpError,
  type LiveModelsResult,
  type PlanStepRequest,
  type ProviderAdapter
} from './adapter';

/** Latest Anthropic Messages API version (2026-10-21 — uses Bearer auth, omits deprecated temperature/top_p). */
export const ANTHROPIC_API_VERSION = '2026-10-21';

export class AnthropicAdapter implements ProviderAdapter {
  private buildHeaders(apiKey: string, customHeaders?: Record<string, string>): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'anthropic-version': ANTHROPIC_API_VERSION,
      ...(customHeaders || {})
    };
  }

  async planStep(req: PlanStepRequest): Promise<AgentPlanResponse> {
    if (!req.apiKey) {
      throw new Error(
        'Anthropic API key is missing. Add it in Settings or set ANTHROPIC_API_KEY.'
      );
    }

    const baseUrl = normalizeBaseUrl(req.baseUrl);
    const endpoint = `${baseUrl}/messages`;

    // Note: Anthropic API 2026-10-21 rejects sampling params (temperature/top_p/top_k) with HTTP 400.
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: this.buildHeaders(req.apiKey, req.customHeaders),
      body: JSON.stringify({
        model: req.model,
        max_tokens: 1800,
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

  async listModels(params: {
    apiKey: string;
    baseUrl: string;
    customHeaders?: Record<string, string>;
  }): Promise<LiveModelsResult> {
    if (!params.apiKey) {
      return { ok: false, models: [], message: 'API key is required to fetch Anthropic models.' };
    }
    try {
      const baseUrl = normalizeBaseUrl(params.baseUrl);
      const res = await fetch(`${baseUrl}/models?limit=100`, {
        headers: this.buildHeaders(params.apiKey, params.customHeaders)
      });
      const body = await res.text();
      if (!res.ok) {
        return { ok: false, models: [], message: parseHttpError(res.status, body) };
      }
      const data = JSON.parse(body) as { data?: Array<{ id?: string }> };
      const models = (data.data || []).map((m) => m.id || '').filter(Boolean);
      return {
        ok: true,
        models,
        message: `Synced ${models.length} live Claude models (API ${ANTHROPIC_API_VERSION}).`
      };
    } catch (err) {
      return {
        ok: false,
        models: [],
        message: `Failed to list Claude models: ${err instanceof Error ? err.message : String(err)}`
      };
    }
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
        headers: this.buildHeaders(params.apiKey, params.customHeaders),
        body: JSON.stringify({
          model: params.model,
          max_tokens: 16,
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
        message: `Connected to Anthropic ${params.model} (API ${ANTHROPIC_API_VERSION}) in ${latencyMs}ms.`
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
