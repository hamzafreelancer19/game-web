import crypto from 'crypto';
import {
  MIN_START_PLAYERS,
  PLAYER_MAX_HEALTH,
  SHARED_SPAWNS,
  validateWeapon,
} from './rooms.js';

export const MATCH_DURATION_SEC = 180;
export const RESPAWN_DELAY_SEC = 3.5;
export const ARENA_BOUND = 24;

export const WEAPONS = {
  pulse: { damage: 25, fireRateMs: 260, range: 85, scorePerHit: 25 },
  desert_eagle: { damage: 38, fireRateMs: 340, range: 70, scorePerHit: 35 },
  woodpecker: { damage: 44, fireRateMs: 380, range: 105, scorePerHit: 45 },
  ump: { damage: 18, fireRateMs: 120, range: 72, scorePerHit: 20 },
  m40: { damage: 75, fireRateMs: 1150, range: 130, scorePerHit: 65 },
};

function clampFinite(val, min, max, fallback) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

/**
 * Ends an active match, selects winner authoritatively from server scores,
 * and notifies all connected players in the room.
 */
export function endMatch(io, roomManager, room) {
  if (room.tickInterval) {
    clearInterval(room.tickInterval);
    room.tickInterval = undefined;
  }
  room.status = 'ended';
  room.timeRemaining = 0;
  room.lastActivityAt = Date.now();

  let winner = null;
  let tied = false;
  for (const p of room.players) {
    if (!winner) {
      winner = p;
      continue;
    }
    if (p.score > winner.score) {
      winner = p;
      tied = false;
    } else if (p.score === winner.score) {
      if (p.eliminations > winner.eliminations) {
        winner = p;
        tied = false;
      } else if (p.eliminations === winner.eliminations) {
        tied = true;
      }
    }
  }
  room.winnerId = winner && !tied ? winner.id : null;

  const state = roomManager.serializeRoom(room);
  io.to(room.code).emit('room:state', state);
  io.to(room.code).emit('match:ended', state);
}

/**
 * Starts the authoritative 3-minute multiplayer match loop (timer + respawn ticks).
 */
export function startMatchLoop(io, roomManager, room) {
  if (room.tickInterval) clearInterval(room.tickInterval);
  room.status = 'playing';
  room.timeRemaining = room.matchDuration;
  room.winnerId = null;
  room.lastFireAt.clear();
  room.lastMoveAt.clear();
  room.processedShotIds.clear();
  room.lastActivityAt = Date.now();

  room.players.forEach((p, idx) => {
    const sp = SHARED_SPAWNS[idx % SHARED_SPAWNS.length];
    p.pos = { x: sp.x, y: sp.y, z: sp.z };
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.lastSeq = 0;
    p.health = PLAYER_MAX_HEALTH;
    p.maxHealth = PLAYER_MAX_HEALTH;
    p.alive = true;
    p.respawnAt = 0;
    p.score = 0;
    p.eliminations = 0;
    p.deaths = 0;
    p.hits = 0;
    p.shots = 0;
  });

  io.to(room.code).emit('match:started', roomManager.serializeRoom(room));

  const startedAt = Date.now();
  let lastBroadcastSec = Math.ceil(room.matchDuration);

  room.tickInterval = setInterval(() => {
    const now = Date.now();
    const elapsed = (now - startedAt) / 1000;
    room.timeRemaining = Math.max(0, room.matchDuration - elapsed);

    for (let i = 0; i < room.players.length; i++) {
      const p = room.players[i];
      if (!p.alive && p.respawnAt > 0 && now >= p.respawnAt) {
        p.alive = true;
        p.health = PLAYER_MAX_HEALTH;
        p.respawnAt = 0;
        const sp = SHARED_SPAWNS[(i + crypto.randomInt(0, SHARED_SPAWNS.length)) % SHARED_SPAWNS.length];
        p.pos = { x: sp.x, y: sp.y, z: sp.z };
        p.yaw = sp.yaw;
        p.pitch = 0;
        io.to(room.code).emit('player:respawned', {
          id: p.id,
          pos: p.pos,
          yaw: p.yaw,
          health: p.health,
          serverTime: now,
        });
      }
    }

    if (room.timeRemaining <= 0 || room.players.length === 0) {
      endMatch(io, roomManager, room);
      return;
    }

    const sec = Math.ceil(room.timeRemaining);
    if (sec !== lastBroadcastSec) {
      lastBroadcastSec = sec;
      io.to(room.code).emit('room:timer', { timeRemaining: sec, serverTime: now });
    }
  }, 200);
}

