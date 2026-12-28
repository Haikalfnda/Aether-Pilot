import type { AudioInputPayload } from '../../shared/types';

/**
 * Downsamples Float32 PCM samples from AudioContext sampleRate (usually 48kHz) to 16kHz 16-bit mono WAV.
 * Universal format supported natively by Gemini Interactions API, Groq Whisper, and OpenAI Whisper.
 */
function encodeWav16k(chunks: Float32Array[], sourceSampleRate: number): Uint8Array {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  const ratio = sourceSampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(merged.length / ratio));
  const pcm16 = new Int16Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += merged[j];
      count++;
    }
    const sample = count > 0 ? sum / count : merged[start] || 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    pcm16[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }

  const dataBytes = pcm16.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let p = 44;
  for (let i = 0; i < pcm16.length; i++, p += 2) {
    view.setInt16(p, pcm16[i], true);
  }

  return new Uint8Array(buffer);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export interface VoiceRecorderCallbacks {
  onLevel: (level: number) => void;
  onSpeechDetected: () => void;
  onAutoFinish: (payload: AudioInputPayload | null, reason?: string) => void;
}

/**
 * Pure Web Audio 16kHz PCM WAV voice recorder with:
 * - Real-time RMS audio level meter (0..1)
 * - Automatic hands-free end-of-speech detection (auto-sends ~1.1s after you stop speaking!)
 * - Peak energy check so muted/disconnected mics report a clear actionable error
 */
export class SkydiveVoiceRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private sampleRate = 48000;
  private active = false;
  private cancelled = false;
  private peakRms = 0;
  private speechStartedAt = 0;
  private lastVoiceAt = 0;
  private startedAt = 0;
  private silenceTimer: number | null = null;
  private callbacks: VoiceRecorderCallbacks;
  private autoStopOnSilence: boolean;

  constructor(callbacks: VoiceRecorderCallbacks, autoStopOnSilence = true) {
    this.callbacks = callbacks;
    this.autoStopOnSilence = autoStopOnSilence;
  }

  async start(): Promise<void> {
    if (this.active || this.cancelled) return;

    const stream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1
      }
    });

    // Permission may arrive after the user has already switched the microphone off.
    if (this.cancelled) {
      stream.getAudioTracks().forEach(track => track.stop());
      return;
    }
    this.stream = stream;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
      if (this.cancelled) return;
    }
    this.sampleRate = this.audioCtx.sampleRate;
    const source = this.audioCtx.createMediaStreamSource(this.stream);
    const processor = this.audioCtx.createScriptProcessor(2048, 1, 1);

    this.chunks = [];
    this.peakRms = 0;
    this.speechStartedAt = 0;
    this.lastVoiceAt = 0;
    this.startedAt = Date.now();
    this.active = true;

    processor.onaudioprocess = (evt) => {
      if (!this.active) return;
      const input = evt.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      this.chunks.push(copy);

      let sumSq = 0;
      for (let i = 0; i < input.length; i++) {
        sumSq += input[i] * input[i];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, input.length));
      if (rms > this.peakRms) this.peakRms = rms;

      // Boost visual sensitivity cleanly into 0..1
      const visualLevel = Math.min(1, rms * 14);
      this.callbacks.onLevel(visualLevel);

      const now = Date.now();
      const SPEECH_THRESHOLD = 0.014;
      if (rms > SPEECH_THRESHOLD) {
        if (!this.speechStartedAt) {
          this.speechStartedAt = now;
          this.callbacks.onSpeechDetected();
        }
        this.lastVoiceAt = now;
      }
    };

    source.connect(processor);
    // Connect through silent gain node so onaudioprocess fires in Chromium without feedback echo
    const muteGain = this.audioCtx.createGain();
    muteGain.gain.value = 0;
    processor.connect(muteGain);
    muteGain.connect(this.audioCtx.destination);
    this.processor = processor;

    // Hands-free VAD check every 120ms: auto-send ~1.1s after speech ends
    this.silenceTimer = window.setInterval(() => {
      if (!this.active || !this.autoStopOnSilence) return;
      const now = Date.now();
      // Safety cap at 18s max recording
      if (now - this.startedAt > 18000) {
        const payload = this.stopInternal();
        this.callbacks.onAutoFinish(payload);
        return;
      }
      if (this.speechStartedAt && now - this.speechStartedAt > 450 && now - this.lastVoiceAt > 1100) {
        const payload = this.stopInternal();
        this.callbacks.onAutoFinish(payload);
      }
    }, 120);
  }

  private stopInternal(discard = false): AudioInputPayload | null {
    if (!this.active && !this.stream && !this.audioCtx) return null;
    this.active = false;
    if (this.silenceTimer !== null) {
      clearInterval(this.silenceTimer);
      this.silenceTimer = null;
    }
    try {
      this.processor?.disconnect();
    } catch {
      // ignore
    }
    this.processor = null;

    if (this.stream) {
      this.stream.getAudioTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.callbacks.onLevel(0);

    if (discard || this.chunks.length === 0 || this.peakRms < 0.0025) {
      this.chunks = [];
      return null;
    }

    const wavBytes = encodeWav16k(this.chunks, this.sampleRate);
    this.chunks = [];
    return {
      base64: uint8ToBase64(wavBytes),
      mimeType: 'audio/wav'
    };
  }

  stop(): { payload: AudioInputPayload | null; noAudioDetected: boolean } {
    const peakBefore = this.peakRms;
    const payload = this.stopInternal();
    return {
      payload,
      noAudioDetected: !payload && peakBefore < 0.0025
    };
  }

  cancel(): void {
    this.cancelled = true;
    this.stopInternal(true);
  }
}
