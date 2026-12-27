export type WeaponId = 'pulse' | 'desert_eagle' | 'woodpecker' | 'ump' | 'm40';

export type WeaponCategory =
  | 'Assault Rifle'
  | 'Heavy Pistol'
  | 'Marksman Rifle'
  | 'Submachine Gun'
  | 'Bolt-Action Sniper';

export type WeaponSkinId =
  | 'black_steel'
  | 'gold_elite'
  | 'dragon'
  | 'desert_camo'
  | 'carbon_fiber'
  | 'arctic'
  | 'crimson';

export type SkinId = 'cobalt' | 'amber' | 'crimson' | 'emerald';

export type AvatarId = 'male_vanguard' | 'female_specter';

export type GraphicsQuality = 'LOW' | 'MEDIUM' | 'HIGH';

export type ControlMode = 'hybrid' | 'camera' | 'classic';

export type AimMode = 'motion' | 'touch' | 'hybrid';

export type GameScreen =
  | 'title'
  | 'lobby'
  | 'playing'
  | 'paused'
  | 'results';

export type GameMode = 'practice' | 'multiplayer';

export type CameraStatus =
  | 'off'
  | 'requesting'
  | 'loading_model'
  | 'active'
  | 'denied'
  | 'no_camera'
  | 'error';

export type HandGesture = 'none' | 'open_palm' | 'pinch' | 'aiming';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  category: WeaponCategory;
  unlockCost: number;
  damage: number;
  fireRateMs: number;
  magSize: number;
  reloadMs: number;
  projectileSpeed: number;
  spread: number;
  adsFov: number;
  color: string;
  hex: number;
  range: number;
  scorePerHit: number;
  isBoltAction?: boolean;
  isAutomatic?: boolean;
  description: string;
}

export interface WeaponSkinDef {
  id: WeaponSkinId;
  name: string;
  finishLabel: string;
  swatchPrimary: string;
  swatchSecondary: string;
  accent: string;
  metalHex: number;
  secondaryHex: number;
  accentHex: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  anisotropy: number;
  description: string;
}

export interface AvatarDef {
  id: AvatarId;
  name: string;
  callsign: string;
  presentation: 'male' | 'female';
  role: string;
  heightMeters: number;
  description: string;
  expectedGlbPath: string;
}

export interface SkinDef {
  id: SkinId;
  name: string;
  primary: string;
  primaryHex: number;
  accent: string;
  accentHex: number;
  armorHex: number;
  unlockNote: string;
  unlockedByDefault: boolean;
}

export interface ArenaBox {
  id: string;
  x: number;
  y: number; // bottom Y
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'platform' | 'wall' | 'cover' | 'pillar';
  accent?: number;
}

