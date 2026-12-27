import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { DEFAULT_HUD_LAYOUT, DEFAULT_UNLOCKED_WEAPONS, WEAPONS, sanitizeName } from './config.ts';
import { gameAudio } from './audio.ts';
import { ARCameraManager, type ARCameraState } from './ar/arCamera.ts';
import { GameEngine } from './game/engine.ts';
import { MultiplayerClient, resolveMultiplayerServerUrl } from './network/multiplayer.ts';
import {
  claimDailyReward,
  claimMissionReward,
  loadProfile,
  loadSettings,
  recordMatchProgress,
  saveProfile,
  saveSettings,
  unlockWeapon,
} from './services/storage.ts';
import { InputController } from './tracking/controls.ts';
import {
  MotionAimController,
  type MotionSensorState,
} from './tracking/motionAim.ts';
import type {
  AimMode,
  AvatarId,
  GameMode,
  GameScreen,
  HudControlId,
  HudSnapshot,
  MatchResultRow,
  MultiplayerDebugInfo,
  PlayerProfile,
  RoomState,
  SettingsState,
  SkinId,
  WeaponId,
  WeaponSkinId,
} from './types.ts';
import { LoadingScreen } from './components/LoadingScreen.tsx';
import { LobbyShell, type LobbyTab } from './components/LobbyShell.tsx';
import { MultiplayerLobby } from './components/MultiplayerLobby.tsx';
import { HUD } from './components/HUD.tsx';
import { VirtualControls } from './components/VirtualControls.tsx';
import {
  ArmoryModal,
  HowToPlayModal,
  JoinRoomModal,
  PauseModal,
  PrivacyModal,
  ResultsModal,
  SettingsModal,
} from './components/Modals.tsx';

type ActiveModal =
  | null
  | 'join'
  | 'settings'
  | 'howto'
  | 'privacy'
  | 'armory';

const INITIAL_HUD: HudSnapshot = {
  health: 100,
  maxHealth: 100,
  score: 0,
  eliminations: 0,
  ammo: WEAPONS.pulse.magSize,
  maxAmmo: WEAPONS.pulse.magSize,
  reloading: false,
  reloadProgress: 0,
  weapon: 'pulse',
  weaponSkin: 'black_steel',
  unlockedWeapons: DEFAULT_UNLOCKED_WEAPONS,
  inspecting: false,
  timeRemaining: 180,
  connectedPlayers: 1,
  shotsFired: 0,
  shotsHit: 0,
  accuracy: 0,
  alive: true,
  respawnSeconds: 0,
  hitMarkerTimer: 0,
  hitMarkerKill: false,
  damageFlash: 0,
  fps: 60,
  feed: [],
  pointerLocked: false,
  targetsActive: 5,
  streak: 0,
  crosshairSpread: 0,
  emptyFeedbackTimer: 0,
  adsActive: false,
  sprinting: false,
};

const INITIAL_AR_CAM: ARCameraState = {
  status: 'idle',
  errorMessage: null,
  facingMode: 'unknown',
  videoWidth: 0,
  videoHeight: 0,
  webXrSupported: false,
};

const INITIAL_MOTION_STATE: MotionSensorState = {
  status: 'idle',
  enabled: false,
  calibrated: false,
  orientation: 'unknown',
  screenAngle: 0,
  source: 'none',
  hasDeviceOrientation: false,
  hasDeviceMotion: false,
  permissionRequired: false,
  lastSampleTs: 0,
  message: null,
  yawDeg: 0,
  pitchDeg: 0,
};

async function enterLandscapeFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen().catch(() => {});
    }
    const orientation = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape').catch(() => {});
    }
  } catch {
    // Graceful no-op when unsupported or blocked by iframe policy
  }
}

