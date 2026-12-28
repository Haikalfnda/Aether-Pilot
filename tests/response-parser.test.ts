import { describe, expect, it } from 'vitest';
import { parseAgentPlanResponse } from '../src/main/ai/response-parser';

describe('parseAgentPlanResponse', () => {
  it('parses clean JSON autopilot click actions and clamps coordinates', () => {
    const raw = JSON.stringify({
      thought: 'Search bar is visible at the top center.',
      statusMessage: 'Clicking search input',
      riskLevel: 'safe',
      annotations: [{ kind: 'box', x: 500, y: 120, width: 220, height: 40, label: 'Search' }],
      action: { type: 'click', x: 1200, y: -10, button: 'left', label: 'Search bar' }
    });

    const plan = parseAgentPlanResponse(raw, 'autopilot');
    expect(plan.action.type).toBe('click');
    if (plan.action.type === 'click') {
      expect(plan.action.x).toBe(1000);
      expect(plan.action.y).toBe(0);
    }
    expect(plan.annotations?.[0].id).toBe('ann-1');
  });

  it('extracts JSON wrapped in markdown fences and extra prose', () => {
    const raw = `Sure! Here is the plan:\n\`\`\`json\n{"thought":"Typing query","statusMessage":"Typing query","riskLevel":"safe","action":{"type":"type","text":"hello world","pressEnter":true}}\n\`\`\`\nHope that helps!`;
    const plan = parseAgentPlanResponse(raw, 'autopilot');
    expect(plan.action.type).toBe('type');
    if (plan.action.type === 'type') {
      expect(plan.action.text).toBe('hello world');
      expect(plan.action.pressEnter).toBe(true);
    }
  });

  it('prevents mouse/keyboard execution in guide mode by coercing to annotate', () => {
    const raw = JSON.stringify({
      thought: 'User wants to enable dark mode.',
      statusMessage: 'Click Dark Mode toggle',
      riskLevel: 'safe',
      action: { type: 'click', x: 820, y: 240, label: 'Dark Mode Switch' }
    });

    const plan = parseAgentPlanResponse(raw, 'guide');
    expect(plan.action.type).toBe('annotate');
    if (plan.action.type === 'annotate') {
      expect(plan.action.annotations.length).toBe(1);
      expect(plan.action.annotations[0].x).toBe(820);
      expect(plan.action.annotations[0].y).toBe(240);
    }
  });

  it('coerces non-done actions in ask mode into visual done summary', () => {
    const raw = JSON.stringify({
      thought: 'The error says port 3000 is already in use.',
      statusMessage: 'Explaining error',
      riskLevel: 'safe',
      action: { type: 'click', x: 100, y: 100 }
    });

    const plan = parseAgentPlanResponse(raw, 'ask');
    expect(plan.action.type).toBe('done');
    if (plan.action.type === 'done') {
      expect(plan.action.summary).toContain('port 3000');
    }
  });
});
