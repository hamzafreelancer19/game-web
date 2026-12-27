import { useEffect, useRef } from 'react';
import { EyeOff, Hand, VideoOff } from 'lucide-react';
import type { HandTrackingState } from '../types.ts';
import type { HandTracker } from '../tracking/handTracking.ts';

interface CameraPreviewProps {
  tracker: HandTracker;
  state: HandTrackingState;
  visible: boolean;
  onHide: () => void;
  onDisableCamera: () => void;
  compact?: boolean;
}

export function CameraPreview({
  tracker,
  state,
  visible,
  onHide,
  onDisableCamera,
  compact = true,
}: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (visible) {
      tracker.attachPreview(videoRef.current, canvasRef.current);
    }
    return () => {
      tracker.attachPreview(null, null);
    };
  }, [tracker, visible]);

  if (!visible || state.status === 'off') return null;

  const gestureLabel =
    state.status === 'loading_model'
      ? 'Loading hand model...'
      : state.status === 'requesting'
        ? 'Requesting camera...'
        : !state.handDetected
          ? 'Show hand to camera'
          : state.gesture === 'open_palm'
            ? 'Open palm · Paused'
            : state.gesture === 'pinch'
              ? 'Pinch · Firing'
              : 'Hand tracking active';

  return (
    <div
      className={`pointer-events-auto rounded-lg overflow-hidden border border-cyan-500/40 bg-[#0b0f17]/95 shadow-xl ${
        compact ? 'w-44 sm:w-48' : 'w-full max-w-sm mx-auto'
      }`}
    >
      <div className="relative bg-slate-950 aspect-[4/3]">
        <video ref={videoRef} playsInline muted className="hidden" />
        <canvas
          ref={canvasRef}
          width={320}
          height={240}
          className="w-full h-full object-cover block"
        />
        {state.calibrating && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65">
            <span className="text-xs font-medium text-cyan-300">Hold hand centered</span>
            <span className="font-display text-5xl font-bold text-white tabular-nums mt-1">
              {state.calibrationCountdown}
            </span>
          </div>
        )}
        <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
          {compact && (
            <button
              type="button"
              onClick={onHide}
              title="Hide preview"
              className="p-1 rounded bg-black/70 text-slate-200 hover:text-white border border-white/15"
              aria-label="Hide camera preview"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onDisableCamera}
            title="Turn camera off"
            className="p-1 rounded bg-black/70 text-orange-300 hover:text-orange-200 border border-orange-500/30"
            aria-label="Turn camera off"
          >
            <VideoOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-medium border-t border-white/10">
        <span className="flex items-center gap-1.5 text-slate-200 truncate">
          <Hand
            className={`w-3.5 h-3.5 shrink-0 ${
              state.gesture === 'pinch'
                ? 'text-orange-400'
                : state.gesture === 'open_palm'
                  ? 'text-amber-300'
                  : 'text-cyan-400'
            }`}
          />
          <span className="truncate">{gestureLabel}</span>
        </span>
      </div>
    </div>
  );
}
