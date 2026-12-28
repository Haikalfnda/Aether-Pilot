import type {
  AgentPlanResponse,
  AudioInputPayload,
  ConnectionTestResult
} from '../../shared/types';
import {
  buildUserTurnPrompt,
  normalizeBaseUrl,
  parseAgentPlanResponse,
  parseHttpError,
  type PlanStepRequest,
  type ProviderAdapter
} from './adapter';

export class OpenAICompatibleAdapter implements ProviderAdapter {
  private buildHeaders(
    baseUrl: string,
    apiKey: string,
    customHeaders?: Record<string, string>
  ): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(customHeaders || {})
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    if (baseUrl.includes('openrouter.ai')) {
      headers['HTTP-Referer'] = 'https://github.com/Haikalfnda/Aether-Pilot';
      headers['X-Title'] = 'Aether Pilot';
    }
    return headers;
  }

  async planStep(req: PlanStepRequest): Promise<AgentPlanResponse> {
    const baseUrl = normalizeBaseUrl(req.baseUrl);
    const endpoint = `${baseUrl}/chat/completions`;
    const headers = this.buildHeaders(baseUrl, req.apiKey, req.customHeaders);

    const isLocal =
      baseUrl.includes('127.0.0.1') ||
      baseUrl.includes('localhost') ||
      baseUrl.includes('0.0.0.0');

    const payload: Record<string, unknown> = {
      model: req.model,
      temperature: 0.2,
      max_tokens: 1400,
      messages: [
        { role: 'system', content: req.systemPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: buildUserTurnPrompt(req) },
            {
              type: 'image_url',
              image_url: {
                url: `data:${req.screenshotMimeType};base64,${req.screenshotBase64}`,
                detail: 'high'
              }
            }
          ]
        }
      ]
    };

    if (!isLocal) {
      payload.response_format = { type: 'json_object' };
    }

    let res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: req.signal
    });

    // Some OpenAI-compatible vision endpoints reject response_format: json_object — retry cleanly without it
    if (res.status === 400 && payload.response_format) {
      delete payload.response_format;
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: req.signal
      });
    }

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Provider API Error (${parseHttpError(res.status, text)})`);
    }

    const json = JSON.parse(text) as {
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
        };
      }>;
    };

    const rawContent = json.choices?.[0]?.message?.content;
    const outputText = Array.isArray(rawContent)
      ? rawContent.map((part) => part.text || '').join('\n')
      : String(rawContent || '');

    return parseAgentPlanResponse(outputText, req.mode);
  }

  async transcribeAudio(params: {
    audio: AudioInputPayload;
    apiKey: string;
    baseUrl: string;
    sttModel: string;
    language?: string;
  }): Promise<string> {
    const baseUrl = normalizeBaseUrl(params.baseUrl);
    const endpoint = `${baseUrl}/audio/transcriptions`;
    const buffer = Buffer.from(params.audio.base64, 'base64');
    const ext = params.audio.mimeType.includes('wav')
      ? 'wav'
      : params.audio.mimeType.includes('mp4')
        ? 'm4a'
        : 'webm';

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: params.audio.mimeType }), `voice.${ext}`);
    form.append('model', params.sttModel);
    if (params.language) {
      form.append('language', params.language.split('-')[0]);
    }

    const headers: Record<string, string> = {};
    if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: form
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Voice transcription failed (${parseHttpError(res.status, text)})`);
    }
    const data = JSON.parse(text) as { text?: string };
    return (data.text || '').trim();
  }

  async testConnection(params: {
    apiKey: string;
    baseUrl: string;
    model: string;
    customHeaders?: Record<string, string>;
  }): Promise<ConnectionTestResult> {
    const start = Date.now();
    const baseUrl = normalizeBaseUrl(params.baseUrl);
    const headers = this.buildHeaders(baseUrl, params.apiKey, params.customHeaders);

    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: params.model,
          max_tokens: 10,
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
        message: `Connected to ${params.model} in ${latencyMs}ms.`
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
