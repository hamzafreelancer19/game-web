import * as THREE from 'three';
import { WEAPONS, WEAPON_ORDER } from '../config.ts';
import type { GraphicsQuality, WeaponId, WeaponSkinId } from '../types.ts';
import { createWeaponTextures, type WeaponTextureSet } from './weaponTextures.ts';
import { loadWeaponGlbAsset } from './weaponLoader.ts';
import {
  WEAPON_ANIM_PROFILES,
  applyWeaponSkinToMaterials,
  buildWeaponRig,
  createWeaponMaterialBundle,
  ensureTangents,
  makeChamferedBlock,
  type WeaponRig,
} from './weaponModels.ts';

export interface WeaponScreenBounds {
  minX: number; // normalized screen 0..1 (left -> right)
  maxX: number;
  minY: number; // normalized screen 0..1 (top -> bottom)
  maxY: number;
  widthPct: number; // percentage of screen width occupied by weapon+hands
  heightPct: number;
  crosshairClear: boolean; // true when hipfire silhouette stays clear of center crosshair (0.5, 0.5)
  clippedEdges: string[]; // 'left' | 'right' | 'top' | 'bottom' if core weapon meshes exceed viewport
}

export interface FirstPersonViewmodel {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleLight: THREE.PointLight;
  setWeapon: (weaponId: WeaponId) => void;
  setWeaponSkin: (skinId: WeaponSkinId) => void;
  triggerInspect: () => void;
  isInspecting: () => boolean;
  setFraming: (
    offsetX: number,
    offsetY: number,
    scale: number,
    aspect: number,
    weaponFov?: number
  ) => void;
  setQuality: (quality: GraphicsQuality) => void;
  setSmokeMultiplier: (mult: number) => void;
  triggerRecoil: (strength?: number) => void;
  attachExternalGlb?: (weaponId: WeaponId, url: string) => Promise<boolean>;
  measureScreenBounds: (camera: THREE.PerspectiveCamera) => WeaponScreenBounds;
  animate: (
    dt: number,
    time: number,
    reloadProgress: number,
    moveSwayX: number,
    moveSwayY: number,
    ammoRatio: number,
    reducedMotion: boolean,
    adsBlend?: number,
    sprintBlend?: number,
    moveSpeedRatio?: number,
    strafeRatio?: number
  ) => void;
  dispose: () => void;
}

// Pre-allocated math scratch objects for zero-GC per-frame updates
const _targetLeftPos = new THREE.Vector3();
const _targetLeftRot = new THREE.Euler();
const _flashColorScratch = new THREE.Color();
const _whiteColor = new THREE.Color(0xffffff);
const _projVec = new THREE.Vector3();
const _boxScratch = new THREE.Box3();

// Helpers moved to ./weaponModels.ts; retaining viewmodel hand & animation helpers below.

/**
 * Builds an articulated, naturally proportioned tactical gloved hand
 * (strictly hand + continuous forearm cuff; zero torso, shoulders, or head).
 */
