import type {
  AgentAction,
  AgentMode,
  AgentPlanResponse,
  RiskLevel,
  ScreenAnnotation
} from '../../shared/types';
import { clampNormalized } from '../coordinate-mapper';

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('AI provider returned an empty response.');
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    // continue
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // continue
    }
  }

  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    const candidate = trimmed.slice(start, end + 1);
    try {
      return JSON.parse(candidate);
    } catch (err) {
      throw new Error(`Failed to parse JSON object from AI output: ${String(err)}`);
    }
  }

  throw new Error('AI output did not contain a valid JSON plan.');
}

function normalizeAnnotations(raw: unknown): ScreenAnnotation[] {
  if (!Array.isArray(raw)) return [];
  const validKinds = new Set(['box', 'arrow', 'spotlight', 'badge']);
  const validColors = new Set(['cyan', 'violet', 'amber', 'emerald', 'rose']);

  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const kind = validKinds.has(String(item.kind))
        ? (String(item.kind) as ScreenAnnotation['kind'])
        : 'box';
      const color = validColors.has(String(item.color))
        ? (String(item.color) as ScreenAnnotation['color'])
        : 'cyan';

      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id : `ann-${idx + 1}`,
        kind,
        x: Math.round(clampNormalized(Number(item.x ?? 500))),
        y: Math.round(clampNormalized(Number(item.y ?? 500))),
        width:
          item.width !== undefined ? Math.round(clampNormalized(Number(item.width))) : undefined,
        height:
          item.height !== undefined ? Math.round(clampNormalized(Number(item.height))) : undefined,
        label: typeof item.label === 'string' ? item.label : undefined,
        stepNumber: typeof item.stepNumber === 'number' ? item.stepNumber : undefined,
        color
      };
    });
}

function normalizeAction(raw: unknown, fallbackAnnotations: ScreenAnnotation[]): AgentAction {
  if (!raw || typeof raw !== 'object') {
    return {
      type: 'done',
      summary: 'Completed analysis.',
      annotations: fallbackAnnotations
    };
  }
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type || '').toLowerCase();

  switch (type) {
    case 'click':
      return {
        type: 'click',
        x: Math.round(clampNormalized(Number(obj.x ?? 500))),
        y: Math.round(clampNormalized(Number(obj.y ?? 500))),
        button: obj.button === 'right' || obj.button === 'middle' ? obj.button : 'left',
        double: Boolean(obj.double),
        label: typeof obj.label === 'string' ? obj.label : undefined
      };
    case 'move':
      return {
        type: 'move',
        x: Math.round(clampNormalized(Number(obj.x ?? 500))),
        y: Math.round(clampNormalized(Number(obj.y ?? 500))),
        label: typeof obj.label === 'string' ? obj.label : undefined
      };
    case 'drag':
      return {
        type: 'drag',
        fromX: Math.round(clampNormalized(Number(obj.fromX ?? 500))),
        fromY: Math.round(clampNormalized(Number(obj.fromY ?? 500))),
        toX: Math.round(clampNormalized(Number(obj.toX ?? 500))),
        toY: Math.round(clampNormalized(Number(obj.toY ?? 500))),
        label: typeof obj.label === 'string' ? obj.label : undefined
      };
    case 'type':
      return {
        type: 'type',
        text: String(obj.text ?? ''),
        pressEnter: Boolean(obj.pressEnter),
        clearFirst: Boolean(obj.clearFirst)
      };
    case 'key':
      return {
        type: 'key',
        keys: Array.isArray(obj.keys)
          ? obj.keys.map((k) => String(k))
          : typeof obj.keys === 'string'
            ? obj.keys.split('+').map((k) => k.trim())
            : []
      };
    case 'scroll':
      return {
        type: 'scroll',
        x: Math.round(clampNormalized(Number(obj.x ?? 500))),
        y: Math.round(clampNormalized(Number(obj.y ?? 500))),
        deltaY: Number.isFinite(Number(obj.deltaY)) ? Number(obj.deltaY) : -360,
        deltaX: Number.isFinite(Number(obj.deltaX)) ? Number(obj.deltaX) : 0
      };
    case 'wait':
      return {
        type: 'wait',
        ms: Math.max(100, Math.min(8000, Number(obj.ms ?? 400)))
      };
    case 'annotate':
      return {
        type: 'annotate',
        annotations: normalizeAnnotations(obj.annotations ?? fallbackAnnotations),
        message: typeof obj.message === 'string' ? obj.message : undefined
      };
    case 'plugin_tool':
      return {
        type: 'plugin_tool',
        pluginId: String(obj.pluginId ?? ''),
        toolName: String(obj.toolName ?? ''),
        args:
          obj.args && typeof obj.args === 'object' && !Array.isArray(obj.args)
            ? (obj.args as Record<string, unknown>)
            : {}
      };
    case 'ask_user':
      return {
        type: 'ask_user',
        question: String(obj.question ?? 'Could you confirm how to proceed?'),
        annotations: normalizeAnnotations(obj.annotations ?? fallbackAnnotations)
      };
    case 'done':
    default:
      return {
        type: 'done',
        summary: String(obj.summary ?? obj.message ?? 'Task completed.'),
        annotations: normalizeAnnotations(obj.annotations ?? fallbackAnnotations)
      };
  }
}