function exitFullscreenSafely(): void {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch {
    // ignore
  }
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const arCameraRef = useRef<ARCameraManager | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const inputRef = useRef<InputController | null>(null);
  const motionRef = useRef<MotionAimController | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const screenRef = useRef<GameScreen>('title');
  const settingsRef = useRef<SettingsState>(loadSettings());

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settings, setSettings] = useState<SettingsState>(() => loadSettings());
  const [screen, setScreen] = useState<GameScreen>('title');
  const [mode, setMode] = useState<GameMode>('practice');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [arCamera, setArCamera] = useState<ARCameraState>(INITIAL_AR_CAM);
  const [motionState, setMotionState] = useState<MotionSensorState>(INITIAL_MOTION_STATE);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [mpBusy, setMpBusy] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpConnected, setMpConnected] = useState(false);
  const [mpLobbyOpen, setMpLobbyOpen] = useState(false);
  const [cameraOffByUser, setCameraOffByUser] = useState(false);
  const [joinDefaultCode, setJoinDefaultCode] = useState('');
  const [mpDebug, setMpDebug] = useState<MultiplayerDebugInfo>(() => {
    const resolved = resolveMultiplayerServerUrl();
    return {
      status: 'DISCONNECTED',
      socketId: null,
      playerId: null,
      roomCode: null,
      connectedPlayers: 0,
      serverUrl: resolved.displayUrl,
      lastSyncEvent: 'none',
      lastSyncAt: null,
      pingMs: null,
      usingExternalServer: resolved.isExternal,
    };
  });
  const [resultRows, setResultRows] = useState<MatchResultRow[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [editingHud, setEditingHud] = useState(false);
  const [lobbyTab, setLobbyTab] = useState<LobbyTab>('play');
  const [lobbyTransitioning, setLobbyTransitioning] = useState(false);

  screenRef.current = screen;
  settingsRef.current = settings;

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  useEffect(() => {
    saveSettings(settings);
    gameAudio.configure(
      settings.soundEnabled,
      settings.soundVolume,
      settings.musicEnabled,
      settings.musicVolume
    );
    engineRef.current?.setQuality(settings.graphicsQuality);
    engineRef.current?.setWeaponFraming(
      settings.weaponOffsetX,
      settings.weaponOffsetY,
      settings.weaponScale,
      settings.weaponFov
    );
    engineRef.current?.setTargetDistance(settings.targetDistance);
    motionRef.current?.configure({
      sensitivityX: settings.motionSensX,
      sensitivityY: settings.motionSensY,
      smoothing: settings.motionSmoothing,
      deadzoneDeg: settings.motionDeadzone,
    });
    document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion);
  }, [settings]);

  useEffect(() => {
    saveProfile(profile);
    engineRef.current?.setLocalProfile(
      profile.name,
      profile.skin,
      profile.weapon,
      profile.weaponSkin,
      profile.unlockedWeapons
    );
  }, [profile]);

  // Suspend background AR WebGL rendering whenever the AAA Lobby Hangar is active
  useEffect(() => {
    const inLobby = screen === 'title' || screen === 'lobby';
    engineRef.current?.setLobbySuspended(inLobby);
  }, [screen]);

  // Attach live rear camera <video> element once mounted
  useEffect(() => {
    arCameraRef.current?.attachVideoElement(videoRef.current);
    engineRef.current?.attachCameraVideo(videoRef.current);
  }, []);

  // Initialize AR camera manager, transparent Three.js engine, input controller, and multiplayer client
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const arCam = new ARCameraManager((state) => {
      setArCamera(state);
    });
    arCam.attachVideoElement(videoRef.current);
    arCameraRef.current = arCam;

    const motionCtrl = new MotionAimController((state) => {
      setMotionState(state);
    });
    motionRef.current = motionCtrl;

    const input = new InputController({
      onAimDelta: (dx, dy) => {
        engineRef.current?.applyAimDelta(dx, dy);
      },
      onSelectWeapon: (w) => {
        if (engineRef.current?.selectWeapon(w)) {
          setProfile((p) => ({ ...p, weapon: w }));
        }
      },
      onCycleWeapon: () => {
        const next = engineRef.current?.cycleWeapon();
        if (next) setProfile((p) => ({ ...p, weapon: next }));
      },
      onInspect: () => {
        gameAudio.unlock();
        engineRef.current?.inspectWeapon();
      },
      onToggleAds: () => {
        engineRef.current?.toggleAds();
      },
      onAdsHold: (active) => {
        engineRef.current?.setAds(active);
      },
      onToggleSprint: () => {
        engineRef.current?.toggleSprint();
      },
      onPauseToggle: () => {
        if (screenRef.current === 'playing') {
          setEditingHud(false);
          setScreen('paused');
          gameAudio.setPausedMix(true);
          engineRef.current?.setPaused(true);
          input.setActive(false);
        } else if (screenRef.current === 'paused') {
          setScreen('playing');
          gameAudio.setPausedMix(false);
          engineRef.current?.setPaused(false);
          input.setActive(true);
        }
      },
      onPointerLockChange: (locked) => {
        if (engineRef.current) engineRef.current.input.pointerLocked = locked;
      },
    });
    input.mount(mount);
    inputRef.current = input;

    const mp = new MultiplayerClient({
      onConnect: (id) => {
        setLocalPlayerId(id);
        setMpConnected(true);
        setMpError(null);
      },
      onDisconnect: () => {
        setMpConnected(false);
        if (screenRef.current === 'playing' || screenRef.current === 'lobby') {
          showToast('Connection lost — attempting to reconnect...');
        }
      },
      onDebugChange: (info) => {
        setMpDebug(info);
      },
      onConnectionError: (message) => {
        setMpConnected(false);
        setMpError(message);
      },
      onReconnected: (rejoinedRoom, playerId) => {
        setMpConnected(true);
        setMpError(null);
        setLocalPlayerId(playerId);
        setRoom(rejoinedRoom);
        if (screenRef.current === 'playing') {
          engineRef.current?.syncRoomPlayers(rejoinedRoom.players);
        }
        showToast('Reconnected to room.');
      },
      onPlayerDisconnected: (data) => {
        if (screenRef.current === 'playing' || screenRef.current === 'lobby') {
          showToast(`${data.name || 'Player'} disconnected — waiting 25s to reconnect...`);
        }
      },
      onPlayerReconnected: (data) => {
        if (screenRef.current === 'playing' || screenRef.current === 'lobby') {
          showToast(`${data.name || 'Player'} reconnected.`);
        }
      },
      onRoomState: (nextRoom) => {
        setRoom(nextRoom);
        if (nextRoom.status === 'countdown') {
          gameAudio.playCountdown(false);
        }
        if (screenRef.current === 'playing') {
          engineRef.current?.syncRoomPlayers(nextRoom.players);
        }
      },
      onMatchStarted: async (startedRoom) => {
        gameAudio.playCountdown(true);
        setRoom(startedRoom);
        setMode('multiplayer');
        setActiveModal(null);
        setCameraOffByUser(false);
        await enterLandscapeFullscreen();
        const camOk = await arCam.start();
        setScreen('playing');
        input.setActive(camOk);
        engineRef.current?.startMultiplayer(startedRoom, mp.playerId || '');
        if (!camOk) {
          engineRef.current?.setPaused(true);
        }
      },
      onMatchEnded: (endedRoom) => {
        setRoom(endedRoom);
        setEditingHud(false);
        gameAudio.setPausedMix(false);
        input.setActive(false);
        engineRef.current?.stopMatch();
        arCam.stop();
        const myId = mp.playerId || '';
        const rows: MatchResultRow[] = endedRoom.players.map((p) => ({
          id: p.id,
          name: p.name,
          skin: p.skin,
          score: p.score,
          eliminations: p.eliminations,
          deaths: p.deaths,
          accuracy: p.shots > 0 ? Math.round((p.hits / p.shots) * 100) : 0,
          isLocal: p.id === myId,
        }));
        setResultRows(rows);
        const myRow = rows.find((r) => r.isLocal);
        if (myRow) {
          setProfile((prev) => recordMatchProgress(prev, myRow.score, myRow.eliminations));
        }
        setScreen('results');
        const sorted = [...rows].sort((a, b) => b.score - a.score);
        gameAudio.playResult(sorted[0]?.isLocal ?? false);
      },
      onPlayerMoved: (data) => {
        engineRef.current?.onRemoteMoved(
          data.id,
          data.pos,
          data.yaw,
          data.pitch,
          data.weapon,
          data.seq
        );
      },
      onPlayerShot: (shot) => {
        engineRef.current?.onRemoteShot(shot);
      },
      onScoreUpdate: (data) => {
        engineRef.current?.onScoreUpdate(data);
      },
      onPlayerRespawned: (data) => {
        engineRef.current?.onPlayerRespawned(data.id, data.pos, data.yaw, data.health);
      },
      onPlayerLeft: (data) => {
        engineRef.current?.onRemoteLeft(data.id);
      },
      onTimer: (data) => {
        engineRef.current?.setTimer(data.timeRemaining);
      },
    });
    mpRef.current = mp;

    const initProfile = loadProfile();
    const initSettings = loadSettings();
    const engine = new GameEngine(
      mount,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onPracticeEnded: (rows) => {
          setEditingHud(false);
          gameAudio.setPausedMix(false);
          input.setActive(false);
          arCam.stop();
          exitFullscreenSafely();
          setResultRows(rows);
          const myRow = rows.find((r) => r.isLocal);
          if (myRow) {
            setProfile((prev) => recordMatchProgress(prev, myRow.score, myRow.eliminations));
          }
          setScreen('results');
          gameAudio.playResult(true);
        },
        onFireLocal: (weapon, origin, dir) => {
          mp.sendFire(weapon, origin, dir);
        },
        onStateSync: (pos, yaw, pitch, weapon) => {
          mp.sendState(pos, yaw, pitch, weapon);
        },
      },
      initProfile.skin,
      initProfile.weapon,
      initSettings.graphicsQuality,
      initProfile.weaponSkin,
      initProfile.unlockedWeapons
    );
    engine.setLocalProfile(
      initProfile.name,
      initProfile.skin,
      initProfile.weapon,
      initProfile.weaponSkin,
      initProfile.unlockedWeapons
    );
    engine.setTargetDistance(initSettings.targetDistance);
    engine.setWeaponFraming(
      initSettings.weaponOffsetX,
      initSettings.weaponOffsetY,
      initSettings.weaponScale,
      initSettings.weaponFov
    );
    motionCtrl.configure({
      sensitivityX: initSettings.motionSensX,
      sensitivityY: initSettings.motionSensY,
      smoothing: initSettings.motionSmoothing,
      deadzoneDeg: initSettings.motionDeadzone,
    });
    engine.attachMotionController(motionCtrl);
    engine.attachCameraVideo(videoRef.current);
    engineRef.current = engine;

    let pumpId = 0;
    let lastShiftSprint = false;
    const pumpInput = () => {
      const mv = input.getMoveVector();
      const st = settingsRef.current;
      engine.input.moveX = mv.x;
      engine.input.moveZ = mv.z;
      engine.input.fireHeld = input.isFiring();
      if (input.shiftSprintHeld !== lastShiftSprint) {
        lastShiftSprint = input.shiftSprintHeld;
        engine.setSprinting(input.shiftSprintHeld);
      }
      if (input.fireJustPressed) {
        engine.input.fireJustPressed = true;
        input.fireJustPressed = false;
      }
      if (input.jumpQueued) {
        engine.input.jumpPressed = true;
        input.jumpQueued = false;
      }
      if (input.reloadQueued) {
        engine.input.reloadPressed = true;
        input.reloadQueued = false;
      }
      engine.input.reducedMotion = st.reducedMotion;
      engine.input.screenShakeEnabled = st.screenShakeEnabled;
      engine.input.hapticsEnabled = st.hapticsEnabled;
      engine.input.pointerLocked = input.pointerLocked;
      engine.input.aimMode = motionCtrl.isDesktop() ? 'touch' : st.aimMode;
      pumpId = requestAnimationFrame(pumpInput);
    };
    pumpId = requestAnimationFrame(pumpInput);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && (screenRef.current === 'playing' || screenRef.current === 'paused')) {
        arCam.resumeIfActive();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      cancelAnimationFrame(pumpId);
      arCam.stop();
      motionCtrl.dispose();
      input.dispose();
      mp.dispose();
      engine.dispose();
    };
  }, [showToast]);

  const updateSettings = useCallback((patch: Partial<SettingsState>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleStartPractice = useCallback(async () => {
    gameAudio.unlock();
    gameAudio.setPausedMix(false);
    gameAudio.playClick();
    setMode('practice');
    setActiveModal(null);
    if (!settingsRef.current.reducedMotion && (screenRef.current === 'title' || screenRef.current === 'lobby')) {
      setLobbyTransitioning(true);
      await new Promise((r) => window.setTimeout(r, 220));
    }
    await enterLandscapeFullscreen();
    setLobbyTransitioning(false);
    setCameraOffByUser(false);
    setScreen('playing');
    engineRef.current?.startPractice();
    const ok = await arCameraRef.current?.start();
    if (ok) {
      engineRef.current?.setPaused(false);
      inputRef.current?.setActive(true);
    } else {
      // Keep error overlay visible with Retry / Camera Off / Exit options while pausing gameplay
      engineRef.current?.setPaused(true);
      inputRef.current?.setActive(false);
    }
  }, []);

  const handleRetryCamera = useCallback(async () => {
    gameAudio.unlock();
    setCameraOffByUser(false);
    const ok = await arCameraRef.current?.start();
    if (ok && screenRef.current === 'playing') {
      gameAudio.setPausedMix(false);
      engineRef.current?.setPaused(false);
      inputRef.current?.setActive(true);
    }
  }, []);

  const handleToggleCamera = useCallback(async () => {
    gameAudio.unlock();
    if (arCameraRef.current?.getState().status === 'active') {
      arCameraRef.current.stop();
      setCameraOffByUser(true);
      showToast('Camera turned off. Video stays stopped until you re-enable it.');
    } else {
      setCameraOffByUser(false);
      const ok = await arCameraRef.current?.start();
      if (ok) {
        if (screenRef.current === 'playing') {
          engineRef.current?.setPaused(false);
          inputRef.current?.setActive(true);
        }
        showToast('Live camera resumed locally.');
      } else {
        setCameraOffByUser(true);
        showToast('Camera unavailable — continuing in privacy mode.');
      }
    }
  }, [showToast]);

  const handleContinueCameraOff = useCallback(() => {
    gameAudio.unlock();
    arCameraRef.current?.stop();
    setCameraOffByUser(true);
    gameAudio.setPausedMix(false);
    engineRef.current?.setPaused(false);
    inputRef.current?.setActive(true);
    showToast('Playing with camera off.');
  }, [showToast]);

  const handleCreateRoom = useCallback(async () => {
    gameAudio.unlock();
    gameAudio.playClick();
    setMpBusy(true);
    setMpError(null);
    const cleanName = sanitizeName(profile.name);
    setProfile((p) => ({ ...p, name: cleanName }));
    const res = await mpRef.current?.createRoom(
      cleanName,
      profile.skin,
      profile.weapon,
      profile.avatar,
      profile.weaponSkin
    );
    setMpBusy(false);
    if (res?.ok && res.room) {
      setRoom(res.room);
      setMode('multiplayer');
      if (res.playerId) setLocalPlayerId(res.playerId);
      setLobbyTab('play');
      setMpLobbyOpen(true);
      setScreen('lobby');
    } else {
      const msg = res?.error || 'Could not create multiplayer room.';
      setMpError(msg);
      showToast(msg);
    }
  }, [profile.name, profile.skin, profile.weapon, profile.avatar, profile.weaponSkin, showToast]);

  const handleJoinRoom = useCallback(
    async (code: string) => {
      gameAudio.unlock();
      setMpBusy(true);
      setMpError(null);
      const cleanName = sanitizeName(profile.name);
      const res = await mpRef.current?.joinRoom(
        code,
        cleanName,
        profile.skin,
        profile.weapon,
        profile.avatar,
        profile.weaponSkin
      );
      setMpBusy(false);
      if (res?.ok && res.room) {
        setRoom(res.room);
        setMode('multiplayer');
        if (res.playerId) setLocalPlayerId(res.playerId);
        setActiveModal(null);
        setLobbyTab('play');
        setMpLobbyOpen(true);
        setScreen('lobby');
      } else {
        setMpError(res?.error || 'Could not join room.');
      }
    },
    [profile.name, profile.skin, profile.weapon, profile.avatar, profile.weaponSkin]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = (params.get('room') || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    if (inviteCode.length === 6) {
      setJoinDefaultCode(inviteCode);
      setMode('multiplayer');
      setActiveModal('join');
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }, []);

  const handleExitGame = useCallback(() => {
    setEditingHud(false);
    setLobbyTransitioning(false);
    gameAudio.setPausedMix(false);
    gameAudio.playClick();
    inputRef.current?.setActive(false);
    engineRef.current?.stopMatch();
    // Always stop the live camera stream immediately upon exiting gameplay
    arCameraRef.current?.stop();
    exitFullscreenSafely();
    if (room) {
      mpRef.current?.leaveRoom();
      setRoom(null);
    }
    setMpLobbyOpen(false);
    setCameraOffByUser(false);
    setMpError(null);
    setActiveModal(null);
    setScreen('title');
  }, [room]);

  const handleSelectAvatar = useCallback((avatar: AvatarId) => {
    gameAudio.unlock();
    gameAudio.playClick();
    setProfile((p) => ({ ...p, avatar }));
    mpRef.current?.updateProfile({ avatar });
  }, []);

  const handleSelectSkin = useCallback((skin: SkinId) => {
    gameAudio.unlock();
    gameAudio.playClick();
    setProfile((p) => ({ ...p, skin }));
    mpRef.current?.updateProfile({ skin });
  }, []);

  const handleSelectWeapon = useCallback(
    (weapon: WeaponId) => {
      const def = WEAPONS[weapon];
      if (!profile.unlockedWeapons.includes(weapon) && def.unlockCost > 0) {
        showToast(`${def.name} requires ${def.unlockCost} CR to unlock in Armory.`);
        return;
      }
      gameAudio.unlock();
      gameAudio.playClick();
      setProfile((p) => ({ ...p, weapon }));
      engineRef.current?.selectWeapon(weapon);
      mpRef.current?.updateProfile({ weapon });
    },
    [profile.unlockedWeapons, showToast]
  );

  const handleSelectWeaponSkin = useCallback((weaponSkin: WeaponSkinId) => {
    gameAudio.unlock();
    gameAudio.playClick();
    setProfile((p) => ({ ...p, weaponSkin }));
    engineRef.current?.setWeaponSkin(weaponSkin);
    mpRef.current?.updateProfile({ weaponSkin });
  }, []);

  const handleUnlockWeapon = useCallback(
    (weapon: WeaponId) => {
      gameAudio.unlock();
      const res = unlockWeapon(profile, weapon);
      if (!res.ok) {
        showToast(res.error || 'Cannot unlock weapon yet.');
        return;
      }
      const equipped: PlayerProfile = { ...res.profile, weapon };
      setProfile(equipped);
      engineRef.current?.setUnlockedWeapons(equipped.unlockedWeapons);
      engineRef.current?.selectWeapon(weapon);
      mpRef.current?.updateProfile({ weapon });
      gameAudio.playResult(true);
      showToast(`Unlocked & equipped ${WEAPONS[weapon].name}.`);
    },
    [profile, showToast]
  );

  const handleToggleSound = useCallback(() => {
    gameAudio.unlock();
    setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, []);

  const handleClaimDaily = useCallback(() => {
    const { profile: next, awarded } = claimDailyReward(profile);
    if (awarded > 0) {
      setProfile(next);
      gameAudio.playResult(true);
      showToast(`Daily supply claimed: +${awarded} CR · +50 XP.`);
    }
  }, [profile, showToast]);

  const handleClaimMission = useCallback(
    (missionId: string, coins: number, xp: number) => {
      const next = claimMissionReward(profile, missionId, coins, xp);
      if (next !== profile) {
        setProfile(next);
        gameAudio.playResult(true);
        showToast(`Mission reward claimed: +${coins} CR · +${xp} XP.`);
      }
    },
    [profile, showToast]
  );

  const isPlaying = screen === 'playing';
  const showCameraErrorOverlay =
    isPlaying &&
    !cameraOffByUser &&
    (arCamera.status === 'denied' || arCamera.status === 'no_camera' || arCamera.status === 'error');

  const handleUpdateHudLayout = useCallback((id: HudControlId, pos: { x: number; y: number }) => {
    setSettings((prev) => ({
      ...prev,
      hudLayout: {
        ...prev.hudLayout,
        [id]: pos,
      },
    }));
  }, []);

  const handleResetHudLayout = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      hudScale: 1,
      hudOpacity: 0.88,
      hudLayout: { ...DEFAULT_HUD_LAYOUT },
    }));
  }, []);

  const handleEnterEditHud = useCallback(() => {
    setActiveModal(null);
    setScreen('playing');
    setEditingHud(true);
    gameAudio.setPausedMix(true);
    engineRef.current?.setPaused(true);
    inputRef.current?.setActive(false);
  }, []);

  const handleExitEditHud = useCallback(() => {
    setEditingHud(false);
    gameAudio.setPausedMix(false);
    engineRef.current?.setPaused(false);
    inputRef.current?.setActive(true);
  }, []);

  const handleEnableMotion = useCallback(async () => {
    const ok = await motionRef.current?.requestEnable();
    if (!ok) {
      const st = motionRef.current?.getState();
      if (st?.status === 'denied' || st?.status === 'unavailable') {
        showToast('Motion sensors unavailable or blocked. Touch aiming is ready.');
      }
      return;
    }
    setSettings((prev) => ({
      ...prev,
      aimMode: prev.aimMode === 'touch' ? 'hybrid' : prev.aimMode,
    }));
    showToast('Motion aiming enabled. Tap Center anytime to recalibrate.');
  }, [showToast]);

  const handleDisableMotion = useCallback(() => {
    motionRef.current?.disable();
    showToast('Motion controls disabled.');
  }, [showToast]);

  const handleCalibrateMotion = useCallback(() => {
    motionRef.current?.calibrateCenter();
    showToast('Neutral phone orientation calibrated.');
  }, [showToast]);

  const handleResetAim = useCallback(() => {
    engineRef.current?.resetAim();
    showToast('Aim reset to center.');
  }, [showToast]);

  const handleSwitchAimMode = useCallback((nextMode: AimMode) => {
    setSettings((prev) => ({
      ...prev,
      aimMode: nextMode,
      touchControls: nextMode === 'touch' ? true : prev.touchControls,
    }));
  }, []);

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden text-slate-100 ${
        isPlaying ? 'bg-black gameplay-lock' : 'bg-[#090d16]'
      }`}
    >
      {/* LAYER 1: Fullscreen Live Rear Camera Background Video (natural, ungraded, unmirrored, object-cover) */}
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted
        className={`fixed inset-0 w-full h-full object-cover z-0 transition-opacity duration-200 ${
          arCamera.status === 'active' && !cameraOffByUser && (screen === 'playing' || screen === 'paused')
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Clean neutral backdrop ONLY on non-gameplay screens or when user explicitly turns Camera OFF (never lobby screenshot!) */}
      {!isPlaying && screen !== 'paused' && (
        <div
          className="fixed inset-0 z-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 72% 46%, rgba(249, 115, 22, 0.11), transparent 44%), radial-gradient(circle at 28% 22%, rgba(56, 189, 248, 0.08), transparent 42%), linear-gradient(135deg, #070a11 0%, #0d1320 55%, #0a0f18 100%)',
          }}
        />
      )}

      {(isPlaying || screen === 'paused') && cameraOffByUser && (
        <div className="fixed inset-0 z-0 pointer-events-none bg-[#080a0f]" />
      )}

      {/* Initial polished obsidian loading screen */}
      <LoadingScreen reducedMotion={settings.reducedMotion} />

      {/* LAYER 2 & 3: Transparent Three.js AR Canvas (world avatars + depth-cleared weapon/hands) */}
      <div
        ref={canvasMountRef}
        className={`fixed inset-0 w-full h-full z-[1] bg-transparent ${
          screen === 'title' || screen === 'lobby' ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        onPointerDown={(e) => {
          if (
            screen === 'playing' &&
            !settings.touchControls &&
            (arCamera.status === 'active' || cameraOffByUser) &&
            e.button === 0
          ) {
            gameAudio.unlock();
            if (inputRef.current) inputRef.current.fireJustPressed = false;
            engineRef.current?.fireNow();
          }
        }}
        onClick={() => {
          if (
            screen === 'playing' &&
            !settings.touchControls &&
            (arCamera.status === 'active' || cameraOffByUser)
          ) {
            gameAudio.unlock();
            inputRef.current?.requestPointerLock();
          }
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#141c2c] border border-orange-500/60 text-xs sm:text-sm text-orange-200 shadow-xl max-w-[90vw] text-center">
          {toast}
        </div>
      )}

      {/* REDESIGNED AAA CINEMATIC LOBBY (handles both Title & Multiplayer Room states) */}
      {(screen === 'title' || screen === 'lobby') && (
        <LobbyShell
          profile={profile}
          settings={settings}
          mode={mode}
          activeTab={lobbyTab}
          room={screen === 'lobby' ? room : null}
          localPlayerId={localPlayerId}
          mpConnected={mpConnected}
          mpBusy={mpBusy}
          mpError={mpError}
          motionState={motionState}
          transitioning={lobbyTransitioning}
          onTabChange={(tab) => {
            gameAudio.unlock();
            gameAudio.playClick();
            setLobbyTab(tab);
          }}
          onModeChange={(nextMode) => {
            gameAudio.unlock();
            gameAudio.playClick();
            setMode(nextMode);
            setMpError(null);
          }}
          onUpdateProfileName={(name) => setProfile((p) => ({ ...p, name }))}
          onSelectAvatar={handleSelectAvatar}
          onSelectSkin={handleSelectSkin}
          onSelectWeapon={handleSelectWeapon}
          onSelectWeaponSkin={handleSelectWeaponSkin}
          onUnlockWeapon={handleUnlockWeapon}
          onUpdateSettings={updateSettings}
          onToggleSound={handleToggleSound}
          onStartPractice={handleStartPractice}
          onCreateRoom={handleCreateRoom}
          onOpenJoinRoom={() => {
            gameAudio.unlock();
            setMpError(null);
            setActiveModal('join');
          }}
          onLeaveRoom={() => {
            mpRef.current?.leaveRoom();
            setRoom(null);
            setMpLobbyOpen(false);
            setMpError(null);
            setMode('practice');
            setScreen('title');
          }}
          onToggleReady={() => {
            const me = room?.players.find((p) => p.id === localPlayerId);
            if (me) mpRef.current?.updateProfile({ ready: !me.ready });
          }}
          onStartMultiplayerMatch={async () => {
            setMpError(null);
            const res = await mpRef.current?.startMatch();
            if (!res?.ok) setMpError(res?.error || 'Could not start match.');
          }}
          onClaimDaily={handleClaimDaily}
          onClaimMission={handleClaimMission}
          onEnableMotion={handleEnableMotion}
          onDisableMotion={handleDisableMotion}
          onCalibrateMotion={handleCalibrateMotion}
          onOpenHowTo={() => {
            gameAudio.unlock();
            setActiveModal('howto');
          }}
          onOpenPrivacy={() => {
            gameAudio.unlock();
            setActiveModal('privacy');
          }}
          onNotify={showToast}
        />
      )}

      {/* DEDICATED TWO-PLAYER MULTIPLAYER WAITING LOBBY */}
      {screen === 'lobby' && room && mpLobbyOpen && (
        <MultiplayerLobby
          room={room}
          localPlayerId={localPlayerId || mpRef.current?.playerId || ''}
          debugInfo={mpDebug}
          error={mpError}
          busy={mpBusy}
          onSelectAvatar={handleSelectAvatar}
          onSelectSkin={handleSelectSkin}
          onToggleReady={() => {
            const myId = localPlayerId || mpRef.current?.playerId;
            const me = room.players.find((p) => p.id === myId);
            if (me) mpRef.current?.updateProfile({ ready: !me.ready });
          }}
          onStartMatch={async () => {
            setMpError(null);
            const res = await mpRef.current?.startMatch();
            if (!res?.ok) setMpError(res?.error || 'Could not start match.');
          }}
          onLeaveRoom={() => {
            mpRef.current?.leaveRoom();
            setRoom(null);
            setMpLobbyOpen(false);
            setMpError(null);
            setMode('practice');
            setScreen('title');
          }}
          onClose={() => setMpLobbyOpen(false)}
          onNotify={showToast}
        />
      )}

      {/* Floating reopen pill when user minimizes active multiplayer room */}
      {screen === 'lobby' && room && !mpLobbyOpen && (
        <button
          type="button"
          onClick={() => setMpLobbyOpen(true)}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 ms-btn px-4 py-2 rounded-sm bg-[#0f131b]/95 border border-orange-500/55 text-xs font-semibold text-white shadow-xl flex items-center gap-2"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>Room {room.code} · Open Waiting Lobby</span>
        </button>
      )}

      {/* CAMERA REQUESTING INDICATOR */}
      {isPlaying && arCamera.status === 'requesting' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-4">
          <div className="max-w-sm w-full rounded-xl bg-[#0e1420] border border-cyan-500/40 p-6 text-center space-y-3">
            <Camera className="w-10 h-10 text-cyan-400 mx-auto" />
            <h2 className="font-display font-bold text-lg text-white">Opening Rear Camera...</h2>
            <p className="text-xs text-slate-300">
              Please tap <strong>Allow</strong> when your browser asks for camera permission. Video stays strictly on your device.
            </p>
            <button
              type="button"
              onClick={handleExitGame}
              className="mt-2 px-4 py-2 rounded-lg border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* CAMERA PERMISSION ERROR WITH RETRY & EXIT */}
      {showCameraErrorOverlay && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/85 p-4">
          <div className="max-w-sm w-full rounded-xl bg-[#0e1420] border border-orange-500/60 p-6 text-center space-y-4">
            <CameraOff className="w-11 h-11 text-orange-400 mx-auto" />
            <div>
              <h2 className="font-display font-bold text-lg text-white">Camera Permission Required</h2>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                {arCamera.errorMessage ||
                  'First-Person AR mode requires access to your rear camera or webcam. No footage is recorded or sent anywhere.'}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={handleExitGame}
                  className="flex-1 py-2.5 rounded-sm border border-white/15 text-slate-200 hover:bg-white/8 text-sm font-medium flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  Exit
                </button>
                <button
                  type="button"
                  onClick={handleRetryCamera}
                  className="flex-1 py-2.5 rounded-sm bg-orange-500 hover:bg-orange-400 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry
                </button>
              </div>
              <button
                type="button"
                onClick={handleContinueCameraOff}
                className="w-full py-2 rounded-sm border border-white/12 bg-white/[0.04] hover:bg-white/10 text-xs text-slate-300 font-medium"
              >
                Play with Camera Off (Privacy Mode)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LAYER 5: ACTIVE FIRST-PERSON AR HUD & MULTITOUCH CONTROLS */}
      {isPlaying && (arCamera.status === 'active' || cameraOffByUser) && (
        <>
          <HUD
            hud={hud}
            playerName={profile.name}
            mode={mode}
            roomCode={room?.code || null}
            mpStatus={mpDebug.status}
            cameraActive={arCamera.status === 'active' && !cameraOffByUser}
            cameraOffByUser={cameraOffByUser}
            settings={settings}
            arCamera={arCamera}
            motionState={motionState}
            onPause={() => {
              setEditingHud(false);
              setScreen('paused');
              gameAudio.setPausedMix(true);
              engineRef.current?.setPaused(true);
              inputRef.current?.setActive(false);
            }}
            onExitGame={handleExitGame}
            onToggleCamera={handleToggleCamera}
            onSelectWeapon={handleSelectWeapon}
            onRequestPointerLock={() => inputRef.current?.requestPointerLock()}
            onEditHud={handleEnterEditHud}
            onEnableMotion={handleEnableMotion}
            onCalibrateMotion={handleCalibrateMotion}
            onResetAim={handleResetAim}
            onSwitchAimMode={handleSwitchAimMode}
            onTargetDistanceChange={(d) => updateSettings({ targetDistance: d })}
            onInspectWeapon={() => {
              gameAudio.unlock();
              engineRef.current?.inspectWeapon();
            }}
          />
          {(settings.touchControls || editingHud) && (
            <VirtualControls
              hud={hud}
              leftHanded={settings.leftHanded}
              hudScale={settings.hudScale}
              hudOpacity={settings.hudOpacity}
              hudLayout={settings.hudLayout}
              editMode={editingHud}
              touchAimEnabled={!(settings.aimMode === 'motion' && motionState.status === 'active')}
              onMove={(x, z) => {
                if (inputRef.current) {
                  inputRef.current.touchMoveX = x;
                  inputRef.current.touchMoveZ = z;
                }
              }}
              onAimDelta={(dx, dy) => {
                if (settingsRef.current.aimMode === 'motion' && motionState.status === 'active') {
                  return;
                }
                const sens = Math.max(0.4, Math.min(2.2, settingsRef.current.handSensitivity || 1.0));
                engineRef.current?.applyAimDelta(dx * sens, dy * sens);
              }}
              onFireChange={(held) => {
                if (inputRef.current) {
                  inputRef.current.touchFireHeld = held;
                  if (held) {
                    gameAudio.unlock();
                    engineRef.current?.fireNow();
                  }
                }
              }}
              onToggleAds={() => {
                gameAudio.unlock();
                engineRef.current?.toggleAds();
              }}
              onToggleSprint={() => {
                gameAudio.unlock();
                engineRef.current?.toggleSprint();
              }}
              onReload={() => {
                gameAudio.unlock();
                engineRef.current?.reloadNow();
              }}
              onCycleWeapon={() => {
                gameAudio.unlock();
                const next = engineRef.current?.cycleWeapon();
                if (next) setProfile((p) => ({ ...p, weapon: next }));
              }}
              onUpdateHudLayout={handleUpdateHudLayout}
              onUpdateHudStyle={updateSettings}
              onResetHudLayout={handleResetHudLayout}
              onExitEditMode={handleExitEditHud}
            />
          )}
        </>
      )}

      {/* PAUSE MODAL */}
      {screen === 'paused' && !activeModal && (
        <PauseModal
          motionState={motionState}
          targetDistance={settings.targetDistance}
          graphicsQuality={settings.graphicsQuality}
          mpDebug={mode === 'multiplayer' ? mpDebug : undefined}
          onTargetDistanceChange={(d) => updateSettings({ targetDistance: d })}
          onQualityChange={(q) => updateSettings({ graphicsQuality: q })}
          onResume={() => {
            setScreen('playing');
            gameAudio.setPausedMix(false);
            engineRef.current?.setPaused(false);
            inputRef.current?.setActive(true);
          }}
          onRestart={mode === 'practice' ? handleStartPractice : undefined}
          onCalibrateMotion={handleCalibrateMotion}
          onResetAim={handleResetAim}
          onEditHud={handleEnterEditHud}
          onSettings={() => setActiveModal('settings')}
          onExit={handleExitGame}
        />
      )}

      {/* RESULTS MODAL */}
      {screen === 'results' && (
        <ResultsModal
          rows={resultRows}
          isPractice={mode === 'practice'}
          onPlayAgain={() => {
            if (mode === 'practice') {
              handleStartPractice();
            } else if (room) {
              mpRef.current?.returnToLobby();
              setMpLobbyOpen(true);
              setScreen('lobby');
            } else {
              handleExitGame();
            }
          }}
          onHome={handleExitGame}
        />
      )}

      {/* UTILITY MODALS */}
      {activeModal === 'join' && (
        <JoinRoomModal
          defaultCode={joinDefaultCode}
          onClose={() => {
            setActiveModal(null);
            setJoinDefaultCode('');
          }}
          onJoin={handleJoinRoom}
          busy={mpBusy}
          error={mpError}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          motionState={motionState}
          onChange={updateSettings}
          onClose={() => setActiveModal(null)}
          onOpenPrivacy={() => setActiveModal('privacy')}
          onEnableMotion={handleEnableMotion}
          onDisableMotion={handleDisableMotion}
          onCalibrateMotion={handleCalibrateMotion}
          onResetAim={handleResetAim}
        />
      )}

      {activeModal === 'howto' && (
        <HowToPlayModal onClose={() => setActiveModal(null)} />
      )}

      {activeModal === 'privacy' && (
        <PrivacyModal onClose={() => setActiveModal(null)} />
      )}

      {activeModal === 'armory' && (
        <ArmoryModal
          profile={profile}
          onSelectSkin={handleSelectSkin}
          onSelectWeapon={handleSelectWeapon}
          onSelectWeaponSkin={handleSelectWeaponSkin}
          onUnlockWeapon={handleUnlockWeapon}
          onClaimDaily={handleClaimDaily}
          onClose={() => setActiveModal(null)}
        />
      )}
    </div>
  );
}
