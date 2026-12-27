import * as THREE from 'three';
import { WEAPONS, WEAPON_SKINS } from '../config.ts';
import type { GraphicsQuality, WeaponId, WeaponSkinId } from '../types.ts';
import type { WeaponTextureSet } from './weaponTextures.ts';

export interface WeaponRig {
  weaponId: WeaponId;
  group: THREE.Group;
  magGroup: THREE.Group;
  magRestPos: THREE.Vector3;
  chargingHandle: THREE.Object3D;
  chargingRestZ: number;
  boltCarrier: THREE.Object3D;
  boltRestZ: number;
  boltHandlePivot?: THREE.Object3D;
  boltHandleRestZ?: number;
  slideGroup?: THREE.Object3D;
  slideRestZ?: number;
  muzzleLocalPos: THREE.Vector3;
  leftHandGripPos: THREE.Vector3;
  leftHandGripRot: THREE.Euler;
  rightHandGripPos: THREE.Vector3;
  rightHandGripRot: THREE.Euler;
  energyMats: THREE.MeshStandardMaterial[];
  ammoSegments: THREE.MeshStandardMaterial[];
  opticHeightY: number;
  showcaseScale: number;
}

export interface WeaponMaterialBundle {
  gunmetal: THREE.MeshPhysicalMaterial;
  secondaryTrim: THREE.MeshPhysicalMaterial;
  satinTitanium: THREE.MeshPhysicalMaterial;
  darkAlloy: THREE.MeshStandardMaterial;
  mattePolymer: THREE.MeshStandardMaterial;
  rubberPad: THREE.MeshStandardMaterial;
  carbonFiber: THREE.MeshPhysicalMaterial;
  fastenerSteel: THREE.MeshStandardMaterial;
  opticGlass: THREE.MeshPhysicalMaterial;
  reticleMat: THREE.MeshBasicMaterial;
}

export interface WeaponAnimProfile {
  reloadStyle: 'ar_cell' | 'pistol_slide_lock' | 'dmr_rock_in' | 'smg_hk_slap' | 'bolt_action_box';
  springK: number;
  damping: number;
  recoilPitchMult: number;
  recoilKickZMult: number;
  cameraRecoilPitch: number;
  screenShake: number;
  crosshairSpreadKick: number;
  hapticMs: number;
  flashScale: number;
  breathAmp: number;
  breathFreq: number;
  adsPosZ: number;
  hipOffsetX: number;
  hipOffsetY: number;
  hipOffsetZ: number;
  switchOutRate: number;
  switchInRate: number;
  hasBoltCycle: boolean;
  hasSlideBlowback: boolean;
}

export const WEAPON_ANIM_PROFILES: Record<WeaponId, WeaponAnimProfile> = {
  pulse: {
    reloadStyle: 'ar_cell',
    springK: 195,
    damping: 21,
    recoilPitchMult: 1.0,
    recoilKickZMult: 1.0,
    cameraRecoilPitch: 0.019,
    screenShake: 0.042,
    crosshairSpreadKick: 0.44,
    hapticMs: 20,
    flashScale: 1.0,
    breathAmp: 1.0,
    breathFreq: 1.32,
    adsPosZ: -0.27,
    hipOffsetX: 0,
    hipOffsetY: 0,
    hipOffsetZ: 0,
    switchOutRate: 6.2,
    switchInRate: 5.4,
    hasBoltCycle: false,
    hasSlideBlowback: false,
  },
  desert_eagle: {
    reloadStyle: 'pistol_slide_lock',
    springK: 180,
    damping: 17.5,
    recoilPitchMult: 1.48,
    recoilKickZMult: 1.28,
    cameraRecoilPitch: 0.032,
    screenShake: 0.068,
    crosshairSpreadKick: 0.56,
    hapticMs: 28,
    flashScale: 1.22,
    breathAmp: 1.18,
    breathFreq: 1.45,
    adsPosZ: -0.27,
    hipOffsetX: -0.014,
    hipOffsetY: 0.014,
    hipOffsetZ: -0.025,
    switchOutRate: 7.4,
    switchInRate: 6.8,
    hasBoltCycle: false,
    hasSlideBlowback: true,
  },
  woodpecker: {
    reloadStyle: 'dmr_rock_in',
    springK: 172,
    damping: 19.2,
    recoilPitchMult: 1.24,
    recoilKickZMult: 1.16,
    cameraRecoilPitch: 0.029,
    screenShake: 0.062,
    crosshairSpreadKick: 0.52,
    hapticMs: 26,
    flashScale: 1.12,
    breathAmp: 0.82,
    breathFreq: 1.18,
    adsPosZ: -0.245,
    hipOffsetX: -0.008,
    hipOffsetY: -0.006,
    hipOffsetZ: -0.075,
    switchOutRate: 5.4,
    switchInRate: 4.8,
    hasBoltCycle: false,
    hasSlideBlowback: false,
  },
  ump: {
    reloadStyle: 'smg_hk_slap',
    springK: 242,
    damping: 22.5,
    recoilPitchMult: 0.68,
    recoilKickZMult: 0.78,
    cameraRecoilPitch: 0.011,
    screenShake: 0.025,
    crosshairSpreadKick: 0.32,
    hapticMs: 13,
    flashScale: 0.84,
    breathAmp: 1.08,
    breathFreq: 1.42,
    adsPosZ: -0.275,
    hipOffsetX: 0,
    hipOffsetY: 0.004,
    hipOffsetZ: 0.01,
    switchOutRate: 7.0,
    switchInRate: 6.3,
    hasBoltCycle: false,
    hasSlideBlowback: false,
  },
  m40: {
    reloadStyle: 'bolt_action_box',
    springK: 144,
    damping: 16.5,
    recoilPitchMult: 1.72,
    recoilKickZMult: 1.42,
    cameraRecoilPitch: 0.044,
    screenShake: 0.105,
    crosshairSpreadKick: 0.74,
    hapticMs: 36,
    flashScale: 1.38,
    breathAmp: 0.72,
    breathFreq: 1.08,
    adsPosZ: -0.225,
    hipOffsetX: -0.006,
    hipOffsetY: -0.008,
    hipOffsetZ: -0.088,
    switchOutRate: 4.8,
    switchInRate: 4.3,
    hasBoltCycle: true,
    hasSlideBlowback: false,
  },
};

export function ensureTangents<T extends THREE.BufferGeometry>(geo: T): T {
  geo.computeVertexNormals();
  if (geo.index && geo.attributes.position && geo.attributes.normal && geo.attributes.uv) {
    try {
      geo.computeTangents();
    } catch {
      // Safe no-op if geometry topology cannot compute tangents
    }
  }
  return geo;
}

export function makeBeveledProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 0.004,
  bevelThickness = 0.004,
  bevelSegments = 2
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
    bevelSegments,
    steps: 1,
    bevelSize,
    bevelThickness,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  return ensureTangents(geo);
}

export function makeChamferedBlock(
  width: number,
  height: number,
  depth: number,
  bevel = 0.0022
): THREE.ExtrudeGeometry {
  const b = Math.min(bevel, width * 0.25, height * 0.25, depth * 0.25);
  const hw = Math.max(0.0005, width * 0.5 - b);
  const hh = Math.max(0.0005, height * 0.5 - b);
  const coreD = Math.max(0.001, depth - b * 2);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreD,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: b,
    bevelThickness: b,
  });
  geo.translate(0, 0, -coreD * 0.5);
  return ensureTangents(geo);
}

function makeOpticHoodArch(
  outerHalfW: number,
  innerHalfW: number,
  baseY: number,
  topY: number,
  depth: number,
  bevel = 0.0018
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-outerHalfW, baseY);
  shape.lineTo(-outerHalfW, topY - 0.008);
  shape.quadraticCurveTo(-outerHalfW, topY, -outerHalfW + 0.01, topY);
  shape.lineTo(outerHalfW - 0.01, topY);
  shape.quadraticCurveTo(outerHalfW, topY, outerHalfW, topY - 0.008);
  shape.lineTo(outerHalfW, baseY);
  shape.lineTo(innerHalfW, baseY);
  shape.lineTo(innerHalfW, topY - 0.011);
  shape.quadraticCurveTo(innerHalfW, topY - 0.006, innerHalfW - 0.006, topY - 0.006);
  shape.lineTo(-innerHalfW + 0.006, topY - 0.006);
  shape.quadraticCurveTo(-innerHalfW, topY - 0.006, -innerHalfW, topY - 0.011);
  shape.lineTo(-innerHalfW, baseY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, depth - bevel * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.translate(0, 0, -Math.max(0.005, depth - bevel * 2) * 0.5);
  return ensureTangents(geo);
}

