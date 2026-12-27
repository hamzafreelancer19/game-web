import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Coins,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Gift,
  HelpCircle,
  Info,
  Lock,
  LogIn,
  Play,
  Plus,
  RotateCw,
  Settings,
  Shield,
  Sliders,
  Target,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import arModePreview from '../assets/images/ar_mode_preview_1798364328550.jpg';
import {
  AVATAR_ORDER,
  AVATARS,
  MAX_ROOM_PLAYERS,
  SKIN_ORDER,
  SKINS,
  WEAPON_ORDER,
  WEAPON_SKIN_ORDER,
  WEAPON_SKINS,
  WEAPONS,
} from '../config.ts';
import { EXPECTED_GLB_PATHS, OPERATOR_MEDIA, type LobbyAssetReport } from '../game/lobbyAssets.ts';
import { canClaimDailyReward, getPlayerLevel } from '../services/storage.ts';
import type { MotionSensorState } from '../tracking/motionAim.ts';
import type {
  AimMode,
  AvatarId,
  GameMode,
  GraphicsQuality,
  PlayerProfile,
  RoomState,
  SettingsState,
  SkinId,
  WeaponId,
  WeaponSkinId,
} from '../types.ts';
import { LobbyStage3D } from './LobbyStage3D.tsx';
import { TitleLogo } from './TitleLogo.tsx';

export type LobbyTab = 'play' | 'team' | 'armory' | 'missions' | 'settings';

const PRACTICE_BOTS = [
  { id: 'bot-1', name: 'AEGIS-01', weapon: 'pulse' as WeaponId, role: 'Offline Bot' },
  { id: 'bot-2', name: 'NOVA-VR', weapon: 'ump' as WeaponId, role: 'Offline Bot' },
  { id: 'bot-3', name: 'SENTINEL-04', weapon: 'woodpecker' as WeaponId, role: 'Offline Bot' },
  { id: 'bot-4', name: 'KESTREL', weapon: 'desert_eagle' as WeaponId, role: 'Offline Bot' },
  { id: 'bot-5', name: 'STRIKER-07', weapon: 'm40' as WeaponId, role: 'Offline Bot' },
];

type LayoutMode = 'mobile-portrait' | 'mobile-landscape' | 'desktop';

function detectLayoutMode(): LayoutMode {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w >= 768 && h >= 540) return 'desktop';
  if (w > h && h <= 540) return 'mobile-landscape';
  return 'mobile-portrait';
}

interface LobbyShellProps {
  profile: PlayerProfile;
  settings: SettingsState;
  mode: GameMode;
  activeTab: LobbyTab;
  room: RoomState | null;
  localPlayerId: string | null;
  mpConnected: boolean;
  mpBusy: boolean;
  mpError: string | null;
  motionState: MotionSensorState;
  onTabChange: (tab: LobbyTab) => void;
  onModeChange: (mode: GameMode) => void;
  onUpdateProfileName: (name: string) => void;
  onSelectAvatar: (avatar: AvatarId) => void;
  onSelectSkin: (skin: SkinId) => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onSelectWeaponSkin: (weaponSkin: WeaponSkinId) => void;
  onUnlockWeapon: (weapon: WeaponId) => void;
  onUpdateSettings: (patch: Partial<SettingsState>) => void;
  onToggleSound: () => void;
  onStartPractice: () => void;
  onCreateRoom: () => void;
  onOpenJoinRoom: () => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onStartMultiplayerMatch: () => void;
  onClaimDaily: () => void;
  onClaimMission: (missionId: string, coins: number, xp: number) => void;
  onEnableMotion: () => void;
  onDisableMotion: () => void;
  onCalibrateMotion: () => void;
  onOpenHowTo: () => void;
  onOpenPrivacy: () => void;
  onNotify: (msg: string) => void;
  transitioning?: boolean;
}

