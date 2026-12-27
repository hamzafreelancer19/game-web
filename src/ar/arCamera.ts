export type ARCameraStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'no_camera' | 'error';

export interface ARCameraState {
  status: ARCameraStatus;
  errorMessage: string | null;
  facingMode: 'environment' | 'user' | 'unknown';
  videoWidth: number;
  videoHeight: number;
  webXrSupported: boolean;
}

/**
 * Manages the device camera stream purely inside the browser for First-Person AR gameplay.
 * Prefers the mobile rear camera (facingMode: { ideal: "environment" }) and falls back to
 * any available desktop webcam. Raw video is never recorded, stored, or uploaded.
 */
export class ARCameraManager {
  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private state: ARCameraState = {
    status: 'idle',
    errorMessage: null,
    facingMode: 'unknown',
    videoWidth: 0,
    videoHeight: 0,
    webXrSupported: false,
  };
  private onChange: (state: ARCameraState) => void;
  private startToken = 0;
  private activeTrack: MediaStreamTrack | null = null;

  constructor(onChange: (state: ARCameraState) => void) {
    this.onChange = onChange;
    if (typeof navigator !== 'undefined' && 'xr' in navigator) {
      const xr = (navigator as Navigator & { xr?: { isSessionSupported?: (mode: string) => Promise<boolean> } }).xr;
      xr?.isSessionSupported?.('immersive-ar')
        .then((supported) => {
          if (supported) {
            this.emit({ webXrSupported: true });
          }
        })
        .catch(() => {});
    }
  }

  public getState(): ARCameraState {
    return this.state;
  }

  public attachVideoElement(el: HTMLVideoElement | null): void {
    this.videoEl = el;
    if (this.videoEl && this.stream) {
      this.videoEl.srcObject = this.stream;
      this.videoEl.play().catch(() => {});
    }
  }

  /** Ensures Android/iOS live video preview resumes cleanly after returning from background tab */
  public resumeIfActive(): void {
    if (!this.stream || !this.videoEl) return;
    if (this.activeTrack && this.activeTrack.readyState === 'ended') {
      this.handleTrackEnded();
      return;
    }
    if (this.videoEl.srcObject !== this.stream) {
      this.videoEl.srcObject = this.stream;
    }
    if (this.videoEl.paused) {
      this.videoEl.play().catch(() => {});
    }
  }

  private emit(patch: Partial<ARCameraState>): void {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  private handleTrackEnded = (): void => {
    this.detachTrackListeners();
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.srcObject = null;
    }
    this.emit({
      status: 'error',
      errorMessage: 'Camera stream ended unexpectedly. Tap Retry to resume your live view.',
      facingMode: 'unknown',
      videoWidth: 0,
      videoHeight: 0,
    });
  };

  private handleLoadedMetadata = (): void => {
    if (!this.videoEl || !this.stream) return;
    if (this.videoEl.videoWidth > 0 && this.videoEl.videoHeight > 0) {
      this.emit({
        videoWidth: this.videoEl.videoWidth,
        videoHeight: this.videoEl.videoHeight,
      });
    }
  };

  private handleOrientationChange = (): void => {
    if (!this.stream) return;
    this.resumeIfActive();
    window.setTimeout(() => {
      this.handleLoadedMetadata();
    }, 160);
  };

  private detachTrackListeners(): void {
    if (this.activeTrack) {
      this.activeTrack.removeEventListener('ended', this.handleTrackEnded);
      this.activeTrack = null;
    }
    if (this.videoEl) {
      this.videoEl.removeEventListener('loadedmetadata', this.handleLoadedMetadata);
      this.videoEl.removeEventListener('playing', this.handleLoadedMetadata);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('orientationchange', this.handleOrientationChange);
    }
  }

