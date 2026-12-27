import {
  AVATAR_ORDER,
  DEFAULT_SETTINGS,
  DEFAULT_UNLOCKED_WEAPONS,
  SKIN_ORDER,
  WEAPONS,
  WEAPON_ORDER,
  WEAPON_SKIN_ORDER,
  migrateWeaponId,
  sanitizeName,
} from '../config.ts';
import type { AvatarId, PlayerProfile, SettingsState, SkinId, WeaponId, WeaponSkinId } from '../types.ts';

const SETTINGS_KEY = 'motion_strike_settings_v1';
const PROFILE_KEY = 'motion_strike_profile_v1';

const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Striker',
  avatar: 'male_vanguard',
  skin: 'cobalt',
  weapon: 'pulse',
  weaponSkin: 'black_steel',
  coins: 250,
  lastDailyClaim: null,
  unlockedSkins: [...SKIN_ORDER],
  unlockedWeapons: [...DEFAULT_UNLOCKED_WEAPONS],
  xp: 180,
  matchesPlayed: 0,
  totalScore: 0,
  totalElims: 0,
  claimedMissions: [],
};

export function getPlayerLevel(xp: number): { level: number; currentXp: number; nextLevelXp: number; ratio: number } {
  const safeXp = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  const perLevel = 250;
  const level = Math.floor(safeXp / perLevel) + 1;
  const currentXp = safeXp % perLevel;
  return {
    level,
    currentXp,
    nextLevelXp: perLevel,
    ratio: currentXp / perLevel,
  };
}

