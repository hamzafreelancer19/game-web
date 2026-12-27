import { io, type Socket } from 'socket.io-client';
import type {
  AvatarId,
  MultiplayerConnectionStatus,
  MultiplayerDebugInfo,
  RoomState,
  ShotEvent,
  SkinId,
  Vec3,
  WeaponId,
  WeaponSkinId,
} from '../types.ts';

export interface MultiplayerHandlers {
  onConnect: (socketId: string) => void;
  onDisconnect: (reason: string) => void;
  onConnectionError: (message: string) => void;
  onReconnected?: (room: RoomState, playerId: string) => void;
  onRoomState: (room: RoomState) => void;
  onMatchStarted: (room: RoomState) => void;
  onMatchEnded: (room: RoomState) => void;
  onPlayerMoved: (data: {
    id: string;
    pos: Vec3;
    yaw: number;
    pitch: number;
    weapon: WeaponId;
    seq?: number;
  }) => void;
  onPlayerShot: (shot: ShotEvent) => void;
  onScoreUpdate: (data: {
    shooterId: string;
    shooterScore: number;
    shooterEliminations: number;
    shooterHits: number;
    shooterShots: number;
    targetId: string;
    targetHealth: number;
    targetAlive: boolean;
    targetDeaths: number;
    respawnSec: number;
  }) => void;
  onPlayerRespawned: (data: { id: string; pos: Vec3; yaw: number; health: number }) => void;
  onPlayerLeft: (data: { id: string; name?: string }) => void;
  onPlayerDisconnected?: (data: { id: string; name?: string }) => void;
  onPlayerReconnected?: (data: { id: string; name?: string }) => void;
  onTimer: (data: { timeRemaining: number }) => void;
  onDebugChange?: (info: MultiplayerDebugInfo) => void;
}

function makeShotId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function resolveMultiplayerServerUrl(): { url: string | undefined; displayUrl: string; isExternal: boolean } {
  const configured = ((import.meta.env.VITE_MULTIPLAYER_SERVER_URL as string | undefined) || '').trim().replace(/\/+$/, '');
  if (configured) {
    return { url: configured, displayUrl: configured, isExternal: true };
  }
  const sameOrigin = typeof window !== 'undefined' ? window.location.origin : 'same-origin';
  return { url: undefined, displayUrl: `${sameOrigin} (same-origin)`, isExternal: false };
}

export function deriveRoomStatus(
  socketConnected: boolean,
  hasError: boolean,
  wasConnected: boolean,
  room: RoomState | null
): MultiplayerConnectionStatus {
  if (!socketConnected) {
    if (wasConnected) return 'CONNECTION LOST';
    if (hasError) return 'SERVER UNAVAILABLE';
    return 'DISCONNECTED';
  }
  if (!room) return 'CONNECTED';
  if (room.status === 'playing' || room.status === 'countdown') return 'MATCH IN PROGRESS';
  const onlinePlayers = room.players.filter((p) => p.connected !== false);
  if (onlinePlayers.length < 2) return 'WAITING FOR PLAYER';
  const allReady = onlinePlayers.every((p) => p.isHost || p.ready);
  return allReady ? 'READY' : 'PLAYER JOINED';
}

