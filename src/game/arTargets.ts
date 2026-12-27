import * as THREE from 'three';
import { SKINS } from '../config.ts';
import type { SkinId } from '../types.ts';
import {
  createNameplateTexture,
  drawNameplate,
  getSharedOpponentMaps,
} from './materials.ts';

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
  triggerElimination: () => void;
  resetAlive: () => void;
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

function makeBeveledPlate(w: number, h: number, depth: number, bevel = 0.02): THREE.ExtrudeGeometry {
  const hw = w / 2;
  const hh = h / 2;
  const ch = Math.min(hw, hh) * 0.22;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + ch, -hh);
  shape.lineTo(hw - ch, -hh);
  shape.lineTo(hw, -hh + ch);
  shape.lineTo(hw, hh - ch);
  shape.lineTo(hw - ch, hh);
  shape.lineTo(-hw + ch, hh);
  shape.lineTo(-hw, hh - ch);
  shape.lineTo(-hw, -hh + ch);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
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
 * Original fictional tactical training robot ("Aegis-T") OR futuristic virtual player avatar ("Vanguard").
 * Built at realistic human scale (~1.75m tall, bottom-center pivot at y=0) with multi-part PBR geometry,
 * vivid separation from real-world camera backgrounds, proxy raycast hitboxes, overhead nameplates & HP bars,
 * and full idle / movement / hit / elimination animations.
 */
