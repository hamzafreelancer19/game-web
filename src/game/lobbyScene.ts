import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AvatarId, SkinId, WeaponId, WeaponSkinId } from '../types.ts';
import { loadAvatarGlbAsset, type LoadedAvatarGlb } from './avatarLoader.ts';
import {
  ENVIRONMENT_GLB_URL,
  EXPECTED_GLB_PATHS,
  type LobbyAssetReport,
} from './lobbyAssets.ts';
import { configureWeaponAssetLoaders, loadWeaponGlbAsset, type WeaponGlbSockets } from './weaponLoader.ts';
import {
  applyWeaponSkinToMaterials,
  buildWeaponRig,
  createWeaponMaterialBundle,
  type WeaponMaterialBundle,
  type WeaponRig,
} from './weaponModels.ts';
import { createWeaponTextures } from './weaponTextures.ts';

export type LobbyViewMode = 'operator' | 'weapon';

export interface LobbySceneController {
  setState: (
    viewMode: LobbyViewMode,
    avatarId: AvatarId,
    skinId: SkinId,
    weaponId: WeaponId,
    weaponSkinId: WeaponSkinId,
    reducedMotion: boolean
  ) => void;
  setPointerOffset: (nx: number, ny: number) => void;
  addDragRotation: (dx: number, dy: number) => void;
  triggerInspect: () => void;
  dispose: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return true;
    const ext = probe.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
    const gpu = String(probe.getParameter(param) || '');
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function makeRadialTexture(innerRgba: string, midRgba: string, outerRgba: string, size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.45, midRgba);
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Lobby 3D Stage Controller — GLB-first architecture with ZERO primitive robot mannequin.
 * - Loads optional animated `.glb` character, weapon, and environment assets when configured.
 * - When no human character `.glb` is bundled, renders ONLY subtle atmospheric hangar dust
 *   motes and rim lights over the photorealistic studio key-art composite (honestly reported
 *   via `onAssetStatus`).
 * - In Armory weapon mode, hosts an interactive PBR turntable for inspecting all 5 weapons & 7 skins.
 */
export function createLobbyScene(
  mount: HTMLElement,
  initialView: LobbyViewMode,
  initialAvatar: AvatarId,
  initialSkin: SkinId,
  initialWeapon: WeaponId,
  initialWeaponSkin: WeaponSkinId,
  initialReducedMotion: boolean,
  onAssetStatus?: (report: LobbyAssetReport) => void
): LobbySceneController {
  const isSoftwareGl = detectSoftwareGl();
  const width = Math.max(1, mount.clientWidth || window.innerWidth);
  const height = Math.max(1, mount.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  mount.innerHTML = '';
  mount.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRt = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRt.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
  camera.position.set(0, 1.4, 3.8);

  // Three-point hangar lighting (cool key + warm orange rim + soft cool rear fill)
  const hemi = new THREE.HemisphereLight(0xc8d4e6, 0x1e1812, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xeef3fa, 2.4);
  keyLight.position.set(-2.4, 4.6, 3.2);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimOrange = new THREE.DirectionalLight(0xff8a3d, 2.8);
  rimOrange.position.set(3.2, 2.1, -2.5);
  scene.add(rimOrange);

  const rimCool = new THREE.DirectionalLight(0x8faac8, 1.15);
  rimCool.position.set(-3.4, 2.4, -2.2);
  scene.add(rimCool);

  configureWeaponAssetLoaders(renderer);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);
  const wTex = createWeaponTextures(maxAniso);
  const wm: WeaponMaterialBundle = createWeaponMaterialBundle(wTex, initialWeaponSkin, 'HIGH', trackMat);
  applyWeaponSkinToMaterials(wm, wTex, initialWeaponSkin, 'HIGH');

  // Subtle atmospheric dust motes drifting inside the hangar skylight shaft
  const dustCount = 44;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSpeeds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 4.2;
    dustPositions[i * 3 + 1] = Math.random() * 2.8 + 0.1;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 2.6;
    dustSpeeds[i] = 0.025 + Math.random() * 0.055;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustTex = makeRadialTexture('rgba(255,214,170,0.72)', 'rgba(255,190,130,0.22)', 'rgba(0,0,0,0)', 64);
  extraTex.push(dustTex);
  const dustPoints = new THREE.Points(
    dustGeo,
    trackMat(
      new THREE.PointsMaterial({
        map: dustTex,
        size: 0.042,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
  );
  scene.add(dustPoints);

  // Containers for optional real GLB models (character, weapon, environment)
  const envGroup = new THREE.Group();
  scene.add(envGroup);
  const avatarGlbGroup = new THREE.Group();
  scene.add(avatarGlbGroup);
  const weaponShowcasePivot = new THREE.Group();
  weaponShowcasePivot.position.set(0, 1.15, 0);
  weaponShowcasePivot.visible = initialView === 'weapon';
  scene.add(weaponShowcasePivot);

  let loadedAvatar: LoadedAvatarGlb | null = null;
  let loadedAvatarId: AvatarId | null = null;
  let loadedWeaponGlb: WeaponGlbSockets | null = null;
  let showcaseRig: WeaponRig | null = null;
  let loadedEnvRoot: THREE.Object3D | null = null;
  let showcaseWeaponMesh: THREE.Group | null = null;
  let showcaseWeaponId: WeaponId | null = null;
  const showcaseWeaponGeos: THREE.BufferGeometry[] = [];
  const showcaseWeaponMats: THREE.Material[] = [];
  let disposed = false;

  let viewMode: LobbyViewMode = initialView;
  let currentAvatar: AvatarId = initialAvatar;
  let currentWeapon: WeaponId = initialWeapon;
  let currentWeaponSkin: WeaponSkinId = initialWeaponSkin;
  let reducedMotion = initialReducedMotion;
  let inspectTimer = 0;

  const status: LobbyAssetReport = {
    characterState: 'idle',
    weaponState: 'idle',
    environmentState: 'idle',
    expectedCharacterPath: EXPECTED_GLB_PATHS.avatars[initialAvatar],
    expectedWeaponPath: EXPECTED_GLB_PATHS.weapons[initialWeapon],
    expectedEnvironmentPath: EXPECTED_GLB_PATHS.environment,
    weaponProgressPct: 0,
  };

  const emitStatus = () => {
    status.expectedCharacterPath = EXPECTED_GLB_PATHS.avatars[currentAvatar];
    status.expectedWeaponPath = EXPECTED_GLB_PATHS.weapons[currentWeapon];
    onAssetStatus?.({ ...status });
  };

  const disposeObjectMeshes = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else m?.dispose();
      }
    });
  };

