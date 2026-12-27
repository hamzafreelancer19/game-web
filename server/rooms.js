import crypto from 'crypto';

// Authoritative room & player defaults (strictly 2-device human multiplayer; zero bots)
export const MAX_ROOM_PLAYERS = 2;
export const MIN_START_PLAYERS = 2;
export const PLAYER_MAX_HEALTH = 100;
export const RECONNECT_GRACE_MS = 25000;
export const ABANDONED_ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export const SHARED_SPAWNS = [
  { x: 0, y: 0, z: 6.0, yaw: 0 }, // Host faces -Z toward guest
  { x: 0, y: 0, z: -6.0, yaw: Math.PI }, // Guest faces +Z toward host
];

export const WEAPON_ORDER = ['pulse', 'desert_eagle', 'woodpecker', 'ump', 'm40'];
export const WEAPON_SKIN_ORDER = [
  'black_steel',
  'gold_elite',
  'dragon',
  'desert_camo',
  'carbon_fiber',
  'arctic',
  'crimson',
];
export const SKIN_ORDER = ['cobalt', 'amber', 'crimson', 'emerald'];
export const AVATAR_ORDER = ['male_vanguard', 'female_specter'];

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Strips markup/control characters and normalizes player usernames.
 */
export function sanitizeName(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>"'`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
}

/**
 * Validates username before allowing room creation/join/update.
 */
export function validateUsername(raw) {
  const name = sanitizeName(raw);
  if (name.length < 2) {
    return { ok: false, error: 'Username must be at least 2 characters.' };
  }
  return { ok: true, name };
}

export function validateWeapon(w) {
  if (w === 'rapid') return 'ump';
  if (w === 'precision') return 'm40';
  return WEAPON_ORDER.includes(w) ? w : 'pulse';
}

export function validateWeaponSkin(ws) {
  return WEAPON_SKIN_ORDER.includes(ws) ? ws : 'black_steel';
}

export function validateSkin(s) {
  return SKIN_ORDER.includes(s) ? s : 'cobalt';
}

export function validateAvatar(a) {
  return AVATAR_ORDER.includes(a) ? a : 'male_vanguard';
}

export function tokensEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Lightweight per-socket sliding-window rate limiter to protect control events
 * against spam or accidental rapid reconnect loops.
 */
export function createSocketRateLimiter(maxEvents = 24, windowMs = 2000) {
  const buckets = new Map(); // socketId -> number[]

  return {
    allow(socketId) {
      const now = Date.now();
      const cutoff = now - windowMs;
      let timestamps = buckets.get(socketId);
      if (!timestamps) {
        timestamps = [];
        buckets.set(socketId, timestamps);
      }
      while (timestamps.length > 0 && timestamps[0] < cutoff) {
        timestamps.shift();
      }
      if (timestamps.length >= maxEvents) {
        return false;
      }
      timestamps.push(now);
      return true;
    },
    clear(socketId) {
      buckets.delete(socketId);
    },
  };
}

/**
 * Creates the authoritative in-memory room registry and serialization helpers.
 */
