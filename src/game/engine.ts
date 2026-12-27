import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_UNLOCKED_WEAPONS,
  MATCH_DURATION_SEC,
  PLAYER_MAX_HEALTH,
  RESPAWN_DELAY_SEC,
  WEAPONS,
  WEAPON_ORDER,
} from '../config.ts';
import { gameAudio, triggerHaptic } from '../audio.ts';
import type {
  AimMode,
  AvatarId,
  FeedEntry,
  GameMode,
  GraphicsQuality,
  HudSnapshot,
  MatchResultRow,
  RoomPlayer,
  RoomState,
  ShotEvent,
  SkinId,
  Vec3,
  WeaponId,
  WeaponSkinId,
} from '../types.ts';
import type { MotionAimController } from '../tracking/motionAim.ts';
import { createARTargetRig, type ARTargetRig } from './arTargets.ts';
import { createRemoteAvatar, type RemoteAvatarHandle } from './remoteAvatar.ts';
import {
  createFirstPersonViewmodel,
  type FirstPersonViewmodel,
  type WeaponScreenBounds,
} from './viewmodel.ts';
import { configureWeaponAssetLoaders } from './weaponLoader.ts';
import { WEAPON_ANIM_PROFILES } from './weaponModels.ts';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onPracticeEnded: (rows: MatchResultRow[]) => void;
  onFireLocal: (weapon: WeaponId, origin: Vec3, dir: Vec3) => void;
  onStateSync: (pos: Vec3, yaw: number, pitch: number, weapon: WeaponId) => void;
}

export interface EngineInputState {
  moveX: number;
  moveZ: number;
  jumpPressed: boolean;
  fireHeld: boolean;
  fireJustPressed: boolean;
  reloadPressed: boolean;
  handAimDeltaX: number;
  handAimDeltaY: number;
  handFiring: boolean;
  handPaused: boolean;
  cameraAimActive: boolean;
  handSensitivity: number;
  aimSmoothing: number;
  reducedMotion: boolean;
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  pointerLocked: boolean;
  aimMode: AimMode;
}

interface PooledBolt {
  group: THREE.Group;
  core: THREE.Mesh;
  sheath: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  owner: 'local' | 'remote' | 'bot';
}

interface PooledParticle {
  mesh: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface PooledDamagePopup {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  mat: THREE.SpriteMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  vy: number;
}

type TargetPattern = 'patrol' | 'strafe' | 'weave' | 'guard';

interface ARPracticeTarget {
  id: string;
  name: string;
  rig: ARTargetRig;
  pattern: TargetPattern;
  baseYaw: number; // angle around player in radians
  distScale: number; // multiplier on user's targetDistance setting
  currentDist: number; // smoothly damped meters from camera
  baseY: number; // feet elevation relative to camera eye height
  phase: number;
  speed: number;
  lastYawPos: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  eliminating: boolean;
  elimTimer: number;
  elimDuration: number;
  respawnTimer: number;
  fireCooldown: number;
}

interface ARRemoteActor {
  id: string;
  avatarId: AvatarId;
  name: string;
  skin: SkinId;
  weapon: WeaponId;
  weaponSkin: WeaponSkinId;
  avatar: RemoteAvatarHandle;
  health: number;
  maxHealth: number;
  alive: boolean;
}

// Pre-allocated scratch vectors (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndcCenter = new THREE.Vector2(0, 0);
const _lookAtPt = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Pure transparent First-Person AR Game Engine.
 * Renders ONLY virtual weapon viewmodel, floating AR targets, projectiles, and particles
 * directly on top of the live fullscreen device rear camera video stream.
 * ZERO artificial sky, ground, mountains, trees, buildings, or third-person player body.
 */
export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private viewmodelScene: THREE.Scene;
  private viewmodelCamera: THREE.PerspectiveCamera;
  private viewmodel: FirstPersonViewmodel;
  private showcaseTarget: ARTargetRig;
  private worldHemi: THREE.HemisphereLight;
  private worldKey: THREE.DirectionalLight;
  private vmHemi: THREE.HemisphereLight;
  private shadowGroundGeo: THREE.CircleGeometry;
  private shadowGroundMat: THREE.ShadowMaterial;
  private shadowGroundMesh: THREE.Mesh;
  private cameraVideo: HTMLVideoElement | null = null;
  private lightSampleCanvas: HTMLCanvasElement | null = null;
  private lightSampleCtx: CanvasRenderingContext2D | null = null;
  private lightSampleAccum = 0;
  private targetLightScale = 1.0;
  private currentLightScale = 1.0;
  private targetEnvTint = new THREE.Color(0xd8e4f0);
  private currentEnvTint = new THREE.Color(0xd8e4f0);
  private bolts: PooledBolt[] = [];
  private particles: PooledParticle[] = [];
  private popups: PooledDamagePopup[] = [];
  private targets: ARPracticeTarget[] = [];
  private remoteActors = new Map<string, ARRemoteActor>();
  private boltCoreGeo: THREE.CylinderGeometry;
  private boltSheathGeo: THREE.CylinderGeometry;
  private boltCoreMat: THREE.MeshBasicMaterial;
  private boltMats: Record<WeaponId | 'bot', THREE.MeshBasicMaterial>;
  private particleGeo: THREE.OctahedronGeometry;
  private particleMats: Record<'cyan' | 'orange' | 'blue' | 'white', THREE.MeshBasicMaterial>;

  private frameId = 0;
  private isTimeoutFrame = false;
  private raycastCandidates: THREE.Mesh[] = [];
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private syncEmitAccum = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;

  private active = false;
  private paused = false;
  private lobbySuspended = true;
  private mode: GameMode = 'practice';
  private localId = 'local';
  private localName = 'Striker';
  private localSkin: SkinId = 'cobalt';
  private localWeapon: WeaponId = 'pulse';
  private localWeaponSkin: WeaponSkinId = 'black_steel';
  private unlockedWeapons: WeaponId[] = [...DEFAULT_UNLOCKED_WEAPONS];

  // User-adjustable weapon framing offsets & virtual opponent distance (meters)
  private weaponOffsetX = 0;
  private weaponOffsetY = 0;
  private weaponScale = 1.0;
  private weaponFov = 52;
  private targetDistance = 10;

  // First-person camera state (anchored at origin, rotates smoothly to aim in AR space)
  private yaw = 0;
  private pitch = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private aimSwayX = 0;
  private aimSwayY = 0;
  private motionController: MotionAimController | null = null;
  private motionYaw = 0;
  private motionPitch = 0;
  private gyroSwayX = 0;
  private gyroSwayY = 0;
  private playerVirtualPos = new THREE.Vector3(0, 0, 0);
  private screenShake = 0;
  private cameraRecoilPitch = 0;
  private crosshairSpread = 0;
  private emptyFeedbackTimer = 0;
  private emptyClickCooldown = 0;
  private adsActive = false;
  private adsBlend = 0;
  private sprintActive = false;
  private sprintBlend = 0;
  private hitstopTimer = 0;

  // Match stats
  private health = PLAYER_MAX_HEALTH;
  private maxHealth = PLAYER_MAX_HEALTH;
  private alive = true;
  private respawnTimer = 0;
  private ammo = WEAPONS.pulse.magSize;
  private reloading = false;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private score = 0;
  private eliminations = 0;
  private deaths = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private headshots = 0;
  private streak = 0;
  private bestStreak = 0;
  private aimingTarget = false;
  private timeRemaining = MATCH_DURATION_SEC;
  private hitMarkerTimer = 0;
  private hitMarkerKill = false;
  private damageFlash = 0;
  private feed: FeedEntry[] = [];
  private connectedPlayers = 1;
  private graphicsQuality: GraphicsQuality = 'HIGH';
  private contextLost = false;
  private envTex: THREE.Texture | null = null;

