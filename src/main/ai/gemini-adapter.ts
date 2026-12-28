import type { AgentPlanResponse, ConnectionTestResult } from '../../shared/types';
import {
  buildUserTurnPrompt,
  normalizeBaseUrl,
  parseAgentPlanResponse,
  parseHttpError,
  type PlanStepRequest,
  type ProviderAdapter
} from './adapter';

export class GeminiAdapter implements ProviderAdapter {
  async planStep(req: PlanStepRequest): Promise<AgentPlanResponse> {
    if (!req.apiKey) {
      throw new Error('Google Gemini API key is missing. Add it in Settings or set GEMINI_API_KEY.');
    }

    const baseUrl = normalizeBaseUrl(req.baseUrl);
    const endpoint = `${baseUrl}/models/${encodeURIComponent(req.model)}:generateContent?key=${encodeURIComponent(req.apiKey)}`;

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

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(req.customHeaders || {})
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: req.systemPrompt }]
        },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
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
      const endpoint = `${baseUrl}/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(params.customHeaders || {}) },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
          generationConfig: { maxOutputTokens: 8 }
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
        message: `Connected to Google Gemini (${params.model}) in ${latencyMs}ms.`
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