  // Optional external GLB hangar environment loader
  const syncEnvironmentGlb = async () => {
    if (!ENVIRONMENT_GLB_URL) {
      status.environmentState = 'missing_glb';
      emitStatus();
      return;
    }
    status.environmentState = 'loading';
    emitStatus();
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(ENVIRONMENT_GLB_URL);
      if (disposed) {
        disposeObjectMeshes(gltf.scene);
        return;
      }
      loadedEnvRoot = gltf.scene;
      envGroup.add(loadedEnvRoot);
      status.environmentState = 'loaded_glb';
    } catch {
      status.environmentState = 'missing_glb';
    }
    emitStatus();
  };

  // Optional external GLB rigged human character loader (ZERO primitive mannequin fallback)
  let avatarReqToken = 0;
  const syncAvatarGlb = async (avatarId: AvatarId) => {
    if (loadedAvatarId === avatarId && status.characterState !== 'idle') return;
    loadedAvatarId = avatarId;
    const token = ++avatarReqToken;

    if (loadedAvatar) {
      avatarGlbGroup.remove(loadedAvatar.root);
      loadedAvatar.dispose();
      loadedAvatar = null;
    }

    status.characterState = 'loading';
    emitStatus();

    const asset = await loadAvatarGlbAsset(avatarId);
    if (disposed || token !== avatarReqToken) {
      asset?.dispose();
      return;
    }

    if (asset) {
      loadedAvatar = asset;
      asset.root.position.set(0, 0, 0);
      avatarGlbGroup.add(asset.root);
      status.characterState = 'loaded_glb';
    } else {
      status.characterState = 'missing_glb';
    }
    emitStatus();
  };

  // Armory weapon loader: tries GLB first (with progress), falls back cleanly to multi-part PBR turntable
  let weaponReqToken = 0;
  const setShowcaseWeapon = async (weaponId: WeaponId) => {
    if (showcaseWeaponId === weaponId && status.weaponState !== 'idle') return;
    showcaseWeaponId = weaponId;
    const token = ++weaponReqToken;

    if (loadedWeaponGlb) {
      weaponShowcasePivot.remove(loadedWeaponGlb.root);
      loadedWeaponGlb.dispose();
      loadedWeaponGlb = null;
    }
    if (showcaseWeaponMesh) {
      weaponShowcasePivot.remove(showcaseWeaponMesh);
      showcaseWeaponGeos.forEach((g) => g.dispose());
      showcaseWeaponGeos.length = 0;
      showcaseWeaponMats.forEach((m) => m.dispose());
      showcaseWeaponMats.length = 0;
      showcaseWeaponMesh = null;
      showcaseRig = null;
    }

    status.weaponState = 'loading';
    status.weaponProgressPct = 0;
    emitStatus();

    const glb = await loadWeaponGlbAsset(weaponId, undefined, (pct) => {
      if (disposed || token !== weaponReqToken) return;
      status.weaponProgressPct = pct;
      emitStatus();
    });
    if (disposed || token !== weaponReqToken) {
      glb?.dispose();
      return;
    }

    if (glb) {
      loadedWeaponGlb = glb;
      glb.root.rotation.y = Math.PI * 0.42;
      glb.root.scale.setScalar(1.75);
      weaponShowcasePivot.add(glb.root);
      status.weaponState = 'loaded_glb';
      status.weaponProgressPct = 100;
      emitStatus();
      return;
    }

    const rig = buildWeaponRig(
      weaponId,
      wm,
      (geo) => {
        showcaseWeaponGeos.push(geo);
        return geo;
      },
      (mat) => {
        showcaseWeaponMats.push(mat);
        return mat;
      }
    );
    rig.group.rotation.y = Math.PI * 0.42;
    rig.group.scale.setScalar(rig.showcaseScale);
    weaponShowcasePivot.add(rig.group);
    showcaseWeaponMesh = rig.group;
    showcaseRig = rig;
    status.weaponState = 'missing_glb';
    status.weaponProgressPct = 100;
    emitStatus();
  };

  void syncEnvironmentGlb();
  void syncAvatarGlb(initialAvatar);
  void setShowcaseWeapon(initialWeapon);

  let pointerX = 0;
  let pointerY = 0;
  let avatarTargetYaw = 0.12;
  let avatarYaw = 0.12;
  let weaponTargetYaw = 0.42;
  let weaponYaw = 0.42;
  let weaponPitch = 0.08;
  let weaponTargetPitch = 0.08;
  let contextLost = false;
  let frameId = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  const onContextRestored = () => {
    contextLost = false;
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(1, mount.clientWidth || window.innerWidth);
    const h = Math.max(1, mount.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  const _camTargetPos = new THREE.Vector3();
  const _lookAt = new THREE.Vector3();

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function tick() {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (!reducedMotion) elapsed += dt;

    const isOp = viewMode === 'operator';
    avatarGlbGroup.visible = isOp && Boolean(loadedAvatar);
    weaponShowcasePivot.visible = !isOp;

    const aspect = camera.aspect;
    const isNarrow = aspect < 1.1;
    if (isOp) {
      _camTargetPos.set(
        pointerX * 0.14,
        1.38 + pointerY * 0.06,
        isNarrow ? 4.2 : 3.7
      );
      _lookAt.set(0, 1.0, 0);
    } else {
      _camTargetPos.set(
        pointerX * 0.08,
        1.22 + pointerY * 0.04,
        isNarrow ? 2.55 : 2.0
      );
      _lookAt.set(0, 1.14, 0);
    }

    const camLambda = reducedMotion ? 20 : 5.5;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, camLambda, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, camLambda, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, camLambda, dt);
    camera.lookAt(_lookAt);

    if (isOp && loadedAvatar) {
      avatarYaw = THREE.MathUtils.damp(avatarYaw, avatarTargetYaw, 8, dt);
      avatarGlbGroup.rotation.y = avatarYaw;
      loadedAvatar.update(reducedMotion ? 0 : dt);
    } else if (!isOp) {
      if (loadedWeaponGlb?.mixer) {
        loadedWeaponGlb.mixer.update(reducedMotion ? 0 : dt);
      }
      let inspectOffsetYaw = 0;
      let inspectOffsetPitch = 0;
      let inspectOffsetRoll = 0;
      let inspectPushZ = 0;
      if (inspectTimer > 0) {
        inspectTimer = Math.max(0, inspectTimer - dt);
        const p = 1 - inspectTimer / 2.2;
        const env = Math.sin(p * Math.PI);
        inspectOffsetYaw = Math.sin(p * Math.PI * 2) * 1.15;
        inspectOffsetPitch = Math.sin(p * Math.PI * 2 - 0.5) * 0.34;
        inspectOffsetRoll = Math.sin(p * Math.PI * 2) * 0.16;
        inspectPushZ = env * 0.24;
      } else if (!reducedMotion) {
        weaponTargetYaw += dt * 0.3;
      }
      weaponYaw = THREE.MathUtils.damp(weaponYaw, weaponTargetYaw + inspectOffsetYaw, 7.5, dt);
      weaponPitch = THREE.MathUtils.damp(weaponPitch, weaponTargetPitch + inspectOffsetPitch, 7.5, dt);
      weaponShowcasePivot.rotation.y = weaponYaw;
      weaponShowcasePivot.rotation.x = weaponPitch;
      weaponShowcasePivot.rotation.z = inspectOffsetRoll;
      weaponShowcasePivot.position.z = THREE.MathUtils.damp(weaponShowcasePivot.position.z, inspectPushZ, 7, dt);
      weaponShowcasePivot.position.y = 1.14 + (reducedMotion ? 0 : Math.sin(elapsed * 1.4) * 0.02);

      // Subtle mechanical idle pulse on M40 bolt or Desert Eagle slide when inspecting
      if (showcaseRig && inspectTimer > 0) {
        const p = 1 - inspectTimer / 2.2;
        if (showcaseRig.boltHandlePivot && showcaseRig.boltHandleRestZ !== undefined) {
          const cycle = p > 0.35 && p < 0.72 ? Math.sin(((p - 0.35) / 0.37) * Math.PI) : 0;
          showcaseRig.boltHandlePivot.rotation.z = -cycle * 0.95;
          showcaseRig.boltHandlePivot.position.z = showcaseRig.boltHandleRestZ + cycle * 0.065;
          showcaseRig.boltCarrier.position.z = showcaseRig.boltRestZ + cycle * 0.065;
        } else if (showcaseRig.slideGroup && showcaseRig.slideRestZ !== undefined) {
          const rack = p > 0.35 && p < 0.65 ? Math.sin(((p - 0.35) / 0.3) * Math.PI) : 0;
          showcaseRig.slideGroup.position.z = showcaseRig.slideRestZ + rack * 0.045;
        }
      }
    }

    rimOrange.intensity = reducedMotion ? 2.7 : 2.5 + Math.sin(elapsed * 0.85) * 0.3;

    if (!reducedMotion) {
      const posAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i++) {
        let y = posAttr.getY(i) + dustSpeeds[i] * dt;
        if (y > 3.0) y = 0.08;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    if (!contextLost) {
      renderer.render(scene, camera);
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  if (isSoftwareGl) {
    afterDraw(tick);
  } else {
    frameId = requestAnimationFrame(tick);
  }

  return {
    setState: (nextView, nextAvatar, _nextSkin, nextWeapon, nextWeaponSkin, nextReduced) => {
      viewMode = nextView;
      reducedMotion = nextReduced;
      if (nextAvatar !== currentAvatar) {
        currentAvatar = nextAvatar;
        void syncAvatarGlb(nextAvatar);
      }
      if (nextWeapon !== currentWeapon) {
        currentWeapon = nextWeapon;
        inspectTimer = 0;
        void setShowcaseWeapon(nextWeapon);
      }
      if (nextWeaponSkin !== currentWeaponSkin) {
        currentWeaponSkin = nextWeaponSkin;
        applyWeaponSkinToMaterials(wm, wTex, nextWeaponSkin, 'HIGH');
      }
      emitStatus();
    },
    setPointerOffset: (nx, ny) => {
      pointerX = Math.max(-1, Math.min(1, nx));
      pointerY = Math.max(-1, Math.min(1, ny));
    },
    addDragRotation: (dx, dy) => {
      if (viewMode === 'operator' && loadedAvatar) {
        avatarTargetYaw += dx * 0.0085;
      } else if (viewMode === 'weapon') {
        weaponTargetYaw += dx * 0.0095;
        weaponTargetPitch = THREE.MathUtils.clamp(weaponTargetPitch + dy * 0.005, -0.45, 0.55);
      }
    },
    triggerInspect: () => {
      if (viewMode !== 'weapon') return;
      inspectTimer = 2.2;
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (loadedAvatar) {
        avatarGlbGroup.remove(loadedAvatar.root);
        loadedAvatar.dispose();
        loadedAvatar = null;
      }
      if (loadedWeaponGlb) {
        weaponShowcasePivot.remove(loadedWeaponGlb.root);
        loadedWeaponGlb.dispose();
        loadedWeaponGlb = null;
      }
      if (loadedEnvRoot) {
        envGroup.remove(loadedEnvRoot);
        disposeObjectMeshes(loadedEnvRoot);
        loadedEnvRoot = null;
      }
      geos.forEach((g) => g.dispose());
      showcaseWeaponGeos.forEach((g) => g.dispose());
      showcaseWeaponMats.forEach((m) => m.dispose());
      mats.forEach((m) => m.dispose());
      extraTex.forEach((t) => t.dispose());
      wTex.dispose();
      envRt.dispose();
      renderer.dispose();
      mount.innerHTML = '';
    },
  };
}
