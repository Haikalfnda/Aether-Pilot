import { useCallback, useEffect, useRef, useState } from 'react';

export interface LiveVisionHandle {
  isLive: boolean;
  error: string | null;
  resolution: string;
  toggleLive: () => Promise<void>;
  grabFrameBase64: () => string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

/**
 * Maintains a real-time desktop MediaStream inside the Dock renderer so Aether Pilot
 * can grab crisp 1024px JPEG frames in ~5-8ms instead of slow 400ms one-shot desktopCapturer calls.
 */
export function useLiveVision(targetDisplayId?: number): LiveVisionHandle {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState('');

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsLive(false);
  }, []);

  const startStream = useCallback(async () => {
    stopStream();
    setError(null);
    try {
      const source = await window.aether.getScreenSource();
      if (!source) {
        setError('Screen source unavailable');
        return;
      }

      const constraints = {
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: source.sourceId,
            maxWidth: 1024,
            maxHeight: 768,
            maxFrameRate: 8
          }
        }
      } as unknown as MediaStreamConstraints;

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const track = stream.getVideoTracks()[0];
      track.onended = () => {
        setIsLive(false);
      };

      setResolution(`${source.width}×${source.height}`);
      setIsLive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live screen stream blocked');
      setIsLive(false);
    }
  }, [stopStream]);

  const grabFrameBase64 = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !streamRef.current || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }
    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }
    const canvas = canvasRef.current;
    const maxW = 1024;
    const scale = Math.min(1, maxW / video.videoWidth);
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.66);
    const comma = dataUrl.indexOf(',');
    return comma >= 0 ? dataUrl.slice(comma + 1) : null;
  }, []);

  // Auto-start live screen stream on launch & whenever target display changes
  useEffect(() => {
    void startStream();
    return () => {
      stopStream();
    };
  }, [targetDisplayId, startStream, stopStream]);

  // Respond instantaneously (~6ms) when main process AgentEngine asks for a fresh live frame
  useEffect(() => {
    const unsub = window.aether.onLiveFrameRequest((requestId) => {
      const b64 = grabFrameBase64();
      window.aether.sendLiveFrameResponse(requestId, b64);
    });
    return unsub;
  }, [grabFrameBase64]);

  const toggleLive = useCallback(async () => {
    if (isLive) {
      stopStream();
    } else {
      await startStream();
    }
  }, [isLive, startStream, stopStream]);

  return {
    isLive,
    error,
    resolution,
    toggleLive,
    grabFrameBase64,
    videoRef
  };
}