function buildTacticalHand(
  side: 'left' | 'right',
  mats: {
    gloveFabric: THREE.MeshStandardMaterial;
    gloveLeather: THREE.MeshStandardMaterial;
    knuckleArmor: THREE.MeshPhysicalMaterial;
    cuffMat: THREE.MeshStandardMaterial;
    strapMat: THREE.MeshStandardMaterial;
    metalClip: THREE.MeshStandardMaterial;
    watchDialMat: THREE.MeshBasicMaterial;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): { group: THREE.Group; triggerFinger?: THREE.Group } {
  const g = new THREE.Group();
  const s = side === 'right' ? 1 : -1;

  // Natural human-scale glove ratio matched cleanly to rifle receiver width
  g.scale.setScalar(0.90);

  // Continuous forearm tactical sleeve tapering cleanly toward lower-right viewport corner
  const forearmPts = [
    new THREE.Vector2(0.027, -0.145),
    new THREE.Vector2(0.031, -0.06),
    new THREE.Vector2(0.0345, 0.04),
    new THREE.Vector2(0.0375, 0.145),
  ];
  const forearmGeo = ensureTangents(trackGeo(new THREE.LatheGeometry(forearmPts, 16)));
  const forearm = new THREE.Mesh(forearmGeo, mats.cuffMat);
  forearm.scale.set(0.94, 1.0, 0.80);
  forearm.rotation.x = Math.PI * 0.455;
  forearm.rotation.z = -s * 0.16;
  forearm.position.set(s * 0.015, -0.042, 0.178);
  forearm.userData.isTrailingAnchor = true;
  g.add(forearm);

  // Seamless anatomical wrist bridge connecting cuff directly into metacarpal heel
  const wristBridge = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.023, 0.042, 6, 12)),
    mats.gloveFabric
  );
  wristBridge.scale.set(1.12, 1.0, 0.72);
  wristBridge.rotation.x = Math.PI * 0.45;
  wristBridge.rotation.z = -s * 0.1;
  wristBridge.position.set(s * 0.005, -0.01, 0.048);
  g.add(wristBridge);

  // Tapered neoprene cuff band & hook-and-loop retention strap with beveled titanium buckle
  const wristCuff = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.027, 0.0305, 0.042, 16)),
    mats.gloveFabric
  );
  wristCuff.scale.set(1.06, 1.0, 0.78);
  wristCuff.rotation.x = Math.PI * 0.445;
  wristCuff.position.set(s * 0.006, -0.012, 0.064);
  g.add(wristCuff);

  const wristStrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.029, 0.004, 8, 20)),
    mats.strapMat
  );
  wristStrap.scale.set(1.05, 0.76, 1.0);
  wristStrap.rotation.x = -0.17;
  wristStrap.position.set(s * 0.006, -0.013, 0.067);
  g.add(wristStrap);

  const strapBuckle = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.014, 0.0082, 0.0085, 0.0014)),
    mats.metalClip
  );
  strapBuckle.position.set(s * 0.021, 0.012, 0.061);
  g.add(strapBuckle);

  // Subtle matte tactical field chronograph watch on left wrist
  if (side === 'left') {
    const watchBand = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.013, 18)),
      mats.strapMat
    );
    watchBand.scale.set(1.05, 1.0, 0.8);
    watchBand.rotation.x = Math.PI * 0.445;
    watchBand.position.set(s * 0.011, -0.021, 0.094);
    g.add(watchBand);

    const watchBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0155, 0.0165, 0.0085, 18)),
      mats.metalClip
    );
    watchBody.position.set(0.004, 0.009, 0.092);
    watchBody.rotation.z = -0.22;
    g.add(watchBody);

    const watchDial = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.0125, 20)),
      mats.watchDialMat
    );
    watchDial.position.set(0.0031, 0.0136, 0.092);
    watchDial.rotation.x = -Math.PI / 2;
    watchDial.rotation.y = 0.22;
    g.add(watchDial);
  }

  // Sculpted anatomical metacarpal shell + pebbled leather palm pad
  const palmBack = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.0225, 0.038, 6, 12)),
    mats.gloveFabric
  );
  palmBack.scale.set(1.22, 0.56, 1.06);
  palmBack.rotation.x = Math.PI / 2;
  palmBack.position.set(0, 0.0045, 0.016);
  g.add(palmBack);

  const palmPad = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.0205, 0.033, 6, 10)),
    mats.gloveLeather
  );
  palmPad.scale.set(1.16, 0.42, 0.98);
  palmPad.rotation.x = Math.PI / 2;
  palmPad.position.set(0, -0.0085, 0.013);
  g.add(palmPad);

  // Contoured chamfered dorsal reinforcement panel
  const dorsalPanel = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.043, 0.006, 0.029, 0.0018)),
    mats.gloveLeather
  );
  dorsalPanel.position.set(0, 0.0152, 0.014);
  dorsalPanel.rotation.x = 0.09;
  g.add(dorsalPanel);

  // Molded thenar thumb muscle pad for grounded grip contact
  const thenar = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.015, 10, 8)),
    mats.gloveLeather
  );
  thenar.scale.set(0.95, 0.72, 1.32);
  thenar.position.set(-s * 0.0205, -0.003, 0.011);
  g.add(thenar);

  // Curved anatomical carbon-polymer knuckle guard contoured across MCP arch
  const knuckleShape = new THREE.Shape();
  knuckleShape.moveTo(-0.028, -0.003);
  knuckleShape.quadraticCurveTo(0, 0.0075, 0.028, -0.003);
  knuckleShape.lineTo(0.026, -0.0075);
  knuckleShape.quadraticCurveTo(0, 0.0022, -0.026, -0.0075);
  knuckleShape.closePath();
  const knuckleGeo = ensureTangents(
    trackGeo(
      new THREE.ExtrudeGeometry(knuckleShape, {
        depth: 0.013,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.0018,
        bevelThickness: 0.0018,
      })
    )
  );
  knuckleGeo.translate(0, 0, -0.0065);
  const knucklePlate = new THREE.Mesh(knuckleGeo, mats.knuckleArmor);
  knucklePlate.position.set(0, 0.0155, -0.011);
  knucklePlate.rotation.x = 0.18;
  g.add(knucklePlate);

  // Anatomically articulated 3-phalange gloved finger builder (anchored squarely inside palm)
  const makeFinger = (
    lenA: number,
    lenB: number,
    lenC: number,
    rad: number,
    curlA: number,
    curlB: number,
    curlC: number
  ) => {
    const fg = new THREE.Group();
    const rootCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(rad * 1.04, 8, 6)),
      mats.gloveFabric
    );
    fg.add(rootCap);

    // Proximal phalanx + contoured dorsal finger armor pad
    const segA = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(rad, lenA, 6, 10)),
      mats.gloveFabric
    );
    segA.rotation.x = Math.PI / 2;
    segA.position.set(0, 0, -lenA * 0.5);
    fg.add(segA);

    const armor = new THREE.Mesh(
      trackGeo(makeChamferedBlock(rad * 1.46, rad * 0.62, lenA * 0.54, 0.001)),
      mats.knuckleArmor
    );
    armor.position.set(0, rad * 0.68, -lenA * 0.45);
    fg.add(armor);

    // Middle phalanx
    const joint1 = new THREE.Group();
    joint1.position.set(0, 0, -lenA);
    joint1.rotation.x = -curlB;
    const segB = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(rad * 0.87, lenB, 6, 10)),
      mats.gloveLeather
    );
    segB.rotation.x = Math.PI / 2;
    segB.position.set(0, 0, -lenB * 0.5);
    joint1.add(segB);

    // Distal phalanx + tactile grip fingertip pad
    const joint2 = new THREE.Group();
    joint2.position.set(0, 0, -lenB);
    joint2.rotation.x = -curlC;
    const segC = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(rad * 0.76, lenC, 6, 10)),
      mats.gloveLeather
    );
    segC.rotation.x = Math.PI / 2;
    segC.position.set(0, 0, -lenC * 0.5);
    joint2.add(segC);

    joint1.add(joint2);
    fg.add(joint1);
    fg.rotation.x = -curlA;
    return fg;
  };

  let triggerFinger: THREE.Group | undefined;

  if (side === 'right') {
    // Index finger poised cleanly over curved titanium trigger shoe
    triggerFinger = makeFinger(0.023, 0.014, 0.011, 0.0061, -0.12, 0.42, 0.34);
    triggerFinger.position.set(-0.0195, 0.008, -0.021);
    triggerFinger.rotation.y = 0.14;
    g.add(triggerFinger);

    // Middle, ring, pinky wrapped tightly around sculpted pistol grip
    const mid = makeFinger(0.024, 0.016, 0.012, 0.0066, 0.62, 0.78, 0.52);
    mid.position.set(-0.0065, 0.0065, -0.022);
    g.add(mid);

    const ring = makeFinger(0.021, 0.014, 0.011, 0.0061, 0.70, 0.82, 0.56);
    ring.position.set(0.0068, 0.0045, -0.021);
    g.add(ring);

    const pinky = makeFinger(0.016, 0.011, 0.009, 0.0053, 0.78, 0.86, 0.58);
    pinky.position.set(0.019, 0.001, -0.017);
    g.add(pinky);

    // Thumb seated over left side of grip backstrap / safety selector
    const thumb = makeFinger(0.019, 0.013, 0.010, 0.0070, 0.30, 0.34, 0.24);
    thumb.position.set(-0.0255, 0.004, 0.006);
    thumb.rotation.y = -0.8;
    thumb.rotation.z = -0.32;
    g.add(thumb);
  } else {
    // Left support hand (ergonomic C-clamp forend wrap)
    const idx = makeFinger(0.024, 0.016, 0.012, 0.0064, -0.52, -0.48, -0.32);
    idx.position.set(0.0195, 0.01, -0.02);
    idx.rotation.y = -0.16;
    g.add(idx);

    const mid = makeFinger(0.026, 0.017, 0.013, 0.0067, -0.58, -0.52, -0.36);
    mid.position.set(0.006, 0.01, -0.022);
    g.add(mid);

    const ring = makeFinger(0.023, 0.015, 0.011, 0.0063, -0.64, -0.56, -0.38);
    ring.position.set(-0.0075, 0.0085, -0.021);
    g.add(ring);

    const pinky = makeFinger(0.018, 0.012, 0.010, 0.0055, -0.68, -0.58, -0.40);
    pinky.position.set(-0.02, 0.0065, -0.017);
    g.add(pinky);

    // Thumb indexing naturally along left side rail
    const thumb = makeFinger(0.021, 0.014, 0.011, 0.0072, 0.04, 0.14, 0.10);
    thumb.position.set(0.027, 0.012, -0.003);
    thumb.rotation.y = 0.54;
    thumb.rotation.z = 0.34;
    g.add(thumb);
  }

  return { group: g, triggerFinger };
}

