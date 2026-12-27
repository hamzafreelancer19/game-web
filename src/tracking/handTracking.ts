import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { HandGesture, HandTrackingState } from '../types.ts';

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const INITIAL_STATE: HandTrackingState = {
  status: 'off',
  errorMessage: null,
  handDetected: false,
  gesture: 'none',
  firingPausedByPalm: false,
  calibrated: false,
  calibrating: false,
  calibrationCountdown: 0,
  palmX: 0.5,
  palmY: 0.5,
  aimDeltaX: 0,
  aimDeltaY: 0,
  pinchDistance: 1,
};

export interface HandTrackingCallbacks {
  onStateChange: (state: HandTrackingState) => void;
  onPinchFire: (firing: boolean) => void;
}

/**
 * Local browser-only MediaPipe Hand Landmarker controller.
 * Raw camera video and hand images NEVER leave the player's device.
 */
export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private previewCanvas: HTMLCanvasElement | null = null;
  private rafId = 0;
  private running = false;
  private lastVideoTime = -1;
  private lastDetectMs = 0;
  private state: HandTrackingState = { ...INITIAL_STATE };
  private callbacks: HandTrackingCallbacks;

  private neutralX = 0.5;
  private neutralY = 0.5;
  private smoothX = 0.5;
  private smoothY = 0.5;
  private smoothing = 0.45;
  private pinchFrames = 0;
  private releaseFrames = 0;
  private isPinchActive = false;
  private lastFireChangeMs = 0;
  private calibrationTimer: number | null = null;

  constructor(callbacks: HandTrackingCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): HandTrackingState {
    return this.state;
  }

  public setSmoothing(val: number): void {
    this.smoothing = Math.max(0.1, Math.min(0.9, val));
  }

  public attachPreview(video: HTMLVideoElement | null, canvas: HTMLCanvasElement | null): void {
    this.videoEl = video;
    this.previewCanvas = canvas;
    if (this.videoEl && this.stream) {
      this.videoEl.srcObject = this.stream;
      this.videoEl.play().catch(() => {});
    }
  }

  private update(patch: Partial<HandTrackingState>): void {
    this.state = { ...this.state, ...patch };
    this.callbacks.onStateChange(this.state);
  }

  public async start(): Promise<boolean> {
    if (this.running) return true;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.update({
        status: 'no_camera',
        errorMessage: 'This browser does not support camera access. Keyboard, mouse, or touch controls remain active.',
      });
      return false;
    }

    this.update({ status: 'requesting', errorMessage: null });

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user',
        },
        audio: false,
      });
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.update({
          status: 'denied',
          errorMessage: 'Camera permission was denied. Enable camera access in browser settings or play with touch/keyboard controls.',
        });
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.update({
          status: 'no_camera',
          errorMessage: 'No webcam detected on this device. Switch to keyboard, mouse, or touch controls.',
        });
      } else {
        this.update({
          status: 'error',
          errorMessage: 'Could not start camera stream. Fallback controls are ready to use.',
        });
      }
      return false;
    }

    // Create detached hidden video element if preview isn't mounted yet
    if (!this.videoEl) {
      this.videoEl = document.createElement('video');
      this.videoEl.playsInline = true;
      this.videoEl.muted = true;
    }
    this.videoEl.srcObject = this.stream;
    await this.videoEl.play().catch(() => {});

    this.update({ status: 'loading_model', errorMessage: null });

    try {
      if (!this.landmarker) {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm'
        );
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.45,
        });
      }
    } catch {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm'
        );
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
        });
      } catch {
        this.stopStreamOnly();
        this.update({
          status: 'error',
          errorMessage: 'Hand tracking model could not load (check internet connectivity). Keyboard, mouse, and touch controls remain playable.',
        });
        return false;
      }
    }

    this.running = true;
    this.update({ status: 'active', errorMessage: null });
    this.loop();
    return true;
  }

  public startCalibration(): void {
    if (this.calibrationTimer) {
      window.clearInterval(this.calibrationTimer);
      this.calibrationTimer = null;
    }
    this.update({ calibrating: true, calibrationCountdown: 3 });
    let count = 3;
    this.calibrationTimer = window.setInterval(() => {
      count -= 1;
      if (count <= 0) {
        if (this.calibrationTimer) {
          window.clearInterval(this.calibrationTimer);
          this.calibrationTimer = null;
        }
        this.neutralX = this.smoothX;
        this.neutralY = this.smoothY;
        this.update({
          calibrating: false,
          calibrationCountdown: 0,
          calibrated: true,
        });
      } else {
        this.update({ calibrationCountdown: count });
      }
    }, 1000);
  }

  private loop = (): void => {
    if (!this.running) return;
    const now = performance.now();

    // Run hand tracking at ~20-24 FPS to preserve 3D rendering smoothness on mid-range mobile
    if (this.videoEl && this.landmarker && this.videoEl.readyState >= 2 && now - this.lastDetectMs >= 42) {
      this.lastDetectMs = now;
      if (this.videoEl.currentTime !== this.lastVideoTime) {
        this.lastVideoTime = this.videoEl.currentTime;
        try {
          const result = this.landmarker.detectForVideo(this.videoEl, now);
          const landmarks = result.landmarks?.[0] || null;
          this.processLandmarks(landmarks, now);
          this.drawPreview(landmarks);
        } catch {
          // Skip transient frame error
        }
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private processLandmarks(lm: NormalizedLandmark[] | null, now: number): void {
    if (!lm || lm.length < 21) {
      if (this.isPinchActive) {
        this.isPinchActive = false;
        this.callbacks.onPinchFire(false);
      }
      this.pinchFrames = 0;
      this.update({
        handDetected: false,
        gesture: 'none',
        aimDeltaX: 0,
        aimDeltaY: 0,
        firingPausedByPalm: false,
      });
      return;
    }

    const thumb = lm[4];
    const index = lm[8];
    const wrist = lm[0];
    const midMcp = lm[9];

    // Mirrored palm center so moving hand left moves aim left naturally
    const rawPalmX = 1 - (wrist.x + midMcp.x) * 0.5;
    const rawPalmY = (wrist.y + midMcp.y) * 0.5;

    const alpha = Math.max(0.12, 1 - this.smoothing * 0.8);
    this.smoothX = this.smoothX + (rawPalmX - this.smoothX) * alpha;
    this.smoothY = this.smoothY + (rawPalmY - this.smoothY) * alpha;

    // Normalize palm movement relative to calibrated center (-1..1)
    const aimDeltaX = Math.max(-1, Math.min(1, (this.smoothX - this.neutralX) * 3.4));
    const aimDeltaY = Math.max(-1, Math.min(1, (this.smoothY - this.neutralY) * 3.4));

    // Scale-invariant pinch distance (thumb tip <-> index tip normalized by palm size)
    const palmScale = Math.max(0.06, Math.hypot(wrist.x - midMcp.x, wrist.y - midMcp.y));
    const pinchDist = Math.hypot(thumb.x - index.x, thumb.y - index.y) / palmScale;

    // Open palm detection: all 4 fingertips extended away from wrist
    const extendedCount =
      (lm[8].y < lm[6].y ? 1 : 0) +
      (lm[12].y < lm[10].y ? 1 : 0) +
      (lm[16].y < lm[14].y ? 1 : 0) +
      (lm[20].y < lm[18].y ? 1 : 0);
    const isOpenPalm = extendedCount === 4 && pinchDist > 0.62;

    // Debounced pinch gesture (3 consecutive frames to trigger, 2 to release, min 110ms hold spacing)
    if (!isOpenPalm && pinchDist < 0.42) {
      this.pinchFrames += 1;
      this.releaseFrames = 0;
    } else {
      this.releaseFrames += 1;
      this.pinchFrames = 0;
    }

    if (this.pinchFrames >= 2 && !this.isPinchActive && now - this.lastFireChangeMs > 90) {
      this.isPinchActive = true;
      this.lastFireChangeMs = now;
      this.callbacks.onPinchFire(true);
    } else if ((this.releaseFrames >= 2 || isOpenPalm) && this.isPinchActive) {
      this.isPinchActive = false;
      this.lastFireChangeMs = now;
      this.callbacks.onPinchFire(false);
    }

    const gesture: HandGesture = isOpenPalm
      ? 'open_palm'
      : this.isPinchActive
        ? 'pinch'
        : 'aiming';

    this.update({
      handDetected: true,
      gesture,
      firingPausedByPalm: isOpenPalm,
      palmX: this.smoothX,
      palmY: this.smoothY,
      aimDeltaX,
      aimDeltaY,
      pinchDistance: pinchDist,
    });
  }

  private drawPreview(lm: NormalizedLandmark[] | null): void {
    const canvas = this.previewCanvas;
    if (!canvas || !this.videoEl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Mirror video feed horizontally
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(this.videoEl, 0, 0, w, h);

    if (lm) {
      ctx.strokeStyle = this.isPinchActive ? '#f97316' : '#06b6d4';
      ctx.lineWidth = 2;
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = lm[a];
        const pb = lm[b];
        ctx.beginPath();
        ctx.moveTo(pa.x * w, pa.y * h);
        ctx.lineTo(pb.x * w, pb.y * h);
        ctx.stroke();
      }
      // Highlight index fingertip (8), thumb tip (4), and palm center (9)
      [
        { p: lm[4], color: '#f97316', r: 4.5 },
        { p: lm[8], color: '#06b6d4', r: 4.5 },
        { p: lm[9], color: '#ffffff', r: 4 },
      ].forEach(({ p, color, r }) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();
  }

  private stopStreamOnly(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    if (this.calibrationTimer) {
      window.clearInterval(this.calibrationTimer);
      this.calibrationTimer = null;
    }
    if (this.isPinchActive) {
      this.isPinchActive = false;
      this.callbacks.onPinchFire(false);
    }
    this.stopStreamOnly();
    this.update({
      ...INITIAL_STATE,
      status: 'off',
    });
  }

  public dispose(): void {
    this.stop();
    try {
      this.landmarker?.close();
    } catch {
      // ignore
    }
    this.landmarker = null;
  }
}
