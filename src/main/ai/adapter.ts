import type {
  AgentMode,
  AgentPlanResponse,
  AudioInputPayload,
  ConnectionTestResult
} from '../../shared/types';
import { parseAgentPlanResponse } from './response-parser';

export interface HistorySummaryItem {
  stepNumber: number;
  actionSummary: string;
  result: string;
}

export interface PlanStepRequest {
  systemPrompt: string;
  goal: string;
  mode: AgentMode;
  screenshotBase64: string;
  screenshotMimeType: string;
  history: HistorySummaryItem[];
  userFeedback?: string;
  audio?: AudioInputPayload;
  previousInteractionId?: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  customHeaders?: Record<string, string>;
  signal?: AbortSignal;
}

export interface LiveModelsResult {
  ok: boolean;
  models: string[];
  message: string;
}

export interface ProviderAdapter {
  planStep(req: PlanStepRequest): Promise<AgentPlanResponse>;
  testConnection(params: {
    apiKey: string;
    baseUrl: string;
    model: string;
    customHeaders?: Record<string, string>;
  }): Promise<ConnectionTestResult>;
  listModels?(params: {
    apiKey: string;
    baseUrl: string;
    customHeaders?: Record<string, string>;
  }): Promise<LiveModelsResult>;
}

export function buildUserTurnPrompt(req: PlanStepRequest): string {
  const lines: string[] = [];
  if (req.goal.trim()) {
    lines.push(`USER GOAL: ${req.goal.trim()}`);
  } else if (req.audio) {
    lines.push(
      'USER GOAL: Listen to the attached voice command audio from the user and fulfill it on the attached desktop screenshot.'
    );
  }

  if (req.history.length > 0) {
    lines.push('\nPREVIOUS STEPS EXECUTED:');
    for (const h of req.history.slice(-8)) {
      lines.push(`- Step ${h.stepNumber}: ${h.actionSummary} -> ${h.result}`);
    }
  }

  if (req.userFeedback) {
    lines.push(`\nLATEST USER MESSAGE / CLARIFICATION: ${req.userFeedback}`);
  }

  lines.push('\nAnalyze the current desktop screenshot and return the next JSON plan.');
  return lines.join('\n');
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function parseHttpError(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string } | string;
      message?: string;
    };
    const msg =
      typeof parsed.error === 'string'
        ? parsed.error
        : parsed.error?.message || parsed.message;
    if (msg) return `HTTP ${status}: ${msg}`;
  } catch {
    // ignore
  }
  return `HTTP ${status}: ${body.slice(0, 280)}`;
}

export { parseAgentPlanResponse };