export function createWeaponMaterialBundle(
  textures: WeaponTextureSet,
  initialSkin: WeaponSkinId,
  quality: GraphicsQuality,
  trackMat: <T extends THREE.Material>(m: T) => T
): WeaponMaterialBundle {
  const skinDef = WEAPON_SKINS[initialSkin];
  const bundle = textures.getSkinBundle(initialSkin);
  const isLow = quality === 'LOW';
  const isMed = quality === 'MEDIUM';

  const mats: WeaponMaterialBundle = {
    gunmetal: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: bundle.albedo,
        roughnessMap: bundle.roughness,
        metalnessMap: bundle.metalness,
        normalMap: bundle.normal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: skinDef.roughness,
        metalness: skinDef.metalness,
        anisotropy: isLow ? 0 : skinDef.anisotropy,
        clearcoat: isLow ? 0 : isMed ? skinDef.clearcoat * 0.65 : skinDef.clearcoat,
        clearcoatRoughness: skinDef.clearcoatRoughness,
        envMapIntensity: isLow ? 0.8 : isMed ? 1.15 : 1.42,
      })
    ),
    secondaryTrim: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: skinDef.secondaryHex,
        roughnessMap: textures.polymerRoughness,
        normalMap: textures.polymerNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: Math.min(0.86, skinDef.roughness + 0.16),
        metalness: skinDef.metalness * 0.55,
        clearcoat: isLow ? 0 : skinDef.clearcoat * 0.4,
        clearcoatRoughness: Math.min(0.75, skinDef.clearcoatRoughness + 0.15),
        envMapIntensity: isLow ? 0.72 : 1.05,
      })
    ),
    satinTitanium: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x909ba9,
        roughnessMap: textures.metalRoughness,
        metalnessMap: textures.metalMetalness,
        normalMap: textures.metalNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.25,
        metalness: 0.96,
        envMapIntensity: isLow ? 0.85 : isMed ? 1.18 : 1.44,
        anisotropy: isLow ? 0 : isMed ? 0.35 : 0.65,
        clearcoat: isLow ? 0 : isMed ? 0.14 : 0.22,
        clearcoatRoughness: 0.26,
      })
    ),
    darkAlloy: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a1e24,
        roughnessMap: textures.metalRoughness,
        metalnessMap: textures.metalMetalness,
        normalMap: textures.metalNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.46,
        metalness: 0.88,
        envMapIntensity: isLow ? 0.72 : isMed ? 1.0 : 1.2,
      })
    ),
    mattePolymer: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.polymerColor,
        roughnessMap: textures.polymerRoughness,
        normalMap: textures.polymerNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughness: 0.88,
        metalness: 0.04,
        envMapIntensity: 0.7,
      })
    ),
    rubberPad: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x121417,
        normalMap: textures.polymerNormal,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughness: 0.94,
        metalness: 0.02,
        envMapIntensity: 0.44,
      })
    ),
    carbonFiber: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: textures.carbonColor,
        normalMap: textures.carbonNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.32,
        metalness: 0.4,
        envMapIntensity: 1.18,
        clearcoat: isLow ? 0 : isMed ? 0.32 : 0.54,
        clearcoatRoughness: 0.24,
      })
    ),
    fastenerSteel: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb6c0cd,
        roughness: 0.2,
        metalness: 0.97,
        envMapIntensity: 1.38,
      })
    ),
    opticGlass: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x3b6c8d,
        emissive: 0x0b2538,
        emissiveIntensity: 0.42,
        roughness: 0.04,
        metalness: 0.28,
        transparent: true,
        opacity: 0.32,
        clearcoat: isLow ? 0 : 1.0,
        clearcoatRoughness: 0.04,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    ),
    reticleMat: trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.reticleTex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    ),
  };

  return mats;
}

export function applyWeaponSkinToMaterials(
  mats: WeaponMaterialBundle,
  textures: WeaponTextureSet,
  skinId: WeaponSkinId,
  quality: GraphicsQuality
): void {
  const skinDef = WEAPON_SKINS[skinId];
  const bundle = textures.getSkinBundle(skinId);
  const isLow = quality === 'LOW';
  const isMed = quality === 'MEDIUM';

  mats.gunmetal.map = bundle.albedo;
  mats.gunmetal.roughnessMap = bundle.roughness;
  mats.gunmetal.metalnessMap = bundle.metalness;
  mats.gunmetal.normalMap = bundle.normal;
  mats.gunmetal.color.setHex(0xffffff);
  mats.gunmetal.roughness = skinDef.roughness;
  mats.gunmetal.metalness = skinDef.metalness;
  mats.gunmetal.anisotropy = isLow ? 0 : skinDef.anisotropy;
  mats.gunmetal.clearcoat = isLow ? 0 : isMed ? skinDef.clearcoat * 0.65 : skinDef.clearcoat;
  mats.gunmetal.clearcoatRoughness = skinDef.clearcoatRoughness;
  mats.gunmetal.envMapIntensity = isLow ? 0.8 : isMed ? 1.15 : 1.42;
  mats.gunmetal.needsUpdate = true;

  mats.secondaryTrim.color.setHex(skinDef.secondaryHex);
  mats.secondaryTrim.roughness = Math.min(0.86, skinDef.roughness + 0.16);
  mats.secondaryTrim.metalness = skinDef.metalness * 0.55;
  mats.secondaryTrim.clearcoat = isLow ? 0 : skinDef.clearcoat * 0.4;
  mats.secondaryTrim.needsUpdate = true;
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
  const step = 0.014;
  const count = Math.max(2, Math.floor(span / step));
  const toothGeo = trackGeo(makeChamferedBlock(width, 0.0062, 0.0078, 0.001));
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

function addSculptedPistolGrip(
  wg: THREE.Group,
  posY: number,
  posZ: number,
  polymerMat: THREE.Material,
  darkAlloyMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): void {
  const gripGeo = trackGeo(
    makeBeveledProfile(
      [
        [-0.022, 0.056],
        [0.022, 0.056],
        [0.038, 0.015],
        [0.052, -0.054],
        [0.004, -0.058],
        [-0.006, -0.024],
        [-0.001, -0.002],
        [-0.014, 0.024],
      ],
      0.026,
      0.0042,
      0.0042
    )
  );
  const grip = new THREE.Mesh(gripGeo, polymerMat);
  grip.position.set(0, posY, posZ);
  wg.add(grip);

  const cap = new THREE.Mesh(trackGeo(makeChamferedBlock(0.03, 0.008, 0.048, 0.0018)), darkAlloyMat);
  cap.position.set(0, posY - 0.057, posZ + 0.028);
  cap.rotation.x = 0.08;
  wg.add(cap);
}

function addTriggerAssembly(
  wg: THREE.Group,
  guardY: number,
  centerZ: number,
  darkAlloyMat: THREE.Material,
  titaniumMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): void {
  const guardGeo = trackGeo(
    makeBeveledProfile(
      [
        [-0.028, 0.024],
        [-0.02, 0.024],
        [-0.026, 0.004],
        [0.026, 0.004],
        [0.028, 0.022],
        [0.022, 0.022],
        [0.021, 0.009],
        [-0.02, 0.009],
      ],
      0.012,
      0.0016,
      0.0016
    )
  );
  const guard = new THREE.Mesh(guardGeo, darkAlloyMat);
  guard.position.set(0, guardY - 0.003, centerZ);
  wg.add(guard);

  const triggerGeo = trackGeo(
    makeBeveledProfile(
      [
        [-0.002, 0.026],
        [0.004, 0.026],
        [0.002, 0.012],
        [0.007, 0.001],
        [0.002, -0.001],
        [-0.003, 0.012],
      ],
      0.0055,
      0.001,
      0.001
    )
  );
  const triggerShoe = new THREE.Mesh(triggerGeo, titaniumMat);
  triggerShoe.position.set(0, guardY + 0.005, centerZ + 0.005);
  wg.add(triggerShoe);
}

function addReceiverControls(
  wg: THREE.Group,
  receiverHalfW: number,
  selectorY: number,
  selectorZ: number,
  magRelY: number,
  magRelZ: number,
  qdY: number,
  qdZ: number,
  darkAlloyMat: THREE.Material,
  titaniumMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): void {
  [-1, 1].forEach((side) => {
    const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0052, 0.0052, 0.004, 12)), darkAlloyMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(side * (receiverHalfW + 0.0015), selectorY, selectorZ);
    wg.add(hub);

    const lever = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0044, 0.0055, 0.019, 0.001)), titaniumMat);
    lever.position.set(side * (receiverHalfW + 0.0028), selectorY + 0.002, selectorZ + 0.008);
    lever.rotation.x = 0.24;
    wg.add(lever);

    const paddle = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0046, 0.01, 0.016, 0.0012)), darkAlloyMat);
    paddle.position.set(side * (receiverHalfW + 0.001), magRelY, magRelZ);
    wg.add(paddle);
  });

  const qdRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.007, 0.0019, 8, 14)), titaniumMat);
  qdRing.rotation.y = Math.PI / 2;
  qdRing.position.set(-(receiverHalfW + 0.0022), qdY, qdZ);
  wg.add(qdRing);
}

