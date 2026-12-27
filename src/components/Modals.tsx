import { useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Gift,
  Lock,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { SKIN_ORDER, SKINS, WEAPON_ORDER, WEAPON_SKIN_ORDER, WEAPON_SKINS, WEAPONS } from '../config.ts';
import type {
  AimMode,
  GraphicsQuality,
  HandTrackingState,
  MatchResultRow,
  MultiplayerDebugInfo,
  PlayerProfile,
  RoomState,
  SettingsState,
  SkinId,
  WeaponId,
  WeaponSkinId,
} from '../types.ts';
import type { HandTracker } from '../tracking/handTracking.ts';
import type { MotionSensorState } from '../tracking/motionAim.ts';
import { CameraPreview } from './CameraPreview.tsx';
import { MultiplayerDebugPanel } from './MultiplayerLobby.tsx';
import { canClaimDailyReward } from '../services/storage.ts';

function ModalFrame({
  title,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}: {
  title: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="ms-backdrop-in fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/68">
      <div
        className={`ms-modal-in ms-glass-modal w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-lg overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0">
          <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-[0.04em]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="ms-btn p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto ms-scroll text-sm text-slate-200">{children}</div>
      </div>
    </div>
  );
}

export function JoinRoomModal({
  onClose,
  onJoin,
  busy,
  error,
  defaultCode = '',
}: {
  onClose: () => void;
  onJoin: (code: string) => void;
  busy: boolean;
  error: string | null;
  defaultCode?: string;
}) {
  const [code, setCode] = useState(
    defaultCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
  );
  return (
    <ModalFrame title="Join Private Room" onClose={onClose} maxWidth="max-w-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) onJoin(code);
        }}
        className="space-y-4"
      >
        <p className="text-slate-400 text-xs">
          Enter the 6-character room code shared by the match host (2 real players, no bots).
        </p>
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          placeholder="AB12CD"
          autoFocus
          className="w-full px-4 py-3 rounded-sm bg-[#090a0d] border border-white/15 focus:border-orange-500 focus:outline-none text-center font-mono-num font-bold text-2xl tracking-[0.25em] text-white"
        />
        {error && (
          <p className="text-xs text-orange-300 bg-orange-950/50 border border-orange-500/40 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="ms-btn flex-1 py-2.5 rounded-md border border-white/15 text-slate-300 hover:bg-white/8 font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="ms-btn flex-1 py-2.5 rounded-md bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-white font-semibold"
          >
            {busy ? 'Joining...' : 'Join Room'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function LobbyModal({
  room,
  localPlayerId,
  connected = true,
  onLeave,
  onToggleReady,
  onStartMatch,
  onSelectSkin,
  onSelectWeapon,
  error,
}: {
  room: RoomState;
  localPlayerId: string | null;
  connected?: boolean;
  onLeave: () => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onSelectSkin: (skin: SkinId) => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  error: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const me = room.players.find((p) => p.id === localPlayerId);
  const isHost = me?.isHost ?? false;
  const onlinePlayers = room.players.filter((p) => p.connected !== false);
  const onlineCount = onlinePlayers.length;
  const guestsReady = onlinePlayers.every((p) => p.isHost || p.ready);
  const canStart = connected && room.status !== 'countdown' && onlineCount >= 2 && guestsReady;

  const copyCode = () => {
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <ModalFrame title="Multiplayer Lobby" onClose={onLeave} maxWidth="max-w-xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-md bg-white/[0.04] border border-white/10">
          <div>
            <div className="text-[11px] text-slate-400">Room Code</div>
            <div className="font-mono-num text-3xl font-bold tracking-[0.22em] text-orange-400 mt-0.5 leading-none">
              {room.code}
            </div>
          </div>
          <button
            type="button"
            onClick={copyCode}
            className="ms-btn px-3.5 py-2 rounded-md bg-white/8 hover:bg-white/14 border border-white/14 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
        </div>

        {!connected && (
          <div className="px-3 py-2 rounded-md bg-amber-950/60 border border-amber-500/50 text-xs text-amber-200">
            Connection lost — attempting to reconnect to the multiplayer server...
          </div>
        )}

        {room.status === 'countdown' && (
          <div className="py-3 rounded-md bg-orange-500/18 border border-orange-400/55 text-center">
            <span className="font-display font-bold text-xl text-orange-300 font-mono-num tracking-wide">
              Starting in {room.countdown}
            </span>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> Connected Players ({onlineCount}/4 online)
            </span>
            <span>3:00 Duel · Virtual Coords</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {room.players.map((p) => {
              const isOffline = p.connected === false;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between p-3 rounded-lg bg-[#141c2c] border ${
                    isOffline ? 'border-amber-500/50 opacity-75' : 'border-slate-700/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-sm shrink-0"
                      style={{ backgroundColor: SKINS[p.skin]?.primary || '#06b6d4' }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {p.name} {p.id === localPlayerId ? '(You)' : ''}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {p.isHost ? 'Host' : 'Guest'} · {WEAPONS[p.weapon].shortName}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap ${
                      isOffline
                        ? 'text-amber-300'
                        : p.ready || p.isHost
                          ? 'text-emerald-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {isOffline ? 'Offline · Reconnecting…' : p.ready ? 'Ready' : p.isHost ? 'Host' : 'Waiting'}
                  </span>
                </div>
              );
            })}
          </div>
          {onlineCount < 2 && (
            <p className="text-[11px] text-slate-400 mt-2">
              Share the code above with a second real player to begin. No bots are used to fake online players.
            </p>
          )}
        </div>

        {/* Loadout Selector inside lobby */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-700/60">
          <div>
            <div className="text-xs text-slate-400 mb-2">Armor Suit</div>
            <div className="flex gap-2">
              {SKIN_ORDER.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSelectSkin(s)}
                  className={`flex-1 h-9 rounded-md border transition-transform ${
                    me?.skin === s ? 'border-white scale-105' : 'border-slate-700'
                  }`}
                  style={{ backgroundColor: SKINS[s].primary }}
                  title={SKINS[s].name}
                  aria-label={SKINS[s].name}
                />
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-2">Primary Weapon</div>
            <div className="flex flex-wrap gap-1.5">
              {WEAPON_ORDER.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onSelectWeapon(w)}
                  className={`ms-btn flex-1 min-w-[68px] py-2 px-2 rounded-sm text-xs font-semibold border whitespace-nowrap ${
                    me?.weapon === w
                      ? 'bg-orange-500/20 border-orange-500 text-white'
                      : 'bg-white/[0.03] border-white/12 text-slate-400 hover:text-white'
                  }`}
                >
                  {WEAPONS[w].shortName}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 bg-white/[0.03] border border-white/8 rounded-md px-3 py-2 leading-relaxed">
          Each player sees their own device&apos;s live camera feed (never transmitted). Virtual avatars share synchronized game coordinates rather than room-anchored AR.
        </p>

        {error && (
          <p className="text-xs text-orange-300 bg-orange-950/50 border border-orange-500/40 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {isHost && onlineCount >= 2 && !guestsReady && room.status !== 'countdown' && (
          <p className="text-[11px] text-amber-300">
            Waiting for all connected guests to tap Mark Ready before starting.
          </p>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onLeave}
            className="ms-btn px-4 py-2.5 rounded-md border border-white/15 text-slate-300 hover:bg-white/8 font-medium whitespace-nowrap"
          >
            Leave Room
          </button>
          {!isHost && (
            <button
              type="button"
              disabled={!connected}
              onClick={onToggleReady}
              className={`ms-btn flex-1 py-2.5 rounded-md font-semibold whitespace-nowrap disabled:opacity-50 ${
                me?.ready
                  ? 'bg-white/12 text-white border border-white/20'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {me?.ready ? 'Cancel Ready' : 'Mark Ready'}
            </button>
          )}
          {isHost && (
            <button
              type="button"
              onClick={onStartMatch}
              disabled={!canStart}
              className="ms-btn flex-1 py-2.5 rounded-md bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-white font-display font-bold flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              {room.status === 'countdown' ? `Starting (${room.countdown})` : 'Start Match'}
            </button>
          )}
        </div>
      </div>
    </ModalFrame>
  );
}

export function CalibrationModal({
  tracker,
  handState,
  onClose,
  onEnableCamera,
  onDisableCamera,
  onStartCalibration,
  sensitivity,
  onSensitivityChange,
}: {
  tracker: HandTracker;
  handState: HandTrackingState;
  onClose: () => void;
  onEnableCamera: () => void;
  onDisableCamera: () => void;
  onStartCalibration: () => void;
  sensitivity: number;
  onSensitivityChange: (v: number) => void;
}) {
  return (
    <ModalFrame title="Camera Hand Tracking Calibration" onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="text-xs text-slate-300 bg-[#141c2c] border border-slate-700/70 rounded-lg p-3 leading-relaxed">
          Your camera processes hand gestures <strong className="text-cyan-300">locally inside your browser</strong> using MediaPipe. No video or hand images are recorded, stored, or transmitted to any server.
        </div>

        {handState.status === 'off' ? (
          <div className="py-8 text-center space-y-3 rounded-lg bg-[#141c2c] border border-dashed border-slate-700">
            <Camera className="w-10 h-10 text-cyan-400 mx-auto" />
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              Camera permission is requested only when you click Enable Camera below.
            </p>
            <button
              type="button"
              onClick={onEnableCamera}
              className="px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm"
            >
              Enable Camera
            </button>
          </div>
        ) : (
          <CameraPreview
            tracker={tracker}
            state={handState}
            visible={true}
            onHide={() => {}}
            onDisableCamera={onDisableCamera}
            compact={false}
          />
        )}

        {handState.errorMessage && (
          <p className="text-xs text-orange-300 bg-orange-950/50 border border-orange-500/40 rounded-lg px-3 py-2">
            {handState.errorMessage}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
          <div className="p-2.5 rounded-lg bg-[#141c2c] border border-slate-700/60">
            <div className="text-cyan-400 font-semibold">Move Hand</div>
            <div className="text-slate-400 mt-0.5">Steers aim</div>
          </div>
          <div className="p-2.5 rounded-lg bg-[#141c2c] border border-slate-700/60">
            <div className="text-orange-400 font-semibold">Pinch Fingers</div>
            <div className="text-slate-400 mt-0.5">Fires blaster</div>
          </div>
          <div className="p-2.5 rounded-lg bg-[#141c2c] border border-slate-700/60">
            <div className="text-amber-300 font-semibold">Open Palm</div>
            <div className="text-slate-400 mt-0.5">Pauses firing</div>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-slate-300">Gesture Sensitivity</span>
            <span className="font-mono-num text-cyan-400">{sensitivity.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.4}
            max={2.2}
            step={0.05}
            value={sensitivity}
            onChange={(e) => onSensitivityChange(Number(e.target.value))}
            className="ms-slider"
          />
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onStartCalibration}
            disabled={handState.status !== 'active' || handState.calibrating}
            className="flex-1 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-sm"
          >
            {handState.calibrating
              ? `Calibrating (${handState.calibrationCountdown})`
              : handState.calibrated
                ? 'Recalibrate Center'
                : 'Start 3s Calibration'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800 text-sm font-medium"
          >
            Done
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function SettingsModal({
  settings,
  motionState,
  onChange,
  onClose,
  onOpenPrivacy,
  onEnableMotion,
  onDisableMotion,
  onCalibrateMotion,
  onResetAim,
}: {
  settings: SettingsState;
  motionState: MotionSensorState;
  onChange: (patch: Partial<SettingsState>) => void;
  onClose: () => void;
  onOpenPrivacy: () => void;
  onEnableMotion: () => void;
  onDisableMotion: () => void;
  onCalibrateMotion: () => void;
  onResetAim: () => void;
}) {
  const motionBlocked =
    motionState.status === 'denied' ||
    motionState.status === 'unavailable' ||
    motionState.status === 'no_signal';
  const statusLabel: Record<MotionSensorState['status'], string> = {
    desktop: 'Desktop (Mouse Aim)',
    idle: 'Ready (Permission not requested)',
    requesting: 'Requesting permission…',
    active: `Connected · ${motionState.orientation === 'landscape' ? 'Landscape' : 'Portrait'}${motionState.source === 'motion_rate' ? ' (Rate)' : ''}`,
    denied: 'Permission denied / blocked',
    unavailable: 'Sensors unavailable',
    no_signal: 'Waiting for sensor signal…',
  };
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <ModalFrame title="Settings" onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <ToggleRow
            label="Touch Controls"
            checked={settings.touchControls}
            onChange={(v) => onChange({ touchControls: v })}
          />
          <ToggleRow
            label="Left-Handed Layout"
            checked={settings.leftHanded}
            onChange={(v) => onChange({ leftHanded: v })}
          />
          <ToggleRow
            label="Screen Shake"
            checked={settings.screenShakeEnabled}
            onChange={(v) => onChange({ screenShakeEnabled: v })}
          />
          <ToggleRow
            label="Vibration / Haptics"
            checked={settings.hapticsEnabled}
            onChange={(v) => onChange({ hapticsEnabled: v })}
          />
          <ToggleRow
            label="Reduced Motion"
            checked={settings.reducedMotion}
            onChange={(v) => onChange({ reducedMotion: v })}
          />
          <ToggleRow
            label="FPS Counter"
            checked={settings.showFps}
            onChange={(v) => onChange({ showFps: v })}
          />
        </div>

        {/* Motion Aiming (DeviceOrientation / DeviceMotion) */}
        <div className="space-y-3 pt-3 border-t border-slate-700/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">Mobile Motion Aiming</span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                motionState.status === 'active'
                  ? 'bg-emerald-950/60 border-emerald-400/50 text-emerald-300'
                  : motionBlocked
                    ? 'bg-amber-950/60 border-amber-400/50 text-amber-300'
                    : motionState.status === 'desktop'
                      ? 'bg-slate-800 border-slate-600 text-slate-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {statusLabel[motionState.status]}
            </span>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Uses phone orientation sensors for <strong className="text-slate-200">rotational aiming only</strong> (not physical room position tracking). On desktop, mouse aiming is used automatically.
          </p>

          {motionState.message && (
            <p className="text-[11px] text-slate-300 bg-[#141c2c] border border-slate-700/70 rounded-lg px-3 py-2">
              {motionState.message}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {motionState.status !== 'desktop' && !motionState.enabled && (
              <button
                type="button"
                onClick={onEnableMotion}
                disabled={motionState.status === 'unavailable' || motionState.status === 'requesting'}
                className="flex-1 min-w-[160px] py-2 px-3 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-45 text-white text-xs font-bold"
              >
                {motionState.status === 'requesting' ? 'Requesting…' : 'Enable Motion Controls'}
              </button>
            )}
            {motionState.enabled && (
              <button
                type="button"
                onClick={onDisableMotion}
                className="flex-1 min-w-[140px] py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold"
              >
                Disable Motion
              </button>
            )}
            <button
              type="button"
              onClick={onCalibrateMotion}
              disabled={motionState.status !== 'active'}
              className="ms-btn py-2 px-3 rounded-sm bg-orange-500/20 hover:bg-orange-500/30 disabled:opacity-40 border border-orange-400/60 text-orange-200 text-xs font-semibold"
            >
              Calibrate Center
            </button>
            <button
              type="button"
              onClick={onResetAim}
              className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold"
            >
              Reset Aim
            </button>
          </div>

          {motionBlocked && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-950/35 border border-amber-500/40 text-[11px] text-amber-200">
              <span>Sensors unavailable or blocked. Touch controls work normally.</span>
              <button
                type="button"
                onClick={() => onChange({ aimMode: 'touch', touchControls: true })}
                className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold whitespace-nowrap"
              >
                Use Touch Controls
              </button>
            </div>
          )}

          <div>
            <div className="text-[11px] text-slate-400 mb-1.5">Aim Mode</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'motion', label: 'Motion Only' },
                  { id: 'touch', label: 'Touch Only' },
                  { id: 'hybrid', label: 'Hybrid' },
                ] as Array<{ id: AimMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChange({ aimMode: m.id })}
                  className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    settings.aimMode === m.id
                      ? 'bg-orange-500/25 border-orange-400 text-white'
                      : 'bg-[#141c2c] border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Horizontal Sensitivity</span>
                <span className="font-mono-num text-orange-400">{settings.motionSensX.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={3.0}
                step={0.05}
                value={settings.motionSensX}
                onChange={(e) => onChange({ motionSensX: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Vertical Sensitivity</span>
                <span className="font-mono-num text-orange-400">{settings.motionSensY.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={3.0}
                step={0.05}
                value={settings.motionSensY}
                onChange={(e) => onChange({ motionSensY: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Motion Smoothing</span>
                <span className="font-mono-num text-orange-400">{Math.round(settings.motionSmoothing * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.9}
                step={0.05}
                value={settings.motionSmoothing}
                onChange={(e) => onChange({ motionSmoothing: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Dead Zone</span>
                <span className="font-mono-num text-orange-400">{settings.motionDeadzone.toFixed(2)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={3.0}
                step={0.05}
                value={settings.motionDeadzone}
                onChange={(e) => onChange({ motionDeadzone: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-white/10">

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Sound Volume</span>
                <span className="font-mono-num text-orange-400">{Math.round(settings.soundVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.soundVolume}
                onChange={(e) => onChange({ soundVolume: Number(e.target.value), soundEnabled: Number(e.target.value) > 0 })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Music Volume</span>
                <span className="font-mono-num text-orange-400">{Math.round(settings.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                onChange={(e) => onChange({ musicVolume: Number(e.target.value), musicEnabled: Number(e.target.value) > 0 })}
                className="ms-slider"
              />
            </div>
          </div>
        </div>

            <div className="space-y-3 pt-2 border-t border-slate-700/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Virtual Opponents & Distance</span>
                <span className="font-mono-num text-xs text-orange-400">{settings.targetDistance}m</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Fictional training robots and player avatars spawn in <strong className="text-slate-200">virtual game coordinates</strong> over the live camera feed. Full room-anchored AR spatial tracking is not active, and no face or person detection is used.
              </p>
              <input
                type="range"
                min={5}
                max={22}
                step={1}
                value={settings.targetDistance}
                onChange={(e) => onChange({ targetDistance: Number(e.target.value) })}
                className="ms-slider"
              />
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'Close (6m)', val: 6 },
                  { label: 'Mid (10m)', val: 10 },
                  { label: 'Far (16m)', val: 16 },
                ].map((preset) => (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => onChange({ targetDistance: preset.val })}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                      settings.targetDistance === preset.val
                        ? 'bg-orange-500/25 border-orange-400 text-white'
                        : 'bg-[#141c2c] border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-700/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">First-Person Weapon Framing</span>
            <button
              type="button"
              onClick={() => onChange({ weaponOffsetX: 0, weaponOffsetY: 0, weaponScale: 1, weaponFov: 52 })}
              className="text-[11px] text-orange-400 hover:text-orange-300 underline"
            >
              Reset
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Horizontal</span>
                <span className="font-mono-num text-orange-400">
                  {settings.weaponOffsetX > 0 ? '+' : ''}
                  {Math.round(settings.weaponOffsetX * 100)}
                </span>
              </div>
              <input
                type="range"
                min={-0.12}
                max={0.12}
                step={0.01}
                value={settings.weaponOffsetX}
                onChange={(e) => onChange({ weaponOffsetX: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Vertical</span>
                <span className="font-mono-num text-orange-400">
                  {settings.weaponOffsetY > 0 ? '+' : ''}
                  {Math.round(settings.weaponOffsetY * 100)}
                </span>
              </div>
              <input
                type="range"
                min={-0.1}
                max={0.1}
                step={0.01}
                value={settings.weaponOffsetY}
                onChange={(e) => onChange({ weaponOffsetY: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Scale</span>
                <span className="font-mono-num text-orange-400">
                  {Math.round(settings.weaponScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.25}
                step={0.02}
                value={settings.weaponScale}
                onChange={(e) => onChange({ weaponScale: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Weapon FOV</span>
                <span className="font-mono-num text-orange-400">
                  {Math.round(settings.weaponFov)}°
                </span>
              </div>
              <input
                type="range"
                min={40}
                max={70}
                step={1}
                value={settings.weaponFov}
                onChange={(e) => onChange({ weaponFov: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-700/60">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">Touch HUD Controls</span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  hudScale: 1,
                  hudOpacity: 0.88,
                  hudLayout: {
                    joystick: { x: 0, y: 0 },
                    sprint: { x: 0, y: 0 },
                    fire: { x: 0, y: 0 },
                    ads: { x: 0, y: 0 },
                    reload: { x: 0, y: 0 },
                    weapon: { x: 0, y: 0 },
                  },
                })
              }
              className="text-[11px] text-orange-400 hover:text-orange-300 underline"
            >
              Reset Layout
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Button Size</span>
                <span className="font-mono-num text-orange-400">
                  {Math.round(settings.hudScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.3}
                step={0.05}
                value={settings.hudScale}
                onChange={(e) => onChange({ hudScale: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Button Opacity</span>
                <span className="font-mono-num text-orange-400">
                  {Math.round(settings.hudOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.35}
                max={1}
                step={0.05}
                value={settings.hudOpacity}
                onChange={(e) => onChange({ hudOpacity: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-white/10">
          <div className="text-xs font-semibold text-white mb-2">Graphics Quality</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'LOW', note: 'Older phones' },
                { id: 'MEDIUM', note: 'Balanced' },
                { id: 'HIGH', note: 'Capable devices' },
              ] as Array<{ id: GraphicsQuality; note: string }>
            ).map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => onChange({ graphicsQuality: q.id })}
                className={`ms-btn py-2 px-2 rounded-md border text-center ${
                  settings.graphicsQuality === q.id
                    ? 'bg-orange-500/20 border-orange-400 text-white'
                    : 'bg-white/[0.03] border-white/12 text-slate-400 hover:text-white'
                }`}
              >
                <div className="text-xs font-bold tracking-wide">{q.id}</div>
                <div className="text-[10px] opacity-75 mt-0.5">{q.note}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="text-xs text-slate-300 hover:text-orange-300 underline"
            >
              Toggle Fullscreen
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="text-xs text-slate-300 hover:text-orange-300 underline"
            >
              Privacy Info
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ms-btn px-5 py-2 rounded-md bg-orange-500 hover:bg-orange-400 text-white font-semibold text-xs"
          >
            Save & Close
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`ms-btn px-3 py-2.5 rounded-sm border text-left flex items-center justify-between gap-2 text-xs font-medium ${
        checked
          ? 'bg-orange-500/15 border-orange-500/60 text-white'
          : 'bg-white/[0.03] border-white/12 text-slate-400'
      }`}
    >
      <span className="truncate">{label}</span>
      <span className={checked ? 'text-orange-400 font-bold font-mono-num' : 'text-slate-500 font-mono-num'}>
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

export function HowToPlayModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalFrame title="How to Play" onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-4 text-xs sm:text-sm leading-relaxed">
        <div>
          <h3 className="font-display font-bold text-orange-400 mb-1.5">Live Camera AR View</h3>
          <ul className="space-y-1 text-slate-300 list-disc pl-5">
            <li>Your device&apos;s rear camera (or webcam on desktop) stays fullscreen behind transparent 3D targets and your first-person energy rifle.</li>
            <li>Virtual training robots and multiplayer avatars live in game coordinates — no room scanning or person detection is used.</li>
          </ul>
        </div>
        <div>
          <h3 className="font-display font-bold text-white mb-1.5">Desktop Controls</h3>
          <ul className="space-y-1 text-slate-300 list-disc pl-5">
            <li><strong>W A S D</strong> to move · <strong>Shift</strong> to sprint · <strong>R</strong> to reload</li>
            <li><strong>Mouse</strong> to aim (click canvas to lock cursor)</li>
            <li><strong>Left Click</strong> to fire · <strong>Right Click</strong> for ADS · <strong>1 – 5</strong> or <strong>Q</strong> to switch · <strong>I</strong> to inspect · <strong>Esc</strong> to pause</li>
          </ul>
        </div>
        <div>
          <h3 className="font-display font-bold text-white mb-1.5">Mobile Motion & Touch Controls</h3>
          <ul className="space-y-1 text-slate-300 list-disc pl-5">
            <li>Tap <strong>Enable Motion Controls</strong> to use phone orientation for rotational aiming.</li>
            <li>Use <strong>Center</strong> to calibrate your neutral holding angle, or switch between Motion Only, Touch Only, and Hybrid in Settings.</li>
            <li>Left joystick moves, right side swipes to aim, and buttons support simultaneous multitouch. Use <strong>Edit HUD</strong> to reposition controls.</li>
          </ul>
        </div>
        <div>
          <h3 className="font-display font-bold text-white mb-1.5">Match Rules</h3>
          <p className="text-slate-300">
            Start with 100 health in a 3-minute match. Land hits on virtual opponents to score points, eliminate them for bonus score, and respawn quickly after falling.
          </p>
        </div>
      </div>
    </ModalFrame>
  );
}

export function PrivacyModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalFrame title="Privacy & Security" onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
        <div className="flex items-start gap-3 p-3 rounded-md bg-white/[0.04] border border-white/12">
          <Shield className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
          <p>
            <strong className="text-white">Your camera never leaves your device.</strong> Live video is rendered strictly as a local background layer and is never recorded, uploaded, stored, or transmitted to any server or player.
          </p>
        </div>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Camera access is requested only after you start a match and stops immediately when you tap Exit Game.</li>
          <li>Only virtual gameplay coordinates (position, aim angle, weapon shots) are sent to the multiplayer room server.</li>
          <li>Player names are sanitized and hit events, health, and fire rates are validated server-side.</li>
          <li>Settings and loadout preferences are stored locally via <code>localStorage</code>.</li>
          <li>No face recognition or real-person detection is ever used.</li>
        </ul>
      </div>
    </ModalFrame>
  );
}

export function ArmoryModal({
  profile,
  onSelectSkin,
  onSelectWeapon,
  onSelectWeaponSkin,
  onUnlockWeapon,
  onClaimDaily,
  onClose,
}: {
  profile: PlayerProfile;
  onSelectSkin: (skin: SkinId) => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onSelectWeaponSkin: (weaponSkin: WeaponSkinId) => void;
  onUnlockWeapon: (weapon: WeaponId) => void;
  onClaimDaily: () => void;
  onClose: () => void;
}) {
  const dailyAvailable = canClaimDailyReward(profile);

  return (
    <ModalFrame title="Armory & Rewards" onClose={onClose} maxWidth="max-w-xl">
      <div className="space-y-5">
        <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#141c2c] border border-slate-700/70">
          <div>
            <div className="text-xs text-slate-400">Armory Credits</div>
            <div className="font-display text-2xl font-bold text-orange-400 font-mono-num">
              {profile.coins} CR
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!dailyAvailable}
              onClick={onClaimDaily}
              className="px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:bg-slate-700 disabled:text-slate-400 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Gift className="w-4 h-4" />
              {dailyAvailable ? 'Claim +100 CR' : 'Claimed Today'}
            </button>
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-400 mb-2">Operative Armor Suits</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {SKIN_ORDER.map((s) => {
              const def = SKINS[s];
              const selected = profile.skin === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSelectSkin(s)}
                  className={`ms-btn p-3 rounded-sm border text-left ${
                    selected
                      ? 'bg-orange-500/15 border-orange-500/75'
                      : 'bg-white/[0.03] border-white/12 hover:border-white/25'
                  }`}
                >
                  <div className="flex gap-1.5 mb-2">
                    <span className="w-5 h-5 rounded-xs" style={{ backgroundColor: def.primary }} />
                    <span className="w-5 h-5 rounded-xs" style={{ backgroundColor: def.accent }} />
                  </div>
                  <div className="text-xs font-semibold text-white truncate">{def.name}</div>
                  <div className="text-[11px] text-slate-400">{selected ? 'Equipped' : 'Select'}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-400 mb-2">Primary Weapons (5)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {WEAPON_ORDER.map((w) => {
              const def = WEAPONS[w];
              const unlocked = profile.unlockedWeapons.includes(w) || def.unlockCost === 0;
              const selected = profile.weapon === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => (unlocked ? onSelectWeapon(w) : onUnlockWeapon(w))}
                  className={`ms-btn p-3 rounded-sm border text-left ${
                    selected
                      ? 'bg-orange-500/15 border-orange-500/75'
                      : unlocked
                        ? 'bg-white/[0.03] border-white/12 hover:border-white/25'
                        : 'bg-white/[0.02] border-amber-500/30 hover:border-amber-400/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-white">{def.name}</div>
                    {!unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono-num font-bold text-amber-300">
                        <Lock className="w-3 h-3" />
                        {def.unlockCost} CR
                      </span>
                    ) : (
                      <span className={`text-[10px] font-semibold ${selected ? 'text-orange-400' : 'text-slate-400'}`}>
                        {selected ? 'Equipped' : 'Equip'}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{def.category}</div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{def.description}</div>
                  <div className="mt-2 text-[11px] font-mono-num text-orange-400">
                    DMG {def.damage} · MAG {def.magSize} · {Math.round(60000 / def.fireRateMs)} RPM
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-400 mb-2">Weapon Finish (PBR Skins · 7)</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {WEAPON_SKIN_ORDER.map((ws) => {
              const sdef = WEAPON_SKINS[ws];
              const selected = profile.weaponSkin === ws;
              return (
                <button
                  key={ws}
                  type="button"
                  onClick={() => onSelectWeaponSkin(ws)}
                  className={`ms-btn p-2.5 rounded-sm border text-left ${
                    selected
                      ? 'bg-orange-500/15 border-orange-500/75'
                      : 'bg-white/[0.03] border-white/12 hover:border-white/25'
                  }`}
                >
                  <div className="flex gap-1 mb-1.5">
                    <span className="w-4 h-4 rounded-xs border border-white/20" style={{ backgroundColor: sdef.swatchPrimary }} />
                    <span className="w-4 h-4 rounded-xs border border-white/20" style={{ backgroundColor: sdef.swatchSecondary }} />
                    <span className="w-2 h-4 rounded-xs" style={{ backgroundColor: sdef.accent }} />
                  </div>
                  <div className="text-xs font-semibold text-white truncate">{sdef.name}</div>
                  <div className="text-[10px] text-slate-400 truncate">{sdef.finishLabel}</div>
                </button>
              );
            })}
          </div>
        </div>

      </div>
    </ModalFrame>
  );
}

export function PauseModal({
  motionState,
  targetDistance,
  graphicsQuality,
  mpDebug,
  onTargetDistanceChange,
  onQualityChange,
  onResume,
  onRestart,
  onCalibrateMotion,
  onResetAim,
  onEditHud,
  onSettings,
  onExit,
}: {
  motionState?: MotionSensorState;
  targetDistance?: number;
  graphicsQuality?: GraphicsQuality;
  mpDebug?: MultiplayerDebugInfo;
  onTargetDistanceChange?: (d: number) => void;
  onQualityChange?: (q: GraphicsQuality) => void;
  onResume: () => void;
  onRestart?: () => void;
  onCalibrateMotion?: () => void;
  onResetAim?: () => void;
  onEditHud?: () => void;
  onSettings: () => void;
  onExit: () => void;
}) {
  return (
    <ModalFrame title="Match Paused" onClose={onResume} maxWidth="max-w-xs">
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onResume}
          className="ms-btn w-full py-2.5 rounded-md bg-orange-500 hover:bg-orange-400 text-white font-display font-bold tracking-wide"
        >
          Resume Match
        </button>

        {onRestart && (
          <button
            type="button"
            onClick={onRestart}
            className="ms-btn w-full py-2 rounded-md bg-white/8 hover:bg-white/14 border border-white/15 text-slate-100 font-medium text-xs flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restart 3:00 Practice
          </button>
        )}

        {graphicsQuality && onQualityChange && (
          <div className="px-3 py-2 rounded-md bg-white/[0.03] border border-white/10">
            <div className="text-[11px] text-slate-400 mb-1.5">Graphics Preset</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['LOW', 'MEDIUM', 'HIGH'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onQualityChange(q)}
                  className={`ms-btn py-1.5 rounded-sm text-[11px] font-bold border ${
                    graphicsQuality === q
                      ? 'bg-orange-500/24 border-orange-400 text-white'
                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {typeof targetDistance === 'number' && onTargetDistanceChange && (
          <div className="px-3 py-2 rounded-md bg-white/[0.03] border border-white/10">
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-300">Target Distance</span>
              <span className="font-mono-num text-orange-400">{targetDistance}m</span>
            </div>
            <input
              type="range"
              min={5}
              max={22}
              step={1}
              value={targetDistance}
              onChange={(e) => onTargetDistanceChange(Number(e.target.value))}
              className="ms-slider"
            />
          </div>
        )}

        {onCalibrateMotion && motionState?.status === 'active' && (
          <button
            type="button"
            onClick={onCalibrateMotion}
            className="ms-btn w-full py-2 rounded-md bg-white/6 hover:bg-white/12 border border-white/14 text-white font-medium text-xs"
          >
            Calibrate Center
          </button>
        )}
        {onResetAim && (
          <button
            type="button"
            onClick={onResetAim}
            className="ms-btn w-full py-2 rounded-md bg-white/6 hover:bg-white/12 border border-white/14 text-slate-200 font-medium text-xs"
          >
            Reset Aim
          </button>
        )}
        {onEditHud && (
          <button
            type="button"
            onClick={onEditHud}
            className="ms-btn w-full py-2 rounded-md bg-white/6 hover:bg-white/12 border border-orange-400/40 text-orange-200 font-medium text-xs"
          >
            Edit HUD Layout
          </button>
        )}
        <button
          type="button"
          onClick={onSettings}
          className="ms-btn w-full py-2 rounded-md bg-white/6 hover:bg-white/12 border border-white/14 text-white font-medium text-xs"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={onExit}
          className="ms-btn w-full py-2 rounded-md border border-red-500/40 text-red-300 hover:bg-red-950/45 font-medium text-xs"
        >
          Exit to Home
        </button>
        {mpDebug && (
          <div className="pt-1">
            <MultiplayerDebugPanel info={mpDebug} />
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

export function ResultsModal({
  rows,
  isPractice,
  onPlayAgain,
  onHome,
}: {
  rows: MatchResultRow[];
  isPractice: boolean;
  onPlayAgain: () => void;
  onHome: () => void;
}) {
  const sorted = [...rows].sort((a, b) => b.score - a.score || b.eliminations - a.eliminations);
  const localIndex = Math.max(0, sorted.findIndex((r) => r.isLocal));
  const localRow = sorted.find((r) => r.isLocal) || sorted[0];
  const localWon = isPractice || sorted[0]?.isLocal;
  const practiceRank = (() => {
    const s = localRow?.score ?? 0;
    if (s >= 1800) return 'S';
    if (s >= 1100) return 'A';
    if (s >= 550) return 'B';
    return 'C';
  })();

  return (
    <ModalFrame
      title={isPractice ? 'Victory · Practice Complete' : localWon ? 'Victory' : 'Defeat'}
      onClose={onHome}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div
          className={`text-center py-4 px-4 rounded-sm border ${
            localWon
              ? 'bg-orange-500/[0.08] border-orange-500/45'
              : 'bg-red-500/[0.07] border-red-500/40'
          }`}
        >
          <Trophy
            className={`w-9 h-9 mx-auto mb-1.5 ${
              localWon ? 'text-orange-400' : 'text-slate-400'
            }`}
          />
          <div className="font-display font-bold text-2xl sm:text-3xl text-white tracking-wide">
            {isPractice
              ? `Victory · ${localRow?.score ?? 0} Pts`
              : localWon
                ? '1st Place Victory'
                : `Finished #${localIndex + 1}`}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {isPractice
              ? `3-minute virtual target session · Rank ${practiceRank}`
              : 'Final match standings'}
          </div>
        </div>

        {isPractice && localRow && (
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-sm bg-white/[0.04] border border-white/10 py-2.5 px-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Elims</div>
              <div className="font-display font-bold text-xl text-white font-mono-num">
                {localRow.eliminations}
              </div>
            </div>
            <div className="rounded-sm bg-white/[0.04] border border-white/10 py-2.5 px-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Headshots</div>
              <div className="font-display font-bold text-xl text-sky-300 font-mono-num">
                {localRow.headshots ?? 0}
              </div>
            </div>
            <div className="rounded-sm bg-white/[0.04] border border-white/10 py-2.5 px-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Accuracy</div>
              <div className="font-display font-bold text-xl text-orange-300 font-mono-num">
                {localRow.accuracy}%
              </div>
            </div>
            <div className="rounded-sm bg-white/[0.04] border border-white/10 py-2.5 px-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Streak</div>
              <div className="font-display font-bold text-xl text-emerald-300 font-mono-num">
                {localRow.bestStreak ?? 0}
              </div>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Operative</th>
                <th className="py-2 pr-2 text-right">Score</th>
                <th className="py-2 pr-2 text-right">Elims</th>
                <th className="py-2 text-right">Accuracy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {sorted.map((r, i) => (
                <tr key={r.id} className={r.isLocal ? 'text-white font-semibold' : 'text-slate-300'}>
                  <td className="py-2.5 pr-2 font-mono-num">{i + 1}</td>
                  <td className="py-2.5 pr-2 flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: SKINS[r.skin]?.primary || '#f97316' }}
                    />
                    <span className="truncate max-w-[140px]">{r.name}</span>
                  </td>
                  <td className="py-2.5 pr-2 text-right font-mono-num text-orange-300">{r.score}</td>
                  <td className="py-2.5 pr-2 text-right font-mono-num">{r.eliminations}</td>
                  <td className="py-2.5 text-right font-mono-num">{r.accuracy}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={onHome}
            className="ms-btn flex-1 py-2.5 rounded-md border border-white/15 text-slate-200 hover:bg-white/8 font-medium"
          >
            Home
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="ms-btn flex-1 py-2.5 rounded-md bg-orange-500 hover:bg-orange-400 text-white font-semibold flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            {isPractice ? 'Restart Practice' : 'Return to Lobby'}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
