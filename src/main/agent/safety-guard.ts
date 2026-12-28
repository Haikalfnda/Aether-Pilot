import type { AgentAction, AgentPlanResponse, PluginToolSchema, RiskLevel } from '../../shared/types';

const HIGH_RISK_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(delete|hapus|remove|erase|purge|format\s+disk|rm\s+-rf|del\s+\/f|rmdir)\b/i, reason: 'Potentially destructive file or data deletion detected.' },
  { pattern: /\b(pay|bayar|purchase|checkout|buy\s+now|transfer|wire|send\s+money|place\s+order|confirm\s+payment)\b/i, reason: 'Financial or purchase action detected.' },
  { pattern: /\b(send\s+email|send\s+message|kirim\s+pesan|kirim\s+email|post\s+publicly|publish|submit\s+form)\b/i, reason: 'External communication or submission detected.' },
  { pattern: /\b(password|passwd|pin\s+code|credit\s+card|cvv|otp|2fa|secret\s+key|api\s+key)\b/i, reason: 'Sensitive credential or authentication input detected.' },
  { pattern: /\b(shutdown|restart|reboot|uninstall|regedit|powershell|cmd\.exe|sudo)\b/i, reason: 'System-level or administrative operation detected.' }
];

const HIGH_RISK_KEY_COMBOS = [
  ['shift', 'delete'],
  ['alt', 'f4'],
  ['ctrl', 'alt', 'delete']
];

export interface SafetyEvaluation {
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  reason: string;
}

function normalizeKeyCombo(keys: string[]): string[] {
  return keys.map((k) => k.trim().toLowerCase()).sort();
}

function isDangerousKeyCombo(keys: string[]): boolean {
  const norm = normalizeKeyCombo(keys);
  return HIGH_RISK_KEY_COMBOS.some((combo) => {
    const sorted = [...combo].sort();
    return sorted.length === norm.length && sorted.every((k, idx) => k === norm[idx]);
  });
}

function extractActionText(action: AgentAction): string {
  switch (action.type) {
    case 'click':
    case 'move':
    case 'drag':
      return action.label || '';
    case 'type':
      return action.text;
    case 'key':
      return action.keys.join('+');
    case 'plugin_tool':
      return `${action.pluginId}.${action.toolName} ${JSON.stringify(action.args)}`;
    default:
      return '';
  }
}

export function evaluateActionSafety(
  plan: AgentPlanResponse,
  opts: {
    confirmSensitiveActions: boolean;
    pluginToolSchema?: PluginToolSchema;
  }
): SafetyEvaluation {
  // Non-interactive actions never require destructive confirmation
  if (
    plan.action.type === 'done' ||
    plan.action.type === 'ask_user' ||
    plan.action.type === 'annotate' ||
    plan.action.type === 'wait'
  ) {
    return { riskLevel: 'safe', requiresApproval: false, reason: '' };
  }

  let riskLevel: RiskLevel = plan.riskLevel || 'safe';
  let reason = plan.riskReason || '';

  if (opts.pluginToolSchema?.riskLevel === 'high') {
    riskLevel = 'high';
    reason =
      reason || `Plugin tool "${opts.pluginToolSchema.name}" is classified as high-risk.`;
  }

  if (plan.action.type === 'key' && isDangerousKeyCombo(plan.action.keys)) {
    riskLevel = 'high';
    reason = reason || `Key combination "${plan.action.keys.join(' + ')}" can close apps or delete data.`;
  }

  const combinedText = `${plan.statusMessage} ${extractActionText(plan.action)}`;
  for (const rule of HIGH_RISK_PATTERNS) {
    if (rule.pattern.test(combinedText)) {
      riskLevel = 'high';
      reason = reason || rule.reason;
      break;
    }
  }

  const requiresApproval =
    opts.confirmSensitiveActions && (Boolean(plan.requiresConfirmation) || riskLevel === 'high');

  return {
    riskLevel,
    requiresApproval,
    reason: reason || (requiresApproval ? 'Sensitive action requires your approval before continuing.' : '')
  };
}
