import type { ArenaBox, ArenaRamp, AvatarDef, AvatarId, SettingsState, SkinDef, SkinId, Vec3, WeaponDef, WeaponId } from './types.ts';

export const MATCH_DURATION_SEC = 180; // 3 minutes
export const RESPAWN_DELAY_SEC = 3.5;
export const MAX_ROOM_PLAYERS = 2;
export const PLAYER_MAX_HEALTH = 100;
export const ARENA_HALF_SIZE = 32; // playable X/Z in [-30, 30]
export const PLAYER_RADIUS = 0.55;
export const PLAYER_HEIGHT = 1.9;
export const GRAVITY = 24;
export const JUMP_VELOCITY = 9.4;
export const MOVE_SPEED = 8.4;

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pulse: {
    id: 'pulse',
    name: 'SR-07 Arc Rifle',
    shortName: 'SR-07',
    damage: 25,
    fireRateMs: 260,
    magSize: 16,
    reloadMs: 1350,
    projectileSpeed: 74,
    spread: 0.008,
    color: '#38bdf8',
    hex: 0x38bdf8,
    range: 85,
    scorePerHit: 25,
    description: 'Tactical energy carbine with balanced stability, ventilated shroud, and rapid reload.',
  },
  rapid: {
    id: 'rapid',
    name: 'VX-9 Vector SMG',
    shortName: 'VX-9',
    damage: 14,
    fireRateMs: 125,
    magSize: 28,
    reloadMs: 1550,
    projectileSpeed: 68,
    spread: 0.022,
    color: '#60a5fa',
    hex: 0x60a5fa,
    range: 70,
    scorePerHit: 15,
    description: 'Compact twin-barrel energy PDW engineered for fast close-quarters engagements.',
  },
  precision: {
    id: 'precision',
    name: 'LR-4 Rail DMR',
    shortName: 'LR-4',
    damage: 45,
    fireRateMs: 620,
    magSize: 8,
    reloadMs: 1700,
    projectileSpeed: 108,
    spread: 0.002,
    color: '#f59e0b',
    hex: 0xf59e0b,
    range: 110,
    scorePerHit: 45,
    description: 'Long-barrel magnetic marksman rifle delivering pinpoint high-velocity strikes.',
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pulse', 'rapid', 'precision'];

export const SKINS: Record<SkinId, SkinDef> = {
  cobalt: {
    id: 'cobalt',
    name: 'Cobalt Street',
    primary: '#2563eb',
    primaryHex: 0x2563eb,
    accent: '#e2e8f0',
    accentHex: 0xe2e8f0,
    armorHex: 0x1e293b,
    unlockNote: 'Starter Outfit',
    unlockedByDefault: true,
  },
  amber: {
    id: 'amber',
    name: 'Desert Ranger',
    primary: '#c2703a',
    primaryHex: 0xc2703a,
    accent: '#d6c3a5',
    accentHex: 0xd6c3a5,
    armorHex: 0x2b2d2f,
    unlockNote: 'Starter Outfit',
    unlockedByDefault: true,
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Jacket',
    primary: '#b91c1c',
    primaryHex: 0xb91c1c,
    accent: '#f59e0b',
    accentHex: 0xf59e0b,
    armorHex: 0x1f242c,
    unlockNote: 'Starter Outfit',
    unlockedByDefault: true,
  },
  emerald: {
    id: 'emerald',
    name: 'Forest Scout',
    primary: '#2d6a4f',
    primaryHex: 0x2d6a4f,
    accent: '#d9a441',
    accentHex: 0xd9a441,
    armorHex: 0x29322c,
    unlockNote: 'Starter Outfit',
    unlockedByDefault: true,
  },
};

export const SKIN_ORDER: SkinId[] = ['cobalt', 'amber', 'crimson', 'emerald'];

export const AVATARS: Record<AvatarId, AvatarDef> = {
  male_vanguard: {
    id: 'male_vanguard',
    name: 'Kai Mercer',
    callsign: 'KAI',
    presentation: 'male',
    role: 'Assault Operator',
    heightMeters: 1.78,
    description: 'Broad-shouldered tactical operator in a dark modern weatherproof jacket, composite chest rig, and matte utility trousers.',
    expectedGlbPath: '/models/avatars/vanguard_male.glb',
  },
  female_specter: {
    id: 'female_specter',
    name: 'Lyra Vance',
    callsign: 'LYRA',
    presentation: 'female',
    role: 'Recon Specialist',
    heightMeters: 1.70,
    description: 'Athletic recon operator in a fitted technical shell jacket, slim plate harness, swept ponytail, and sculpted utility boots.',
    expectedGlbPath: '/models/avatars/specter_female.glb',
  },
};

export const AVATAR_ORDER: AvatarId[] = ['male_vanguard', 'female_specter'];

export const DEFAULT_SETTINGS: SettingsState = {
  cameraEnabled: false,
  showCameraPreview: true,
  handSensitivity: 1.15,
  aimSmoothing: 0.45,
  graphicsQuality: 'HIGH',
  soundEnabled: true,
  soundVolume: 0.65,
  musicEnabled: false,
  musicVolume: 0.25,
  touchControls: typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window),
  leftHanded: false,
  reducedMotion: false,
  showFps: false,
  controlMode: 'hybrid',
  weaponOffsetX: 0,
  weaponOffsetY: 0,
  weaponScale: 1,
  weaponFov: 52,
  screenShakeEnabled: true,
  hapticsEnabled: true,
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
  aimMode:
    typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)
      ? 'hybrid'
      : 'touch',
  motionSensX: 1.15,
  motionSensY: 1.0,
  motionSmoothing: 0.45,
  motionDeadzone: 0.45,
  targetDistance: 10,
};

