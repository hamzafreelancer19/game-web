import * as THREE from 'three';

export type MotionSensorStatus =
  | 'desktop'
  | 'idle'
  | 'requesting'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'no_signal';

export type MotionOrientationLabel = 'portrait' | 'landscape' | 'unknown';

export interface MotionSensorState {
  status: MotionSensorStatus;
  enabled: boolean;
  calibrated: boolean;
  orientation: MotionOrientationLabel;
  screenAngle: number;
  source: 'none' | 'orientation' | 'motion_rate';
  hasDeviceOrientation: boolean;
  hasDeviceMotion: boolean;
  permissionRequired: boolean;
  lastSampleTs: number;
  message: string | null;
  yawDeg: number;
  pitchDeg: number;
}

export interface MotionAimConfig {
  sensitivityX: number; // 0.3 - 3.0
  sensitivityY: number; // 0.3 - 3.0
  smoothing: number; // 0.05 - 0.90 (higher = smoother, less twitchy)
  deadzoneDeg: number; // 0.0 - 3.0 degrees
}

export interface MotionAimOutput {
  yaw: number; // radians (smoothed cumulative aim offset)
  pitch: number; // radians (smoothed cumulative aim offset)
  swayX: number; // -1..1 for subtle weapon sway
  swayY: number; // -1..1 for subtle weapon sway
  active: boolean;
}

