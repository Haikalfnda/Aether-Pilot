import { describe, expect, it } from 'vitest';
import { evaluateActionSafety } from '../src/main/agent/safety-guard';
import type { AgentPlanResponse } from '../src/shared/types';

function makePlan(partial: Partial<AgentPlanResponse>): AgentPlanResponse {
  return {
    thought: 'Testing',
    statusMessage: 'Click button',
    riskLevel: 'safe',
    action: { type: 'click', x: 500, y: 500 },
    ...partial
  };
}

describe('evaluateActionSafety', () => {
  it('allows normal safe actions without interruption', () => {
    const res = evaluateActionSafety(
      makePlan({ statusMessage: 'Clicking Search bar', action: { type: 'click', x: 400, y: 100, label: 'Search' } }),
      { confirmSensitiveActions: true }
    );
    expect(res.requiresApproval).toBe(false);
    expect(res.riskLevel).toBe('safe');
  });

  it('blocks destructive delete/payment/Indonesian commands for confirmation', () => {
    const del = evaluateActionSafety(
      makePlan({
        statusMessage: 'Clicking Delete Permanently',
        action: { type: 'click', x: 500, y: 500, label: 'Hapus folder' }
      }),
      { confirmSensitiveActions: true }
    );
    expect(del.requiresApproval).toBe(true);
    expect(del.riskLevel).toBe('high');

    const pay = evaluateActionSafety(
      makePlan({
        statusMessage: 'Clicking Bayar Sekarang',
        action: { type: 'click', x: 700, y: 800, label: 'Checkout' }
      }),
      { confirmSensitiveActions: true }
    );
    expect(pay.requiresApproval).toBe(true);
    expect(pay.riskLevel).toBe('high');
  });

  it('flags dangerous key combinations like Shift+Delete and Alt+F4', () => {
    const res = evaluateActionSafety(
      makePlan({ action: { type: 'key', keys: ['Shift', 'Delete'] } }),
      { confirmSensitiveActions: true }
    );
    expect(res.requiresApproval).toBe(true);
    expect(res.riskLevel).toBe('high');
  });

  it('respects high-risk plugin tool schema classification', () => {
    const res = evaluateActionSafety(
      makePlan({
        action: {
          type: 'plugin_tool',
          pluginId: 'builtin.shell',
          toolName: 'run_shell',
          args: { command: 'dir' }
        }
      }),
      {
        confirmSensitiveActions: true,
        pluginToolSchema: {
          name: 'run_shell',
          description: 'Run shell command',
          riskLevel: 'high',
          parameters: {}
        }
      }
    );
    expect(res.requiresApproval).toBe(true);
  });
});
