import { afterEach, describe, expect, it, vi } from 'vitest';
import { SkydiveVoiceRecorder } from '../src/renderer/dock/voice-recorder';

function setup() {
  const mic = { stop: vi.fn() };
  const screen = { stop: vi.fn() };
  const stream = {
    getAudioTracks: () => [mic],
    getTracks: () => [mic, screen]
  };
  const getUserMedia = vi.fn(async () => stream);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  const onAutoFinish = vi.fn();
  const recorder = new SkydiveVoiceRecorder({ onLevel: vi.fn(), onSpeechDetected: vi.fn(), onAutoFinish });
  return { recorder, getUserMedia, mic, screen, onAutoFinish };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Microphone toggle', () => {
  it('releases a late microphone grant without starting a recorder', async () => {
    const { recorder, getUserMedia, mic, screen, onAutoFinish } = setup();
    const pending = recorder.start();
    recorder.cancel();
    await pending;
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: false }));
    expect(mic.stop).toHaveBeenCalledOnce();
    expect(screen.stop).not.toHaveBeenCalled();
    expect(onAutoFinish).not.toHaveBeenCalled();
  });

  it('discards speech, stops audio only and cancels delayed submission', async () => {
    vi.useFakeTimers();
    const { recorder, mic, screen, onAutoFinish } = setup();
    const processor = { connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: vi.fn() };
    const close = vi.fn(async () => {});
    vi.stubGlobal('window', {
      setInterval,
      AudioContext: class {
        sampleRate = 48000;
        createMediaStreamSource = () => ({ connect: vi.fn() });
        createScriptProcessor = () => processor;
        createGain = () => ({ gain: { value: 1 }, connect: vi.fn() });
        close = close;
      }
    });
    await recorder.start();
    processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.2) } });
    recorder.cancel();
    recorder.cancel();
    vi.advanceTimersByTime(20000);
    expect(mic.stop).toHaveBeenCalledOnce();
    expect(screen.stop).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
    expect(processor.disconnect).toHaveBeenCalledOnce();
    expect(onAutoFinish).not.toHaveBeenCalled();
    expect(recorder.stop().payload).toBeNull();
  });
});