  public input: EngineInputState = {
    moveX: 0,
    moveZ: 0,
    jumpPressed: false,
    fireHeld: false,
    fireJustPressed: false,
    reloadPressed: false,
    handAimDeltaX: 0,
    handAimDeltaY: 0,
    handFiring: false,
    handPaused: false,
    cameraAimActive: false,
    handSensitivity: 1.15,
    aimSmoothing: 0.45,
    reducedMotion: false,
    screenShakeEnabled: true,
    hapticsEnabled: true,
    pointerLocked: false,
    aimMode: 'hybrid',
  };

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    initialSkin: SkinId,
    initialWeapon: WeaponId,
    quality: GraphicsQuality,
    initialWeaponSkin: WeaponSkinId = 'black_steel',
    initialUnlockedWeapons: WeaponId[] = DEFAULT_UNLOCKED_WEAPONS
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.localSkin = initialSkin;
    this.localWeapon = initialWeapon;
    this.localWeaponSkin = initialWeaponSkin;
    this.unlockedWeapons = [...initialUnlockedWeapons];
    this.ammo = WEAPONS[initialWeapon].magSize;
    this.graphicsQuality = quality;
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    // Transparent WebGL renderer composited cleanly over fullscreen live rear camera video
    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      premultipliedAlpha: false,
      antialias: !this.isSoftwareGl && quality !== 'LOW',
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Subtle cinematic exposure strictly on virtual 3D assets (live camera video stays untouched)
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyQualityPixelRatio();
    // Disable automatic clear so we can render World AR pass + depth-cleared Viewmodel pass cleanly
    this.renderer.autoClear = false;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.background = 'transparent';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // === PASS 1: World AR Scene (virtual human operatives, cast ground shadows, projectiles, particles) ===
    this.scene = new THREE.Scene();
    this.scene.background = null; // Strictly transparent
    this.scene.fog = null; // No artificial fog blocking camera feed

    // Studio metallic reflections shared by both AR operatives and first-person weapon viewmodel
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTex;
    roomEnv.dispose();
    pmrem.dispose();

    this.worldHemi = new THREE.HemisphereLight(0xd8e4f0, 0x262c36, 0.94);
    this.scene.add(this.worldHemi);
    this.worldKey = new THREE.DirectionalLight(0xfff1e0, 2.05);
    this.worldKey.position.set(5, 11, 7);
    this.worldKey.castShadow = !this.isSoftwareGl;
    const shadowRes = quality === 'LOW' ? 512 : 1024;
    this.worldKey.shadow.mapSize.set(shadowRes, shadowRes);
    this.worldKey.shadow.camera.near = 0.5;
    this.worldKey.shadow.camera.far = 42;
    this.worldKey.shadow.camera.left = -18;
    this.worldKey.shadow.camera.right = 18;
    this.worldKey.shadow.camera.top = 18;
    this.worldKey.shadow.camera.bottom = -18;
    this.worldKey.shadow.bias = -0.0008;
    this.worldKey.shadow.normalBias = 0.02;
    this.scene.add(this.worldKey);
    this.scene.add(this.worldKey.target);
    const worldRim = new THREE.DirectionalLight(0x7ab8e8, 1.12);
    worldRim.position.set(-8, 6, -10);
    this.scene.add(worldRim);