export function createRoomManager() {
  const rooms = new Map();
  const socketToRoom = new Map();
  const reconnectTimers = new Map(); // playerId -> NodeJS.Timeout

  function generateRoomCode() {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return `MS${crypto.randomInt(1000, 9999)}`;
  }

  function serializeRoom(room) {
    // Strip private reconnect tokens and server-only maps before broadcasting
    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      maxPlayers: MAX_ROOM_PLAYERS,
      serverTime: Date.now(),
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: validateAvatar(p.avatar),
        skin: p.skin,
        weapon: p.weapon,
        weaponSkin: validateWeaponSkin(p.weaponSkin),
        role: p.isHost ? 'host' : 'guest',
        ready: p.ready,
        isHost: p.isHost,
        connected: p.connected,
        score: p.score,
        eliminations: p.eliminations,
        deaths: p.deaths,
        hits: p.hits,
        shots: p.shots,
        health: p.health,
        maxHealth: p.maxHealth,
        alive: p.alive,
        respawnAt: p.respawnAt,
        pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
        yaw: p.yaw,
        pitch: p.pitch,
      })),
      timeRemaining: Math.ceil(room.timeRemaining),
      matchDuration: room.matchDuration,
      countdown: room.countdown,
      winnerId: room.winnerId,
    };
  }

  function cleanupRoom(code) {
    const room = rooms.get(code);
    if (!room) return;
    if (room.tickInterval) clearInterval(room.tickInterval);
    if (room.countdownInterval) clearInterval(room.countdownInterval);
    for (const p of room.players) {
      const rt = reconnectTimers.get(p.id);
      if (rt) {
        clearTimeout(rt);
        reconnectTimers.delete(p.id);
      }
      if (p.socketId) socketToRoom.delete(p.socketId);
    }
    rooms.delete(code);
  }

  function findPlayerBySocket(socketId) {
    const code = socketToRoom.get(socketId);
    if (!code) return null;
    const room = rooms.get(code);
    if (!room) return null;
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return null;
    return { room, player };
  }

  function createPlayerRecord({ socketId, name, avatar, skin, weapon, weaponSkin, isHost, spawnIdx }) {
    const sp = SHARED_SPAWNS[spawnIdx % SHARED_SPAWNS.length];
    const reconnectToken = crypto.randomBytes(16).toString('hex');
    return {
      id: crypto.randomUUID(),
      socketId,
      reconnectToken,
      name,
      avatar: validateAvatar(avatar),
      skin: validateSkin(skin),
      weapon: validateWeapon(weapon),
      weaponSkin: validateWeaponSkin(weaponSkin),
      ready: isHost,
      isHost,
      connected: true,
      score: 0,
      eliminations: 0,
      deaths: 0,
      hits: 0,
      shots: 0,
      health: PLAYER_MAX_HEALTH,
      maxHealth: PLAYER_MAX_HEALTH,
      alive: true,
      respawnAt: 0,
      pos: { x: sp.x, y: sp.y, z: sp.z },
      yaw: sp.yaw,
      pitch: 0,
      lastSeq: 0,
    };
  }

  function createRoom({ socket, name, avatar, skin, weapon, weaponSkin, matchDurationSec }) {
    const existing = findPlayerBySocket(socket.id);
    if (existing) removePlayerPermanently(null, existing.room, existing.player.id);

    const validated = validateUsername(name);
    if (!validated.ok) return { ok: false, error: validated.error };

    const code = generateRoomCode();
    const player = createPlayerRecord({
      socketId: socket.id,
      name: validated.name,
      avatar,
      skin,
      weapon,
      weaponSkin,
      isHost: true,
      spawnIdx: 0,
    });

    const room = {
      code,
      hostId: player.id,
      status: 'lobby',
      players: [player],
      timeRemaining: matchDurationSec,
      matchDuration: matchDurationSec,
      countdown: 0,
      winnerId: null,
      lastFireAt: new Map(),
      lastMoveAt: new Map(),
      processedShotIds: new Set(),
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
    };

    rooms.set(code, room);
    socketToRoom.set(socket.id, code);
    socket.join(code);

    return { ok: true, room, player, reconnectToken: player.reconnectToken };
  }

  function joinRoom({ socket, code, name, avatar, skin, weapon, weaponSkin }) {
    const rawCode = String(code || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);

    if (rawCode.length !== 6) {
      return { ok: false, error: 'Room code must be 6 characters.' };
    }

    const room = rooms.get(rawCode);
    if (!room) {
      return { ok: false, error: 'Room code not found. Check the 6-character code and try again.' };
    }
    if (room.players.length >= MAX_ROOM_PLAYERS) {
      return { ok: false, error: `This room is full (max ${MAX_ROOM_PLAYERS} players).` };
    }
    if (room.status === 'playing' || room.status === 'countdown') {
      return { ok: false, error: 'Match is already in progress. Wait for the next round.' };
    }

    const validated = validateUsername(name);
    if (!validated.ok) return { ok: false, error: validated.error };

    // Prevent confusing identical usernames when both devices are testing side-by-side
    const duplicate = room.players.some(
      (p) => p.name.toLowerCase() === validated.name.toLowerCase()
    );
    const finalName = duplicate ? `${validated.name.slice(0, 15)} #2` : validated.name;

    const existing = findPlayerBySocket(socket.id);
    if (existing) removePlayerPermanently(null, existing.room, existing.player.id);

    const player = createPlayerRecord({
      socketId: socket.id,
      name: finalName,
      avatar,
      skin,
      weapon,
      weaponSkin,
      isHost: false,
      spawnIdx: room.players.length,
    });

    room.players.push(player);
    room.lastActivityAt = Date.now();
    socketToRoom.set(socket.id, rawCode);
    socket.join(rawCode);

    return { ok: true, room, player, reconnectToken: player.reconnectToken };
  }

  function rejoinRoom({ socket, code, reconnectToken }) {
    const rawCode = String(code || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    const token = typeof reconnectToken === 'string' ? reconnectToken : '';
    const room = rooms.get(rawCode);
    if (!room || !token) {
      return { ok: false, error: 'Session expired or room closed.' };
    }
    const player = room.players.find((p) => tokensEqual(p.reconnectToken, token));
    if (!player) {
      return { ok: false, error: 'Could not verify player session.' };
    }

    const rt = reconnectTimers.get(player.id);
    if (rt) {
      clearTimeout(rt);
      reconnectTimers.delete(player.id);
    }
    if (player.socketId && player.socketId !== socket.id) {
      socketToRoom.delete(player.socketId);
    }
    player.socketId = socket.id;
    player.connected = true;
    room.lastActivityAt = Date.now();
    socketToRoom.set(socket.id, rawCode);
    socket.join(rawCode);

    return { ok: true, room, player };
  }

  function removePlayerPermanently(io, room, playerId) {
    const rt = reconnectTimers.get(playerId);
    if (rt) {
      clearTimeout(rt);
      reconnectTimers.delete(playerId);
    }
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const [removed] = room.players.splice(idx, 1);
    if (removed.socketId) socketToRoom.delete(removed.socketId);
    room.lastFireAt.delete(playerId);
    room.lastMoveAt.delete(playerId);
    room.lastActivityAt = Date.now();

    if (room.players.length === 0) {
      cleanupRoom(room.code);
      return;
    }

    // Transfer host privileges cleanly to the remaining connected player
    if (room.hostId === playerId) {
      const nextHost = room.players.find((p) => p.connected) || room.players[0];
      room.hostId = nextHost.id;
      room.players.forEach((p) => {
        p.isHost = p.id === nextHost.id;
      });
    }

    // Cancel countdown if fewer than 2 real connected players remain
    if (
      room.status === 'countdown' &&
      room.players.filter((p) => p.connected).length < MIN_START_PLAYERS
    ) {
      if (room.countdownInterval) {
        clearInterval(room.countdownInterval);
        room.countdownInterval = undefined;
      }
      room.status = 'lobby';
      room.countdown = 0;
    }

    // Pause/return to lobby if opponent leaves mid-match? Keep server state truthful by notifying
    if (io) {
      io.to(room.code).emit('player:left', { id: playerId, name: removed.name });
      io.to(room.code).emit('room:state', serializeRoom(room));
    }
  }

  function scheduleSoftDisconnect(io, socketId) {
    const found = findPlayerBySocket(socketId);
    if (!found) return;
    const { room, player } = found;
    socketToRoom.delete(socketId);
    player.connected = false;
    player.socketId = null;
    room.lastActivityAt = Date.now();

    if (
      room.status === 'countdown' &&
      room.players.filter((p) => p.connected).length < MIN_START_PLAYERS
    ) {
      if (room.countdownInterval) {
        clearInterval(room.countdownInterval);
        room.countdownInterval = undefined;
      }
      room.status = 'lobby';
      room.countdown = 0;
    }

    io.to(room.code).emit('player:disconnected', { id: player.id, name: player.name });
    io.to(room.code).emit('room:state', serializeRoom(room));

    const existingTimer = reconnectTimers.get(player.id);
    if (existingTimer) clearTimeout(existingTimer);
    reconnectTimers.set(
      player.id,
      setTimeout(() => {
        reconnectTimers.delete(player.id);
        const currentRoom = rooms.get(room.code);
        if (!currentRoom) return;
        const currentPlayer = currentRoom.players.find((p) => p.id === player.id);
        if (currentPlayer && !currentPlayer.connected) {
          removePlayerPermanently(io, currentRoom, player.id);
        }
      }, RECONNECT_GRACE_MS)
    );
  }

  // Periodic abandoned room cleanup
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      const allOffline = room.players.every((p) => !p.connected);
      const stale = now - (room.lastActivityAt || room.createdAt) > ABANDONED_ROOM_TTL_MS;
      if (room.players.length === 0 || (allOffline && stale) || (stale && room.status === 'ended')) {
        cleanupRoom(code);
      }
    }
  }, CLEANUP_INTERVAL_MS);
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  return {
    rooms,
    serializeRoom,
    findPlayerBySocket,
    createRoom,
    joinRoom,
    rejoinRoom,
    removePlayerPermanently,
    scheduleSoftDisconnect,
    cleanupRoom,
    getStats: () => ({
      activeRooms: rooms.size,
      playersOnline: socketToRoom.size,
    }),
  };
}