export interface ArenaRamp {
  id: string;
  x: number;
  z: number;
  w: number; // width along perpendicular axis
  l: number; // run length along slope axis
  yStart: number;
  yEnd: number;
  dir: 'px' | 'nx' | 'pz' | 'nz'; // ascending direction
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type HudControlId = 'joystick' | 'sprint' | 'fire' | 'ads' | 'reload' | 'weapon';

export type HudLayout = Record<HudControlId, { x: number; y: number }>;

export interface SettingsState {
  cameraEnabled: boolean;
  showCameraPreview: boolean;
  handSensitivity: number; // 0.4 - 2.2
  aimSmoothing: number; // 0.1 - 0.9
  graphicsQuality: GraphicsQuality;
  soundEnabled: boolean;
  soundVolume: number; // 0 - 1
  musicEnabled: boolean;
  musicVolume: number; // 0 - 1
  touchControls: boolean;
  leftHanded: boolean;
  reducedMotion: boolean;
  showFps: boolean;
  controlMode: ControlMode;
  weaponOffsetX: number; // -0.12 to +0.12
  weaponOffsetY: number; // -0.10 to +0.10
  weaponScale: number; // 0.70 to 1.25
  weaponFov: number; // 40 to 70 degrees
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  hudScale: number; // 0.75 to 1.30
  hudOpacity: number; // 0.35 to 1.00
  hudLayout: HudLayout;
  aimMode: AimMode;
  motionSensX: number; // 0.30 to 3.00
  motionSensY: number; // 0.30 to 3.00
  motionSmoothing: number; // 0.05 to 0.90
  motionDeadzone: number; // 0.0 to 3.0 degrees
  targetDistance: number; // 5 to 22 meters
}

export interface PlayerProfile {
  name: string;
  avatar: AvatarId;
  skin: SkinId;
  weapon: WeaponId;
  weaponSkin: WeaponSkinId;
  coins: number;
  lastDailyClaim: string | null;
  unlockedSkins: SkinId[];
  unlockedWeapons: WeaponId[];
  xp: number;
  matchesPlayed: number;
  totalScore: number;
  totalElims: number;
  claimedMissions: string[];
}

export type MultiplayerConnectionStatus =
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'WAITING FOR PLAYER'
  | 'PLAYER JOINED'
  | 'READY'
  | 'MATCH IN PROGRESS'
  | 'CONNECTION LOST'
  | 'SERVER UNAVAILABLE';

export interface MultiplayerDebugInfo {
  status: MultiplayerConnectionStatus;
  socketId: string | null;
  playerId: string | null;
  roomCode: string | null;
  connectedPlayers: number;
  serverUrl: string;
  lastSyncEvent: string;
  lastSyncAt: number | null;
  pingMs: number | null;
  usingExternalServer: boolean;
}

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: AvatarId;
  skin: SkinId;
  weapon: WeaponId;
  weaponSkin?: WeaponSkinId;
  role?: 'host' | 'guest';
  ready: boolean;
  isHost: boolean;
  connected?: boolean;
  score: number;
  eliminations: number;
  deaths: number;
  hits: number;
  shots: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  respawnAt: number;
  pos: Vec3;
  yaw: number;
  pitch: number;
}

export interface RoomState {
  code: string;
  hostId: string;
  status: 'lobby' | 'countdown' | 'playing' | 'ended';
  maxPlayers?: number;
  serverTime?: number;
  players: RoomPlayer[];
  timeRemaining: number;
  matchDuration: number;
  countdown: number;
  winnerId: string | null;
}

export interface ShotEvent {
  id: string;
  playerId: string;
  weapon: WeaponId;
  origin: Vec3;
  dir: Vec3;
  hitPoint: Vec3 | null;
  targetId: string | null;
  eliminated?: boolean;
  headshot?: boolean;
  ts: number;
}

export interface FeedEntry {
  id: string;
  text: string;
  accent: 'cyan' | 'orange' | 'emerald' | 'slate';
  ts: number;
}

export interface MatchResultRow {
  id: string;
  name: string;
  avatar?: AvatarId;
  skin: SkinId;
  score: number;
  eliminations: number;
  deaths: number;
  accuracy: number;
  headshots?: number;
  bestStreak?: number;
  isLocal: boolean;
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  score: number;
  eliminations: number;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  weapon: WeaponId;
  weaponSkin: WeaponSkinId;
  unlockedWeapons: WeaponId[];
  inspecting: boolean;
  timeRemaining: number;
  connectedPlayers: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  alive: boolean;
  respawnSeconds: number;
  hitMarkerTimer: number;
  hitMarkerKill: boolean;
  damageFlash: number;
  fps: number;
  feed: FeedEntry[];
  pointerLocked: boolean;
  targetsActive: number;
  streak: number;
  crosshairSpread: number; // 0..1 dynamic expansion while firing
  emptyFeedbackTimer: number; // >0 flashes empty ammo cue
  adsActive: boolean;
  sprinting: boolean;
  aimingTarget?: boolean;
}

export interface HandTrackingState {
  status: CameraStatus;
  errorMessage: string | null;
  handDetected: boolean;
  gesture: HandGesture;
  firingPausedByPalm: boolean;
  calibrated: boolean;
  calibrating: boolean;
  calibrationCountdown: number;
  palmX: number; // normalized 0..1
  palmY: number; // normalized 0..1
  aimDeltaX: number; // smoothed -1..1
  aimDeltaY: number; // smoothed -1..1
  pinchDistance: number;
}
