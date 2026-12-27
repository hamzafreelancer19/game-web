import type {
  ArenaBox,
  ArenaRamp,
  AvatarDef,
  AvatarId,
  SettingsState,
  SkinDef,
  SkinId,
  Vec3,
  WeaponDef,
  WeaponId,
  WeaponSkinDef,
  WeaponSkinId,
} from './types.ts';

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
    category: 'Assault Rifle',
    unlockCost: 0,
    damage: 25,
    fireRateMs: 260,
    magSize: 20,
    reloadMs: 1350,
    projectileSpeed: 76,
    spread: 0.008,
    adsFov: 46,
    color: '#38bdf8',
    hex: 0x38bdf8,
    range: 85,
    scorePerHit: 25,
    description: 'Primary modular tactical carbine with ventilated barrel shroud, top rail optics, and balanced recoil.',
  },
  desert_eagle: {
    id: 'desert_eagle',
    name: 'Desert Eagle .50',
    shortName: 'DEAGLE',
    category: 'Heavy Pistol',
    unlockCost: 0,
    damage: 38,
    fireRateMs: 340,
    magSize: 7,
    reloadMs: 1250,
    projectileSpeed: 86,
    spread: 0.006,
    adsFov: 49,
    color: '#fbbf24',
    hex: 0xfbbf24,
    range: 70,
    scorePerHit: 35,
    description: 'Gas-operated .50 AE magnum sidearm with full machined reciprocating slide, ported barrel, and high-impact punch.',
  },
  woodpecker: {
    id: 'woodpecker',
    name: 'Woodpecker MK-II',
    shortName: 'WDPKR',
    category: 'Marksman Rifle',
    unlockCost: 120,
    damage: 44,
    fireRateMs: 380,
    magSize: 10,
    reloadMs: 1650,
    projectileSpeed: 104,
    spread: 0.003,
    adsFov: 38,
    color: '#f97316',
    hex: 0xf97316,
    range: 105,
    scorePerHit: 45,
    description: 'Semi-automatic precision DMR featuring adjustable cheek-riser stock, fluted free-float barrel, and variable ACOG optic.',
  },
  ump: {
    id: 'ump',
    name: 'UMP-45 Tactical',
    shortName: 'UMP-45',
    category: 'Submachine Gun',
    unlockCost: 0,
    damage: 18,
    fireRateMs: 120,
    magSize: 25,
    reloadMs: 1450,
    projectileSpeed: 68,
    spread: 0.017,
    adsFov: 48,
    color: '#60a5fa',
    hex: 0x60a5fa,
    range: 72,
    scorePerHit: 20,
    isAutomatic: true,
    description: 'Closed-bolt polymer tactical SMG with folding skeleton stock, vertical foregrip, and rapid close-quarters handling.',
  },
  m40: {
    id: 'm40',
    name: 'M40A5 Sniper',
    shortName: 'M40',
    category: 'Bolt-Action Sniper',
    unlockCost: 180,
    damage: 75,
    fireRateMs: 1150,
    magSize: 5,
    reloadMs: 2100,
    projectileSpeed: 128,
    spread: 0.0012,
    adsFov: 30,
    color: '#f59e0b',
    hex: 0xf59e0b,
    range: 130,
    scorePerHit: 65,
    isBoltAction: true,
    description: 'Manual bolt-action long-range sniper chassis with heavy fluted match barrel, high-power optic, and lethal precision.',
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pulse', 'desert_eagle', 'woodpecker', 'ump', 'm40'];

export const DEFAULT_UNLOCKED_WEAPONS: WeaponId[] = ['pulse', 'desert_eagle', 'ump'];

export function migrateWeaponId(raw: unknown): WeaponId {
  if (raw === 'rapid') return 'ump';
  if (raw === 'precision') return 'm40';
  return WEAPON_ORDER.includes(raw as WeaponId) ? (raw as WeaponId) : 'pulse';
}

export const WEAPON_SKINS: Record<WeaponSkinId, WeaponSkinDef> = {
  black_steel: {
    id: 'black_steel',
    name: 'Black Steel',
    finishLabel: 'Brushed Nitride',
    swatchPrimary: '#1d2229',
    swatchSecondary: '#343b46',
    accent: '#94a3b8',
    metalHex: 0x262c35,
    secondaryHex: 0x16191f,
    accentHex: 0x9aa4b2,
    metalness: 0.86,
    roughness: 0.34,
    clearcoat: 0.14,
    clearcoatRoughness: 0.38,
    anisotropy: 0.45,
    description: 'Dark brushed military nitride steel paired with matte carbon-reinforced polymer furniture.',
  },
  gold_elite: {
    id: 'gold_elite',
    name: 'Gold Elite',
    finishLabel: '24K Satin Alloy',
    swatchPrimary: '#d4a238',
    swatchSecondary: '#1c1d22',
    accent: '#fde68a',
    metalHex: 0xd8a83e,
    secondaryHex: 0x1d1f24,
    accentHex: 0xfde68a,
    metalness: 0.96,
    roughness: 0.22,
    clearcoat: 0.42,
    clearcoatRoughness: 0.16,
    anisotropy: 0.65,
    description: 'Electroplated brushed gold upper receiver contrasting deep obsidian grip panels.',
  },
  dragon: {
    id: 'dragon',
    name: 'Dragon',
    finishLabel: 'Engraved Obsidian',
    swatchPrimary: '#991b1b',
    swatchSecondary: '#141115',
    accent: '#f59e0b',
    metalHex: 0x2a1416,
    secondaryHex: 0x141115,
    accentHex: 0xf59e0b,
    metalness: 0.78,
    roughness: 0.28,
    clearcoat: 0.62,
    clearcoatRoughness: 0.18,
    anisotropy: 0.35,
    description: 'Custom-engraved vermilion and gilded dragon scale lacquer baked onto dark forged steel.',
  },
  desert_camo: {
    id: 'desert_camo',
    name: 'Desert Camo',
    finishLabel: 'Arid Cerakote',
    swatchPrimary: '#b09166',
    swatchSecondary: '#6b5740',
    accent: '#d6c3a5',
    metalHex: 0xa4885f,
    secondaryHex: 0x5c4c39,
    accentHex: 0xd6c3a5,
    metalness: 0.28,
    roughness: 0.64,
    clearcoat: 0.04,
    clearcoatRoughness: 0.6,
    anisotropy: 0.1,
    description: 'Non-reflective arid tactical Cerakote pattern in coyote, sand, and warm basalt tones.',
  },
  carbon_fiber: {
    id: 'carbon_fiber',
    name: 'Carbon Fiber',
    finishLabel: '2x2 Twill Weave',
    swatchPrimary: '#24272d',
    swatchSecondary: '#111317',
    accent: '#f97316',
    metalHex: 0x252830,
    secondaryHex: 0x121418,
    accentHex: 0xf97316,
    metalness: 0.42,
    roughness: 0.26,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    anisotropy: 0.72,
    description: 'Autoclave-cured 2x2 diagonal carbon weave sealed beneath a high-gloss protective clearcoat.',
  },
  arctic: {
    id: 'arctic',
    name: 'Arctic',
    finishLabel: 'Alpine Splinter',
    swatchPrimary: '#dde4ec',
    swatchSecondary: '#64748b',
    accent: '#38bdf8',
    metalHex: 0xd4dde6,
    secondaryHex: 0x475569,
    accentHex: 0x7dd3fc,
    metalness: 0.34,
    roughness: 0.5,
    clearcoat: 0.18,
    clearcoatRoughness: 0.36,
    anisotropy: 0.18,
    description: 'High-altitude winter splinter coating blending frost white ceramic with slate shadow facets.',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson',
    finishLabel: 'Anodized Alloy',
    swatchPrimary: '#b91c1c',
    swatchSecondary: '#181a20',
    accent: '#fca5a5',
    metalHex: 0xa61b22,
    secondaryHex: 0x16181e,
    accentHex: 0xf87171,
    metalness: 0.88,
    roughness: 0.25,
    clearcoat: 0.55,
    clearcoatRoughness: 0.16,
    anisotropy: 0.55,
    description: 'Hard-anodized blood-crimson aerospace receiver paired with bead-blasted titanium accents.',
  },
};

export const WEAPON_SKIN_ORDER: WeaponSkinId[] = [
  'black_steel',
  'gold_elite',
  'dragon',
  'desert_camo',
  'carbon_fiber',
  'arctic',
  'crimson',
];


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