export function LobbyShell({
  profile,
  settings,
  mode,
  activeTab,
  room,
  localPlayerId,
  mpConnected,
  mpBusy,
  mpError,
  motionState,
  onTabChange,
  onModeChange,
  onUpdateProfileName,
  onSelectAvatar,
  onSelectSkin,
  onSelectWeapon,
  onSelectWeaponSkin,
  onUnlockWeapon,
  onUpdateSettings,
  onToggleSound,
  onStartPractice,
  onCreateRoom,
  onOpenJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onStartMultiplayerMatch,
  onClaimDaily,
  onClaimMission,
  onEnableMotion,
  onDisableMotion,
  onCalibrateMotion,
  onOpenHowTo,
  onOpenPrivacy,
  onNotify,
  transitioning = false,
}: LobbyShellProps) {
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(detectLayoutMode);
  const [notifOpen, setNotifOpen] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [inspectSeq, setInspectSeq] = useState(0);
  const [assetReport, setAssetReport] = useState<LobbyAssetReport>({
    characterState: 'missing_glb',
    weaponState: 'missing_glb',
    environmentState: 'missing_glb',
    expectedCharacterPath: EXPECTED_GLB_PATHS.avatars[profile.avatar],
    expectedWeaponPath: EXPECTED_GLB_PATHS.weapons[profile.weapon],
    expectedEnvironmentPath: EXPECTED_GLB_PATHS.environment,
  });

  useEffect(() => {
    const onResize = () => setLayoutMode(detectLayoutMode());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const isPortraitPhone = layoutMode === 'mobile-portrait';
  const isLandscapePhone = layoutMode === 'mobile-landscape';

  const lvl = useMemo(() => getPlayerLevel(profile.xp), [profile.xp]);
  const dailyAvailable = canClaimDailyReward(profile);
  const selectedWeaponDef = WEAPONS[profile.weapon];
  const selectedWeaponSkinDef = WEAPON_SKINS[profile.weaponSkin];
  const selectedSkinDef = SKINS[profile.skin];
  const selectedAvatarDef = AVATARS[profile.avatar];
  const profileThumb = OPERATOR_MEDIA[profile.avatar].portraitThumb;

  const isInRoom = Boolean(room);
  const effectiveMode: GameMode = isInRoom ? 'multiplayer' : mode;
  const me = room?.players.find((p) => p.id === localPlayerId);
  const isHost = me?.isHost ?? false;
  const onlinePlayers = room ? room.players.filter((p) => p.connected !== false) : [];
  const onlineCount = onlinePlayers.length;
  const guestsReady = onlinePlayers.every((p) => p.isHost || p.ready);
  const canStartMp =
    Boolean(room) &&
    mpConnected &&
    room?.status !== 'countdown' &&
    onlineCount >= 2 &&
    guestsReady;

  const missions = useMemo(
    () => [
      {
        id: 'first_deploy',
        title: 'First AR Deployment',
        detail: 'Complete 1 camera battle match',
        progress: Math.min(1, profile.matchesPlayed),
        target: 1,
        coins: 75,
        xp: 100,
      },
      {
        id: 'score_500',
        title: 'Precision Output',
        detail: 'Accumulate 500 total match points',
        progress: Math.min(500, profile.totalScore),
        target: 500,
        coins: 120,
        xp: 140,
      },
      {
        id: 'three_matches',
        title: 'Field Conditioning',
        detail: 'Finish 3 practice or duel matches',
        progress: Math.min(3, profile.matchesPlayed),
        target: 3,
        coins: 150,
        xp: 180,
      },
      {
        id: 'ten_elims',
        title: 'Target Elimination',
        detail: 'Eliminate 10 virtual opponents',
        progress: Math.min(10, profile.totalElims),
        target: 10,
        coins: 180,
        xp: 220,
      },
    ],
    [profile.matchesPlayed, profile.totalScore, profile.totalElims]
  );

  const claimableMissions = missions.filter(
    (m) => m.progress >= m.target && !profile.claimedMissions.includes(m.id)
  ).length;

  const notifications = useMemo(() => {
    const items: Array<{ id: string; title: string; body: string; action?: () => void; actionLabel?: string }> = [];
    if (dailyAvailable) {
      items.push({
        id: 'daily',
        title: 'Daily Supply Available',
        body: 'Claim +100 CR and +50 XP from the Armory.',
        action: () => {
          onClaimDaily();
          setNotifOpen(false);
        },
        actionLabel: 'Claim',
      });
    }
    if (claimableMissions > 0) {
      items.push({
        id: 'missions',
        title: `${claimableMissions} Mission Reward${claimableMissions > 1 ? 's' : ''} Ready`,
        body: 'Open Missions to collect credits and XP.',
        action: () => {
          onTabChange('missions');
          setNotifOpen(false);
        },
        actionLabel: 'Open',
      });
    }
    if (mpError) {
      items.push({ id: 'mp-error', title: 'Multiplayer Notice', body: mpError });
    }
    items.push({
      id: 'privacy',
      title: 'Local Rear Camera AR',
      body: 'Live video stays strictly on your device and never transmits to any room.',
    });
    return items;
  }, [dailyAvailable, claimableMissions, mpError, onClaimDaily, onTabChange]);

  const unreadCount = (dailyAvailable ? 1 : 0) + claimableMissions;

  const handleCopyInvite = async () => {
    if (!room) {
      onModeChange('multiplayer');
      onCreateRoom();
      return;
    }
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      onNotify(`Room code ${room.code} copied — share with a friend.`);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      onNotify(`Share room code: ${room.code}`);
    }
  };

  const handlePrimaryAction = () => {
    if (effectiveMode === 'practice') {
      onStartPractice();
      return;
    }
    if (!room) {
      onCreateRoom();
      return;
    }
    if (isHost) {
      onStartMultiplayerMatch();
    } else {
      onToggleReady();
    }
  };

  const primaryLabel =
    effectiveMode === 'practice'
      ? 'Start Battle'
      : !room
        ? mpBusy
          ? 'Creating...'
          : 'Create & Deploy'
        : isHost
          ? room.status === 'countdown'
            ? `Deploying ${room.countdown}`
            : 'Start Battle'
          : me?.ready
            ? 'Cancel Ready'
            : 'Mark Ready';

  const primarySub =
    effectiveMode === 'practice'
      ? 'AR Practice · 3:00'
      : !room
        ? 'Private Room · 2 Players'
        : isHost
          ? canStartMp
            ? `Room ${room.code} · Ready`
            : onlineCount < 2
              ? 'Waiting For Player'
              : 'Waiting For Ready'
          : `Room ${room.code}`;

  const primaryDisabled =
    effectiveMode === 'multiplayer' &&
    Boolean(room) &&
    (isHost ? !canStartMp : !mpConnected);

  const navItems: Array<{ id: LobbyTab; label: string; icon: React.ReactNode; dot?: boolean }> = [
    { id: 'play', label: 'PLAY', icon: <Crosshair className="w-[18px] h-[18px]" /> },
    { id: 'team', label: 'TEAM', icon: <Users className="w-[18px] h-[18px]" /> },
    { id: 'armory', label: 'ARMORY', icon: <Wrench className="w-[18px] h-[18px]" />, dot: dailyAvailable },
    { id: 'missions', label: 'MISSIONS', icon: <Target className="w-[18px] h-[18px]" />, dot: claimableMissions > 0 },
    { id: 'settings', label: 'SETTINGS', icon: <Sliders className="w-[18px] h-[18px]" /> },
  ];

  const squadSlotCount =
    effectiveMode === 'practice' && !isInRoom ? 1 + PRACTICE_BOTS.length : MAX_ROOM_PLAYERS;
  const squadSlots = Array.from({ length: squadSlotCount }, (_, i) => {
    if (isInRoom && room) {
      const p = room.players[i];
      if (p) {
        return {
          kind: 'player' as const,
          id: p.id,
          name: p.id === localPlayerId ? `${p.name} (You)` : p.name,
          weapon: WEAPONS[p.weapon].shortName,
          avatarThumb: OPERATOR_MEDIA[p.avatar || 'male_vanguard'].portraitThumb,
          skinColor: SKINS[p.skin]?.primary || '#f97316',
          statusText:
            p.connected === false
              ? 'Reconnecting'
              : p.isHost
                ? 'Host'
                : p.ready
                  ? 'Ready'
                  : 'Waiting',
          isOnline: p.connected !== false,
          isReady: p.isHost || p.ready,
        };
      }
      return { kind: 'empty' as const, id: `empty-${i}` };
    }

    if (i === 0) {
      return {
        kind: 'player' as const,
        id: 'local',
        name: `${profile.name} (You)`,
        weapon: selectedWeaponDef.shortName,
        avatarThumb: profileThumb,
        skinColor: selectedSkinDef.primary,
        statusText: effectiveMode === 'practice' ? 'Ready' : 'Leader',
        isOnline: true,
        isReady: true,
      };
    }

    if (effectiveMode === 'practice') {
      const bot = PRACTICE_BOTS[i - 1];
      return {
        kind: 'bot' as const,
        id: bot.id,
        name: bot.name,
        weapon: WEAPONS[bot.weapon].shortName,
        statusText: 'Offline Bot',
      };
    }

    return { kind: 'empty' as const, id: `mp-empty-${i}` };
  });

  // Shared context-sensitive drawer content (used by Portrait Bottom Sheet, Landscape Side Drawer, and Desktop Panel)
  const renderPanelContent = (tab: LobbyTab) => {
    if (tab === 'play') {
      return (
        <div className="space-y-3 text-xs">
          {isInRoom && room && (
            <div className="p-2.5 rounded-sm bg-white/[0.04] border border-orange-500/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] text-zinc-400 uppercase tracking-wider">Room Code</div>
                  <div className="font-mono-num text-xl font-bold tracking-[0.2em] text-orange-400 leading-none mt-0.5">
                    {room.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="ms-btn min-h-[36px] px-3 rounded-sm bg-white/10 hover:bg-white/16 text-white text-[11px] font-semibold flex items-center gap-1.5"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
              {room.status === 'countdown' && (
                <div className="text-center py-1 rounded-sm bg-orange-500/20 border border-orange-500/50 font-display font-bold text-sm text-orange-300 tracking-wider">
                  MATCH STARTING IN {room.countdown}
                </div>
              )}
              {!mpConnected && (
                <div className="text-[11px] text-amber-300">Reconnecting to server…</div>
              )}
            </div>
          )}

          {/* Squad / Team Slots */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>{effectiveMode === 'practice' ? 'Practice Squad · Offline Bots' : 'Team Slots · Online Players'}</span>
              <span className="font-mono-num">
                {effectiveMode === 'practice'
                  ? '1 You · 5 Offline Bots'
                  : `${isInRoom ? onlineCount : 1}/${MAX_ROOM_PLAYERS} Online`}
              </span>
            </div>
            <div className="space-y-1.5">
              {squadSlots.map((slot) => {
                if (slot.kind === 'player') {
                  return (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-sm bg-white/[0.04] border border-white/10"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={slot.avatarThumb}
                          alt={slot.name}
                          className="w-7 h-7 rounded-xs object-cover object-top border border-white/15 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate text-xs leading-tight">
                            {slot.name}
                          </div>
                          <div className="text-[10px] text-zinc-400 leading-tight flex items-center gap-1.5">
                            <span
                              className="w-1.5 h-1.5 rounded-full inline-block shrink-0"
                              style={{ backgroundColor: slot.skinColor }}
                            />
                            {slot.weapon} · {slot.isOnline ? 'Connected' : 'Offline'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-semibold whitespace-nowrap ${
                          !slot.isOnline
                            ? 'text-amber-300'
                            : slot.isReady
                              ? 'text-orange-400'
                              : 'text-zinc-400'
                        }`}
                      >
                        {slot.statusText}
                      </span>
                    </div>
                  );
                }
                if (slot.kind === 'bot') {
                  return (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-sm bg-white/[0.02] border border-white/8"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-zinc-300 truncate text-[11px]">{slot.name}</div>
                        <div className="text-[10px] text-zinc-500">{slot.weapon} · Practice target</div>
                      </div>
                      <span className="text-[10px] text-zinc-500 whitespace-nowrap">{slot.statusText}</span>
                    </div>
                  );
                }
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={handleCopyInvite}
                    className="ms-btn w-full min-h-[40px] flex items-center justify-between px-2.5 py-2 rounded-sm border border-dashed border-white/16 hover:border-orange-500/45 bg-transparent hover:bg-white/[0.03] text-zinc-400 hover:text-white"
                  >
                    <span className="flex items-center gap-2 text-[11px]">
                      <Plus className="w-3.5 h-3.5" />
                      Empty Slot
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-orange-400">Invite</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Room Actions */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            {!isInRoom ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={mpBusy}
                  onClick={onCreateRoom}
                  className="ms-btn min-h-[40px] px-2 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-white font-semibold text-[11px] flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5 text-orange-400" />
                  Create Room
                </button>
                <button
                  type="button"
                  onClick={onOpenJoinRoom}
                  className="ms-btn min-h-[40px] px-2 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-zinc-200 font-semibold text-[11px] flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 text-zinc-400" />
                  Join Room
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onLeaveRoom}
                className="ms-btn w-full min-h-[40px] rounded-sm border border-white/14 hover:border-red-400/50 text-zinc-300 hover:text-red-200 font-semibold text-[11px]"
              >
                Leave Room
              </button>
            )}
            {mpError && (
              <p className="text-[11px] text-orange-200 bg-orange-950/60 border border-orange-500/45 rounded-sm px-2.5 py-2 leading-snug">
                {mpError}
              </p>
            )}
          </div>

          {/* Match Summary */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400">Match Duration</span>
              <span className="font-mono-num text-white">3:00</span>
            </div>
            {effectiveMode === 'practice' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400">Target Distance</span>
                  <span className="font-mono-num text-orange-400">{settings.targetDistance}m</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={22}
                  step={1}
                  value={settings.targetDistance}
                  onChange={(e) => onUpdateSettings({ targetDistance: Number(e.target.value) })}
                  className="ms-slider"
                />
              </div>
            )}
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400">Aim Control</span>
              <span className="text-zinc-200 uppercase font-mono-num text-[10px]">
                {motionState.status === 'desktop' ? 'Mouse / KB' : settings.aimMode}
              </span>
            </div>
          </div>
        </div>
      );
    }

    if (tab === 'team') {
      return (
        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="lobby-callsign" className="block text-[11px] text-zinc-400">
              Operative Username
            </label>
            <input
              id="lobby-callsign"
              type="text"
              maxLength={18}
              value={profile.name}
              onChange={(e) => onUpdateProfileName(e.target.value)}
              placeholder="Enter callsign"
              className="w-full h-10 px-3 rounded-sm bg-[#090a0d] border border-white/15 focus:border-orange-500 focus:outline-none text-xs font-semibold text-white"
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Operator</span>
              <span className="text-[10px] text-zinc-500">2 Characters</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {AVATAR_ORDER.map((id) => {
                const a = AVATARS[id];
                const active = profile.avatar === id;
                const thumb = OPERATOR_MEDIA[id].portraitThumb;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectAvatar(id)}
                    className={`ms-btn flex items-center gap-2 p-2 rounded-sm border text-left ${
                      active
                        ? 'bg-orange-500/18 border-orange-400 text-white'
                        : 'bg-white/[0.03] border-white/12 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <img
                      src={thumb}
                      alt={a.name}
                      className="w-9 h-10 rounded-xs object-cover object-top shrink-0 border border-white/15"
                    />
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm leading-none tracking-wide truncate">
                        {a.callsign}
                      </div>
                      <div className="text-[10px] text-zinc-400 mt-1 truncate">
                        {a.role.split(' ')[0]}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Roster</span>
              <span className="font-mono-num">
                {isInRoom ? `${onlineCount}/${MAX_ROOM_PLAYERS} Online` : 'Local Only'}
              </span>
            </div>
            {squadSlots.map((slot) => (
              <div
                key={slot.id}
                className="flex items-center justify-between px-2.5 py-2 rounded-sm bg-white/[0.03] border border-white/8"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {slot.kind === 'empty' ? 'Empty Slot' : slot.name}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {slot.kind === 'player'
                      ? `${slot.weapon} · ${slot.isOnline ? 'Connected' : 'Reconnecting'}`
                      : slot.kind === 'bot'
                        ? `${slot.weapon} · Offline training bot`
                        : 'Share code to invite'}
                  </div>
                </div>
                <span
                  className={`text-[10px] font-semibold ${
                    slot.kind === 'player' && slot.isReady ? 'text-orange-400' : 'text-zinc-500'
                  }`}
                >
                  {slot.kind === 'empty' ? 'Open' : slot.statusText}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            {!isInRoom ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={mpBusy}
                  onClick={onCreateRoom}
                  className="ms-btn min-h-[42px] rounded-sm bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-white font-display font-bold uppercase tracking-[0.06em] text-sm"
                >
                  {mpBusy ? 'Creating...' : 'Create Room'}
                </button>
                <button
                  type="button"
                  onClick={onOpenJoinRoom}
                  className="ms-btn min-h-[42px] rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/14 text-white font-semibold text-xs"
                >
                  Join Code
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="ms-btn min-h-[40px] rounded-sm bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied' : room?.code}
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="ms-btn min-h-[40px] rounded-sm border border-white/14 hover:border-red-400/50 text-zinc-300 hover:text-red-200 text-xs font-medium"
                >
                  Leave Room
                </button>
              </div>
            )}
            {mpError && (
              <p className="text-[11px] text-orange-200 bg-orange-950/60 border border-orange-500/45 rounded-sm px-2.5 py-2 leading-snug">
                {mpError}
              </p>
            )}
          </div>

          <AssetStatusNotice
            title="Character GLB Asset"
            state={assetReport.characterState}
            expectedPath={assetReport.expectedCharacterPath}
            note="Showing studio key-art render because no rigged human .glb model is bundled in this repo."
          />
        </div>
      );
    }

    if (tab === 'armory') {
      return (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-sm bg-white/[0.04] border border-white/10">
            <div>
              <div className="text-[10px] text-zinc-400 uppercase tracking-wider">Daily Supply</div>
              <div className="font-mono-num text-sm font-bold text-orange-400">+100 CR</div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setInspectSeq((n) => n + 1)}
                className="ms-btn min-h-[36px] px-2.5 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-zinc-200 text-[11px] font-semibold flex items-center gap-1"
                title="Trigger 3D weapon inspection animation"
              >
                <RotateCw className="w-3.5 h-3.5 text-orange-400" />
                Inspect
              </button>
              <button
                type="button"
                disabled={!dailyAvailable}
                onClick={onClaimDaily}
                className="ms-btn min-h-[36px] px-3 rounded-sm bg-orange-500 hover:bg-orange-400 disabled:bg-white/8 disabled:text-zinc-500 text-white text-[11px] font-bold flex items-center gap-1"
              >
                <Gift className="w-3.5 h-3.5" />
                {dailyAvailable ? 'Claim' : 'Claimed'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Primary Weapon</span>
              <span className="font-mono-num text-[10px] text-zinc-500">{WEAPON_ORDER.length} Models</span>
            </div>
            {WEAPON_ORDER.map((w) => {
              const def = WEAPONS[w];
              const unlocked = profile.unlockedWeapons.includes(w) || def.unlockCost === 0;
              const active = profile.weapon === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => (unlocked ? onSelectWeapon(w) : onUnlockWeapon(w))}
                  className={`ms-btn w-full text-left p-2.5 rounded-sm border ${
                    active
                      ? 'bg-orange-500/15 border-orange-500/70'
                      : unlocked
                        ? 'bg-white/[0.03] border-white/10 hover:border-white/25'
                        : 'bg-white/[0.02] border-amber-500/25 hover:border-amber-400/55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-display font-bold uppercase tracking-[0.06em] text-sm text-white block truncate">
                        {def.name}
                      </span>
                      <span className="text-[10px] text-zinc-500 block leading-none mt-0.5">{def.category}</span>
                    </div>
                    {!unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono-num font-bold text-amber-300 whitespace-nowrap">
                        <Lock className="w-3 h-3" />
                        Unlock {def.unlockCost} CR
                      </span>
                    ) : (
                      <span className={`text-[10px] font-semibold whitespace-nowrap ${active ? 'text-orange-400' : 'text-zinc-500'}`}>
                        {active ? 'Equipped' : 'Equip'}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono-num text-[10px] text-zinc-400">
                    <span>DMG {def.damage}</span>
                    <span>MAG {def.magSize}</span>
                    <span>{Math.round(60000 / def.fireRateMs)} RPM</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <StatBar label="Damage" value={selectedWeaponDef.damage} max={80} />
            <StatBar label="Fire Rate" value={Math.round(60000 / selectedWeaponDef.fireRateMs)} max={520} />
            <StatBar label="Magazine" value={selectedWeaponDef.magSize} max={30} />
            <StatBar label="Range" value={selectedWeaponDef.range} max={135} />
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Weapon Finish</span>
              <span className="text-[10px] text-orange-400 font-medium">{selectedWeaponSkinDef.finishLabel}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {WEAPON_SKIN_ORDER.map((ws) => {
                const def = WEAPON_SKINS[ws];
                const active = profile.weaponSkin === ws;
                return (
                  <button
                    key={ws}
                    type="button"
                    onClick={() => onSelectWeaponSkin(ws)}
                    className={`ms-btn min-h-[38px] flex items-center gap-2 px-2 py-1.5 rounded-sm border text-left ${
                      active
                        ? 'bg-orange-500/12 border-orange-500/75 text-white'
                        : 'bg-white/[0.02] border-white/10 hover:border-white/25 text-zinc-300'
                    }`}
                  >
                    <span className="flex shrink-0 border border-white/20 rounded-xs overflow-hidden">
                      <span className="w-2.5 h-3.5" style={{ backgroundColor: def.swatchPrimary }} />
                      <span className="w-1.5 h-3.5" style={{ backgroundColor: def.swatchSecondary }} />
                    </span>
                    <span className="text-[11px] font-medium truncate">{def.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="text-[11px] text-zinc-400">Operator Suit Accent</div>
            <div className="grid grid-cols-2 gap-1.5">
              {SKIN_ORDER.map((s) => {
                const def = SKINS[s];
                const active = profile.skin === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSelectSkin(s)}
                    className={`ms-btn min-h-[38px] flex items-center gap-2 px-2 py-2 rounded-sm border text-left ${
                      active
                        ? 'bg-white/[0.08] border-orange-500/75 text-white'
                        : 'bg-white/[0.02] border-white/10 hover:border-white/25 text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-xs shrink-0 border border-white/20"
                      style={{ backgroundColor: def.primary }}
                    />
                    <span className="text-[11px] font-medium truncate">{def.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <AssetStatusNotice
            title="Weapon GLB Asset"
            state={assetReport.weaponState}
            expectedPath={assetReport.expectedWeaponPath}
            note="GLB Missing · Procedural PBR weapon & finish turntable active until a rigged .glb file is bundled."
          />
        </div>
      );
    }

    if (tab === 'missions') {
      return (
        <div className="space-y-2.5 text-xs">
          <div className="text-[11px] text-zinc-400 flex items-center justify-between">
            <span>Career Record</span>
            <span className="font-mono-num text-zinc-200">
              {profile.matchesPlayed} Matches · {profile.totalElims} Elims
            </span>
          </div>
          {missions.map((m) => {
            const done = m.progress >= m.target;
            const claimed = profile.claimedMissions.includes(m.id);
            const pct = Math.round((m.progress / m.target) * 100);
            return (
              <div key={m.id} className="p-2.5 rounded-sm bg-white/[0.03] border border-white/10 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-white text-xs leading-tight">{m.title}</div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">{m.detail}</div>
                  </div>
                  <span className="font-mono-num text-[10px] text-orange-400 whitespace-nowrap">
                    +{m.coins} CR
                  </span>
                </div>
                <div className="h-[3px] w-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full ${done ? 'bg-orange-500' : 'bg-zinc-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-[10px] text-zinc-400">
                    {m.progress} / {m.target}
                  </span>
                  {claimed ? (
                    <span className="text-[10px] text-zinc-500 font-semibold">Claimed</span>
                  ) : done ? (
                    <button
                      type="button"
                      onClick={() => onClaimMission(m.id, m.coins, m.xp)}
                      className="ms-btn min-h-[32px] px-2.5 rounded-sm bg-orange-500 hover:bg-orange-400 text-white text-[10px] font-bold"
                    >
                      Claim +{m.xp} XP
                    </button>
                  ) : (
                    <span className="text-[10px] text-zinc-500">In progress</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    return (
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-1.5">
          <CompactToggle
            label="Sound FX"
            checked={settings.soundEnabled}
            onChange={(v) => onUpdateSettings({ soundEnabled: v })}
          />
          <CompactToggle
            label="Reduced Motion"
            checked={settings.reducedMotion}
            onChange={(v) => onUpdateSettings({ reducedMotion: v })}
          />
          <CompactToggle
            label="Screen Shake"
            checked={settings.screenShakeEnabled}
            onChange={(v) => onUpdateSettings({ screenShakeEnabled: v })}
          />
          <CompactToggle
            label="Haptics"
            checked={settings.hapticsEnabled}
            onChange={(v) => onUpdateSettings({ hapticsEnabled: v })}
          />
          <CompactToggle
            label="Touch Controls"
            checked={settings.touchControls}
            onChange={(v) => onUpdateSettings({ touchControls: v })}
          />
          <CompactToggle
            label="FPS Counter"
            checked={settings.showFps}
            onChange={(v) => onUpdateSettings({ showFps: v })}
          />
        </div>

        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="flex justify-between text-[11px]">
            <span className="text-zinc-400">Sound Volume</span>
            <span className="font-mono-num text-orange-400">{Math.round(settings.soundVolume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.soundVolume}
            onChange={(e) =>
              onUpdateSettings({ soundVolume: Number(e.target.value), soundEnabled: Number(e.target.value) > 0 })
            }
            className="ms-slider"
          />
        </div>

        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="text-[11px] text-zinc-400">Graphics Quality</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['LOW', 'MEDIUM', 'HIGH'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onUpdateSettings({ graphicsQuality: q })}
                className={`ms-btn min-h-[36px] rounded-sm border text-[10px] font-bold tracking-wider ${
                  settings.graphicsQuality === q
                    ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                    : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Weapon View</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ weaponOffsetX: 0, weaponOffsetY: 0, weaponScale: 1, weaponFov: 52 })
              }
              className="text-[10px] font-semibold text-orange-400 hover:text-orange-300"
            >
              Reset
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-zinc-400">Weapon FOV</span>
                <span className="font-mono-num text-orange-400">{Math.round(settings.weaponFov)}°</span>
              </div>
              <input
                type="range"
                min={40}
                max={70}
                step={1}
                value={settings.weaponFov}
                onChange={(e) => onUpdateSettings({ weaponFov: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-zinc-400">Scale</span>
                <span className="font-mono-num text-orange-400">{Math.round(settings.weaponScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.25}
                step={0.02}
                value={settings.weaponScale}
                onChange={(e) => onUpdateSettings({ weaponScale: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-zinc-400">Horizontal</span>
                <span className="font-mono-num text-orange-400">
                  {settings.weaponOffsetX > 0 ? '+' : ''}
                  {Math.round(settings.weaponOffsetX * 100)}
                </span>
              </div>
              <input
                type="range"
                min={-0.12}
                max={0.12}
                step={0.01}
                value={settings.weaponOffsetX}
                onChange={(e) => onUpdateSettings({ weaponOffsetX: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-zinc-400">Vertical</span>
                <span className="font-mono-num text-orange-400">
                  {settings.weaponOffsetY > 0 ? '+' : ''}
                  {Math.round(settings.weaponOffsetY * 100)}
                </span>
              </div>
              <input
                type="range"
                min={-0.1}
                max={0.1}
                step={0.01}
                value={settings.weaponOffsetY}
                onChange={(e) => onUpdateSettings({ weaponOffsetY: Number(e.target.value) })}
                className="ms-slider"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="text-[11px] text-zinc-400">Aim Mode</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['touch', 'motion', 'hybrid'] as AimMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onUpdateSettings({ aimMode: m })}
                className={`ms-btn min-h-[36px] rounded-sm border text-[10px] font-semibold uppercase ${
                  settings.aimMode === m
                    ? 'bg-orange-500/20 border-orange-500 text-white'
                    : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {motionState.status !== 'desktop' && (
            <div className="flex gap-1.5 pt-1">
              {!motionState.enabled ? (
                <button
                  type="button"
                  onClick={onEnableMotion}
                  className="ms-btn flex-1 min-h-[38px] rounded-sm bg-white/10 hover:bg-white/16 text-white text-[11px] font-semibold"
                >
                  Enable Motion
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onCalibrateMotion}
                    className="ms-btn flex-1 min-h-[38px] rounded-sm bg-orange-500/20 border border-orange-500/50 text-orange-200 text-[11px] font-semibold"
                  >
                    Calibrate
                  </button>
                  <button
                    type="button"
                    onClick={onDisableMotion}
                    className="ms-btn px-3 min-h-[38px] rounded-sm border border-white/12 text-zinc-300 text-[11px]"
                  >
                    Off
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[11px]">
          <button
            type="button"
            onClick={onOpenHowTo}
            className="text-zinc-300 hover:text-orange-400 flex items-center gap-1 min-h-[32px]"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Controls Guide
          </button>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="text-zinc-300 hover:text-orange-400 flex items-center gap-1 min-h-[32px]"
          >
            <Shield className="w-3.5 h-3.5" />
            Privacy
          </button>
        </div>
      </div>
    );
  };

  const panelTitle =
    activeTab === 'play'
      ? effectiveMode === 'practice'
        ? 'AR Practice'
        : 'Private Room'
      : activeTab === 'team'
        ? 'Squad & Rooms'
        : activeTab === 'armory'
          ? 'Armory Loadout'
          : activeTab === 'missions'
            ? 'Field Missions'
            : 'Quick Settings';

  const panelMeta =
    activeTab === 'play'
      ? isInRoom
        ? `${onlineCount}/${MAX_ROOM_PLAYERS} Online`
        : effectiveMode === 'practice'
          ? 'Offline'
          : `${MAX_ROOM_PLAYERS} Players`
      : activeTab === 'team'
        ? isInRoom
          ? room?.code || 'Lobby'
          : 'Lobby'
        : activeTab === 'armory'
          ? `${profile.coins} CR`
          : activeTab === 'missions'
            ? `${missions.filter((m) => m.progress >= m.target).length}/${missions.length}`
            : settings.graphicsQuality;

  const onlineStatusLabel = mpConnected ? 'Online' : 'Offline';

  return (
    <div
      className={`fixed inset-0 z-10 overflow-hidden transition-opacity duration-300 ${
        transitioning ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Orientation-matched hangar backdrop + GLB-ready Three.js showcase */}
      <LobbyStage3D
        viewMode={activeTab === 'armory' ? 'weapon' : 'operator'}
        avatar={profile.avatar}
        skin={profile.skin}
        weapon={profile.weapon}
        weaponSkin={profile.weaponSkin}
        inspectTrigger={inspectSeq}
        reducedMotion={settings.reducedMotion}
        onAssetStatus={setAssetReport}
      />

      {/* Shared Notifications Popover */}
      {notifOpen && (
        <div
          data-lobby-ui="true"
          className="ms-modal-in fixed top-14 right-3 z-50 w-[min(19rem,calc(100vw-1.5rem))] ms-lobby-panel rounded-sm p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-display font-bold uppercase tracking-[0.08em] text-sm text-white">
              Notifications
            </span>
            <button
              type="button"
              onClick={() => setNotifOpen(false)}
              className="text-zinc-400 hover:text-white p-1"
              aria-label="Close notifications"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto ms-scroll">
            {notifications.map((n) => (
              <div key={n.id} className="p-2.5 rounded-sm bg-white/[0.03] border border-white/10 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">{n.title}</span>
                  {n.action && (
                    <button
                      type="button"
                      onClick={n.action}
                      className="text-[10px] font-bold uppercase tracking-wider text-orange-400 hover:text-orange-300"
                    >
                      {n.actionLabel}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 leading-snug">{n.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LAYOUT 1: MOBILE PORTRAIT (360px / 390px / 430px dedicated shell)     */}
      {/* ===================================================================== */}
      {isPortraitPhone && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between safe-hud-pad !p-0">
          {/* Top Compact Profile Header */}
          <header
            data-lobby-ui="true"
            className="pointer-events-auto flex items-center justify-between gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 bg-gradient-to-b from-[#08090c]/92 via-[#08090c]/70 to-transparent"
          >
            <button
              type="button"
              onClick={() => onTabChange('team')}
              className="ms-btn flex items-center gap-2 min-w-0 min-h-[42px] text-left"
              aria-label="Open profile and squad"
            >
              <img
                src={profileThumb}
                alt={profile.name}
                className="w-9 h-9 rounded-sm object-cover object-top border border-white/20 bg-zinc-900 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 leading-none">
                  <span className="font-display font-bold text-base tracking-[0.04em] text-white uppercase truncate max-w-[110px]">
                    {profile.name}
                  </span>
                  <span className="font-mono-num text-[10px] text-orange-400 font-semibold shrink-0">
                    L{lvl.level}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                      mpConnected ? 'bg-emerald-400' : 'bg-zinc-500'
                    }`}
                  />
                  <span className="text-[10px] text-zinc-400 leading-none">{onlineStatusLabel}</span>
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('armory')}
                className="ms-btn ms-lobby-panel h-9 px-2.5 rounded-sm flex items-center gap-1 text-white"
              >
                <Coins className="w-3.5 h-3.5 text-orange-400" />
                <span className="font-mono-num text-xs font-bold">{profile.coins}</span>
              </button>
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="ms-btn ms-lobby-panel relative h-9 w-9 rounded-sm flex items-center justify-center text-zinc-200"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-0.5 rounded-sm bg-orange-500 text-[9px] font-mono-num font-bold text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                className="ms-btn ms-lobby-panel h-9 w-9 rounded-sm flex items-center justify-center text-zinc-200"
                aria-label={settings.soundEnabled ? 'Mute sound' : 'Unmute sound'}
              >
                {settings.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-orange-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-zinc-500" />
                )}
              </button>
            </div>
          </header>

          {/* Central Unobstructed Operator / Armory Stage */}
          <div className="flex-1 min-h-0 flex flex-col justify-between px-3 py-1">
            {activeTab === 'play' ? (
              <div className="flex items-center justify-between">
                <TitleLogo compact animate={!settings.reducedMotion} />
                <span className="px-2 py-0.5 rounded-sm bg-[#090a0d]/82 border border-white/12 text-[10px] font-mono-num text-zinc-300 uppercase">
                  {selectedAvatarDef.callsign} · {selectedWeaponDef.shortName}
                </span>
              </div>
            ) : (
              <div className="text-center pt-1">
                <span className="px-2.5 py-1 rounded-sm bg-[#090a0d]/82 border border-white/12 font-display font-bold uppercase tracking-[0.12em] text-sm text-white">
                  {activeTab === 'armory'
                    ? `${selectedWeaponDef.name} · ${selectedWeaponSkinDef.name}`
                    : `${selectedAvatarDef.name} · ${panelTitle}`}
                </span>
              </div>
            )}

            {/* Operator Identity Caption directly above bottom controls when on PLAY */}
            {activeTab === 'play' && (
              <div className="text-center pb-2 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
                <div className="font-display font-bold uppercase tracking-[0.14em] text-2xl text-white leading-none">
                  {selectedAvatarDef.name}
                </div>
                <div className="mt-1 flex items-center justify-center gap-2 text-[11px] text-zinc-300">
                  <span>{selectedAvatarDef.role}</span>
                  <span className="text-white/30">·</span>
                  <span>{selectedSkinDef.name}</span>
                  <span className="text-white/30">·</span>
                  <span className="text-orange-400 font-semibold">{selectedWeaponDef.shortName}</span>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Secondary Drawer Sheet (Team / Armory / Missions / Settings) */}
          {activeTab !== 'play' && (
            <section
              key={activeTab}
              data-lobby-ui="true"
              className="ms-sheet-in pointer-events-auto mx-2 mb-1.5 ms-lobby-panel rounded-t-md rounded-b-sm max-h-[52vh] flex flex-col overflow-hidden"
            >
              <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="font-display font-bold uppercase tracking-[0.1em] text-base text-white leading-none">
                    {panelTitle}
                  </h2>
                  <span className="font-mono-num text-[10px] text-orange-400">{panelMeta}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('play')}
                  className="ms-btn p-1.5 -mr-1 text-zinc-400 hover:text-white"
                  aria-label="Close panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto ms-scroll p-3">
                {renderPanelContent(activeTab)}
              </div>
            </section>
          )}

          {/* Thumb-Zone CTA + Mode Switch + Compact Bottom Nav */}
          <div
            data-lobby-ui="true"
            className="pointer-events-auto bg-gradient-to-t from-[#07080b] via-[#07080b]/96 to-[#07080b]/82 border-t border-white/10"
          >
            {/* Compact Mode + Start Battle Bar */}
            {activeTab === 'play' && (
              <div className="px-3 pt-2.5 pb-2 space-y-2">
                {isInRoom && room ? (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-sm bg-white/[0.04] border border-orange-500/40 text-xs">
                    <span className="font-mono-num font-bold tracking-[0.18em] text-orange-400">
                      {room.code}
                    </span>
                    <span className="text-[11px] text-zinc-300">
                      {onlineCount}/{MAX_ROOM_PLAYERS} Online
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className="text-[11px] font-semibold text-white flex items-center gap-1"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCode ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="grid grid-cols-2 bg-white/[0.05] border border-white/10 rounded-sm p-0.5 flex-1">
                      <button
                        type="button"
                        onClick={() => onModeChange('practice')}
                        className={`ms-btn min-h-[36px] rounded-xs font-display font-bold uppercase tracking-[0.08em] text-xs ${
                          effectiveMode === 'practice' ? 'bg-white/15 text-white' : 'text-zinc-400'
                        }`}
                      >
                        Practice
                      </button>
                      <button
                        type="button"
                        onClick={() => onModeChange('multiplayer')}
                        className={`ms-btn min-h-[36px] rounded-xs font-display font-bold uppercase tracking-[0.08em] text-xs ${
                          effectiveMode === 'multiplayer' ? 'bg-white/15 text-white' : 'text-zinc-400'
                        }`}
                      >
                        Multiplayer
                      </button>
                    </div>
                    {effectiveMode === 'multiplayer' && (
                      <button
                        type="button"
                        onClick={onOpenJoinRoom}
                        className="ms-btn min-h-[40px] px-3 rounded-sm bg-white/[0.06] border border-white/14 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Join Code
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={primaryDisabled}
                  onClick={handlePrimaryAction}
                  className="ms-btn ms-lobby-cta w-full h-12 text-white disabled:opacity-45 disabled:grayscale flex items-center justify-center gap-2.5"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span className="font-display font-bold uppercase tracking-[0.12em] text-xl leading-none">
                    {primaryLabel}
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.08em] text-orange-100/90 hidden min-[380px]:inline">
                    {primarySub}
                  </span>
                </button>
              </div>
            )}

            {/* Fixed 5-Tab Bottom Navigation Bar */}
            <nav
              aria-label="Lobby navigation"
              className="grid grid-cols-5 border-t border-white/8 pb-[env(safe-area-inset-bottom)]"
            >
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTabChange(item.id)}
                    className={`ms-btn relative flex flex-col items-center justify-center h-14 gap-1 ${
                      active ? 'text-orange-400' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-0 inset-x-3 h-[2px] bg-orange-500" aria-hidden="true" />
                    )}
                    <span className="relative">
                      {item.icon}
                      {item.dot && !active && (
                        <span className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-orange-500" />
                      )}
                    </span>
                    <span className="text-[10px] font-display font-bold uppercase tracking-[0.08em] leading-none">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LAYOUT 2: MOBILE LANDSCAPE (e.g. 844×390)                             */}
      {/* ===================================================================== */}
      {isLandscapePhone && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2 safe-hud-pad gap-1.5">
          {/* Compact Top Horizontal Navigation Bar */}
          <header
            data-lobby-ui="true"
            className="pointer-events-auto flex items-center justify-between gap-2 shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <TitleLogo compact animate={!settings.reducedMotion} showArTag={false} />
              <button
                type="button"
                onClick={() => onTabChange('team')}
                className="ms-btn flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-sm bg-[#090a0d]/80 border border-white/12 min-w-0"
              >
                <img
                  src={profileThumb}
                  alt={profile.name}
                  className="w-6 h-6 rounded-xs object-cover object-top shrink-0"
                />
                <span className="font-display font-bold text-xs text-white uppercase truncate max-w-[78px]">
                  {profile.name}
                </span>
                <span className="font-mono-num text-[9px] text-orange-400">L{lvl.level}</span>
              </button>
            </div>

            <nav aria-label="Lobby navigation" className="flex items-center gap-0.5 bg-[#090a0d]/82 border border-white/12 rounded-sm p-0.5">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTabChange(item.id)}
                    className={`ms-btn px-2.5 h-8 rounded-xs font-display font-bold uppercase tracking-[0.08em] text-xs flex items-center gap-1 whitespace-nowrap ${
                      active ? 'bg-orange-500 text-white' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('armory')}
                className="ms-btn ms-lobby-panel h-8 px-2 rounded-sm flex items-center gap-1 text-white"
              >
                <Coins className="w-3 h-3 text-orange-400" />
                <span className="font-mono-num text-[11px] font-bold">{profile.coins}</span>
              </button>
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="ms-btn ms-lobby-panel relative h-8 w-8 rounded-sm flex items-center justify-center text-zinc-200"
                aria-label="Notifications"
              >
                <Bell className="w-3.5 h-3.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] rounded-sm bg-orange-500 text-[9px] font-mono-num font-bold text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                className="ms-btn ms-lobby-panel h-8 w-8 rounded-sm flex items-center justify-center text-zinc-200"
                aria-label="Toggle sound"
              >
                {settings.soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-orange-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
                )}
              </button>
            </div>
          </header>

          {/* Landscape Split: Operator Wide Left/Center + Right Drawer */}
          <div className="flex-1 min-h-0 flex items-stretch justify-between gap-2.5">
            <div className="flex-1 min-w-0 flex flex-col justify-end pb-1 pl-1 pointer-events-none">
              <div className="drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                <div className="font-display font-bold uppercase tracking-[0.12em] text-xl text-white leading-none">
                  {activeTab === 'armory' ? selectedWeaponDef.name : selectedAvatarDef.name}
                </div>
                <div className="text-[11px] text-zinc-300 mt-0.5">
                  {activeTab === 'armory'
                    ? `${selectedWeaponSkinDef.name} · DMG ${selectedWeaponDef.damage} · MAG ${selectedWeaponDef.magSize} · Drag or Inspect`
                    : `${selectedAvatarDef.role} · ${selectedSkinDef.name} · ${selectedWeaponDef.shortName}`}
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-1.5 w-[278px] shrink-0 min-h-0">
              <aside
                key={activeTab}
                data-lobby-ui="true"
                className="ms-panel-in pointer-events-auto ms-lobby-panel rounded-sm flex-1 min-h-0 flex flex-col overflow-hidden"
              >
                <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between shrink-0">
                  <h2 className="font-display font-bold uppercase tracking-[0.1em] text-sm text-white leading-none">
                    {panelTitle}
                  </h2>
                  <span className="font-mono-num text-[10px] text-zinc-400">{panelMeta}</span>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto ms-scroll p-2.5">
                  {renderPanelContent(activeTab)}
                </div>
              </aside>

              {/* Bottom-Right Mode + Primary Action */}
              <div data-lobby-ui="true" className="pointer-events-auto flex items-center gap-1.5 shrink-0">
                {!isInRoom && (
                  <div className="ms-lobby-panel rounded-sm p-0.5 flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => onModeChange('practice')}
                      className={`ms-btn px-2 h-9 rounded-xs font-display font-bold uppercase tracking-[0.06em] text-[11px] ${
                        effectiveMode === 'practice' ? 'bg-white/15 text-white' : 'text-zinc-400'
                      }`}
                    >
                      Prac
                    </button>
                    <button
                      type="button"
                      onClick={() => onModeChange('multiplayer')}
                      className={`ms-btn px-2 h-9 rounded-xs font-display font-bold uppercase tracking-[0.06em] text-[11px] ${
                        effectiveMode === 'multiplayer' ? 'bg-white/15 text-white' : 'text-zinc-400'
                      }`}
                    >
                      Multi
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  disabled={primaryDisabled}
                  onClick={handlePrimaryAction}
                  className="ms-btn ms-lobby-cta flex-1 h-10 px-3 text-white disabled:opacity-45 flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span className="font-display font-bold uppercase tracking-[0.1em] text-base leading-none">
                    {primaryLabel}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LAYOUT 3: TABLET & DESKTOP (clean 3-zone AAA hangar composition)      */}
      {/* ===================================================================== */}
      {layoutMode === 'desktop' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 lg:p-6 safe-hud-pad">
          {/* Top Bar */}
          <header
            data-lobby-ui="true"
            className="pointer-events-auto flex items-center justify-between gap-4 shrink-0"
          >
            <div className="flex items-center gap-5 min-w-0">
              <TitleLogo compact animate={!settings.reducedMotion} />
              <div className="h-7 w-px bg-white/12 shrink-0" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onTabChange('team')}
                className="ms-btn flex items-center gap-2.5 px-2 py-1 rounded-sm hover:bg-white/[0.05] text-left min-w-0"
              >
                <img
                  src={profileThumb}
                  alt={profile.name}
                  className="w-9 h-9 rounded-sm object-cover object-top border border-white/20 bg-zinc-900 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 leading-none">
                    <span className="font-display font-bold text-base tracking-[0.04em] text-white uppercase truncate max-w-[130px]">
                      {profile.name}
                    </span>
                    <span className="font-mono-num text-[10px] text-orange-400 font-semibold">
                      LVL {lvl.level}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="w-16 h-[2px] bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-orange-500"
                        style={{ width: `${Math.max(8, Math.round(lvl.ratio * 100))}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-zinc-400 flex items-center gap-1 whitespace-nowrap">
                      <span
                        className={`inline-block w-1.5 h-1.5 rounded-full ${
                          mpConnected ? 'bg-emerald-400' : 'bg-zinc-500'
                        }`}
                      />
                      {onlineStatusLabel}
                    </span>
                  </div>
                </div>
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('armory')}
                className="ms-btn ms-lobby-panel h-9 px-3 rounded-sm hover:border-orange-500/45 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Coins className="w-3.5 h-3.5 text-orange-400" />
                <span className="font-mono-num text-xs font-bold text-white">{profile.coins}</span>
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider">CR</span>
              </button>
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="ms-btn ms-lobby-panel relative h-9 w-9 rounded-sm hover:border-white/25 flex items-center justify-center text-zinc-200"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-0.5 rounded-sm bg-orange-500 text-[9px] font-mono-num font-bold text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onTabChange('settings')}
                className={`ms-btn ms-lobby-panel h-9 w-9 rounded-sm flex items-center justify-center ${
                  activeTab === 'settings'
                    ? 'border-orange-500/70 text-orange-400'
                    : 'hover:border-white/25 text-zinc-200'
                }`}
                aria-label="Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                className="ms-btn ms-lobby-panel h-9 w-9 rounded-sm hover:border-white/25 flex items-center justify-center text-zinc-200"
                aria-label={settings.soundEnabled ? 'Mute sound' : 'Unmute sound'}
              >
                {settings.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-orange-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-zinc-500" />
                )}
              </button>
            </div>
          </header>

          {/* Middle 3-Zone Composition */}
          <div className="flex-1 min-h-0 flex items-stretch justify-between gap-4 py-3">
            {/* Left Vertical Rail */}
            <nav
              data-lobby-ui="true"
              aria-label="Lobby navigation"
              className="pointer-events-auto flex flex-col justify-center gap-1.5 w-[150px] lg:w-[164px] shrink-0"
            >
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTabChange(item.id)}
                    className={`ms-btn relative flex items-center justify-between px-3.5 py-3 rounded-sm text-left border ${
                      active
                        ? 'bg-[#14171e]/95 border-orange-500/60 text-white'
                        : 'bg-[#0b0d11]/60 border-transparent hover:bg-white/[0.06] hover:border-white/12 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className={active ? 'text-orange-400' : 'text-zinc-500'}>{item.icon}</span>
                      <span className="font-display font-bold uppercase tracking-[0.11em] text-[15px]">
                        {item.label}
                      </span>
                    </span>
                    {item.dot && !active && (
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-500" aria-hidden="true" />
                    )}
                    {active && (
                      <span className="absolute right-0 top-2 bottom-2 w-[2px] bg-orange-500" aria-hidden="true" />
                    )}
                  </button>
                );
              })}

              {/* Optional Camera Battle Preview Panel tucked cleanly beneath Left Panel on Play tab */}
              {activeTab === 'play' && (
                <div className="mt-2.5 ms-lobby-panel rounded-sm overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPreviewExpanded((v) => !v)}
                    className="group relative block w-full h-16 overflow-hidden text-left"
                  >
                    <img
                      src={arModePreview}
                      alt="Camera Battle Preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-75 group-hover:opacity-95 group-hover:scale-105 transition-all duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                    <div className="absolute inset-x-2 bottom-1.5 flex items-center justify-between">
                      <span className="font-display font-semibold uppercase tracking-[0.08em] text-[11px] text-white flex items-center gap-1">
                        <Camera className="w-3 h-3 text-orange-400" />
                        AR Preview
                      </span>
                      {previewExpanded ? (
                        <EyeOff className="w-3 h-3 text-zinc-300" />
                      ) : (
                        <Eye className="w-3 h-3 text-zinc-300" />
                      )}
                    </div>
                  </button>
                  {previewExpanded && (
                    <div className="p-2 text-[10px] text-zinc-300 leading-snug border-t border-white/10">
                      Opens live rear camera (webcam on desktop) only when you start a match. Video never leaves your device.
                    </div>
                  )}
                </div>
              )}
            </nav>

            {/* Unobstructed Center Hero Operator / Armory Weapon Stage */}
            <div className="flex-1 min-w-0 flex flex-col justify-end items-center pb-1 pointer-events-none">
              <div className="text-center space-y-0.5 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
                <div className="font-display font-bold uppercase tracking-[0.14em] text-2xl text-white leading-none">
                  {activeTab === 'armory' ? selectedWeaponDef.name : selectedAvatarDef.name}
                </div>
                <div className="flex items-center justify-center gap-2 text-xs text-zinc-300">
                  <span>
                    {activeTab === 'armory'
                      ? `${selectedWeaponSkinDef.name} · DMG ${selectedWeaponDef.damage} · MAG ${selectedWeaponDef.magSize}`
                      : selectedAvatarDef.role}
                  </span>
                  <span className="text-white/30">·</span>
                  <span>{activeTab === 'armory' ? 'Drag or Inspect' : selectedSkinDef.name}</span>
                  {activeTab !== 'armory' && (
                    <>
                      <span className="text-white/30">·</span>
                      <span className="text-orange-400 font-semibold">{selectedWeaponDef.shortName}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right Tactical Panel */}
            <aside
              key={activeTab}
              data-lobby-ui="true"
              className="ms-panel-in pointer-events-auto ms-lobby-panel rounded-sm w-[288px] lg:w-[318px] shrink-0 flex flex-col overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
                <h2 className="font-display font-bold uppercase tracking-[0.1em] text-base text-white leading-none">
                  {panelTitle}
                </h2>
                <span className="font-mono-num text-[10px] text-zinc-400 uppercase">{panelMeta}</span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto ms-scroll p-3.5">
                {renderPanelContent(activeTab)}
              </div>
            </aside>
          </div>

          {/* Bottom Bar */}
          <footer
            data-lobby-ui="true"
            className="pointer-events-auto flex items-end justify-between gap-3 shrink-0"
          >
            <div className="flex items-center gap-3 text-[11px] text-zinc-400 pb-1">
              <span className="flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-orange-400" />
                Local Rear Camera AR
              </span>
              <span className="text-white/20">·</span>
              <button type="button" onClick={onOpenHowTo} className="hover:text-white transition-colors">
                Controls
              </button>
              <span className="text-white/20">·</span>
              <button type="button" onClick={onOpenPrivacy} className="hover:text-white transition-colors">
                Privacy
              </button>
            </div>

            <div className="ml-auto flex items-end gap-2.5">
              {!isInRoom && (
                <div className="ms-lobby-panel rounded-sm p-1 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onModeChange('practice')}
                    className={`ms-btn px-3 py-1.5 rounded-xs font-display font-bold uppercase tracking-[0.08em] text-xs whitespace-nowrap ${
                      effectiveMode === 'practice' ? 'bg-white/14 text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Practice
                  </button>
                  <button
                    type="button"
                    onClick={() => onModeChange('multiplayer')}
                    className={`ms-btn px-3 py-1.5 rounded-xs font-display font-bold uppercase tracking-[0.08em] text-xs whitespace-nowrap ${
                      effectiveMode === 'multiplayer'
                        ? 'bg-white/14 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Multiplayer
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={primaryDisabled}
                onClick={handlePrimaryAction}
                className="ms-btn ms-lobby-cta h-14 px-9 text-white disabled:opacity-45 disabled:grayscale flex flex-col items-center justify-center leading-none whitespace-nowrap"
              >
                <span className="flex items-center gap-2 font-display font-bold uppercase tracking-[0.12em] text-[1.4rem]">
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  {primaryLabel}
                </span>
                <span className="text-[10px] font-medium tracking-[0.08em] text-orange-100/90 mt-0.5 uppercase">
                  {primarySub}
                </span>
              </button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}

function AssetStatusNotice({
  title,
  state,
  expectedPath,
  note,
}: {
  title: string;
  state: LobbyAssetReport['characterState'];
  expectedPath: string;
  note: string;
}) {
  const label =
    state === 'loaded_glb' ? 'Live GLB' : state === 'loading' ? 'Loading…' : 'GLB Missing';
  return (
    <div className="p-2.5 rounded-sm bg-white/[0.025] border border-white/10 space-y-1 text-[10px]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 font-semibold text-zinc-200">
          <Info className="w-3 h-3 text-orange-400 shrink-0" />
          {title}
        </span>
        <span
          className={`font-mono-num font-bold uppercase ${
            state === 'loaded_glb' ? 'text-emerald-400' : 'text-amber-300'
          }`}
        >
          {label}
        </span>
      </div>
      <p className="text-zinc-400 leading-snug">{note}</p>
      <div className="font-mono-num text-zinc-500 truncate" title={expectedPath}>
        Expected: {expectedPath}
      </div>
    </div>
  );
}

function StatBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[10px]">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono-num text-zinc-200">{value}</span>
      </div>
      <div className="h-[3px] w-full bg-white/10 overflow-hidden">
        <div className="h-full bg-orange-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function CompactToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`ms-btn min-h-[38px] px-2.5 rounded-sm border flex items-center justify-between gap-1 text-[10px] font-medium ${
        checked
          ? 'bg-orange-500/15 border-orange-500/60 text-white'
          : 'bg-white/[0.02] border-white/10 text-zinc-400'
      }`}
    >
      <span className="truncate">{label}</span>
      <span className={`font-mono-num font-bold ${checked ? 'text-orange-400' : 'text-zinc-500'}`}>
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}
