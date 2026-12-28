import crypto from 'node:crypto';
import { shell } from 'electron';
import type {
  AgentAction,
  AgentMode,
  AgentRunState,
  AudioInputPayload,
  ExecutionSpeed,
  OverlayState,
  RunStep,
  ScreenAnnotation,
  UIControlTarget
} from '../../shared/types';
import type { HistorySummaryItem } from '../ai/adapter';
import { buildSystemPrompt } from '../ai/prompt-builder';
import type { AIRouter } from '../ai/router';
import type { ConfigStore } from '../config-store';
import type { DesktopController } from '../desktop-control';
import type { PluginManager } from '../plugins/plugin-manager';
import { captureScreen, resolveDisplay } from '../screen-capture';
import { matchLocalCommand, type LocalCommand } from './local-commands';
import { quickLaunch } from './quick-launch';
import { evaluateActionSafety } from './safety-guard';
import type { WorkflowStore } from './workflows';

function delayMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', finish, { once: true });
  });
}

function stepPauseForSpeed(speed: ExecutionSpeed): number {
  switch (speed) {
    case 'careful':
      return 550;
    case 'turbo':
      return 110;
    case 'balanced':
    default:
      return 260;
  }
}

function burstIntraDelay(speed: ExecutionSpeed): number {
  switch (speed) {
    case 'careful':
      return 160;
    case 'turbo':
      return 35;
    case 'balanced':
    default:
      return 75;
  }
}

