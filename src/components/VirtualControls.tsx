import { useRef, useState } from 'react';
import { Crosshair, Footprints, Move, RefreshCw, RotateCw } from 'lucide-react';
import type { HudControlId, HudLayout, HudSnapshot, WeaponId } from '../types.ts';
import { WEAPONS } from '../config.ts';

function WeaponSwitchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 3l4 4-4 4" />
      <path d="M20 7H4" />
      <path d="M8 21l-4-4 4-4" />
      <path d="M4 17h16" />
    </svg>
  );
}

interface VirtualControlsProps {
  hud: HudSnapshot;
  leftHanded: boolean;
  hudScale: number;
  hudOpacity: number;
  hudLayout: HudLayout;
  editMode: boolean;
  touchAimEnabled: boolean;
  onMove: (x: number, z: number) => void;
  onAimDelta: (dx: number, dy: number) => void;
  onFireChange: (held: boolean) => void;
  onToggleAds: () => void;
  onToggleSprint: () => void;
  onReload: () => void;
  onCycleWeapon: (nextWeapon?: WeaponId) => void;
  onUpdateHudLayout: (id: HudControlId, pos: { x: number; y: number }) => void;
  onUpdateHudStyle: (patch: { hudScale?: number; hudOpacity?: number }) => void;
  onResetHudLayout: () => void;
  onExitEditMode: () => void;
}

/**
 * Mobile-first multitouch FPS control layout over the transparent AR camera feed.
 */
