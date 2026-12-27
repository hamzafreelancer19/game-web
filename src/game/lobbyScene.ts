import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AvatarId, SkinId, WeaponId } from '../types.ts';
import { loadAvatarGlbAsset, type LoadedAvatarGlb } from './avatarLoader.ts';
import {
  ENVIRONMENT_GLB_URL,
  EXPECTED_GLB_PATHS,
  type AssetLoadState,
  type LobbyAssetReport,
} from './lobbyAssets.ts';
import { loadWeaponGlbAsset, type WeaponGlbSockets } from './weaponLoader.ts';
import { createWeaponTextures } from './weaponTextures.ts';

export type LobbyViewMode = 'operator' | 'weapon';

export interface LobbySceneController {
  setState: (
    viewMode: LobbyViewMode,
    avatarId: AvatarId,
    skinId: SkinId,
    weaponId: WeaponId,
    reducedMotion: boolean
  ) => void;
  setPointerOffset: (nx: number, ny: number) => void;
  addDragRotation: (dx: number, dy: number) => void;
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

function makeBeveledProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 0.004,
  bevelThickness = 0.004
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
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

function addPicatinnyRail(
  parent: THREE.Object3D,
  zStart: number,
  zEnd: number,
  y: number,
  width: number,
  toothMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): void {
  const span = Math.abs(zEnd - zStart);
  const step = 0.017;
  const count = Math.max(2, Math.floor(span / step));
  const toothGeo = trackGeo(new THREE.BoxGeometry(width, 0.007, 0.009));
  const inst = new THREE.InstancedMesh(toothGeo, toothMat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.position.set(0, y, zStart - i * step);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}

interface WeaponMats {
  gunmetal: THREE.MeshPhysicalMaterial;
  titanium: THREE.MeshPhysicalMaterial;
  darkAlloy: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  carbon: THREE.MeshPhysicalMaterial;
  accentOrange: THREE.MeshStandardMaterial;
  opticGlass: THREE.MeshPhysicalMaterial;
  reticleMat: THREE.MeshBasicMaterial;
}

/**
 * Fallback procedural PBR weapon showcase used strictly in the Armory 3D
 * inspection turntable until studio `.glb` weapon models are bundled under
 * `/public/models/weapons/`.
 */
function buildShowcaseWeapon(
  weaponId: WeaponId,
  wm: WeaponMats,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const g = new THREE.Group();

  if (weaponId === 'pulse') {
    const upper = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.26, -0.02],
            [0.24, -0.02],
            [0.27, 0.012],
            [0.25, 0.042],
            [-0.24, 0.042],
            [-0.27, 0.018],
          ],
          0.044,
          0.004,
          0.004
        )
      ),
      wm.gunmetal
    );
    g.add(upper);

    const lower = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.14, -0.072],
            [0.14, -0.072],
            [0.17, -0.02],
            [-0.16, -0.02],
          ],
          0.04,
          0.003,
          0.003
        )
      ),
      wm.polymer
    );
    g.add(lower);

    const shroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.052, 0.28)), wm.carbon);
    shroud.position.set(0, 0.012, -0.24);
    g.add(shroud);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.34, 16)), wm.titanium);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.016, -0.37);
    g.add(barrel);

    const muzzle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.03, 0.06)), wm.darkAlloy);
    muzzle.position.set(0, 0.016, -0.54);
    g.add(muzzle);

    const stripGeo = trackGeo(new THREE.BoxGeometry(0.005, 0.007, 0.2));
    [-0.027, 0.027].forEach((sx) => {
      const strip = new THREE.Mesh(stripGeo, wm.accentOrange);
      strip.position.set(sx, 0.016, -0.23);
      g.add(strip);
    });

    const stockTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 12)), wm.darkAlloy);
    stockTube.rotation.x = Math.PI / 2;
    stockTube.position.set(0, 0.012, 0.33);
    g.add(stockTube);

    const stockBody = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [0.25, -0.015],
            [0.45, -0.055],
            [0.45, 0.03],
            [0.25, 0.035],
          ],
          0.038,
          0.004,
          0.004
        )
      ),
      wm.polymer
    );
    g.add(stockBody);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.125, 0.048)), wm.polymer);
    grip.position.set(0, -0.115, 0.11);
    grip.rotation.x = 0.28;
    g.add(grip);

    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.16, 0.056)), wm.darkAlloy);
    mag.position.set(0, -0.135, -0.075);
    mag.rotation.x = -0.16;
    g.add(mag);

    const foregrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.08, 0.038)), wm.polymer);
    foregrip.position.set(0, -0.05, -0.24);
    foregrip.rotation.x = 0.18;
    g.add(foregrip);

    addPicatinnyRail(g, 0.14, -0.34, 0.049, 0.028, wm.darkAlloy, trackGeo);
    const opticHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.042, 0.095)), wm.darkAlloy);
    opticHousing.position.set(0, 0.072, 0.02);
    g.add(opticHousing);
    const opticLens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.032, 0.026)), wm.opticGlass);
    opticLens.position.set(0, 0.075, -0.028);
    opticLens.rotation.y = Math.PI;
    g.add(opticLens);
    const ret = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.022, 0.022)), wm.reticleMat);
    ret.position.set(0, 0.075, 0.0);
    g.add(ret);
  } else if (weaponId === 'rapid') {
    const body = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.18, -0.045],
            [0.2, -0.045],
            [0.23, 0.0],
            [0.19, 0.042],
            [-0.17, 0.042],
            [-0.2, 0.012],
          ],
          0.048,
          0.004,
          0.004
        )
      ),
      wm.gunmetal
    );
    g.add(body);

    const sideFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.054, 0.22)), wm.carbon);
    sideFrame.position.set(0, -0.004, -0.04);
    g.add(sideFrame);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 0.19, 16)), wm.titanium);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.24);
    g.add(barrel);

    const suppressor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 18)), wm.darkAlloy);
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.012, -0.34);
    g.add(suppressor);

    const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.008, 0.14)), wm.accentOrange);
    stripe.position.set(0, 0.026, -0.09);
    g.add(stripe);

    const strutTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.016, 0.22)), wm.darkAlloy);
    strutTop.position.set(0, 0.022, 0.29);
    g.add(strutTop);
    const strutBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.014, 0.21)), wm.darkAlloy);
    strutBot.position.set(0, -0.018, 0.285);
    strutBot.rotation.x = -0.14;
    g.add(strutBot);
    const butt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.11, 0.024)), wm.polymer);
    butt.position.set(0, -0.005, 0.4);
    g.add(butt);

    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.2, 0.044)), wm.darkAlloy);
    mag.position.set(0, -0.135, -0.1);
    mag.rotation.x = -0.12;
    g.add(mag);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.12, 0.046)), wm.polymer);
    grip.position.set(0, -0.105, 0.09);
    grip.rotation.x = 0.25;
    g.add(grip);

    addPicatinnyRail(g, 0.1, -0.18, 0.049, 0.028, wm.darkAlloy, trackGeo);
    const miniDot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.032, 0.056)), wm.darkAlloy);
    miniDot.position.set(0, 0.068, 0.01);
    g.add(miniDot);
  } else {
    const receiver = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.28, -0.028],
            [0.34, -0.028],
            [0.36, 0.012],
            [0.32, 0.046],
            [-0.26, 0.046],
            [-0.3, 0.018],
          ],
          0.044,
          0.004,
          0.004
        )
      ),
      wm.gunmetal
    );
    g.add(receiver);

    const railUpper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.016, 0.44)), wm.titanium);
    railUpper.position.set(0, 0.03, -0.44);
    g.add(railUpper);
    const railLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.016, 0.44)), wm.titanium);
    railLower.position.set(0, -0.004, -0.44);
    g.add(railLower);

    const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.008, 0.4)), wm.accentOrange);
    core.position.set(0, 0.013, -0.44);
    g.add(core);

    const muzzle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.04, 0.08)), wm.darkAlloy);
    muzzle.position.set(0, 0.013, -0.68);
    g.add(muzzle);

    const stock = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [0.26, -0.02],
            [0.54, -0.068],
            [0.54, 0.036],
            [0.26, 0.038],
          ],
          0.04,
          0.004,
          0.004
        )
      ),
      wm.carbon
    );
    g.add(stock);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.125, 0.05)), wm.polymer);
    grip.position.set(0, -0.105, 0.13);
    grip.rotation.x = 0.28;
    g.add(grip);

    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.11, 0.068)), wm.darkAlloy);
    mag.position.set(0, -0.095, -0.07);
    g.add(mag);

    const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 18)), wm.darkAlloy);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.082, 0.01);
    g.add(scopeTube);
    const scopeObj = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.022, 0.07, 18)), wm.darkAlloy);
    scopeObj.rotation.x = Math.PI / 2;
    scopeObj.position.set(0, 0.082, -0.14);
    g.add(scopeObj);
    const scopeMountA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.035, 0.022)), wm.titanium);
    scopeMountA.position.set(0, 0.058, 0.06);
    g.add(scopeMountA);
    const scopeMountB = scopeMountA.clone();
    scopeMountB.position.z = -0.05;
    g.add(scopeMountB);
  }

  return g;
}

