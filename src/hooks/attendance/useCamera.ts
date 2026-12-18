
import { useState, useRef, useEffect, useCallback } from 'react';

export const useCamera = () => {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [loading, setLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  streamRef.current = stream;
  const facingModeRef = useRef<'user' | 'environment'>(facingMode);
  facingModeRef.current = facingMode;

  const stopCamera = useCallback(() => {
    const currentStream = streamRef.current;
    if (currentStream) {
      currentStream.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setStream(null);
    }
  }, []);

  const startCamera = useCallback(async (mode: 'user' | 'environment' = 'user') => {
    const existingStream = streamRef.current;
    if (existingStream) {
      existingStream.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setStream(null);
    }

    setLoading(true);
    try {
      setError(null);

      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 1080 },
          height: { ideal: 1440 }
        }
      });

      streamRef.current = s;
      setStream(s);
      setFacingMode(mode);
      if (videoRef.current) {
        videoRef.current.srcObject = s;
      }

      // Auto-recover when the OS reclaims the camera (e.g. tab backgrounded)
      const videoTrack = s.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (streamRef.current === s) {
            setTimeout(() => {
              if (streamRef.current === s) {
                startCamera(facingModeRef.current);
              }
            }, 500);
          }
        };
      }
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') {
        setError('Camera permission denied. Allow Camera in the browser address-bar settings, then retry.');
      } else if (err?.name === 'NotFoundError') {
        setError('No camera was found on this device.');
      } else {
        setError('Could not open the camera. Check browser camera permissions and retry.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const toggleCamera = useCallback(() => {
    setFacingMode(prev => {
      const nextMode = prev === 'user' ? 'environment' : 'user';
      setIsTorchOn(false);
      startCamera(nextMode);
      return prev;
    });
  }, [startCamera]);

  const toggleTorch = useCallback(async () => {
    const currentStream = streamRef.current;
    if (!currentStream) return;
    const track = currentStream.getVideoTracks()[0];
    const capabilities = (track as any).getCapabilities?.() || {};
    if (capabilities.torch) {
      try {
        await track.applyConstraints({ advanced: [{ torch: !isTorchOn } as any] });
        setIsTorchOn(!isTorchOn);
      } catch (e) { console.error(e); }
    }
  }, [isTorchOn]);

  const takeSelfie = useCallback((canvas: HTMLCanvasElement): string | null => {
    if (!streamRef.current || !videoRef.current) return null;

    const video = videoRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      if (facingMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0);
    }
    return canvas.toDataURL('image/webp', 0.8);
  }, [facingMode]);

  useEffect(() => {
    if (stream && videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {
        // play() can fail on iOS PWA before user activation; autoPlay+playsInline retries.
      });
    }
  }, [stream]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && streamRef.current) {
        const tracks = streamRef.current.getVideoTracks();
        const allEnded = tracks.length === 0 || tracks.every(t => t.readyState === 'ended');
        if (allEnded) {
          startCamera(facingModeRef.current);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [startCamera]);

  useEffect(() => {
    return () => {
      const s = streamRef.current;
      if (s) {
        s.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  return {
    videoRef,
    stream,
    error,
    facingMode,
    isTorchOn,
    startCamera,
    stopCamera,
    toggleCamera,
    toggleTorch,
    takeSelfie,
    loading
  };
};
