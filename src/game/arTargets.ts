import * as THREE from 'three';
import { SKINS } from '../config.ts';
import type { AvatarId, SkinId, WeaponId, WeaponSkinId } from '../types.ts';
import { createNameplateTexture, drawNameplate } from './materials.ts';
import { createHumanoidVisuals } from './remoteAvatar.ts';

export type OpponentArchetype = 'robot' | 'avatar';

export type OpponentAnimState = 'idle' | 'move' | 'hit' | 'eliminate';

export interface ARTargetRig {
  root: THREE.Group;
  archetype: OpponentArchetype;
  hitMeshes: THREE.Mesh[];
  hitRadius: number;
  setTargetId: (id: string) => void;
  setLabel: (name: string, hpRatio: number) => void;
  setSkin: (skin: SkinId) => void;
  flashHit: (amount?: number) => void;
  triggerFire: () => void;
  triggerElimination: () => void;
  resetAlive: () => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  animate: (
    dt: number,
    time: number,
    options?: {
      moveSpeed?: number; // normalized 0..1
      strafeDir?: number; // -1..1
      windup?: number; // 0..1 attack charge
      eliminating?: boolean;
      elimProgress?: number; // 0..1
    }
  ) => void;
  dispose: () => void;
}

function createHitboxMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  part: 'head' | 'body',
  targetId: string
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.userData.part = part;
  m.userData.targetId = targetId;
  m.renderOrder = -1;
  return m;
}

/**
 * Human-proportioned virtual practice operative (`OFFLINE BOT`).
 * Replaces previous primitive robot models with realistic human anatomy (~1.70m–1.78m),
 * detailed face/eyes/hair, dark tactical apparel & ballistic plate carrier, actual 3D weapons,
 * cast shadows onto the AR ground plane, invisible proxy hitboxes, and full locomotion/hit/KO motion.
 */
