import type { WeaponId } from '../types.ts';

export interface ControlsCallbacks {
  onAimDelta: (dx: number, dy: number) => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onCycleWeapon?: () => void;
  onInspect?: () => void;
  onToggleAds?: () => void;
  onAdsHold?: (active: boolean) => void;
  onToggleSprint?: () => void;
  onPauseToggle: () => void;
  onPointerLockChange: (locked: boolean) => void;
}

export class InputController {
  public keys = new Set<string>();
  public mouseFireHeld = false;
  public touchFireHeld = false;
  public touchMoveX = 0;
  public touchMoveZ = 0;
  public jumpQueued = false;
  public fireJustPressed = false;
  public reloadQueued = false;
  public pointerLocked = false;
  public shiftSprintHeld = false;

  private canvasHost: HTMLElement | null = null;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private callbacks: ControlsCallbacks;
  private active = false;

  constructor(callbacks: ControlsCallbacks) {
    this.callbacks = callbacks;
  }

  public mount(host: HTMLElement): void {
    this.canvasHost = host;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    host.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    host.addEventListener('wheel', this.handleWheel, { passive: true });
    host.addEventListener('contextmenu', this.handleContextMenu);
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.keys.clear();
      this.mouseFireHeld = false;
      this.touchFireHeld = false;
      this.touchMoveX = 0;
      this.touchMoveZ = 0;
      this.jumpQueued = false;
      this.fireJustPressed = false;
      this.reloadQueued = false;
      this.shiftSprintHeld = false;
      this.draggingLook = false;
      this.callbacks.onAdsHold?.(false);
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
  }

  public requestPointerLock(): void {
    if (!this.canvasHost) return;
    try {
      this.canvasHost.requestPointerLock?.();
    } catch {
      // mobile / iframe may block pointer lock; drag fallback still works seamlessly
    }
  }

  public getMoveVector(): { x: number; z: number } {
    let x = this.touchMoveX;
    let z = this.touchMoveZ;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z -= 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  public isFiring(): boolean {
    return this.mouseFireHeld || this.touchFireHeld;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    // Allow normal typing in inputs
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Escape') {
      this.callbacks.onPauseToggle();
      return;
    }

    if (!this.active) return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    if (!this.keys.has(e.code)) {
      if (e.code === 'Space') this.jumpQueued = true;
      if (e.code === 'KeyR') this.reloadQueued = true;
      if (e.code === 'KeyQ') this.callbacks.onCycleWeapon?.();
      if (e.code === 'KeyI') this.callbacks.onInspect?.();
      if (e.code === 'KeyE') this.callbacks.onToggleAds?.();
      if (e.code === 'KeyF') this.callbacks.onToggleSprint?.();
      if (e.code === 'Digit1') this.callbacks.onSelectWeapon('pulse');
      if (e.code === 'Digit2') this.callbacks.onSelectWeapon('desert_eagle');
      if (e.code === 'Digit3') this.callbacks.onSelectWeapon('woodpecker');
      if (e.code === 'Digit4') this.callbacks.onSelectWeapon('ump');
      if (e.code === 'Digit5') this.callbacks.onSelectWeapon('m40');
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.shiftSprintHeld = true;
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.shiftSprintHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseFireHeld = false;
    this.draggingLook = false;
    this.shiftSprintHeld = false;
    this.callbacks.onAdsHold?.(false);
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvasHost;
    this.callbacks.onPointerLockChange(this.pointerLocked);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.active) return;
    if (e.button === 2) {
      e.preventDefault();
      this.callbacks.onAdsHold?.(true);
      return;
    }
    if (e.button !== 0) return;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.mouseFireHeld = true;
    this.fireJustPressed = true;
    this.draggingLook = true;
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.callbacks.onAdsHold?.(false);
      return;
    }
    if (e.button === 0) {
      this.mouseFireHeld = false;
      this.draggingLook = false;
    }
  };

  private handleWheel = (): void => {
    if (!this.active) return;
    this.callbacks.onCycleWeapon?.();
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.active) return;
    const sens = 0.0026;
    if (this.pointerLocked) {
      this.callbacks.onAimDelta(e.movementX * sens, e.movementY * sens * 0.85);
    } else if (this.draggingLook || e.buttons === 2) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.callbacks.onAimDelta(dx * sens * 1.4, dy * sens * 1.15);
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.active) e.preventDefault();
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    if (this.canvasHost) {
      this.canvasHost.removeEventListener('mousedown', this.handleMouseDown);
      this.canvasHost.removeEventListener('wheel', this.handleWheel);
      this.canvasHost.removeEventListener('contextmenu', this.handleContextMenu);
    }
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
  }
}