export class MultiplayerClient {
  private socket: Socket | null = null;
  private handlers: MultiplayerHandlers;
  public playerId: string | null = null;
  public socketId: string | null = null;
  public connected = false;
  // Session token kept strictly in JS memory (never localStorage) for safe auto-rejoin
  private activeRoomCode: string | null = null;
  private reconnectToken: string | null = null;
  private latestRoom: RoomState | null = null;
  private hasConnectionError = false;
  private everConnected = false;
  private status: MultiplayerConnectionStatus = 'DISCONNECTED';
  private lastSyncEvent = 'none';
  private lastSyncAt: number | null = null;
  private pingMs: number | null = null;
  private moveSeq = 0;
  private pingTimer: number | null = null;
  private serverMeta = resolveMultiplayerServerUrl();

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
  }

  public getDebugInfo(): MultiplayerDebugInfo {
    const onlineCount = this.latestRoom
      ? this.latestRoom.players.filter((p) => p.connected !== false).length
      : this.connected
        ? 1
        : 0;
    return {
      status: this.status,
      socketId: this.connected ? this.socketId : null,
      playerId: this.playerId,
      roomCode: this.activeRoomCode || this.latestRoom?.code || null,
      connectedPlayers: this.latestRoom ? onlineCount : 0,
      serverUrl: this.serverMeta.displayUrl,
      lastSyncEvent: this.lastSyncEvent,
      lastSyncAt: this.lastSyncAt,
      pingMs: this.connected ? this.pingMs : null,
      usingExternalServer: this.serverMeta.isExternal,
    };
  }

  private emitDebug(eventName?: string, overrideStatus?: MultiplayerConnectionStatus): void {
    if (eventName) {
      this.lastSyncEvent = eventName;
      this.lastSyncAt = Date.now();
    }
    this.status =
      overrideStatus ??
      deriveRoomStatus(this.connected, this.hasConnectionError, this.everConnected, this.latestRoom);
    this.handlers.onDebugChange?.(this.getDebugInfo());
  }

  private startPingLoop(): void {
    if (this.pingTimer !== null) return;
    const runPing = () => {
      if (!this.socket || !this.connected) return;
      const sent = Date.now();
      this.socket.timeout(4000).emit('mp:ping', sent, (err: unknown) => {
        if (!err && this.connected) {
          this.pingMs = Math.max(1, Date.now() - sent);
          this.emitDebug();
        }
      });
    };
    runPing();
    this.pingTimer = window.setInterval(runPing, 5000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.pingMs = null;
  }

  public connect(): Promise<boolean> {
    if (this.socket && this.connected) return Promise.resolve(true);

    this.serverMeta = resolveMultiplayerServerUrl();
    this.emitDebug('connect:attempt', 'CONNECTING');

    return new Promise((resolve) => {
      if (this.socket) {
        this.socket.removeAllListeners();
        this.socket.disconnect();
      }

      const socket = io(this.serverMeta.url, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 8,
        reconnectionDelay: 900,
        reconnectionDelayMax: 4000,
        timeout: 6000,
      });
      this.socket = socket;

      let settled = false;
      const done = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      socket.on('connect', () => {
        this.connected = true;
        this.everConnected = true;
        this.hasConnectionError = false;
        this.socketId = socket.id || null;
        if (!this.playerId) {
          this.playerId = socket.id || null;
        }
        this.startPingLoop();

        if (this.activeRoomCode && this.reconnectToken) {
          this.emitDebug('room:rejoin:attempt', 'CONNECTING');
          socket
            .timeout(5000)
            .emit(
              'room:rejoin',
              { code: this.activeRoomCode, reconnectToken: this.reconnectToken },
              (err: unknown, res: { ok?: boolean; room?: RoomState; playerId?: string }) => {
                if (!err && res?.ok && res.room && res.playerId) {
                  this.playerId = res.playerId;
                  this.latestRoom = res.room;
                  this.emitDebug('room:rejoin:ok');
                  this.handlers.onReconnected?.(res.room, res.playerId);
                  this.handlers.onRoomState(res.room);
                } else {
                  this.activeRoomCode = null;
                  this.reconnectToken = null;
                  this.latestRoom = null;
                  this.emitDebug('room:rejoin:expired', 'CONNECTED');
                  this.handlers.onConnectionError(
                    'Lost room session while reconnecting. Please rejoin or create a new room.'
                  );
                }
              }
            );
        } else {
          this.emitDebug('socket:connect', 'CONNECTED');
          this.handlers.onConnect(socket.id || '');
        }
        done(true);
      });

      socket.on('connect_error', () => {
        this.connected = false;
        this.socketId = null;
        this.hasConnectionError = true;
        this.stopPingLoop();
        const status = this.everConnected ? 'CONNECTION LOST' : 'SERVER UNAVAILABLE';
        this.emitDebug('socket:connect_error', status);
        this.handlers.onConnectionError(
          this.serverMeta.isExternal
            ? `Multiplayer server unavailable (${this.serverMeta.displayUrl}). Check server deployment or play Practice Mode offline.`
            : 'Multiplayer server is unavailable on this host. Configure VITE_MULTIPLAYER_SERVER_URL for internet multiplayer, or play Practice Mode offline.'
        );
        done(false);
      });

      socket.on('disconnect', (reason) => {
        this.connected = false;
        this.socketId = null;
        this.stopPingLoop();
        this.emitDebug(`socket:disconnect (${reason})`, 'CONNECTION LOST');
        this.handlers.onDisconnect(reason);
      });

      socket.on('room:state', (room: RoomState) => {
        this.latestRoom = room;
        this.emitDebug(`room:state (${room.status}, ${room.players.length}p)`);
        this.handlers.onRoomState(room);
      });
      socket.on('match:started', (room: RoomState) => {
        this.latestRoom = room;
        this.moveSeq = 0;
        this.emitDebug('match:started', 'MATCH IN PROGRESS');
        this.handlers.onMatchStarted(room);
      });
      socket.on('match:ended', (room: RoomState) => {
        this.latestRoom = room;
        this.emitDebug('match:ended');
        this.handlers.onMatchEnded(room);
      });
      socket.on('player:moved', (data) => {
        this.lastSyncEvent = 'player:moved';
        this.lastSyncAt = Date.now();
        this.handlers.onPlayerMoved(data);
      });
      socket.on('player:shot', (shot) => {
        this.emitDebug('player:shot');
        this.handlers.onPlayerShot(shot);
      });
      socket.on('room:score_update', (data) => {
        this.emitDebug('room:score_update');
        this.handlers.onScoreUpdate(data);
      });
      socket.on('player:respawned', (data) => {
        this.emitDebug('player:respawned');
        this.handlers.onPlayerRespawned(data);
      });
      socket.on('player:left', (data) => {
        this.emitDebug(`player:left (${data.name || data.id})`);
        this.handlers.onPlayerLeft(data);
      });
      socket.on('player:disconnected', (data) => {
        this.emitDebug(`player:disconnected (${data.name || data.id})`);
        this.handlers.onPlayerDisconnected?.(data);
      });
      socket.on('player:reconnected', (data) => {
        this.emitDebug(`player:reconnected (${data.name || data.id})`);
        this.handlers.onPlayerReconnected?.(data);
      });
      socket.on('room:timer', (data) => {
        this.handlers.onTimer(data);
      });
    });
  }

  public async createRoom(
    name: string,
    skin: SkinId,
    weapon: WeaponId,
    avatar: AvatarId = 'male_vanguard',
    weaponSkin: WeaponSkinId = 'black_steel'
  ): Promise<{ ok: boolean; room?: RoomState; playerId?: string; error?: string }> {
    const ok = await this.connect();
    if (!ok || !this.socket) {
      return {
        ok: false,
        error: 'Multiplayer server is unavailable. Configure VITE_MULTIPLAYER_SERVER_URL or try Practice Mode offline.',
      };
    }
    return new Promise((resolve) => {
      this.socket!
        .timeout(6000)
        .emit(
          'room:create',
          { name, avatar, skin, weapon, weaponSkin },
          (
            err: unknown,
            res: { ok: boolean; room?: RoomState; playerId?: string; reconnectToken?: string; error?: string }
          ) => {
            if (err) {
              resolve({ ok: false, error: 'Server timed out while creating room.' });
            } else {
              if (res?.ok && res.room && res.playerId) {
                this.activeRoomCode = res.room.code;
                this.playerId = res.playerId;
                this.reconnectToken = res.reconnectToken || null;
                this.latestRoom = res.room;
                this.emitDebug(`room:create (${res.room.code})`);
              }
              resolve(res || { ok: false, error: 'Unknown error.' });
            }
          }
        );
    });
  }

  public async joinRoom(
    code: string,
    name: string,
    skin: SkinId,
    weapon: WeaponId,
    avatar: AvatarId = 'male_vanguard',
    weaponSkin: WeaponSkinId = 'black_steel'
  ): Promise<{ ok: boolean; room?: RoomState; playerId?: string; error?: string }> {
    const cleaned = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      return { ok: false, error: 'Enter a valid 6-character room code.' };
    }
    const ok = await this.connect();
    if (!ok || !this.socket) {
      return {
        ok: false,
        error: 'Multiplayer server is unavailable. Configure VITE_MULTIPLAYER_SERVER_URL or try Practice Mode offline.',
      };
    }
    return new Promise((resolve) => {
      this.socket!
        .timeout(6000)
        .emit(
          'room:join',
          { code: cleaned, name, avatar, skin, weapon, weaponSkin },
          (
            err: unknown,
            res: { ok: boolean; room?: RoomState; playerId?: string; reconnectToken?: string; error?: string }
          ) => {
            if (err) {
              resolve({ ok: false, error: 'Server timed out while joining room.' });
            } else {
              if (res?.ok && res.room && res.playerId) {
                this.activeRoomCode = res.room.code;
                this.playerId = res.playerId;
                this.reconnectToken = res.reconnectToken || null;
                this.latestRoom = res.room;
                this.emitDebug(`room:join (${res.room.code})`);
              }
              resolve(res || { ok: false, error: 'Could not join room.' });
            }
          }
        );
    });
  }

  public leaveRoom(): void {
    this.activeRoomCode = null;
    this.reconnectToken = null;
    this.latestRoom = null;
    this.socket?.emit('room:leave');
    this.emitDebug('room:leave');
  }

  public updateProfile(patch: {
    name?: string;
    avatar?: AvatarId;
    skin?: SkinId;
    weapon?: WeaponId;
    weaponSkin?: WeaponSkinId;
    ready?: boolean;
  }): void {
    if (!this.socket || !this.connected) return;
    this.socket.emit('player:profile', patch);
    this.emitDebug('player:profile');
  }

  public returnToLobby(): void {
    this.socket?.emit('room:return_lobby');
    this.emitDebug('room:return_lobby');
  }

  public startMatch(): Promise<{ ok: boolean; error?: string }> {
    if (!this.socket || !this.connected) {
      return Promise.resolve({ ok: false, error: 'Not connected to multiplayer server.' });
    }
    return new Promise((resolve) => {
      this.socket!.timeout(5000).emit('match:start', {}, (err: unknown, res: { ok: boolean; error?: string }) => {
        if (err) resolve({ ok: false, error: 'Start request timed out.' });
        else resolve(res || { ok: false, error: 'Could not start match.' });
      });
    });
  }

  // Strictly sends lightweight virtual game state only (never camera images or video)
  public sendState(pos: Vec3, yaw: number, pitch: number, weapon: WeaponId): void {
    if (!this.socket || !this.connected) return;
    this.moveSeq += 1;
    this.socket.emit('player:state', {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw,
      pitch,
      weapon,
      seq: this.moveSeq,
    });
  }

  public sendFire(weapon: WeaponId, origin: Vec3, dir: Vec3): void {
    if (!this.socket || !this.connected) return;
    this.socket.emit('player:fire', {
      shotId: makeShotId(),
      weapon,
      origin,
      dir,
    });
  }

  public dispose(): void {
    this.stopPingLoop();
    this.activeRoomCode = null;
    this.reconnectToken = null;
    this.latestRoom = null;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.connected = false;
    this.socketId = null;
    this.status = 'DISCONNECTED';
  }
}