    // Invisible shadow-only floor plane at feet elevation (y = -1.25): shows ONLY real cast shadows over live camera
    this.shadowGroundGeo = new THREE.CircleGeometry(28, 48);
    this.shadowGroundMat = new THREE.ShadowMaterial({ opacity: 0.34 });
    this.shadowGroundMesh = new THREE.Mesh(this.shadowGroundGeo, this.shadowGroundMat);
    this.shadowGroundMesh.rotation.x = -Math.PI / 2;
    this.shadowGroundMesh.position.set(0, -1.25, 0);
    this.shadowGroundMesh.receiveShadow = true;
    this.shadowGroundMesh.renderOrder = 0;
    this.scene.add(this.shadowGroundMesh);

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.08, 140);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, 0, 0);
    this.scene.add(this.camera);

    // === PASS 2: Separate First-Person Weapon Scene & Camera (screen-locked, zero clipping) ===
    this.viewmodelScene = new THREE.Scene();
    this.viewmodelScene.background = null;
    this.viewmodelScene.environment = this.envTex;

    // Cinematic warm-key / cool-rim 3-point rig for realistic gunmetal, titanium & glove separation
    this.vmHemi = new THREE.HemisphereLight(0xe4edf6, 0x2c323c, 0.88);
    this.viewmodelScene.add(this.vmHemi);

    const vmKey = new THREE.DirectionalLight(0xfff0dd, 2.55);
    vmKey.position.set(2.4, 3.8, 2.2);
    this.viewmodelScene.add(vmKey);

    const vmFill = new THREE.DirectionalLight(0x9fb8d4, 0.72);
    vmFill.position.set(-2.6, 0.6, 1.8);
    this.viewmodelScene.add(vmFill);

    const vmRim = new THREE.DirectionalLight(0x7bb9eb, 1.75);
    vmRim.position.set(-1.5, 2.1, -3.4);
    this.viewmodelScene.add(vmRim);

    this.viewmodelCamera = new THREE.PerspectiveCamera(this.weaponFov, width / height, 0.02, 10);
    this.viewmodelCamera.position.set(0, 0, 0);
    this.viewmodelScene.add(this.viewmodelCamera);

    configureWeaponAssetLoaders(this.renderer);

    const maxAniso =
      quality === 'LOW' ? 1 : quality === 'MEDIUM' ? Math.min(4, this.renderer.capabilities.getMaxAnisotropy?.() || 4) : this.renderer.capabilities.getMaxAnisotropy?.() || 4;
    this.viewmodel = createFirstPersonViewmodel(this.localWeapon, maxAniso, quality);
    this.viewmodel.setWeaponSkin(this.localWeaponSkin);
    this.viewmodel.setFraming(this.weaponOffsetX, this.weaponOffsetY, this.weaponScale, width / height, this.weaponFov);
    this.viewmodelCamera.add(this.viewmodel.root);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.viewmodelScene, this.viewmodelCamera);
    }

    // Clean floating virtual human operative preview visible only when active showcase requested
    this.showcaseTarget = createARTargetRig('NOVA-VR', 'cobalt', {
      avatarId: 'female_specter',
      weapon: 'ump',
      targetId: 'showcase',
    });
    this.showcaseTarget.root.position.set(1.55, -1.25, -4.6);
    this.scene.add(this.showcaseTarget.root);

    // Shared pooled two-layer energy tracers (white-hot needle core + additive glowing sheath)
    this.boltCoreGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.55, 6);
    this.boltCoreGeo.rotateX(Math.PI / 2);
    this.boltSheathGeo = new THREE.CylinderGeometry(0.036, 0.022, 1.95, 8);
    this.boltSheathGeo.rotateX(Math.PI / 2);
    this.boltCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const makeSheath = (hex: number) =>
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    this.boltMats = {
      pulse: makeSheath(WEAPONS.pulse.hex),
      desert_eagle: makeSheath(WEAPONS.desert_eagle.hex),
      woodpecker: makeSheath(WEAPONS.woodpecker.hex),
      ump: makeSheath(WEAPONS.ump.hex),
      m40: makeSheath(WEAPONS.m40.hex),
      bot: makeSheath(0xff5722),
    };
    for (let i = 0; i < 36; i++) {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(this.boltCoreGeo, this.boltCoreMat);
      const sheath = new THREE.Mesh(this.boltSheathGeo, this.boltMats.pulse);
      grp.add(sheath, core);
      grp.renderOrder = 5;
      grp.visible = false;
      this.scene.add(grp);
      this.bolts.push({
        group: grp,
        core,
        sheath,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.9,
        owner: 'local',
      });
    }

    // Shared pooled spark bursts
    this.particleGeo = new THREE.OctahedronGeometry(0.09, 0);
    this.particleMats = {
      cyan: new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
      orange: new THREE.MeshBasicMaterial({ color: 0xf97316 }),
      blue: new THREE.MeshBasicMaterial({ color: 0x3b82f6 }),
      white: new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
    };
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(this.particleGeo, this.particleMats.cyan);
      m.renderOrder = 6;
      m.visible = false;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.45,
        baseScale: 1,
      });
    }

    // Pooled floating 3D hit-damage confirmation popups
    for (let i = 0; i < 12; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 180;
      canvas.height = 64;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(1.05, 0.37, 1);
      sprite.renderOrder = 12;
      sprite.visible = false;
      this.scene.add(sprite);
      this.popups.push({
        sprite,
        canvas,
        tex,
        mat,
        active: false,
        life: 0,
        maxLife: 0.72,
        vy: 1.45,
      });
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    this.lastTime = performance.now();
    this.scheduleNext();
  }

  public attachMotionController(controller: MotionAimController | null): void {
    this.motionController = controller;
  }

  public attachCameraVideo(video: HTMLVideoElement | null): void {
    this.cameraVideo = video;
  }

  private sampleLiveCameraLighting(dt: number): void {
    this.lightSampleAccum += dt;
    if (this.lightSampleAccum >= 0.45) {
      this.lightSampleAccum = 0;
      const vid = this.cameraVideo;
      if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
        try {
          if (!this.lightSampleCanvas) {
            this.lightSampleCanvas = document.createElement('canvas');
            this.lightSampleCanvas.width = 16;
            this.lightSampleCanvas.height = 16;
            this.lightSampleCtx = this.lightSampleCanvas.getContext('2d', { willReadFrequently: true });
          }
          const ctx = this.lightSampleCtx;
          if (ctx) {
            ctx.drawImage(vid, 0, 0, 16, 16);
            const data = ctx.getImageData(0, 0, 16, 16).data;
            let rSum = 0;
            let gSum = 0;
            let bSum = 0;
            const pxCount = data.length / 4;
            for (let i = 0; i < data.length; i += 4) {
              rSum += data[i];
              gSum += data[i + 1];
              bSum += data[i + 2];
            }
            const rAvg = rSum / pxCount / 255;
            const gAvg = gSum / pxCount / 255;
            const bAvg = bSum / pxCount / 255;
            const luma = 0.2126 * rAvg + 0.7152 * gAvg + 0.0722 * bAvg;
            this.targetLightScale = THREE.MathUtils.clamp(0.76 + luma * 0.56, 0.78, 1.28);
            const maxC = Math.max(0.05, rAvg, gAvg, bAvg);
            this.targetEnvTint
              .setRGB(
                THREE.MathUtils.lerp(0.84, rAvg / maxC, 0.28),
                THREE.MathUtils.lerp(0.88, gAvg / maxC, 0.24),
                THREE.MathUtils.lerp(0.94, bAvg / maxC, 0.28)
              );
          }
        } catch {
          // Ignore canvas read errors on restricted streams
        }
      }
    }
    this.currentLightScale = THREE.MathUtils.damp(this.currentLightScale, this.targetLightScale, 3.5, dt);
    this.currentEnvTint.lerp(this.targetEnvTint, Math.min(1, dt * 3.0));
    this.worldHemi.intensity = 0.94 * this.currentLightScale;
    this.worldKey.intensity = 2.05 * this.currentLightScale;
    this.worldHemi.color.copy(this.currentEnvTint);
    this.vmHemi.intensity = 0.88 * this.currentLightScale;
    this.vmHemi.color.copy(this.currentEnvTint);
  }

  public resetAim(): void {
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.motionYaw = 0;
    this.motionPitch = 0;
    this.cameraRecoilPitch = 0;
    this.aimSwayX = 0;
    this.aimSwayY = 0;
    this.gyroSwayX = 0;
    this.gyroSwayY = 0;
    this.motionController?.resetAim();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
  };

  private applyQualityPixelRatio(): void {
    const cap = this.isSoftwareGl
      ? 1
      : this.graphicsQuality === 'HIGH'
        ? 2
        : this.graphicsQuality === 'MEDIUM'
          ? 1.4
          : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  }

  public setQuality(q: GraphicsQuality): void {
    this.graphicsQuality = q;
    this.applyQualityPixelRatio();
    this.viewmodel.setQuality(q);
    this.handleResize();
  }

  public setWeaponFraming(offsetX: number, offsetY: number, scale: number, weaponFov?: number): void {
    this.weaponOffsetX = offsetX;
    this.weaponOffsetY = offsetY;
    this.weaponScale = scale;
    if (typeof weaponFov === 'number' && Number.isFinite(weaponFov)) {
      this.weaponFov = THREE.MathUtils.clamp(weaponFov, 40, 70);
      if (this.adsBlend < 0.05) {
        this.viewmodelCamera.fov = this.weaponFov;
        this.viewmodelCamera.updateProjectionMatrix();
      }
    }
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.viewmodel.setFraming(offsetX, offsetY, scale, width / height, this.weaponFov);
  }

  public getWeaponPlacementMetrics(): WeaponScreenBounds {
    this.viewmodelCamera.updateProjectionMatrix();
    return this.viewmodel.measureScreenBounds(this.viewmodelCamera);
  }

  public setTargetDistance(meters: number): void {
    this.targetDistance = THREE.MathUtils.clamp(meters, 5, 22);
  }

  public setLocalProfile(
    name: string,
    skin: SkinId,
    weapon: WeaponId,
    weaponSkin?: WeaponSkinId,
    unlockedWeapons?: WeaponId[]
  ): void {
    this.localName = name;
    this.localSkin = skin;
    this.localWeapon = weapon;
    if (weaponSkin) {
      this.localWeaponSkin = weaponSkin;
      this.viewmodel.setWeaponSkin(weaponSkin);
    }
    if (unlockedWeapons) {
      this.unlockedWeapons = [...unlockedWeapons];
    }
    this.viewmodel.setWeapon(weapon);
    if (!this.active) {
      this.ammo = WEAPONS[weapon].magSize;
    }
  }

  public setWeaponSkin(weaponSkin: WeaponSkinId): void {
    this.localWeaponSkin = weaponSkin;
    this.viewmodel.setWeaponSkin(weaponSkin);
    this.emitHud();
  }

  public setUnlockedWeapons(unlocked: WeaponId[]): void {
    this.unlockedWeapons = [...unlocked];
    this.emitHud();
  }

  public inspectWeapon(): void {
    if (!this.active || this.paused) return;
    if (this.reloading || this.adsActive) return;
    this.viewmodel.triggerInspect();
    gameAudio.playInspect(this.localWeapon);
    this.emitHud();
  }

  public setAds(active: boolean): void {
    this.adsActive = active;
    if (active) {
      this.sprintActive = false;
    }
    this.emitHud();
  }

  public toggleAds(): void {
    this.setAds(!this.adsActive);
  }

  public setSprinting(active: boolean): void {
    this.sprintActive = active;
    if (active) {
      this.adsActive = false;
    }
    this.emitHud();
  }

  public toggleSprint(): void {
    this.setSprinting(!this.sprintActive);
  }

  public reloadNow(): void {
    if (!this.active || this.paused) return;
    this.triggerReload();
    this.emitHud();
  }

  public cycleWeapon(): WeaponId {
    const owned = WEAPON_ORDER.filter((id) => this.unlockedWeapons.includes(id));
    const order = owned.length > 0 ? owned : WEAPON_ORDER;
    const idx = order.indexOf(this.localWeapon);
    const next = order[(idx + 1) % order.length];
    this.selectWeapon(next);
    return next;
  }

  public selectWeapon(weapon: WeaponId): void {
    if (!this.unlockedWeapons.includes(weapon)) return;
    if (this.localWeapon === weapon) return;
    this.localWeapon = weapon;
    this.viewmodel.setWeapon(weapon);
    this.ammo = WEAPONS[weapon].magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0.24; // Crisp brief switch delay matching lower/raise animation
    gameAudio.playSwitch(weapon);
    this.emitHud();
  }

  public applyAimDelta(deltaX: number, deltaY: number): void {
    if (!this.active || this.paused) return;
    this.targetYaw -= deltaX;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - deltaY, -0.78, 0.78);
    this.aimSwayX = THREE.MathUtils.clamp(this.aimSwayX + deltaX * 8, -1, 1);
    this.aimSwayY = THREE.MathUtils.clamp(this.aimSwayY + deltaY * 8, -1, 1);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setLobbySuspended(suspended: boolean): void {
    this.lobbySuspended = suspended;
    if (this.showcaseTarget) {
      this.showcaseTarget.root.visible = !suspended && !this.active;
    }
  }

  public startPractice(): void {
    this.mode = 'practice';
    this.active = true;
    this.paused = false;
    this.lobbySuspended = false;
    this.showcaseTarget.root.visible = false;
    this.clearRemoteActors();
    this.clearPracticeTargets();
    this.resetMatchStats(MATCH_DURATION_SEC);
    this.connectedPlayers = 1;
    this.spawnPracticeTargets();
    this.addFeed('Virtual opponents deployed in view (no room tracking).', 'cyan');
    this.emitHud();
  }

  public startMultiplayer(room: RoomState, localPlayerId: string): void {
    this.mode = 'multiplayer';
    this.active = true;
    this.paused = false;
    this.lobbySuspended = false;
    this.showcaseTarget.root.visible = false;
    this.localId = localPlayerId;
    this.clearPracticeTargets();
    this.clearRemoteActors();
    this.resetMatchStats(room.timeRemaining || MATCH_DURATION_SEC);

    const me = room.players.find((p) => p.id === localPlayerId);
    if (me) {
      this.localSkin = me.skin;
      this.localWeapon = me.weapon;
      if (me.weaponSkin) {
        this.localWeaponSkin = me.weaponSkin;
        this.viewmodel.setWeaponSkin(me.weaponSkin);
      }
      this.viewmodel.setWeapon(me.weapon);
      this.ammo = WEAPONS[me.weapon].magSize;
      // Place local camera directly at authoritative shared virtual coordinate spawn
      this.playerVirtualPos.set(me.pos.x, me.pos.y, me.pos.z);
      this.camera.position.copy(this.playerVirtualPos);
      this.yaw = me.yaw;
      this.targetYaw = me.yaw;
      this.pitch = me.pitch;
      this.targetPitch = me.pitch;
    }

    this.syncRoomPlayers(room.players);
    this.addFeed(`Live room ${room.code} active (shared virtual coordinates).`, 'emerald');
    this.emitHud();
  }

  public stopMatch(): void {
    this.active = false;
    this.paused = false;
    this.clearPracticeTargets();
    this.clearRemoteActors();
    this.showcaseTarget.root.visible = !this.lobbySuspended;
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.motionYaw = 0;
    this.motionPitch = 0;
    this.adsActive = false;
    this.adsBlend = 0;
    this.sprintActive = false;
    this.sprintBlend = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.hitstopTimer = 0;
    this.screenShake = 0;
    this.cameraRecoilPitch = 0;
    this.crosshairSpread = 0;
    this.emptyFeedbackTimer = 0;
    this.camera.position.set(0, 0, 0);
    this.camera.rotation.set(0, 0, 0);
    this.camera.fov = 64;
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.fov = this.weaponFov;
    this.viewmodelCamera.updateProjectionMatrix();
    this.ammo = WEAPONS[this.localWeapon].magSize;
    this.bolts.forEach((b) => {
      b.active = false;
      b.group.visible = false;
    });
    this.particles.forEach((p) => {
      p.active = false;
      p.mesh.visible = false;
    });
    this.popups.forEach((pop) => {
      pop.active = false;
      pop.sprite.visible = false;
    });
    this.aimingTarget = false;
  }

  public syncRoomPlayers(players: RoomPlayer[]): void {
    this.connectedPlayers = players.length;
    const seen = new Set<string>();
    players.forEach((p) => {
      if (p.id === this.localId) {
        this.health = p.health;
        this.alive = p.alive;
        this.score = p.score;
        this.eliminations = p.eliminations;
        this.deaths = p.deaths;
        this.shotsHit = p.hits;
        this.shotsFired = p.shots;
        return;
      }
      seen.add(p.id);
      const isOnline = p.connected !== false;
      const desiredAvatar: AvatarId = p.avatar || (p.isHost ? 'male_vanguard' : 'female_specter');
      let actor = this.remoteActors.get(p.id);
      if (actor && actor.avatarId !== desiredAvatar) {
        // Hot-swap remote operator avatar cleanly if player switches male/female operator
        this.scene.remove(actor.avatar.root);
        actor.avatar.dispose();
        this.remoteActors.delete(p.id);
        actor = undefined;
      }
      const desiredWeaponSkin: WeaponSkinId = p.weaponSkin || 'black_steel';
      if (!actor) {
        const avatar = createRemoteAvatar({
          id: p.id,
          name: p.name,
          avatarId: desiredAvatar,
          skin: p.skin,
          weapon: p.weapon,
          weaponSkin: desiredWeaponSkin,
          initialPos: p.pos,
          initialYaw: p.yaw,
          health: p.health,
          maxHealth: p.maxHealth,
          alive: p.alive,
          connected: isOnline,
        });
        this.scene.add(avatar.root);
        actor = {
          id: p.id,
          avatarId: desiredAvatar,
          name: p.name,
          skin: p.skin,
          weapon: p.weapon,
          weaponSkin: desiredWeaponSkin,
          avatar,
          health: p.health,
          maxHealth: p.maxHealth,
          alive: p.alive,
        };
        this.remoteActors.set(p.id, actor);
      } else {
        actor.name = p.name;
        actor.skin = p.skin;
        actor.weapon = p.weapon;
        actor.weaponSkin = desiredWeaponSkin;
        actor.health = p.health;
        actor.maxHealth = p.maxHealth;
        actor.alive = p.alive;
        actor.avatar.setMeta(p.name, p.skin, p.health, p.maxHealth, p.alive, isOnline, desiredWeaponSkin);
      }
    });
    for (const [id, actor] of this.remoteActors.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(actor.avatar.root);
        actor.avatar.dispose();
        this.remoteActors.delete(id);
      }
    }
  }

  public onRemoteMoved(
    id: string,
    pos: Vec3,
    yaw: number,
    pitch = 0,
    weapon: WeaponId = 'pulse',
    seq?: number
  ): void {
    const actor = this.remoteActors.get(id);
    if (!actor) return;
    // Exact shared virtual coordinates matching server raycast validation
    actor.weapon = weapon;
    actor.avatar.applyState(pos, yaw, pitch, weapon, seq);
  }

  public onRemoteShot(evt: ShotEvent): void {
    const isLocal = evt.playerId === this.localId;
    if (!isLocal) {
      const actor = this.remoteActors.get(evt.playerId);
      if (actor) {
        actor.avatar.triggerFire();
        actor.avatar.getMuzzleWorldPos(_v1);
        _v2.set(evt.dir.x, evt.dir.y, evt.dir.z).normalize();
        this.spawnBolt(_v1, _v2, evt.weapon, 'remote');
      }
    }
    if (evt.hitPoint) {
      this.spawnImpactBurst(evt.hitPoint.x, evt.hitPoint.y, evt.hitPoint.z, evt.eliminated ? 'orange' : 'cyan', evt.eliminated ? 16 : 7);
    }
    if (evt.targetId === this.localId) {
      this.damageFlash = 0.85;
      if (this.input.screenShakeEnabled && !this.input.reducedMotion) {
        this.screenShake = Math.min(0.4, this.screenShake + 0.14);
      }
      triggerHaptic(36, this.input.hapticsEnabled);
    } else if (isLocal && evt.targetId) {
      this.hitMarkerTimer = 0.22;
      this.hitMarkerKill = Boolean(evt.eliminated);
      gameAudio.playHit(Boolean(evt.eliminated));
      triggerHaptic(evt.eliminated ? [18, 24, 32] : 14, this.input.hapticsEnabled);
      if (evt.eliminated) {
        this.hitstopTimer = 0.04;
        this.addFeed('Opponent eliminated!', 'orange');
      }
      this.remoteActors.get(evt.targetId)?.avatar.flashHit(1);
    }
  }

  public onScoreUpdate(data: {
    shooterId: string;
    shooterScore: number;
    shooterEliminations: number;
    shooterHits: number;
    shooterShots: number;
    targetId: string;
    targetHealth: number;
    targetAlive: boolean;
    targetDeaths: number;
    respawnSec: number;
  }): void {
    if (data.shooterId === this.localId) {
      this.score = data.shooterScore;
      this.eliminations = data.shooterEliminations;
      this.shotsHit = data.shooterHits;
      this.shotsFired = data.shooterShots;
    }
    if (data.targetId === this.localId) {
      this.health = data.targetHealth;
      this.alive = data.targetAlive;
      this.deaths = data.targetDeaths;
      if (!data.targetAlive) {
        this.respawnTimer = data.respawnSec || RESPAWN_DELAY_SEC;
        this.addFeed(`Eliminated — respawning in ${Math.ceil(this.respawnTimer)}s`, 'slate');
      }
    } else {
      const actor = this.remoteActors.get(data.targetId);
      if (actor) {
        actor.health = data.targetHealth;
        actor.alive = data.targetAlive;
        actor.avatar.setMeta(
          actor.name,
          actor.skin,
          data.targetHealth,
          actor.maxHealth,
          data.targetAlive,
          actor.avatar.connected
        );
      }
    }
    this.emitHud();
  }

  public onPlayerRespawned(id: string, pos: Vec3, yaw: number, health: number): void {
    if (id === this.localId) {
      this.health = health;
      this.alive = true;
      this.respawnTimer = 0;
      this.ammo = WEAPONS[this.localWeapon].magSize;
      this.playerVirtualPos.set(pos.x, pos.y, pos.z);
      this.camera.position.copy(this.playerVirtualPos);
      this.yaw = yaw;
      this.targetYaw = yaw;
    } else {
      const actor = this.remoteActors.get(id);
      if (actor) {
        actor.health = health;
        actor.alive = true;
        actor.avatar.resetSpawn(pos, yaw, health);
      }
    }
  }

  public onRemoteLeft(id: string): void {
    const actor = this.remoteActors.get(id);
    if (!actor) return;
    this.addFeed(`${actor.name} left the match.`, 'slate');
    this.scene.remove(actor.avatar.root);
    actor.avatar.dispose();
    this.remoteActors.delete(id);
    this.connectedPlayers = Math.max(1, this.remoteActors.size + 1);
  }

  public setTimer(sec: number): void {
    if (this.mode === 'multiplayer') {
      this.timeRemaining = sec;
    }
  }

  private resetMatchStats(duration: number): void {
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.motionYaw = 0;
    this.motionPitch = 0;
    this.playerVirtualPos.set(0, 0, 0);
    this.camera.position.set(0, 0, 0);
    this.camera.rotation.set(0, 0, 0);
    this.health = PLAYER_MAX_HEALTH;
    this.maxHealth = PLAYER_MAX_HEALTH;
    this.alive = true;
    this.respawnTimer = 0;
    this.ammo = WEAPONS[this.localWeapon].magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.score = 0;
    this.eliminations = 0;
    this.deaths = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.headshots = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.aimingTarget = false;
    this.timeRemaining = duration;
    this.hitMarkerTimer = 0;
    this.damageFlash = 0;
    this.cameraRecoilPitch = 0;
    this.crosshairSpread = 0;
    this.emptyFeedbackTimer = 0;
    this.emptyClickCooldown = 0;
    this.feed = [];
    this.bolts.forEach((b) => {
      b.active = false;
      b.group.visible = false;
    });
    this.popups.forEach((pop) => {
      pop.active = false;
      pop.sprite.visible = false;
    });
  }

  private spawnPracticeTargets(): void {
    // Human-proportioned virtual practice operatives standing on shared AR floor plane (y = -1.25)
    // positioned in the game's virtual coordinate space relative to targetDistance.
    const defs: Array<{
      name: string;
      avatarId: AvatarId;
      weapon: WeaponId;
      pattern: TargetPattern;
      yaw: number;
      distScale: number;
      y: number;
      speed: number;
      skin: SkinId;
      hairHex: number;
      skinToneHex: number;
      hp: number;
    }> = [
      { name: 'AEGIS-01', avatarId: 'male_vanguard', weapon: 'pulse', pattern: 'patrol', yaw: -0.44, distScale: 0.94, y: -1.25, speed: 0.68, skin: 'amber', hairHex: 0x1a1817, skinToneHex: 0xb8866b, hp: 100 },
      { name: 'NOVA-VR', avatarId: 'female_specter', weapon: 'ump', pattern: 'strafe', yaw: 0.0, distScale: 1.0, y: -1.25, speed: 0.85, skin: 'cobalt', hairHex: 0x261b18, skinToneHex: 0xc89a7e, hp: 100 },
      { name: 'SENTINEL-04', avatarId: 'male_vanguard', weapon: 'woodpecker', pattern: 'guard', yaw: 0.46, distScale: 0.96, y: -1.25, speed: 0.62, skin: 'crimson', hairHex: 0x2d231c, skinToneHex: 0xa67458, hp: 100 },
      { name: 'KESTREL', avatarId: 'female_specter', weapon: 'desert_eagle', pattern: 'weave', yaw: -0.82, distScale: 1.18, y: -1.25, speed: 0.72, skin: 'emerald', hairHex: 0x151313, skinToneHex: 0xd1a387, hp: 100 },
      { name: 'STRIKER-07', avatarId: 'male_vanguard', weapon: 'm40', pattern: 'strafe', yaw: 0.84, distScale: 1.16, y: -1.25, speed: 0.76, skin: 'amber', hairHex: 0x211f20, skinToneHex: 0xc49477, hp: 100 },
    ];
    defs.forEach((cfg, i) => {
      const id = `ar-target-${i}`;
      const rig = createARTargetRig(cfg.name, cfg.skin, {
        avatarId: cfg.avatarId,
        weapon: cfg.weapon,
        hairHex: cfg.hairHex,
        skinToneHex: cfg.skinToneHex,
        targetId: id,
      });
      const dist = THREE.MathUtils.clamp(this.targetDistance * cfg.distScale, 4.5, 25);
      const x = -Math.sin(cfg.yaw) * dist;
      const z = -Math.cos(cfg.yaw) * dist;
      rig.root.position.set(x, cfg.y, z);
      rig.root.lookAt(0, cfg.y, 0);
      this.scene.add(rig.root);
      this.targets.push({
        id,
        name: cfg.name,
        rig,
        pattern: cfg.pattern,
        baseYaw: cfg.yaw,
        distScale: cfg.distScale,
        currentDist: dist,
        baseY: cfg.y,
        phase: i * 1.45,
        speed: cfg.speed,
        lastYawPos: cfg.yaw,
        health: cfg.hp,
        maxHealth: cfg.hp,
        alive: true,
        eliminating: false,
        elimTimer: 0,
        elimDuration: 0.65,
        respawnTimer: 0,
        fireCooldown: 2.8 + i * 0.9,
      });
    });
  }

  private clearPracticeTargets(): void {
    this.targets.forEach((t) => {
      this.scene.remove(t.rig.root);
      t.rig.dispose();
    });
    this.targets = [];
  }

  private clearRemoteActors(): void {
    this.remoteActors.forEach((a) => {
      this.scene.remove(a.avatar.root);
      a.avatar.dispose();
    });
    this.remoteActors.clear();
  }

  private addFeed(text: string, accent: FeedEntry['accent']): void {
    this.feed.unshift({ id: `${Date.now()}-${Math.random()}`, text, accent, ts: Date.now() });
    if (this.feed.length > 4) this.feed.length = 4;
  }

  /** Zero-latency immediate firing entry point for pointer/touch FIRE press */
  public fireNow(): void {
    if (!this.active || this.paused) return;
    this.fireLocalWeapon();
    this.emitHud();
  }

  private triggerReload(): void {
    const def = WEAPONS[this.localWeapon];
    if (this.reloading || this.ammo >= def.magSize) return;
    this.reloading = true;
    this.reloadTimer = def.reloadMs / 1000;
    gameAudio.playReload(def.id, def.reloadMs);
    triggerHaptic(12, this.input.hapticsEnabled);
  }

  private fireLocalWeapon(): void {
    const def = WEAPONS[this.localWeapon];
    if (!this.alive) return;
    if (this.reloading) {
      if (this.emptyClickCooldown <= 0) {
        this.emptyClickCooldown = 0.24;
        this.emptyFeedbackTimer = 0.45;
        gameAudio.playEmptyClick();
        triggerHaptic(8, this.input.hapticsEnabled);
      }
      return;
    }
    if (this.fireCooldown > 0) return;
    if (this.ammo <= 0) {
      if (this.emptyClickCooldown <= 0) {
        this.emptyClickCooldown = 0.28;
        this.emptyFeedbackTimer = 0.6;
        gameAudio.playEmptyClick();
        triggerHaptic(10, this.input.hapticsEnabled);
      }
      this.triggerReload();
      return;
    }

    this.ammo -= 1;
    this.fireCooldown = def.fireRateMs / 1000;

    // Per-weapon recoil kick, camera pitch climb, reticle bloom & haptics
    const anim = WEAPON_ANIM_PROFILES[def.id];
    this.viewmodel.triggerRecoil(anim.recoilPitchMult);
    this.cameraRecoilPitch = Math.min(0.11, this.cameraRecoilPitch + anim.cameraRecoilPitch);
    this.crosshairSpread = Math.min(1, this.crosshairSpread + anim.crosshairSpreadKick);
    if (this.input.screenShakeEnabled && !this.input.reducedMotion) {
      this.screenShake = Math.min(0.28, this.screenShake + anim.screenShake);
    }

    gameAudio.playShot(def.id);
    triggerHaptic(anim.hapticMs, this.input.hapticsEnabled);

    _raycaster.setFromCamera(_ndcCenter, this.camera);
    const camOrigin = _raycaster.ray.origin;
    const camDir = _raycaster.ray.direction;

    // Tighten spread strongly when aiming down sights (real tactical ADS accuracy reward)
    const spreadMult = 1 - this.adsBlend * 0.72;
    _v2.copy(camDir);
    _v2.x += (Math.random() - 0.5) * def.spread * spreadMult;
    _v2.y += (Math.random() - 0.5) * def.spread * spreadMult;
    _v2.normalize();

    // Project visible muzzle tip from the separate viewmodelCamera into world AR camera coordinates
    this.viewmodel.muzzlePoint.getWorldPosition(_v1);
    _v1.project(this.viewmodelCamera);
    _v1.unproject(this.camera);
    _v1.sub(camOrigin).normalize().multiplyScalar(1.05).add(camOrigin);

    _lookAtPt.copy(camOrigin).addScaledVector(_v2, 35);
    _v3.copy(_lookAtPt).sub(_v1).normalize();

    this.shotsFired += 1;

    if (this.mode === 'multiplayer') {
      this.callbacks.onFireLocal(
        def.id,
        { x: camOrigin.x, y: camOrigin.y, z: camOrigin.z },
        { x: _v2.x, y: _v2.y, z: _v2.z }
      );
      this.spawnBolt(_v1, _v3, def.id, 'local');
    } else {
      // Genuine THREE.Raycaster from the center crosshair against virtual opponent proxy hitboxes only
      this.raycastCandidates.length = 0;
      for (const t of this.targets) {
        if (!t.alive || t.eliminating) continue;
        t.rig.root.updateMatrixWorld(true);
        for (const hm of t.rig.hitMeshes) this.raycastCandidates.push(hm);
      }

      _raycaster.near = 0.2;
      _raycaster.far = def.range;
      _raycaster.set(camOrigin, _v2);
      const intersects = _raycaster.intersectObjects(this.raycastCandidates, false);

      if (intersects.length > 0) {
        const best = intersects[0];
        const hitId = best.object.userData.targetId as string | undefined;
        const hitPart = best.object.userData.part as 'head' | 'body' | undefined;
        const hitTarget = this.targets.find((t) => t.id === hitId && t.alive && !t.eliminating);
        if (hitTarget) {
          const isHeadshot = hitPart === 'head';
          const dmg = isHeadshot ? Math.round(def.damage * 1.5) : def.damage;
          const pts = isHeadshot ? def.scorePerHit + 20 : def.scorePerHit;
          this.shotsHit += 1;
          this.score += pts;
          hitTarget.health = Math.max(0, hitTarget.health - dmg);
          hitTarget.rig.flashHit(isHeadshot ? 1.2 : 1.0);
          hitTarget.rig.setLabel(hitTarget.name, hitTarget.health / hitTarget.maxHealth);
          const killed = hitTarget.health <= 0;
          this.spawnImpactBurst(
            best.point.x,
            best.point.y,
            best.point.z,
            killed || isHeadshot ? 'orange' : 'cyan',
            killed ? 20 : isHeadshot ? 12 : 8
          );
          this.hitMarkerTimer = 0.24;
          this.hitMarkerKill = killed || isHeadshot;
          gameAudio.playHit(killed);
          triggerHaptic(killed ? [18, 24, 32] : isHeadshot ? [12, 16] : 14, this.input.hapticsEnabled);
          if (isHeadshot) this.headshots += 1;
          this.spawnDamagePopup(
            best.point.x,
            best.point.y + 0.25,
            best.point.z,
            killed ? `KO +${pts + 50}` : isHeadshot ? `-${dmg} CRIT` : `-${dmg}`,
            killed ? '#f97316' : isHeadshot ? '#38bdf8' : '#f8fafc'
          );
          if (killed) {
            hitTarget.eliminating = true;
            hitTarget.elimTimer = hitTarget.elimDuration;
            hitTarget.rig.triggerElimination();
            this.eliminations += 1;
            this.streak += 1;
            if (this.streak > this.bestStreak) this.bestStreak = this.streak;
            this.score += 50;
            this.hitstopTimer = 0.036;
            this.addFeed(
              `${hitTarget.name} eliminated${isHeadshot ? ' (HEADSHOT)' : ''} (+${pts + 50})`,
              'orange'
            );
          } else if (isHeadshot) {
            this.addFeed(`Headshot on ${hitTarget.name} (+${pts})`, 'cyan');
          }
        }
      }

      this.spawnBolt(_v1, _v3, def.id, 'local');
    }

    if (this.ammo === 0) {
      this.emptyFeedbackTimer = 0.7;
      this.triggerReload();
    }
  }

  private spawnBolt(origin: THREE.Vector3, dir: THREE.Vector3, weapon: WeaponId | 'bot', owner: PooledBolt['owner']): void {
    const bolt = this.bolts.find((b) => !b.active);
    if (!bolt) return;
    bolt.active = true;
    bolt.owner = owner;
    bolt.pos.copy(origin);
    const speed = weapon === 'bot' ? 18 : WEAPONS[weapon].projectileSpeed * 0.8;
    bolt.vel.copy(dir).multiplyScalar(speed);
    bolt.life = 0;
    bolt.maxLife = weapon === 'bot' ? 1.15 : 0.68;
    bolt.sheath.material = this.boltMats[weapon];
    const lenScale =
      weapon === 'm40'
        ? 1.75
        : weapon === 'woodpecker'
          ? 1.45
          : weapon === 'ump'
            ? 0.9
            : weapon === 'desert_eagle'
              ? 1.05
              : 1.15;
    bolt.group.scale.set(1, 1, lenScale);
    bolt.group.position.copy(origin);
    _lookAtPt.copy(origin).add(dir);
    bolt.group.lookAt(_lookAtPt);
    bolt.group.visible = true;
  }

  private spawnImpactBurst(x: number, y: number, z: number, color: keyof GameEngine['particleMats'], count: number): void {
    const budgetMult = this.graphicsQuality === 'LOW' ? 0.45 : this.graphicsQuality === 'MEDIUM' ? 0.75 : 1;
    const maxCount = Math.max(3, Math.round(count * budgetMult));
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.pos.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.3) * Math.PI;
      const spd = 2.2 + Math.random() * 5.8;
      p.vel.set(Math.cos(ang) * Math.cos(elev) * spd, Math.sin(elev) * spd, Math.sin(ang) * Math.cos(elev) * spd);
      p.life = 0;
      p.maxLife = 0.25 + Math.random() * 0.28;
      p.baseScale = 0.7 + Math.random() * 0.85;
      p.mesh.material = this.particleMats[color];
      p.mesh.position.copy(p.pos);
      p.mesh.scale.setScalar(p.baseScale);
      p.mesh.visible = true;
      spawned++;
      if (spawned >= maxCount) break;
    }
  }

  private spawnDamagePopup(x: number, y: number, z: number, text: string, color: string): void {
    const pop = this.popups.find((p) => !p.active);
    if (!pop) return;
    const ctx = pop.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, pop.canvas.width, pop.canvas.height);
    ctx.font = '700 32px "Barlow Condensed", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(7, 10, 16, 0.92)';
    ctx.strokeText(text, pop.canvas.width / 2, pop.canvas.height / 2);
    ctx.fillStyle = color;
    ctx.fillText(text, pop.canvas.width / 2, pop.canvas.height / 2);
    pop.tex.needsUpdate = true;
    pop.active = true;
    pop.life = 0;
    pop.maxLife = 0.68;
    pop.vy = 1.65;
    pop.mat.opacity = 1;
    pop.sprite.position.set(x + (Math.random() - 0.5) * 0.22, y, z);
    pop.sprite.visible = true;
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.isTimeoutFrame = true;
      this.afterDraw(() => this.tick());
    } else {
      this.isTimeoutFrame = false;
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.isTimeoutFrame = true;
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.isTimeoutFrame = true;
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.isTimeoutFrame = true;
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.isTimeoutFrame = true;
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsAccum += rawDt;
    this.fpsSamples += 1;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsSamples = 0;
    }

    if (this.lobbySuspended && !this.active) {
      this.scheduleNext();
      return;
    }

    if (!this.paused && !this.contextLost) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.elapsed += dt;
        this.updateScene(dt);
      }
    }

    if (!this.contextLost) {
      // Two-pass transparent composite: world AR scene first, then depth-cleared viewmodel pass
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, this.camera);
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
    }

    this.scheduleNext();
  }

  private updateScene(dt: number): void {
    const def = WEAPONS[this.localWeapon];
    const ammoRatio = Math.max(0, Math.min(1, this.ammo / def.magSize));

    if (!this.active) {
      // Title screen: crisp viewmodel showcase + hovering AR target drone (no sky/ground/character)
      this.camera.position.set(0, 0, 0);
      this.camera.rotation.set(0, 0, 0);
      this.viewmodel.animate(
        dt,
        this.elapsed,
        0,
        Math.sin(this.elapsed * 0.65) * 0.16,
        Math.cos(this.elapsed * 0.85) * 0.1,
        ammoRatio,
        this.input.reducedMotion
      );
      this.showcaseTarget.root.position.set(
        1.55 + Math.sin(this.elapsed * 0.65) * 0.18,
        -1.25,
        -4.6
      );
      this.showcaseTarget.root.lookAt(0, -1.25, 0);
      this.showcaseTarget.animate(dt, this.elapsed, { moveSpeed: 0.12 });
      return;
    }

    // Optional hand-gesture aim steering
    if (this.input.cameraAimActive) {
      const deadzone = 0.07;
      const dx = Math.abs(this.input.handAimDeltaX) > deadzone ? this.input.handAimDeltaX : 0;
      const dy = Math.abs(this.input.handAimDeltaY) > deadzone ? this.input.handAimDeltaY : 0;
      this.targetYaw -= dx * this.input.handSensitivity * 1.8 * dt;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * this.input.handSensitivity * 1.2 * dt, -0.78, 0.78);
    }

    // Keyboard WASD/arrow or left virtual joystick movement
    const moveMag = Math.min(1, Math.hypot(this.input.moveX, this.input.moveZ));
    const speedMult = this.sprintActive && moveMag > 0.1 && !this.adsActive ? 1.65 : this.adsActive ? 0.65 : 1.0;
    if (moveMag > 0.01) {
      if (this.mode === 'multiplayer') {
        // Move inside shared virtual coordinate space (camera view remains anchored over own rear feed)
        const moveSpd = 5.2 * speedMult * dt;
        const sinY = Math.sin(this.yaw + this.motionYaw);
        const cosY = Math.cos(this.yaw + this.motionYaw);
        const forwardX = -sinY * this.input.moveZ;
        const forwardZ = -cosY * this.input.moveZ;
        const strafeX = cosY * this.input.moveX;
        const strafeZ = -sinY * this.input.moveX;
        this.playerVirtualPos.x = THREE.MathUtils.clamp(this.playerVirtualPos.x + (forwardX + strafeX) * moveSpd, -16, 16);
        this.playerVirtualPos.z = THREE.MathUtils.clamp(this.playerVirtualPos.z + (forwardZ + strafeZ) * moveSpd, -16, 16);
      } else {
        this.targetYaw -= this.input.moveX * 1.55 * speedMult * dt;
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + this.input.moveZ * 0.95 * speedMult * dt, -0.72, 0.72);
      }
    }
    this.camera.position.copy(this.playerVirtualPos);
    // Keep invisible AR ground shadow receiver centered under the player's horizontal coordinates
    this.shadowGroundMesh.position.set(this.playerVirtualPos.x, -1.25, this.playerVirtualPos.z);
    this.worldKey.position.set(this.playerVirtualPos.x + 5, 11, this.playerVirtualPos.z + 7);
    this.worldKey.target.position.set(this.playerVirtualPos.x, -1.25, this.playerVirtualPos.z);
    this.sampleLiveCameraLighting(dt);

    // Smooth ADS & Sprint blend states + dynamic FOV zoom/widening
    const effectiveAds = this.adsActive && !this.reloading ? 1 : 0;
    const effectiveSprint = this.sprintActive && moveMag > 0.15 && !effectiveAds && !this.reloading ? 1 : 0;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, effectiveAds, 14, dt);
    this.sprintBlend = THREE.MathUtils.damp(this.sprintBlend, effectiveSprint, 10, dt);

    const adsTargetFov = def.adsFov;
    const desiredWorldFov =
      THREE.MathUtils.lerp(64, adsTargetFov, this.adsBlend) + this.sprintBlend * 4;
    if (Math.abs(this.camera.fov - desiredWorldFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredWorldFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }
    const adsVmFov = Math.max(34, this.weaponFov - 9);
    const desiredVmFov = THREE.MathUtils.lerp(this.weaponFov, adsVmFov, this.adsBlend);
    if (Math.abs(this.viewmodelCamera.fov - desiredVmFov) > 0.05) {
      this.viewmodelCamera.fov = THREE.MathUtils.damp(this.viewmodelCamera.fov, desiredVmFov, 14, dt);
      this.viewmodelCamera.updateProjectionMatrix();
    }

    this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, 18, dt);
    this.pitch = THREE.MathUtils.damp(this.pitch, this.targetPitch, 18, dt);
    this.aimSwayX = THREE.MathUtils.damp(this.aimSwayX, 0, 8, dt);
    this.aimSwayY = THREE.MathUtils.damp(this.aimSwayY, 0, 8, dt);

    // Rotational phone motion aiming channel (combines cleanly with touch/mouse in hybrid mode)
    const useMotion =
      this.motionController !== null &&
      (this.input.aimMode === 'motion' || this.input.aimMode === 'hybrid');
    if (this.motionController) {
      const mOut = this.motionController.step(dt);
      if (useMotion && mOut.active) {
        this.motionYaw = mOut.yaw;
        this.motionPitch = mOut.pitch;
        this.gyroSwayX = mOut.swayX;
        this.gyroSwayY = mOut.swayY;
      } else {
        this.motionYaw = THREE.MathUtils.damp(this.motionYaw, 0, 12, dt);
        this.motionPitch = THREE.MathUtils.damp(this.motionPitch, 0, 12, dt);
        this.gyroSwayX = THREE.MathUtils.damp(this.gyroSwayX, 0, 6, dt);
        this.gyroSwayY = THREE.MathUtils.damp(this.gyroSwayY, 0, 6, dt);
      }
    } else {
      this.gyroSwayX = THREE.MathUtils.damp(this.gyroSwayX, 0, 6, dt);
      this.gyroSwayY = THREE.MathUtils.damp(this.gyroSwayY, 0, 6, dt);
    }

    // Automatic smooth recovery for recoil pitch & crosshair expansion
    this.cameraRecoilPitch = THREE.MathUtils.damp(this.cameraRecoilPitch, 0, 11.5, dt);
    this.crosshairSpread = THREE.MathUtils.damp(this.crosshairSpread, 0, 9.5, dt);

    const shakeAmt = this.input.screenShakeEnabled && !this.input.reducedMotion ? this.screenShake : 0;
    const sx = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;
    const sy = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;

    const finalYaw = this.yaw + this.motionYaw;
    const finalPitch = THREE.MathUtils.clamp(
      this.pitch + this.motionPitch + this.cameraRecoilPitch,
      -0.95,
      0.95
    );
    this.camera.rotation.set(finalPitch + sy * 0.25, finalYaw + sx * 0.25, 0);

    // Timers
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.emptyClickCooldown = Math.max(0, this.emptyClickCooldown - dt);
    this.emptyFeedbackTimer = Math.max(0, this.emptyFeedbackTimer - dt);
    this.screenShake = Math.max(0, this.screenShake - dt * 2.8);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.6);

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.ammo = WEAPONS[this.localWeapon].magSize;
        triggerHaptic(14, this.input.hapticsEnabled);
      }
    }

    if (this.input.reloadPressed) {
      this.input.reloadPressed = false;
      this.triggerReload();
    }

    const reloadProg = this.reloading ? 1 - this.reloadTimer / (WEAPONS[this.localWeapon].reloadMs / 1000) : 0;
    const totalSwayX = THREE.MathUtils.clamp(this.aimSwayX + this.gyroSwayX, -1.1, 1.1);
    const totalSwayY = THREE.MathUtils.clamp(this.aimSwayY + this.gyroSwayY, -1.1, 1.1);
    this.viewmodel.animate(
      dt,
      this.elapsed,
      reloadProg,
      totalSwayX,
      totalSwayY,
      ammoRatio,
      this.input.reducedMotion,
      this.adsBlend,
      this.sprintBlend,
      moveMag,
      this.input.moveX
    );

    if (this.alive) {
      const wantsFire =
        this.input.fireHeld ||
        this.input.fireJustPressed ||
        (this.input.handFiring && !this.input.handPaused);
      this.input.fireJustPressed = false;
      if (wantsFire) {
        this.fireLocalWeapon();
      }
    } else {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.mode === 'practice' && this.respawnTimer <= 0) {
        this.health = this.maxHealth;
        this.alive = true;
        this.ammo = WEAPONS[this.localWeapon].magSize;
      }
    }

    // Practice virtual opponents (Training Robots + Futuristic Avatars)
    if (this.mode === 'practice') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      for (const t of this.targets) {
        if (!t.alive) {
          t.respawnTimer -= dt;
          if (t.respawnTimer <= 0) {
            t.alive = true;
            t.eliminating = false;
            t.elimTimer = 0;
            t.health = t.maxHealth;
            t.baseYaw = (Math.random() - 0.5) * 1.65;
            t.lastYawPos = t.baseYaw;
            t.distScale = 0.88 + Math.random() * 0.34;
            t.currentDist = THREE.MathUtils.clamp(this.targetDistance * t.distScale, 4.5, 25);
            t.rig.resetAlive();
            t.rig.root.visible = true;
            t.rig.setLabel(t.name, 1);
          }
          continue;
        }

        if (t.eliminating) {
          t.elimTimer -= dt;
          const progress = 1 - Math.max(0, t.elimTimer / t.elimDuration);
          t.rig.animate(dt, this.elapsed, { eliminating: true, elimProgress: progress });
          if (t.elimTimer <= 0) {
            t.alive = false;
            t.eliminating = false;
            t.respawnTimer = 2.2;
            t.rig.root.visible = false;
          }
          continue;
        }

        t.phase += dt * t.speed;
        const desiredDist = THREE.MathUtils.clamp(this.targetDistance * t.distScale, 4.5, 25);
        t.currentDist = THREE.MathUtils.damp(t.currentDist, desiredDist, 6, dt);

        // Distinct virtual movement profile per opponent
        let yawOffset = 0;
        let depthOffset = 0;
        if (t.pattern === 'patrol') {
          yawOffset = Math.sin(t.phase) * 0.34;
          depthOffset = Math.sin(t.phase * 0.5) * 0.55;
        } else if (t.pattern === 'strafe') {
          // Brisk lateral dash-pause rhythm
          const wave = Math.sin(t.phase * 1.15);
          yawOffset = Math.sign(wave) * Math.pow(Math.abs(wave), 0.58) * 0.32;
          depthOffset = Math.cos(t.phase * 0.85) * 0.4;
        } else if (t.pattern === 'weave') {
          // Figure-8 dual frequency weave
          yawOffset = Math.sin(t.phase) * 0.36;
          depthOffset = Math.sin(t.phase * 2.0) * 1.25;
        } else {
          // Guard: narrower measured defensive sweep
          yawOffset = Math.sin(t.phase * 0.8) * 0.2;
          depthOffset = Math.cos(t.phase * 0.6) * 0.35;
        }
        const yawPos = t.baseYaw + yawOffset;
        const yawVel = (yawPos - t.lastYawPos) / Math.max(0.001, dt);
        t.lastYawPos = yawPos;
        const dist = THREE.MathUtils.clamp(t.currentDist + depthOffset, 4.2, 26);
        t.rig.root.position.set(-Math.sin(yawPos) * dist, t.baseY, -Math.cos(yawPos) * dist);
        t.rig.root.lookAt(0, t.baseY, 0);

        t.fireCooldown -= dt;
        const windup = t.fireCooldown < 0.65 && t.fireCooldown > 0 ? 1 - t.fireCooldown / 0.65 : 0;
        if (t.fireCooldown <= 0 && this.alive) {
          t.fireCooldown = 3.4 + Math.random() * 2.2;
          t.rig.triggerFire();
          t.rig.root.updateMatrixWorld(true);
          t.rig.getMuzzleWorldPos(_v1);
          _v2.set(0, 0, 0).sub(_v1).normalize();
          this.spawnBolt(_v1, _v2, 'bot', 'bot');
        }

        const speedNorm = Math.min(1, Math.abs(yawVel) * 3.0);
        const strafeDir = THREE.MathUtils.clamp(yawVel * 3.8, -1, 1);
        t.rig.animate(dt, this.elapsed, {
          moveSpeed: speedNorm,
          strafeDir,
          windup,
        });
      }

      if (this.timeRemaining <= 0) {
        this.emitHud();
        this.active = false;
        const acc = this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0;
        this.callbacks.onPracticeEnded([
          {
            id: 'local',
            name: this.localName,
            skin: this.localSkin,
            score: this.score,
            eliminations: this.eliminations,
            deaths: this.deaths,
            accuracy: acc,
            headshots: this.headshots,
            bestStreak: this.bestStreak,
            isLocal: true,
          },
        ]);
        return;
      }
    }

    // Remote multiplayer virtual player avatar interpolation (mirrored yaw/pitch aim & recoil)
    this.remoteActors.forEach((a) => {
      a.avatar.update(dt, this.elapsed);
    });

    // Update dual-layer tracer bolts
    for (const b of this.bolts) {
      if (!b.active) continue;
      b.life += dt;
      b.pos.addScaledVector(b.vel, dt);
      b.group.position.copy(b.pos);

      if (b.owner === 'bot' && this.alive && b.pos.lengthSq() < 1.15 * 1.15) {
        b.active = false;
        b.group.visible = false;
        this.health = Math.max(0, this.health - 6);
        this.damageFlash = 0.72;
        if (this.input.screenShakeEnabled && !this.input.reducedMotion) {
          this.screenShake = Math.min(0.32, this.screenShake + 0.12);
        }
        triggerHaptic(32, this.input.hapticsEnabled);
        if (this.health <= 0) {
          this.alive = false;
          this.deaths += 1;
          this.streak = 0;
          this.respawnTimer = 2.6;
          this.addFeed('Systems overloaded — rebooting', 'slate');
        }
        continue;
      }

      if (b.life >= b.maxLife) {
        b.active = false;
        b.group.visible = false;
      }
    }

    // Update pooled particles
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 5.2 * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      const t = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(p.baseScale * t);
    }

    // Update floating 3D damage popups
    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.active = false;
        pop.sprite.visible = false;
        continue;
      }
      const pNorm = pop.life / pop.maxLife;
      pop.sprite.position.y += pop.vy * (1 - pNorm * 0.55) * dt;
      pop.mat.opacity = pNorm < 0.6 ? 1 : Math.max(0, 1 - (pNorm - 0.6) / 0.4);
      const scalePop = pNorm < 0.14 ? THREE.MathUtils.lerp(0.75, 1.12, pNorm / 0.14) : THREE.MathUtils.lerp(1.12, 0.94, pNorm);
      pop.sprite.scale.set(1.05 * scalePop, 0.37 * scalePop, 1);
    }

    // Throttled multiplayer state sync
    if (this.mode === 'multiplayer') {
      this.syncEmitAccum += dt;
      if (this.syncEmitAccum >= 0.05) {
        this.syncEmitAccum = 0;
        this.callbacks.onStateSync(
          { x: this.playerVirtualPos.x, y: this.playerVirtualPos.y, z: this.playerVirtualPos.z },
          this.yaw + this.motionYaw,
          THREE.MathUtils.clamp(this.pitch + this.motionPitch, -0.95, 0.95),
          this.localWeapon
        );
      }
    }

    // Throttled HUD updates + lightweight center-crosshair target-lock check (~15 Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      if (this.mode === 'practice' && this.active && !this.paused) {
        this.raycastCandidates.length = 0;
        for (const t of this.targets) {
          if (!t.alive || t.eliminating) continue;
          for (const hm of t.rig.hitMeshes) this.raycastCandidates.push(hm);
        }
        _raycaster.setFromCamera(_ndcCenter, this.camera);
        _raycaster.near = 0.2;
        _raycaster.far = WEAPONS[this.localWeapon].range;
        this.aimingTarget =
          this.raycastCandidates.length > 0 &&
          _raycaster.intersectObjects(this.raycastCandidates, false).length > 0;
      } else {
        this.aimingTarget = false;
      }
      this.emitHud();
    }
  }

  private emitHud(): void {
    const def = WEAPONS[this.localWeapon];
    const acc = this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 0;
    this.callbacks.onHudUpdate({
      health: this.health,
      maxHealth: this.maxHealth,
      score: this.score,
      eliminations: this.eliminations,
      ammo: this.ammo,
      maxAmmo: def.magSize,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - this.reloadTimer / (def.reloadMs / 1000) : 0,
      weapon: this.localWeapon,
      weaponSkin: this.localWeaponSkin,
      unlockedWeapons: [...this.unlockedWeapons],
      inspecting: this.viewmodel.isInspecting(),
      timeRemaining: Math.ceil(this.timeRemaining),
      connectedPlayers: this.connectedPlayers,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      accuracy: acc,
      alive: this.alive,
      respawnSeconds: Math.ceil(this.respawnTimer),
      hitMarkerTimer: this.hitMarkerTimer,
      hitMarkerKill: this.hitMarkerKill,
      damageFlash: this.damageFlash,
      fps: this.currentFps,
      feed: [...this.feed],
      pointerLocked: this.input.pointerLocked,
      targetsActive: this.targets.filter((t) => t.alive && !t.eliminating).length,
      streak: this.streak,
      crosshairSpread: this.crosshairSpread,
      emptyFeedbackTimer: this.emptyFeedbackTimer,
      adsActive: this.adsActive,
      sprinting: this.sprintActive,
      aimingTarget: this.aimingTarget,
    });
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.aspect = aspect;
    this.viewmodelCamera.updateProjectionMatrix();
    this.viewmodel.setFraming(this.weaponOffsetX, this.weaponOffsetY, this.weaponScale, aspect, this.weaponFov);
    this.renderer.setSize(width, height);
  };

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutFrame) {
      window.clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearPracticeTargets();
    this.clearRemoteActors();
    this.showcaseTarget.dispose();
    this.viewmodel.dispose();
    this.boltCoreGeo.dispose();
    this.boltSheathGeo.dispose();
    this.boltCoreMat.dispose();
    Object.values(this.boltMats).forEach((m) => m.dispose());
    this.particleGeo.dispose();
    Object.values(this.particleMats).forEach((m) => m.dispose());
    this.popups.forEach((pop) => {
      this.scene.remove(pop.sprite);
      pop.mat.dispose();
      pop.tex.dispose();
    });
    this.popups = [];
    this.shadowGroundGeo.dispose();
    this.shadowGroundMat.dispose();
    this.envTex?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