export const DEFAULT_HUD_LAYOUT = DEFAULT_SETTINGS.hudLayout;

export const SPAWN_POINTS: Vec3[] = [
  { x: -18, y: 0, z: -18 },
  { x: 18, y: 0, z: 18 },
  { x: 18, y: 0, z: -18 },
  { x: -18, y: 0, z: 18 },
];

// Central elevated dais + ramps + symmetric tactical cover walls
export const ARENA_BOXES: ArenaBox[] = [
  // Central elevated combat platform (y: 0 -> 2.0)
  { id: 'center_deck', x: 0, y: 0, z: 0, w: 12, h: 2.0, d: 12, kind: 'platform', accent: 0x06b6d4 },
  // Center low cover blocks on top of deck
  { id: 'center_cover_nw', x: -3.6, y: 2.0, z: -3.6, w: 2.6, h: 1.35, d: 0.85, kind: 'cover', accent: 0xf97316 },
  { id: 'center_cover_se', x: 3.6, y: 2.0, z: 3.6, w: 2.6, h: 1.35, d: 0.85, kind: 'cover', accent: 0xf97316 },

  // Side elevated sniper decks
  { id: 'west_deck', x: -21, y: 0, z: 0, w: 7, h: 1.6, d: 12, kind: 'platform', accent: 0x3b82f6 },
  { id: 'east_deck', x: 21, y: 0, z: 0, w: 7, h: 1.6, d: 12, kind: 'platform', accent: 0x3b82f6 },

  // Tactical L-walls around midfield
  { id: 'wall_n_left', x: -7, y: 0, z: -13.5, w: 6.5, h: 2.6, d: 1.1, kind: 'wall', accent: 0x06b6d4 },
  { id: 'wall_n_right', x: 7, y: 0, z: -13.5, w: 6.5, h: 2.6, d: 1.1, kind: 'wall', accent: 0x06b6d4 },
  { id: 'wall_s_left', x: -7, y: 0, z: 13.5, w: 6.5, h: 2.6, d: 1.1, kind: 'wall', accent: 0x06b6d4 },
  { id: 'wall_s_right', x: 7, y: 0, z: 13.5, w: 6.5, h: 2.6, d: 1.1, kind: 'wall', accent: 0x06b6d4 },

  // Low bunker covers near spawn quadrants
  { id: 'cov_nw_1', x: -13, y: 0, z: -9.5, w: 3.8, h: 1.5, d: 1.0, kind: 'cover', accent: 0xf97316 },
  { id: 'cov_ne_1', x: 13, y: 0, z: -9.5, w: 3.8, h: 1.5, d: 1.0, kind: 'cover', accent: 0xf97316 },
  { id: 'cov_sw_1', x: -13, y: 0, z: 9.5, w: 3.8, h: 1.5, d: 1.0, kind: 'cover', accent: 0xf97316 },
  { id: 'cov_se_1', x: 13, y: 0, z: 9.5, w: 3.8, h: 1.5, d: 1.0, kind: 'cover', accent: 0xf97316 },

  // Structural corner pillars
  { id: 'pil_nw', x: -12, y: 0, z: -21, w: 2.2, h: 5.5, d: 2.2, kind: 'pillar', accent: 0x3b82f6 },
  { id: 'pil_ne', x: 12, y: 0, z: -21, w: 2.2, h: 5.5, d: 2.2, kind: 'pillar', accent: 0x3b82f6 },
  { id: 'pil_sw', x: -12, y: 0, z: 21, w: 2.2, h: 5.5, d: 2.2, kind: 'pillar', accent: 0x3b82f6 },
  { id: 'pil_se', x: 12, y: 0, z: 21, w: 2.2, h: 5.5, d: 2.2, kind: 'pillar', accent: 0x3b82f6 },
];