function addTacticalLaserModule(
  wg: THREE.Group,
  x: number,
  y: number,
  z: number,
  darkAlloyMat: THREE.Material,
  titaniumMat: THREE.Material,
  energyMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): void {
  const body = new THREE.Mesh(trackGeo(makeChamferedBlock(0.019, 0.02, 0.068, 0.0022)), darkAlloyMat);
  body.position.set(x, y, z);
  wg.add(body);

  const turretCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.005, 10)), titaniumMat);
  turretCap.position.set(x, y + 0.011, z - 0.008);
  wg.add(turretCap);

  const bezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0068, 0.0068, 0.01, 12)), titaniumMat);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(x + (x > 0 ? 0.002 : -0.002), y + 0.002, z - 0.036);
  wg.add(bezel);

  const diode = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.004, 10)), energyMat);
  diode.rotation.x = Math.PI / 2;
  diode.position.set(x + (x > 0 ? 0.002 : -0.002), y + 0.002, z - 0.041);
  wg.add(diode);
}

function addEjectionPortAndBoltCarrier(
  wg: THREE.Group,
  xSurface: number,
  y: number,
  z: number,
  darkAlloyMat: THREE.Material,
  titaniumMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): { boltCarrier: THREE.Object3D; boltRestZ: number } {
  const pocket = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0045, 0.02, 0.072, 0.0012)), darkAlloyMat);
  pocket.position.set(xSurface, y, z);
  wg.add(pocket);

  const boltCarrier = new THREE.Group();
  const carrierBody = new THREE.Mesh(trackGeo(makeChamferedBlock(0.004, 0.014, 0.056, 0.0012)), titaniumMat);
  const gasKeyGroove = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0048, 0.0036, 0.024, 0.0008)), darkAlloyMat);
  gasKeyGroove.position.set(0.0005, 0.002, -0.006);
  boltCarrier.add(carrierBody, gasKeyGroove);
  boltCarrier.position.set(xSurface + 0.0018, y, z);
  wg.add(boltCarrier);

  return { boltCarrier, boltRestZ: z };
}

function addRearAmmoGauge(
  wg: THREE.Group,
  y: number,
  z: number,
  baseHex: number,
  darkAlloyMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.MeshStandardMaterial[] {
  const bezel = new THREE.Mesh(trackGeo(makeChamferedBlock(0.033, 0.009, 0.0065, 0.0012)), darkAlloyMat);
  bezel.position.set(0, y, z);
  wg.add(bezel);

  const segMats: THREE.MeshStandardMaterial[] = [];
  const segCount = 6;
  const segGeo = trackGeo(new THREE.BoxGeometry(0.0034, 0.0036, 0.0025));
  const c = new THREE.Color(baseHex).lerp(new THREE.Color(0xddeaf6), 0.25);

  for (let i = 0; i < segCount; i++) {
    const sm = trackMat(
      new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    const seg = new THREE.Mesh(segGeo, sm);
    seg.position.set(-0.0115 + i * 0.0046, y, z + 0.0032);
    wg.add(seg);
    segMats.push(sm);
  }
  return segMats;
}

function addRecessedEnergySlot(
  wg: THREE.Group,
  side: -1 | 1,
  xSurface: number,
  y: number,
  z: number,
  lengthZ: number,
  darkAlloyMat: THREE.Material,
  energyMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): void {
  const bezel = new THREE.Mesh(trackGeo(makeChamferedBlock(0.004, 0.0074, lengthZ + 0.008, 0.0012)), darkAlloyMat);
  bezel.position.set(side * xSurface, y, z);
  wg.add(bezel);

  const filament = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0022, 0.0026, lengthZ)), energyMat);
  filament.position.set(side * (xSurface + 0.0014), y, z);
  wg.add(filament);
}

/**
 * Shared studio-detail 3D PBR weapon builder used by both the First-Person
 * Viewmodel and the Lobby Armory 3D turntable.
 */
