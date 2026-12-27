import {
  PLAYER_MAX_HEALTH,
  createRoomManager,
  createSocketRateLimiter,
  validateAvatar,
  validateSkin,
  validateUsername,
  validateWeapon,
  validateWeaponSkin,
} from './rooms.js';
import {
  MATCH_DURATION_SEC,
  handlePlayerFire,
  handlePlayerMove,
  startCountdown,
} from './match.js';

/**
 * Attaches modular room-based, server-authoritative Socket.IO multiplayer
 * handlers composed from `server/rooms.js` and `server/match.js`.
 * Transmits lightweight virtual game state only (never camera images or video).
 */
export function attachMultiplayer(io) {
  const roomManager = createRoomManager();
  const controlLimiter = createSocketRateLimiter(24, 2000);

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      if (!controlLimiter.allow(socket.id)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Too many requests. Please slow down.' });
        return;
      }
      try {
        const data = payload && typeof payload === 'object' ? payload : {};
        const res = roomManager.createRoom({
          socket,
          name: data.name,
          avatar: data.avatar,
          skin: data.skin,
          weapon: data.weapon,
          weaponSkin: data.weaponSkin,
          matchDurationSec: MATCH_DURATION_SEC,
        });
        if (!res.ok) {
          if (typeof ack === 'function') ack({ ok: false, error: res.error });
          return;
        }
        const state = roomManager.serializeRoom(res.room);
        if (typeof ack === 'function') {
          ack({ ok: true, room: state, playerId: res.player.id, reconnectToken: res.reconnectToken });
        }
        io.to(res.room.code).emit('room:state', state);
      } catch {
        if (typeof ack === 'function') ack({ ok: false, error: 'Failed to create room.' });
      }
    });

    socket.on('room:join', (payload, ack) => {
      if (!controlLimiter.allow(socket.id)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Too many requests. Please slow down.' });
        return;
      }
      try {
        const data = payload && typeof payload === 'object' ? payload : {};
        const res = roomManager.joinRoom({
          socket,
          code: data.code,
          name: data.name,
          avatar: data.avatar,
          skin: data.skin,
          weapon: data.weapon,
          weaponSkin: data.weaponSkin,
        });
        if (!res.ok) {
          if (typeof ack === 'function') ack({ ok: false, error: res.error });
          return;
        }
        const state = roomManager.serializeRoom(res.room);
        if (typeof ack === 'function') {
          ack({ ok: true, room: state, playerId: res.player.id, reconnectToken: res.reconnectToken });
        }
        io.to(res.room.code).emit('room:state', state);
      } catch {
        if (typeof ack === 'function') ack({ ok: false, error: 'Could not join room.' });
      }
    });

    socket.on('room:rejoin', (payload, ack) => {
      if (!controlLimiter.allow(socket.id)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Too many requests. Please slow down.' });
        return;
      }
      try {
        const data = payload && typeof payload === 'object' ? payload : {};
        const res = roomManager.rejoinRoom({
          socket,
          code: data.code,
          reconnectToken: data.reconnectToken,
        });
        if (!res.ok) {
          if (typeof ack === 'function') ack({ ok: false, error: res.error });
          return;
        }
        const state = roomManager.serializeRoom(res.room);
        if (typeof ack === 'function') ack({ ok: true, room: state, playerId: res.player.id });
        io.to(res.room.code).emit('player:reconnected', { id: res.player.id, name: res.player.name });
        io.to(res.room.code).emit('room:state', state);
      } catch {
        if (typeof ack === 'function') ack({ ok: false, error: 'Failed to rejoin room.' });
      }
    });

    socket.on('room:leave', () => {
      const found = roomManager.findPlayerBySocket(socket.id);
      if (found) {
        socket.leave(found.room.code);
        roomManager.removePlayerPermanently(io, found.room, found.player.id);
      }
    });

    socket.on('player:profile', (payload) => {
      if (!controlLimiter.allow(socket.id)) return;
      const found = roomManager.findPlayerBySocket(socket.id);
      if (!found) return;
      const { room, player } = found;
      const data = payload && typeof payload === 'object' ? payload : {};
      if (typeof data.name === 'string') {
        const validated = validateUsername(data.name);
        if (validated.ok) player.name = validated.name;
      }
      if (data.avatar !== undefined) player.avatar = validateAvatar(data.avatar);
      if (data.skin !== undefined) player.skin = validateSkin(data.skin);
      if (data.weapon !== undefined) player.weapon = validateWeapon(data.weapon);
      if (data.weaponSkin !== undefined) player.weaponSkin = validateWeaponSkin(data.weaponSkin);
      if (typeof data.ready === 'boolean') player.ready = data.ready;
      room.lastActivityAt = Date.now();
      io.to(room.code).emit('room:state', roomManager.serializeRoom(room));
    });

    socket.on('room:return_lobby', () => {
      if (!controlLimiter.allow(socket.id)) return;
      const found = roomManager.findPlayerBySocket(socket.id);
      if (!found || found.room.hostId !== found.player.id) return;
      const { room } = found;
      if (room.tickInterval) {
        clearInterval(room.tickInterval);
        room.tickInterval = undefined;
      }
      if (room.countdownInterval) {
        clearInterval(room.countdownInterval);
        room.countdownInterval = undefined;
      }
      room.status = 'lobby';
      room.countdown = 0;
      room.timeRemaining = room.matchDuration;
      room.winnerId = null;
      room.lastActivityAt = Date.now();
      room.players.forEach((p) => {
        p.ready = p.id === room.hostId;
        p.health = PLAYER_MAX_HEALTH;
        p.alive = true;
      });
      io.to(room.code).emit('room:state', roomManager.serializeRoom(room));
    });

    socket.on('match:start', (_payload, ack) => {
      if (!controlLimiter.allow(socket.id)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Too many requests.' });
        return;
      }
      const found = roomManager.findPlayerBySocket(socket.id);
      if (!found) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const res = startCountdown(io, roomManager, found.room, found.player.id);
      if (typeof ack === 'function') ack(res);
    });

    socket.on('player:state', (payload) => {
      const found = roomManager.findPlayerBySocket(socket.id);
      if (!found) return;
      handlePlayerMove(socket, found.room, found.player, payload);
    });

    socket.on('player:fire', (payload) => {
      const found = roomManager.findPlayerBySocket(socket.id);
      if (!found) return;
      handlePlayerFire(io, found.room, found.player, payload);
    });

    socket.on('mp:ping', (sentAt, ack) => {
      if (typeof ack === 'function') {
        ack({ serverTime: Date.now(), echo: typeof sentAt === 'number' ? sentAt : 0 });
      }
    });

    socket.on('disconnect', () => {
      controlLimiter.clear(socket.id);
      roomManager.scheduleSoftDisconnect(io, socket.id);
    });
  });

  return {
    getStats: roomManager.getStats,
  };
}