function summarizeAction(action: AgentAction): string {
  switch (action.type) {
    case 'click':
      return `${action.double ? 'Double-click' : action.button === 'right' ? 'Right-click' : 'Click'} (${action.x}, ${action.y})${action.label ? ` "${action.label}"` : ''}`;
    case 'move':
      return `Move (${action.x}, ${action.y})`;
    case 'drag':
      return `Drag (${action.fromX},${action.fromY})->(${action.toX},${action.toY})`;
    case 'type':
      return `Type "${action.text.slice(0, 50)}"${action.pressEnter ? '+Enter' : ''}`;
    case 'key':
      return `Key ${action.keys.join('+')}`;
    case 'scroll':
      return `Scroll ${action.deltaY > 0 ? 'up' : 'down'}`;
    case 'wait':
      return `Wait ${action.ms}ms`;
    case 'annotate':
      return `Annotate ${action.annotations.length} target(s)`;
    case 'plugin_tool':
      return `${action.toolName}(${JSON.stringify(action.args).slice(0, 60)})`;
    case 'ask_user':
      return `Ask: ${action.question}`;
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
  private lastScannedControls: UIControlTarget[] = [];

  constructor(
    private configStore: ConfigStore,
    private aiRouter: AIRouter,
    private desktop: DesktopController,
    private pluginManager: PluginManager,
    private onRunStateChange: (state: AgentRunState) => void,
    private onOverlayStateChange: (state: OverlayState) => void,
    private requestLiveFrame?: (displayId: number) => Promise<string | null>,
    private releaseKeyboardFocus?: () => void,
    private workflowStore?: WorkflowStore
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
        label: 'Aether Pilot HUD Active — Live Vision + Turbo Ready',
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

    await delayMs(700);
    this.clickSeq += 1;
    this.emitOverlay({
      cursor: { x: 500, y: 340, visible: true, clicking: true, clickSeq: this.clickSeq, label: 'Target Locked' }
    });
    await delayMs(2200);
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
        awaitingReply: false,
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
    if (!this.isPaused) return;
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
      status: 'running'
    };
    this.emitRun();
    if (this.approvalResolver) {
      this.approvalResolver(approved);
      this.approvalResolver = null;
    }
  }

  replyToAgent(message: string): void {
    if (!message.trim()) return;
    if (this.replyResolver) {
      const resolve = this.replyResolver;
      this.replyResolver = null;
      this.runState = {
        ...this.runState,
        status: 'running',
        awaitingReply: false,
        finalMessage: undefined
      };
      this.emitRun();
      resolve(message);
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
    stepNumber: number,
    action: AgentAction,
    riskLevel: 'safe' | 'moderate' | 'high',
    statusMessage: string,
    reason: string,
    signal: AbortSignal
  ): Promise<boolean> {
    this.runState = {
      ...this.runState,
      status: 'awaiting_approval',
      pendingApproval: {
        approvalId,
        stepNumber,
        action,
        riskLevel,
        reason,
        statusMessage
      }
    };
    this.emitRun();
    this.emitOverlay({
      active: true,
      status: 'awaiting_approval',
      statusText: `Approval required: ${statusMessage}`
    });

    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }
      this.approvalResolver = resolve;
    });
  }

  private waitForUserReply(
    question: string,
    annotations: ScreenAnnotation[],
    signal: AbortSignal
  ): Promise<string> {
    this.runState = {
      ...this.runState,
      status: 'paused',
      awaitingReply: true,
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

  private async grabFastFrame(targetDisplayId: number | undefined, live: boolean) {
    const display = resolveDisplay(targetDisplayId);
    if (live && this.requestLiveFrame && (targetDisplayId == null || targetDisplayId === display.id)) {
      const jpeg = await this.requestLiveFrame(display.id).catch(() => null);
      if (jpeg) return { base64Jpeg: jpeg, mimeType: 'image/jpeg', display };
    }
    return captureScreen(targetDisplayId);
  }

  async grabCurrentFrameForLive(): Promise<string | null> {
    const settings = this.configStore.getSettings();
    try {
      const shot = await this.grabFastFrame(settings.targetDisplayId, true);
      return shot.base64Jpeg;
    } catch {
      return null;
    }
  }

  async executeLiveBurst(params: {
    statusMessage: string;
    actions: AgentAction[];
    annotations: ScreenAnnotation[];
  }): Promise<{ summary: string; stopped?: boolean }> {
    const settings = this.configStore.getSettings();
    const display = resolveDisplay(settings.targetDisplayId);
    const controller = new AbortController();
    this.abortController = controller;

    this.emitOverlay({
      active: true,
      status: 'running',
      mode: settings.mode,
      statusText: params.statusMessage,
      stepText: 'Live Session',
      annotations: params.annotations
    });

    const summaries: string[] = [];
    await this.desktop.warmup();

    for (const act of params.actions) {
      if (controller.signal.aborted) {
        return { summary: 'Stopped by user.', stopped: true };
      }

      const pluginToolSchema =
        act.type === 'plugin_tool'
          ? this.pluginManager.getToolSchema(act.pluginId, act.toolName)
          : undefined;

      const safety = evaluateActionSafety(
        {
          thought: params.statusMessage,
          statusMessage: params.statusMessage,
          riskLevel: 'safe',
          action: act
        },
        { confirmSensitiveActions: settings.confirmSensitiveActions, pluginToolSchema }
      );

      if (safety.requiresApproval) {
        const approvalId = `live-appr-${Date.now()}`;
        const approved = await this.waitForApproval(
          approvalId,
          1,
          act,
          safety.riskLevel,
          `${params.statusMessage} (${summarizeAction(act)})`,
          safety.reason,
          controller.signal
        );
        if (!approved) {
          return { summary: 'User denied sensitive action.', stopped: true };
        }
      }

      if (act.type === 'annotate') {
        this.emitOverlay({ annotations: act.annotations });
        summaries.push('Highlighted target on screen.');
        continue;
      }

      if (act.type === 'type' || act.type === 'key' || act.type === 'click' || act.type === 'scroll') {
        this.releaseKeyboardFocus?.();
      }

      const res = await this.executeDesktopOrPluginAction(
        act,
        display,
        settings.speed,
        settings.detectMouseTakeover,
        controller.signal
      );
      if (res.takeover) {
        this.pause('User took over mouse control.');
        return { summary: 'Paused: user moved mouse.', stopped: true };
      }
      summaries.push(res.message);
    }

    this.emitOverlay({
      active: params.annotations.length > 0,
      status: 'completed',
      statusText: params.statusMessage,
      cursor: { ...this.overlayState.cursor, visible: false, clicking: false }
    });
    return { summary: summaries.join(' -> ') || 'Completed.' };
  }

  private async tryExecuteLocalCommand(
    cmd: LocalCommand,
    rawGoal: string,
    mode: AgentMode
  ): Promise<boolean> {
    const settings = this.configStore.getSettings();
    const display = resolveDisplay(settings.targetDisplayId);
    const t0 = Date.now();
    let resultText = '';
    let overlayAnnotations: ScreenAnnotation[] = [];

    switch (cmd.kind) {
      case 'clear_overlay':
        this.clearOverlay();
        resultText = 'Cleared screen overlay.';
        break;

      case 'label':
        overlayAnnotations = [
          {
            id: `lbl-${Date.now()}`,
            kind: 'badge',
            x: 500,
            y: 380,
            label: cmd.text,
            color: 'cyan'
          }
        ];
        resultText = `Displayed label "${cmd.text}" on screen.`;
        break;

      case 'show_numbers': {
        this.releaseKeyboardFocus?.();
        await delayMs(60);
        await this.desktop.warmup();
        const controls = await this.desktop.scanActiveControls(display);
        this.lastScannedControls = controls;
        if (controls.length === 0) {
          resultText =
            'No clickable controls found in the active window (focus a window first, then try "show numbers").';
        } else {
          overlayAnnotations = controls.slice(0, 35).map((c) => ({
            id: `num-${c.index}`,
            kind: 'badge',
            x: c.x,
            y: c.y,
            stepNumber: c.index,
            label: c.name ? c.name.slice(0, 18) : c.role,
            color: 'cyan'
          }));
          resultText = `Labeled ${overlayAnnotations.length} controls. Type or say "click 1" (or "klik 1").`;
        }
        break;
      }

      case 'click_number': {
        const target = this.lastScannedControls.find((c) => c.index === cmd.index);
        if (!target) {
          resultText = `Control #${cmd.index} not found. Run "show numbers" first.`;
        } else {
          this.releaseKeyboardFocus?.();
          await this.desktop.warmup();
          this.clickSeq += 1;
          this.emitOverlay({
            active: true,
            status: 'running',
            mode,
            statusText: `Clicking #${target.index} ${target.name || target.role}`,
            cursor: {
              x: target.x,
              y: target.y,
              visible: true,
              clicking: true,
              clickSeq: this.clickSeq,
              label: `#${target.index}`
            }
          });
          await this.desktop.clickNormalized(target.x, target.y, display, {
            button: cmd.button,
            double: cmd.double,
            speed: settings.speed,
            detectTakeover: false
          });
          resultText = `Clicked #${target.index} (${target.name || target.role}).`;
        }
        break;
      }

      case 'point_control': {
        this.releaseKeyboardFocus?.();
        await delayMs(40);
        await this.desktop.warmup();
        const controls = await this.desktop.scanActiveControls(display);
        this.lastScannedControls = controls;
        const q = cmd.query.toLowerCase();
        const exact = controls.filter((c) => c.name.toLowerCase() === q);
        const partial =
          exact.length > 0 ? exact : controls.filter((c) => c.name.toLowerCase().includes(q));
        if (partial.length === 0) {
          return false; // Let Vision AI locate it!
        }
        const hit = partial[0];
        overlayAnnotations = [
          {
            id: `pt-${hit.index}`,
            kind: 'spotlight',
            x: hit.x,
            y: hit.y,
            width: hit.width,
            height: hit.height,
            label: hit.name || hit.role,
            color: 'cyan'
          }
        ];
        resultText = `Highlighted "${hit.name}" locally via UI Automation (0 AI calls).`;
        break;
      }

      case 'scroll':
        this.releaseKeyboardFocus?.();
        await this.desktop.warmup();
        await this.desktop.scrollNormalized(500, 500, cmd.deltaY, 0, display);
        resultText = cmd.label;
        break;

      case 'key':
        this.releaseKeyboardFocus?.();
        await delayMs(35);
        await this.desktop.warmup();
        await this.desktop.pressKeys(cmd.keys);
        resultText = cmd.label;
        break;

      case 'type':
        this.releaseKeyboardFocus?.();
        await delayMs(35);
        await this.desktop.warmup();
        await this.desktop.typeText(cmd.text);
        resultText = cmd.label;
        break;

      case 'open_app':
        resultText = await this.pluginManager.executeTool('builtin.launcher', 'launch_app', {
          app: cmd.app
        });
        break;

      case 'open_folder':
        await shell.openPath(cmd.folderPath);
        resultText = cmd.label;
        break;

      case 'open_url':
        await shell.openExternal(cmd.url);
        resultText = cmd.label;
        break;

      case 'save_workflow':
        if (!this.workflowStore) return false;
        this.workflowStore.save(cmd.name, cmd.steps);
        resultText = `Saved workflow "${cmd.name}" (${cmd.steps.length} steps). Run with "run workflow ${cmd.name}".`;
        break;

      case 'run_workflow': {
        const wf = this.workflowStore?.find(cmd.name);
        if (!wf) {
          resultText = `Workflow "${cmd.name}" not found.`;
          break;
        }
        const ran: string[] = [];
        for (const stepText of wf.steps) {
          const sub = matchLocalCommand(stepText);
          if (sub && sub.kind !== 'run_workflow') {
            await this.tryExecuteLocalCommand(sub, stepText, mode);
            ran.push(stepText);
            await delayMs(260);
          }
        }
        resultText = `Ran workflow "${wf.name}": ${ran.join(' → ')}`;
        break;
      }
    }

    const elapsed = Date.now() - t0;
    const stepRecord: RunStep = {
      id: `local-${Date.now()}`,
      stepNumber: 1,
      timestamp: Date.now(),
      thought: 'Executed locally on your computer (0 AI tokens).',
      statusMessage: resultText,
      action: { type: 'done', summary: resultText },
      latencyMs: elapsed,
      riskLevel: 'safe',
      status: 'completed',
      resultSummary: resultText
    };

    this.runState = {
      runId: crypto.randomUUID(),
      status: 'completed',
      mode,
      goal: rawGoal,
      currentStep: 1,
      maxSteps: 1,
      providerId: 'local',
      model: 'local-instant',
      steps: [stepRecord],
      finalMessage: resultText
    };
    this.emitRun();

    this.emitOverlay({
      active: overlayAnnotations.length > 0,
      status: 'completed',
      mode,
      statusText: resultText,
      stepText: `Local · ${elapsed}ms`,
      cursor: { ...this.overlayState.cursor, visible: false, clicking: false },
      annotations: overlayAnnotations
    });
    return true;
  }

  async start(goal: string, mode: AgentMode, audio?: AudioInputPayload): Promise<void> {
    if (this.isActive()) return;

    // Zero-latency OpenSky-style local command router (runs before any AI call!)
    if (goal.trim() && !audio && mode === 'autopilot') {
      const localCmd = matchLocalCommand(goal);
      if (localCmd) {
        const handled = await this.tryExecuteLocalCommand(localCmd, goal.trim(), mode);
        if (handled) return;
      }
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
      goal: goal.trim() || (audio ? '🎤 Listening to voice command...' : ''),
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
      statusText: audio ? 'Processing voice & screen...' : 'Planning action...',
      stepText: `${resolved.def.shortName} · ${resolved.model}`,
      cursor: { x: 500, y: 500, visible: false, clicking: false, clickSeq: this.clickSeq },
      annotations: []
    });

    try {
      let effectiveGoal = goal.trim();
      let initialAudio: AudioInputPayload | undefined;
      if (audio) {
        const voiceResult = await this.aiRouter.transcribeIfNeeded(
          resolved.def.id,
          audio,
          settings.voiceLanguage
        );
        if (signal.aborted) return;
        if (voiceResult.goalText) {
          effectiveGoal = effectiveGoal
            ? `${effectiveGoal} — ${voiceResult.goalText}`
            : voiceResult.goalText;
          this.runState = { ...this.runState, goal: `🎤 ${effectiveGoal}` };
          this.emitRun();
        }
        initialAudio = voiceResult.passthroughAudio;
      }

      if (!effectiveGoal && !initialAudio) {
        throw new Error('Please type or speak a command first.');
      }

      const local = mode === 'autopilot' && !initialAudio &&
        this.pluginManager.getToolSchema('builtin.launcher', 'launch_app')
        ? quickLaunch(effectiveGoal, process.platform)
        : undefined;
      if (local) {
        this.runState = { ...this.runState, model: 'Lokal', maxSteps: 1 };
      } else if (resolved.def.requiresApiKey && !resolved.apiKey) {
        throw new Error(`Tambahkan API key ${resolved.def.shortName} di Pengaturan atau pilih model lokal.`);
      }

      const history: HistorySummaryItem[] = [];
      let pendingUserFeedback: string | undefined;
      let previousInteractionId: string | undefined;

      for (let stepNum = 1; stepNum <= this.runState.maxSteps; stepNum++) {
        if (signal.aborted) return;
        await this.waitIfPaused(signal);
        if (signal.aborted) return;

        const stepStartedAt = Date.now();
        this.runState = { ...this.runState, currentStep: stepNum };
        this.emitRun();
        this.emitOverlay({
          active: true,
          status: 'running',
          statusText: local?.statusMessage ?? (stepNum === 1 ? 'Reading screen...' : `Observing (Step ${stepNum})...`),
          stepText: `Step ${stepNum}/${this.runState.maxSteps} · ${local ? 'Lokal' : resolved.def.shortName}`
        });

        let plan = local;
        let display = resolveDisplay(settings.targetDisplayId);
        if (!plan) {
          const shot = await this.grabFastFrame(settings.targetDisplayId, settings.liveVision !== false);
          if (signal.aborted) return;
          await this.waitIfPaused(signal);
          if (signal.aborted) return;
          display = shot.display;
          this.emitOverlay({ statusText: 'Menganalisis layar…' });
          const systemPrompt = buildSystemPrompt({
            mode,
            platform: process.platform,
            screenWidth: display.bounds.width,
            screenHeight: display.bounds.height,
            stepNumber: stepNum,
            maxSteps: this.runState.maxSteps,
            pluginTools: this.pluginManager.getEnabledPluginTools()
          });

          plan = await this.aiRouter.planStep({
            providerId: resolved.def.id,
            systemPrompt,
            goal: effectiveGoal,
            mode,
            screenshotBase64: shot.base64Jpeg,
            screenshotMimeType: shot.mimeType,
            history,
            userFeedback: pendingUserFeedback,
            audio: stepNum === 1 ? initialAudio : undefined,
            previousInteractionId,
            signal
          });
        }
        pendingUserFeedback = undefined;
        if (signal.aborted) return;

        await this.waitIfPaused(signal);
        if (signal.aborted) return;

        if (plan.interactionId) {
          previousInteractionId = plan.interactionId;
        }

        // Surface native Gemini voice transcript right in the Dock header
        if (stepNum === 1 && plan.transcript && !effectiveGoal) {
          effectiveGoal = plan.transcript;
          this.runState = { ...this.runState, goal: `🎤 ${plan.transcript}` };
          this.emitRun();
        }

        const aiLatencyMs = Date.now() - stepStartedAt;
        const burst = plan.actions && plan.actions.length > 0 ? plan.actions : [plan.action];

        const stepRecord: RunStep = {
          id: `step-${stepNum}-${Date.now()}`,
          stepNumber: stepNum,
          timestamp: Date.now(),
          thought: plan.thought,
          statusMessage: plan.statusMessage,
          action: burst[0],
          actionCount: burst.length,
          latencyMs: aiLatencyMs,
          riskLevel: plan.riskLevel,
          status: 'running'
        };

        this.runState = {
          ...this.runState,
          steps: [...this.runState.steps, stepRecord]
        };
        this.emitRun();

        const stepAnnotations =
          burst[0].type === 'annotate'
            ? burst[0].annotations
            : burst[0].type === 'done' || burst[0].type === 'ask_user'
              ? burst[0].annotations || plan.annotations || []
              : plan.annotations || [];

        this.emitOverlay({
          active: true,
          status: 'running',
          statusText: plan.statusMessage,
          stepText: `Step ${stepNum} · ${aiLatencyMs}ms`,
          annotations: stepAnnotations
        });

        const batchSummaries: string[] = [];
        let batchFailed = false;
        let sawTakeover = false;

        for (let idx = 0; idx < burst.length; idx++) {
          if (signal.aborted) return;
          await this.waitIfPaused(signal);
          if (signal.aborted) return;
          const act = burst[idx];

          const pluginToolSchema =
            act.type === 'plugin_tool'
              ? this.pluginManager.getToolSchema(act.pluginId, act.toolName)
              : undefined;

          const safety = evaluateActionSafety(
            { ...plan, action: act },
            {
              confirmSensitiveActions: settings.confirmSensitiveActions,
              pluginToolSchema
            }
          );

          if (safety.requiresApproval) {
            this.updateStep(stepRecord.id, {
              status: 'awaiting_approval',
              riskLevel: safety.riskLevel
            });
            const approvalId = `appr-${stepNum}-${idx}-${Date.now()}`;
            const approved = await this.waitForApproval(
              approvalId,
              stepNum,
              act,
              safety.riskLevel,
              `${plan.statusMessage} (${summarizeAction(act)})`,
              safety.reason,
              signal
            );
            if (signal.aborted) return;
            if (!approved) {
              this.updateStep(stepRecord.id, {
                status: 'denied',
                resultSummary: 'User denied sensitive action.'
              });
              this.stop('Tindakan ditolak.');
              return;
            }
            this.updateStep(stepRecord.id, { status: 'running' });
          }

          // Terminal & interactive actions
          if (act.type === 'done') {
            this.updateStep(stepRecord.id, {
              status: 'completed',
              resultSummary: act.summary
            });
            this.runState = {
              ...this.runState,
              status: 'completed',
              finalMessage: act.summary
            };
            this.emitRun();
            this.emitOverlay({
              active: stepAnnotations.length > 0,
              status: 'completed',
              statusText: act.summary,
              cursor: { ...this.overlayState.cursor, visible: false, clicking: false },
              annotations: stepAnnotations
            });
            return;
          }

          if (act.type === 'ask_user') {
            this.updateStep(stepRecord.id, {
              status: 'completed',
              resultSummary: act.question
            });
            const userReply = await this.waitForUserReply(act.question, stepAnnotations, signal);
            if (signal.aborted || !userReply) return;
            // An Ask clarification needs one more screen turn for the actual answer.
            if (mode === 'ask' && stepNum === this.runState.maxSteps && stepNum < settings.maxSteps) {
              this.runState = { ...this.runState, maxSteps: stepNum + 1 };
            }
            pendingUserFeedback = userReply;
            history.push({
              stepNumber: stepNum,
              actionSummary: summarizeAction(act),
              result: `User replied: ${userReply}`
            });
            batchFailed = true; // trigger next perception turn
            break;
          }

          if (act.type === 'annotate') {
            const msg = act.message || plan.statusMessage;
            this.updateStep(stepRecord.id, { status: 'completed', resultSummary: msg });
            if (mode === 'guide') {
              const reply = await this.waitForUserReply(
                `${msg} — Click "Next Step" or type a follow-up once done.`,
                stepAnnotations,
                signal
              );
              if (signal.aborted) return;
              pendingUserFeedback =
                reply || 'I completed the guided step. Check the screen for the next step.';
              history.push({
                stepNumber: stepNum,
                actionSummary: summarizeAction(act),
                result: `Guided user: ${msg}`
              });
              batchFailed = true;
              break;
            }
            batchSummaries.push('Displayed visual annotations.');
            continue;
          }

          // Execute OS or Plugin action immediately
          const execOutcome = await this.executeDesktopOrPluginAction(
            act,
            display,
            settings.speed,
            settings.detectMouseTakeover,
            signal
          );

          if (signal.aborted) return;

          if (execOutcome.takeover) {
            sawTakeover = true;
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
              actionSummary: summarizeAction(act),
              result: 'Paused due to user mouse takeover, then resumed.'
            });
            break;
          }

          if (!execOutcome.ok) {
            batchFailed = true;
            this.updateStep(stepRecord.id, {
              status: 'error',
              error: execOutcome.message
            });
            if (local) throw new Error(execOutcome.message);
            history.push({
              stepNumber: stepNum,
              actionSummary: summarizeAction(act),
              result: `ERROR: ${execOutcome.message}`
            });
            break;
          }

          batchSummaries.push(execOutcome.message);
          if (idx < burst.length - 1) {
            await delayMs(burstIntraDelay(settings.speed), signal);
          }
        }

        if (signal.aborted) return;
        await this.waitIfPaused(signal);
        if (signal.aborted) return;
        if (sawTakeover) continue;

        if (!batchFailed) {
          const joined = batchSummaries.join(' → ') || plan.statusMessage;
          this.updateStep(stepRecord.id, {
            status: 'completed',
            resultSummary: joined
          });
          history.push({
            stepNumber: stepNum,
            actionSummary: burst.map(summarizeAction).join(' -> '),
            result: joined
          });

          // Skydive-fast 1-turn finish when the burst completes the user's entire goal!
          if (plan.endAfterBatch) {
            this.runState = {
              ...this.runState,
              status: 'completed',
              finalMessage: plan.statusMessage || joined
            };
            this.emitRun();
            this.emitOverlay({
              active: false,
              status: 'completed',
              statusText: plan.statusMessage || joined,
              cursor: { ...this.overlayState.cursor, visible: false, clicking: false },
              annotations: []
            });
            return;
          }
        }

        if (stepNum < this.runState.maxSteps && !pendingUserFeedback) {
          await delayMs(stepPauseForSpeed(settings.speed), signal);
        }
      }

      if (!signal.aborted) throw new Error(`Batas ${this.runState.maxSteps} langkah tercapai. Tugas belum dikonfirmasi selesai.`);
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
    // After submitting or approving from the dock, return typing to the foreground app.
    if (action.type === 'type' || action.type === 'key') this.releaseKeyboardFocus?.();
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
          message: res.ok ? `Moved (${action.x}, ${action.y})` : res.error || 'Move interrupted.'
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
            ? `Clicked (${action.x},${action.y})${action.label ? ` [${action.label}]` : ''}`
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
            ? `Dragged (${action.fromX},${action.fromY})->(${action.toX},${action.toY})`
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
          message: res.ok ? `Typed "${action.text.slice(0, 32)}"` : res.error || 'Type failed.'
        };
      }

      case 'key': {
        const res = await this.desktop.pressKeys(action.keys);
        return {
          ok: res.ok,
          message: res.ok ? `Pressed ${action.keys.join('+')}` : res.error || 'Key press failed.'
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
          message: res.ok ? `Scrolled ${action.deltaY}` : res.error || 'Scroll failed.'
        };
      }

      case 'wait': {
        await delayMs(action.ms, signal);
        return { ok: true, message: `Waited ${action.ms}ms` };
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