export function buildWeaponRig(
  wId: WeaponId,
  mats: WeaponMaterialBundle,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): WeaponRig {
  const def = WEAPONS[wId];
  const energyCol = new THREE.Color(def.hex).lerp(new THREE.Color(0xcbd5e1), 0.18);
  const energyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: energyCol,
      emissive: energyCol,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.25,
    })
  );
  const boreVoidMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x050608,
    })
  );
  const energyMats = [energyMat];
  const wg = new THREE.Group();

  const addBolts = (positions: Array<[number, number, number]>) => {
    const boltGeo = trackGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.0036, 8));
    boltGeo.rotateZ(Math.PI / 2);
    positions.forEach(([x, y, z]) => {
      const b = new THREE.Mesh(boltGeo, mats.fastenerSteel);
      b.position.set(x, y, z);
      wg.add(b);
    });
  };

  // =========================================================================
  // 1. SR-07 ARC RIFLE (Primary Modular Assault Rifle)
  // =========================================================================
  if (wId === 'pulse') {
    const upperGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.14, 0.008],
          [0.24, 0.008],
          [0.272, 0.036],
          [0.24, 0.056],
          [-0.13, 0.056],
          [-0.156, 0.034],
        ],
        0.044,
        0.0046,
        0.0046
      )
    );
    wg.add(new THREE.Mesh(upperGeo, mats.gunmetal));

    const lowerGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.08, -0.052],
          [0.08, -0.052],
          [0.146, -0.018],
          [0.146, 0.012],
          [-0.118, 0.012],
          [-0.118, -0.028],
        ],
        0.038,
        0.0036,
        0.0036
      )
    );
    wg.add(new THREE.Mesh(lowerGeo, mats.mattePolymer));

    const magwell = new THREE.Mesh(trackGeo(makeChamferedBlock(0.046, 0.012, 0.072, 0.002)), mats.darkAlloy);
    magwell.position.set(0, -0.052, -0.095);
    wg.add(magwell);

    [-1, 1].forEach((side) => {
      const plate = new THREE.Mesh(trackGeo(makeChamferedBlock(0.006, 0.025, 0.144, 0.0014)), mats.carbonFiber);
      plate.position.set(side * 0.025, 0.032, -0.048);
      wg.add(plate);

      const accent = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0052, 0.0076, 0.218, 0.0012)), mats.secondaryTrim);
      accent.position.set(side * 0.0245, 0.002, -0.04);
      wg.add(accent);
    });

    const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
      wg,
      0.0245,
      0.032,
      -0.012,
      mats.darkAlloy,
      mats.satinTitanium,
      trackGeo
    );

    const deflector = new THREE.Mesh(trackGeo(makeChamferedBlock(0.014, 0.016, 0.014, 0.002)), mats.gunmetal);
    deflector.position.set(0.027, 0.031, 0.035);
    deflector.rotation.y = 0.45;
    wg.add(deflector);

    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(trackGeo(makeChamferedBlock(0.005, 0.016, 0.006, 0.001)), mats.satinTitanium);
      fin.position.set(-0.026, 0.032, -0.046 + i * 0.02);
      wg.add(fin);
    }

    const shroudGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.41, -0.022],
          [-0.135, -0.022],
          [-0.135, 0.048],
          [-0.386, 0.048],
          [-0.42, 0.022],
        ],
        0.039,
        0.0042,
        0.0042
      )
    );
    wg.add(new THREE.Mesh(shroudGeo, mats.gunmetal));

    const innerSleeve = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.018, 0.28, 14)), mats.carbonFiber);
    innerSleeve.rotation.x = Math.PI / 2;
    innerSleeve.position.set(0, 0.013, -0.28);
    wg.add(innerSleeve);

    [-1, 1].forEach((side) => {
      for (let i = 0; i < 5; i++) {
        const slot = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0055, 0.0085, 0.026, 0.0012)), mats.darkAlloy);
        slot.position.set(side * 0.0228, 0.013, -0.18 - i * 0.044);
        wg.add(slot);
      }
      addRecessedEnergySlot(wg, side as -1 | 1, 0.0235, 0.034, -0.278, 0.19, mats.darkAlloy, energyMat, trackGeo);
    });

    addTacticalLaserModule(wg, 0.032, 0.022, -0.32, mats.darkAlloy, mats.satinTitanium, energyMat, trackGeo);

    const afg = new THREE.Mesh(trackGeo(makeChamferedBlock(0.026, 0.038, 0.068, 0.003)), mats.rubberPad);
    afg.position.set(0, -0.04, -0.255);
    afg.rotation.x = 0.28;
    wg.add(afg);

    const conduitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.023, 0.006, -0.08),
      new THREE.Vector3(-0.033, -0.016, -0.14),
      new THREE.Vector3(-0.031, -0.012, -0.21),
      new THREE.Vector3(-0.022, 0.008, -0.25),
    ]);
    wg.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(conduitCurve, 14, 0.0042, 8, false)), mats.darkAlloy));

    const barrelPts = [
      new THREE.Vector2(0.009, 0),
      new THREE.Vector2(0.0125, 0),
      new THREE.Vector2(0.0125, 0.08),
      new THREE.Vector2(0.0105, 0.088),
      new THREE.Vector2(0.0105, 0.14),
      new THREE.Vector2(0.0155, 0.146),
      new THREE.Vector2(0.0155, 0.195),
      new THREE.Vector2(0.012, 0.2),
      new THREE.Vector2(0.0075, 0.2),
    ];
    const barrelGeo = ensureTangents(trackGeo(new THREE.LatheGeometry(barrelPts, 18)));
    barrelGeo.rotateX(-Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, mats.satinTitanium);
    barrel.position.set(0, 0.02, -0.39);
    wg.add(barrel);

    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(trackGeo(makeChamferedBlock(0.034, 0.012, 0.009, 0.0014)), mats.darkAlloy);
      ring.position.set(0, 0.02, -0.545 - i * 0.022);
      wg.add(ring);
    }
    const bore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0066, 0.0066, 0.015, 12)), boreVoidMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.02, -0.588);
    wg.add(bore);

    addSculptedPistolGrip(wg, -0.095, 0.056, mats.mattePolymer, mats.darkAlloy, trackGeo);
    addTriggerAssembly(wg, -0.073, 0.008, mats.darkAlloy, mats.satinTitanium, trackGeo);
    addReceiverControls(wg, 0.022, -0.016, 0.052, -0.024, -0.048, 0.022, 0.118, mats.darkAlloy, mats.satinTitanium, trackGeo);

    const magGroup = new THREE.Group();
    const magRestPos = new THREE.Vector3(0, -0.096, -0.098);
    magGroup.position.copy(magRestPos);
    const magBody = new THREE.Mesh(trackGeo(makeChamferedBlock(0.028, 0.118, 0.055, 0.0024)), mats.mattePolymer);
    magBody.rotation.x = -0.14;
    magGroup.add(magBody);
    const magCap = new THREE.Mesh(trackGeo(makeChamferedBlock(0.033, 0.016, 0.06, 0.002)), mats.darkAlloy);
    magCap.position.set(0, -0.058, 0.008);
    magCap.rotation.x = -0.14;
    magGroup.add(magCap);
    [-1, 1].forEach((side) => {
      const frame = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0032, 0.062, 0.022, 0.0008)), mats.darkAlloy);
      frame.position.set(side * 0.0136, -0.004, 0);
      frame.rotation.x = -0.14;
      magGroup.add(frame);
      const cellWindow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0022, 0.052, 0.013)), energyMat);
      cellWindow.position.set(side * 0.0148, -0.004, 0);
      cellWindow.rotation.x = -0.14;
      magGroup.add(cellWindow);
    });
    wg.add(magGroup);

    const stockTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0185, 0.0185, 0.24, 14)), mats.darkAlloy);
    stockTube.rotation.x = Math.PI / 2;
    stockTube.position.set(0, 0.022, 0.24);
    wg.add(stockTube);

    const cheekRiser = new THREE.Mesh(trackGeo(makeChamferedBlock(0.038, 0.024, 0.15, 0.003)), mats.secondaryTrim);
    cheekRiser.position.set(0, 0.044, 0.21);
    wg.add(cheekRiser);

    const stockPad = new THREE.Mesh(trackGeo(makeChamferedBlock(0.036, 0.088, 0.018, 0.003)), mats.rubberPad);
    stockPad.position.set(0, 0.012, 0.345);
    stockPad.userData.isTrailingAnchor = true;
    wg.add(stockPad);

    const chargingHandle = new THREE.Group();
    const chStem = new THREE.Mesh(trackGeo(makeChamferedBlock(0.022, 0.0095, 0.028, 0.0014)), mats.satinTitanium);
    const chKnob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0078, 0.0078, 0.022, 12)), mats.rubberPad);
    chKnob.rotation.z = Math.PI / 2;
    chKnob.position.set(-0.016, 0, 0);
    chargingHandle.add(chStem, chKnob);
    const chargingRestZ = -0.055;
    chargingHandle.position.set(-0.03, 0.032, chargingRestZ);
    wg.add(chargingHandle);

    const railBase = new THREE.Mesh(trackGeo(makeChamferedBlock(0.026, 0.007, 0.49, 0.0012)), mats.darkAlloy);
    railBase.position.set(0, 0.058, -0.14);
    wg.add(railBase);
    addPicatinnyRail(wg, 0.1, -0.37, 0.063, 0.027, mats.darkAlloy, trackGeo);

    const opticBase = new THREE.Mesh(trackGeo(makeChamferedBlock(0.038, 0.014, 0.072, 0.002)), mats.darkAlloy);
    opticBase.position.set(0, 0.071, 0.015);
    wg.add(opticBase);
    const opticArch = new THREE.Mesh(trackGeo(makeOpticHoodArch(0.023, 0.0175, 0.076, 0.118, 0.054, 0.0018)), mats.gunmetal);
    opticArch.position.set(0, 0, 0.015);
    wg.add(opticArch);
    const opticDial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0058, 0.0058, 0.008, 12)), mats.satinTitanium);
    opticDial.rotation.z = Math.PI / 2;
    opticDial.position.set(0.025, 0.088, 0.015);
    wg.add(opticDial);
    const lens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.034, 0.032)), mats.opticGlass);
    lens.position.set(0, 0.095, -0.004);
    lens.renderOrder = 3;
    wg.add(lens);
    const reticle = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.022, 0.022)), mats.reticleMat);
    reticle.position.set(0, 0.095, 0.001);
    reticle.renderOrder = 4;
    wg.add(reticle);

    const ammoSegments = addRearAmmoGauge(wg, 0.048, 0.125, def.hex, mats.darkAlloy, trackGeo, trackMat);

    const frontPost = new THREE.Mesh(trackGeo(makeChamferedBlock(0.006, 0.024, 0.014, 0.001)), mats.satinTitanium);
    frontPost.position.set(0, 0.072, -0.355);
    wg.add(frontPost);

    addBolts([
      [0.0255, 0.04, 0.05],
      [-0.0255, 0.04, 0.05],
      [0.0255, -0.01, -0.06],
      [-0.0255, -0.01, -0.06],
      [0.024, 0.022, -0.2],
      [-0.024, 0.022, -0.2],
    ]);

    return {
      weaponId: wId,
      group: wg,
      magGroup,
      magRestPos,
      chargingHandle,
      chargingRestZ,
      boltCarrier,
      boltRestZ,
      muzzleLocalPos: new THREE.Vector3(0, 0.022, -0.605),
      leftHandGripPos: new THREE.Vector3(-0.024, -0.034, -0.245),
      leftHandGripRot: new THREE.Euler(0.18, 0.34, 0.42),
      rightHandGripPos: new THREE.Vector3(0.022, -0.082, 0.082),
      rightHandGripRot: new THREE.Euler(0.28, -0.05, -0.13),
      energyMats,
      ammoSegments,
      opticHeightY: 0.095,
      showcaseScale: 1.75,
    };
  }

  // =========================================================================
  // 2. DESERT EAGLE .50 (Heavy Magnum Pistol with Reciprocating Slide)
  // =========================================================================
  if (wId === 'desert_eagle') {
    // Machined heavy alloy frame & underbarrel Picatinny dustcover
    const frameGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.215, -0.012],
          [0.072, -0.012],
          [0.094, 0.008],
          [0.064, 0.018],
          [-0.195, 0.018],
          [-0.222, 0.002],
        ],
        0.034,
        0.0032,
        0.0032
      )
    );
    wg.add(new THREE.Mesh(frameGeo, mats.gunmetal));

    // Fixed triangular gas-operated barrel spine (visible forward of open reciprocating slide)
    const barrelProfile = trackGeo(
      makeBeveledProfile(
        [
          [-0.23, 0.016],
          [-0.08, 0.016],
          [-0.08, 0.044],
          [-0.225, 0.044],
        ],
        0.028,
        0.0038,
        0.0038
      )
    );
    wg.add(new THREE.Mesh(barrelProfile, mats.satinTitanium));

    // Integrated muzzle brake compensator with twin vertical gas vents
    const compBlock = new THREE.Mesh(trackGeo(makeChamferedBlock(0.032, 0.042, 0.048, 0.0026)), mats.darkAlloy);
    compBlock.position.set(0, 0.022, -0.246);
    wg.add(compBlock);
    [-0.01, 0.012].forEach((pz) => {
      const port = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.014, 0.01)), mats.rubberPad);
      port.position.set(0, 0.042, -0.244 + pz);
      wg.add(port);
    });
    const muzzleRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0095, 0.0105, 0.016, 16)), mats.satinTitanium);
    muzzleRing.rotation.x = Math.PI / 2;
    muzzleRing.position.set(0, 0.029, -0.272);
    wg.add(muzzleRing);
    const deagleBore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0064, 0.0064, 0.006, 12)), boreVoidMat);
    deagleBore.rotation.x = Math.PI / 2;
    deagleBore.position.set(0, 0.029, -0.279);
    wg.add(deagleBore);

    // Underbarrel accessory rail
    addPicatinnyRail(wg, -0.09, -0.20, -0.016, 0.024, mats.darkAlloy, trackGeo);

    // Full Reciprocating Machined Slide Group (moves back crisply on every shot!)
    const slideGroup = new THREE.Group();
    const slideRestZ = 0;
    const slideMain = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.09, 0.016],
            [0.085, 0.016],
            [0.082, 0.049],
            [-0.086, 0.049],
            [-0.096, 0.034],
          ],
          0.037,
          0.0036,
          0.0036
        )
      ),
      mats.gunmetal
    );
    slideGroup.add(slideMain);

    // Milled rear cocking serrations on both flanks of the slide
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 6; i++) {
        const ser = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0032, 0.022, 0.0045, 0.0008)), mats.darkAlloy);
        ser.position.set(side * 0.0195, 0.033, 0.024 + i * 0.009);
        ser.rotation.x = 0.16;
        slideGroup.add(ser);
      }
      addRecessedEnergySlot(slideGroup, side as -1 | 1, 0.0198, 0.028, -0.04, 0.068, mats.darkAlloy, energyMat, trackGeo);
    });

    // Slide top rib + combat rear iron notch + bright orange front fiber sight
    const topRib = new THREE.Mesh(trackGeo(makeChamferedBlock(0.022, 0.006, 0.165, 0.0014)), mats.secondaryTrim);
    topRib.position.set(0, 0.052, -0.002);
    slideGroup.add(topRib);

    [-0.0075, 0.0075].forEach((rx) => {
      const rearBlade = new THREE.Mesh(trackGeo(makeChamferedBlock(0.006, 0.011, 0.013, 0.001)), mats.darkAlloy);
      rearBlade.position.set(rx, 0.059, 0.066);
      slideGroup.add(rearBlade);
      const dot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0026, 0.0026, 0.002)), energyMat);
      dot.position.set(rx, 0.061, 0.072);
      slideGroup.add(dot);
    });

    wg.add(slideGroup);

    const frontBlade = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0052, 0.012, 0.016, 0.001)), mats.darkAlloy);
    frontBlade.position.set(0, 0.052, -0.214);
    wg.add(frontBlade);
    const frontFiber = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.003, 0.0035, 0.01)), energyMat);
    frontFiber.position.set(0, 0.058, -0.214);
    wg.add(frontFiber);

    // Hammer & ambidextrous thumb safety mounted on slide rear
    const hammer = new THREE.Mesh(trackGeo(makeChamferedBlock(0.008, 0.015, 0.016, 0.0016)), mats.satinTitanium);
    hammer.position.set(0, 0.024, 0.094);
    hammer.rotation.x = -0.35;
    wg.add(hammer);

    // Right-side ejection port + visible brass/titanium breech face
    const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
      wg,
      0.0185,
      0.036,
      -0.025,
      mats.darkAlloy,
      mats.satinTitanium,
      trackGeo
    );

    // Heavy wide Magnum polymer grip with wrap-around palm swell + checkered side panels
    const gripProfile = trackGeo(
      makeBeveledProfile(
        [
          [-0.018, 0.016],
          [0.054, 0.016],
          [0.074, -0.022],
          [0.088, -0.104],
          [0.034, -0.112],
          [0.012, -0.044],
          [-0.01, -0.012],
        ],
        0.032,
        0.0046,
        0.0046
      )
    );
    wg.add(new THREE.Mesh(gripProfile, mats.mattePolymer));

    [-1, 1].forEach((side) => {
      const panel = new THREE.Mesh(trackGeo(makeChamferedBlock(0.005, 0.072, 0.042, 0.0018)), mats.rubberPad);
      panel.position.set(side * 0.0175, -0.052, 0.046);
      panel.rotation.x = -0.32;
      wg.add(panel);
    });

    addTriggerAssembly(wg, -0.034, -0.032, mats.darkAlloy, mats.satinTitanium, trackGeo);
    addReceiverControls(wg, 0.018, 0.004, 0.042, -0.012, 0.012, -0.108, 0.068, mats.darkAlloy, mats.satinTitanium, trackGeo);

    // Slide-seated charging handle proxy (hidden inside top slide rib so slide & bolt move smoothly)
    const chargingHandle = new THREE.Group();
    const chargingRestZ = -0.01;
    chargingHandle.position.set(0, 0.032, chargingRestZ);
    wg.add(chargingHandle);

    // Drop-free heavy steel .50 AE magazine sliding cleanly up inside the pistol grip
    const magGroup = new THREE.Group();
    const magRestPos = new THREE.Vector3(0, -0.065, 0.048);
    magGroup.position.copy(magRestPos);
    const magBody = new THREE.Mesh(trackGeo(makeChamferedBlock(0.021, 0.095, 0.038, 0.0018)), mats.satinTitanium);
    magBody.rotation.x = -0.34;
    magGroup.add(magBody);
    const magBase = new THREE.Mesh(trackGeo(makeChamferedBlock(0.034, 0.014, 0.052, 0.0022)), mats.darkAlloy);
    magBase.position.set(0, -0.048, 0.016);
    magBase.rotation.x = -0.34;
    magGroup.add(magBase);
    wg.add(magGroup);

    const ammoSegments = addRearAmmoGauge(wg, 0.026, 0.089, def.hex, mats.darkAlloy, trackGeo, trackMat);

    addBolts([
      [0.019, 0.005, -0.04],
      [-0.019, 0.005, -0.04],
      [0.019, -0.05, 0.046],
      [-0.019, -0.05, 0.046],
    ]);

    return {
      weaponId: wId,
      group: wg,
      magGroup,
      magRestPos,
      chargingHandle,
      chargingRestZ,
      boltCarrier,
      boltRestZ,
      slideGroup,
      slideRestZ,
      muzzleLocalPos: new THREE.Vector3(0, 0.029, -0.285),
      // Natural two-handed Weaver/isosceles pistol grip: right on grip, left cupped forward under dustcover
      leftHandGripPos: new THREE.Vector3(-0.024, -0.072, -0.016),
      leftHandGripRot: new THREE.Euler(0.32, 0.44, 0.56),
      rightHandGripPos: new THREE.Vector3(0.02, -0.064, 0.078),
      rightHandGripRot: new THREE.Euler(0.24, -0.04, -0.11),
      energyMats,
      ammoSegments,
      opticHeightY: 0.058,
      showcaseScale: 2.35,
    };
  }

  // =========================================================================
  // 3. WOODPECKER MK-II (Precision Marksman Rifle / DMR)
  // =========================================================================
  if (wId === 'woodpecker') {
    const upperGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.2, -0.014],
          [0.24, -0.014],
          [0.265, 0.028],
          [0.23, 0.05],
          [-0.2, 0.05],
        ],
        0.04,
        0.0042,
        0.0042
      )
    );
    wg.add(new THREE.Mesh(upperGeo, mats.gunmetal));

    const lowerChassis = new THREE.Mesh(trackGeo(makeChamferedBlock(0.036, 0.032, 0.34, 0.0026)), mats.mattePolymer);
    lowerChassis.position.set(0, -0.026, -0.01);
    wg.add(lowerChassis);

    // Ventilated extended DMR forend shroud
    const handguard = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.49, -0.024],
            [-0.19, -0.024],
            [-0.19, 0.044],
            [-0.46, 0.044],
            [-0.495, 0.02],
          ],
          0.037,
          0.0038,
          0.0038
        )
      ),
      mats.gunmetal
    );
    wg.add(handguard);

    [-1, 1].forEach((side) => {
      for (let i = 0; i < 6; i++) {
        const slot = new THREE.Mesh(trackGeo(makeChamferedBlock(0.0048, 0.009, 0.028, 0.001)), mats.darkAlloy);
        slot.position.set(side * 0.021, 0.011, -0.22 - i * 0.043);
        wg.add(slot);
      }
      addRecessedEnergySlot(wg, side as -1 | 1, 0.022, 0.03, -0.34, 0.24, mats.darkAlloy, energyMat, trackGeo);
    });

    // Fluted long marksman barrel + tank brake
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.0125, 0.54, 16)), mats.satinTitanium);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.018, -0.49);
    wg.add(barrel);

    const brake = new THREE.Mesh(trackGeo(makeChamferedBlock(0.032, 0.024, 0.068, 0.0024)), mats.darkAlloy);
    brake.position.set(0, 0.018, -0.76);
    wg.add(brake);
    const wdpkrBore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0058, 0.0058, 0.006, 12)), boreVoidMat);
    wdpkrBore.rotation.x = Math.PI / 2;
    wdpkrBore.position.set(0, 0.018, -0.793);
    wg.add(wdpkrBore);

    const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
      wg,
      0.022,
      0.028,
      -0.015,
      mats.darkAlloy,
      mats.satinTitanium,
      trackGeo
    );

    // Precision marksman skeleton buttstock + thumbwheel + adjustable cheek riser
    const stockLower = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [0.22, -0.056],
            [0.45, -0.068],
            [0.45, 0.036],
            [0.22, 0.038],
          ],
          0.034,
          0.0038,
          0.0038
        )
      ),
      mats.mattePolymer
    );
    wg.add(stockLower);

    const cheekRiser = new THREE.Mesh(trackGeo(makeChamferedBlock(0.038, 0.026, 0.165, 0.003)), mats.secondaryTrim);
    cheekRiser.position.set(0, 0.044, 0.34);
    wg.add(cheekRiser);

    const buttPad = new THREE.Mesh(trackGeo(makeChamferedBlock(0.038, 0.104, 0.02, 0.0032)), mats.rubberPad);
    buttPad.position.set(0, -0.012, 0.455);
    buttPad.userData.isTrailingAnchor = true;
    wg.add(buttPad);

    addSculptedPistolGrip(wg, -0.092, 0.065, mats.mattePolymer, mats.darkAlloy, trackGeo);
    addTriggerAssembly(wg, -0.07, 0.015, mats.darkAlloy, mats.satinTitanium, trackGeo);
    addReceiverControls(wg, 0.02, -0.014, 0.055, -0.024, -0.05, 0.02, 0.22, mats.darkAlloy, mats.satinTitanium, trackGeo);

    // Cantilever DMR 1-6x ACOG-style variable optic + turrets + backup side iron
    addPicatinnyRail(wg, 0.16, -0.44, 0.054, 0.025, mats.darkAlloy, trackGeo);
    const scopeMount = new THREE.Mesh(trackGeo(makeChamferedBlock(0.034, 0.022, 0.115, 0.002)), mats.secondaryTrim);
    scopeMount.position.set(0, 0.066, -0.01);
    wg.add(scopeMount);

    const scopePts = [
      new THREE.Vector2(0.015, 0),
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.02, 0.055),
      new THREE.Vector2(0.0145, 0.072),
      new THREE.Vector2(0.0145, 0.145),
      new THREE.Vector2(0.021, 0.168),
      new THREE.Vector2(0.021, 0.215),
      new THREE.Vector2(0.018, 0.215),
    ];
    const scopeGeo = ensureTangents(trackGeo(new THREE.LatheGeometry(scopePts, 18)));
    scopeGeo.rotateX(-Math.PI / 2);
    const scope = new THREE.Mesh(scopeGeo, mats.darkAlloy);
    scope.position.set(0, 0.094, 0.072);
    wg.add(scope);

    const topTurret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.018, 12)), mats.satinTitanium);
    topTurret.position.set(0, 0.112, -0.02);
    wg.add(topTurret);

    const scopeLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.016, 16)), mats.opticGlass);
    scopeLens.position.set(0, 0.094, 0.074);
    scopeLens.renderOrder = 3;
    wg.add(scopeLens);

    const reticle = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.017, 0.017)), mats.reticleMat);
    reticle.position.set(0, 0.094, 0.076);
    reticle.renderOrder = 4;
    wg.add(reticle);

    // 10-round steel DMR box mag
    const magGroup = new THREE.Group();
    const magRestPos = new THREE.Vector3(0, -0.088, -0.092);
    magGroup.position.copy(magRestPos);
    const magBody = new THREE.Mesh(trackGeo(makeChamferedBlock(0.026, 0.105, 0.062, 0.002)), mats.darkAlloy);
    magBody.rotation.x = -0.1;
    magGroup.add(magBody);
    const magBase = new THREE.Mesh(trackGeo(makeChamferedBlock(0.031, 0.014, 0.068, 0.0018)), mats.secondaryTrim);
    magBase.position.set(0, -0.052, 0.006);
    magBase.rotation.x = -0.1;
    magGroup.add(magBase);
    wg.add(magGroup);

    const chargingHandle = new THREE.Group();
    const chStem = new THREE.Mesh(trackGeo(makeChamferedBlock(0.022, 0.009, 0.024, 0.0012)), mats.satinTitanium);
    chargingHandle.add(chStem);
    const chargingRestZ = -0.04;
    chargingHandle.position.set(-0.028, 0.028, chargingRestZ);
    wg.add(chargingHandle);

    const ammoSegments = addRearAmmoGauge(wg, 0.042, 0.21, def.hex, mats.darkAlloy, trackGeo, trackMat);

    addBolts([
      [0.022, 0.034, 0.04],
      [-0.022, 0.034, 0.04],
      [0.022, -0.015, -0.16],
      [-0.022, -0.015, -0.16],
    ]);

    return {
      weaponId: wId,
      group: wg,
      magGroup,
      magRestPos,
      chargingHandle,
      chargingRestZ,
      boltCarrier,
      boltRestZ,
      muzzleLocalPos: new THREE.Vector3(0, 0.018, -0.795),
      leftHandGripPos: new THREE.Vector3(-0.023, -0.036, -0.285),
      leftHandGripRot: new THREE.Euler(0.16, 0.36, 0.44),
      rightHandGripPos: new THREE.Vector3(0.021, -0.08, 0.092),
      rightHandGripRot: new THREE.Euler(0.28, -0.05, -0.13),
      energyMats,
      ammoSegments,
      opticHeightY: 0.094,
      showcaseScale: 1.5,
    };
  }

  // =========================================================================
  // 4. UMP-45 TACTICAL (Compact Polymer SMG with Folding Stock & VFG)
  // =========================================================================
  if (wId === 'ump') {
    // Classic chunky beveled UMP upper polymer receiver + vented cocking tube
    const upperGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.25, -0.008],
          [0.145, -0.008],
          [0.165, 0.038],
          [0.14, 0.056],
          [-0.235, 0.056],
          [-0.26, 0.024],
        ],
        0.046,
        0.0044,
        0.0044
      )
    );
    wg.add(new THREE.Mesh(upperGeo, mats.gunmetal));

    // Lower trigger housing & molded magwell collar
    const lowerGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.14, -0.048],
          [0.11, -0.048],
          [0.13, -0.008],
          [-0.14, -0.008],
        ],
        0.04,
        0.0034,
        0.0034
      )
    );
    wg.add(new THREE.Mesh(lowerGeo, mats.mattePolymer));

    // Molded forward handguard ventilation slots & side rails
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 3; i++) {
        const vent = new THREE.Mesh(trackGeo(makeChamferedBlock(0.005, 0.011, 0.026, 0.001)), mats.darkAlloy);
        vent.position.set(side * 0.024, 0.026, -0.145 - i * 0.036);
        wg.add(vent);
      }
      const sideRail = new THREE.Mesh(trackGeo(makeChamferedBlock(0.006, 0.012, 0.11, 0.0012)), mats.darkAlloy);
      sideRail.position.set(side * 0.025, 0.006, -0.19);
      wg.add(sideRail);
    });

    // Threaded .45 ACP stubby barrel & 3-lug flash hider
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.15, 16)), mats.satinTitanium);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.014, -0.31);
    wg.add(barrel);

    const lugHider = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0145, 0.0145, 0.036, 14)), mats.darkAlloy);
    lugHider.rotation.x = Math.PI / 2;
    lugHider.position.set(0, 0.014, -0.375);
    wg.add(lugHider);
    const umpBore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0062, 0.0062, 0.006, 12)), boreVoidMat);
    umpBore.rotation.x = Math.PI / 2;
    umpBore.position.set(0, 0.014, -0.392);
    wg.add(umpBore);

    const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
      wg,
      0.0248,
      0.026,
      -0.025,
      mats.darkAlloy,
      mats.satinTitanium,
      trackGeo
    );

    // Side-folding UMP skeleton polymer stock + rubber buttpad
    const hinge = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.054, 12)), mats.darkAlloy);
    hinge.position.set(0.02, 0.016, 0.16);
    wg.add(hinge);

    const strutTop = new THREE.Mesh(trackGeo(makeChamferedBlock(0.016, 0.016, 0.195, 0.002)), mats.secondaryTrim);
    strutTop.position.set(0, 0.034, 0.258);
    wg.add(strutTop);
    const strutBot = new THREE.Mesh(trackGeo(makeChamferedBlock(0.016, 0.014, 0.198, 0.002)), mats.secondaryTrim);
    strutBot.position.set(0, -0.008, 0.258);
    strutBot.rotation.x = -0.14;
    wg.add(strutBot);
    const butt = new THREE.Mesh(trackGeo(makeChamferedBlock(0.034, 0.092, 0.018, 0.003)), mats.rubberPad);
    butt.position.set(0, 0.008, 0.358);
    butt.userData.isTrailingAnchor = true;
    wg.add(butt);

    addSculptedPistolGrip(wg, -0.088, 0.056, mats.mattePolymer, mats.darkAlloy, trackGeo);
    addTriggerAssembly(wg, -0.066, 0.008, mats.darkAlloy, mats.satinTitanium, trackGeo);
    addReceiverControls(wg, 0.022, -0.018, 0.048, -0.03, -0.056, 0.02, 0.14, mats.darkAlloy, mats.satinTitanium, trackGeo);

    // Classic long UMP-45 stick magazine (with witness window & floorplate)
    const magGroup = new THREE.Group();
    const magRestPos = new THREE.Vector3(0, -0.125, -0.096);
    magGroup.position.copy(magRestPos);
    const magBody = new THREE.Mesh(trackGeo(makeChamferedBlock(0.025, 0.185, 0.042, 0.002)), mats.mattePolymer);
    magBody.rotation.x = -0.14;
    magGroup.add(magBody);
    const magPad = new THREE.Mesh(trackGeo(makeChamferedBlock(0.029, 0.014, 0.048, 0.0018)), mats.darkAlloy);
    magPad.position.set(0, -0.092, 0.013);
    magPad.rotation.x = -0.14;
    magGroup.add(magPad);
    [-1, 1].forEach((side) => {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0022, 0.09, 0.008)), energyMat);
      strip.position.set(side * 0.0128, -0.008, 0);
      strip.rotation.x = -0.14;
      magGroup.add(strip);
    });
    wg.add(magGroup);

    // Chunky Vertical Foregrip (VFG)
    const vfgCollar = new THREE.Mesh(trackGeo(makeChamferedBlock(0.028, 0.012, 0.032, 0.0018)), mats.darkAlloy);
    vfgCollar.position.set(0, -0.018, -0.205);
    wg.add(vfgCollar);
    const vfg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.0165, 0.074, 14)), mats.rubberPad);
    vfg.position.set(0, -0.055, -0.205);
    wg.add(vfg);

    // Top Picatinny rail + armored reflex micro red-dot
    addPicatinnyRail(wg, 0.11, -0.22, 0.06, 0.026, mats.darkAlloy, trackGeo);
    const dotBase = new THREE.Mesh(trackGeo(makeChamferedBlock(0.032, 0.016, 0.046, 0.0018)), mats.darkAlloy);
    dotBase.position.set(0, 0.072, -0.02);
    wg.add(dotBase);
    const dotArch = new THREE.Mesh(trackGeo(makeOpticHoodArch(0.018, 0.0135, 0.078, 0.114, 0.038, 0.0015)), mats.gunmetal);
    dotArch.position.set(0, 0, -0.02);
    wg.add(dotArch);
    const dotLens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.025, 0.024)), mats.opticGlass);
    dotLens.position.set(0, 0.095, -0.022);
    dotLens.renderOrder = 3;
    wg.add(dotLens);
    const reticle = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.018, 0.018)), mats.reticleMat);
    reticle.position.set(0, 0.095, -0.017);
    reticle.renderOrder = 4;
    wg.add(reticle);

    // Forward left-hand HK-slap charging handle inside shroud track
    const chargingHandle = new THREE.Group();
    const chStem = new THREE.Mesh(trackGeo(makeChamferedBlock(0.022, 0.0095, 0.02, 0.0014)), mats.satinTitanium);
    const chKnob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.018, 12)), mats.rubberPad);
    chKnob.rotation.z = Math.PI / 2;
    chKnob.position.set(-0.015, 0, 0);
    chargingHandle.add(chStem, chKnob);
    const chargingRestZ = -0.175;
    chargingHandle.position.set(-0.032, 0.038, chargingRestZ);
    wg.add(chargingHandle);

    const ammoSegments = addRearAmmoGauge(wg, 0.046, 0.145, def.hex, mats.darkAlloy, trackGeo, trackMat);

    addBolts([
      [0.025, 0.038, 0.04],
      [-0.025, 0.038, 0.04],
      [0.025, -0.012, -0.12],
      [-0.025, -0.012, -0.12],
    ]);

    return {
      weaponId: wId,
      group: wg,
      magGroup,
      magRestPos,
      chargingHandle,
      chargingRestZ,
      boltCarrier,
      boltRestZ,
      muzzleLocalPos: new THREE.Vector3(0, 0.014, -0.405),
      leftHandGripPos: new THREE.Vector3(-0.02, -0.06, -0.205),
      leftHandGripRot: new THREE.Euler(0.22, 0.26, 0.34),
      rightHandGripPos: new THREE.Vector3(0.022, -0.078, 0.082),
      rightHandGripRot: new THREE.Euler(0.26, -0.04, -0.12),
      energyMats,
      ammoSegments,
      opticHeightY: 0.095,
      showcaseScale: 1.85,
    };
  }

  // =========================================================================
  // 5. M40A5 SNIPER (Bolt-Action Sniper Rifle with Functional Bolt Cycle)
  // =========================================================================
  // Sculpted tactical fiberglass McMillan-style stock + adjustable cheekpiece
  const sniperStockGeo = trackGeo(
    makeBeveledProfile(
      [
        [-0.39, -0.014],
        [-0.04, -0.022],
        [0.055, -0.024],
        [0.105, -0.078], // angled rifle wrist
        [0.155, -0.074],
        [0.195, -0.022],
        [0.44, -0.058], // lower butt hook
        [0.44, 0.032],
        [0.195, 0.034],
        [0.11, 0.014],
        [-0.38, 0.016],
      ],
      0.04,
      0.0048,
      0.0048
    )
  );
  wg.add(new THREE.Mesh(sniperStockGeo, mats.gunmetal));

  // Adjustable raised cheek-piece saddle + buttpad
  const sniperCheek = new THREE.Mesh(trackGeo(makeChamferedBlock(0.042, 0.028, 0.16, 0.0032)), mats.rubberPad);
  sniperCheek.position.set(0, 0.04, 0.31);
  wg.add(sniperCheek);

  const sniperButt = new THREE.Mesh(trackGeo(makeChamferedBlock(0.038, 0.094, 0.02, 0.003)), mats.rubberPad);
  sniperButt.position.set(0, -0.012, 0.445);
  sniperButt.userData.isTrailingAnchor = true;
  wg.add(sniperButt);

  // Heavy cylindrical Remington-700-style steel receiver action + ejection opening
  const actionTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.25, 18)), mats.darkAlloy);
  actionTube.rotation.x = Math.PI / 2;
  actionTube.position.set(0, 0.032, -0.01);
  wg.add(actionTube);

  const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
    wg,
    0.0215,
    0.034,
    0.005,
    mats.darkAlloy,
    mats.satinTitanium,
    trackGeo
  );

  // Functional Articulated Sniper Bolt Handle Pivot (rotates UP then pulls BACK!)
  const boltHandlePivot = new THREE.Group();
  const boltHandleRestZ = 0.072;
  boltHandlePivot.position.set(0.019, 0.034, boltHandleRestZ);
  const boltArm = new THREE.Mesh(trackGeo(makeChamferedBlock(0.032, 0.0085, 0.011, 0.0014)), mats.satinTitanium);
  boltArm.position.set(0.014, -0.006, 0.004);
  boltArm.rotation.z = -0.45;
  const boltKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0115, 14, 12)), mats.darkAlloy);
  boltKnob.scale.set(1.15, 0.92, 0.92);
  boltKnob.position.set(0.032, -0.016, 0.006);
  boltHandlePivot.add(boltArm, boltKnob);
  wg.add(boltHandlePivot);

  // Heavy free-floating fluted match barrel + multi-chamber SureFire sniper brake
  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0125, 0.016, 0.64, 18)), mats.satinTitanium);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.032, -0.455);
  wg.add(barrel);

  const brake = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0165, 0.0165, 0.075, 16)), mats.darkAlloy);
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0.032, -0.79);
  wg.add(brake);
  const m40Bore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 12)), boreVoidMat);
  m40Bore.rotation.x = Math.PI / 2;
  m40Bore.position.set(0, 0.032, -0.826);
  wg.add(m40Bore);

  // Forend sling bipod stud + subtle chassis energy indicator
  const bipodBlock = new THREE.Mesh(trackGeo(makeChamferedBlock(0.028, 0.016, 0.068, 0.002)), mats.darkAlloy);
  bipodBlock.position.set(0, -0.024, -0.35);
  wg.add(bipodBlock);
  [-1, 1].forEach((side) => {
    addRecessedEnergySlot(wg, side as -1 | 1, 0.0218, 0.004, -0.22, 0.16, mats.darkAlloy, energyMat, trackGeo);
  });

  // High-power long-range sniper optic (scope rings, 42mm bell, tall turrets, crosshair reticle)
  addPicatinnyRail(wg, 0.11, -0.14, 0.056, 0.024, mats.darkAlloy, trackGeo);
  const sniperScopePts = [
    new THREE.Vector2(0.0165, 0),
    new THREE.Vector2(0.022, 0),
    new THREE.Vector2(0.022, 0.06),
    new THREE.Vector2(0.016, 0.078),
    new THREE.Vector2(0.016, 0.175),
    new THREE.Vector2(0.0265, 0.205),
    new THREE.Vector2(0.0265, 0.285),
    new THREE.Vector2(0.022, 0.285),
  ];
  const sniperScopeGeo = ensureTangents(trackGeo(new THREE.LatheGeometry(sniperScopePts, 20)));
  sniperScopeGeo.rotateX(-Math.PI / 2);
  const sniperScope = new THREE.Mesh(sniperScopeGeo, mats.darkAlloy);
  sniperScope.position.set(0, 0.098, 0.09);
  wg.add(sniperScope);

  [0.025, -0.075].forEach((rz) => {
    const ring = new THREE.Mesh(trackGeo(makeChamferedBlock(0.038, 0.042, 0.018, 0.002)), mats.secondaryTrim);
    ring.position.set(0, 0.077, rz);
    wg.add(ring);
  });

  const elevTurret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0115, 0.0115, 0.024, 14)), mats.satinTitanium);
  elevTurret.position.set(0, 0.122, -0.025);
  wg.add(elevTurret);
  const windTurret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.022, 14)), mats.satinTitanium);
  windTurret.rotation.z = Math.PI / 2;
  windTurret.position.set(0.025, 0.098, -0.025);
  wg.add(windTurret);

  const scopeLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0195, 18)), mats.opticGlass);
  scopeLens.position.set(0, 0.098, 0.092);
  scopeLens.renderOrder = 3;
  wg.add(scopeLens);
  const reticle = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.019, 0.019)), mats.reticleMat);
  reticle.position.set(0, 0.098, 0.094);
  reticle.renderOrder = 4;
  wg.add(reticle);

  addTriggerAssembly(wg, -0.046, 0.068, mats.darkAlloy, mats.satinTitanium, trackGeo);

  // 5-round steel detachable AICS box magazine
  const magGroup = new THREE.Group();
  const magRestPos = new THREE.Vector3(0, -0.046, -0.055);
  magGroup.position.copy(magRestPos);
  const magBody = new THREE.Mesh(trackGeo(makeChamferedBlock(0.024, 0.056, 0.068, 0.002)), mats.darkAlloy);
  magGroup.add(magBody);
  const magFloor = new THREE.Mesh(trackGeo(makeChamferedBlock(0.028, 0.01, 0.072, 0.0016)), mats.satinTitanium);
  magFloor.position.set(0, -0.028, 0);
  magGroup.add(magFloor);
  wg.add(magGroup);

  const chargingHandle = new THREE.Group();
  const chargingRestZ = 0.072;
  chargingHandle.position.set(0.019, 0.034, chargingRestZ);
  wg.add(chargingHandle);

  const ammoSegments = addRearAmmoGauge(wg, 0.044, 0.145, def.hex, mats.darkAlloy, trackGeo, trackMat);

  addBolts([
    [0.021, 0.018, 0.02],
    [-0.021, 0.018, 0.02],
    [0.021, -0.008, -0.14],
    [-0.021, -0.008, -0.14],
  ]);

  return {
    weaponId: wId,
    group: wg,
    magGroup,
    magRestPos,
    chargingHandle,
    chargingRestZ,
    boltCarrier,
    boltRestZ,
    boltHandlePivot,
    boltHandleRestZ,
    muzzleLocalPos: new THREE.Vector3(0, 0.032, -0.825),
    leftHandGripPos: new THREE.Vector3(-0.022, -0.022, -0.265),
    leftHandGripRot: new THREE.Euler(0.16, 0.38, 0.44),
    rightHandGripPos: new THREE.Vector3(0.022, -0.068, 0.135),
    rightHandGripRot: new THREE.Euler(0.42, -0.05, -0.14),
    energyMats,
    ammoSegments,
    opticHeightY: 0.098,
    showcaseScale: 1.42,
  };
}
