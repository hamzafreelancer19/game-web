import { useState } from 'react';
import {
  Camera,
  CameraOff,
  Compass,
  Crosshair,
  Eye,
  Lock,
  LogOut,
  Minus,
  Pause,
  Plus,
  RotateCcw,
  Sliders,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { WEAPON_ORDER, WEAPON_SKINS, WEAPONS } from '../config.ts';
import type { ARCameraState } from '../ar/arCamera.ts';
import type { MotionSensorState } from '../tracking/motionAim.ts';
import type {
  AimMode,
  GameMode,
  HudSnapshot,
  MultiplayerConnectionStatus,
  SettingsState,
  WeaponId,
} from '../types.ts';

interface HUDProps {
  hud: HudSnapshot;
  playerName: string;
  mode: GameMode;
  roomCode: string | null;
  mpStatus: MultiplayerConnectionStatus;
  cameraActive: boolean;
  cameraOffByUser: boolean;
  settings: SettingsState;
  arCamera: ARCameraState;
  motionState: MotionSensorState;
  onPause: () => void;
  onExitGame: () => void;
  onToggleCamera: () => void;
  onSelectWeapon: (w: WeaponId) => void;
  onRequestPointerLock: () => void;
  onEditHud: () => void;
  onEnableMotion: () => void;
  onCalibrateMotion: () => void;
  onResetAim: () => void;
  onSwitchAimMode: (mode: AimMode) => void;
  onTargetDistanceChange?: (meters: number) => void;
  onInspectWeapon?: () => void;
}

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function SegmentedHealthBar({ health, maxHealth }: { health: number; maxHealth: number }) {
  const pct = Math.max(0, Math.min(100, (health / Math.max(1, maxHealth)) * 100));
  const isCritical = pct <= 25;
  const isWarn = pct > 25 && pct <= 50;
  const fillColor = isCritical ? 'bg-red-500' : isWarn ? 'bg-amber-400' : 'bg-slate-100';

  return (
    <div className="mt-1 grid grid-cols-4 gap-1 w-full" aria-hidden="true">
      {[0, 1, 2, 3].map((idx) => {
        const segStart = idx * 25;
        const segFill = Math.max(0, Math.min(100, ((pct - segStart) / 25) * 100));
        return (
          <div key={idx} className="h-[5px] bg-white/14 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-150 ${fillColor} ${
                isCritical && segFill > 0 ? 'ms-low-hp' : ''
              }`}
              style={{ width: `${segFill}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}

function CompactAmmoBar({
  ammo,
  maxAmmo,
  reloading,
  reloadProgress,
  lowAmmo,
  empty,
}: {
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  lowAmmo: boolean;
  empty: boolean;
}) {
  if (reloading) {
    return (
      <div className="mt-1 h-[4px] w-full bg-white/14 overflow-hidden">
        <div
          className="h-full bg-orange-400 transition-[width] duration-75"
          style={{ width: `${Math.round(reloadProgress * 100)}%` }}
        />
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, (ammo / Math.max(1, maxAmmo)) * 100));
  return (
    <div className="mt-1 grid grid-cols-4 gap-[2px] w-full" aria-hidden="true">
      {[0, 1, 2, 3].map((idx) => {
        const segStart = idx * 25;
        const segFill = Math.max(0, Math.min(100, ((pct - segStart) / 25) * 100));
        return (
          <div key={idx} className="h-[4px] bg-white/14 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${
                empty ? 'bg-red-500' : lowAmmo ? 'bg-amber-400' : 'bg-slate-100'
              }`}
              style={{ width: `${segFill}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * Layer 5: Minimal dark translucent FPS HUD floating cleanly over the unfiltered live camera.
 * Layout:
 *  - Top-left: Player health & player name (+ compact motion sensor controls)
 *  - Top-center: Match timer & score (+ concise virtual-coordinate label)
 *  - Top-right: Ammunition, connection indicator, Camera ON/OFF privacy toggle, Pause, Exit
 *  - Center: Minimal dynamic hairline crosshair & hit marker
 */
export function HUD({
  hud,
  playerName,
  mode,
  roomCode,
  mpStatus,
  cameraActive,
  cameraOffByUser,
  settings,
  arCamera,
  motionState,
  onPause,
  onExitGame,
  onToggleCamera,
  onSelectWeapon,
  onRequestPointerLock,
  onEditHud,
  onEnableMotion,
  onCalibrateMotion,
  onResetAim,
  onSwitchAimMode,
  onTargetDistanceChange,
  onInspectWeapon,
}: HUDProps) {
  const [distMenuOpen, setDistMenuOpen] = useState(false);
  const showMotionBar =
    settings.touchControls || motionState.enabled || settings.aimMode !== 'touch';
  const motionBlocked =
    motionState.status === 'denied' ||
    motionState.status === 'unavailable' ||
    motionState.status === 'no_signal';
  const motionLabel = (() => {
    if (settings.aimMode === 'touch') return 'Touch';
    switch (motionState.status) {
      case 'desktop':
        return 'Mouse';
      case 'active':
        return motionState.orientation === 'landscape' ? 'Gyro·L' : 'Gyro·P';
      case 'requesting':
        return 'Allow…';
      case 'denied':
        return 'Denied';
      case 'unavailable':
        return 'No Sensor';
      case 'no_signal':
        return 'No Signal';
      default:
        return 'Gyro Off';
    }
  })();

  const hpPct = Math.max(0, Math.min(100, (hud.health / Math.max(1, hud.maxHealth)) * 100));
  const ammoPct = Math.max(0, Math.min(100, (hud.ammo / Math.max(1, hud.maxAmmo)) * 100));
  const activeWeapon = WEAPONS[hud.weapon];
  const activeFinish = WEAPON_SKINS[hud.weaponSkin];
  const hitActive = hud.hitMarkerTimer > 0;
  const baseGap = hud.adsActive ? 5 : 9;
  const spreadPx = Math.round(hud.crosshairSpread * (hud.adsActive ? 7 : 14));
  const lowAmmo = !hud.reloading && hud.ammo > 0 && ammoPct <= 25;
  const emptyFlash = hud.emptyFeedbackTimer > 0 || (!hud.reloading && hud.ammo === 0);
  const targetLocked = Boolean(hud.aimingTarget) && mode === 'practice';
  const tickColor = emptyFlash
    ? 'bg-red-400'
    : targetLocked
      ? 'bg-orange-400'
      : lowAmmo
        ? 'bg-amber-300'
        : 'bg-white/95';

  // Truthful connection badge (never fakes online status)
  const connBadge = (() => {
    if (mode === 'practice') {
      return {
        label: 'Offline',
        tone: 'text-slate-300 border-white/12',
        dot: 'bg-slate-400',
        online: false,
      };
    }
    if (mpStatus === 'MATCH IN PROGRESS' || mpStatus === 'CONNECTED' || mpStatus === 'READY' || mpStatus === 'PLAYER JOINED') {
      return {
        label: 'Live',
        tone: 'text-emerald-300 border-emerald-500/40',
        dot: 'bg-emerald-400',
        online: true,
      };
    }
    if (mpStatus === 'WAITING FOR PLAYER' || mpStatus === 'CONNECTING') {
      return {
        label: 'Wait',
        tone: 'text-amber-300 border-amber-500/40',
        dot: 'bg-amber-400',
        online: true,
      };
    }
    return {
      label: 'Lost',
      tone: 'text-red-300 border-red-500/45',
      dot: 'bg-red-400',
      online: false,
    };
  })();

  return (
    <div className="gameplay-lock safe-hud-pad pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Screen-edge damage vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 88px rgba(220, 38, 38, ${Math.min(0.58, hud.damageFlash * 0.62)})`,
          }}
        />
      )}

      {/* Subtle ADS edge frame (keeps center camera feed completely clear) */}
      {hud.adsActive && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 96px rgba(0, 0, 0, 0.28)',
          }}
        />
      )}

      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-2">
        {/* TOP-LEFT: Player Health & Player Name */}
        <div className="flex flex-col items-start gap-1">
          <div className="ms-glass rounded-sm px-2.5 py-1.5 min-w-[118px] sm:min-w-[148px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] sm:text-[11px] font-semibold text-slate-200 truncate max-w-[78px] sm:max-w-[100px]">
                {playerName}
              </span>
              <span
                className={`font-mono-num text-sm font-bold leading-none ${
                  hpPct <= 25 ? 'text-red-400 ms-low-hp' : hpPct <= 50 ? 'text-amber-300' : 'text-white'
                }`}
              >
                {Math.ceil(hud.health)}
              </span>
            </div>
            <SegmentedHealthBar health={hud.health} maxHealth={hud.maxHealth} />
          </div>

          {cameraOffByUser && (
            <span className="px-2 py-0.5 rounded-sm bg-[#090b0f]/88 border border-amber-500/40 text-[10px] font-medium text-amber-200">
              Camera Off · Local Privacy
            </span>
          )}

          {showMotionBar && (
            <div
              className="pointer-events-auto flex flex-wrap items-center gap-1 max-w-[205px]"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border text-[10px] font-medium whitespace-nowrap ${
                  motionState.status === 'active' && settings.aimMode !== 'touch'
                    ? 'bg-emerald-950/75 border-emerald-400/50 text-emerald-200'
                    : motionBlocked && settings.aimMode !== 'touch'
                      ? 'bg-amber-950/75 border-amber-400/50 text-amber-200'
                      : 'ms-glass text-slate-200'
                }`}
                title={motionState.message || motionLabel}
              >
                <Compass className="w-2.5 h-2.5 shrink-0" />
                {motionLabel}
              </span>

              {settings.aimMode !== 'touch' &&
                motionState.status !== 'desktop' &&
                !motionState.enabled &&
                motionState.status !== 'unavailable' && (
                  <button
                    type="button"
                    onClick={onEnableMotion}
                    className="ms-btn px-1.5 py-0.5 rounded-sm bg-orange-500/95 hover:bg-orange-400 text-[10px] font-bold text-white whitespace-nowrap"
                  >
                    Enable
                  </button>
                )}

              {settings.aimMode !== 'touch' && motionState.status === 'active' && (
                <button
                  type="button"
                  onClick={onCalibrateMotion}
                  className="ms-btn ms-glass hover:border-white/35 px-1.5 py-0.5 rounded-sm text-[10px] font-medium text-white inline-flex items-center gap-0.5 whitespace-nowrap"
                  title="Calibrate neutral orientation"
                >
                  <Crosshair className="w-2.5 h-2.5" />
                  Center
                </button>
              )}

              {(motionState.status === 'active' || settings.aimMode !== 'touch') && (
                <button
                  type="button"
                  onClick={onResetAim}
                  className="ms-btn ms-glass hover:border-white/35 px-1.5 py-0.5 rounded-sm text-[10px] font-medium text-white inline-flex items-center gap-0.5 whitespace-nowrap"
                  title="Reset aim"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                </button>
              )}

              {settings.aimMode !== 'touch' && motionBlocked && (
                <button
                  type="button"
                  onClick={() => onSwitchAimMode('touch')}
                  className="ms-btn px-1.5 py-0.5 rounded-sm bg-slate-100 hover:bg-white text-[10px] font-bold text-slate-950 whitespace-nowrap"
                >
                  Touch
                </button>
              )}
            </div>
          )}
        </div>

        {/* TOP-CENTER: Match Timer & Score */}
        <div className="ms-glass rounded-sm px-3 sm:px-4 py-1 text-center shrink-0">
          <div className="flex items-baseline justify-center gap-2.5 sm:gap-3.5 leading-none">
            <span className="font-display font-bold text-lg sm:text-2xl text-white font-mono-num tracking-wide">
              {formatClock(hud.timeRemaining)}
            </span>
            <span className="h-3.5 w-[1px] bg-white/15 self-center" aria-hidden="true" />
            <span className="flex items-baseline gap-1">
              <span className="text-[9px] uppercase tracking-wider text-slate-400">Pts</span>
              <span className="font-display font-bold text-lg sm:text-xl text-orange-400 font-mono-num">
                {hud.score}
              </span>
            </span>
          </div>
          <div className="text-[9px] sm:text-[10px] text-slate-300/85 whitespace-nowrap mt-0.5 leading-none">
            {mode === 'practice'
              ? arCamera.webXrSupported
                ? 'Virtual coords · Optical AR (no room mesh)'
                : 'Virtual coords · Room AR unavailable'
              : `Room ${roomCode || '—'} · Shared virtual coords`}
          </div>
        </div>

        {/* TOP-RIGHT: Ammunition + Connection Indicator + Camera OFF + Pause + Exit */}
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            {/* Compact Ammunition Readout */}
            <div
              className={`ms-glass rounded-sm px-2 py-1 min-w-[66px] sm:min-w-[82px] ${
                emptyFlash ? 'border-red-500/60' : ''
              }`}
              aria-label="Ammunition"
            >
              <div className="flex items-baseline justify-between gap-1.5 leading-none">
                <span className="text-[9px] text-slate-400 font-medium hidden sm:inline truncate max-w-[92px]">
                  {activeWeapon.shortName}
                  {activeFinish ? ` · ${activeFinish.name}` : ''}
                </span>
                <span className="font-mono-num font-bold text-xs sm:text-sm ml-auto">
                  {hud.reloading ? (
                    <span className="text-orange-300 text-[10px] uppercase">RLD</span>
                  ) : emptyFlash && hud.ammo === 0 ? (
                    <span className="text-red-400 text-[10px] uppercase">0/{hud.maxAmmo}</span>
                  ) : (
                    <span className={lowAmmo ? 'text-amber-300' : 'text-white'}>
                      {hud.ammo}
                      <span className="text-slate-400 text-[10px] font-medium">/{hud.maxAmmo}</span>
                    </span>
                  )}
                </span>
              </div>
              <CompactAmmoBar
                ammo={hud.ammo}
                maxAmmo={hud.maxAmmo}
                reloading={hud.reloading}
                reloadProgress={hud.reloadProgress}
                lowAmmo={lowAmmo}
                empty={emptyFlash}
              />
            </div>

            {/* Connection Indicator */}
            <span
              className={`ms-glass rounded-sm h-8 px-1.5 sm:px-2 inline-flex items-center gap-1 border text-[10px] font-mono-num font-semibold ${connBadge.tone}`}
              title={mode === 'practice' ? 'Offline Practice' : `Connection: ${mpStatus}`}
            >
              {connBadge.online ? (
                <Wifi className="w-3 h-3 shrink-0" />
              ) : (
                <WifiOff className="w-3 h-3 shrink-0" />
              )}
              <span className="hidden sm:inline">{connBadge.label}</span>
              <span className={`w-1.5 h-1.5 rounded-full sm:hidden ${connBadge.dot}`} />
            </span>

            {settings.showFps && (
              <span className="hidden lg:inline-flex items-center h-8 ms-glass rounded-sm px-2 text-[10px] font-mono-num text-slate-300">
                {hud.fps}
              </span>
            )}

            {/* Camera OFF / ON Privacy Control */}
            <button
              type="button"
              onClick={onToggleCamera}
              className={`pointer-events-auto ms-btn rounded-sm h-8 w-8 flex items-center justify-center border ${
                cameraActive
                  ? 'ms-glass hover:border-amber-400/70 text-slate-100'
                  : 'bg-amber-950/85 border-amber-500/55 text-amber-200 hover:bg-amber-900/80'
              }`}
              aria-label={cameraActive ? 'Turn camera off' : 'Turn camera on'}
              title={cameraActive ? 'Camera OFF (privacy)' : 'Camera ON'}
            >
              {cameraActive ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
            </button>

            {settings.touchControls && (
              <button
                type="button"
                onClick={onEditHud}
                className="pointer-events-auto ms-btn ms-glass hover:border-orange-400/70 rounded-sm h-8 w-8 flex items-center justify-center text-slate-100"
                aria-label="Edit HUD layout"
                title="Edit HUD"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onPause}
              className="pointer-events-auto ms-btn ms-glass hover:border-orange-400/70 rounded-sm h-8 w-8 flex items-center justify-center text-white"
              aria-label="Pause game"
              title="Pause"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onExitGame}
              className="pointer-events-auto ms-btn bg-red-600/85 hover:bg-red-500 border border-red-300/35 rounded-sm h-8 w-8 flex items-center justify-center text-white"
              aria-label="Exit game and stop camera"
              title="Exit"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>

          {hud.feed.length > 0 && (
            <div className="hidden md:flex flex-col items-end gap-1 max-w-[210px]">
              {hud.feed.slice(0, 2).map((item) => (
                <div
                  key={item.id}
                  className={`px-2 py-0.5 rounded-sm bg-[#080c13]/78 border text-[10px] truncate max-w-full ${
                    item.accent === 'orange'
                      ? 'border-orange-500/40 text-orange-200'
                      : 'border-white/12 text-slate-200'
                  }`}
                >
                  {item.text}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* LAYER 4: Minimal Center Crosshair + Hit Confirmation */}
      <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
        <div className="relative w-16 h-16 flex items-center justify-center">
          <div
            className={`w-[3px] h-[3px] rounded-full shadow-[0_0_2px_rgba(0,0,0,0.9)] transition-colors ${
              targetLocked ? 'bg-orange-400' : 'bg-white'
            }`}
          />
          <span
            className={`absolute w-[1.5px] h-2 transition-colors shadow-[0_0_2px_rgba(0,0,0,0.8)] ${tickColor}`}
            style={{ transform: `translateY(${-(baseGap + spreadPx)}px)` }}
          />
          <span
            className={`absolute w-[1.5px] h-2 transition-colors shadow-[0_0_2px_rgba(0,0,0,0.8)] ${tickColor}`}
            style={{ transform: `translateY(${baseGap + spreadPx}px)` }}
          />
          <span
            className={`absolute h-[1.5px] w-2 transition-colors shadow-[0_0_2px_rgba(0,0,0,0.8)] ${tickColor}`}
            style={{ transform: `translateX(${-(baseGap + spreadPx)}px)` }}
          />
          <span
            className={`absolute h-[1.5px] w-2 transition-colors shadow-[0_0_2px_rgba(0,0,0,0.8)] ${tickColor}`}
            style={{ transform: `translateX(${baseGap + spreadPx}px)` }}
          />
          {hitActive && (
            <svg
              viewBox="0 0 32 32"
              className="absolute inset-0 w-full h-full p-2.5"
              style={{
                transform: `scale(${hud.hitMarkerKill ? 1.16 : 1 + Math.min(0.12, hud.hitMarkerTimer)})`,
              }}
              aria-hidden="true"
            >
              <path
                d="M6.5 6.5L12 12M25.5 6.5L20 12M6.5 25.5L12 20M25.5 25.5L20 20"
                stroke={hud.hitMarkerKill ? '#f97316' : '#ffffff'}
                strokeWidth={hud.hitMarkerKill ? 2.6 : 1.9}
                strokeLinecap="square"
              />
            </svg>
          )}
        </div>
      </div>

      {/* Respawn overlay */}
      {!hud.alive && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="ms-glass-modal rounded-sm px-6 py-3.5 text-center border-orange-500/45">
            <p className="text-[11px] font-medium text-orange-300 uppercase tracking-wider">Respawning</p>
            <p className="font-display font-bold text-4xl text-white font-mono-num mt-0.5 leading-none">
              {Math.max(1, hud.respawnSeconds)}
            </p>
          </div>
        </div>
      )}

      {/* COMPACT LIVE TARGET-DISTANCE CONTROL (Practice mode only — clear of mobile joystick/fire & center viewport) */}
      {mode === 'practice' && onTargetDistanceChange && (
        <div
          className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {distMenuOpen && (
            <div className="rounded-sm bg-[#080c13]/92 border border-white/15 px-2.5 py-2 flex flex-col gap-1.5 shadow-lg">
              <div className="flex items-center gap-1.5">
                {[6, 10, 14, 18].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onTargetDistanceChange(preset)}
                    className={`ms-btn px-2 py-0.5 rounded-sm text-[10px] font-mono-num font-bold border ${
                      settings.targetDistance === preset
                        ? 'bg-orange-500 border-orange-400 text-white'
                        : 'bg-white/[0.04] border-white/15 text-slate-300 hover:text-white'
                    }`}
                  >
                    {preset}m
                  </button>
                ))}
              </div>
              <span className="text-[9px] text-slate-400 text-center whitespace-nowrap">
                Virtual depth · No room AR tracking
              </span>
            </div>
          )}
          <div className="rounded-sm bg-[#080c13]/88 border border-white/16 flex items-center h-7 divide-x divide-white/10">
            <button
              type="button"
              onClick={() => onTargetDistanceChange(Math.max(5, settings.targetDistance - 1))}
              className="ms-btn h-full w-7 flex items-center justify-center text-slate-200 hover:text-orange-300"
              aria-label="Bring targets closer"
              title="Closer (-1m)"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setDistMenuOpen((v) => !v)}
              className="ms-btn h-full px-2.5 flex items-center gap-1 text-[10px] font-mono-num text-white hover:text-orange-300 whitespace-nowrap"
              title="Adjust target distance presets"
            >
              <span className="text-slate-400 uppercase text-[9px]">Rng</span>
              <span className="font-bold text-orange-400">{settings.targetDistance}m</span>
            </button>
            <button
              type="button"
              onClick={() => onTargetDistanceChange(Math.min(22, settings.targetDistance + 1))}
              className="ms-btn h-full w-7 flex items-center justify-center text-slate-200 hover:text-orange-300"
              aria-label="Push targets farther"
              title="Farther (+1m)"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* DESKTOP BOTTOM BAR */}
      {!settings.touchControls && (
        <div className="flex items-end justify-between gap-3">
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="pointer-events-auto ms-btn ms-glass hover:border-white/30 text-[10px] sm:text-[11px] text-slate-200 rounded-sm px-2.5 py-1 whitespace-nowrap"
          >
            {hud.pointerLocked
              ? 'LMB Fire · RMB ADS · R Reload · 1–5 Weapons · I Inspect · Esc Pause'
              : 'Click to aim · LMB Fire · RMB ADS · 1–5 Weapons · I Inspect'}
          </button>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {onInspectWeapon && (
              <button
                type="button"
                onClick={onInspectWeapon}
                className={`ms-btn ms-glass px-2 py-1 rounded-sm text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap ${
                  hud.inspecting
                    ? 'border-orange-400/80 text-orange-300'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Inspect weapon (I)"
              >
                <Eye className="w-3 h-3" />
                <span>I Inspect</span>
              </button>
            )}
            <div className="ms-glass rounded-sm px-2 py-1 flex items-center gap-1">
              {WEAPON_ORDER.map((wId, idx) => {
                const w = WEAPONS[wId];
                const unlocked = !hud.unlockedWeapons || hud.unlockedWeapons.includes(wId);
                const isActive = hud.weapon === wId;
                return (
                  <button
                    key={wId}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => unlocked && onSelectWeapon(wId)}
                    title={unlocked ? w.name : `${w.name} (Unlock in Armory)`}
                    className={`ms-btn px-2 py-1 rounded-sm text-[10px] font-semibold whitespace-nowrap inline-flex items-center gap-1 ${
                      isActive
                        ? 'bg-orange-500/24 text-white border border-orange-400/80'
                        : unlocked
                          ? 'text-slate-400 hover:text-white border border-transparent'
                          : 'text-slate-600 border border-transparent cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono-num text-[9px] opacity-70">{idx + 1}</span>
                    {w.shortName}
                    {!unlocked && <Lock className="w-2.5 h-2.5 opacity-80" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