/**
 * Lobby 3D Stage Controller — GLB-first architecture with ZERO primitive robot mannequin.
 * - Loads optional animated `.glb` character, weapon, and environment assets when configured.
 * - When no human character `.glb` is bundled, renders ONLY subtle atmospheric hangar dust
 *   motes and rim lights over the photorealistic studio key-art composite (honestly reported
 *   via `onAssetStatus`).
 * - In Armory weapon mode, hosts an interactive PBR turntable for inspecting SR-07, VX-9, or LR-4
 *   (or swaps straight to a `.glb` weapon when configured).
 */
export function createLobbyScene(
  mount: HTMLElement,
  initialView: LobbyViewMode,
  initialAvatar: AvatarId,
  initialSkin: SkinId,
  initialWeapon: WeaponId,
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

  const wm: WeaponMats = {
    gunmetal: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: wTex.metalColor,
        roughnessMap: wTex.metalRoughness,
        normalMap: wTex.metalNormal,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.34,
        metalness: 0.9,
        envMapIntensity: 1.5,
        clearcoat: 0.16,
        clearcoatRoughness: 0.34,
      })
    ),
    titanium: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x9aa4b2,
        roughnessMap: wTex.metalRoughness,
        normalMap: wTex.metalNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.24,
        metalness: 0.95,
        envMapIntensity: 1.55,
      })
    ),
    darkAlloy: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1d2026,
        roughnessMap: wTex.metalRoughness,
        normalMap: wTex.metalNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.44,
        metalness: 0.85,
        envMapIntensity: 1.25,
      })
    ),
    polymer: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: wTex.polymerColor,
        roughnessMap: wTex.polymerRoughness,
        normalMap: wTex.polymerNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.86,
        metalness: 0.06,
        envMapIntensity: 0.72,
      })
    ),
    carbon: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: wTex.carbonColor,
        normalMap: wTex.carbonNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.32,
        metalness: 0.38,
        clearcoat: 0.5,
        clearcoatRoughness: 0.28,
        envMapIntensity: 1.15,
      })
    ),
    accentOrange: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.85,
        roughness: 0.3,
        metalness: 0.2,
      })
    ),
    opticGlass: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x1b2b3a,
        transparent: true,
        opacity: 0.42,
        roughness: 0.06,
        metalness: 0.2,
        clearcoat: 1.0,
      })
    ),
    reticleMat: trackMat(
      new THREE.MeshBasicMaterial({
        map: wTex.reticleTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    ),
  };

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
  let loadedEnvRoot: THREE.Object3D | null = null;
  let showcaseWeaponMesh: THREE.Group | null = null;
  let showcaseWeaponId: WeaponId | null = null;
  const showcaseWeaponGeos: THREE.BufferGeometry[] = [];
  let disposed = false;

  let viewMode: LobbyViewMode = initialView;
  let currentAvatar: AvatarId = initialAvatar;
  let currentWeapon: WeaponId = initialWeapon;
  let reducedMotion = initialReducedMotion;

  const status: LobbyAssetReport = {
    characterState: 'idle',
    weaponState: 'idle',
    environmentState: 'idle',
    expectedCharacterPath: EXPECTED_GLB_PATHS.avatars[initialAvatar],
    expectedWeaponPath: EXPECTED_GLB_PATHS.weapons[initialWeapon],
    expectedEnvironmentPath: EXPECTED_GLB_PATHS.environment,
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

  // Armory weapon loader: tries GLB first, falls back cleanly to multi-part PBR turntable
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
      showcaseWeaponMesh = null;
    }

    status.weaponState = 'loading';
    emitStatus();

    const glb = await loadWeaponGlbAsset(weaponId);
    if (disposed || token !== weaponReqToken) {
      glb?.dispose();
      return;
    }

    if (glb) {
      loadedWeaponGlb = glb;
      glb.root.rotation.y = Math.PI * 0.42;
      glb.root.scale.setScalar(1.85);
      weaponShowcasePivot.add(glb.root);
      status.weaponState = 'loaded_glb';
      emitStatus();
      return;
    }

    const wg = buildShowcaseWeapon(weaponId, wm, (geo) => {
      showcaseWeaponGeos.push(geo);
      return geo;
    });
    wg.rotation.y = Math.PI * 0.42;
    wg.scale.setScalar(1.85);
    weaponShowcasePivot.add(wg);
    showcaseWeaponMesh = wg;
    status.weaponState = 'missing_glb';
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
      if (!reducedMotion) weaponTargetYaw += dt * 0.3;
      weaponYaw = THREE.MathUtils.damp(weaponYaw, weaponTargetYaw, 7, dt);
      weaponPitch = THREE.MathUtils.damp(weaponPitch, weaponTargetPitch, 7, dt);
      weaponShowcasePivot.rotation.y = weaponYaw;
      weaponShowcasePivot.rotation.x = weaponPitch;
      weaponShowcasePivot.position.y = 1.14 + (reducedMotion ? 0 : Math.sin(elapsed * 1.4) * 0.02);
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
    setState: (nextView, nextAvatar, _nextSkin, nextWeapon, nextReduced) => {
      viewMode = nextView;
      reducedMotion = nextReduced;
      if (nextAvatar !== currentAvatar) {
        currentAvatar = nextAvatar;
        void syncAvatarGlb(nextAvatar);
      }
      if (nextWeapon !== currentWeapon) {
        currentWeapon = nextWeapon;
        void setShowcaseWeapon(nextWeapon);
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
      mats.forEach((m) => m.dispose());
      extraTex.forEach((t) => t.dispose());
      wTex.dispose();
      envRt.dispose();
      renderer.dispose();
      mount.innerHTML = '';
    },
  };
}
