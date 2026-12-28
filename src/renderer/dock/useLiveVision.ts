import { useEffect, useRef, useState } from 'react';

export function useLiveVision(enabled: boolean, targetDisplayId?: number) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const grabFnRef = useRef<() => string | null>(() => null);
  const [isLive, setLive] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    setLive(false);
    setError('');
    if (!enabled || !video) return;

    let disposed = false;
    let stream: MediaStream | undefined;
    let displayId: number | undefined;
    const canvas = document.createElement('canvas');
    const release = () => {
      stream?.getTracks().forEach((track) => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      stream = undefined;
      displayId = undefined;
    };

    async function start(player: HTMLVideoElement) {
      try {
        const source = await window.aether.getScreenSource();
        if (disposed) return;
        if (!source || (targetDisplayId != null && targetDisplayId !== source.displayId)) {
          throw new Error('Monitor tidak tersedia');
        }
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: source.sourceId,
              maxWidth: 1024,
              maxHeight: 1024,
              maxFrameRate: 15
            }
          }
        } as unknown as MediaStreamConstraints);
        if (disposed) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        const track = media.getVideoTracks()[0];
        track.onended = () => {
          if (disposed) return;
          release();
          setLive(false);
          setError('Siaran layar terputus');
        };
        player.srcObject = media;
        await player.play();
        if (disposed || !stream || track.readyState !== 'live') return;
        displayId = source.displayId;
        // Pay the first canvas allocation and video readback cost before the first request.
        canvas.width = player.videoWidth;
        canvas.height = player.videoHeight;
        canvas.getContext('2d', { willReadFrequently: true, alpha: false })?.drawImage(player, 0, 0);
        setLive(true);
      } catch (err) {
        if (disposed) return;
        release();
        setError(err instanceof Error ? err.message : 'Live tidak tersedia');
      }
    }

    function snapshot(player: HTMLVideoElement, requestedId: number) {
      const track = stream?.getVideoTracks()[0];
      if (
        displayId !== requestedId ||
        !track ||
        track.muted ||
        track.readyState !== 'live' ||
        player.paused ||
        player.readyState < 2 ||
        !player.videoWidth ||
        !player.videoHeight
      ) {
        return null;
      }
      if (canvas.width !== player.videoWidth) canvas.width = player.videoWidth;
      if (canvas.height !== player.videoHeight) canvas.height = player.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
      if (!ctx) return null;
      ctx.drawImage(player, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.66).split(',')[1] || null;
    }

    const grabAny = () => {
      if (displayId === undefined) return null;
      try {
        return snapshot(video, displayId);
      } catch {
        return null;
      }
    };
    grabFnRef.current = grabAny;

    const unsubscribe = window.aether.onLiveFrameRequest((id, requestedId) => {
      let frame = null;
      try {
        frame = snapshot(video, requestedId);
      } catch {
        // The stream can end between checking the video and drawing the frame.
      }
      window.aether.sendLiveFrameResponse(id, frame);
    });
    void start(video);
    return () => {
      disposed = true;
      grabFnRef.current = () => null;
      unsubscribe();
      release();
    };
  }, [enabled, targetDisplayId]);

  const grabFrameNow = () => grabFnRef.current();

  return { videoRef, isLive, error, grabFrameNow };
}
