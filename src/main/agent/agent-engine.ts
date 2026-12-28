import crypto from 'node:crypto';
import type {
  AgentAction,
  AgentMode,
  AgentRunState,
  AudioInputPayload,
  ExecutionSpeed,
  OverlayState,
  RunStep,
  ScreenAnnotation
} from '../../shared/types';
import type { HistorySummaryItem } from '../ai/adapter';
import { buildSystemPrompt } from '../ai/prompt-builder';
import type { AIRouter } from '../ai/router';
import type { ConfigStore } from '../config-store';
import type { DesktopController } from '../desktop-control';
import type { PluginManager } from '../plugins/plugin-manager';
import { captureScreen } from '../screen-capture';
import { evaluateActionSafety } from './safety-guard';

function delayMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

function stepPauseForSpeed(speed: ExecutionSpeed): number {
  switch (speed) {
    case 'careful':
      return 750;
    case 'turbo':
      return 220;
    case 'balanced':
    default:
      return 420;
  }
}

function summarizeAction(action: AgentAction): string {
  switch (action.type) {
    case 'click':
      return `${action.double ? 'Double-click' : action.button === 'right' ? 'Right-click' : 'Click'} (${action.x}, ${action.y})${action.label ? ` on "${action.label}"` : ''}`;
    case 'move':
      return `Move cursor to (${action.x}, ${action.y})`;
    case 'drag':
      return `Drag (${action.fromX}, ${action.fromY}) -> (${action.toX}, ${action.toY})`;
    case 'type':
      return `Type "${action.text.slice(0, 60)}"${action.pressEnter ? ' + Enter' : ''}`;
    case 'key':
      return `Press ${action.keys.join(' + ')}`;
    case 'scroll':
      return `Scroll (${action.deltaY > 0 ? 'up' : 'down'} ${Math.abs(action.deltaY)})`;
    case 'wait':
      return `Wait ${action.ms}ms`;
    case 'annotate':
      return `Annotate ${action.annotations.length} screen target(s)`;
    case 'plugin_tool':
      return `Plugin ${action.pluginId}.${action.toolName}`;
    case 'ask_user':
      return `Ask user: ${action.question}`;
    case 'done':
      return `Done: ${action.summary}`;
  }
}

export class AgentEngine {
  private runState: AgentRunState = {
    runId: null,
    status: 'idle',
    mode: 'autopilot',
    goal: '',
    currentStep: 0,
    maxSteps: 15,
    providerId: 'gemini',
    model: 'gemini-3.5-flash-lite',
    steps: []
  };

  private overlayState: OverlayState = {
    active: false,
    status: 'idle',
    mode: 'autopilot',
    statusText: '',
    cursor: { x: 500, y: 500, visible: false, clicking: false, clickSeq: 0 },
    annotations: []
  };

  private abortController: AbortController | null = null;
  private approvalResolver: ((approved: boolean) => void) | null = null;
  private pauseResolver: (() => void) | null = null;
  private replyResolver: ((reply: string) => void) | null = null;
  private isPaused = false;
  private clickSeq = 0;

  constructor(
    private configStore: ConfigStore,
    private aiRouter: AIRouter,
    private desktop: DesktopController,
    private pluginManager: PluginManager,
    private onRunStateChange: (state: AgentRunState) => void,
    private onOverlayStateChange: (state: OverlayState) => void
  ) {
    this.desktop.onDoubleEscape(() => {
      if (this.isActive()) {
        this.stop('Emergency stopped via Double-Escape.');
      }
    });
  }

  getRunState(): AgentRunState {
    return structuredClone(this.runState);
  }

  getOverlayState(): OverlayState {
    return structuredClone(this.overlayState);
  }

  isActive(): boolean {
    return (
      this.runState.status === 'running' ||
      this.runState.status === 'paused' ||
      this.runState.status === 'awaiting_approval'
    );
  }

  private emitRun(): void {
    this.onRunStateChange(this.getRunState());
  }