export const ARENA_RAMPS: ArenaRamp[] = [
  // Ramps up to central platform
  { id: 'ramp_center_n', x: 0, z: -9.0, w: 4.2, l: 6.0, yStart: 0, yEnd: 2.0, dir: 'pz' },
  { id: 'ramp_center_s', x: 0, z: 9.0, w: 4.2, l: 6.0, yStart: 0, yEnd: 2.0, dir: 'nz' },
  { id: 'ramp_center_w', x: -9.0, z: 0, w: 4.2, l: 6.0, yStart: 0, yEnd: 2.0, dir: 'px' },
  { id: 'ramp_center_e', x: 9.0, z: 0, w: 4.2, l: 6.0, yStart: 0, yEnd: 2.0, dir: 'nx' },

  // Ramps up to side elevated decks
  { id: 'ramp_west_n', x: -21, z: -8.5, w: 3.6, l: 5.0, yStart: 0, yEnd: 1.6, dir: 'pz' },
  { id: 'ramp_west_s', x: -21, z: 8.5, w: 3.6, l: 5.0, yStart: 0, yEnd: 1.6, dir: 'nz' },
  { id: 'ramp_east_n', x: 21, z: -8.5, w: 3.6, l: 5.0, yStart: 0, yEnd: 1.6, dir: 'pz' },
  { id: 'ramp_east_s', x: 21, z: 8.5, w: 3.6, l: 5.0, yStart: 0, yEnd: 1.6, dir: 'nz' },
];

/**
 * Computes supporting floor elevation directly under (x, z) given the actor's current feet Y.
 */
export function groundHeightAt(x: number, z: number, currentY = 100): number {
  let maxY = 0;

  for (const box of ARENA_BOXES) {
    if (box.kind !== 'platform' && box.kind !== 'cover') continue;
    const top = box.y + box.h;
    if (
      Math.abs(x - box.x) <= box.w * 0.5 + PLAYER_RADIUS * 0.35 &&
      Math.abs(z - box.z) <= box.d * 0.5 + PLAYER_RADIUS * 0.35 &&
      top <= currentY + 0.65
    ) {
      if (top > maxY) maxY = top;
    }
  }

  for (const ramp of ARENA_RAMPS) {
    const isZ = ramp.dir === 'pz' || ramp.dir === 'nz';
    const halfX = isZ ? ramp.w * 0.5 + PLAYER_RADIUS * 0.3 : ramp.l * 0.5;
    const halfZ = isZ ? ramp.l * 0.5 : ramp.w * 0.5 + PLAYER_RADIUS * 0.3;
    if (Math.abs(x - ramp.x) <= halfX && Math.abs(z - ramp.z) <= halfZ) {
      let t = 0;
      if (ramp.dir === 'pz') t = (z - (ramp.z - ramp.l * 0.5)) / ramp.l;
      else if (ramp.dir === 'nz') t = ((ramp.z + ramp.l * 0.5) - z) / ramp.l;
      else if (ramp.dir === 'px') t = (x - (ramp.x - ramp.l * 0.5)) / ramp.l;
      else t = ((ramp.x + ramp.l * 0.5) - x) / ramp.l;
      t = Math.max(0, Math.min(1, t));
      const y = ramp.yStart + (ramp.yEnd - ramp.yStart) * t;
      if (y <= currentY + 0.85 && y > maxY) {
        maxY = y;
      }
    }
  }

  return maxY;
}

/**
 * Resolves horizontal XZ collision against solid walls, pillars, and taller platforms/covers.
 */
export function resolveArenaCollisions(x: number, y: number, z: number, radius = PLAYER_RADIUS): { x: number; z: number } {
  let rx = x;
  let rz = z;
  const bound = ARENA_HALF_SIZE - 1.4 - radius;
  rx = Math.max(-bound, Math.min(bound, rx));
  rz = Math.max(-bound, Math.min(bound, rz));

  for (const box of ARENA_BOXES) {
    const top = box.y + box.h;
    // Allow walking on top of platforms/covers if feet are near/above top
    if ((box.kind === 'platform' || box.kind === 'cover') && y >= top - 0.55) continue;
    // Skip if entirely below box bottom
    if (y + PLAYER_HEIGHT <= box.y + 0.05) continue;
    // For platforms with ramp approaches, let player step up onto lower ramp lips
    const minX = box.x - box.w * 0.5 - radius;
    const maxX = box.x + box.w * 0.5 + radius;
    const minZ = box.z - box.d * 0.5 - radius;
    const maxZ = box.z + box.d * 0.5 + radius;

    if (rx > minX && rx < maxX && rz > minZ && rz < maxZ) {
      const dLeft = Math.abs(rx - minX);
      const dRight = Math.abs(maxX - rx);
      const dFront = Math.abs(rz - minZ);
      const dBack = Math.abs(maxZ - rz);
      const m = Math.min(dLeft, dRight, dFront, dBack);
      if (m === dLeft) rx = minX;
      else if (m === dRight) rx = maxX;
      else if (m === dFront) rz = minZ;
      else rz = maxZ;
    }
  }

  return { x: rx, z: rz };
}

export function sanitizeName(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[<>"'`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned || 'Striker';
}