function enforceModeGuard(
  action: AgentAction,
  mode: AgentMode,
  annotations: ScreenAnnotation[],
  obj: Record<string, unknown>
): AgentAction {
  if (mode === 'guide' && !['annotate', 'ask_user', 'done'].includes(action.type)) {
    const derivedAnnotations: ScreenAnnotation[] =
      annotations.length > 0
        ? annotations
        : 'x' in action && 'y' in action
          ? [
              {
                id: 'guide-target',
                kind: 'spotlight',
                x: action.x,
                y: action.y,
                width: 90,
                height: 44,
                label:
                  'label' in action && action.label
                    ? action.label
                    : String(obj.statusMessage || 'Click here'),
                stepNumber: 1,
                color: 'cyan'
              }
            ]
          : [];
    return {
      type: 'annotate',
      annotations: derivedAnnotations,
      message: String(obj.statusMessage || obj.thought || 'Follow the highlighted element on screen.')
    };
  }

  if (mode === 'ask' && action.type !== 'done' && action.type !== 'ask_user') {
    return {
      type: 'done',
      summary: String(obj.thought || obj.statusMessage || 'Analyzed current screen.'),
      annotations
    };
  }

  return action;
}

export function parseAgentPlanResponse(
  rawText: string,
  mode: AgentMode = 'autopilot'
): AgentPlanResponse {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Parsed AI response is not an object.');
  }

  const obj = parsed as Record<string, unknown>;
  const annotations = normalizeAnnotations(obj.annotations);

  let rawActions: unknown[] = [];
  if (Array.isArray(obj.actions) && obj.actions.length > 0) {
    rawActions = obj.actions.slice(0, 8);
  } else if (obj.action) {
    rawActions = [obj.action];
  }

  const normalizedList = (rawActions.length > 0 ? rawActions : [null]).map((item) =>
    enforceModeGuard(normalizeAction(item, annotations), mode, annotations, obj)
  );

  // In non-autopilot modes only keep 1 action
  const actions = mode === 'autopilot' ? normalizedList : [normalizedList[0]];
  const primaryAction = actions[0];

  const riskRaw = String(obj.riskLevel || 'safe').toLowerCase();
  const riskLevel: RiskLevel =
    riskRaw === 'high' || riskRaw === 'moderate' ? riskRaw : 'safe';

  return {
    thought: String(obj.thought || 'Inspecting desktop screen.'),
    statusMessage: String(obj.statusMessage || 'Executing...'),
    transcript: typeof obj.transcript === 'string' && obj.transcript.trim() ? obj.transcript.trim() : undefined,
    riskLevel,
    riskReason: typeof obj.riskReason === 'string' ? obj.riskReason : undefined,
    requiresConfirmation: Boolean(obj.requiresConfirmation),
    endAfterBatch: Boolean(obj.endAfterBatch),
    annotations,
    action: primaryAction,
    actions
  };
}