export function createARTargetRig(
  name: string,
  skinId: SkinId,
  options?: {
    isRemotePlayer?: boolean;
    archetype?: OpponentArchetype;
    avatarId?: AvatarId;
    weapon?: WeaponId;
    weaponSkin?: WeaponSkinId;
    hairHex?: number;
    skinToneHex?: number;
    targetId?: string;
  }
): ARTargetRig {
  const archetype: OpponentArchetype = 'avatar';
  const skin = SKINS[skinId] || SKINS.amber;
  const initialId = options?.targetId || '';
  const avatarId: AvatarId = options?.avatarId ?? 'male_vanguard';
  const isFemale = avatarId === 'female_specter';
  const weapon: WeaponId = options?.weapon ?? 'pulse';

  const root = new THREE.Group();
  root.name = `practice_operative_${initialId || name}`;

  // `engine.ts` positions targets and calls `root.lookAt(0, y, 0)` (aiming +Z toward player).
  // `createHumanoidVisuals` faces -Z, so rotating `modelTurn` by PI aims the operative straight at the camera.
  const modelTurn = new THREE.Group();
  modelTurn.rotation.y = Math.PI;
  root.add(modelTurn);

  const visuals = createHumanoidVisuals({
    avatarId,
    skinId: skin.id,
    weapon,
    weaponSkin: options?.weaponSkin ?? 'black_steel',
    hairHex: options?.hairHex,
    skinToneHex: options?.skinToneHex,
    hitColorHex: 0xf97316,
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
    contactShadow,
    legScaleY,
  } = visuals;
  modelTurn.add(proceduralRoot);

  // Invisible raycast hitboxes attached to humanoid bodyPivot (moves with stance/bobbing)
  const hitGeos: THREE.BufferGeometry[] = [];
  const hitboxMat = new THREE.MeshBasicMaterial({
    visible: true,
    colorWrite: false,
    depthWrite: false,
  });

  const headGeo = new THREE.BoxGeometry(0.36, 0.38, 0.36);
  hitGeos.push(headGeo);
  const headHitbox = createHitboxMesh(headGeo, hitboxMat, 'head', initialId);
  headHitbox.position.set(0, isFemale ? 1.66 : 1.72, 0);
  bodyPivot.add(headHitbox);

  const bodyGeo = new THREE.BoxGeometry(0.66, 1.32, 0.48);
  hitGeos.push(bodyGeo);
  const bodyHitbox = createHitboxMesh(bodyGeo, hitboxMat, 'body', initialId);
  bodyHitbox.position.set(0, 0.78, 0);
  bodyPivot.add(bodyHitbox);

  const hitMeshes: THREE.Mesh[] = [headHitbox, bodyHitbox];

  // Unmistakable overhead role label: OFFLINE BOT (amber) vs ONLINE PLAYER (emerald)
  const roleTag = options?.isRemotePlayer ? 'ONLINE PLAYER' : 'OFFLINE BOT';
  const initialColorHex = skin.id === 'cobalt' ? '#38bdf8' : skin.primary;
  const nameTex = createNameplateTexture(name, initialColorHex, 1, roleTag, 1);
  const nameCanvas = nameTex.image as HTMLCanvasElement;
  const spriteMat = new THREE.SpriteMaterial({
    map: nameTex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(1.74, 0.45, 1);
  sprite.position.set(0, isFemale ? 2.06 : 2.14, 0);
  sprite.renderOrder = 10;
  root.add(sprite);

  let currentLabel = name;
  let currentSkinId: SkinId = skin.id;
  let currentColor = initialColorHex;
  let currentHpRatio = 1;
  let trailHpRatio = 1;
  let lastDrawnLabel = name;
  let lastDrawnHpPct = 100;
  let lastDrawnTrailPct = 100;
  let lastDrawnColor = initialColorHex;
  let hitFlash = 0;
  let hitRecoil = 0;
  let fireRecoil = 0;
  let muzzleTimer = 0;
  let spawnBlend = 1;
  let hitTwistDir = 1;

  const setTargetId = (id: string) => {
    headHitbox.userData.targetId = id;
    bodyHitbox.userData.targetId = id;
  };

  const redrawLabelIfNeeded = (force = false) => {
    const hpPct = Math.round(currentHpRatio * 100);
    const trPct = Math.round(trailHpRatio * 100);
    if (
      !force &&
      currentLabel === lastDrawnLabel &&
      hpPct === lastDrawnHpPct &&
      trPct === lastDrawnTrailPct &&
      currentColor === lastDrawnColor
    ) {
      return;
    }
    lastDrawnLabel = currentLabel;
    lastDrawnHpPct = hpPct;
    lastDrawnTrailPct = trPct;
    lastDrawnColor = currentColor;
    drawNameplate(nameCanvas, currentLabel, currentColor, currentHpRatio, roleTag, trailHpRatio);
    nameTex.needsUpdate = true;
  };

  const setLabel = (label: string, hpRatio: number) => {
    const clamped = Math.max(0, Math.min(1, hpRatio));
    if (clamped > trailHpRatio) {
      trailHpRatio = clamped;
    }
    currentLabel = label;
    currentHpRatio = clamped;
    redrawLabelIfNeeded();
  };

  const setSkin = (nextSkin: SkinId) => {
    if (nextSkin === currentSkinId) return;
    currentSkinId = nextSkin;
    const s = SKINS[nextSkin] || SKINS.amber;
    currentColor = s.id === 'cobalt' ? '#38bdf8' : s.primary;
    visuals.applySkin(s.id);
    redrawLabelIfNeeded(true);
  };

  const flashHit = (amount = 1) => {
    hitFlash = Math.min(1, hitFlash + amount);
    hitRecoil = Math.min(1, hitRecoil + amount);
    hitTwistDir = hitTwistDir * -1;
  };

  const triggerFire = () => {
    fireRecoil = 1.0;
    muzzleTimer = 0.08;
    muzzleFlashMat.opacity = 0.9;
    muzzleFlash.rotation.z = Math.random() * Math.PI;
  };

  const triggerElimination = () => {
    hitFlash = 1;
    hitRecoil = 1;
  };

  const resetAlive = () => {
    hitFlash = 0;
    hitRecoil = 0;
    fireRecoil = 0;
    muzzleTimer = 0;
    muzzleFlashMat.opacity = 0;
    spawnBlend = 0;
    currentHpRatio = 1;
    trailHpRatio = 1;
    bodyPivot.position.set(0, 0, 0);
    bodyPivot.rotation.set(0, 0, 0);
    proceduralRoot.scale.setScalar(0.92);
    headPivot.rotation.set(0, 0, 0);
    torsoPivot.rotation.set(0, 0, 0);
    leftLeg.hip.rotation.set(0, 0, 0);
    rightLeg.hip.rotation.set(0, 0, 0);
    leftLeg.knee.rotation.set(0, 0, 0);
    rightLeg.knee.rotation.set(0, 0, 0);
    visuals.setOpacity(0.25);
    visuals.setHitEmissive(0);
    contactShadow.visible = true;
    sprite.visible = true;
    redrawLabelIfNeeded(true);
  };

  const getMuzzleWorldPos = (out: THREE.Vector3) => {
    muzzlePoint.getWorldPosition(out);
    return out;
  };

  const animate: ARTargetRig['animate'] = (dt, time, opts) => {
    const moveSpeed = opts?.moveSpeed ?? 0;
    const strafeDir = opts?.strafeDir ?? 0;
    const windup = opts?.windup ?? 0;
    const eliminating = opts?.eliminating ?? false;
    const elimProgress = opts?.elimProgress ?? 0;

    if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt * 5.2);
    if (hitRecoil > 0) hitRecoil = Math.max(0, hitRecoil - dt * 6.0);
    if (fireRecoil > 0) fireRecoil = Math.max(0, fireRecoil - dt * 11.0);
    if (muzzleTimer > 0) {
      muzzleTimer = Math.max(0, muzzleTimer - dt);
      if (muzzleTimer <= 0) muzzleFlashMat.opacity = 0;
    }

    // Drain damage trail bar smoothly
    if (trailHpRatio > currentHpRatio) {
      trailHpRatio = Math.max(currentHpRatio, trailHpRatio - dt * 0.55);
      redrawLabelIfNeeded();
    }

    if (eliminating) {
      const p = THREE.MathUtils.clamp(elimProgress, 0, 1);
      const easeOut = 1 - Math.pow(1 - p, 2);
      bodyPivot.position.y = -easeOut * 0.48;
      bodyPivot.rotation.x = easeOut * 1.12;
      bodyPivot.rotation.y = hitTwistDir * easeOut * 0.32;
      bodyPivot.rotation.z = Math.sin(p * 12) * (1 - p) * 0.16;
      torsoPivot.rotation.x = easeOut * 0.25;
      headPivot.rotation.x = -easeOut * 0.45;
      rightArm.shoulder.rotation.x = 1.18 - easeOut * 0.9;
      leftArm.shoulder.rotation.x = 1.12 - easeOut * 0.85;

      const fade = Math.max(0, 1 - p * 1.12);
      visuals.setOpacity(fade);
      visuals.setHitEmissive(hitFlash * fade);
      contactShadow.visible = fade > 0.18;
      sprite.visible = fade > 0.22;
      return;
    }

    if (spawnBlend < 1) {
      spawnBlend = Math.min(1, spawnBlend + dt * 2.8);
      const ease = 1 - Math.pow(1 - spawnBlend, 3);
      proceduralRoot.scale.setScalar(THREE.MathUtils.lerp(0.92, 1, ease));
      visuals.setOpacity(0.25 + ease * 0.75);
    } else {
      proceduralRoot.scale.setScalar(1);
      visuals.setOpacity(1);
    }

    const strideFreq = 7.4;
    const stridePhase = time * strideFreq;
    const stride = Math.sin(stridePhase) * THREE.MathUtils.clamp(moveSpeed, 0, 1);
    const breathe = Math.sin(time * 2.1 + name.charCodeAt(0) * 0.3) * 0.012;
    const walkBob = Math.abs(stride) * 0.04;

    bodyPivot.position.y = walkBob;
    // Notice visuals face -Z inside rotated modelTurn: hit recoil leans toward +Z (+rotation.x)
    bodyPivot.rotation.x = hitRecoil * 0.22;
    bodyPivot.rotation.y = THREE.MathUtils.damp(bodyPivot.rotation.y, hitTwistDir * hitRecoil * 0.18, 12, dt);
    bodyPivot.rotation.z = THREE.MathUtils.damp(bodyPivot.rotation.z, strafeDir * 0.09, 8, dt);

    // Leg & knee walking/strafing cycle
    leftLeg.hip.rotation.x = stride * 0.54;
    leftLeg.knee.rotation.x = Math.max(0, -stride) * 0.6;
    rightLeg.hip.rotation.x = -stride * 0.54;
    rightLeg.knee.rotation.x = Math.max(0, stride) * 0.6;

    // Upper torso lean, tactical scan & hit flinch
    const flinchBack = hitRecoil * 0.2;
    torsoPivot.position.y = 1.01 * legScaleY + breathe;
    torsoPivot.rotation.x = flinchBack - moveSpeed * 0.05;
    headPivot.rotation.y = Math.sin(time * 1.35) * 0.14 * (1 - moveSpeed * 0.5);
    headPivot.rotation.x = -flinchBack * 0.45 + Math.sin(time * 2.0) * 0.025;

    // Natural two-handed tactical rifle stance + windup aim raise + recoil kick
    const recoilKick = fireRecoil * 0.14;
    const windupRaise = windup * 0.12;
    rightArm.shoulder.rotation.x = 1.18 + windupRaise + recoilKick;
    rightArm.elbow.rotation.x = 0.32 + recoilKick * 0.6;
    leftArm.shoulder.rotation.x = 1.12 + windupRaise * 0.8 + recoilKick * 0.7;
    gunPivot.position.z = -0.05 + fireRecoil * 0.055;

    visuals.setHitEmissive(hitFlash);
  };

  const dispose = () => {
    hitGeos.forEach((g) => g.dispose());
    hitboxMat.dispose();
    visuals.dispose();
    spriteMat.dispose();
    nameTex.dispose();
  };

  return {
    root,
    archetype,
    hitMeshes,
    hitRadius: 0.9,
    setTargetId,
    setLabel,
    setSkin,
    flashHit,
    triggerFire,
    triggerElimination,
    resetAlive,
    getMuzzleWorldPos,
    animate,
    dispose,
  };
}