export function createARTargetRig(
  name: string,
  skinId: SkinId,
  options?: { isRemotePlayer?: boolean; archetype?: OpponentArchetype; targetId?: string }
): ARTargetRig {
  const archetype: OpponentArchetype =
    options?.archetype ?? (options?.isRemotePlayer ? 'avatar' : 'robot');
  const skin = SKINS[skinId] || SKINS.amber;
  const initialId = options?.targetId || '';

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const fadeMats: Array<{ mat: THREE.Material; baseOpacity: number; wasTransparent: boolean }> = [];
  const hitFlashMats: Array<{ mat: THREE.MeshStandardMaterial; baseEmissive: number }> = [];
  const hitMeshes: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T, allowFade = true): T => {
    mats.push(m);
    if (allowFade) {
      fadeMats.push({ mat: m, baseOpacity: m.opacity, wasTransparent: m.transparent });
    }
    return m;
  };
  const registerFlash = (m: THREE.MeshStandardMaterial) => {
    hitFlashMats.push({ mat: m, baseEmissive: m.emissiveIntensity });
    return m;
  };

  // Shared invisible raycast material (invisible in render, guaranteed hittable by THREE.Raycaster)
  const hitboxMat = trackMat(
    new THREE.MeshBasicMaterial({
      visible: true,
      colorWrite: false,
      depthWrite: false,
    }),
    false
  );

  // Articulation joints populated by either archetype builder
  const headGroup = new THREE.Group();
  const leftArmPivot = new THREE.Group();
  const rightArmPivot = new THREE.Group();
  const leftLegPivot = new THREE.Group();
  const rightLegPivot = new THREE.Group();
  const leftKneePivot = new THREE.Group();
  const rightKneePivot = new THREE.Group();
  let visorMat: THREE.MeshStandardMaterial;
  let accentMat: THREE.MeshStandardMaterial;
  let baseAccentHex = archetype === 'robot' ? 0xf97316 : skin.primaryHex;
  let groundRing: THREE.Mesh | null = null;
  let opticBar: THREE.Mesh | null = null;

  const sharedMaps = getSharedOpponentMaps();
  // Height for nameplate sprite above head
  const nameplateY = archetype === 'robot' ? 2.18 : 2.26;
  let spawnBlend = 1;
  let hitTwistDir = 1;

  if (archetype === 'robot') {
    // === ARCHETYPE 1: Original Fictional Tactical Training Robot ("Aegis-T") ===
    // Satin ceramic armor shells + panel seam bump/roughness + dark anodized gunmetal frame + restrained orange trim + cyan scanner eye
    const ceramicMat = registerFlash(
      trackMat(
        new THREE.MeshPhysicalMaterial({
          color: 0xd4dbe2,
          map: sharedMaps.ceramicAlbedo,
          roughnessMap: sharedMaps.ceramicRoughness,
          bumpMap: sharedMaps.ceramicBump,
          bumpScale: 0.018,
          roughness: 0.56,
          metalness: 0.16,
          clearcoat: 0.28,
          clearcoatRoughness: 0.34,
          envMapIntensity: 0.95,
          emissive: 0x0b0f17,
          emissiveIntensity: 0.04,
        })
      )
    );
    const frameMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1c212b,
        roughness: 0.52,
        metalness: 0.88,
        envMapIntensity: 1.05,
      })
    );
    const slateArmorMat = registerFlash(
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x333c4a,
          roughness: 0.46,
          metalness: 0.64,
          envMapIntensity: 0.95,
          emissive: 0x000000,
          emissiveIntensity: 0,
        })
      )
    );
    accentMat = registerFlash(
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xc96b2c,
          roughness: 0.42,
          metalness: 0.22,
          emissive: 0x9a4814,
          emissiveIntensity: 0.16,
        })
      )
    );
    visorMat = registerFlash(
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x7dd3fc,
          roughness: 0.18,
          metalness: 0.25,
          emissive: 0x0ea5e9,
          emissiveIntensity: 1.25,
        })
      )
    );
    const darkGlassMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0b1220,
        roughness: 0.1,
        metalness: 0.3,
        clearcoat: 1.0,
      })
    );

    // Contact shadow + segmented virtual reticle ring so robot reads unmistakably as a virtual object
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: baseAccentHex,
        map: sharedMaps.groundDisc,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    groundRing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.16, 1.16)), ringMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.02;
    groundRing.renderOrder = 1;
    root.add(groundRing);

    // Pelvis & waist actuator column
    const pelvis = new THREE.Mesh(trackGeo(makeBeveledPlate(0.38, 0.18, 0.22, 0.02)), slateArmorMat);
    pelvis.position.set(0, 0.88, 0);
    bodyPivot.add(pelvis);

    const waist = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 12)), frameMat);
    waist.position.set(0, 1.02, 0);
    bodyPivot.add(waist);

    // Twin side hydraulic pistons
    const pistonGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.18, 8));
    [-0.14, 0.14].forEach((px) => {
      const p = new THREE.Mesh(pistonGeo, ceramicMat);
      p.position.set(px, 1.02, 0.03);
      bodyPivot.add(p);
    });

    // Torso chassis + beveled front ceramic breastplate
    const torsoCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.42, 0.28)), frameMat);
    torsoCore.position.set(0, 1.28, 0);
    bodyPivot.add(torsoCore);

    const chestPlate = new THREE.Mesh(trackGeo(makeBeveledPlate(0.5, 0.36, 0.12, 0.025)), ceramicMat);
    chestPlate.position.set(0, 1.31, 0.13);
    bodyPivot.add(chestPlate);

    // Orange tactical sternum strip & glowing chest power core
    const trimBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.06, 0.03)), accentMat);
    trimBar.position.set(0, 1.42, 0.205);
    bodyPivot.add(trimBar);

    const chestCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 16)), visorMat);
    chestCore.rotation.x = Math.PI / 2;
    chestCore.position.set(0, 1.28, 0.2);
    bodyPivot.add(chestCore);

    // Dorsal power pack / thruster housing
    const backpack = new THREE.Mesh(trackGeo(makeBeveledPlate(0.34, 0.32, 0.14, 0.02)), slateArmorMat);
    backpack.position.set(0, 1.3, -0.18);
    bodyPivot.add(backpack);

    // Articulated Head Unit
    headGroup.position.set(0, 1.56, 0.01);
    const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.1, 10)), frameMat);
    neck.position.set(0, -0.02, 0);
    headGroup.add(neck);

    const helmet = new THREE.Mesh(trackGeo(makeBeveledPlate(0.28, 0.24, 0.24, 0.03)), ceramicMat);
    helmet.position.set(0, 0.14, 0);
    headGroup.add(helmet);

    const visorGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.095, 0.04)), darkGlassMat);
    visorGlass.position.set(0, 0.15, 0.135);
    headGroup.add(visorGlass);

    opticBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.035, 0.025)), visorMat);
    opticBar.position.set(0, 0.15, 0.152);
    headGroup.add(opticBar);

    // Comms antennae
    const antGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.012, 0.22, 6));
    const antL = new THREE.Mesh(antGeo, accentMat);
    antL.position.set(-0.14, 0.32, -0.04);
    headGroup.add(antL);
    const antR = new THREE.Mesh(antGeo, frameMat);
    antR.position.set(0.14, 0.28, -0.04);
    headGroup.add(antR);
    bodyPivot.add(headGroup);

    // Articulated Shoulders & Arms
    const buildRobotArm = (pivot: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.34, 1.4, 0);
      const pauldron = new THREE.Mesh(trackGeo(makeBeveledPlate(0.2, 0.18, 0.22, 0.02)), ceramicMat);
      pauldron.position.set(side * 0.02, 0.03, 0);
      pivot.add(pauldron);

      const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.16, 0.24)), accentMat);
      stripe.position.set(side * 0.11, 0.03, 0);
      pivot.add(stripe);

      const upperArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.048, 0.28, 10)), frameMat);
      upperArm.position.set(side * 0.02, -0.18, 0);
      pivot.add(upperArm);

      const elbow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.058, 10, 8)), slateArmorMat);
      elbow.position.set(side * 0.02, -0.34, 0);
      pivot.add(elbow);

      const forearm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.28, 0.12)), ceramicMat);
      forearm.position.set(side * 0.02, -0.49, 0.05);
      forearm.rotation.x = -0.3;
      pivot.add(forearm);

      if (side === 1) {
        // Compact fictional pulse marker pod mounted on right forearm
        const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.07, 0.32)), slateArmorMat);
        pod.position.set(0.02, -0.52, 0.24);
        pivot.add(pod);
        const emitter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.06, 10)), visorMat);
        emitter.rotation.x = Math.PI / 2;
        emitter.position.set(0.02, -0.52, 0.41);
        pivot.add(emitter);
      }
      bodyPivot.add(pivot);
    };
    buildRobotArm(leftArmPivot, -1);
    buildRobotArm(rightArmPivot, 1);

    // Articulated Legs (grounded stabilizer feet at y=0)
    const buildRobotLeg = (pivot: THREE.Group, knee: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.15, 0.82, 0);
      const thigh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.36, 0.16)), ceramicMat);
      thigh.position.set(0, -0.18, 0);
      pivot.add(thigh);

      const kneeJoint = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.14, 12)), frameMat);
      kneeJoint.rotation.z = Math.PI / 2;
      knee.position.set(0, -0.38, 0);
      knee.add(kneeJoint);

      const shin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.34, 0.15)), slateArmorMat);
      shin.position.set(0, -0.2, 0);
      knee.add(shin);

      const shinPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.26, 0.04)), ceramicMat);
      shinPlate.position.set(0, -0.18, 0.085);
      knee.add(shinPlate);

      const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.09, 0.26)), frameMat);
      foot.position.set(0, -0.4, 0.04);
      knee.add(foot);

      const toeStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.025, 0.04)), accentMat);
      toeStrip.position.set(0, -0.38, 0.17);
      knee.add(toeStrip);

      pivot.add(knee);
      bodyPivot.add(pivot);
    };
    buildRobotLeg(leftLegPivot, leftKneePivot, -1);
    buildRobotLeg(rightLegPivot, rightKneePivot, 1);
  } else {
    // === ARCHETYPE 2: Futuristic Virtual Player Avatar ("Vanguard Holo-Runner") ===
    // Woven carbon/ripstop undersuit + vivid ceramic-polymer armor + brushed titanium bracers + glowing visor
    const suitMat = registerFlash(
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x202736,
          map: sharedMaps.carbonAlbedo,
          roughnessMap: sharedMaps.carbonRoughness,
          bumpMap: sharedMaps.carbonBump,
          bumpScale: 0.015,
          roughness: 0.88,
          metalness: 0.1,
          envMapIntensity: 0.65,
          emissive: 0x05080e,
          emissiveIntensity: 0.03,
        })
      )
    );
    const mutedSkin = new THREE.Color(skin.primaryHex).lerp(new THREE.Color(0x28303c), 0.18);
    accentMat = registerFlash(
      trackMat(
        new THREE.MeshPhysicalMaterial({
          color: mutedSkin,
          roughnessMap: sharedMaps.ceramicRoughness,
          bumpMap: sharedMaps.ceramicBump,
          bumpScale: 0.01,
          roughness: 0.42,
          metalness: 0.36,
          clearcoat: 0.34,
          clearcoatRoughness: 0.28,
          envMapIntensity: 1.0,
          emissive: mutedSkin,
          emissiveIntensity: 0.1,
        })
      )
    );
    const titaniumMat = registerFlash(
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xb2bcc8,
          roughness: 0.3,
          metalness: 0.9,
          envMapIntensity: 1.15,
          emissive: 0x000000,
          emissiveIntensity: 0,
        })
      )
    );
    visorMat = registerFlash(
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x93c5fd,
          roughness: 0.15,
          metalness: 0.25,
          emissive: 0x38bdf8,
          emissiveIntensity: 1.25,
        })
      )
    );
    const shellMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x141922,
        roughness: 0.36,
        metalness: 0.58,
        clearcoat: 0.42,
        clearcoatRoughness: 0.3,
        envMapIntensity: 1.0,
      })
    );

    // Contact shadow + segmented holographic ring beneath boots (clearly signals virtual player avatar, not a real person)
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: skin.primaryHex,
        map: sharedMaps.groundDisc,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    groundRing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.12, 1.12)), ringMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.02;
    groundRing.renderOrder = 1;
    root.add(groundRing);

    // Athletic waist / utility belt / pelvis
    const pelvis = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.16, 0.18, 12)), suitMat);
    pelvis.scale.set(1.25, 1, 0.85);
    pelvis.position.set(0, 0.92, 0);
    bodyPivot.add(pelvis);

    const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.065, 0.25)), titaniumMat);
    belt.position.set(0, 0.99, 0);
    bodyPivot.add(belt);

    // Torso undersuit + futuristic angled chest armor vest
    const torsoCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.17, 0.48, 14)), suitMat);
    torsoCore.scale.set(1.18, 1, 0.78);
    torsoCore.position.set(0, 1.24, 0);
    bodyPivot.add(torsoCore);

    const vest = new THREE.Mesh(trackGeo(makeBeveledPlate(0.46, 0.34, 0.13, 0.025)), accentMat);
    vest.position.set(0, 1.32, 0.1);
    bodyPivot.add(vest);

    const chestStripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.045, 0.03)), visorMat);
    chestStripe.position.set(0, 1.38, 0.175);
    bodyPivot.add(chestStripe);

    const collar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.135, 0.03, 8, 18)), titaniumMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 1.5, 0);
    bodyPivot.add(collar);

    // Sleek back energy pack
    const pack = new THREE.Mesh(trackGeo(makeBeveledPlate(0.28, 0.34, 0.1, 0.02)), shellMat);
    pack.position.set(0, 1.32, -0.16);
    bodyPivot.add(pack);
    const spineCell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.24, 0.03)), visorMat);
    spineCell.position.set(0, 1.32, -0.22);
    bodyPivot.add(spineCell);

    // Futuristic Tactical Helmet & Visor
    headGroup.position.set(0, 1.56, 0.01);
    const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.075, 0.1, 10)), suitMat);
    neck.position.set(0, 0.01, 0);
    headGroup.add(neck);

    const helm = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.165, 18, 14)), shellMat);
    helm.scale.set(0.92, 1.05, 1.06);
    helm.position.set(0, 0.19, 0);
    headGroup.add(helm);

    const crest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.1, 0.26)), accentMat);
    crest.position.set(0, 0.32, -0.02);
    headGroup.add(crest);

    const visor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.15, 0.145, 0.085, 16, 1, false, -0.95, 1.9)), visorMat);
    visor.position.set(0, 0.19, 0.035);
    headGroup.add(visor);
    opticBar = visor;

    const chinGuard = new THREE.Mesh(trackGeo(makeBeveledPlate(0.2, 0.085, 0.12, 0.018)), titaniumMat);
    chinGuard.position.set(0, 0.095, 0.08);
    headGroup.add(chinGuard);
    bodyPivot.add(headGroup);

    // Articulated Arms + Virtual Sidearm
    const buildAvatarArm = (pivot: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.3, 1.44, 0);
      const shoulder = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.095, 12, 10)), accentMat);
      shoulder.scale.set(1.1, 0.9, 1.05);
      pivot.add(shoulder);

      const upper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.052, 0.29, 10)), suitMat);
      upper.position.set(side * 0.015, -0.17, 0);
      pivot.add(upper);

      const bracer = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.058, 0.048, 0.26, 10)), titaniumMat);
      bracer.position.set(side * 0.015, -0.42, 0.055);
      bracer.rotation.x = -0.35;
      pivot.add(bracer);

      const glove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.09, 0.085)), shellMat);
      glove.position.set(side * 0.015, -0.54, 0.12);
      pivot.add(glove);

      if (side === 1) {
        const blasterBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.085, 0.32)), shellMat);
        blasterBody.position.set(0.015, -0.51, 0.28);
        pivot.add(blasterBody);
        const blasterTip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.03, 0.08)), visorMat);
        blasterTip.position.set(0.015, -0.5, 0.45);
        pivot.add(blasterTip);
      }
      bodyPivot.add(pivot);
    };
    buildAvatarArm(leftArmPivot, -1);
    buildAvatarArm(rightArmPivot, 1);

    // Articulated Legs (grounded boots at y=0)
    const buildAvatarLeg = (pivot: THREE.Group, knee: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.135, 0.88, 0);
      const thigh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.092, 0.076, 0.4, 12)), suitMat);
      thigh.position.set(0, -0.2, 0);
      pivot.add(thigh);

      const thighPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.2, 0.04)), accentMat);
      thighPlate.position.set(0, -0.18, 0.075);
      pivot.add(thighPlate);

      knee.position.set(0, -0.42, 0);
      const kneePad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.1, 0.08)), titaniumMat);
      kneePad.position.set(0, 0.02, 0.055);
      knee.add(kneePad);

      const shin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.055, 0.38, 12)), suitMat);
      shin.position.set(0, -0.21, 0);
      knee.add(shin);

      const greave = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, 0.26, 0.05)), accentMat);
      greave.position.set(0, -0.22, 0.055);
      knee.add(greave);

      const boot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.125, 0.1, 0.25)), shellMat);
      boot.position.set(0, -0.41, 0.045);
      knee.add(boot);

      const soleGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.018, 0.24)), visorMat);
      soleGlow.position.set(0, -0.455, 0.045);
      knee.add(soleGlow);

      pivot.add(knee);
      bodyPivot.add(pivot);
    };
    buildAvatarLeg(leftLegPivot, leftKneePivot, -1);
    buildAvatarLeg(rightLegPivot, rightKneePivot, 1);
  }

  // === Dedicated Invisible Raycast Hitboxes (head + torso/body) ===
  const headHitbox = createHitboxMesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.44, 0.42)),
    hitboxMat,
    'head',
    initialId
  );
  headHitbox.position.set(0, archetype === 'robot' ? 1.7 : 1.75, 0);
  bodyPivot.add(headHitbox);
  hitMeshes.push(headHitbox);

  const bodyHitbox = createHitboxMesh(
    trackGeo(new THREE.BoxGeometry(0.76, 1.38, 0.56)),
    hitboxMat,
    'body',
    initialId
  );
  bodyHitbox.position.set(0, 0.82, 0);
  bodyPivot.add(bodyHitbox);
  hitMeshes.push(bodyHitbox);

  // === Overhead Name Label + Health Bar Sprite ===
  const roleTag = archetype === 'robot' ? 'BOT' : options?.isRemotePlayer ? 'PLYR' : 'VR';
  const initialColorHex = archetype === 'robot' ? '#f97316' : skin.id === 'cobalt' ? '#38bdf8' : skin.primary;
  const nameTex = createNameplateTexture(name, initialColorHex, 1, roleTag, 1);
  const nameCanvas = nameTex.image as HTMLCanvasElement;
  const spriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: nameTex,
      transparent: true,
      depthTest: false,
    }),
    true
  );
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(1.66, 0.48, 1);
  sprite.position.set(0, nameplateY, 0);
  sprite.renderOrder = 10;
  root.add(sprite);

  let currentLabel = name;
  let currentSkinId: SkinId = skinId;
  let currentColor = initialColorHex;
  let currentHpRatio = 1;
  let trailHpRatio = 1;
  let lastDrawnLabel = name;
  let lastDrawnHpPct = 100;
  let lastDrawnTrailPct = 100;
  let lastDrawnColor = initialColorHex;
  let hitFlash = 0;
  let hitRecoil = 0;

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
    if (archetype === 'robot') {
      baseAccentHex = 0xf97316;
      currentColor = '#f97316';
      accentMat.color.setHex(0xc96b2c);
      accentMat.emissive.setHex(0x9a4814);
    } else {
      const muted = new THREE.Color(s.primaryHex).lerp(new THREE.Color(0x28303c), 0.18);
      baseAccentHex = s.primaryHex;
      currentColor = s.id === 'cobalt' ? '#38bdf8' : s.primary;
      accentMat.color.copy(muted);
      accentMat.emissive.copy(muted);
    }
    if (groundRing && groundRing.material instanceof THREE.MeshBasicMaterial) {
      groundRing.material.color.setHex(baseAccentHex);
    }
    redrawLabelIfNeeded(true);
  };

  const flashHit = (amount = 1) => {
    hitFlash = Math.min(1, hitFlash + amount);
    hitRecoil = Math.min(1, hitRecoil + amount);
    hitTwistDir = hitTwistDir * -1;
  };

  const triggerElimination = () => {
    hitFlash = 1;
    hitRecoil = 1;
  };

  const resetAlive = () => {
    hitFlash = 0;
    hitRecoil = 0;
    spawnBlend = 0;
    currentHpRatio = 1;
    trailHpRatio = 1;
    bodyPivot.position.set(0, 0, 0);
    bodyPivot.rotation.set(0, 0, 0);
    bodyPivot.scale.setScalar(0.86);
    headGroup.rotation.set(0, 0, 0);
    leftArmPivot.rotation.set(0, 0, 0);
    rightArmPivot.rotation.set(0, 0, 0);
    leftLegPivot.rotation.set(0, 0, 0);
    rightLegPivot.rotation.set(0, 0, 0);
    leftKneePivot.rotation.set(0, 0, 0);
    rightKneePivot.rotation.set(0, 0, 0);
    for (const fm of fadeMats) {
      fm.mat.opacity = fm.baseOpacity;
      fm.mat.transparent = fm.wasTransparent;
    }
    sprite.visible = true;
    if (groundRing) groundRing.visible = true;
    redrawLabelIfNeeded(true);
  };

  const animate: ARTargetRig['animate'] = (dt, time, opts) => {
    const moveSpeed = opts?.moveSpeed ?? 0;
    const strafeDir = opts?.strafeDir ?? 0;
    const windup = opts?.windup ?? 0;
    const eliminating = opts?.eliminating ?? false;
    const elimProgress = opts?.elimProgress ?? 0;

    if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt * 5.2);
    if (hitRecoil > 0) hitRecoil = Math.max(0, hitRecoil - dt * 6.0);

    // Smoothly drain damage trail bar on overhead health nameplate
    if (trailHpRatio > currentHpRatio) {
      trailHpRatio = Math.max(currentHpRatio, trailHpRatio - dt * 0.55);
      redrawLabelIfNeeded();
    }

    // Slow crisp rotation on virtual anchor ring so targets stand out against static real-world backgrounds
    if (groundRing && groundRing.visible) {
      groundRing.rotation.z = time * (archetype === 'robot' ? 0.55 : -0.45);
    }

    if (eliminating) {
      // Dramatic power-down collapse & smooth dissolve out
      const p = THREE.MathUtils.clamp(elimProgress, 0, 1);
      const easeOut = 1 - Math.pow(1 - p, 2);
      bodyPivot.position.y = -easeOut * 0.56;
      bodyPivot.rotation.x = -easeOut * 0.94;
      bodyPivot.rotation.y = hitTwistDir * easeOut * 0.42;
      bodyPivot.rotation.z = Math.sin(p * 14) * (1 - p) * 0.25 + easeOut * 0.35;
      bodyPivot.scale.setScalar(1 - easeOut * 0.25);
      headGroup.rotation.x = easeOut * 0.65;
      leftArmPivot.rotation.x = -easeOut * 1.1;
      rightArmPivot.rotation.x = -easeOut * 0.8;

      const fade = Math.max(0, 1 - p * 1.15);
      for (const fm of fadeMats) {
        fm.mat.transparent = true;
        fm.mat.opacity = fm.baseOpacity * fade;
      }
      if (groundRing) groundRing.visible = false;
      sprite.visible = fade > 0.22;

      // Flickering dying optic
      visorMat.emissiveIntensity = (1 - p) * (Math.sin(time * 48) > 0 ? 1.8 : 0.2);
      return;
    }

    // Smooth respawn materialization settle
    if (spawnBlend < 1) {
      spawnBlend = Math.min(1, spawnBlend + dt * 2.8);
      const ease = 1 - Math.pow(1 - spawnBlend, 3);
      bodyPivot.scale.setScalar(THREE.MathUtils.lerp(0.86, 1, ease));
      for (const fm of fadeMats) {
        fm.mat.transparent = spawnBlend < 0.99 ? true : fm.wasTransparent;
        fm.mat.opacity = fm.baseOpacity * (0.35 + ease * 0.65);
      }
    }

    // Normal idle & movement kinematics
    const strideFreq = archetype === 'robot' ? 5.2 : 6.4;
    const stridePhase = time * strideFreq;
    const strideAmp = THREE.MathUtils.clamp(moveSpeed, 0, 1) * 0.42;

    // Breathing + movement bounce + hit stagger recoil + twist
    const breathY = Math.sin(time * 2.6) * 0.028;
    const walkBobY = Math.abs(Math.sin(stridePhase)) * 0.055 * moveSpeed;
    bodyPivot.position.y = breathY + walkBobY;
    bodyPivot.rotation.x = -hitRecoil * 0.3 + moveSpeed * 0.06;
    bodyPivot.rotation.y = THREE.MathUtils.damp(bodyPivot.rotation.y, hitTwistDir * hitRecoil * 0.22, 12, dt);
    bodyPivot.rotation.z = THREE.MathUtils.damp(bodyPivot.rotation.z, -strafeDir * 0.12, 8, dt);

    // Leg stride
    leftLegPivot.rotation.x = Math.sin(stridePhase) * strideAmp;
    rightLegPivot.rotation.x = -Math.sin(stridePhase) * strideAmp;
    leftKneePivot.rotation.x = Math.max(0, -Math.sin(stridePhase) * strideAmp * 0.9);
    rightKneePivot.rotation.x = Math.max(0, Math.sin(stridePhase) * strideAmp * 0.9);

    // Arm swing (right arm raised toward player as ready stance)
    leftArmPivot.rotation.x = -Math.sin(stridePhase) * strideAmp * 0.75 + 0.12;
    leftArmPivot.rotation.z = 0.12;
    rightArmPivot.rotation.x = -0.35 + Math.sin(stridePhase) * strideAmp * 0.35 - windup * 0.25;
    rightArmPivot.rotation.z = -0.08;

    // Subtle head scan & hit flinch
    headGroup.rotation.y = Math.sin(time * 1.45) * 0.18 * (1 - moveSpeed * 0.5);
    headGroup.rotation.x = -hitRecoil * 0.34 + Math.sin(time * 2.1) * 0.03;

    // Optic windup pulse & bright hit flash feedback
    const windupPulse = windup > 0 ? 1.1 + Math.sin(time * 26) * 0.9 : 0;
    if (opticBar) {
      opticBar.scale.x = 1 + windup * 0.16;
    }
    for (const h of hitFlashMats) {
      if (h.mat === visorMat) {
        h.mat.emissiveIntensity = h.baseEmissive + hitFlash * 3.0 + windupPulse;
      } else {
        h.mat.emissiveIntensity = h.baseEmissive + hitFlash * 2.1;
      }
    }
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    nameTex.dispose();
  };

  return {
    root,
    archetype,
    hitMeshes,
    hitRadius: 0.95,
    setTargetId,
    setLabel,
    setSkin,
    flashHit,
    triggerElimination,
    resetAlive,
    animate,
    dispose,
  };
}