  private emitOverlay(patch?: Partial<OverlayState>): void {
    if (patch) {
      this.overlayState = { ...this.overlayState, ...patch };
    }
    this.onOverlayStateChange(this.getOverlayState());
  }

  clearOverlay(): void {
    this.overlayState = {
      active: false,
      status: 'idle',
      mode: this.runState.mode,
      statusText: '',
      stepText: undefined,
      cursor: { x: 500, y: 500, visible: false, clicking: false, clickSeq: this.clickSeq },
      annotations: []
    };
    this.emitOverlay();
  }

  /**
   * Lets users immediately experience the Skydive-style Ghost Cursor & Visual Overlay HUD
   * even before configuring an AI API key.
   */
  async previewOverlayDemo(): Promise<void> {
    if (this.isActive()) return;
    const demoAnnotations: ScreenAnnotation[] = [
      {
        id: 'demo-1',
        kind: 'spotlight',
        x: 500,
        y: 340,
        width: 240,
        height: 82,
        label: 'Aether Pilot HUD Active — Guide & Autopilot Ready',
        stepNumber: 1,
        color: 'cyan'
      },
      {
        id: 'demo-2',
        kind: 'arrow',
        x: 340,
        y: 520,
        label: 'Visual element pointer (0-1000 DPI-aware grid)',
        stepNumber: 2,
        color: 'violet'
      }
    ];

    this.emitOverlay({
      active: true,
      status: 'running',
      mode: 'guide',
      statusText: 'HUD Preview · Double-Esc anytime to stop',
      stepText: 'Demo Mode',
      cursor: { x: 300, y: 540, visible: true, clicking: false, clickSeq: this.clickSeq, label: 'Aether Ghost Cursor' },
      annotations: demoAnnotations
    });

    await delayMs(900);
    this.clickSeq += 1;
    this.emitOverlay({
      cursor: { x: 500, y: 340, visible: true, clicking: true, clickSeq: this.clickSeq, label: 'Target Locked' }
    });
    await delayMs(2600);
    if (!this.isActive()) {
      this.clearOverlay();
    }
  }

  stop(reason = 'Stopped by user.'): void {
    this.isPaused = false;
    this.abortController?.abort();
    this.abortController = null;

    if (this.approvalResolver) {
      this.approvalResolver(false);
      this.approvalResolver = null;
    }
    if (this.pauseResolver) {
      this.pauseResolver();
      this.pauseResolver = null;
    }
    if (this.replyResolver) {
      this.replyResolver('');
      this.replyResolver = null;
    }

    if (this.isActive()) {
      this.runState = {
        ...this.runState,
        status: 'stopped',
        pendingApproval: undefined,
        finalMessage: reason
      };
      this.emitRun();
    }

    this.emitOverlay({
      active: false,
      status: 'stopped',
      statusText: reason,
      cursor: { ...this.overlayState.cursor, visible: false, clicking: false },
      annotations: []
    });
  }

  pause(reason = 'Paused by user.'): void {
    if (this.runState.status !== 'running') return;
    this.isPaused = true;
    this.runState = {
      ...this.runState,
      status: 'paused',
      finalMessage: reason
    };
    this.emitRun();
    this.emitOverlay({
      status: 'paused',
      statusText: reason
    });
  }

  resume(): void {
    if (!this.isPaused && this.runState.status !== 'paused') return;
    this.isPaused = false;
    this.runState = {
      ...this.runState,
      status: 'running',
      finalMessage: undefined
    };
    this.emitRun();
    this.emitOverlay({
      status: 'running',
      statusText: 'Resuming...'
    });
    if (this.pauseResolver) {
      this.pauseResolver();
      this.pauseResolver = null;
    }
  }

  respondApproval(approvalId: string, approved: boolean): void {
    if (this.runState.pendingApproval?.approvalId !== approvalId) return;
    this.runState = {
      ...this.runState,
      pendingApproval: undefined,
      status: approved ? 'running' : 'running'
    };
    this.emitRun();
    if (this.approvalResolver) {
      this.approvalResolver(approved);
      this.approvalResolver = null;
    }
  }