  private stopStreamImmediately(stream: MediaStream): void {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore
      }
    });
  }

  public async start(): Promise<boolean> {
    if (this.stream) {
      if (this.activeTrack && this.activeTrack.readyState === 'ended') {
        this.stop();
      } else {
        this.resumeIfActive();
        return true;
      }
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.emit({
        status: 'no_camera',
        errorMessage:
          'Camera API is not supported in this browser. Open in Chrome, Safari, or Edge over HTTPS to play in AR mode.',
      });
      return false;
    }

    const myToken = ++this.startToken;
    this.emit({ status: 'requesting', errorMessage: null });

    let stream: MediaStream | null = null;

    // 1. Primary attempt: rear camera on mobile (facingMode: { ideal: "environment" })
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch (firstErr) {
      if (myToken !== this.startToken) return false;
      const name = (firstErr as { name?: string })?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.emit({
          status: 'denied',
          errorMessage:
            'Camera permission was denied. Please allow camera access in your browser settings and tap Retry.',
        });
        return false;
      }

      // 2. Fallback attempt: any available webcam (desktop / laptop)
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      } catch (fallbackErr) {
        if (myToken !== this.startToken) return false;
        const fbName = (fallbackErr as { name?: string })?.name || '';
        if (fbName === 'NotAllowedError' || fbName === 'PermissionDeniedError') {
          this.emit({
            status: 'denied',
            errorMessage:
              'Camera permission was denied. Please allow camera access in your browser settings and tap Retry.',
          });
        } else if (fbName === 'NotFoundError' || fbName === 'DevicesNotFoundError') {
          this.emit({
            status: 'no_camera',
            errorMessage:
              'No camera was detected on this device. Connect a webcam or open on a mobile phone.',
          });
        } else {
          this.emit({
            status: 'error',
            errorMessage:
              'Unable to start the camera stream. Make sure no other app is using your camera, then tap Retry.',
          });
        }
        return false;
      }
    }

    if (!stream) {
      if (myToken !== this.startToken) return false;
      this.emit({
        status: 'error',
        errorMessage: 'Camera stream could not be initialized. Please tap Retry.',
      });
      return false;
    }

    // If user exited or restarted while permission prompt was open, immediately release hardware!
    if (myToken !== this.startToken) {
      this.stopStreamImmediately(stream);
      return false;
    }

    this.detachTrackListeners();
    this.stream = stream;
    const track = stream.getVideoTracks()[0] || null;
    this.activeTrack = track;
    if (track) {
      track.addEventListener('ended', this.handleTrackEnded);
    }

    const settings = track?.getSettings?.() || {};
    const facing =
      settings.facingMode === 'environment'
        ? 'environment'
        : settings.facingMode === 'user'
          ? 'user'
          : 'unknown';

    if (this.videoEl) {
      this.videoEl.srcObject = stream;
      this.videoEl.setAttribute('playsinline', 'true');
      this.videoEl.setAttribute('autoplay', 'true');
      this.videoEl.setAttribute('disablepictureinpicture', 'true');
      this.videoEl.muted = true;
      this.videoEl.addEventListener('loadedmetadata', this.handleLoadedMetadata);
      this.videoEl.addEventListener('playing', this.handleLoadedMetadata);
      await this.videoEl.play().catch(() => {});
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('orientationchange', this.handleOrientationChange);
    }

    if (myToken !== this.startToken) {
      this.stop();
      return false;
    }

    this.emit({
      status: 'active',
      errorMessage: null,
      facingMode: facing,
      videoWidth: this.videoEl?.videoWidth || settings.width || 0,
      videoHeight: this.videoEl?.videoHeight || settings.height || 0,
    });
    return true;
  }

  public stop(): void {
    // Invalidate any in-flight getUserMedia request so resolved streams stop immediately
    this.startToken += 1;
    this.detachTrackListeners();
    if (this.stream) {
      this.stopStreamImmediately(this.stream);
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.srcObject = null;
    }
    this.emit({
      status: 'idle',
      errorMessage: null,
      facingMode: 'unknown',
      videoWidth: 0,
      videoHeight: 0,
    });
  }
}
