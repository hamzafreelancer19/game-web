import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  LogOut,
  Play,
  Radio,
  Share2,
  Shield,
  Terminal,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AVATAR_ORDER, AVATARS, SKIN_ORDER, SKINS, WEAPONS } from '../config.ts';
import type {
  AvatarId,
  MultiplayerConnectionStatus,
  MultiplayerDebugInfo,
  RoomPlayer,
  RoomState,
  SkinId,
} from '../types.ts';

interface MultiplayerDebugPanelProps {
  info: MultiplayerDebugInfo;
  defaultOpen?: boolean;
}

function statusBadgeStyle(status: MultiplayerConnectionStatus): string {
  switch (status) {
    case 'CONNECTED':
    case 'PLAYER JOINED':
    case 'READY':
    case 'MATCH IN PROGRESS':
      return 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300';
    case 'CONNECTING':
    case 'WAITING FOR PLAYER':
      return 'border-amber-500/50 bg-amber-950/50 text-amber-300';
    case 'CONNECTION LOST':
    case 'SERVER UNAVAILABLE':
      return 'border-red-500/50 bg-red-950/50 text-red-300';
    default:
      return 'border-white/15 bg-white/[0.04] text-zinc-400';
  }
}

export const MultiplayerDebugPanel: React.FC<MultiplayerDebugPanelProps> = ({
  info,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const lastEventTime = info.lastSyncAt
    ? new Date(info.lastSyncAt).toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';

  return (
    <div className="rounded-sm bg-[#090b0f]/95 border border-white/12 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-zinc-300 hover:bg-white/[0.04]"
      >
        <span className="flex items-center gap-1.5 uppercase tracking-wider font-mono-num">
          <Terminal className="w-3.5 h-3.5 text-orange-400" />
          Network Debug Panel
        </span>
        <span className="flex items-center gap-2 text-[10px] text-zinc-400">
          {info.pingMs !== null ? `${info.pingMs} ms` : info.status}
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {open && (
        <div className="px-3 pb-3 pt-1.5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono-num">
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500">Status</span>
            <span className="text-zinc-100 text-right">{info.status}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500">Socket ID</span>
            <span className="text-cyan-300 truncate max-w-[170px]" title={info.socketId || 'None'}>
              {info.socketId || 'not connected'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500">Room Code</span>
            <span className="text-orange-400">{info.roomCode || '—'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-zinc-500">Connected Players</span>
            <span className="text-zinc-100">{info.connectedPlayers} / 2</span>
          </div>
          <div className="flex justify-between gap-2 sm:col-span-2">
            <span className="text-zinc-500 shrink-0">Server URL</span>
            <span className="text-zinc-300 truncate text-right" title={info.serverUrl}>
              {info.serverUrl}
            </span>
          </div>
          <div className="flex justify-between gap-2 sm:col-span-2">
            <span className="text-zinc-500 shrink-0">Last Sync Event</span>
            <span className="text-emerald-300 truncate text-right">
              {info.lastSyncEvent} ({lastEventTime})
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

interface MultiplayerLobbyProps {
  room: RoomState;
  localPlayerId: string;
  debugInfo: MultiplayerDebugInfo;
  error: string | null;
  busy?: boolean;
  onSelectAvatar: (avatar: AvatarId) => void;
  onSelectSkin: (skin: SkinId) => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onClose?: () => void;
  onNotify: (msg: string) => void;
}

const PlayerSlotCard: React.FC<{
  slotLabel: string;
  archetypeLabel: string;
  player: RoomPlayer | null;
  isLocal: boolean;
  onSelectAvatar: (avatar: AvatarId) => void;
  onSelectSkin: (skin: SkinId) => void;
}> = ({ slotLabel, archetypeLabel, player, isLocal, onSelectAvatar, onSelectSkin }) => {
  if (!player) {
    return (
      <div className="p-4 rounded-sm border border-dashed border-white/20 bg-white/[0.02] flex flex-col justify-between min-h-[172px]">
        <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500 font-mono-num">
          <span>{slotLabel}</span>
          <span>{archetypeLabel}</span>
        </div>
        <div className="py-5 text-center space-y-2">
          <Users className="w-7 h-7 text-zinc-600 mx-auto" />
          <div className="font-display font-bold uppercase tracking-[0.12em] text-sm text-amber-300">
            WAITING FOR PLAYER
          </div>
          <p className="text-[11px] text-zinc-400 leading-snug max-w-[200px] mx-auto">
            Share the 6-character code so a real player on another phone or browser can join.
          </p>
        </div>
        <div className="text-[10px] text-center text-zinc-500 uppercase tracking-wider">
          No bots used as fake players
        </div>
      </div>
    );
  }

  const skin = SKINS[player.skin] || SKINS.cobalt;
  const avatarDef = AVATARS[player.avatar] || AVATARS.male_vanguard;
  const weapon = WEAPONS[player.weapon] || WEAPONS.pulse;
  const online = player.connected !== false;

  return (
    <div
      className={`p-4 rounded-sm border flex flex-col justify-between min-h-[192px] ${
        isLocal
          ? 'bg-[#141821] border-orange-500/55'
          : 'bg-[#11151d] border-white/14'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-mono-num">
          <span className={player.isHost ? 'text-orange-400 font-bold' : 'text-cyan-400 font-bold'}>
            {slotLabel}
          </span>
          <span className="text-zinc-500">· {avatarDef.callsign}</span>
        </div>
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs text-[10px] font-semibold border ${
            online
              ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
              : 'border-red-500/40 bg-red-950/50 text-red-300'
          }`}
        >
          {online ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
          {online ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      <div className="py-2 space-y-2">
        <div className="flex items-center gap-2.5">
          <span
            className="w-8 h-8 rounded-xs border border-white/25 shrink-0 flex items-center justify-center font-display font-bold text-xs text-white"
            style={{ backgroundColor: skin.primary }}
            aria-hidden="true"
          >
            {avatarDef.presentation === 'female' ? 'F' : 'M'}
          </span>
          <div className="min-w-0">
            <div className="font-display font-bold text-lg text-white truncate leading-none">
              {player.name}
              {isLocal && <span className="ml-1.5 text-[10px] font-sans font-semibold text-orange-400">(YOU)</span>}
            </div>
            <div className="text-[11px] text-zinc-400 mt-1 truncate">
              {avatarDef.name} · {skin.name} · {weapon.shortName}
            </div>
          </div>
        </div>

        {isLocal && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 w-11 shrink-0">Avatar</span>
              <div className="grid grid-cols-2 gap-1.5 flex-1">
                {AVATAR_ORDER.map((id) => {
                  const a = AVATARS[id];
                  const active = id === player.avatar;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectAvatar(id)}
                      className={`px-2 py-1 rounded-xs border text-[10px] font-semibold tracking-wide transition-colors ${
                        active
                          ? 'bg-orange-500/24 border-orange-400 text-white'
                          : 'bg-white/[0.03] border-white/15 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {a.callsign} ({a.presentation === 'female' ? 'F' : 'M'})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 w-11 shrink-0">Outfit</span>
              <div className="flex items-center gap-1.5">
                {SKIN_ORDER.map((id) => {
                  const s = SKINS[id];
                  const active = id === player.skin;
                  return (
                    <button
                      key={id}
                      type="button"
                      title={s.name}
                      onClick={() => onSelectSkin(id)}
                      className={`w-5 h-5 rounded-xs border transition-transform ${
                        active ? 'border-white scale-110' : 'border-white/20 opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: s.primary }}
                      aria-label={`Select ${s.name} outfit`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
        <span className="text-zinc-400">{player.isHost ? 'Room Host' : 'Guest Player'}</span>
        <span
          className={`font-semibold uppercase tracking-wider font-mono-num ${
            player.isHost || player.ready ? 'text-emerald-400' : 'text-amber-300'
          }`}
        >
          {player.isHost ? 'Host Ready' : player.ready ? 'READY' : 'Not Ready'}
        </span>
      </div>
    </div>
  );
};

export const MultiplayerLobby: React.FC<MultiplayerLobbyProps> = ({
  room,
  localPlayerId,
  debugInfo,
  error,
  busy = false,
  onSelectAvatar,
  onSelectSkin,
  onToggleReady,
  onStartMatch,
  onLeaveRoom,
  onClose,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);

  const hostPlayer = room.players.find((p) => p.isHost) || room.players[0] || null;
  const guestPlayer = room.players.find((p) => p.id !== hostPlayer?.id) || null;
  const localPlayer = room.players.find((p) => p.id === localPlayerId) || null;
  const isHost = Boolean(localPlayer?.isHost);
  const onlinePlayers = room.players.filter((p) => p.connected !== false);
  const hasTwoOnline = onlinePlayers.length >= 2;
  const guestReady = Boolean(guestPlayer?.ready && guestPlayer.connected !== false);
  const canStart = isHost && hasTwoOnline && guestReady && room.status === 'lobby';

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      onNotify(`Copied room code ${room.code}.`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify(`Room code: ${room.code}`);
    }
  };

  const handleShareInvite = async () => {
    const shareUrl = `${window.location.origin}/?room=${room.code}`;
    const text = `Join my MOTION STRIKE AR 1v1 room! Code: ${room.code}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'MOTION STRIKE AR', text, url: shareUrl });
        return;
      }
    } catch {
      // User dismissed share sheet; fall through to silent copy option only if unsupported
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} — ${shareUrl}`);
      onNotify('Room invitation copied to clipboard.');
    } catch {
      onNotify(text);
    }
  };

  return (
    <div className="ms-backdrop-in fixed inset-0 z-40 flex items-center justify-center bg-black/82 p-3 sm:p-4 overflow-y-auto">
      <div className="ms-modal-in w-full max-w-2xl rounded-sm bg-[#0d1016]/96 border border-white/14 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#12161f] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-orange-400 shrink-0" />
              <h2 className="font-display font-bold uppercase tracking-[0.1em] text-base sm:text-lg text-white leading-none">
                Private 1v1 Waiting Lobby
              </h2>
            </div>
            <p className="text-[11px] text-zinc-400 mt-1">
              Each phone uses its own local camera feed — only virtual positions, aim, shots, and scores sync.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-2 py-1 rounded-xs border text-[10px] font-bold uppercase tracking-wider font-mono-num whitespace-nowrap ${statusBadgeStyle(
                debugInfo.status
              )}`}
            >
              {debugInfo.status}
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xs text-zinc-400 hover:text-white hover:bg-white/10"
                aria-label="Minimize waiting lobby"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Room Code Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-sm bg-[#080a0e] border border-orange-500/35">
            <div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-mono-num">
                Room Code
              </div>
              <div className="font-mono-num font-bold text-2xl sm:text-3xl tracking-[0.26em] text-orange-400 leading-tight mt-0.5">
                {room.code}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="ms-btn px-3 py-2 rounded-sm bg-white/10 hover:bg-white/16 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Code'}
              </button>
              <button
                type="button"
                onClick={handleShareInvite}
                className="ms-btn px-3 py-2 rounded-sm bg-orange-500/18 hover:bg-orange-500/28 border border-orange-500/45 text-xs font-semibold text-orange-200 flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share Invite
              </button>
            </div>
          </div>

          {/* Synchronized Countdown Banner */}
          {room.status === 'countdown' && (
            <div className="py-2.5 px-4 rounded-sm bg-orange-500/20 border border-orange-500/60 text-center font-display font-bold uppercase tracking-[0.14em] text-lg text-orange-200">
              Match Starting In {room.countdown}
            </div>
          )}

          {/* Host & Guest Player Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <PlayerSlotCard
              slotLabel="Player 1 · Host"
              archetypeLabel="Operator"
              player={hostPlayer}
              isLocal={Boolean(hostPlayer && hostPlayer.id === localPlayerId)}
              onSelectAvatar={onSelectAvatar}
              onSelectSkin={onSelectSkin}
            />
            <PlayerSlotCard
              slotLabel="Player 2 · Guest"
              archetypeLabel="Operator"
              player={guestPlayer}
              isLocal={Boolean(guestPlayer && guestPlayer.id === localPlayerId)}
              onSelectAvatar={onSelectAvatar}
              onSelectSkin={onSelectSkin}
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-sm bg-red-950/60 border border-red-500/45 text-xs text-red-200">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onLeaveRoom}
              className="ms-btn px-3.5 py-2.5 rounded-sm border border-white/15 hover:border-red-400/50 text-xs font-semibold text-zinc-300 hover:text-red-200 flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Room
            </button>

            <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
              {!isHost && (
                <button
                  type="button"
                  onClick={onToggleReady}
                  className={`ms-btn px-4 py-2.5 rounded-sm text-xs font-display font-bold uppercase tracking-[0.1em] flex items-center justify-center gap-1.5 ${
                    localPlayer?.ready
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-white/10 hover:bg-white/18 border border-white/20 text-white'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  {localPlayer?.ready ? 'Ready — Tap to Cancel' : 'Mark Ready'}
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  disabled={!canStart || busy}
                  onClick={onStartMatch}
                  className="ms-btn px-5 py-2.5 rounded-sm bg-orange-500 hover:bg-orange-400 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:border disabled:border-white/10 text-white font-display font-bold uppercase tracking-[0.1em] text-sm flex items-center justify-center gap-1.5"
                >
                  <Play className="w-4 h-4" />
                  {room.status === 'countdown'
                    ? `Starting (${room.countdown})...`
                    : !hasTwoOnline
                      ? 'Waiting for Player 2'
                      : !guestReady
                        ? 'Waiting for Guest Ready'
                        : 'Start Match'}
                </button>
              )}
            </div>
          </div>

          {/* Truthful Deployment Context */}
          <div className="flex items-start gap-2 text-[11px] text-zinc-400 bg-white/[0.025] border border-white/8 rounded-sm px-3 py-2 leading-snug">
            <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
            <span>
              {debugInfo.usingExternalServer ? (
                <>Connected via external multiplayer backend (<span className="font-mono-num text-zinc-300">{debugInfo.serverUrl}</span>). </>
              ) : (
                <>Connected to integrated local/same-origin backend. </>
              )}
              Remote players render as human-proportioned procedural operator rigs (GLB-ready; no photorealistic GLB files bundled).
            </span>
          </div>

          {/* Collapsible Debug Panel */}
          <MultiplayerDebugPanel info={debugInfo} />
        </div>
      </div>
    </div>
  );
};