  replyToAgent(message: string): void {
    if (this.replyResolver) {
      const resolve = this.replyResolver;
      this.replyResolver = null;
      this.runState = {
        ...this.runState,
        status: 'running',
        finalMessage: undefined
      };
      this.emitRun();
      resolve(message);
    } else if (this.isPaused) {
      this.resume();
    }
  }

  private waitIfPaused(signal: AbortSignal): Promise<void> {
    if (!this.isPaused) return Promise.resolve();
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      this.pauseResolver = resolve;
    });
  }

  private waitForApproval(
    approvalId: string,
    step: RunStep,
    reason: string,
    signal: AbortSignal
  ): Promise<boolean> {
    this.runState = {
      ...this.runState,
      status: 'awaiting_approval',
      pendingApproval: {
        approvalId,
        stepNumber: step.stepNumber,
        action: step.action,
        riskLevel: step.riskLevel,
        reason,
        statusMessage: step.statusMessage
      }
    };
    this.emitRun();
    this.emitOverlay({
      active: true,
      status: 'awaiting_approval',
      statusText: `Approval required: ${step.statusMessage}`
    });

    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }
      this.approvalResolver = resolve;
    });
  }

  private waitForUserReply(question: string, annotations: ScreenAnnotation[], signal: AbortSignal): Promise<string> {
    this.runState = {
      ...this.runState,
      status: 'paused',
      finalMessage: question
    };
    this.emitRun();
    this.emitOverlay({
      active: true,
      status: 'paused',
      statusText: question,
      annotations
    });

    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve('');
        return;
      }
      this.replyResolver = resolve;
    });
  }

  async start(goal: string, mode: AgentMode, audio?: AudioInputPayload): Promise<void> {
    if (this.isActive()) {
      this.stop('Starting new command.');
    }

    const settings = this.configStore.getSettings();
    const resolved = this.aiRouter.resolveProvider(settings.activeProviderId);
    const runId = crypto.randomUUID();
    this.abortController = new AbortController();
    const { signal } = this.abortController;
    this.isPaused = false;

    this.runState = {
      runId,
      status: 'running',
      mode,
      goal: goal.trim() || (audio ? 'Voice command...' : ''),
      currentStep: 0,
      maxSteps: mode === 'ask' ? 1 : settings.maxSteps,
      providerId: resolved.def.id,
      model: resolved.model,
      steps: [],
      pendingApproval: undefined,
      finalMessage: undefined,
      errorMessage: undefined
    };
    this.emitRun();
    this.emitOverlay({
      active: true,
      status: 'running',
      mode,
      statusText: 'Looking at your screen...',
      stepText: `${resolved.def.shortName} · ${resolved.model}`,
      cursor: { x: 500, y: 500, visible: false, clicking: false, clickSeq: this.clickSeq },
      annotations: []
    });

    try {
      // Warm up OS desktop driver ahead of first click in autopilot mode
      if (mode === 'autopilot') {
        await this.desktop.warmup();
      }

      // Resolve voice input (either native Gemini inline audio or Whisper STT transcript)
      let effectiveGoal = goal.trim();
      let initialAudio: AudioInputPayload | undefined;
      if (audio) {
        this.emitOverlay({ statusText: 'Listening to voice command...' });
        const voiceResult = await this.aiRouter.transcribeIfNeeded(
          resolved.def.id,
          audio,
          settings.voiceLanguage
        );
        if (voiceResult.goalText) {
          effectiveGoal = effectiveGoal
            ? `${effectiveGoal} — ${voiceResult.goalText}`
            : voiceResult.goalText;
          this.runState = { ...this.runState, goal: effectiveGoal };
          this.emitRun();
        }
        initialAudio = voiceResult.passthroughAudio;
      }

      if (!effectiveGoal && !initialAudio) {
        throw new Error('Please type or speak a command first.');
      }

      const history: HistorySummaryItem[] = [];
      let pendingUserFeedback: string | undefined;

      for (let stepNum = 1; stepNum <= this.runState.maxSteps; stepNum++) {
        if (signal.aborted) return;
        await this.waitIfPaused(signal);
        if (signal.aborted) return;

        this.runState = { ...this.runState, currentStep: stepNum };
        this.emitRun();
        this.emitOverlay({
          active: true,
          status: 'running',
          statusText: stepNum === 1 ? 'Analyzing screen...' : `Observing result (Step ${stepNum})...`,
          stepText: `Step ${stepNum}/${this.runState.maxSteps} · ${resolved.def.shortName}`
        });

        const shot = await captureScreen(settings.targetDisplayId);
        if (signal.aborted) return;

        const systemPrompt = buildSystemPrompt({
          mode,
          platform: process.platform,
          screenWidth: shot.display.bounds.width,
          screenHeight: shot.display.bounds.height,
          stepNumber: stepNum,
          maxSteps: this.runState.maxSteps,
          pluginTools: this.pluginManager.getEnabledPluginTools()
        });

        const plan = await this.aiRouter.planStep({
          providerId: resolved.def.id,
          systemPrompt,
          goal: effectiveGoal,
          mode,
          screenshotBase64: shot.base64Jpeg,
          screenshotMimeType: shot.mimeType,
          history,
          userFeedback: pendingUserFeedback,
          audio: stepNum === 1 ? initialAudio : undefined,
          signal
        });
        pendingUserFeedback = undefined;
        if (signal.aborted) return;

        const pluginToolSchema =
          plan.action.type === 'plugin_tool'
            ? this.pluginManager.getToolSchema(plan.action.pluginId, plan.action.toolName)
            : undefined;

        const safety = evaluateActionSafety(plan, {
          confirmSensitiveActions: settings.confirmSensitiveActions,
          pluginToolSchema
        });

        const stepRecord: RunStep = {
          id: `step-${stepNum}-${Date.now()}`,
          stepNumber: stepNum,
          timestamp: Date.now(),
          thought: plan.thought,
          statusMessage: plan.statusMessage,
          action: plan.action,
          riskLevel: safety.riskLevel,
          status: safety.requiresApproval ? 'awaiting_approval' : 'running'
        };

        this.runState = {
          ...this.runState,
          steps: [...this.runState.steps, stepRecord]
        };
        this.emitRun();

        // Update visual overlay annotations right away
        const stepAnnotations =
          plan.action.type === 'annotate'
            ? plan.action.annotations
            : plan.action.type === 'done' || plan.action.type === 'ask_user'
              ? plan.action.annotations || plan.annotations || []
              : plan.annotations || [];

        this.emitOverlay({
          active: true,
          status: safety.requiresApproval ? 'awaiting_approval' : 'running',
          statusText: plan.statusMessage,
          annotations: stepAnnotations
        });

        // Human-in-the-loop safety check
        if (safety.requiresApproval) {
          const approvalId = `appr-${stepNum}-${Date.now()}`;
          const approved = await this.waitForApproval(approvalId, stepRecord, safety.reason, signal);
          if (signal.aborted) return;
          if (!approved) {
            this.updateStep(stepRecord.id, {
              status: 'denied',
              resultSummary: 'User denied this sensitive action.'
            });
            history.push({
              stepNumber: stepNum,
              actionSummary: summarizeAction(plan.action),
              result: 'DENIED by user safety confirmation. Choose a safer alternative or ask the user.'
            });
            continue;
          }
          this.updateStep(stepRecord.id, { status: 'running' });
        }

        // Terminal & interactive actions
        if (plan.action.type === 'done') {
          this.updateStep(stepRecord.id, {
            status: 'completed',
            resultSummary: plan.action.summary
          });
          this.runState = {
            ...this.runState,
            status: 'completed',
            finalMessage: plan.action.summary
          };
          this.emitRun();
          this.emitOverlay({
            active: stepAnnotations.length > 0,
            status: 'completed',
            statusText: plan.action.summary,
            cursor: { ...this.overlayState.cursor, visible: false, clicking: false },
            annotations: stepAnnotations
          });
          return;
        }

        if (plan.action.type === 'ask_user') {
          this.updateStep(stepRecord.id, {
            status: 'completed',
            resultSummary: plan.action.question
          });
          const userReply = await this.waitForUserReply(
            plan.action.question,
            stepAnnotations,
            signal
          );
          if (signal.aborted || !userReply) return;
          pendingUserFeedback = userReply;
          history.push({
            stepNumber: stepNum,
            actionSummary: summarizeAction(plan.action),
            result: `User replied: ${userReply}`
          });
          continue;
        }

        if (plan.action.type === 'annotate') {
          const msg = plan.action.message || plan.statusMessage;
          this.updateStep(stepRecord.id, {
            status: 'completed',
            resultSummary: msg
          });
          if (mode === 'guide') {
            // In Guide Mode, show the glowing pointers and wait for user to click Next or reply!
            const reply = await this.waitForUserReply(
              `${msg} — Click "Next Step" or type a follow-up once you've done this.`,
              stepAnnotations,
              signal
            );
            if (signal.aborted) return;
            pendingUserFeedback = reply || 'I completed the guided step. Check the screen for the next step.';
            history.push({
              stepNumber: stepNum,
              actionSummary: summarizeAction(plan.action),
              result: `Guided user: ${msg}. User update: ${pendingUserFeedback}`
            });
            continue;
          }
          history.push({
            stepNumber: stepNum,
            actionSummary: summarizeAction(plan.action),
            result: 'Displayed visual annotations on screen.'
          });
          await delayMs(stepPauseForSpeed(settings.speed), signal);
          continue;
        }

        // Execute real desktop or plugin action
        const execOutcome = await this.executeDesktopOrPluginAction(
          plan.action,
          shot.display,
          settings.speed,
          settings.detectMouseTakeover,
          signal
        );

        if (execOutcome.takeover) {
          this.updateStep(stepRecord.id, {
            status: 'stopped',
            resultSummary: 'Paused — physical mouse takeover detected.'
          });
          this.pause(
            'You moved the mouse — Aether Pilot paused so you stay in control. Click Resume when ready.'
          );
          await this.waitIfPaused(signal);
          if (signal.aborted) return;
          history.push({
            stepNumber: stepNum,
            actionSummary: summarizeAction(plan.action),
            result: 'Paused due to user mouse takeover, then resumed by user.'
          });
          continue;
        }

        if (!execOutcome.ok) {
          this.updateStep(stepRecord.id, {
            status: 'error',
            error: execOutcome.message
          });
          history.push({
            stepNumber: stepNum,
            actionSummary: summarizeAction(plan.action),
            result: `ERROR: ${execOutcome.message}`
          });
        } else {
          this.updateStep(stepRecord.id, {
            status: 'completed',
            resultSummary: execOutcome.message
          });
          history.push({
            stepNumber: stepNum,
            actionSummary: summarizeAction(plan.action),
            result: execOutcome.message
          });
        }

        await delayMs(stepPauseForSpeed(settings.speed), signal);
      }

      if (!signal.aborted) {
        this.runState = {
          ...this.runState,
          status: 'completed',
          finalMessage: `Reached maximum step limit (${this.runState.maxSteps}). You can send a follow-up command to continue.`
        };
        this.emitRun();
        this.emitOverlay({
          active: false,
          status: 'completed',
          statusText: this.runState.finalMessage || '',
          cursor: { ...this.overlayState.cursor, visible: false, clicking: false }
        });
      }
    } catch (err) {
      if (signal.aborted) return;
      const message = err instanceof Error ? err.message : String(err);
      this.runState = {
        ...this.runState,
        status: 'error',
        errorMessage: message
      };
      this.emitRun();
      this.emitOverlay({
        active: false,
        status: 'error',
        statusText: message,
        cursor: { ...this.overlayState.cursor, visible: false, clicking: false },
        annotations: []
      });
    }
  }

  private updateStep(stepId: string, patch: Partial<RunStep>): void {
    this.runState = {
      ...this.runState,
      steps: this.runState.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s))
    };
    this.emitRun();
  }

  private async executeDesktopOrPluginAction(
    action: AgentAction,
    display: { id: number; bounds: { x: number; y: number; width: number; height: number }; scaleFactor: number },
    speed: ExecutionSpeed,
    detectTakeover: boolean,
    signal: AbortSignal
  ): Promise<{ ok: boolean; takeover?: boolean; message: string }> {
    switch (action.type) {
      case 'move': {
        this.emitOverlay({
          cursor: {
            x: action.x,
            y: action.y,
            visible: true,
            clicking: false,
            clickSeq: this.clickSeq,
            label: action.label || 'Moving'
          }
        });
        const res = await this.desktop.moveNormalized(
          action.x,
          action.y,
          display,
          speed,
          detectTakeover
        );
        return {
          ok: res.ok,
          takeover: res.takeover,
          message: res.ok ? `Moved cursor to (${action.x}, ${action.y}).` : res.error || 'Move interrupted.'
        };
      }

      case 'click': {
        this.clickSeq += 1;
        this.emitOverlay({
          cursor: {
            x: action.x,
            y: action.y,
            visible: true,
            clicking: true,
            clickSeq: this.clickSeq,
            label: action.label || 'Clicking'
          }
        });
        const res = await this.desktop.clickNormalized(action.x, action.y, display, {
          button: action.button,
          double: action.double,
          speed,
          detectTakeover
        });
        return {
          ok: res.ok,
          takeover: res.takeover,
          message: res.ok
            ? `Clicked (${action.x}, ${action.y})${action.label ? ` [${action.label}]` : ''}.`
            : res.error || 'Click interrupted.'
        };
      }

      case 'drag': {
        this.emitOverlay({
          cursor: {
            x: action.toX,
            y: action.toY,
            visible: true,
            clicking: true,
            clickSeq: ++this.clickSeq,
            label: action.label || 'Dragging'
          }
        });
        const res = await this.desktop.dragNormalized(
          action.fromX,
          action.fromY,
          action.toX,
          action.toY,
          display,
          speed,
          detectTakeover
        );
        return {
          ok: res.ok,
          takeover: res.takeover,
          message: res.ok
            ? `Dragged from (${action.fromX}, ${action.fromY}) to (${action.toX}, ${action.toY}).`
            : res.error || 'Drag interrupted.'
        };
      }

      case 'type': {
        const res = await this.desktop.typeText(action.text, {
          pressEnter: action.pressEnter,
          clearFirst: action.clearFirst
        });
        return {
          ok: res.ok,
          message: res.ok ? `Typed ${action.text.length} chars.` : res.error || 'Type failed.'
        };
      }

      case 'key': {
        const res = await this.desktop.pressKeys(action.keys);
        return {
          ok: res.ok,
          message: res.ok ? `Pressed ${action.keys.join(' + ')}.` : res.error || 'Key press failed.'
        };
      }

      case 'scroll': {
        const res = await this.desktop.scrollNormalized(
          action.x,
          action.y,
          action.deltaY,
          action.deltaX || 0,
          display
        );
        return {
          ok: res.ok,
          message: res.ok ? `Scrolled (${action.deltaY}).` : res.error || 'Scroll failed.'
        };
      }

      case 'wait': {
        await delayMs(action.ms, signal);
        return { ok: true, message: `Waited ${action.ms}ms.` };
      }

      case 'plugin_tool': {
        try {
          const out = await this.pluginManager.executeTool(
            action.pluginId,
            action.toolName,
            action.args
          );
          return { ok: true, message: out };
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : String(err)
          };
        }
      }

      default:
        return { ok: true, message: 'No-op.' };
    }
  }
}
