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

interface InteractionResponse {
  id?: string;
  output_text?: string;
  outputs?: Array<{
    type?: string;
    text?: string;
  }>;
}

function extractInteractionText(json: InteractionResponse): string {
  if (typeof json.output_text === 'string' && json.output_text.trim()) {
    return json.output_text.trim();
  }
  if (Array.isArray(json.outputs)) {
    return json.outputs
      .filter((o) => o.type === 'text' || typeof o.text === 'string')
      .map((o) => o.text || '')
      .join('\n')
      .trim();
  }
  return '';
}

/**
 * Google Gemini Adapter powered by the 2026 Interactions API (/v1beta/interactions)
 * with automatic fallback to generateContent for custom proxies or legacy gateways.
 */
export class GeminiAdapter implements ProviderAdapter {
  private buildHeaders(apiKey: string, customHeaders?: Record<string, string>): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      ...(customHeaders || {})
    };
  }

  private async planViaGenerateContent(req: PlanStepRequest): Promise<AgentPlanResponse> {
    const baseUrl = normalizeBaseUrl(req.baseUrl);
    const endpoint = `${baseUrl}/models/${encodeURIComponent(req.model)}:generateContent`;

    const parts: Array<Record<string, unknown>> = [
      { text: buildUserTurnPrompt(req) },
      {
        inline_data: {
          mime_type: req.screenshotMimeType,
          data: req.screenshotBase64
        }
      }
    ];

    if (req.audio?.base64) {
      parts.push({
        inline_data: {
          mime_type: req.audio.mimeType || 'audio/webm',
          data: req.audio.base64
        }
      });
    }

    // Note: Gemini 3.5+ / 4 models do not support custom temperature parameters.
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: this.buildHeaders(req.apiKey, req.customHeaders),
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: req.systemPrompt }]
        },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json'
        }
      }),
      signal: req.signal
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Gemini API Error (${parseHttpError(res.status, text)})`);
    }

    const json = JSON.parse(text) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const outputText =
      json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('\n')
        .trim() || '';

    return parseAgentPlanResponse(outputText, req.mode);
  }

  async planStep(req: PlanStepRequest): Promise<AgentPlanResponse> {
    if (!req.apiKey) {
      throw new Error('Google Gemini API key is missing. Add it in Settings or set GEMINI_API_KEY.');
    }

    const baseUrl = normalizeBaseUrl(req.baseUrl);
    const interactionsUrl = `${baseUrl}/interactions`;

    const input: Array<Record<string, unknown>> = [
      { type: 'text', text: buildUserTurnPrompt(req) },
      {
        type: 'image',
        data: req.screenshotBase64,
        mime_type: req.screenshotMimeType
      }
    ];

    if (req.audio?.base64) {
      input.push({
        type: 'audio',
        data: req.audio.base64,
        mime_type: req.audio.mimeType || 'audio/webm'
      });
    }

    const res = await fetch(interactionsUrl, {
      method: 'POST',
      headers: this.buildHeaders(req.apiKey, req.customHeaders),
      body: JSON.stringify({
        model: req.model,
        system_instruction: req.systemPrompt,
        input
      }),
      signal: req.signal
    });

    const text = await res.text();
    if (res.ok) {
      const json = JSON.parse(text) as InteractionResponse;
      const outputText = extractInteractionText(json);
      if (outputText) {
        return parseAgentPlanResponse(outputText, req.mode);
      }
    }

    // Fallback to generateContent if a custom gateway doesn't implement /interactions yet
    if (res.status === 404 || res.status === 405 || res.status === 400) {
      return this.planViaGenerateContent(req);
    }

    throw new Error(`Gemini Interactions API Error (${parseHttpError(res.status, text)})`);
  }

  async listModels(params: {
    apiKey: string;
    baseUrl: string;
    customHeaders?: Record<string, string>;
  }): Promise<LiveModelsResult> {
    if (!params.apiKey) {
      return { ok: false, models: [], message: 'API key is required to fetch Gemini models.' };
    }
    try {
      const baseUrl = normalizeBaseUrl(params.baseUrl);
      const res = await fetch(`${baseUrl}/models?pageSize=100`, {
        headers: this.buildHeaders(params.apiKey, params.customHeaders)
      });
      const body = await res.text();
      if (!res.ok) {
        return { ok: false, models: [], message: parseHttpError(res.status, body) };
      }
      const data = JSON.parse(body) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const models = (data.models || [])
        .filter(
          (m) =>
            !m.supportedGenerationMethods ||
            m.supportedGenerationMethods.includes('generateContent')
        )
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((id) => id.startsWith('gemini'));
      return {
        ok: true,
        models,
        message: `Synced ${models.length} live Gemini models.`
      };
    } catch (err) {
      return {
        ok: false,
        models: [],
        message: `Failed to list Gemini models: ${err instanceof Error ? err.message : String(err)}`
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
      return { ok: false, latencyMs: 0, message: 'API key is required for Google Gemini.' };
    }
    try {
      const baseUrl = normalizeBaseUrl(params.baseUrl);
      // Primary: Interactions API
      const res = await fetch(`${baseUrl}/interactions`, {
        method: 'POST',
        headers: this.buildHeaders(params.apiKey, params.customHeaders),
        body: JSON.stringify({
          model: params.model,
          input: 'Reply with OK'
        })
      });
      const body = await res.text();
      const latencyMs = Date.now() - start;
      if (res.ok) {
        return {
          ok: true,
          latencyMs,
          modelUsed: params.model,
          message: `Connected via Gemini Interactions API (${params.model}) in ${latencyMs}ms.`
        };
      }

      // Fallback ping via generateContent for custom proxies
      if (res.status === 404 || res.status === 405) {
        const fbRes = await fetch(
          `${baseUrl}/models/${encodeURIComponent(params.model)}:generateContent`,
          {
            method: 'POST',
            headers: this.buildHeaders(params.apiKey, params.customHeaders),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
              generationConfig: { maxOutputTokens: 16 }
            })
          }
        );
        const fbBody = await fbRes.text();
        const fbMs = Date.now() - start;
        if (fbRes.ok) {
          return {
            ok: true,
            latencyMs: fbMs,
            modelUsed: params.model,
            message: `Connected to Google Gemini (${params.model}) in ${fbMs}ms.`
          };
        }
        return { ok: false, latencyMs: fbMs, message: parseHttpError(fbRes.status, fbBody) };
      }

      return { ok: false, latencyMs, message: parseHttpError(res.status, body) };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: `Connection failed: ${err instanceof Error ? err.message : String(err)}`
      };
    }
  }
}
