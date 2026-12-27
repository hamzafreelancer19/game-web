import hangarBackdrop from '../assets/images/hangar_backdrop_1798364328748.jpg';
import hangarVerticalBg from '../assets/images/hangar_vertical_bg_1798370111709.jpg';
import lobbyKaiLandscape from '../assets/images/lobby_kai_landscape_1798370137825.jpg';
import lobbyKaiPortrait from '../assets/images/lobby_kai_portrait_1798370136452.jpg';
import lobbyLyraLandscape from '../assets/images/lobby_lyra_landscape_1798370137330.jpg';
import lobbyLyraPortrait from '../assets/images/lobby_lyra_portrait_1798370137106.jpg';
import operatorKaiHero from '../assets/images/operator_kai_hero_1798370110909.jpg';
import operatorLyraHero from '../assets/images/operator_lyra_hero_1798370111174.jpg';
import type { AvatarId, WeaponId } from '../types.ts';
import { AVATAR_GLB_URLS } from './avatarLoader.ts';
import { WEAPON_GLB_URLS } from './weaponLoader.ts';

/**
 * Optional external GLB hangar environment model path.
 * Leave undefined when no `.glb` environment is bundled under `public/models/env/`
 * to prevent 404 console errors and use the cinematic hangar render instead.
 */
export const ENVIRONMENT_GLB_URL: string | undefined = undefined;

export const EXPECTED_GLB_PATHS = {
  environment: '/models/env/hangar.glb',
  avatars: {
    male_vanguard: '/models/avatars/vanguard_male.glb',
    female_specter: '/models/avatars/specter_female.glb',
  } as Record<AvatarId, string>,
  weapons: {
    pulse: '/models/weapons/sr07_arc_rifle.glb',
    desert_eagle: '/models/weapons/desert_eagle_50.glb',
    woodpecker: '/models/weapons/woodpecker_mk2.glb',
    ump: '/models/weapons/ump45_tactical.glb',
    m40: '/models/weapons/m40a5_sniper.glb',
  } as Record<WeaponId, string>,
};

export interface OperatorMedia {
  portraitThumb: string;
  hangarPortrait: string;
  hangarLandscape: string;
}

export const OPERATOR_MEDIA: Record<AvatarId, OperatorMedia> = {
  male_vanguard: {
    portraitThumb: operatorKaiHero,
    hangarPortrait: lobbyKaiPortrait,
    hangarLandscape: lobbyKaiLandscape,
  },
  female_specter: {
    portraitThumb: operatorLyraHero,
    hangarPortrait: lobbyLyraPortrait,
    hangarLandscape: lobbyLyraLandscape,
  },
};

export const HANGAR_MEDIA = {
  landscape: hangarBackdrop,
  portrait: hangarVerticalBg,
};

export type AssetLoadState = 'idle' | 'loading' | 'loaded_glb' | 'missing_glb';

export interface LobbyAssetReport {
  characterState: AssetLoadState;
  weaponState: AssetLoadState;
  environmentState: AssetLoadState;
  expectedCharacterPath: string;
  expectedWeaponPath: string;
  expectedEnvironmentPath: string;
  weaponProgressPct?: number;
}

export function hasConfiguredAvatarGlb(avatarId: AvatarId): boolean {
  return Boolean(AVATAR_GLB_URLS[avatarId]);
}

export function hasConfiguredWeaponGlb(weaponId: WeaponId): boolean {
  return Boolean(WEAPON_GLB_URLS[weaponId]);
}