/**
 * AAA first-person tactical weapon & gloved hands viewmodel supporting all 5
 * weapon platforms, 7 PBR weapon skins, per-weapon animations (bolt cycling,
 * reciprocating slide, HK slap, inspect), and adaptive quality scaling.
 */
export function createFirstPersonViewmodel(
  initialWeapon: WeaponId,
  maxAnisotropy = 4,
  initialQuality: GraphicsQuality = 'HIGH',
  initialWeaponSkin: WeaponSkinId = 'black_steel'
): FirstPersonViewmodel {
  const root = new THREE.Group();
  const swayGroup = new THREE.Group();
  root.add(swayGroup);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: WeaponTextureSet = createWeaponTextures(maxAnisotropy, initialQuality);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  let currentWeaponSkin: WeaponSkinId = initialWeaponSkin;
  let currentQuality: GraphicsQuality = initialQuality;

  const weaponMats = createWeaponMaterialBundle(textures, currentWeaponSkin, initialQuality, trackMat);

  const gloveMats = {
    gloveFabric: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.gloveColor,
        roughnessMap: textures.gloveRoughness,
        normalMap: textures.gloveNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.9,
        metalness: 0.05,
        envMapIntensity: 0.66,
      })
    ),
    gloveLeather: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.leatherColor,
        roughnessMap: textures.leatherRoughness,
        normalMap: textures.leatherNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.62,
        metalness: 0.08,
        envMapIntensity: 0.76,
      })
    ),
    knuckleArmor: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x222730,
        normalMap: textures.carbonNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.38,
        metalness: 0.45,
        clearcoat: 0.44,
        clearcoatRoughness: 0.28,
      })
    ),
    cuffMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x242930,
        map: textures.gloveColor,
        roughnessMap: textures.gloveRoughness,
        normalMap: textures.gloveNormal,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughness: 0.92,
        metalness: 0.04,
        envMapIntensity: 0.6,
      })
    ),
    strapMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16191e,
        roughness: 0.84,
        metalness: 0.1,
      })
    ),
    metalClip: weaponMats.satinTitanium,
    watchDialMat: trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.watchDialTex,
      })
    ),
  };

  const rigs = {} as Record<WeaponId, WeaponRig>;
  for (const wId of WEAPON_ORDER) {
    rigs[wId] = buildWeaponRig(wId, weaponMats, trackGeo, trackMat);
  }

  const externalDisposers: Array<() => void> = [];

  (Object.keys(rigs) as WeaponId[]).forEach((id) => {
    rigs[id].group.visible = id === initialWeapon;
    swayGroup.add(rigs[id].group);
  });

  // --- Attach Articulated Virtual Gloved Hands (hands & cuffs ONLY, zero body) ---
  const rightHand = buildTacticalHand('right', gloveMats, trackGeo);
  rightHand.group.position.copy(rigs[initialWeapon].rightHandGripPos);
  rightHand.group.rotation.copy(rigs[initialWeapon].rightHandGripRot);
  swayGroup.add(rightHand.group);

  const leftHand = buildTacticalHand('left', gloveMats, trackGeo);
  leftHand.group.position.copy(rigs[initialWeapon].leftHandGripPos);
  leftHand.group.rotation.copy(rigs[initialWeapon].leftHandGripRot);
  swayGroup.add(leftHand.group);

  // --- Muzzle Anchor, Crossed-Plane Directional Flash & Local Illumination Light ---
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.copy(rigs[initialWeapon].muzzleLocalPos);
  swayGroup.add(muzzlePoint);

  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.flashTex,
      color: WEAPONS[initialWeapon].hex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const muzzleFlashGroup = new THREE.Group();
  muzzleFlashGroup.userData.ignoreBounds = true;
  const flashPlaneA = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.17, 0.17)), flashMat);
  const flashPlaneB = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.17, 0.17)), flashMat);
  flashPlaneB.rotation.y = Math.PI / 2;
  const flashPlaneC = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.14, 0.14)), flashMat);
  flashPlaneC.rotation.z = Math.PI / 4;
  muzzleFlashGroup.add(flashPlaneA, flashPlaneB, flashPlaneC);
  muzzleFlashGroup.position.copy(rigs[initialWeapon].muzzleLocalPos);
  swayGroup.add(muzzleFlashGroup);

  const muzzleLight = new THREE.PointLight(WEAPONS[initialWeapon].hex, 0, 1.8);
  muzzleLight.position.set(0, 0.04, -0.58);
  swayGroup.add(muzzleLight);

  // Pooled muzzle smoke / vapor wisps
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 64;
  smokeCanvas.height = 64;
  const sCtx = smokeCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(226, 238, 250, 0.44)');
  sGrad.addColorStop(0.45, 'rgba(170, 192, 214, 0.20)');
  sGrad.addColorStop(1, 'rgba(148, 163, 184, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 64, 64);
  const smokeTex = new THREE.CanvasTexture(smokeCanvas);
  smokeTex.colorSpace = THREE.SRGBColorSpace;

  interface SmokePuff {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    active: boolean;
    life: number;
    maxLife: number;
    vx: number;
    vy: number;
    vz: number;
    baseScale: number;
  }
  const smokePool: SmokePuff[] = [];
  for (let i = 0; i < 14; i++) {
    const sm = trackMat(
      new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const sp = new THREE.Sprite(sm);
    sp.visible = false;
    sp.renderOrder = 6;
    sp.userData.ignoreBounds = true;
    swayGroup.add(sp);
    smokePool.push({
      sprite: sp,
      mat: sm,
      active: false,
      life: 0,
      maxLife: 0.36,
      vx: 0,
      vy: 0,
      vz: 0,
      baseScale: 0.09,
    });
  }

  let smokeMultiplier = initialQuality === 'LOW' ? 0.45 : initialQuality === 'MEDIUM' ? 0.75 : 1;
  let muzzleLightMult = initialQuality === 'LOW' ? 0 : initialQuality === 'MEDIUM' ? 0.75 : 1;

  const setSmokeMultiplier = (mult: number) => {
    smokeMultiplier = Math.max(0.3, Math.min(1, mult));
  };

  const setQuality = (quality: GraphicsQuality) => {
    currentQuality = quality;
    const isLow = quality === 'LOW';
    const isMed = quality === 'MEDIUM';

    smokeMultiplier = isLow ? 0.45 : isMed ? 0.75 : 1;
    muzzleLightMult = isLow ? 0 : isMed ? 0.75 : 1;

    applyWeaponSkinToMaterials(weaponMats, textures, currentWeaponSkin, quality);
    weaponMats.satinTitanium.clearcoat = isLow ? 0 : isMed ? 0.14 : 0.22;
    weaponMats.satinTitanium.anisotropy = isLow ? 0 : isMed ? 0.35 : 0.65;
    weaponMats.satinTitanium.envMapIntensity = isLow ? 0.85 : isMed ? 1.18 : 1.44;
    weaponMats.darkAlloy.envMapIntensity = isLow ? 0.72 : isMed ? 1.0 : 1.2;
    weaponMats.carbonFiber.clearcoat = isLow ? 0 : isMed ? 0.32 : 0.54;
    gloveMats.knuckleArmor.clearcoat = isLow ? 0 : isMed ? 0.28 : 0.44;
    weaponMats.opticGlass.clearcoat = isLow ? 0 : 1.0;

    mats.forEach((m) => {
      m.needsUpdate = true;
    });
  };

  const setWeaponSkin = (skinId: WeaponSkinId) => {
    if (currentWeaponSkin === skinId) return;
    currentWeaponSkin = skinId;
    applyWeaponSkinToMaterials(weaponMats, textures, skinId, currentQuality);
  };

  setQuality(initialQuality);

  const spawnMuzzleSmoke = (count: number) => {
    const scaled = Math.max(1, Math.round(count * smokeMultiplier));
    const origin = rigs[currentWeapon].muzzleLocalPos;
    let emitted = 0;
    for (const p of smokePool) {
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.24 + Math.random() * 0.16;
      p.baseScale = 0.055 + Math.random() * 0.04;
      p.vx = (Math.random() - 0.5) * 0.13;
      p.vy = 0.08 + Math.random() * 0.11;
      p.vz = -0.18 - Math.random() * 0.14;
      p.sprite.position.set(
        origin.x + (Math.random() - 0.5) * 0.016,
        origin.y + 0.008,
        origin.z - 0.02
      );
      p.sprite.scale.setScalar(p.baseScale);
      p.mat.opacity = 0.32 * smokeMultiplier;
      p.sprite.visible = true;
      emitted++;
      if (emitted >= scaled) break;
    }
  };

  // Framing & animation state
  let currentWeapon: WeaponId = initialWeapon;
  let pendingWeapon: WeaponId | null = null;
  let switchState: 'idle' | 'out' | 'in' = 'idle';
  let switchProgress = 0;
  let inspectProgress = 0;
  let inspecting = false;

  const basePos = new THREE.Vector3(0.248, -0.156, -0.54);
  const baseRot = new THREE.Euler(0.044, 0.095, 0.016, 'YXZ');
  let userOffsetX = 0;
  let userOffsetY = 0;
  let userScale = 1.0;
  let responsivePosX = 0.248;
  let responsivePosY = -0.156;
  let responsivePosZ = -0.54;
  let responsiveScale = 0.88;

  let recoilAmt = 0;
  let recoilVel = 0;
  let recoilKickZ = 0;
  let boltKickZ = 0;
  let boltCycleDelay = 0;
  let boltCycleTimer = 0;
  let flashTimer = 0;
  let smoothSwayX = 0;
  let smoothSwayY = 0;
  let smoothStrafeRoll = 0;
  let prevAmmoRatio = 1;

  const setFraming = (
    offsetX: number,
    offsetY: number,
    scale: number,
    aspect: number,
    weaponFov = 52
  ) => {
    userOffsetX = offsetX;
    userOffsetY = offsetY;
    userScale = scale;

    const clampedFov = THREE.MathUtils.clamp(weaponFov, 40, 70);
    const fovRatio = Math.tan(THREE.MathUtils.degToRad(52 * 0.5)) / Math.tan(THREE.MathUtils.degToRad(clampedFov * 0.5));
    const depthComp = THREE.MathUtils.lerp(1, fovRatio, 0.62);

    if (aspect < 0.85) {
      responsivePosX = 0.088;
      responsivePosY = -0.184;
      responsivePosZ = -0.90 * depthComp;
      responsiveScale = 0.61;
      baseRot.set(0.044, 0.085, 0.014, 'YXZ');
    } else if (aspect < 1.35) {
      responsivePosX = 0.245;
      responsivePosY = -0.148;
      responsivePosZ = -0.70 * depthComp;
      responsiveScale = 0.66;
      baseRot.set(0.042, 0.118, 0.015, 'YXZ');
    } else if (aspect >= 2.0) {
      responsivePosX = 0.372;
      responsivePosY = -0.136;
      responsivePosZ = -0.66 * depthComp;
      responsiveScale = 0.66;
      baseRot.set(0.042, 0.128, 0.015, 'YXZ');
    } else {
      responsivePosX = 0.312;
      responsivePosY = -0.138;
      responsivePosZ = -0.67 * depthComp;
      responsiveScale = 0.66;
      baseRot.set(0.042, 0.124, 0.015, 'YXZ');
    }

    basePos.set(
      responsivePosX + userOffsetX,
      responsivePosY + userOffsetY,
      responsivePosZ
    );
    swayGroup.scale.setScalar(responsiveScale * userScale);
  };

  setFraming(
    0,
    0,
    1,
    typeof window !== 'undefined' ? window.innerWidth / Math.max(1, window.innerHeight) : 16 / 9,
    52
  );

  const applyActiveWeaponVisuals = (weaponId: WeaponId) => {
    currentWeapon = weaponId;
    (Object.keys(rigs) as WeaponId[]).forEach((id) => {
      rigs[id].group.visible = id === weaponId;
    });
    const rig = rigs[weaponId];
    muzzlePoint.position.copy(rig.muzzleLocalPos);
    muzzleFlashGroup.position.copy(rig.muzzleLocalPos);
    muzzleLight.position.set(0, 0.04, rig.muzzleLocalPos.z + 0.04);

    _flashColorScratch.setHex(WEAPONS[weaponId].hex).lerp(_whiteColor, 0.35);
    flashMat.color.copy(_flashColorScratch);
    muzzleLight.color.copy(_flashColorScratch);
  };

  const setWeapon = (weaponId: WeaponId) => {
    inspecting = false;
    inspectProgress = 0;
    boltCycleDelay = 0;
    boltCycleTimer = 0;
    if (weaponId === currentWeapon && switchState === 'idle') return;
    if (switchState === 'idle') {
      pendingWeapon = weaponId;
      switchState = 'out';
    } else {
      pendingWeapon = weaponId;
      if (switchState === 'in') {
        switchState = 'out';
      }
    }
  };

  const triggerInspect = () => {
    if (switchState !== 'idle') return;
    inspecting = true;
    inspectProgress = 0;
  };

  const isInspecting = () => inspecting;

  const attachExternalGlb = async (weaponId: WeaponId, url: string): Promise<boolean> => {
    const asset = await loadWeaponGlbAsset(weaponId, url);
    if (!asset) return false;
    externalDisposers.push(asset.dispose);
    const rig = rigs[weaponId];
    while (rig.group.children.length > 0) {
      rig.group.remove(rig.group.children[0]);
    }
    rig.group.add(asset.root);
    if (asset.muzzle) rig.muzzleLocalPos.copy(asset.muzzle.position);
    if (asset.magazine) {
      rig.magGroup = asset.magazine as THREE.Group;
      rig.magRestPos.copy(asset.magazine.position);
    }
    if (asset.chargingHandle) {
      rig.chargingHandle = asset.chargingHandle;
      rig.chargingRestZ = asset.chargingHandle.position.z;
    }
    if (asset.boltHandle) {
      rig.boltHandlePivot = asset.boltHandle;
      rig.boltHandleRestZ = asset.boltHandle.position.z;
    }
    if (asset.slide) {
      rig.slideGroup = asset.slide;
      rig.slideRestZ = asset.slide.position.z;
    }
    if (asset.leftGrip) rig.leftHandGripPos.copy(asset.leftGrip.position);
    if (asset.rightGrip) rig.rightHandGripPos.copy(asset.rightGrip.position);
    if (weaponId === currentWeapon) applyActiveWeaponVisuals(weaponId);
    return true;
  };

  const triggerRecoil = (strength = 1) => {
    const prof = WEAPON_ANIM_PROFILES[currentWeapon];
    inspecting = false;
    inspectProgress = 0;
    recoilVel = Math.min(18.5, recoilVel + strength * 9.8 * prof.recoilPitchMult);
    recoilKickZ = Math.min(0.068, recoilKickZ + 0.03 * strength * prof.recoilKickZMult);
    boltKickZ = prof.hasBoltCycle ? 0.012 : 0.046;
    if (prof.hasBoltCycle) {
      boltCycleDelay = 0.14;
      boltCycleTimer = 0.78;
    }
    flashTimer = 0.046;
    muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    spawnMuzzleSmoke(strength > 1.1 ? 3 : 2);
  };

  const measureScreenBounds = (camera: THREE.PerspectiveCamera): WeaponScreenBounds => {
    camera.updateMatrixWorld(true);
    root.updateMatrixWorld(true);

    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    const activeRig = rigs[currentWeapon];

    const sampleObject = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        if (
          !(child as THREE.Mesh).isMesh ||
          !child.visible ||
          child.userData.ignoreBounds ||
          child.userData.isTrailingAnchor
        ) {
          return;
        }
        const mesh = child as THREE.Mesh;
        const geo = mesh.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (!geo.boundingBox) return;
        _boxScratch.copy(geo.boundingBox);
        const { min, max } = _boxScratch;
        for (let ix = 0; ix < 2; ix++) {
          for (let iy = 0; iy < 2; iy++) {
            for (let iz = 0; iz < 2; iz++) {
              _projVec.set(
                ix ? max.x : min.x,
                iy ? max.y : min.y,
                iz ? max.z : min.z
              );
              _projVec.applyMatrix4(mesh.matrixWorld).project(camera);
              if (_projVec.z > 1) continue;
              const sx = (_projVec.x + 1) * 0.5;
              const sy = (1 - _projVec.y) * 0.5;
              if (sx < minX) minX = sx;
              if (sx > maxX) maxX = sx;
              if (sy < minY) minY = sy;
              if (sy > maxY) maxY = sy;
            }
          }
        }
      });
    };

    sampleObject(activeRig.group);
    sampleObject(leftHand.group);
    sampleObject(rightHand.group);

    const clippedEdges: string[] = [];
    if (minX < 0) clippedEdges.push('left');
    if (maxX > 1) clippedEdges.push('right');
    if (minY < 0) clippedEdges.push('top');
    if (maxY > 1.03) clippedEdges.push('bottom');

    const clampedMinX = Math.max(0, minX);
    const clampedMaxX = Math.min(1, maxX);
    const clampedMinY = Math.max(0, minY);
    const clampedMaxY = Math.min(1, maxY);

    return {
      minX: Number(minX.toFixed(3)),
      maxX: Number(maxX.toFixed(3)),
      minY: Number(minY.toFixed(3)),
      maxY: Number(maxY.toFixed(3)),
      widthPct: Number((Math.max(0, clampedMaxX - clampedMinX) * 100).toFixed(1)),
      heightPct: Number((Math.max(0, clampedMaxY - clampedMinY) * 100).toFixed(1)),
      crosshairClear: minX > 0.505 || minY > 0.505,
      clippedEdges,
    };
  };

  const animate = (
    dt: number,
    time: number,
    reloadProgress: number,
    moveSwayX: number,
    moveSwayY: number,
    ammoRatio: number,
    reducedMotion: boolean,
    adsBlend = 0,
    sprintBlend = 0,
    moveSpeedRatio = 0,
    strafeRatio = 0
  ) => {
    const rig = rigs[currentWeapon];
    const animProf = WEAPON_ANIM_PROFILES[currentWeapon];

    // Cancel inspection seamlessly during combat actions
    if (reloadProgress > 0 || adsBlend > 0.15 || switchState !== 'idle') {
      inspecting = false;
      inspectProgress = 0;
    }

    // Smooth per-weapon switching choreography
    if (switchState === 'out') {
      switchProgress = Math.min(1, switchProgress + dt * animProf.switchOutRate);
      if (switchProgress >= 1) {
        if (pendingWeapon) {
          applyActiveWeaponVisuals(pendingWeapon);
          pendingWeapon = null;
        }
        recoilAmt = 0;
        recoilVel = 0;
        recoilKickZ = 0;
        boltKickZ = 0;
        boltCycleDelay = 0;
        boltCycleTimer = 0;
        switchState = 'in';
      }
    } else if (switchState === 'in') {
      switchProgress = Math.max(0, switchProgress - dt * animProf.switchInRate);
      if (switchProgress <= 0) {
        switchState = 'idle';
      }
    }

    // Second-order spring recoil kick & settle per weapon physics
    const accel = -animProf.springK * recoilAmt - animProf.damping * recoilVel;
    recoilVel += accel * dt;
    recoilAmt = Math.max(0, Math.min(0.28, recoilAmt + recoilVel * dt));
    recoilKickZ = THREE.MathUtils.damp(recoilKickZ, 0, 22, dt);
    boltKickZ = THREE.MathUtils.damp(boltKickZ, 0, 28, dt);

    // Muzzle flash fade scaled per caliber
    flashTimer = Math.max(0, flashTimer - dt);
    const flashAlpha = flashTimer > 0 ? flashTimer / 0.046 : 0;
    flashMat.opacity = flashAlpha * 0.92;
    muzzleFlashGroup.scale.setScalar((0.52 + flashAlpha * 0.78) * animProf.flashScale);
    muzzleLight.intensity = flashAlpha * 4.2 * muzzleLightMult;

    for (const p of smokePool) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const k = p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(p.baseScale * (1 + k * 1.9));
      p.mat.opacity = 0.34 * smokeMultiplier * (1 - k) * (1 - k);
    }

    if (rightHand.triggerFinger) {
      rightHand.triggerFinger.rotation.x = 0.12 - recoilAmt * 1.25;
    }

    // Per-weapon organic idle breathing cadence
    const motionMult = reducedMotion ? 0.25 : 1;
    const breathX = Math.sin(time * animProf.breathFreq) * 0.0036 * animProf.breathAmp * motionMult;
    const breathY = Math.sin(time * animProf.breathFreq * 2) * 0.0032 * animProf.breathAmp * motionMult;
    const breathRoll = Math.sin(time * animProf.breathFreq + 0.6) * 0.0068 * animProf.breathAmp * motionMult;
    const breathPitch = Math.cos(time * animProf.breathFreq) * 0.004 * animProf.breathAmp * motionMult;

    smoothSwayX = THREE.MathUtils.damp(smoothSwayX, moveSwayX, 9.5, dt);
    smoothSwayY = THREE.MathUtils.damp(smoothSwayY, moveSwayY, 9.5, dt);
    smoothStrafeRoll = THREE.MathUtils.damp(smoothStrafeRoll, strafeRatio * 0.026, 8.5, dt);

    prevAmmoRatio = THREE.MathUtils.damp(prevAmmoRatio, ammoRatio, 11, dt);
    const glowBase =
      reloadProgress > 0
        ? 0.2 + Math.sin(time * 13) * 0.12
        : 0.48 + prevAmmoRatio * 0.56;
    rig.energyMats.forEach((m) => {
      m.emissiveIntensity = glowBase;
    });
    const litCount =
      reloadProgress > 0
        ? 0
        : Math.ceil(Math.max(0, Math.min(1, ammoRatio)) * rig.ammoSegments.length);
    for (let i = 0; i < rig.ammoSegments.length; i++) {
      rig.ammoSegments[i].emissiveIntensity =
        reloadProgress > 0
          ? 0.2 + Math.max(0, Math.sin(time * 10 - i * 0.7)) * 0.52
          : i < litCount
            ? 0.88
            : 0.06;
    }

    // === Separate Bolt-Action Cycle (M40 Sniper) ===
    let boltActionRoll = 0;
    let boltActionPull = 0;
    let boltHandleLift = 0;
    const targetRightPos = rig.rightHandGripPos.clone();
    const targetRightRot = rig.rightHandGripRot.clone();

    if (animProf.hasBoltCycle && boltCycleTimer > 0 && reloadProgress <= 0) {
      if (boltCycleDelay > 0) {
        boltCycleDelay = Math.max(0, boltCycleDelay - dt);
      } else {
        boltCycleTimer = Math.max(0, boltCycleTimer - dt);
        const p = 1 - boltCycleTimer / 0.78;
        const smooth = (t: number) => t * t * (3 - 2 * t);
        if (p < 0.2) {
          boltHandleLift = smooth(p / 0.2);
          boltActionRoll = -0.14 * boltHandleLift;
        } else if (p < 0.52) {
          boltHandleLift = 1;
          boltActionPull = smooth((p - 0.2) / 0.32);
          boltActionRoll = -0.14;
        } else if (p < 0.82) {
          boltHandleLift = 1;
          boltActionPull = 1 - smooth((p - 0.52) / 0.3);
          boltActionRoll = -0.14 * (1 - (p - 0.52) * 0.5);
        } else {
          boltHandleLift = 1 - smooth((p - 0.82) / 0.18);
          boltActionRoll = -0.07 * boltHandleLift;
        }
        // Right hand reaches up to cycle the sniper bolt knob
        targetRightPos.lerp(
          new THREE.Vector3(0.056, 0.014, (rig.boltHandleRestZ ?? 0.072) + boltActionPull * 0.068),
          Math.sin(Math.min(1, p) * Math.PI)
        );
        targetRightRot.x = THREE.MathUtils.lerp(rig.rightHandGripRot.x, 0.05, Math.sin(Math.min(1, p) * Math.PI));
      }
    }

    // === Separate Per-Weapon Reload Choreography ===
    let reloadTiltX = 0;
    let reloadTiltY = 0;
    let reloadTiltZ = 0;
    let reloadDropY = 0;
    let chOffset = 0;
    let slideLockOffset = 0;

    _targetLeftPos.copy(rig.leftHandGripPos);
    _targetLeftRot.copy(rig.leftHandGripRot);

    if (reloadProgress > 0) {
      const p = reloadProgress;
      const smooth = (t: number) => t * t * (3 - 2 * t);
      const env = Math.sin(Math.min(1, p * 1.04) * Math.PI);

      if (animProf.reloadStyle === 'pistol_slide_lock') {
        // Desert Eagle: cant pistol toward viewer, eject steel mag from grip heel, tap fresh mag, rack/release slide
        reloadDropY = -0.036 * env;
        reloadTiltX = 0.24 * env;
        reloadTiltY = -0.22 * env;
        reloadTiltZ = 0.62 * env;
        slideLockOffset = p < 0.82 ? 0.042 : (1 - smooth((p - 0.82) / 0.18)) * 0.042;

        if (p < 0.2) {
          const k = smooth(p / 0.2);
          _targetLeftPos.lerp(new THREE.Vector3(-0.04, -0.14, 0.08), k);
          _targetLeftRot.set(0.18, 0.18, 0.12);
        } else if (p < 0.48) {
          const drop = smooth((p - 0.2) / 0.28);
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - drop * 0.17,
            rig.magRestPos.z + drop * 0.058
          );
          rig.magGroup.rotation.set(0, 0, 0);
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.028;
          _targetLeftPos.y -= 0.012;
        } else if (p < 0.74) {
          const lift = smooth((p - 0.48) / 0.26);
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - (1 - lift) * 0.17,
            rig.magRestPos.z + (1 - lift) * 0.058
          );
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.028;
          _targetLeftPos.y -= 0.012;
        } else if (p < 0.9) {
          rig.magGroup.position.copy(rig.magRestPos);
          const k = (p - 0.74) / 0.16;
          _targetLeftPos.set(-0.042, 0.036, 0.03 + k * 0.04);
        } else {
          rig.magGroup.position.copy(rig.magRestPos);
          const k = smooth((p - 0.9) / 0.1);
          _targetLeftPos.lerp(rig.leftHandGripPos, k);
        }
      } else if (animProf.reloadStyle === 'smg_hk_slap') {
        // UMP-45: lock charging handle back, swap long stick mag, HK slap charging handle forward
        reloadDropY = -0.045 * env;
        reloadTiltX = -0.18 * env;
        reloadTiltY = 0.26 * env;
        reloadTiltZ = 0.46 * env;

        if (p < 0.18) {
          const k = smooth(p / 0.18);
          chOffset = k * 0.055;
          _targetLeftPos.set(-0.048, 0.03, rig.chargingRestZ + chOffset);
        } else if (p < 0.46) {
          chOffset = 0.055;
          const drop = smooth((p - 0.18) / 0.28);
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - drop * 0.21,
            rig.magRestPos.z + drop * 0.032
          );
          rig.magGroup.rotation.x = -drop * 0.25;
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.026;
        } else if (p < 0.72) {
          chOffset = 0.055;
          const lift = smooth((p - 0.46) / 0.26);
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - (1 - lift) * 0.21,
            rig.magRestPos.z + (1 - lift) * 0.032
          );
          rig.magGroup.rotation.x = -(1 - lift) * 0.25;
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.026;
        } else if (p < 0.88) {
          rig.magGroup.position.copy(rig.magRestPos);
          rig.magGroup.rotation.set(0, 0, 0);
          const k = smooth((p - 0.72) / 0.16);
          chOffset = (1 - k) * 0.055;
          reloadDropY -= Math.sin(k * Math.PI) * 0.022;
          _targetLeftPos.set(-0.048, 0.045 - k * 0.03, rig.chargingRestZ + chOffset);
        } else {
          rig.magGroup.position.copy(rig.magRestPos);
          rig.magGroup.rotation.set(0, 0, 0);
          const k = smooth((p - 0.88) / 0.12);
          _targetLeftPos.lerp(rig.leftHandGripPos, k);
        }
      } else if (animProf.reloadStyle === 'bolt_action_box') {
        // M40 Sniper: lift bolt open, swap 5-round box mag, lock bolt closed
        reloadDropY = -0.046 * env;
        reloadTiltX = -0.16 * env;
        reloadTiltY = 0.2 * env;
        reloadTiltZ = 0.36 * env;

        if (p < 0.16) {
          const k = smooth(p / 0.16);
          boltHandleLift = k;
          boltActionPull = k;
        } else if (p < 0.44) {
          boltHandleLift = 1;
          boltActionPull = 1;
          const drop = smooth((p - 0.16) / 0.28);
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - drop * 0.15,
            rig.magRestPos.z + drop * 0.02
          );
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.024;
        } else if (p < 0.72) {
          boltHandleLift = 1;
          boltActionPull = 1;
          const lift = smooth((p - 0.44) / 0.28);
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - (1 - lift) * 0.15,
            rig.magRestPos.z + (1 - lift) * 0.02
          );
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.024;
        } else if (p < 0.9) {
          rig.magGroup.position.copy(rig.magRestPos);
          const k = smooth((p - 0.72) / 0.18);
          boltHandleLift = 1 - k;
          boltActionPull = 1 - k;
          targetRightPos.set(0.056, 0.014, (rig.boltHandleRestZ ?? 0.072) + boltActionPull * 0.068);
        } else {
          rig.magGroup.position.copy(rig.magRestPos);
          const k = smooth((p - 0.9) / 0.1);
          _targetLeftPos.lerp(rig.leftHandGripPos, k);
        }
      } else {
        // AR Cell (pulse) & DMR Rock-in (woodpecker)
        const isDmr = animProf.reloadStyle === 'dmr_rock_in';
        reloadDropY = -0.048 * env;
        reloadTiltX = -0.22 * env;
        reloadTiltY = 0.24 * env;
        reloadTiltZ = (isDmr ? 0.38 : 0.44) * env;

        if (p < 0.18) {
          const k = smooth(p / 0.18);
          _targetLeftPos.lerp(rig.magRestPos, k * 0.85);
          _targetLeftPos.y -= 0.04 * k;
          _targetLeftRot.set(0.28, 0.15, 0.12);
        } else if (p < 0.45) {
          const k = smooth((p - 0.18) / 0.27);
          const drop = Math.sin(Math.min(1, k * 1.12) * (Math.PI / 2));
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - drop * 0.19,
            rig.magRestPos.z + drop * (isDmr ? 0.045 : 0.03)
          );
          rig.magGroup.rotation.x = -drop * (isDmr ? 0.52 : 0.35);
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.025;
          _targetLeftPos.y -= 0.015;
          _targetLeftPos.z += 0.02;
          _targetLeftRot.set(0.32, 0.18, 0.08);
        } else if (p < 0.68) {
          const rawK = (p - 0.45) / 0.23;
          const lift = 1 - Math.pow(1 - smooth(rawK), 1.8);
          rig.magGroup.position.set(
            rig.magRestPos.x,
            rig.magRestPos.y - (1 - lift) * 0.19,
            rig.magRestPos.z + (1 - lift) * (isDmr ? 0.045 : 0.03)
          );
          rig.magGroup.rotation.x = -(1 - lift) * (isDmr ? 0.52 : 0.35);
          if (rawK > 0.82) {
            reloadDropY += Math.sin(((rawK - 0.82) / 0.18) * Math.PI) * 0.014;
          }
          _targetLeftPos.copy(rig.magGroup.position);
          _targetLeftPos.x -= 0.025;
          _targetLeftPos.y -= 0.015;
          _targetLeftPos.z += 0.02;
          _targetLeftRot.set(0.32, 0.18, 0.08);
        } else if (p < 0.88) {
          rig.magGroup.position.copy(rig.magRestPos);
          rig.magGroup.rotation.set(0, 0, 0);
          const k = (p - 0.68) / 0.2;
          const pull = k < 0.6 ? smooth(k / 0.6) : 1 - smooth((k - 0.6) / 0.4);
          chOffset = pull * 0.052;
          _targetLeftPos.set(-0.054, 0.024, rig.chargingRestZ + chOffset + 0.025);
          _targetLeftRot.set(0.14, 0.22, 0.26);
        } else {
          rig.magGroup.position.copy(rig.magRestPos);
          rig.magGroup.rotation.set(0, 0, 0);
          const k = smooth((p - 0.88) / 0.12);
          _targetLeftPos.lerp(rig.leftHandGripPos, k);
        }
      }
    } else {
      rig.magGroup.position.copy(rig.magRestPos);
      rig.magGroup.rotation.set(0, 0, 0);
    }

    // === Dedicated Weapon Inspect Choreography ===
    let inspX = 0;
    let inspY = 0;
    let inspZ = 0;
    let inspRotX = 0;
    let inspRotY = 0;
    let inspRotZ = 0;
    if (inspecting) {
      inspectProgress = Math.min(1, inspectProgress + dt / 2.45);
      const ip = inspectProgress;
      const env = Math.sin(ip * Math.PI);
      const smooth = (t: number) => t * t * (3 - 2 * t);
      inspX = -0.14 * env;
      inspY = 0.05 * env;
      inspZ = 0.06 * env;
      if (ip < 0.42) {
        const k = smooth(ip / 0.42);
        inspRotY = 0.68 * k;
        inspRotZ = 0.28 * k;
        inspRotX = 0.14 * k;
      } else if (ip < 0.78) {
        const k = smooth((ip - 0.42) / 0.36);
        inspRotY = THREE.MathUtils.lerp(0.68, -0.78, k);
        inspRotZ = THREE.MathUtils.lerp(0.28, -0.34, k);
        inspRotX = THREE.MathUtils.lerp(0.14, -0.06, k);
      } else {
        const k = smooth((ip - 0.78) / 0.22);
        inspRotY = THREE.MathUtils.lerp(-0.78, 0, k);
        inspRotZ = THREE.MathUtils.lerp(-0.34, 0, k);
        inspRotX = THREE.MathUtils.lerp(-0.06, 0, k);
      }
      if (inspectProgress >= 1) {
        inspecting = false;
        inspectProgress = 0;
      }
    }

    rightHand.group.position.lerp(targetRightPos, 1 - Math.exp(-18 * dt));
    rightHand.group.rotation.x = THREE.MathUtils.damp(rightHand.group.rotation.x, targetRightRot.x, 18, dt);
    rightHand.group.rotation.y = THREE.MathUtils.damp(rightHand.group.rotation.y, targetRightRot.y, 18, dt);
    rightHand.group.rotation.z = THREE.MathUtils.damp(rightHand.group.rotation.z, targetRightRot.z, 18, dt);

    leftHand.group.position.lerp(_targetLeftPos, 1 - Math.exp(-22 * dt));
    leftHand.group.rotation.x = THREE.MathUtils.damp(leftHand.group.rotation.x, _targetLeftRot.x, 20, dt);
    leftHand.group.rotation.y = THREE.MathUtils.damp(leftHand.group.rotation.y, _targetLeftRot.y, 20, dt);
    leftHand.group.rotation.z = THREE.MathUtils.damp(leftHand.group.rotation.z, _targetLeftRot.z, 20, dt);

    // Reciprocating parts update
    rig.chargingHandle.position.z = rig.chargingRestZ + Math.max(chOffset, recoilKickZ * 0.65);
    rig.boltCarrier.position.z =
      rig.boltRestZ + Math.max(chOffset * 0.72, Math.max(boltKickZ, boltActionPull * 0.068));

    if (rig.boltHandlePivot) {
      rig.boltHandlePivot.rotation.z = boltHandleLift * 0.88;
      rig.boltHandlePivot.position.z = (rig.boltHandleRestZ ?? 0.072) + boltActionPull * 0.068;
    }
    if (rig.slideGroup) {
      const slideBack = Math.max(slideLockOffset, recoilKickZ * 1.45);
      rig.slideGroup.position.z = (rig.slideRestZ ?? 0) + slideBack;
    }

    const swEase = switchProgress * switchProgress * (3 - 2 * switchProgress);

    // Smooth ADS optic-to-center alignment using each weapon's ADS depth
    const totalScale = responsiveScale * userScale;
    const adsPosX = 0;
    const adsPosY = -rig.opticHeightY * totalScale;
    const adsPosZ = animProf.adsPosZ;
    const hipSteady = 1 - adsBlend * 0.76;

    const restX = THREE.MathUtils.lerp(basePos.x + animProf.hipOffsetX, adsPosX, adsBlend);
    const restY = THREE.MathUtils.lerp(basePos.y + animProf.hipOffsetY, adsPosY, adsBlend);
    const restZ = THREE.MathUtils.lerp(basePos.z + animProf.hipOffsetZ, adsPosZ, adsBlend);
    const restRotX = THREE.MathUtils.lerp(baseRot.x, 0, adsBlend);
    const restRotY = THREE.MathUtils.lerp(baseRot.y, 0, adsBlend);
    const restRotZ = THREE.MathUtils.lerp(baseRot.z, 0, adsBlend);

    const spActive = sprintBlend * (1 - adsBlend) * (reloadProgress > 0 ? 0 : 1);
    const bobRate = spActive > 0.2 ? 10.6 : 7.0;
    const bobAmp =
      Math.max(moveSpeedRatio * 0.0068, spActive * 0.0125) * motionMult * (1 - adsBlend * 0.8);
    const bobX = Math.cos(time * bobRate * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(time * bobRate * 0.5)) * bobAmp * -1.05;

    swayGroup.position.set(
      restX +
        inspX +
        breathX * hipSteady +
        bobX -
        smoothSwayX * 0.022 * motionMult * hipSteady -
        spActive * 0.062,
      restY +
        inspY +
        breathY * hipSteady +
        bobY -
        smoothSwayY * 0.016 * motionMult * hipSteady +
        reloadDropY -
        swEase * 0.26 -
        spActive * 0.05,
      restZ + inspZ + recoilKickZ * (1 - adsBlend * 0.35) + spActive * 0.026
    );

    swayGroup.rotation.set(
      restRotX +
        inspRotX +
        breathPitch * hipSteady +
        recoilAmt * (0.64 - adsBlend * 0.32) +
        reloadTiltX -
        swEase * 0.56 -
        smoothSwayY * 0.036 * motionMult * hipSteady -
        spActive * 0.13,
      restRotY +
        inspRotY +
        reloadTiltY -
        smoothSwayX * 0.065 * motionMult * hipSteady +
        spActive * 0.38,
      restRotZ +
        inspRotZ +
        boltActionRoll +
        breathRoll * hipSteady +
        reloadTiltZ +
        smoothSwayX * 0.045 * motionMult * hipSteady -
        smoothStrafeRoll * motionMult * hipSteady -
        swEase * 0.28 +
        spActive * 0.16
    );
  };

  const dispose = () => {
    externalDisposers.forEach((fn) => fn());
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    smokeTex.dispose();
    textures.dispose();
  };

  return {
    root,
    muzzlePoint,
    muzzleLight,
    setWeapon,
    setWeaponSkin,
    triggerInspect,
    isInspecting,
    setFraming,
    setQuality,
    setSmokeMultiplier,
    triggerRecoil,
    attachExternalGlb,
    measureScreenBounds,
    animate,
    dispose,
  };
}