export function VirtualControls({
  hud,
  leftHanded,
  hudScale,
  hudOpacity,
  hudLayout,
  editMode,
  touchAimEnabled,
  onMove,
  onAimDelta,
  onFireChange,
  onToggleAds,
  onToggleSprint,
  onReload,
  onCycleWeapon,
  onUpdateHudLayout,
  onUpdateHudStyle,
  onResetHudLayout,
  onExitEditMode,
}: VirtualControlsProps) {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const aimPointerId = useRef<number | null>(null);
  const lastAim = useRef({ x: 0, y: 0 });

  const firePointerId = useRef<number | null>(null);
  const [firePressed, setFirePressed] = useState(false);

  const dragRef = useRef<{
    id: HudControlId;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const handleDragStart = (id: HudControlId, e: React.PointerEvent) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();
    const cur = hudLayout[id] || { x: 0, y: 0 };
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: cur.x,
      originY: cur.y,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleDragMove = (id: HudControlId, e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!editMode || !d || d.id !== id || d.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const nx = Math.max(-360, Math.min(360, d.originX + (e.clientX - d.startX)));
    const ny = Math.max(-260, Math.min(260, d.originY + (e.clientY - d.startY)));
    onUpdateHudLayout(id, { x: Math.round(nx), y: Math.round(ny) });
  };

  const handleDragEnd = (id: HudControlId, e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.id !== id || d.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
  };

  // --- Multitouch Joystick ---
  const updateJoy = (cx: number, cy: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ox = rect.left + rect.width * 0.5;
    const oy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.36;
    let dx = cx - ox;
    let dy = cy - oy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / maxR, -(dy / maxR));
  };

  const handleJoyStart = (e: React.PointerEvent) => {
    if (editMode) {
      handleDragStart('joystick', e);
      return;
    }
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent) => {
    if (editMode) {
      handleDragMove('joystick', e);
      return;
    }
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: React.PointerEvent) => {
    if (editMode) {
      handleDragEnd('joystick', e);
      return;
    }
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  // --- Multitouch Aim Swipe Pad ---
  const handleAimStart = (e: React.PointerEvent) => {
    if (editMode) return;
    e.stopPropagation();
    if (aimPointerId.current !== null) return;
    aimPointerId.current = e.pointerId;
    lastAim.current = { x: e.clientX, y: e.clientY };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleAimMove = (e: React.PointerEvent) => {
    if (editMode || aimPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - lastAim.current.x;
    const dy = e.clientY - lastAim.current.y;
    lastAim.current = { x: e.clientX, y: e.clientY };
    onAimDelta(dx * 0.0052, dy * 0.004);
  };

  const handleAimEnd = (e: React.PointerEvent) => {
    if (aimPointerId.current !== e.pointerId) return;
    aimPointerId.current = null;
  };

  // --- Multitouch Fire Button ---
  const handleFireDown = (e: React.PointerEvent) => {
    if (editMode) {
      handleDragStart('fire', e);
      return;
    }
    e.stopPropagation();
    firePointerId.current = e.pointerId;
    setFirePressed(true);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    onFireChange(true);
  };

  const handleFireUp = (e: React.PointerEvent) => {
    if (editMode) {
      handleDragEnd('fire', e);
      return;
    }
    if (firePointerId.current !== e.pointerId && firePointerId.current !== null) return;
    e.stopPropagation();
    firePointerId.current = null;
    setFirePressed(false);
    onFireChange(false);
  };

  const posStyle = (id: HudControlId): React.CSSProperties => {
    const off = hudLayout[id] || { x: 0, y: 0 };
    return {
      transform: `translate(${off.x}px, ${off.y}px) scale(${hudScale})`,
      opacity: editMode ? 0.96 : hudOpacity,
    };
  };

  const editRing = editMode ? 'ring-2 ring-dashed ring-orange-400/90 cursor-move' : '';
  const ammoPct = Math.max(0, Math.min(100, (hud.ammo / Math.max(1, hud.maxAmmo)) * 100));
  const lowAmmo = !hud.reloading && hud.ammo > 0 && ammoPct <= 25;
  const emptyFlash = hud.emptyFeedbackTimer > 0 || (!hud.reloading && hud.ammo === 0);
  const reloadCirc = 2 * Math.PI * 24;
  const reloadDashOffset = reloadCirc * (1 - Math.max(0, Math.min(1, hud.reloadProgress)));
  const activeWeapon = WEAPONS[hud.weapon];

  const leftSide = leftHanded ? 'right' : 'left';
  const rightSide = leftHanded ? 'left' : 'right';

  return (
    <div className="gameplay-lock pointer-events-none fixed inset-0 z-20">
      {/* Alignment grid shown ONLY in Edit HUD mode */}
      {editMode && (
        <div
          className="fixed inset-0 pointer-events-none z-0"
          style={{
            backgroundColor: 'rgba(6, 10, 18, 0.44)',
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.07) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
      )}

      {/* Top Edit HUD toolbar */}
      {editMode && (
        <div className="pointer-events-auto ms-glass-modal fixed top-3 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-3 px-4 py-2 rounded-lg max-w-[94vw]">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-orange-300 whitespace-nowrap">
            <Move className="w-4 h-4" />
            Drag controls
          </span>
          <label className="flex items-center gap-2 text-[11px] text-slate-200 whitespace-nowrap">
            <span>Size</span>
            <input
              type="range"
              min={0.75}
              max={1.3}
              step={0.05}
              value={hudScale}
              onChange={(e) => onUpdateHudStyle({ hudScale: Number(e.target.value) })}
              className="ms-slider w-20"
            />
            <span className="font-mono-num w-8">{Math.round(hudScale * 100)}%</span>
          </label>
          <label className="flex items-center gap-2 text-[11px] text-slate-200 whitespace-nowrap">
            <span>Opacity</span>
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.05}
              value={hudOpacity}
              onChange={(e) => onUpdateHudStyle({ hudOpacity: Number(e.target.value) })}
              className="ms-slider w-20"
            />
            <span className="font-mono-num w-8">{Math.round(hudOpacity * 100)}%</span>
          </label>
          <button
            type="button"
            onClick={onResetHudLayout}
            className="ms-btn px-2.5 py-1 rounded-md border border-white/20 text-xs text-slate-200 hover:bg-white/10 flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={onExitEditMode}
            className="ms-btn px-3.5 py-1 rounded-md bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold"
          >
            Done
          </button>
        </div>
      )}

      {/* Invisible right swipe-to-aim pad */}
      {touchAimEnabled && (
        <div
          onPointerDown={handleAimStart}
          onPointerMove={handleAimMove}
          onPointerUp={handleAimEnd}
          onPointerCancel={handleAimEnd}
          className="pointer-events-auto fixed top-16 bottom-0 z-0"
          style={{
            [rightSide]: 0,
            width: '58%',
          }}
          aria-hidden="true"
        />
      )}

      {/* LEFT SIDE: Movement Joystick */}
      <div
        className={`pointer-events-auto fixed z-10 rounded-full ${editRing}`}
        style={{
          [leftSide]: 'max(1.25rem, env(safe-area-inset-left))',
          bottom: 'max(1.1rem, env(safe-area-inset-bottom))',
          transformOrigin: leftHanded ? 'bottom right' : 'bottom left',
          ...posStyle('joystick'),
        }}
        onPointerDown={handleJoyStart}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyEnd}
        onPointerCancel={handleJoyEnd}
        aria-label="Movement joystick"
      >
        <div
          ref={joyBaseRef}
          className="relative w-34 h-34 sm:w-38 sm:h-38 rounded-full bg-[#080c13]/48 border border-white/25 flex items-center justify-center"
        >
          <div className="w-22 h-22 rounded-full border border-white/12 pointer-events-none" />
          <div
            className="absolute w-12 h-12 rounded-full bg-white/22 border border-white/75 pointer-events-none shadow-md"
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          />
        </div>
      </div>

      {/* LEFT SIDE: Sprint Toggle */}
      <button
        type="button"
        onPointerDown={(e) => {
          if (editMode) {
            handleDragStart('sprint', e);
            return;
          }
          e.stopPropagation();
          onToggleSprint();
        }}
        onPointerMove={(e) => handleDragMove('sprint', e)}
        onPointerUp={(e) => handleDragEnd('sprint', e)}
        onPointerCancel={(e) => handleDragEnd('sprint', e)}
        className={`pointer-events-auto ms-btn fixed z-10 h-10 px-3.5 rounded-md border flex items-center gap-1.5 text-[11px] font-semibold tracking-wide ${editRing} ${
          hud.sprinting
            ? 'bg-orange-500/88 border-orange-200/80 text-white'
            : 'ms-glass text-slate-100 active:bg-white/16'
        }`}
        style={{
          [leftSide]: 'max(1.35rem, env(safe-area-inset-left))',
          bottom: 'calc(max(1.1rem, env(safe-area-inset-bottom)) + 10.25rem)',
          transformOrigin: leftHanded ? 'bottom right' : 'bottom left',
          ...posStyle('sprint'),
        }}
        aria-label="Toggle sprint"
      >
        <Footprints className="w-3.5 h-3.5" />
        <span>{hud.sprinting ? 'Sprint On' : 'Sprint'}</span>
      </button>

      {/* RIGHT SIDE: Circular Orange FIRE Button */}
      <button
        type="button"
        onPointerDown={handleFireDown}
        onPointerMove={(e) => handleDragMove('fire', e)}
        onPointerUp={handleFireUp}
        onPointerCancel={handleFireUp}
        onPointerLeave={handleFireUp}
        className={`pointer-events-auto fixed z-10 w-24 h-24 sm:w-26 sm:h-26 rounded-full border-2 flex flex-col items-center justify-center text-white font-display font-bold text-xs tracking-[0.12em] transition-transform duration-100 ${editRing} ${
          firePressed
            ? 'bg-orange-400 border-white scale-[0.94]'
            : 'bg-orange-500/88 border-orange-200/75 shadow-[0_8px_28px_rgba(249,115,22,0.34)]'
        }`}
        style={{
          [rightSide]: 'max(1.25rem, env(safe-area-inset-right))',
          bottom: 'max(1.1rem, env(safe-area-inset-bottom))',
          transformOrigin: leftHanded ? 'bottom left' : 'bottom right',
          ...posStyle('fire'),
        }}
        aria-label="Fire weapon"
      >
        <Crosshair className="w-6 h-6 mb-0.5" />
        <span>FIRE</span>
      </button>

      {/* RIGHT SIDE: AIM / ADS Button */}
      <button
        type="button"
        onPointerDown={(e) => {
          if (editMode) {
            handleDragStart('ads', e);
            return;
          }
          e.stopPropagation();
          onToggleAds();
        }}
        onPointerMove={(e) => handleDragMove('ads', e)}
        onPointerUp={(e) => handleDragEnd('ads', e)}
        onPointerCancel={(e) => handleDragEnd('ads', e)}
        className={`pointer-events-auto ms-btn fixed z-10 w-15 h-15 rounded-full border flex flex-col items-center justify-center text-[10px] font-semibold tracking-wider ${editRing} ${
          hud.adsActive
            ? 'bg-orange-500/88 border-orange-200/85 text-white'
            : 'ms-glass text-white active:bg-white/18'
        }`}
        style={{
          [rightSide]: 'max(1.85rem, env(safe-area-inset-right))',
          bottom: 'calc(max(1.1rem, env(safe-area-inset-bottom)) + 7.75rem)',
          transformOrigin: leftHanded ? 'bottom left' : 'bottom right',
          ...posStyle('ads'),
        }}
        aria-label="Toggle aim down sights"
      >
        <Crosshair className="w-4 h-4 mb-0.5" />
        <span>{hud.adsActive ? 'ADS' : 'AIM'}</span>
      </button>

      {/* RIGHT SIDE: RELOAD Button with progress ring */}
      <button
        type="button"
        onPointerDown={(e) => {
          if (editMode) {
            handleDragStart('reload', e);
            return;
          }
          e.stopPropagation();
          onReload();
        }}
        onPointerMove={(e) => handleDragMove('reload', e)}
        onPointerUp={(e) => handleDragEnd('reload', e)}
        onPointerCancel={(e) => handleDragEnd('reload', e)}
        className={`pointer-events-auto ms-btn fixed z-10 w-14 h-14 rounded-full border flex items-center justify-center ${editRing} ${
          hud.reloading
            ? 'bg-[#080c13]/78 border-orange-400/80 text-orange-200'
            : emptyFlash
              ? 'bg-red-950/82 border-red-400/85 text-red-200'
              : 'ms-glass text-white active:bg-white/18'
        }`}
        style={{
          [rightSide]: 'calc(max(1.25rem, env(safe-area-inset-right)) + 7rem)',
          bottom: 'calc(max(1.1rem, env(safe-area-inset-bottom)) + 4.7rem)',
          transformOrigin: leftHanded ? 'bottom left' : 'bottom right',
          ...posStyle('reload'),
        }}
        aria-label="Reload weapon"
      >
        {hud.reloading && (
          <svg
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            viewBox="0 0 56 56"
          >
            <circle
              cx="28"
              cy="28"
              r="24"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="3"
            />
            <circle
              cx="28"
              cy="28"
              r="24"
              fill="none"
              stroke="#fb923c"
              strokeWidth="3"
              strokeDasharray={reloadCirc}
              strokeDashoffset={reloadDashOffset}
              strokeLinecap="round"
            />
          </svg>
        )}
        <RotateCw className={`w-4 h-4 ${hud.reloading ? 'text-orange-300' : ''}`} />
      </button>

      {/* RIGHT SIDE: Weapon Switch & Ammo Counter */}
      <button
        type="button"
        onPointerDown={(e) => {
          if (editMode) {
            handleDragStart('weapon', e);
            return;
          }
          e.stopPropagation();
          onCycleWeapon();
        }}
        onPointerMove={(e) => handleDragMove('weapon', e)}
        onPointerUp={(e) => handleDragEnd('weapon', e)}
        onPointerCancel={(e) => handleDragEnd('weapon', e)}
        className={`pointer-events-auto ms-btn fixed z-10 min-w-[116px] px-3 py-2 rounded-md border text-left ${editRing} ${
          emptyFlash
            ? 'bg-red-950/80 border-red-400/80'
            : 'ms-glass border-r-2 border-r-orange-500 active:bg-white/14'
        }`}
        style={{
          [rightSide]: 'calc(max(1.25rem, env(safe-area-inset-right)) + 7rem)',
          bottom: 'max(1.1rem, env(safe-area-inset-bottom))',
          transformOrigin: leftHanded ? 'bottom left' : 'bottom right',
          ...posStyle('weapon'),
        }}
        aria-label="Switch weapon"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-200">{activeWeapon.shortName}</span>
          <WeaponSwitchIcon className="w-3.5 h-3.5 text-orange-400 shrink-0" />
        </div>
        <div className="mt-0.5 font-mono-num font-bold text-lg leading-none">
          {hud.reloading ? (
            <span className="text-orange-300 text-xs uppercase tracking-wide">Reload</span>
          ) : emptyFlash && hud.ammo === 0 ? (
            <span className="text-red-300 text-xs uppercase tracking-wide">Empty</span>
          ) : (
            <span className={lowAmmo ? 'text-amber-300' : 'text-white'}>
              {hud.ammo}
              <span className="text-slate-400 text-xs font-medium"> / {hud.maxAmmo}</span>
            </span>
          )}
        </div>
        <div className="mt-1.5 grid grid-cols-4 gap-[2px] w-full">
          {[0, 1, 2, 3].map((idx) => {
            const p = hud.reloading ? hud.reloadProgress * 100 : ammoPct;
            const segFill = Math.max(0, Math.min(100, ((p - idx * 25) / 25) * 100));
            return (
              <div key={idx} className="h-[4px] bg-white/14 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.reloading
                      ? 'bg-orange-400'
                      : emptyFlash
                        ? 'bg-red-500'
                        : lowAmmo
                          ? 'bg-amber-400'
                          : 'bg-slate-100'
                  }`}
                  style={{ width: `${segFill}%` }}
                />
              </div>
            );
          })}
        </div>
      </button>
    </div>
  );
}
