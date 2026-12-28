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

interface InteractionContentPart {
  type?: string;
  text?: string;
}

interface InteractionOutputItem {
  type?: string;
  text?: string;
  content?: string | InteractionContentPart[];
  parts?: InteractionContentPart[];
}

interface InteractionResponse {
  id?: string;
  status?: string;
  output_text?: string;
  outputs?: InteractionOutputItem[];
  steps?: InteractionOutputItem[];
}

export function extractInteractionText(json: InteractionResponse): string {
  if (typeof json.output_text === 'string' && json.output_text.trim()) {
    return json.output_text.trim();
  }

  const chunks: string[] = [];
  const items = [
    ...(Array.isArray(json.outputs) ? json.outputs : []),
    ...(Array.isArray(json.steps) ? json.steps : [])
  ];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'thought') continue;

    if (typeof item.text === 'string' && item.text.trim()) {
      chunks.push(item.text);
    }

    if (typeof item.content === 'string' && item.content.trim()) {
      chunks.push(item.content);
    } else if (Array.isArray(item.content)) {
      for (const part of item.content) {
        if (!part || typeof part !== 'object') continue;
        if (part.type === 'thought') continue;
        if (typeof part.text === 'string' && part.text.trim()) {
          chunks.push(part.text);
        }
      }
    }

    if (Array.isArray(item.parts)) {
      for (const part of item.parts) {
        if (!part || typeof part !== 'object') continue;
        if (part.type === 'thought') continue;
        if (typeof part.text === 'string' && part.text.trim()) {
          chunks.push(part.text);
        }
      }
    }
  }

  return chunks.join('\n').trim();
}

/**
 * Google Gemini Adapter powered by the 2026 Interactions API (/v1beta/interactions)
 * - Uses minimal thinking_level for Skydive-grade sub-second desktop responsiveness
 * - Supports native inline WAV audio + live screenshot in a single request
 * - Supports server-side previous_interaction_id KV caching across steps
 * - Falls back automatically to :generateContent if a custom gateway doesn't support /interactions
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
          mime_type: req.audio.mimeType || 'audio/wav',
          data: req.audio.base64
        }
      });
    }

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
        mime_type: req.audio.mimeType || 'audio/wav'
      });
    }

    const payload: Record<string, unknown> = {
      model: req.model,
      system_instruction: req.systemPrompt,
      input,
      generation_config: {
        thinking_level: 'minimal'
      }
    };

    if (req.previousInteractionId) {
      payload.previous_interaction_id = req.previousInteractionId;
    }

    let res = await fetch(interactionsUrl, {
      method: 'POST',
      headers: this.buildHeaders(req.apiKey, req.customHeaders),
      body: JSON.stringify(payload),
      signal: req.signal
    });

    // If a specific model rejects thinking_level or previous_interaction_id, retry cleanly without them
    if (res.status === 400 && (payload.generation_config || payload.previous_interaction_id)) {
      delete payload.generation_config;
      delete payload.previous_interaction_id;
      res = await fetch(interactionsUrl, {
        method: 'POST',
        headers: this.buildHeaders(req.apiKey, req.customHeaders),
        body: JSON.stringify(payload),
        signal: req.signal
      });
    }

    const text = await res.text();
    if (res.ok) {
      const json = JSON.parse(text) as InteractionResponse;
      const outputText = extractInteractionText(json);
      if (outputText) {
        const plan = parseAgentPlanResponse(outputText, req.mode);
        if (json.id) plan.interactionId = json.id;
        return plan;
      }
    }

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
      const res = await fetch(`${baseUrl}/interactions`, {
        method: 'POST',
        headers: this.buildHeaders(params.apiKey, params.customHeaders),
        body: JSON.stringify({
          model: params.model,
          input: 'Reply with OK',
          generation_config: { thinking_level: 'minimal' }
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

      if (res.status === 404 || res.status === 405 || res.status === 400) {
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
