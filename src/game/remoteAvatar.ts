import * as THREE from 'three';
import { AVATARS, SKINS, WEAPON_SKINS } from '../config.ts';
import type { AvatarId, SkinId, Vec3, WeaponId, WeaponSkinId } from '../types.ts';
import { createNameplateTexture, drawNameplate } from './materials.ts';
import { loadAvatarGlbAsset, type AvatarAnimState, type LoadedAvatarGlb } from './avatarLoader.ts';

export interface RemoteAvatarHandle {
  root: THREE.Group;
  id: string;
  avatarId: AvatarId;
  modelSource: 'procedural' | 'glb';
  name: string;
  skin: SkinId;
  weapon: WeaponId;
  weaponSkin: WeaponSkinId;
  health: number;
  maxHealth: number;
  alive: boolean;
  connected: boolean;
  applyState: (pos: Vec3, yaw: number, pitch: number, weapon: WeaponId, seq?: number) => void;
  setMeta: (
    name: string,
    skin: SkinId,
    health: number,
    maxHealth: number,
    alive: boolean,
    connected: boolean,
    weaponSkin?: WeaponSkinId
  ) => void;
  resetSpawn: (pos: Vec3, yaw: number, health: number) => void;
  triggerFire: () => void;
  flashHit: (amount?: number) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

interface FabricMaps {
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  armorNormal: THREE.CanvasTexture;
}

let cachedFabric: FabricMaps | null = null;

/**
 * Generates shared subtle ripstop woven fabric & composite vest normal/roughness maps
 * so operator jackets and trousers look like matte modern technical apparel instead
 * of glossy plastic.
 */
function getSharedFabricMaps(): FabricMaps {
  if (cachedFabric) return cachedFabric;

  const size = 128;
  // 1. Ripstop fabric height field -> tangent-space normal + roughness
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = Math.sin(x * 0.9) * 0.35;
      const weft = Math.sin(y * 0.9) * 0.35;
      const grid = x % 16 === 0 || y % 16 === 0 ? 0.55 : 0;
      const grain = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const noise = (grain - Math.floor(grain) - 0.5) * 0.25;
      height[y * size + x] = warp + weft + grid + noise;
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * 1.4;
      const dy = (height[yp * size + x] - height[ym * size + x]) * 1.4;
      const nz = 1.0;
      const len = Math.hypot(dx, dy, nz);
      const i = (y * size + x) * 4;
      nImg.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      nImg.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      nImg.data[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      nImg.data[i + 3] = 255;

      const rough = Math.max(165, Math.min(242, Math.round(212 + height[y * size + x] * 18)));
      rImg.data[i] = rough;
      rImg.data[i + 1] = rough;
      rImg.data[i + 2] = rough;
      rImg.data[i + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normal = new THREE.CanvasTexture(nCanvas);
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(3, 3);

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(3, 3);

  // 2. Micro-hex / ballistic Cordura weave for plate carriers
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const diagA = Math.sin((x + y) * 0.65);
      const diagB = Math.sin((x - y) * 0.65);
      const dx = diagA * 0.35;
      const dy = diagB * 0.35;
      const len = Math.hypot(dx, dy, 1.0);
      const i = (y * size + x) * 4;
      aImg.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      aImg.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      aImg.data[i + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      aImg.data[i + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  const armorNormal = new THREE.CanvasTexture(aCanvas);
  armorNormal.wrapS = armorNormal.wrapT = THREE.RepeatWrapping;
  armorNormal.repeat.set(2, 2);

  cachedFabric = { normal, roughness, armorNormal };
  return cachedFabric;
}

let cachedGroundShadow: THREE.CanvasTexture | null = null;

export function getSharedGroundShadowTexture(): THREE.CanvasTexture {
  if (cachedGroundShadow) return cachedGroundShadow;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(4, 7, 12, 0.52)');
  grad.addColorStop(0.52, 'rgba(4, 7, 12, 0.22)');
  grad.addColorStop(1, 'rgba(4, 7, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGroundShadow = tex;
  return tex;
}

export interface HumanoidVisuals {
  proceduralRoot: THREE.Group;
  bodyPivot: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftLeg: { hip: THREE.Group; knee: THREE.Group };
  rightLeg: { hip: THREE.Group; knee: THREE.Group };
  leftArm: { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Mesh };
  rightArm: { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Mesh };
  gunPivot: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  muzzleFlashMat: THREE.MeshBasicMaterial;
  hitRimMat: THREE.MeshBasicMaterial;
  contactShadow: THREE.Mesh;
  legScaleY: number;
  applySkin: (skinId: SkinId) => void;
  applyWeaponAppearance: (weapon: WeaponId, weaponSkin?: WeaponSkinId) => void;
  setOpacity: (alpha: number) => void;
  setHitEmissive: (amount: number) => void;
  dispose: () => void;
}

/**
 * Shared human-proportioned procedural tactical operative rig (~1.70m female / ~1.78m male)
 * facing -Z with feet grounded at y = 0. Used by both live multiplayer players (`ONLINE PLAYER`)
 * and offline practice operatives (`OFFLINE BOT`, rotated 180 deg to face camera under lookAt).
 */
export function createHumanoidVisuals(options: {
  avatarId: AvatarId;
  skinId: SkinId;
  weapon: WeaponId;
  weaponSkin?: WeaponSkinId;
  hairHex?: number;
  skinToneHex?: number;
  hitColorHex?: number;
}): HumanoidVisuals {
  const avatarId: AvatarId = AVATARS[options.avatarId] ? options.avatarId : 'male_vanguard';
  const isFemale = avatarId === 'female_specter';
  const skin = SKINS[options.skinId] || SKINS.cobalt;
  const initialWSkin =
    options.weaponSkin && WEAPON_SKINS[options.weaponSkin]
      ? WEAPON_SKINS[options.weaponSkin]
      : WEAPON_SKINS.black_steel;
  const fabric = getSharedFabricMaps();

  const proceduralRoot = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    if (m instanceof THREE.MeshStandardMaterial) {
      flashMaterials.push(m);
    }
    return m;
  };
  const enableShadows = (rootObj: THREE.Object3D) => {
    rootObj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
      }
    });
  };

  // --- Physically Based Operator Apparel Materials (matte, dark modern gaming aesthetic) ---
  const jacketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: skin.primaryHex,
      roughness: 0.78,
      metalness: 0.06,
      normalMap: fabric.normal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: fabric.roughness,
    })
  );
  const darkBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isFemale ? 0x1b1e24 : 0x171a20,
      roughness: 0.86,
      metalness: 0.04,
      normalMap: fabric.normal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: fabric.roughness,
    })
  );
  const vestMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: skin.armorHex,
      roughness: 0.72,
      metalness: 0.16,
      normalMap: fabric.armorNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
    })
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: skin.accentHex,
      roughness: 0.52,
      metalness: 0.25,
    })
  );
  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141518,
      roughness: 0.62,
      metalness: 0.12,
    })
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: options.skinToneHex ?? (isFemale ? 0xc89a7e : 0xb8866b),
      roughness: 0.58,
      metalness: 0.02,
    })
  );
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: options.hairHex ?? (isFemale ? 0x1c1715 : 0x1a1817),
      roughness: 0.66,
      metalness: 0.08,
    })
  );
  const irisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262f38,
      roughness: 0.22,
      metalness: 0.15,
    })
  );
  const scleraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xded9d3,
      roughness: 0.35,
      metalness: 0.0,
    })
  );
  const gunMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialWSkin.metalHex,
      roughness: initialWSkin.roughness,
      metalness: initialWSkin.metalness,
    })
  );
  const gunAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialWSkin.accentHex,
      roughness: 0.34,
      metalness: 0.65,
    })
  );
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xffd39a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mats.push(muzzleFlashMat);

  const hitRimMat = new THREE.MeshBasicMaterial({
    color: options.hitColorHex ?? 0xef4444,
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthWrite: false,
  });
  mats.push(hitRimMat);

  // Soft boot contact shadow disc on ground plane (anchors virtual boots over camera floor)
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: getSharedGroundShadowTexture(),
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  mats.push(contactShadowMat);
  const contactShadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.92, 0.92)), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.014;
  contactShadow.renderOrder = 1;
  proceduralRoot.add(contactShadow);

  const fadeMats = [
    jacketMat,
    darkBaseMat,
    vestMat,
    trimMat,
    leatherMat,
    skinMat,
    hairMat,
    irisMat,
    scleraMat,
    gunMetalMat,
    gunAccentMat,
  ];
  const setOpacity = (alpha: number) => {
    const a = Math.max(0, Math.min(1, alpha));
    const useTrans = a < 0.99;
    for (const m of fadeMats) {
      if (m.transparent !== useTrans) {
        m.transparent = useTrans;
        m.needsUpdate = true;
      }
      m.opacity = a;
    }
    contactShadowMat.opacity = 0.56 * a;
  };

  // --- Human-Scale Proportions (feet at y = 0, facing -Z) ---
  const shoulderW = isFemale ? 0.185 : 0.215;
  const hipW = isFemale ? 0.112 : 0.105;
  const chestW = isFemale ? 0.28 : 0.34;
  const chestD = isFemale ? 0.18 : 0.205;
  const waistW = isFemale ? 0.22 : 0.27;
  const legScaleY = isFemale ? 0.95 : 1.0;

  const bodyPivot = new THREE.Group();
  proceduralRoot.add(bodyPivot);

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * hipW, 0.89 * legScaleY, 0);
    bodyPivot.add(hip);

    const thigh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(isFemale ? 0.082 : 0.088, 0.068, 0.42 * legScaleY, 14)),
      darkBaseMat
    );
    thigh.position.y = -0.21 * legScaleY;
    hip.add(thigh);

    const strap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(isFemale ? 0.084 : 0.09, isFemale ? 0.08 : 0.086, 0.045, 14)),
      leatherMat
    );
    strap.position.y = -0.18 * legScaleY;
    hip.add(strap);
    if (side === 1) {
      const pouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.11, 0.08)), vestMat);
      pouch.position.set(0.085, -0.19 * legScaleY, 0.01);
      hip.add(pouch);
    }

    const knee = new THREE.Group();
    knee.position.y = -0.42 * legScaleY;
    hip.add(knee);

    const kneePad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.062, 12, 10)), vestMat);
    kneePad.scale.set(0.95, 1.05, 0.65);
    kneePad.position.set(0, 0, -0.045);
    knee.add(kneePad);

    const shin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.065, 0.052, 0.4 * legScaleY, 14)),
      darkBaseMat
    );
    shin.position.y = -0.2 * legScaleY;
    knee.add(shin);

    const bootAnkle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.058, 0.1, 12)), leatherMat);
    bootAnkle.position.set(0, -0.41 * legScaleY, 0);
    knee.add(bootAnkle);

    const bootFoot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, 0.075, 0.23)), leatherMat);
    bootFoot.position.set(0, -0.455 * legScaleY, -0.055);
    knee.add(bootFoot);

    const bootSole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.098, 0.022, 0.236)), gunMetalMat);
    bootSole.position.set(0, -0.485 * legScaleY, -0.055);
    knee.add(bootSole);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const pelvis = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(waistW * 0.54, isFemale ? waistW * 0.6 : waistW * 0.56, 0.16, 16)),
    darkBaseMat
  );
  pelvis.scale.set(1.0, 1.0, 0.72);
  pelvis.position.set(0, 0.93 * legScaleY, 0);
  bodyPivot.add(pelvis);

  const belt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(waistW * 0.56, waistW * 0.56, 0.055, 16)),
    leatherMat
  );
  belt.scale.set(1.0, 1.0, 0.75);
  belt.position.set(0, 0.995 * legScaleY, 0);
  bodyPivot.add(belt);

  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.042, 0.025)), trimMat);
  buckle.position.set(0, 0.995 * legScaleY, -chestD * 0.48);
  bodyPivot.add(buckle);

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.01 * legScaleY, 0);
  bodyPivot.add(torsoPivot);

  const abdomen = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(chestW * 0.49, waistW * 0.51, 0.24, 16)),
    jacketMat
  );
  abdomen.scale.set(1.0, 1.0, 0.68);
  abdomen.position.set(0, 0.12, 0);
  torsoPivot.add(abdomen);

  const chest = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(chestW * 0.53, chestW * 0.48, 0.26, 16)),
    jacketMat
  );
  chest.scale.set(1.0, 1.0, 0.72);
  chest.position.set(0, 0.34, 0);
  torsoPivot.add(chest);

  const frontPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(chestW * 0.74, 0.28, 0.065)),
    vestMat
  );
  frontPlate.position.set(0, 0.32, -chestD * 0.43);
  torsoPivot.add(frontPlate);

  const backPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(chestW * 0.72, 0.3, 0.06)),
    vestMat
  );
  backPlate.position.set(0, 0.32, chestD * 0.41);
  torsoPivot.add(backPlate);

  for (let i = -1; i <= 1; i++) {
    const magPouch = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.058, 0.095, 0.036)),
      darkBaseMat
    );
    magPouch.position.set(i * 0.072, 0.245, -chestD * 0.58);
    torsoPivot.add(magPouch);
  }
  for (const s of [-1, 1] as const) {
    const strapTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.06, 0.21)), leatherMat);
    strapTop.position.set(s * (chestW * 0.28), 0.47, 0);
    torsoPivot.add(strapTop);
    const seam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.24, 0.012)), trimMat);
    seam.position.set(s * (chestW * 0.35), 0.31, -chestD * 0.52);
    torsoPivot.add(seam);
  }

  const collar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.092, 0.112, 0.075, 16)),
    darkBaseMat
  );
  collar.position.set(0, 0.485, 0.005);
  torsoPivot.add(collar);

  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.056, 0.064, 0.11, 14)), skinMat);
  neck.position.set(0, 0.535, 0);
  torsoPivot.add(neck);

  // --- HEAD PIVOT (human proportions, sculpted face, eyes, hair, comms earpiece) ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.585, 0);
  torsoPivot.add(headPivot);

  const cranium = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(isFemale ? 0.105 : 0.112, 20, 18)), skinMat);
  cranium.scale.set(0.88, 1.08, 0.96);
  cranium.position.set(0, 0.095, 0);
  headPivot.add(cranium);

  const jaw = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(isFemale ? 0.066 : 0.074, isFemale ? 0.048 : 0.058, 0.085, 14)),
    skinMat
  );
  jaw.scale.set(0.95, 1.0, 0.95);
  jaw.position.set(0, 0.032, -0.015);
  headPivot.add(jaw);

  const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.042, 0.034)), skinMat);
  nose.rotation.x = 0.25;
  nose.position.set(0, 0.082, -0.105);
  headPivot.add(nose);

  for (const s of [-1, 1] as const) {
    const eyeWhite = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.014, 10, 8)), scleraMat);
    eyeWhite.scale.set(1.15, 0.72, 0.6);
    eyeWhite.position.set(s * 0.034, 0.098, -0.094);
    headPivot.add(eyeWhite);

    const iris = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.008, 8, 8)), irisMat);
    iris.position.set(s * 0.034, 0.098, -0.101);
    headPivot.add(iris);

    const brow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.008, 0.016)), hairMat);
    brow.rotation.z = s * (isFemale ? -0.08 : -0.12);
    brow.position.set(s * 0.034, 0.118, -0.098);
    headPivot.add(brow);

    const ear = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.02, 8, 8)), skinMat);
    ear.scale.set(0.45, 1.15, 0.8);
    ear.position.set(s * (isFemale ? 0.091 : 0.097), 0.09, 0.008);
    headPivot.add(ear);
  }

  const hairCap = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(isFemale ? 0.11 : 0.116, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.6)),
    hairMat
  );
  hairCap.scale.set(0.91, 1.07, 1.0);
  hairCap.position.set(0, 0.104, 0.01);
  headPivot.add(hairCap);

  if (isFemale) {
    for (const s of [-1, 1] as const) {
      const lock = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.016, 0.08, 6, 8)), hairMat);
      lock.position.set(s * 0.082, 0.08, -0.045);
      lock.rotation.x = 0.18;
      headPivot.add(lock);
    }
    const tailKnot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.03, 10, 8)), hairMat);
    tailKnot.position.set(0, 0.11, 0.115);
    headPivot.add(tailKnot);

    const ponytail = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.028, 0.16, 8, 10)), hairMat);
    ponytail.position.set(0, 0.025, 0.14);
    ponytail.rotation.x = 0.24;
    headPivot.add(ponytail);
  } else {
    const cropTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.145, 0.042, 0.165)), hairMat);
    cropTop.position.set(0, 0.205, -0.015);
    cropTop.rotation.x = -0.14;
    headPivot.add(cropTop);
  }

  const commUnit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.045, 0.038)), gunMetalMat);
  commUnit.position.set(-0.098, 0.092, 0.005);
  headPivot.add(commUnit);
  const micBoom = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.095, 6)), gunMetalMat);
  micBoom.rotation.x = Math.PI * 0.45;
  micBoom.rotation.z = -0.25;
  micBoom.position.set(-0.072, 0.056, -0.055);
  headPivot.add(micBoom);

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderW, 0.41, 0);
    torsoPivot.add(shoulder);

    const shoulderCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(isFemale ? 0.058 : 0.066, 12, 10)), jacketMat);
    shoulder.add(shoulderCap);

    const upperArm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(isFemale ? 0.048 : 0.056, isFemale ? 0.042 : 0.048, 0.27, 12)),
      jacketMat
    );
    upperArm.position.y = -0.145;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(isFemale ? 0.042 : 0.048, isFemale ? 0.034 : 0.038, 0.25, 12)),
      darkBaseMat
    );
    forearm.position.y = -0.125;
    elbow.add(forearm);

    const hand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.082, 0.048)), leatherMat);
    hand.position.y = -0.27;
    elbow.add(hand);

    return { shoulder, elbow, hand };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  rightArm.shoulder.rotation.set(1.18, 0.08, -0.14);
  rightArm.elbow.rotation.set(0.32, 0, 0);
  leftArm.shoulder.rotation.set(1.12, -0.52, 0.22);
  leftArm.elbow.rotation.set(0.55, 0, 0);

  const gunPivot = new THREE.Group();
  gunPivot.position.set(0.02, -0.28, -0.05);
  gunPivot.rotation.set(-1.46, 0.04, 0);
  rightArm.elbow.add(gunPivot);

  const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.078, 0.34)), gunMetalMat);
  receiver.position.set(0, 0.015, -0.12);
  gunPivot.add(receiver);

  const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.056, 0.28)), gunAccentMat);
  handguard.position.set(0, 0.022, -0.34);
  gunPivot.add(handguard);

  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.26, 8)), gunMetalMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.026, -0.52);
  gunPivot.add(barrel);

  const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.14, 0.058)), darkBaseMat);
  mag.rotation.x = 0.16;
  mag.position.set(0, -0.075, -0.19);
  gunPivot.add(mag);

  const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.075, 0.2)), darkBaseMat);
  stock.position.set(0, 0.005, 0.14);
  gunPivot.add(stock);

  const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 10)), darkBaseMat);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.082, -0.12);
  gunPivot.add(scopeTube);

  const foregrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.08, 0.034)), darkBaseMat);
  foregrip.position.set(0, -0.042, -0.3);
  gunPivot.add(foregrip);

  // Enable shadow casting across all body + weapon meshes before attaching glow/hit meshes
  enableShadows(bodyPivot);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.026, -0.63);
  gunPivot.add(muzzlePoint);

  const muzzleFlash = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.095, 0)), muzzleFlashMat);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.scale.set(0.85, 0.85, 1.5);
  gunPivot.add(muzzleFlash);

  const hitRim = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.24, 0.92, 6, 12)), hitRimMat);
  hitRim.position.set(0, 0.98 * legScaleY, 0);
  proceduralRoot.add(hitRim);

  const applySkin = (nextSkinId: SkinId) => {
    const pal = SKINS[nextSkinId] || SKINS.cobalt;
    jacketMat.color.setHex(pal.primaryHex);
    vestMat.color.setHex(pal.armorHex);
    trimMat.color.setHex(pal.accentHex);
  };

  const applyWeaponAppearance = (wId: WeaponId, wsId: WeaponSkinId = options.weaponSkin || 'black_steel') => {
    const ws = WEAPON_SKINS[wsId] || WEAPON_SKINS.black_steel;
    gunMetalMat.color.setHex(ws.metalHex);
    gunMetalMat.metalness = ws.metalness;
    gunMetalMat.roughness = ws.roughness;
    gunAccentMat.color.setHex(ws.accentHex);

    if (wId === 'desert_eagle') {
      receiver.scale.set(0.76, 0.72, 0.65);
      receiver.position.set(0, 0.032, -0.1);
      handguard.visible = false;
      barrel.scale.set(1.15, 0.42, 1.15);
      barrel.position.set(0, 0.034, -0.22);
      mag.visible = false;
      stock.visible = false;
      scopeTube.visible = false;
      foregrip.visible = false;
      muzzlePoint.position.set(0, 0.034, -0.28);
    } else if (wId === 'ump') {
      receiver.scale.set(1.06, 1.05, 0.82);
      receiver.position.set(0, 0.018, -0.11);
      handguard.visible = true;
      handguard.scale.set(1.04, 1.02, 0.75);
      handguard.position.set(0, 0.02, -0.27);
      barrel.scale.set(1.0, 0.45, 1.0);
      barrel.position.set(0, 0.022, -0.4);
      mag.visible = true;
      mag.scale.set(0.95, 1.35, 0.72);
      mag.position.set(0, -0.095, -0.2);
      stock.visible = true;
      stock.scale.set(0.85, 0.82, 0.9);
      scopeTube.visible = false;
      foregrip.visible = true;
      muzzlePoint.position.set(0, 0.022, -0.47);
    } else if (wId === 'woodpecker') {
      receiver.scale.set(1.0, 0.98, 1.12);
      receiver.position.set(0, 0.015, -0.12);
      handguard.visible = true;
      handguard.scale.set(0.96, 0.94, 1.25);
      handguard.position.set(0, 0.022, -0.38);
      barrel.scale.set(0.95, 1.25, 0.95);
      barrel.position.set(0, 0.026, -0.62);
      mag.visible = true;
      mag.scale.set(0.95, 0.92, 1.15);
      mag.position.set(0, -0.068, -0.19);
      stock.visible = true;
      stock.scale.set(1.0, 1.08, 1.22);
      scopeTube.visible = true;
      scopeTube.scale.set(0.82, 0.72, 0.82);
      foregrip.visible = false;
      muzzlePoint.position.set(0, 0.026, -0.78);
    } else if (wId === 'm40') {
      receiver.scale.set(0.95, 0.92, 1.18);
      receiver.position.set(0, 0.014, -0.13);
      handguard.visible = true;
      handguard.scale.set(0.9, 0.82, 1.12);
      handguard.position.set(0, 0.014, -0.38);
      barrel.scale.set(1.05, 1.55, 1.05);
      barrel.position.set(0, 0.028, -0.66);
      mag.visible = true;
      mag.scale.set(0.95, 0.65, 1.25);
      mag.position.set(0, -0.052, -0.18);
      stock.visible = true;
      stock.scale.set(1.04, 1.12, 1.32);
      scopeTube.visible = true;
      scopeTube.scale.set(1.15, 1.25, 1.15);
      foregrip.visible = false;
      muzzlePoint.position.set(0, 0.028, -0.84);
    } else {
      receiver.scale.set(1, 1, 1);
      receiver.position.set(0, 0.015, -0.12);
      handguard.visible = true;
      handguard.scale.set(1, 1, 1);
      handguard.position.set(0, 0.022, -0.34);
      barrel.scale.set(1, 1, 1);
      barrel.position.set(0, 0.026, -0.52);
      mag.visible = true;
      mag.scale.set(1, 1, 1);
      mag.position.set(0, -0.075, -0.19);
      stock.visible = true;
      stock.scale.set(1, 1, 1);
      scopeTube.visible = false;
      foregrip.visible = true;
      muzzlePoint.position.set(0, 0.026, -0.63);
    }
    muzzleFlash.position.copy(muzzlePoint.position);
  };
  applyWeaponAppearance(options.weapon, options.weaponSkin || 'black_steel');

  const setHitEmissive = (amount: number) => {
    const a = Math.max(0, Math.min(1, amount));
    hitRimMat.opacity = a * 0.36;
    for (const m of flashMaterials) {
      m.emissive.setHex(a > 0.02 ? 0x992211 : 0x000000);
      m.emissiveIntensity = a * 0.55;
    }
  };

  return {
    proceduralRoot,
    bodyPivot,
    torsoPivot,
    headPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    gunPivot,
    muzzlePoint,
    muzzleFlash,
    muzzleFlashMat,
    hitRimMat,
    contactShadow,
    legScaleY,
    applySkin,
    applyWeaponAppearance,
    setOpacity,
    setHitEmissive,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/**
 * Operator avatar representing an actual connected multiplayer player (never a bot).
 *
 * Asset Honesty Notice:
 * No photorealistic `.glb` human character files are bundled in this workspace.
 * By default this renders an upgraded, human-proportioned procedural operator rig
 * (`male_vanguard` / Kai Mercer or `female_specter` / Lyra Vance) with ripstop fabric
 * PBR maps, sculpted face/hair, dark modern tactical jacket & harness, natural hands,
 * smooth network interpolation, and idle / move / aim / hit / eliminate / respawn animations.
 * When studio-rigged GLB models are added in `src/game/avatarLoader.ts`, this module
 * automatically loads and cross-fades their skeletal animations without changing game code.
 */
export function createRemoteAvatar(options: {
  id: string;
  name: string;
  avatarId: AvatarId;
  skin: SkinId;
  weapon: WeaponId;
  weaponSkin?: WeaponSkinId;
  initialPos: Vec3;
  initialYaw: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  connected: boolean;
}): RemoteAvatarHandle {
  const { id } = options;
  const avatarId: AvatarId = AVATARS[options.avatarId] ? options.avatarId : 'male_vanguard';
  const isFemale = avatarId === 'female_specter';

  let skinId: SkinId = SKINS[options.skin] ? options.skin : 'cobalt';
  let currentName = options.name;
  let currentWeapon: WeaponId = options.weapon;
  let currentWeaponSkin: WeaponSkinId =
    options.weaponSkin && WEAPON_SKINS[options.weaponSkin] ? options.weaponSkin : 'black_steel';
  let currentHealth = options.health;
  let currentMaxHealth = Math.max(1, options.maxHealth);
  let currentAlive = options.alive;
  let currentConnected = options.connected;

  const skin = SKINS[skinId];

  const root = new THREE.Group();
  root.name = `remote_operator_${id}`;

  const visuals = createHumanoidVisuals({
    avatarId,
    skinId,
    weapon: currentWeapon,
    weaponSkin: currentWeaponSkin,
  });
  const {
    proceduralRoot,
    bodyPivot,
    torsoPivot,
    headPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    gunPivot,
    muzzlePoint,
    muzzleFlash,
    muzzleFlashMat,
    legScaleY,
  } = visuals;
  root.add(proceduralRoot);

  // Overhead real player username + health bar sprite clearly marked ONLINE PLAYER
  const initLabelText = currentConnected ? currentName : `${currentName} (offline)`;
  const opTag = 'ONLINE PLAYER';
  const labelTex = createNameplateTexture(
    initLabelText,
    skin.primary,
    currentHealth / currentMaxHealth,
    opTag
  );
  const labelMat = new THREE.SpriteMaterial({
    map: labelTex,
    transparent: true,
    depthTest: false,
  });
  const labelSprite = new THREE.Sprite(labelMat);
  labelSprite.position.set(0, isFemale ? 2.04 : 2.12, 0);
  labelSprite.scale.set(1.76, 0.45, 1);
  labelSprite.renderOrder = 10;
  root.add(labelSprite);

  const renderLabel = (text: string, hpRatio: number) => {
    const activeSkin = SKINS[skinId];
    drawNameplate(
      labelTex.image as HTMLCanvasElement,
      text,
      activeSkin.primary,
      Math.max(0, Math.min(1, hpRatio)),
      opTag
    );
    labelTex.needsUpdate = true;
  };

  // Optional external GLB hot-swap (only triggers when AVATAR_GLB_URLS[avatarId] is set)
  let glbAsset: LoadedAvatarGlb | null = null;
  let disposed = false;
  let modelSource: 'procedural' | 'glb' = 'procedural';

  void loadAvatarGlbAsset(avatarId).then((loaded) => {
    if (!loaded) return;
    if (disposed) {
      loaded.dispose();
      return;
    }
    glbAsset = loaded;
    modelSource = 'glb';
    proceduralRoot.visible = false;
    root.add(loaded.root);
    handle.modelSource = 'glb';
  });

  // --- Network interpolation & animation state ---
  const targetPos = new THREE.Vector3(options.initialPos.x, options.initialPos.y - 1.25, options.initialPos.z);
  const currentPos = targetPos.clone();
  let targetYaw = options.initialYaw;
  let currentYaw = options.initialYaw;
  let targetPitch = 0;
  let currentPitch = 0;
  let lastSeq = 0;
  let lastPacketAt = performance.now();
  let staleFlag = false;
  let hitFlash = 0;
  let fireRecoil = 0;
  let muzzleTimer = 0;
  let elimProgress = currentAlive ? 0 : 1; // 0 = alive standing, 1 = eliminated
  let respawnProgress = 1; // 0 -> 1 stand-up / materialize fade
  let animState: AvatarAnimState = currentAlive ? 'idle' : 'eliminate';

  root.position.copy(currentPos);
  root.rotation.y = currentYaw;
  root.visible = currentConnected && (currentAlive || elimProgress < 1);

  const handle: RemoteAvatarHandle = {
    root,
    id,
    avatarId,
    modelSource,
    name: currentName,
    skin: skinId,
    weapon: currentWeapon,
    weaponSkin: currentWeaponSkin,
    health: currentHealth,
    maxHealth: currentMaxHealth,
    alive: currentAlive,
    connected: currentConnected,

    applyState(pos, yaw, pitch, weapon, seq) {
      if (typeof seq === 'number' && Number.isFinite(seq)) {
        if (seq > 0 && seq <= lastSeq) return; // drop stale/out-of-order snapshot
        lastSeq = seq;
      }
      targetPos.set(pos.x, pos.y - 1.25, pos.z);
      targetYaw = yaw;
      targetPitch = Math.max(-0.95, Math.min(0.95, pitch));
      if (weapon !== currentWeapon) {
        currentWeapon = weapon;
        handle.weapon = weapon;
        visuals.applyWeaponAppearance(weapon, currentWeaponSkin);
      }
      lastPacketAt = performance.now();
      if (staleFlag) {
        staleFlag = false;
        renderLabel(currentConnected ? currentName : `${currentName} (offline)`, currentHealth / currentMaxHealth);
      }
    },

    setMeta(name, nextSkin, health, maxHealth, alive, connected, nextWeaponSkin) {
      const wasAlive = currentAlive;
      currentName = name;
      currentHealth = health;
      currentMaxHealth = Math.max(1, maxHealth);
      currentAlive = alive;
      currentConnected = connected;
      handle.name = name;
      handle.health = health;
      handle.maxHealth = currentMaxHealth;
      handle.alive = alive;
      handle.connected = connected;

      if (SKINS[nextSkin] && nextSkin !== skinId) {
        skinId = nextSkin;
        handle.skin = skinId;
        visuals.applySkin(skinId);
      }

      if (nextWeaponSkin && WEAPON_SKINS[nextWeaponSkin] && nextWeaponSkin !== currentWeaponSkin) {
        currentWeaponSkin = nextWeaponSkin;
        handle.weaponSkin = currentWeaponSkin;
        visuals.applyWeaponAppearance(currentWeapon, currentWeaponSkin);
      }

      if (wasAlive && !alive) {
        elimProgress = 0.001;
        animState = 'eliminate';
        glbAsset?.setAnimState('eliminate', 0.14);
      } else if (!wasAlive && alive) {
        elimProgress = 0;
        respawnProgress = 0;
        animState = 'respawn';
        glbAsset?.setAnimState('respawn', 0.12);
      }

      root.visible = connected && (alive || elimProgress < 1);
      const labelText = connected ? currentName : `${currentName} (offline)`;
      renderLabel(labelText, currentHealth / currentMaxHealth);
    },

    resetSpawn(pos, yaw, health) {
      currentHealth = health;
      currentAlive = true;
      elimProgress = 0;
      respawnProgress = 0;
      animState = 'respawn';
      handle.health = health;
      handle.alive = true;
      targetPos.set(pos.x, pos.y - 1.25, pos.z);
      currentPos.copy(targetPos);
      targetYaw = yaw;
      currentYaw = yaw;
      targetPitch = 0;
      currentPitch = 0;
      root.position.copy(currentPos);
      root.rotation.y = currentYaw;
      root.visible = currentConnected;
      bodyPivot.position.set(0, 0, 0);
      bodyPivot.rotation.set(0, 0, 0);
      visuals.setOpacity(0.15);
      glbAsset?.setAnimState('respawn', 0.1);
      renderLabel(currentName, 1);
    },

    triggerFire() {
      fireRecoil = 1.0;
      muzzleTimer = 0.075;
      muzzleFlashMat.opacity = 0.92;
      muzzleFlash.rotation.z = Math.random() * Math.PI;
    },

    flashHit(amount = 1) {
      hitFlash = Math.min(1, Math.max(hitFlash, amount));
      animState = 'hit';
      glbAsset?.setAnimState('hit', 0.08);
    },

    getMuzzleWorldPos(out) {
      if (glbAsset?.muzzle) {
        glbAsset.muzzle.getWorldPosition(out);
        return out;
      }
      muzzlePoint.getWorldPosition(out);
      return out;
    },

    update(dt, time) {
      const alpha = 1 - Math.exp(-12 * dt);
      const prevX = currentPos.x;
      const prevZ = currentPos.z;
      currentPos.lerp(targetPos, alpha);
      currentYaw = lerpAngle(currentYaw, targetYaw, alpha);
      currentPitch = THREE.MathUtils.lerp(currentPitch, targetPitch, alpha);
      root.position.copy(currentPos);
      root.rotation.y = currentYaw;

      const moveSpeed = Math.hypot(currentPos.x - prevX, currentPos.z - prevZ) / Math.max(0.001, dt);
      const movingFactor = Math.min(1, moveSpeed / 5.2);

      // Update GLB mixer when present
      if (glbAsset) {
        glbAsset.update(dt);
        if (currentAlive) {
          if (hitFlash > 0.25) {
            if (animState !== 'hit') {
              animState = 'hit';
              glbAsset.setAnimState('hit', 0.08);
            }
          } else if (respawnProgress < 0.92) {
            animState = 'respawn';
          } else if (movingFactor > 0.15) {
            if (animState !== 'move') {
              animState = 'move';
              glbAsset.setAnimState('move', 0.16);
            }
          } else if (Math.abs(currentPitch) > 0.06 || fireRecoil > 0.1) {
            if (animState !== 'aim') {
              animState = 'aim';
              glbAsset.setAnimState('aim', 0.14);
            }
          } else if (animState !== 'idle') {
            animState = 'idle';
            glbAsset.setAnimState('idle', 0.2);
          }
        }
      }

      // Elimination collapse & fade
      if (!currentAlive) {
        elimProgress = Math.min(1, elimProgress + dt * 2.2);
        const eased = 1 - Math.pow(1 - elimProgress, 3);
        bodyPivot.position.y = -eased * 0.42;
        bodyPivot.rotation.x = eased * 1.18;
        visuals.setOpacity(1 - eased);
        labelSprite.visible = false;
        if (elimProgress >= 1) {
          root.visible = false;
        }
      } else {
        labelSprite.visible = currentConnected;
        // Respawn stand-up & materialize
        if (respawnProgress < 1) {
          respawnProgress = Math.min(1, respawnProgress + dt * 2.8);
          const eased = 1 - Math.pow(1 - respawnProgress, 3);
          bodyPivot.position.y = (1 - eased) * -0.18;
          visuals.setOpacity(0.2 + eased * 0.8);
          const sc = 0.94 + eased * 0.06;
          proceduralRoot.scale.set(sc, sc, sc);
        } else {
          proceduralRoot.scale.set(1, 1, 1);
          visuals.setOpacity(1);
        }

        // Natural breathing & locomotion cycle
        const strideFreq = 8.4;
        const stride = Math.sin(time * strideFreq) * movingFactor;
        const breathe = Math.sin(time * 2.1 + id.charCodeAt(0) * 0.3) * 0.012;
        const bob = Math.abs(stride) * 0.042;
        bodyPivot.position.y = (respawnProgress < 1 ? (1 - respawnProgress) * -0.18 : 0) + bob;

        leftLeg.hip.rotation.x = stride * 0.56;
        leftLeg.knee.rotation.x = Math.max(0, -stride) * 0.62;
        rightLeg.hip.rotation.x = -stride * 0.56;
        rightLeg.knee.rotation.x = Math.max(0, stride) * 0.62;

        // Upper body tracks remote player's actual vertical aim pitch + hit flinch
        const flinchBack = hitFlash * 0.22;
        torsoPivot.position.y = 1.01 * legScaleY + breathe;
        torsoPivot.rotation.x = currentPitch * 0.42 + flinchBack - movingFactor * 0.06;
        headPivot.rotation.x = currentPitch * 0.48 - flinchBack * 0.45;

        // Aiming arms & firing recoil kick
        const recoilKick = fireRecoil * 0.14;
        rightArm.shoulder.rotation.x = 1.18 - currentPitch * 0.35 + recoilKick;
        rightArm.elbow.rotation.x = 0.32 + recoilKick * 0.6;
        leftArm.shoulder.rotation.x = 1.12 - currentPitch * 0.35 + recoilKick * 0.7;
        gunPivot.position.z = -0.05 + fireRecoil * 0.055;
      }

      // Decay flash & recoil timers
      if (hitFlash > 0) {
        hitFlash = Math.max(0, hitFlash - dt * 5.2);
        visuals.setHitEmissive(hitFlash);
      }
      if (fireRecoil > 0) {
        fireRecoil = Math.max(0, fireRecoil - dt * 11.5);
      }
      if (muzzleTimer > 0) {
        muzzleTimer = Math.max(0, muzzleTimer - dt);
        if (muzzleTimer <= 0) muzzleFlashMat.opacity = 0;
      }

      // Sync lag warning on overhead nameplate only if packets pause during live play
      if (currentAlive && currentConnected && performance.now() - lastPacketAt > 2000 && !staleFlag) {
        staleFlag = true;
        renderLabel(`${currentName} (syncing...)`, currentHealth / currentMaxHealth);
      }
    },

    dispose() {
      disposed = true;
      glbAsset?.dispose();
      visuals.dispose();
      labelMat.dispose();
      labelTex.dispose();
    },
  };

  return handle;
}