interface RequestPermissionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function wrapAngleRad(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function isLikelyDesktop(): boolean {
  if (typeof window === 'undefined') return true;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const hasTouch = 'ontouchstart' in window || touchPoints > 0;
  const mobileUa =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(navigator.userAgent);
  return !mobileUa && !coarse && !hasTouch;
}

function getScreenAngleDeg(): number {
  if (typeof window === 'undefined') return 0;
  if (typeof window.screen?.orientation?.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const winOrient = (window as unknown as { orientation?: number }).orientation;
  if (typeof winOrient === 'number') {
    return winOrient;
  }
  return window.innerWidth > window.innerHeight ? 90 : 0;
}

function getOrientationLabel(angleDeg: number): MotionOrientationLabel {
  const norm = ((angleDeg % 360) + 360) % 360;
  if (norm === 90 || norm === 270) return 'landscape';
  if (norm === 0 || norm === 180) return 'portrait';
  if (typeof window === 'undefined') return 'unknown';
  return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
}

function needsExplicitPermission(): boolean {
  if (typeof window === 'undefined') return false;
  const doe = window.DeviceOrientationEvent as unknown as RequestPermissionConstructor | undefined;
  const dme = window.DeviceMotionEvent as unknown as RequestPermissionConstructor | undefined;
  return typeof doe?.requestPermission === 'function' || typeof dme?.requestPermission === 'function';
}

// Pre-allocated math objects (zero GC in sensor callback & render loop)
const _zee = new THREE.Vector3(0, 0, 1);
const _q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -PI/2 around X (camera out back of phone)
const _q0 = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _qNow = new THREE.Quaternion();
const _qPrev = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _forward = new THREE.Vector3();

/**
 * Rotational motion-aiming controller using DeviceOrientationEvent and DeviceMotionEvent.
 * Note: Device orientation provides rotational aiming only, NOT reliable room position tracking.
 */
export class MotionAimController {
  private onStateChange: (state: MotionSensorState) => void;
  private desktop: boolean;
  private enabled = false;
  private listening = false;
  private status: MotionSensorStatus;
  private calibrated = false;
  private source: MotionSensorState['source'] = 'none';
  private message: string | null = null;
  private lastSampleTs = 0;
  private lastMotionRateTs = 0;
  private lastOrientationEventTs = 0;
  private nullOrientationCount = 0;
  private statusTimer: number | null = null;
  private lastEmitTs = 0;

  // Quaternion & orientation tracking state
  private hasPrevQuat = false;
  private prevPitchRad = 0;
  private screenAngle = 0;

  // Raw accumulated rotation offsets (radians) before smoothing, with deadzone hysteresis
  private rawYaw = 0;
  private rawPitch = 0;
  private pendingYaw = 0;
  private pendingPitch = 0;

  // Smoothed outputs consumed by the render loop
  private smoothYaw = 0;
  private smoothPitch = 0;
  private swayX = 0;
  private swayY = 0;

  private config: MotionAimConfig = {
    sensitivityX: 1.15,
    sensitivityY: 1.0,
    smoothing: 0.45,
    deadzoneDeg: 0.45,
  };

  private hasDeviceOrientation: boolean;
  private hasDeviceMotion: boolean;
  private permissionRequired: boolean;

  constructor(onStateChange: (state: MotionSensorState) => void) {
    this.onStateChange = onStateChange;
    this.desktop = isLikelyDesktop();
    this.hasDeviceOrientation = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
    this.hasDeviceMotion = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
    this.permissionRequired = needsExplicitPermission();
    this.screenAngle = getScreenAngleDeg();

    if (this.desktop) {
      this.status = 'desktop';
      this.message = 'Desktop detected — using mouse movement instead of motion sensors.';
    } else if (!this.hasDeviceOrientation && !this.hasDeviceMotion) {
      this.status = 'unavailable';
      this.message = 'Motion sensors are not supported on this browser. Touch controls are ready.';
    } else {
      this.status = 'idle';
      this.message = this.permissionRequired
        ? 'Tap Enable Motion Controls to allow sensor access.'
        : 'Tap Enable Motion Controls to activate rotational aiming.';
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('orientationchange', this.handleScreenOrientationChange);
      window.screen?.orientation?.addEventListener?.('change', this.handleScreenOrientationChange);
    }

    this.emitState(true);
  }

  public isDesktop(): boolean {
    return this.desktop;
  }

  public getState(): MotionSensorState {
    return {
      status: this.status,
      enabled: this.enabled,
      calibrated: this.calibrated,
      orientation: getOrientationLabel(this.screenAngle),
      screenAngle: this.screenAngle,
      source: this.source,
      hasDeviceOrientation: this.hasDeviceOrientation,
      hasDeviceMotion: this.hasDeviceMotion,
      permissionRequired: this.permissionRequired,
      lastSampleTs: this.lastSampleTs,
      message: this.message,
      yawDeg: Math.round(THREE.MathUtils.radToDeg(this.smoothYaw) * 10) / 10,
      pitchDeg: Math.round(THREE.MathUtils.radToDeg(this.smoothPitch) * 10) / 10,
    };
  }

  public configure(cfg: Partial<MotionAimConfig>): void {
    if (typeof cfg.sensitivityX === 'number' && Number.isFinite(cfg.sensitivityX)) {
      this.config.sensitivityX = THREE.MathUtils.clamp(cfg.sensitivityX, 0.3, 3.0);
    }
    if (typeof cfg.sensitivityY === 'number' && Number.isFinite(cfg.sensitivityY)) {
      this.config.sensitivityY = THREE.MathUtils.clamp(cfg.sensitivityY, 0.3, 3.0);
    }
    if (typeof cfg.smoothing === 'number' && Number.isFinite(cfg.smoothing)) {
      this.config.smoothing = THREE.MathUtils.clamp(cfg.smoothing, 0.05, 0.9);
    }
    if (typeof cfg.deadzoneDeg === 'number' && Number.isFinite(cfg.deadzoneDeg)) {
      this.config.deadzoneDeg = THREE.MathUtils.clamp(cfg.deadzoneDeg, 0, 3.0);
    }
  }

  /**
   * Must be invoked directly from a user button tap/click (required on iOS Safari 13+).
   */
  public async requestEnable(): Promise<boolean> {
    if (this.desktop) {
      this.status = 'desktop';
      this.enabled = false;
      this.message = 'Desktop detected — mouse aiming is active instead of phone sensors.';
      this.emitState(true);
      return false;
    }

    if (!this.hasDeviceOrientation && !this.hasDeviceMotion) {
      this.status = 'unavailable';
      this.enabled = false;
      this.message = 'This device or browser does not provide motion sensors. Use Touch Controls.';
      this.emitState(true);
      return false;
    }

    this.status = 'requesting';
    this.message = 'Requesting motion sensor permission...';
    this.emitState(true);

    try {
      const doe = window.DeviceOrientationEvent as unknown as RequestPermissionConstructor | undefined;
      const dme = window.DeviceMotionEvent as unknown as RequestPermissionConstructor | undefined;

      let anyGranted = false;
      let anyPrompted = false;

      if (typeof doe?.requestPermission === 'function') {
        anyPrompted = true;
        const res = await doe.requestPermission();
        if (res === 'granted') anyGranted = true;
      }

      if (typeof dme?.requestPermission === 'function') {
        anyPrompted = true;
        try {
          const res = await dme.requestPermission();
          if (res === 'granted') anyGranted = true;
        } catch {
          // DeviceOrientation may still work even if DeviceMotion throws separately
        }
      }

      if (anyPrompted && !anyGranted) {
        this.enabled = false;
        this.status = 'denied';
        this.message = 'Motion sensor permission was denied. Touch aiming is available.';
        this.emitState(true);
        return false;
      }
    } catch {
      this.enabled = false;
      this.status = 'denied';
      this.message = 'Motion sensor permission was blocked by browser settings. Touch aiming is available.';
      this.emitState(true);
      return false;
    }

    this.enabled = true;
    this.calibrated = false;
    this.hasPrevQuat = false;
    this.nullOrientationCount = 0;
    this.lastSampleTs = 0;
    this.lastOrientationEventTs = 0;
    this.lastMotionRateTs = 0;
    this.source = 'none';
    this.status = 'no_signal';
    this.message = 'Waiting for real motion sensor signal...';
    this.resetOffsets();
    this.startListeners();
    this.emitState(true);
    return true;
  }

  public disable(): void {
    this.enabled = false;
    this.stopListeners();
    this.resetOffsets();
    this.hasPrevQuat = false;
    this.calibrated = false;
    this.source = 'none';
    this.status = this.desktop
      ? 'desktop'
      : !this.hasDeviceOrientation && !this.hasDeviceMotion
        ? 'unavailable'
        : 'idle';
    this.message = this.desktop
      ? 'Desktop detected — using mouse movement instead of motion sensors.'
      : 'Motion controls are off. Touch aiming is active.';
    this.emitState(true);
  }

  /**
   * Establishes the player's current phone orientation as the neutral aiming center.
   */
  public calibrateCenter(): void {
    this.hasPrevQuat = false;
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    this.rawYaw = 0;
    this.rawPitch = 0;
    this.smoothYaw = 0;
    this.smoothPitch = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.calibrated = this.status === 'active';
    if (this.status === 'active') {
      this.message = `Centered (${getOrientationLabel(this.screenAngle)}).`;
    }
    this.emitState(true);
  }

  /**
   * Resets rotational aim offsets to zero and clears accumulated motion drift.
   */
  public resetAim(): void {
    this.calibrateCenter();
  }

  /**
   * Steps smoothing and returns the current rotational aim offset for the render loop.
   */
  public step(dt: number): MotionAimOutput {
    if (!this.enabled || this.status !== 'active') {
      this.smoothYaw = THREE.MathUtils.damp(this.smoothYaw, 0, 12, dt);
      this.smoothPitch = THREE.MathUtils.damp(this.smoothPitch, 0, 12, dt);
      this.swayX = THREE.MathUtils.damp(this.swayX, 0, 8, dt);
      this.swayY = THREE.MathUtils.damp(this.swayY, 0, 8, dt);
      return { yaw: 0, pitch: 0, swayX: 0, swayY: 0, active: false };
    }

    // Map smoothing 0.05..0.90 to damping speed (higher smoothing -> lower lambda -> steadier aim)
    const lambda = THREE.MathUtils.lerp(26, 4.2, this.config.smoothing);
    this.smoothYaw = THREE.MathUtils.damp(this.smoothYaw, this.rawYaw, lambda, dt);
    this.smoothPitch = THREE.MathUtils.damp(this.smoothPitch, this.rawPitch, lambda, dt);
    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 7.5, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 7.5, dt);

    return {
      yaw: this.smoothYaw,
      pitch: this.smoothPitch,
      swayX: this.swayX,
      swayY: this.swayY,
      active: true,
    };
  }

  private resetOffsets(): void {
    this.rawYaw = 0;
    this.rawPitch = 0;
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    this.smoothYaw = 0;
    this.smoothPitch = 0;
    this.swayX = 0;
    this.swayY = 0;
  }

  private startListeners(): void {
    if (this.listening || typeof window === 'undefined') return;
    this.listening = true;
    window.addEventListener('deviceorientation', this.handleDeviceOrientation, true);
    window.addEventListener('devicemotion', this.handleDeviceMotion, true);
    this.statusTimer = window.setInterval(this.checkSignalHealth, 1000);
  }

  private stopListeners(): void {
    if (typeof window === 'undefined') return;
    if (this.listening) {
      window.removeEventListener('deviceorientation', this.handleDeviceOrientation, true);
      window.removeEventListener('devicemotion', this.handleDeviceMotion, true);
      this.listening = false;
    }
    if (this.statusTimer !== null) {
      window.clearInterval(this.statusTimer);
      this.statusTimer = null;
    }
  }

  private handleScreenOrientationChange = (): void => {
    this.screenAngle = getScreenAngleDeg();
    // Prevent a one-frame jump when rotating between portrait and landscape
    this.hasPrevQuat = false;
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    if (this.status === 'active') {
      this.message = `Orientation: ${getOrientationLabel(this.screenAngle)}.`;
    }
    this.emitState(true);
  };

  private checkSignalHealth = (): void => {
    if (!this.enabled) return;
    const now = performance.now();
    if (this.lastSampleTs === 0) {
      if (this.status !== 'no_signal' && this.status !== 'unavailable') {
        this.status = 'no_signal';
        this.emitState(true);
      }
      if (this.nullOrientationCount >= 3) {
        this.status = 'unavailable';
        this.message = 'Device returned empty sensor values. Touch controls are ready.';
        this.emitState(true);
      }
      return;
    }
    // Honest timeout if hardware/browser stops emitting real readings
    if (now - this.lastSampleTs > 2200 && this.status === 'active') {
      this.status = 'no_signal';
      this.source = 'none';
      this.message = 'Motion sensor signal lost. Touch controls remain active.';
      this.emitState(true);
    }
  };

  private applyAngularDelta(rawDeltaYawRad: number, rawDeltaPitchRad: number): void {
    // Reject absurd single-frame sensor spikes (wrap glitches / re-locking compass)
    const maxStep = THREE.MathUtils.degToRad(35);
    if (Math.abs(rawDeltaYawRad) > maxStep || Math.abs(rawDeltaPitchRad) > maxStep) {
      return;
    }

    const deadzoneRad = THREE.MathUtils.degToRad(this.config.deadzoneDeg);

    // Deadzone with smooth carry-over so slow pans do not stick or jump
    this.pendingYaw += rawDeltaYawRad;
    this.pendingPitch += rawDeltaPitchRad;

    let moveYaw = 0;
    let movePitch = 0;

    if (Math.abs(this.pendingYaw) > deadzoneRad) {
      const sign = Math.sign(this.pendingYaw);
      moveYaw = this.pendingYaw - sign * deadzoneRad;
      this.pendingYaw = sign * deadzoneRad;
    }

    if (Math.abs(this.pendingPitch) > deadzoneRad) {
      const sign = Math.sign(this.pendingPitch);
      movePitch = this.pendingPitch - sign * deadzoneRad;
      this.pendingPitch = sign * deadzoneRad;
    }

    if (moveYaw !== 0) {
      this.rawYaw += moveYaw * this.config.sensitivityX;
      this.swayX = THREE.MathUtils.clamp(this.swayX - moveYaw * 6.5, -1, 1);
    }
    if (movePitch !== 0) {
      this.rawPitch = THREE.MathUtils.clamp(
        this.rawPitch + movePitch * this.config.sensitivityY,
        -0.9,
        0.9
      );
      this.swayY = THREE.MathUtils.clamp(this.swayY - movePitch * 6.5, -1, 1);
    }
  }

  private handleDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.enabled) return;

    if (e.alpha == null || e.beta == null || e.gamma == null) {
      this.nullOrientationCount += 1;
      if (this.nullOrientationCount >= 5 && this.lastSampleTs === 0) {
        this.status = 'unavailable';
        this.message = 'Sensor hardware returned null values. Switching recommendation: Touch.';
        this.emitState(true);
      }
      return;
    }

    const now = performance.now();
    this.lastOrientationEventTs = now;
    this.lastSampleTs = now;
    this.nullOrientationCount = 0;
    this.screenAngle = getScreenAngleDeg();

    // W3C DeviceOrientation -> Three.js camera quaternion for both portrait & landscape
    const alpha = THREE.MathUtils.degToRad(e.alpha);
    const beta = THREE.MathUtils.degToRad(e.beta);
    const gamma = THREE.MathUtils.degToRad(e.gamma);
    const orient = THREE.MathUtils.degToRad(this.screenAngle);

    _euler.set(beta, alpha, -gamma, 'YXZ');
    _qNow.setFromEuler(_euler);
    _qNow.multiply(_q1); // Camera looks out back of phone (-Z)
    _q0.setFromAxisAngle(_zee, -orient); // Compensate for portrait / landscape rotation
    _qNow.multiply(_q0);

    // Compute world-space forward vector pitch (gimbal/wrap-safe)
    _forward.set(0, 0, -1).applyQuaternion(_qNow);
    const curPitch = Math.asin(THREE.MathUtils.clamp(_forward.y, -1, 1));

    if (!this.hasPrevQuat) {
      _qPrev.copy(_qNow);
      this.prevPitchRad = curPitch;
      this.hasPrevQuat = true;
      this.calibrated = true;
      this.source = 'orientation';
      if (this.status !== 'active') {
        this.status = 'active';
        this.message = `Active (${getOrientationLabel(this.screenAngle)})`;
        this.emitState(true);
      }
      return;
    }

    // Shortest-arc world rotation delta: qDelta = qNow * inverse(qPrev)
    // Ensures zero wrap jump across alpha 360->0 or gamma -90->+90!
    _qDelta.copy(_qPrev).invert().premultiply(_qNow);
    if (_qDelta.w < 0) {
      _qDelta.set(-_qDelta.x, -_qDelta.y, -_qDelta.z, -_qDelta.w);
    }

    const clampedW = THREE.MathUtils.clamp(_qDelta.w, -1, 1);
    const angle = 2 * Math.acos(clampedW);
    const s = Math.sqrt(Math.max(0, 1 - clampedW * clampedW));

    // World-Y axis component gives pure horizontal yaw independent of phone tilt/orientation
    let dYaw = 0;
    if (s > 1e-5 && angle > 1e-5) {
      const axisY = _qDelta.y / s;
      dYaw = angle * axisY;
    }

    // Vertical pitch delta from forward vector elevation (smoothly clamped away from zenith/nadir noise)
    const dPitch = wrapAngleRad(curPitch - this.prevPitchRad);

    // Store current frame for next delta
    _qPrev.copy(_qNow);
    this.prevPitchRad = curPitch;

    this.applyAngularDelta(dYaw, dPitch);

    this.source = 'orientation';
    if (this.status !== 'active') {
      this.status = 'active';
      this.message = `Active (${getOrientationLabel(this.screenAngle)})`;
      this.emitState(true);
    } else if (now - this.lastEmitTs > 250) {
      this.emitState(false);
    }
  };

  /**
   * Fallback & secondary telemetry source: DeviceMotionEvent.rotationRate (deg/s).
   * Only drives aim if DeviceOrientationEvent hasn't produced a fresh sample in >250ms.
   */
  private handleDeviceMotion = (e: DeviceMotionEvent): void => {
    if (!this.enabled) return;
    const rr = e.rotationRate;
    if (!rr || (rr.alpha == null && rr.beta == null && rr.gamma == null)) return;

    const now = performance.now();
    // Ignore if primary DeviceOrientationEvent is streaming cleanly
    if (now - this.lastOrientationEventTs < 250) {
      this.lastMotionRateTs = now;
      return;
    }

    if (this.lastMotionRateTs === 0 || now - this.lastMotionRateTs > 250) {
      this.lastMotionRateTs = now;
      this.lastSampleTs = now;
      this.source = 'motion_rate';
      if (this.status !== 'active') {
        this.status = 'active';
        this.calibrated = true;
        this.message = `Active via motion rate (${getOrientationLabel(this.screenAngle)})`;
        this.emitState(true);
      }
      return;
    }

    const dt = THREE.MathUtils.clamp((now - this.lastMotionRateTs) / 1000, 0.001, 0.08);
    this.lastMotionRateTs = now;
    this.lastSampleTs = now;

    // Map rotationRate axes according to screen orientation angle
    const angle = ((getScreenAngleDeg() % 360) + 360) % 360;
    const rBeta = THREE.MathUtils.degToRad(rr.beta || 0);
    const rGamma = THREE.MathUtils.degToRad(rr.gamma || 0);

    // W3C DeviceMotion rotationRate uses right-hand phone axes: beta = X (screen right), gamma = Y (screen top), alpha = Z (out of screen)
    let yawRate = rGamma;
    let pitchRate = rBeta;

    if (angle === 90) {
      // Top edge points left, right edge points up
      yawRate = rBeta;
      pitchRate = -rGamma;
    } else if (angle === 270) {
      // Top edge points right, right edge points down
      yawRate = -rBeta;
      pitchRate = rGamma;
    } else if (angle === 180) {
      // Upside-down portrait
      yawRate = -rGamma;
      pitchRate = -rBeta;
    }

    this.applyAngularDelta(yawRate * dt, pitchRate * dt);
    this.source = 'motion_rate';

    if (this.status !== 'active') {
      this.status = 'active';
      this.message = `Active via motion rate (${getOrientationLabel(this.screenAngle)})`;
      this.emitState(true);
    } else if (now - this.lastEmitTs > 250) {
      this.emitState(false);
    }
  };

  private emitState(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastEmitTs < 200) return;
    this.lastEmitTs = now;
    this.onStateChange(this.getState());
  }

  public dispose(): void {
    this.enabled = false;
    this.stopListeners();
    if (typeof window !== 'undefined') {
      window.removeEventListener('orientationchange', this.handleScreenOrientationChange);
      window.screen?.orientation?.removeEventListener?.('change', this.handleScreenOrientationChange);
    }
  }
}