/**
 * Initiates a synchronized 3-second countdown if host and 2 ready connected players are present.
 */
export function startCountdown(io, roomManager, room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Only the host can start the match.' };
  }
  const connectedCount = room.players.filter((p) => p.connected).length;
  if (connectedCount < MIN_START_PLAYERS) {
    return {
      ok: false,
      error: 'Waiting for a second real connected player. No bots are used as fake players.',
    };
  }
  const allGuestsReady = room.players.every((p) => p.isHost || p.ready);
  if (!allGuestsReady) {
    return { ok: false, error: 'Waiting for guest player to press Ready.' };
  }
  if (room.status !== 'lobby' && room.status !== 'ended') {
    return { ok: false, error: 'Match already running.' };
  }

  if (room.countdownInterval) clearInterval(room.countdownInterval);
  room.status = 'countdown';
  room.countdown = 3;
  room.lastActivityAt = Date.now();
  io.to(room.code).emit('room:state', roomManager.serializeRoom(room));

  room.countdownInterval = setInterval(() => {
    const onlineNow = room.players.filter((p) => p.connected).length;
    if (onlineNow < MIN_START_PLAYERS) {
      clearInterval(room.countdownInterval);
      room.countdownInterval = undefined;
      room.status = 'lobby';
      room.countdown = 0;
      io.to(room.code).emit('room:state', roomManager.serializeRoom(room));
      return;
    }

    room.countdown -= 1;
    if (room.countdown <= 0) {
      clearInterval(room.countdownInterval);
      room.countdownInterval = undefined;
      startMatchLoop(io, roomManager, room);
    } else {
      io.to(room.code).emit('room:state', roomManager.serializeRoom(room));
    }
  }, 1000);

  return { ok: true };
}

/**
 * Validates and relays a player state update (position, yaw, pitch, weapon, seq).
 * Drops out-of-order packets and enforces arena bounds + anti-teleport guard.
 */
export function handlePlayerMove(socket, room, player, payload) {
  if (room.status !== 'playing' || !player.alive) return;

  const now = Date.now();
  const last = room.lastMoveAt.get(player.id) || 0;
  if (now - last < 22) return; // cap ~45Hz
  room.lastMoveAt.set(player.id, now);
  room.lastActivityAt = now;

  const data = payload && typeof payload === 'object' ? payload : {};
  if (typeof data.seq === 'number' && Number.isFinite(data.seq)) {
    if (data.seq <= player.lastSeq) return; // drop stale/duplicate packet
    player.lastSeq = data.seq;
  }

  const nx = clampFinite(data.x, -ARENA_BOUND, ARENA_BOUND, player.pos.x);
  const ny = clampFinite(data.y, -2, 8, player.pos.y);
  const nz = clampFinite(data.z, -ARENA_BOUND, ARENA_BOUND, player.pos.z);

  const dx = nx - player.pos.x;
  const dz = nz - player.pos.z;
  if (dx * dx + dz * dz < 22) {
    player.pos.x = nx;
    player.pos.y = ny;
    player.pos.z = nz;
  }
  player.yaw = clampFinite(data.yaw, -Math.PI * 16, Math.PI * 16, player.yaw);
  player.pitch = clampFinite(data.pitch, -1.2, 1.2, player.pitch);
  if (data.weapon !== undefined) player.weapon = validateWeapon(data.weapon);

  socket.to(room.code).emit('player:moved', {
    id: player.id,
    pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
    yaw: player.yaw,
    pitch: player.pitch,
    weapon: player.weapon,
    seq: player.lastSeq,
    serverTime: now,
  });
}

/**
 * Validates weapon cooldown, deduplicates shot IDs (prevents duplicate score events),
 * performs server-authoritative ray-vs-opponent hit detection, updates health/score,
 * and broadcasts the verified shot event.
 */