export function loadSettings(): SettingsState {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SettingsState>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      handSensitivity: clampNum(parsed.handSensitivity, 0.4, 2.2, DEFAULT_SETTINGS.handSensitivity),
      aimSmoothing: clampNum(parsed.aimSmoothing, 0.1, 0.9, DEFAULT_SETTINGS.aimSmoothing),
      soundVolume: clampNum(parsed.soundVolume, 0, 1, DEFAULT_SETTINGS.soundVolume),
      musicVolume: clampNum(parsed.musicVolume, 0, 1, DEFAULT_SETTINGS.musicVolume),
      weaponOffsetX: clampNum(parsed.weaponOffsetX, -0.12, 0.12, DEFAULT_SETTINGS.weaponOffsetX),
      weaponOffsetY: clampNum(parsed.weaponOffsetY, -0.1, 0.1, DEFAULT_SETTINGS.weaponOffsetY),
      weaponScale: clampNum(parsed.weaponScale, 0.7, 1.25, DEFAULT_SETTINGS.weaponScale),
      weaponFov: clampNum(parsed.weaponFov, 40, 70, DEFAULT_SETTINGS.weaponFov),
      screenShakeEnabled: typeof parsed.screenShakeEnabled === 'boolean' ? parsed.screenShakeEnabled : DEFAULT_SETTINGS.screenShakeEnabled,
      hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : DEFAULT_SETTINGS.hapticsEnabled,
      hudScale: clampNum(parsed.hudScale, 0.75, 1.3, DEFAULT_SETTINGS.hudScale),
      hudOpacity: clampNum(parsed.hudOpacity, 0.35, 1, DEFAULT_SETTINGS.hudOpacity),
      hudLayout: sanitizeHudLayout(parsed.hudLayout),
      aimMode:
        parsed.aimMode === 'motion' || parsed.aimMode === 'touch' || parsed.aimMode === 'hybrid'
          ? parsed.aimMode
          : DEFAULT_SETTINGS.aimMode,
      motionSensX: clampNum(parsed.motionSensX, 0.3, 3.0, DEFAULT_SETTINGS.motionSensX),
      motionSensY: clampNum(parsed.motionSensY, 0.3, 3.0, DEFAULT_SETTINGS.motionSensY),
      motionSmoothing: clampNum(parsed.motionSmoothing, 0.05, 0.9, DEFAULT_SETTINGS.motionSmoothing),
      motionDeadzone: clampNum(parsed.motionDeadzone, 0, 3.0, DEFAULT_SETTINGS.motionDeadzone),
      targetDistance: clampNum(parsed.targetDistance, 5, 22, DEFAULT_SETTINGS.targetDistance),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: SettingsState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function loadProfile(): PlayerProfile {
  if (typeof window === 'undefined') return { ...DEFAULT_PROFILE };
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const skin = SKIN_ORDER.includes(parsed.skin as SkinId) ? (parsed.skin as SkinId) : 'cobalt';
    const unlockedWeaponsRaw = Array.isArray(parsed.unlockedWeapons)
      ? parsed.unlockedWeapons.map((w) => migrateWeaponId(w)).filter((w) => WEAPON_ORDER.includes(w))
      : [];
    const unlockedWeapons: WeaponId[] = [...new Set<WeaponId>([...DEFAULT_UNLOCKED_WEAPONS, ...unlockedWeaponsRaw])];
    const migratedWeapon = migrateWeaponId(parsed.weapon);
    const weapon: WeaponId = unlockedWeapons.includes(migratedWeapon) ? migratedWeapon : 'pulse';
    const weaponSkin: WeaponSkinId = WEAPON_SKIN_ORDER.includes(parsed.weaponSkin as WeaponSkinId)
      ? (parsed.weaponSkin as WeaponSkinId)
      : 'black_steel';
    const avatar = AVATAR_ORDER.includes(parsed.avatar as AvatarId) ? (parsed.avatar as AvatarId) : 'male_vanguard';
    return {
      name: sanitizeName(parsed.name || 'Striker'),
      avatar,
      skin,
      weapon,
      weaponSkin,
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 250,
      lastDailyClaim: typeof parsed.lastDailyClaim === 'string' ? parsed.lastDailyClaim : null,
      unlockedSkins: Array.isArray(parsed.unlockedSkins) ? [...new Set([...SKIN_ORDER, ...(parsed.unlockedSkins as SkinId[])])] : [...SKIN_ORDER],
      unlockedWeapons,
      xp: typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, Math.floor(parsed.xp)) : DEFAULT_PROFILE.xp,
      matchesPlayed: typeof parsed.matchesPlayed === 'number' && Number.isFinite(parsed.matchesPlayed) ? Math.max(0, Math.floor(parsed.matchesPlayed)) : 0,
      totalScore: typeof parsed.totalScore === 'number' && Number.isFinite(parsed.totalScore) ? Math.max(0, Math.floor(parsed.totalScore)) : 0,
      totalElims: typeof parsed.totalElims === 'number' && Number.isFinite(parsed.totalElims) ? Math.max(0, Math.floor(parsed.totalElims)) : 0,
      claimedMissions: Array.isArray(parsed.claimedMissions) ? parsed.claimedMissions.filter((m): m is string => typeof m === 'string') : [],
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function unlockWeapon(
  profile: PlayerProfile,
  weaponId: WeaponId
): { ok: boolean; profile: PlayerProfile; error?: string } {
  if (profile.unlockedWeapons.includes(weaponId)) {
    const next = { ...profile, weapon: weaponId };
    saveProfile(next);
    return { ok: true, profile: next };
  }
  const def = WEAPONS[weaponId];
  if (profile.coins < def.unlockCost) {
    return { ok: false, profile, error: `Requires ${def.unlockCost} CR.` };
  }
  const next: PlayerProfile = {
    ...profile,
    coins: profile.coins - def.unlockCost,
    unlockedWeapons: [...profile.unlockedWeapons, weaponId],
    weapon: weaponId,
  };
  saveProfile(next);
  return { ok: true, profile: next };
}

export function saveProfile(profile: PlayerProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function canClaimDailyReward(profile: PlayerProfile): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return profile.lastDailyClaim !== today;
}

export function claimDailyReward(profile: PlayerProfile): { profile: PlayerProfile; awarded: number } {
  const today = new Date().toISOString().slice(0, 10);
  if (profile.lastDailyClaim === today) return { profile, awarded: 0 };
  const awarded = 100;
  const next: PlayerProfile = {
    ...profile,
    coins: profile.coins + awarded,
    xp: profile.xp + 50,
    lastDailyClaim: today,
  };
  saveProfile(next);
  return { profile: next, awarded };
}

export function recordMatchProgress(
  profile: PlayerProfile,
  score: number,
  eliminations: number
): PlayerProfile {
  const safeScore = Math.max(0, Math.floor(score || 0));
  const safeElims = Math.max(0, Math.floor(eliminations || 0));
  const earnedXp = 40 + Math.min(240, Math.round(safeScore * 0.2)) + safeElims * 12;
  const earnedCredits = Math.min(120, 20 + Math.round(safeScore * 0.08));
  const next: PlayerProfile = {
    ...profile,
    xp: profile.xp + earnedXp,
    coins: profile.coins + earnedCredits,
    matchesPlayed: profile.matchesPlayed + 1,
    totalScore: profile.totalScore + safeScore,
    totalElims: profile.totalElims + safeElims,
  };
  saveProfile(next);
  return next;
}

export function claimMissionReward(
  profile: PlayerProfile,
  missionId: string,
  rewardCoins: number,
  rewardXp: number
): PlayerProfile {
  if (profile.claimedMissions.includes(missionId)) return profile;
  const next: PlayerProfile = {
    ...profile,
    coins: profile.coins + rewardCoins,
    xp: profile.xp + rewardXp,
    claimedMissions: [...profile.claimedMissions, missionId],
  };
  saveProfile(next);
  return next;
}

/**
 * Monetization-ready stub interface.
 * Does NOT display fake ads or claim an ad network is connected.
 * Wire a legitimate, approved ad SDK (e.g. Google AdSense for Games / CrazyGames / Poki) here.
 */
export const MonetizationHooks = {
  isAdProviderConnected: false,
  async requestRewardedVideo(): Promise<{ granted: boolean; reason: string }> {
    return {
      granted: false,
      reason: 'Rewarded video ads are not connected yet. Connect an approved ad provider before enabling.',
    };
  },
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeHudLayout(raw: unknown): SettingsState['hudLayout'] {
  const base = {
    joystick: { x: 0, y: 0 },
    sprint: { x: 0, y: 0 },
    fire: { x: 0, y: 0 },
    ads: { x: 0, y: 0 },
    reload: { x: 0, y: 0 },
    weapon: { x: 0, y: 0 },
  };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, { x?: unknown; y?: unknown }>;
  (Object.keys(base) as Array<keyof typeof base>).forEach((k) => {
    const entry = obj[k];
    if (entry && typeof entry === 'object') {
      base[k] = {
        x: clampNum(entry.x, -420, 420, 0),
        y: clampNum(entry.y, -320, 320, 0),
      };
    }
  });
  return base;
}