export function handlePlayerFire(io, room, shooter, payload) {
  if (room.status !== 'playing' || !shooter.alive) return;

  const data = payload && typeof payload === 'object' ? payload : {};
  const weaponId = validateWeapon(data.weapon ?? shooter.weapon);
  const weapon = WEAPONS[weaponId];

  // Duplicate shot/score prevention via bounded shot ID set
  const rawShotId =
    typeof data.shotId === 'string'
      ? data.shotId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
      : '';
  const dedupeKey = rawShotId ? `${shooter.id}:${rawShotId}` : '';
  if (dedupeKey) {
    if (room.processedShotIds.has(dedupeKey)) return;
    room.processedShotIds.add(dedupeKey);
    if (room.processedShotIds.size > 1000) {
      const oldest = room.processedShotIds.values().next().value;
      if (oldest) room.processedShotIds.delete(oldest);
    }
  }

  // Server-side firing cooldown enforcement
  const now = Date.now();
  const lastFire = room.lastFireAt.get(shooter.id) || 0;
  if (now - lastFire < weapon.fireRateMs * 0.72) return;
  room.lastFireAt.set(shooter.id, now);
  room.lastActivityAt = now;
  shooter.shots += 1;

  const rawDir = data.dir && typeof data.dir === 'object' ? data.dir : {};
  const rawOrigin = data.origin && typeof data.origin === 'object' ? data.origin : {};
  const origin = {
    x: clampFinite(rawOrigin.x, shooter.pos.x - 1.5, shooter.pos.x + 1.5, shooter.pos.x),
    y: clampFinite(rawOrigin.y, shooter.pos.y - 1.2, shooter.pos.y + 1.8, shooter.pos.y),
    z: clampFinite(rawOrigin.z, shooter.pos.z - 1.5, shooter.pos.z + 1.5, shooter.pos.z),
  };
  const len = Math.hypot(Number(rawDir.x) || 0, Number(rawDir.y) || 0, Number(rawDir.z) || -1) || 1;
  const dir = {
    x: (Number(rawDir.x) || 0) / len,
    y: (Number(rawDir.y) || 0) / len,
    z: (Number(rawDir.z) || -1) / len,
  };

  let closestTarget = null;
  let closestDist = weapon.range;
  let hitPoint = null;
  let isHeadshot = false;

  for (const candidate of room.players) {
    if (candidate.id === shooter.id || !candidate.alive || !candidate.connected) continue;
    const cx = candidate.pos.x;
    const cz = candidate.pos.z;
    const feetY = candidate.pos.y - 1.25;
    const headY = feetY + 1.75;
    const ocx = cx - origin.x;
    const ocy = feetY + 1.0 - origin.y;
    const ocz = cz - origin.z;
    const t = ocx * dir.x + ocy * dir.y + ocz * dir.z;
    if (t <= 0 || t >= closestDist) continue;
    const px = origin.x + dir.x * t;
    const py = origin.y + dir.y * t;
    const pz = origin.z + dir.z * t;
    const horizDistSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
    const withinHeight = py >= feetY - 0.15 && py <= headY + 0.32;
    if (horizDistSq <= 0.72 * 0.72 && withinHeight) {
      closestDist = t;
      closestTarget = candidate;
      hitPoint = { x: px, y: py, z: pz };
      isHeadshot = py >= headY - 0.25;
    }
  }

  let eliminated = false;
  if (closestTarget) {
    const dmg = isHeadshot ? Math.round(weapon.damage * 1.5) : weapon.damage;
    const pts = isHeadshot ? weapon.scorePerHit + 20 : weapon.scorePerHit;
    shooter.hits += 1;
    shooter.score += pts;
    closestTarget.health = Math.max(0, Math.min(PLAYER_MAX_HEALTH, closestTarget.health - dmg));
    if (closestTarget.health <= 0) {
      closestTarget.alive = false;
      closestTarget.deaths += 1;
      closestTarget.respawnAt = now + RESPAWN_DELAY_SEC * 1000;
      shooter.eliminations += 1;
      shooter.score += 50;
      eliminated = true;
    }
  }

  const shotEvt = {
    id: dedupeKey || `${shooter.id}-${now}`,
    playerId: shooter.id,
    weapon: weaponId,
    origin,
    dir,
    hitPoint,
    targetId: closestTarget ? closestTarget.id : null,
    eliminated,
    headshot: isHeadshot,
    ts: now,
  };
  io.to(room.code).emit('player:shot', shotEvt);

  if (closestTarget) {
    io.to(room.code).emit('room:score_update', {
      shooterId: shooter.id,
      shooterScore: shooter.score,
      shooterEliminations: shooter.eliminations,
      shooterHits: shooter.hits,
      shooterShots: shooter.shots,
      targetId: closestTarget.id,
      targetHealth: closestTarget.health,
      targetAlive: closestTarget.alive,
      targetDeaths: closestTarget.deaths,
      respawnSec: eliminated ? RESPAWN_DELAY_SEC : 0,
      serverTime: now,
    });
  }
}
