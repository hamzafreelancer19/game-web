import * as THREE from 'three';
import { WEAPONS } from '../config.ts';
import type { GraphicsQuality, WeaponId } from '../types.ts';
import { createWeaponTextures, type WeaponTextureSet } from './weaponTextures.ts';
import { loadWeaponGlbAsset } from './weaponLoader.ts';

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

interface WeaponRig {
  group: THREE.Group;
  magGroup: THREE.Group;
  magRestPos: THREE.Vector3;
  chargingHandle: THREE.Object3D;
  chargingRestZ: number;
  boltCarrier: THREE.Object3D;
  boltRestZ: number;
  muzzleLocalPos: THREE.Vector3;
  leftHandGripPos: THREE.Vector3;
  leftHandGripRot: THREE.Euler;
  rightHandGripPos: THREE.Vector3;
  rightHandGripRot: THREE.Euler;
  energyMats: THREE.MeshStandardMaterial[];
  ammoSegments: THREE.MeshStandardMaterial[];
  opticHeightY: number;
}

// Pre-allocated math scratch objects for zero-GC per-frame updates
const _targetLeftPos = new THREE.Vector3();
const _targetLeftRot = new THREE.Euler();
const _flashColorScratch = new THREE.Color();
const _whiteColor = new THREE.Color(0xffffff);
const _projVec = new THREE.Vector3();
const _boxScratch = new THREE.Box3();

function ensureTangents<T extends THREE.BufferGeometry>(geo: T): T {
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

/**
 * Helper to create a beveled extruded receiver profile in the YZ plane
 * (extruded along X width and centered on X = 0).
 * Shape X maps to +Z (rear), -X maps to -Z (forward barrel direction).
 */
function makeBeveledProfile(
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

/**
 * Builds a CNC-chamfered block centered at (0, 0, 0) so close-up viewmodel edges
 * catch realistic specular rim highlights instead of looking like sharp box primitives.
 */
function makeChamferedBlock(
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

/**
 * Builds a beveled curved-bridge reflex optic hood arch extruded along Z.
 */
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
  geo.translate(0, 0, -(Math.max(0.005, depth - bevel * 2)) * 0.5);
  return ensureTangents(geo);
}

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
 * Adds crisp Picatinny rail teeth along a straight Z span using a single InstancedMesh draw call.
 */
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
    const z = zStart - i * step;
    dummy.position.set(0, y, z);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}

/**
 * Adds a sculpted, ergonomic beveled pistol grip with subtle finger relief
 * and flared baseplate.
 */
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

  const cap = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.03, 0.008, 0.048, 0.0018)),
    darkAlloyMat
  );
  cap.position.set(0, posY - 0.057, posZ + 0.028);
  cap.rotation.x = 0.08;
  wg.add(cap);
}

/**
 * Adds a beveled closed trigger guard loop and curved satin-titanium trigger shoe.
 */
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

/**
 * Adds ambidextrous safety selector lever, mag release paddle, and rear QD sling ring.
 */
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
    const hub = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0052, 0.0052, 0.004, 12)),
      darkAlloyMat
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.set(side * (receiverHalfW + 0.0015), selectorY, selectorZ);
    wg.add(hub);

    const lever = new THREE.Mesh(
      trackGeo(makeChamferedBlock(0.0044, 0.0055, 0.019, 0.001)),
      titaniumMat
    );
    lever.position.set(side * (receiverHalfW + 0.0028), selectorY + 0.002, selectorZ + 0.008);
    lever.rotation.x = 0.24;
    wg.add(lever);

    const paddle = new THREE.Mesh(
      trackGeo(makeChamferedBlock(0.0046, 0.01, 0.016, 0.0012)),
      darkAlloyMat
    );
    paddle.position.set(side * (receiverHalfW + 0.001), magRelY, magRelZ);
    wg.add(paddle);
  });

  const qdRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.007, 0.0019, 8, 14)),
    titaniumMat
  );
  qdRing.rotation.y = Math.PI / 2;
  qdRing.position.set(-(receiverHalfW + 0.0022), qdY, qdZ);
  wg.add(qdRing);
}

/**
 * Adds a chamfered side-rail tactical laser/illuminator module with twin recessed emitters.
 */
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
  const body = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.019, 0.02, 0.068, 0.0022)),
    darkAlloyMat
  );
  body.position.set(x, y, z);
  wg.add(body);

  const turretCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.005, 10)),
    titaniumMat
  );
  turretCap.position.set(x, y + 0.011, z - 0.008);
  wg.add(turretCap);

  const bezel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0068, 0.0068, 0.01, 12)),
    titaniumMat
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(x + (x > 0 ? 0.002 : -0.002), y + 0.002, z - 0.036);
  wg.add(bezel);

  // Small recessed emitter indicator (zero neon bloom)
  const diode = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.004, 10)),
    energyMat
  );
  diode.rotation.x = Math.PI / 2;
  diode.position.set(x + (x > 0 ? 0.002 : -0.002), y + 0.002, z - 0.041);
  wg.add(diode);
}

/**
 * Adds a milled ejection port pocket and reciprocating satin-titanium bolt carrier
 * directly visible on the upper receiver flank during firing.
 */
function addEjectionPortAndBoltCarrier(
  wg: THREE.Group,
  xSurface: number,
  y: number,
  z: number,
  darkAlloyMat: THREE.Material,
  titaniumMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): { boltCarrier: THREE.Object3D; boltRestZ: number } {
  const pocket = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.0045, 0.02, 0.072, 0.0012)),
    darkAlloyMat
  );
  pocket.position.set(xSurface, y, z);
  wg.add(pocket);

  const boltCarrier = new THREE.Group();
  const carrierBody = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.004, 0.014, 0.056, 0.0012)),
    titaniumMat
  );
  const gasKeyGroove = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.0048, 0.0036, 0.024, 0.0008)),
    darkAlloyMat
  );
  gasKeyGroove.position.set(0.0005, 0.002, -0.006);
  boltCarrier.add(carrierBody, gasKeyGroove);
  boltCarrier.position.set(xSurface + 0.0018, y, z);
  wg.add(boltCarrier);

  return { boltCarrier, boltRestZ: z };
}

/**
 * Builds a recessed 6-segment diegetic ammo indicator bar on the receiver backplate.
 */
function addRearAmmoGauge(
  wg: THREE.Group,
  y: number,
  z: number,
  baseHex: number,
  darkAlloyMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.MeshStandardMaterial[] {
  const bezel = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.033, 0.009, 0.0065, 0.0012)),
    darkAlloyMat
  );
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
    const sx = -0.0115 + i * 0.0046;
    seg.position.set(sx, y, z + 0.0032);
    wg.add(seg);
    segMats.push(sm);
  }

  return segMats;
}

/**
 * Adds a thin recessed glowing energy slot framed by a chamfered dark anodized bezel
 * so energy indicators look engineered rather than toy-like neon strips.
 */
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
  const bezel = new THREE.Mesh(
    trackGeo(makeChamferedBlock(0.004, 0.0074, lengthZ + 0.008, 0.0012)),
    darkAlloyMat
  );
  bezel.position.set(side * xSurface, y, z);
  wg.add(bezel);

  const filament = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0022, 0.0026, lengthZ)),
    energyMat
  );
  filament.position.set(side * (xSurface + 0.0014), y, z);
  wg.add(filament);
}

/**
 * Commercial-FPS quality first-person tactical energy rifle & gloved hands viewmodel.
 * Uses real Sobel tangent-space normal maps, metalness + roughness variation,
 * CNC-chamfered beveled machined silhouettes, reciprocating bolt carriers,
 * articulated 3-phalange tactical gloves, diegetic receiver ammo gauges,
 * adaptive LOW/MEDIUM/HIGH quality scaling, and a GLTFLoader-ready adapter hook.
 */
export function createFirstPersonViewmodel(
  initialWeapon: WeaponId,
  maxAnisotropy = 4,
  initialQuality: GraphicsQuality = 'HIGH'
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

  // --- Physically Calibrated PBR Tactical Materials (albedo + roughness + metalness + Sobel normal) ---
  const gunmetal = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.metalColor,
      roughnessMap: textures.metalRoughness,
      metalnessMap: textures.metalMetalness,
      normalMap: textures.metalNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.42,
      metalness: 0.94,
      envMapIntensity: 1.34,
      clearcoat: 0.16,
      clearcoatRoughness: 0.36,
    })
  );

  const satinTitanium = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x909ba9,
      roughnessMap: textures.metalRoughness,
      metalnessMap: textures.metalMetalness,
      normalMap: textures.metalNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.25,
      metalness: 0.96,
      envMapIntensity: 1.44,
      anisotropy: 0.65,
      clearcoat: 0.22,
      clearcoatRoughness: 0.26,
    })
  );

  const darkAlloy = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughnessMap: textures.metalRoughness,
      metalnessMap: textures.metalMetalness,
      normalMap: textures.metalNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.46,
      metalness: 0.88,
      envMapIntensity: 1.2,
    })
  );

  const mattePolymer = trackMat(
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
  );

  const oliveTanAccent = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x45433b,
      roughnessMap: textures.polymerRoughness,
      normalMap: textures.polymerNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.84,
      metalness: 0.07,
      envMapIntensity: 0.68,
    })
  );

  const carbonFiber = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.carbonColor,
      normalMap: textures.carbonNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.32,
      metalness: 0.40,
      envMapIntensity: 1.18,
      clearcoat: 0.54,
      clearcoatRoughness: 0.24,
    })
  );

  const rubberPad = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x121417,
      normalMap: textures.polymerNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.44,
    })
  );

  const fastenerSteel = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb6c0cd,
      roughness: 0.2,
      metalness: 0.97,
      envMapIntensity: 1.38,
    })
  );

  const opticGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b6c8d,
      emissive: 0x0b2538,
      emissiveIntensity: 0.42,
      roughness: 0.04,
      metalness: 0.28,
      transparent: true,
      opacity: 0.30,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const reticleMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.reticleTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const gloveMats = {
    gloveFabric: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.gloveColor,
        roughnessMap: textures.gloveRoughness,
        normalMap: textures.gloveNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.90,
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
        envMapIntensity: 0.60,
      })
    ),
    strapMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16191e,
        roughness: 0.84,
        metalness: 0.10,
      })
    ),
    metalClip: satinTitanium,
    watchDialMat: trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.watchDialTex,
      })
    ),
  };

  const makeEnergyMat = (hex: number) => {
    const c = new THREE.Color(hex).lerp(new THREE.Color(0xdbe8f2), 0.28);
    return trackMat(
      new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.85,
        roughness: 0.24,
        metalness: 0.22,
      })
    );
  };

  // --- Construct the 3 Detailed Weapons ---
  const buildWeapon = (wId: WeaponId): WeaponRig => {
    const def = WEAPONS[wId];
    const energyMat = makeEnergyMat(def.hex);
    const energyMats = [energyMat];
    const wg = new THREE.Group();

    const addBolts = (positions: Array<[number, number, number]>) => {
      const boltGeo = trackGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.0036, 8));
      boltGeo.rotateZ(Math.PI / 2);
      positions.forEach(([x, y, z]) => {
        const b = new THREE.Mesh(boltGeo, fastenerSteel);
        b.position.set(x, y, z);
        wg.add(b);
      });
    };

    if (wId === 'pulse') {
      // === SR-07 ARC RIFLE (Hero Tactical Energy Rifle) ===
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
      wg.add(new THREE.Mesh(upperGeo, gunmetal));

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
      wg.add(new THREE.Mesh(lowerGeo, mattePolymer));

      // Flared beveled tactical magwell collar
      const magwell = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.046, 0.012, 0.072, 0.002)),
        darkAlloy
      );
      magwell.position.set(0, -0.052, -0.095);
      wg.add(magwell);

      // Carbon fiber cheek/side accent plates + lower rail trim
      [-1, 1].forEach((side) => {
        const plate = new THREE.Mesh(
          trackGeo(makeChamferedBlock(0.006, 0.025, 0.144, 0.0014)),
          carbonFiber
        );
        plate.position.set(side * 0.025, 0.032, -0.048);
        wg.add(plate);

        const accent = new THREE.Mesh(
          trackGeo(makeChamferedBlock(0.0052, 0.0076, 0.218, 0.0012)),
          oliveTanAccent
        );
        accent.position.set(side * 0.0245, 0.002, -0.04);
        wg.add(accent);
      });

      // Right-side milled ejection port & reciprocating bolt carrier + deflector
      const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
        wg,
        0.0245,
        0.032,
        -0.012,
        darkAlloy,
        satinTitanium,
        trackGeo
      );

      const deflector = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.014, 0.016, 0.014, 0.002)),
        gunmetal
      );
      deflector.position.set(0.027, 0.031, 0.035);
      deflector.rotation.y = 0.45;
      wg.add(deflector);

      // Left-side heat vent louvers
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(
          trackGeo(makeChamferedBlock(0.005, 0.016, 0.006, 0.001)),
          satinTitanium
        );
        fin.position.set(-0.026, 0.032, -0.046 + i * 0.02);
        wg.add(fin);
      }

      // Ergonomic ventilated M-LOK handguard / barrel shroud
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
      wg.add(new THREE.Mesh(shroudGeo, gunmetal));

      const innerSleeve = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.017, 0.018, 0.28, 14)),
        carbonFiber
      );
      innerSleeve.rotation.x = Math.PI / 2;
      innerSleeve.position.set(0, 0.013, -0.28);
      wg.add(innerSleeve);

      [-1, 1].forEach((side) => {
        for (let i = 0; i < 5; i++) {
          const slot = new THREE.Mesh(
            trackGeo(makeChamferedBlock(0.0055, 0.0085, 0.026, 0.0012)),
            darkAlloy
          );
          slot.position.set(side * 0.0228, 0.013, -0.18 - i * 0.044);
          wg.add(slot);
        }
        addRecessedEnergySlot(wg, side as -1 | 1, 0.0235, 0.034, -0.278, 0.19, darkAlloy, energyMat, trackGeo);
      });

      // Right-rail compact PEQ laser module
      addTacticalLaserModule(wg, 0.032, 0.022, -0.32, darkAlloy, satinTitanium, energyMat, trackGeo);

      // Angled rubber foregrip stop (chamfered)
      const afg = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.026, 0.038, 0.068, 0.003)),
        rubberPad
      );
      afg.position.set(0, -0.04, -0.255);
      afg.rotation.x = 0.28;
      wg.add(afg);

      // Braided tactical power conduit tube connecting shroud to receiver
      const conduitCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.023, 0.006, -0.08),
        new THREE.Vector3(-0.033, -0.016, -0.14),
        new THREE.Vector3(-0.031, -0.012, -0.21),
        new THREE.Vector3(-0.022, 0.008, -0.25),
      ]);
      wg.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(conduitCurve, 14, 0.0042, 8, false)), darkAlloy));

      // Turned Lathe titanium barrel + multi-port muzzle brake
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
      const barrel = new THREE.Mesh(barrelGeo, satinTitanium);
      barrel.position.set(0, 0.02, -0.39);
      wg.add(barrel);

      for (let i = 0; i < 2; i++) {
        const ring = new THREE.Mesh(
          trackGeo(makeChamferedBlock(0.034, 0.012, 0.009, 0.0014)),
          darkAlloy
        );
        ring.position.set(0, 0.02, -0.545 - i * 0.022);
        wg.add(ring);
      }
      const bore = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0068, 0.0068, 0.015, 10)),
        energyMat
      );
      bore.rotation.x = Math.PI / 2;
      bore.position.set(0, 0.02, -0.588);
      wg.add(bore);

      // Sculpted pistol grip, full trigger guard loop & ambidextrous receiver controls
      addSculptedPistolGrip(wg, -0.095, 0.056, mattePolymer, darkAlloy, trackGeo);
      addTriggerAssembly(wg, -0.073, 0.008, darkAlloy, satinTitanium, trackGeo);
      addReceiverControls(wg, 0.022, -0.016, 0.052, -0.024, -0.048, 0.022, 0.118, darkAlloy, satinTitanium, trackGeo);

      // Removable Glowing Energy Cell Magazine (chamfered)
      const magGroup = new THREE.Group();
      const magRestPos = new THREE.Vector3(0, -0.096, -0.098);
      magGroup.position.copy(magRestPos);
      const magBody = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.028, 0.118, 0.055, 0.0024)),
        mattePolymer
      );
      magBody.rotation.x = -0.14;
      magGroup.add(magBody);

      const magCap = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.033, 0.016, 0.06, 0.002)),
        darkAlloy
      );
      magCap.position.set(0, -0.058, 0.008);
      magCap.rotation.x = -0.14;
      magGroup.add(magCap);

      [-1, 1].forEach((side) => {
        const frame = new THREE.Mesh(
          trackGeo(makeChamferedBlock(0.0032, 0.062, 0.022, 0.0008)),
          darkAlloy
        );
        frame.position.set(side * 0.0136, -0.004, 0);
        frame.rotation.x = -0.14;
        magGroup.add(frame);

        const cellWindow = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.0022, 0.052, 0.013)),
          energyMat
        );
        cellWindow.position.set(side * 0.0148, -0.004, 0);
        cellWindow.rotation.x = -0.14;
        magGroup.add(cellWindow);
      });
      wg.add(magGroup);

      // Rear tactical stock stub + rubber buttpad + chamfered cheek riser
      const stockTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0185, 0.0185, 0.24, 14)),
        darkAlloy
      );
      stockTube.rotation.x = Math.PI / 2;
      stockTube.position.set(0, 0.022, 0.24);
      wg.add(stockTube);

      const cheekRiser = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.038, 0.024, 0.15, 0.003)),
        oliveTanAccent
      );
      cheekRiser.position.set(0, 0.044, 0.21);
      wg.add(cheekRiser);

      const stockPad = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.036, 0.088, 0.018, 0.003)),
        rubberPad
      );
      stockPad.position.set(0, 0.012, 0.345);
      stockPad.userData.isTrailingAnchor = true;
      wg.add(stockPad);

      // Reciprocating tactical charging handle (left side)
      const chargingHandle = new THREE.Group();
      const chStem = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.022, 0.0095, 0.028, 0.0014)),
        satinTitanium
      );
      const chKnob = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0078, 0.0078, 0.022, 12)),
        rubberPad
      );
      chKnob.rotation.z = Math.PI / 2;
      chKnob.position.set(-0.016, 0, 0);
      chargingHandle.add(chStem, chKnob);
      const chargingRestZ = -0.055;
      chargingHandle.position.set(-0.03, 0.032, chargingRestZ);
      wg.add(chargingHandle);

      // Full-length top Picatinny rail via InstancedMesh
      const railBase = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.026, 0.007, 0.49, 0.0012)),
        darkAlloy
      );
      railBase.position.set(0, 0.058, -0.14);
      wg.add(railBase);
      addPicatinnyRail(wg, 0.1, -0.37, 0.063, 0.027, darkAlloy, trackGeo);

      // Sculpted Curved-Arch Holographic Reflex Optic with windage dial
      const opticBase = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.038, 0.014, 0.072, 0.002)),
        darkAlloy
      );
      opticBase.position.set(0, 0.071, 0.015);
      wg.add(opticBase);

      const opticArch = new THREE.Mesh(
        trackGeo(makeOpticHoodArch(0.023, 0.0175, 0.076, 0.118, 0.054, 0.0018)),
        gunmetal
      );
      opticArch.position.set(0, 0, 0.015);
      wg.add(opticArch);

      const opticDial = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0058, 0.0058, 0.008, 12)),
        satinTitanium
      );
      opticDial.rotation.z = Math.PI / 2;
      opticDial.position.set(0.025, 0.088, 0.015);
      wg.add(opticDial);

      const lens = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.034, 0.032)),
        opticGlass
      );
      lens.position.set(0, 0.095, -0.004);
      lens.renderOrder = 3;
      wg.add(lens);

      const reticle = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.022, 0.022)),
        reticleMat
      );
      reticle.position.set(0, 0.095, 0.001);
      reticle.renderOrder = 4;
      wg.add(reticle);

      // Diegetic 6-segment ammo bar on receiver backplate
      const ammoSegments = addRearAmmoGauge(wg, 0.048, 0.125, def.hex, darkAlloy, trackGeo, trackMat);

      // Backup iron front post
      const frontPost = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.006, 0.024, 0.014, 0.001)),
        satinTitanium
      );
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
      };
    } else if (wId === 'rapid') {
      // === VX-9 VECTOR CARBINE (Compact High-ROF PDW) ===
      const bodyGeo = trackGeo(
        makeBeveledProfile(
          [
            [-0.22, -0.03],
            [0.14, -0.03],
            [0.162, 0.025],
            [0.12, 0.058],
            [-0.19, 0.058],
            [-0.23, 0.02],
          ],
          0.048,
          0.0042,
          0.0042
        )
      );
      wg.add(new THREE.Mesh(bodyGeo, gunmetal));

      const lowerGeo = trackGeo(
        makeBeveledProfile(
          [
            [-0.145, -0.062],
            [0.105, -0.062],
            [0.122, -0.025],
            [-0.145, -0.025],
          ],
          0.041,
          0.0032,
          0.0032
        )
      );
      wg.add(new THREE.Mesh(lowerGeo, mattePolymer));

      // Twin parallel recessed titanium barrels + chamfered muzzle block
      [-0.014, 0.014].forEach((bx) => {
        const b = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.0085, 0.01, 0.24, 14)),
          satinTitanium
        );
        b.rotation.x = Math.PI / 2;
        b.position.set(bx, 0.015, -0.31);
        wg.add(b);
      });

      const shroudTip = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.052, 0.034, 0.048, 0.0024)),
        darkAlloy
      );
      shroudTip.position.set(0, 0.015, -0.388);
      wg.add(shroudTip);

      // Right-side milled ejection port & reciprocating bolt carrier
      const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
        wg,
        0.0265,
        0.028,
        -0.015,
        darkAlloy,
        satinTitanium,
        trackGeo
      );

      [-1, 1].forEach((side) => {
        addRecessedEnergySlot(wg, side as -1 | 1, 0.0268, 0.022, -0.085, 0.115, darkAlloy, energyMat, trackGeo);
      });
      addTacticalLaserModule(wg, 0.034, 0.012, -0.185, darkAlloy, satinTitanium, energyMat, trackGeo);

      // Folding skeletal PDW rear stock bars
      [-0.012, 0.012].forEach((sx) => {
        const bar = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.17, 10)),
          satinTitanium
        );
        bar.rotation.x = Math.PI / 2;
        bar.position.set(sx, 0.018, 0.215);
        wg.add(bar);
      });
      const stockButt = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.036, 0.072, 0.016, 0.0026)),
        rubberPad
      );
      stockButt.position.set(0, 0.006, 0.295);
      stockButt.userData.isTrailingAnchor = true;
      wg.add(stockButt);

      addSculptedPistolGrip(wg, -0.095, 0.056, mattePolymer, darkAlloy, trackGeo);
      addTriggerAssembly(wg, -0.073, 0.008, darkAlloy, satinTitanium, trackGeo);
      addReceiverControls(wg, 0.024, -0.018, 0.048, -0.036, -0.044, 0.02, 0.125, darkAlloy, satinTitanium, trackGeo);

      // Cylindrical high-capacity drum power cell with machined endcaps
      const magGroup = new THREE.Group();
      const magRestPos = new THREE.Vector3(0, -0.092, -0.088);
      magGroup.position.copy(magRestPos);
      const drum = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.054, 20)),
        darkAlloy
      );
      drum.rotation.z = Math.PI / 2;
      magGroup.add(drum);
      const drumRing = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.056, 18)),
        energyMat
      );
      drumRing.rotation.z = Math.PI / 2;
      magGroup.add(drumRing);
      const drumHub = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.06, 14)),
        satinTitanium
      );
      drumHub.rotation.z = Math.PI / 2;
      magGroup.add(drumHub);
      wg.add(magGroup);

      // Armored curved-arch micro-dot optic
      addPicatinnyRail(wg, 0.08, -0.18, 0.064, 0.026, darkAlloy, trackGeo);
      const dotBase = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.032, 0.018, 0.044, 0.0018)),
        darkAlloy
      );
      dotBase.position.set(0, 0.076, -0.02);
      wg.add(dotBase);

      const dotArch = new THREE.Mesh(
        trackGeo(makeOpticHoodArch(0.0175, 0.013, 0.082, 0.116, 0.036, 0.0015)),
        gunmetal
      );
      dotArch.position.set(0, 0, -0.02);
      wg.add(dotArch);

      const dotLens = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.025, 0.024)),
        opticGlass
      );
      dotLens.position.set(0, 0.098, -0.022);
      dotLens.renderOrder = 3;
      wg.add(dotLens);
      const reticle = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.018, 0.018)),
        reticleMat
      );
      reticle.position.set(0, 0.098, -0.017);
      reticle.renderOrder = 4;
      wg.add(reticle);

      // Stubby textured vertical foregrip with flared chamfered collar
      const vfgCollar = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.028, 0.012, 0.032, 0.0018)),
        darkAlloy
      );
      vfgCollar.position.set(0, -0.04, -0.195);
      wg.add(vfgCollar);

      const vfg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0135, 0.016, 0.07, 14)),
        rubberPad
      );
      vfg.position.set(0, -0.072, -0.195);
      wg.add(vfg);

      const chargingHandle = new THREE.Group();
      const ch = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.022, 0.0095, 0.022, 0.0014)),
        satinTitanium
      );
      chargingHandle.add(ch);
      const chargingRestZ = -0.09;
      chargingHandle.position.set(-0.032, 0.044, chargingRestZ);
      wg.add(chargingHandle);

      const ammoSegments = addRearAmmoGauge(wg, 0.052, 0.125, def.hex, darkAlloy, trackGeo, trackMat);

      addBolts([
        [0.0265, 0.04, 0.04],
        [-0.0265, 0.04, 0.04],
        [0.0265, -0.015, -0.12],
        [-0.0265, -0.015, -0.12],
      ]);

      return {
        group: wg,
        magGroup,
        magRestPos,
        chargingHandle,
        chargingRestZ,
        boltCarrier,
        boltRestZ,
        muzzleLocalPos: new THREE.Vector3(0, 0.016, -0.44),
        leftHandGripPos: new THREE.Vector3(-0.02, -0.058, -0.192),
        leftHandGripRot: new THREE.Euler(0.22, 0.26, 0.34),
        rightHandGripPos: new THREE.Vector3(0.022, -0.082, 0.082),
        rightHandGripRot: new THREE.Euler(0.26, -0.04, -0.12),
        energyMats,
        ammoSegments,
        opticHeightY: 0.098,
      };
    } else {
      // === LR-4 RAIL DMR (Long-Barrel Precision Marksman Rifle) ===
      const bodyGeo = trackGeo(
        makeBeveledProfile(
          [
            [-0.22, -0.018],
            [0.24, -0.018],
            [0.27, 0.034],
            [0.24, 0.052],
            [-0.22, 0.052],
          ],
          0.038,
          0.0042,
          0.0042
        )
      );
      wg.add(new THREE.Mesh(bodyGeo, gunmetal));

      const chassis = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.034, 0.036, 0.56, 0.0028)),
        oliveTanAccent
      );
      chassis.position.set(0, -0.022, -0.08);
      wg.add(chassis);

      // Right-side milled ejection port & reciprocating bolt carrier
      const { boltCarrier, boltRestZ } = addEjectionPortAndBoltCarrier(
        wg,
        0.0215,
        0.03,
        0.02,
        darkAlloy,
        satinTitanium,
        trackGeo
      );

      // Folding precision buttstock & rubber shoulder pad
      const stockRear = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.032, 0.036, 0.14, 0.0024)),
        darkAlloy
      );
      stockRear.position.set(0, 0.012, 0.295);
      wg.add(stockRear);
      const buttPad = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.034, 0.092, 0.018, 0.003)),
        rubberPad
      );
      buttPad.position.set(0, 0.004, 0.365);
      buttPad.userData.isTrailingAnchor = true;
      wg.add(buttPad);

      // Fluted long rail barrel + ventilated stabilizer rails
      const barrel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.009, 0.012, 0.54, 16)),
        satinTitanium
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.02, -0.47);
      wg.add(barrel);

      // Folding bipod lug block underneath forend
      const bipodLug = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.028, 0.018, 0.068, 0.002)),
        darkAlloy
      );
      bipodLug.position.set(0, -0.044, -0.33);
      wg.add(bipodLug);

      [-1, 1].forEach((side) => {
        const rail = new THREE.Mesh(
          trackGeo(makeChamferedBlock(0.007, 0.014, 0.42, 0.0014)),
          darkAlloy
        );
        rail.position.set(side * 0.019, 0.02, -0.41);
        wg.add(rail);

        addRecessedEnergySlot(wg, side as -1 | 1, 0.0222, 0.02, -0.41, 0.31, darkAlloy, energyMat, trackGeo);
      });

      const brake = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.028, 0.024, 0.068, 0.0024)),
        darkAlloy
      );
      brake.position.set(0, 0.02, -0.73);
      wg.add(brake);

      // Precision multi-stage scope with knurled elevation & windage turrets
      addPicatinnyRail(wg, 0.14, -0.34, 0.058, 0.024, darkAlloy, trackGeo);
      const scopePts = [
        new THREE.Vector2(0.016, 0),
        new THREE.Vector2(0.021, 0),
        new THREE.Vector2(0.021, 0.06),
        new THREE.Vector2(0.016, 0.075),
        new THREE.Vector2(0.016, 0.16),
        new THREE.Vector2(0.025, 0.185),
        new THREE.Vector2(0.025, 0.255),
        new THREE.Vector2(0.021, 0.255),
      ];
      const scopeGeo = ensureTangents(trackGeo(new THREE.LatheGeometry(scopePts, 20)));
      scopeGeo.rotateX(-Math.PI / 2);
      const scope = new THREE.Mesh(scopeGeo, darkAlloy);
      scope.position.set(0, 0.095, 0.08);
      wg.add(scope);

      [0.02, -0.09].forEach((sz) => {
        const ring = new THREE.Mesh(
          trackGeo(makeChamferedBlock(0.036, 0.038, 0.018, 0.002)),
          gunmetal
        );
        ring.position.set(0, 0.076, sz);
        wg.add(ring);
      });
      const elevTurret = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0105, 0.0105, 0.022, 14)),
        satinTitanium
      );
      elevTurret.position.set(0, 0.118, -0.03);
      wg.add(elevTurret);

      const windTurret = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.02, 14)),
        satinTitanium
      );
      windTurret.rotation.z = Math.PI / 2;
      windTurret.position.set(0.024, 0.095, -0.03);
      wg.add(windTurret);

      const scopeLens = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.019, 18)),
        opticGlass
      );
      scopeLens.position.set(0, 0.095, 0.082);
      scopeLens.renderOrder = 3;
      wg.add(scopeLens);

      const reticle = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.018, 0.018)),
        reticleMat
      );
      reticle.position.set(0, 0.095, 0.084);
      reticle.renderOrder = 4;
      wg.add(reticle);

      addSculptedPistolGrip(wg, -0.096, 0.056, mattePolymer, darkAlloy, trackGeo);
      addTriggerAssembly(wg, -0.074, 0.008, darkAlloy, satinTitanium, trackGeo);
      addReceiverControls(wg, 0.019, -0.01, 0.048, -0.02, -0.052, 0.022, 0.18, darkAlloy, satinTitanium, trackGeo);

      const magGroup = new THREE.Group();
      const magRestPos = new THREE.Vector3(0, -0.088, -0.1);
      magGroup.position.copy(magRestPos);
      const magBody = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.026, 0.096, 0.06, 0.002)),
        darkAlloy
      );
      magGroup.add(magBody);
      const magBase = new THREE.Mesh(
        trackGeo(makeChamferedBlock(0.03, 0.012, 0.066, 0.0018)),
        gunmetal
      );
      magBase.position.set(0, -0.048, 0);
      magGroup.add(magBase);
      [-1, 1].forEach((side) => {
        const win = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.0028, 0.044, 0.016)),
          energyMat
        );
        win.position.set(side * 0.0132, 0, 0);
        magGroup.add(win);
      });
      wg.add(magGroup);

      const chargingHandle = new THREE.Group();
      const boltKnob = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0068, 0.0068, 0.032, 12)),
        satinTitanium
      );
      boltKnob.rotation.z = Math.PI / 2;
      chargingHandle.add(boltKnob);
      const chargingRestZ = 0.04;
      chargingHandle.position.set(0.026, 0.034, chargingRestZ);
      wg.add(chargingHandle);

      const ammoSegments = addRearAmmoGauge(wg, 0.045, 0.18, def.hex, darkAlloy, trackGeo, trackMat);

      addBolts([
        [0.0215, 0.036, 0.05],
        [-0.0215, 0.036, 0.05],
        [0.0215, -0.012, -0.18],
        [-0.0215, -0.012, -0.18],
      ]);

      return {
        group: wg,
        magGroup,
        magRestPos,
        chargingHandle,
        chargingRestZ,
        boltCarrier,
        boltRestZ,
        muzzleLocalPos: new THREE.Vector3(0, 0.02, -0.77),
        leftHandGripPos: new THREE.Vector3(-0.022, -0.038, -0.265),
        leftHandGripRot: new THREE.Euler(0.16, 0.38, 0.44),
        rightHandGripPos: new THREE.Vector3(0.021, -0.084, 0.082),
        rightHandGripRot: new THREE.Euler(0.28, -0.05, -0.14),
        energyMats,
        ammoSegments,
        opticHeightY: 0.095,
      };
    }
  };

  const rigs: Record<WeaponId, WeaponRig> = {
    pulse: buildWeapon('pulse'),
    rapid: buildWeapon('rapid'),
    precision: buildWeapon('precision'),
  };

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

  let currentQuality: GraphicsQuality = initialQuality;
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

    gunmetal.clearcoat = isLow ? 0 : isMed ? 0.1 : 0.16;
    gunmetal.envMapIntensity = isLow ? 0.75 : isMed ? 1.1 : 1.34;
    satinTitanium.clearcoat = isLow ? 0 : isMed ? 0.14 : 0.22;
    satinTitanium.anisotropy = isLow ? 0 : isMed ? 0.35 : 0.65;
    satinTitanium.envMapIntensity = isLow ? 0.85 : isMed ? 1.18 : 1.44;
    darkAlloy.envMapIntensity = isLow ? 0.72 : isMed ? 1.0 : 1.2;
    carbonFiber.clearcoat = isLow ? 0 : isMed ? 0.32 : 0.54;
    gloveMats.knuckleArmor.clearcoat = isLow ? 0 : isMed ? 0.28 : 0.44;
    opticGlass.clearcoat = isLow ? 0 : 1.0;

    mats.forEach((m) => {
      m.needsUpdate = true;
    });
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

  // Tuned lower-right framing (~22-28% screen width on 16:9 & mobile landscape, open crosshair, unclipped)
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

    // Gentle FOV compensation so changing Weapon FOV adjusts perspective depth without edge clipping
    const clampedFov = THREE.MathUtils.clamp(weaponFov, 40, 70);
    const fovRatio = Math.tan(THREE.MathUtils.degToRad(52 * 0.5)) / Math.tan(THREE.MathUtils.degToRad(clampedFov * 0.5));
    const depthComp = THREE.MathUtils.lerp(1, fovRatio, 0.62);

    if (aspect < 0.85) {
      // Portrait phone: cleanly tucked lower-right without clipping narrow edges
      responsivePosX = 0.088;
      responsivePosY = -0.184;
      responsivePosZ = -0.90 * depthComp;
      responsiveScale = 0.61;
      baseRot.set(0.044, 0.085, 0.014, 'YXZ');
    } else if (aspect < 1.35) {
      // Square / tablet / narrow split view
      responsivePosX = 0.245;
      responsivePosY = -0.148;
      responsivePosZ = -0.70 * depthComp;
      responsiveScale = 0.66;
      baseRot.set(0.042, 0.118, 0.015, 'YXZ');
    } else if (aspect >= 2.0) {
      // Ultra-wide mobile landscape (19.5:9 / 20:9): lower-right ~23-30% screen width
      responsivePosX = 0.372;
      responsivePosY = -0.136;
      responsivePosZ = -0.66 * depthComp;
      responsiveScale = 0.66;
      baseRot.set(0.042, 0.128, 0.015, 'YXZ');
    } else {
      // Standard 16:9 / 16:10 desktop & tablet landscape: lower-right ~24-30% screen width, both gloved hands visible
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

  /**
   * Optional runtime hook to swap any weapon slot to an external rigged `.glb`
   * asset matching the socket convention (`Muzzle`, `Magazine`, `ChargingHandle`,
   * `BoltCarrier`, `Optic`, `LeftGrip`, `RightGrip`). Falls back gracefully if load fails.
   */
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
    if (asset.leftGrip) rig.leftHandGripPos.copy(asset.leftGrip.position);
    if (asset.rightGrip) rig.rightHandGripPos.copy(asset.rightGrip.position);
    if (weaponId === currentWeapon) applyActiveWeaponVisuals(weaponId);
    return true;
  };

  const triggerRecoil = (strength = 1) => {
    recoilVel = Math.min(16.5, recoilVel + strength * 9.8);
    recoilKickZ = Math.min(0.052, recoilKickZ + 0.03 * strength);
    boltKickZ = 0.044;
    flashTimer = 0.046;
    muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    spawnMuzzleSmoke(strength > 1 ? 3 : 2);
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
              // Ignore corners behind near plane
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
    // Allow trailing forearm cuff edge near bottom-right corner (> 1.03 triggers clip)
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

    // Smooth weapon switching choreography
    if (switchState === 'out') {
      switchProgress = Math.min(1, switchProgress + dt * 6.2);
      if (switchProgress >= 1) {
        if (pendingWeapon) {
          applyActiveWeaponVisuals(pendingWeapon);
          pendingWeapon = null;
        }
        recoilAmt = 0;
        recoilVel = 0;
        recoilKickZ = 0;
        boltKickZ = 0;
        switchState = 'in';
      }
    } else if (switchState === 'in') {
      switchProgress = Math.max(0, switchProgress - dt * 5.2);
      if (switchProgress <= 0) {
        switchState = 'idle';
      }
    }

    // Second-order spring recoil kick & settle (crisp, non-jittery, zero exaggerated shake)
    const springK = currentWeapon === 'precision' ? 165 : currentWeapon === 'rapid' ? 230 : 195;
    const damping = currentWeapon === 'precision' ? 18.5 : 21;
    const accel = -springK * recoilAmt - damping * recoilVel;
    recoilVel += accel * dt;
    recoilAmt = Math.max(0, Math.min(0.22, recoilAmt + recoilVel * dt));
    recoilKickZ = THREE.MathUtils.damp(recoilKickZ, 0, 22, dt);
    boltKickZ = THREE.MathUtils.damp(boltKickZ, 0, 28, dt);

    // Muzzle flash fade
    flashTimer = Math.max(0, flashTimer - dt);
    const flashAlpha = flashTimer > 0 ? flashTimer / 0.046 : 0;
    flashMat.opacity = flashAlpha * 0.92;
    muzzleFlashGroup.scale.setScalar(0.56 + flashAlpha * 0.78);
    muzzleLight.intensity = flashAlpha * 4.2 * muzzleLightMult;

    // Quickly dissipating muzzle vapor puffs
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

    // Trigger finger slight squeeze on shot
    if (rightHand.triggerFinger) {
      rightHand.triggerFinger.rotation.x = 0.12 - recoilAmt * 1.25;
    }

    // Subtle organic idle breathing
    const motionMult = reducedMotion ? 0.25 : 1;
    const breathX = Math.sin(time * 1.32) * 0.0036 * motionMult;
    const breathY = Math.sin(time * 2.64) * 0.0032 * motionMult;
    const breathRoll = Math.sin(time * 1.32 + 0.6) * 0.0068 * motionMult;
    const breathPitch = Math.cos(time * 1.32) * 0.004 * motionMult;

    // Smoothly damped aim / device tilt sway & lateral strafe tilt (always damps cleanly back to idle)
    smoothSwayX = THREE.MathUtils.damp(smoothSwayX, moveSwayX, 9.5, dt);
    smoothSwayY = THREE.MathUtils.damp(smoothSwayY, moveSwayY, 9.5, dt);
    smoothStrafeRoll = THREE.MathUtils.damp(smoothStrafeRoll, strafeRatio * 0.026, 8.5, dt);

    // Subtle energy indicator modulation + diegetic 6-segment receiver ammo gauge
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

    // === Choreographed Reload Animation ===
    let reloadTiltX = 0;
    let reloadTiltY = 0;
    let reloadTiltZ = 0;
    let reloadDropY = 0;
    let chOffset = 0;

    _targetLeftPos.copy(rig.leftHandGripPos);
    _targetLeftRot.copy(rig.leftHandGripRot);

    rightHand.group.position.lerp(rig.rightHandGripPos, 1 - Math.exp(-16 * dt));
    rightHand.group.rotation.x = THREE.MathUtils.damp(rightHand.group.rotation.x, rig.rightHandGripRot.x, 16, dt);
    rightHand.group.rotation.y = THREE.MathUtils.damp(rightHand.group.rotation.y, rig.rightHandGripRot.y, 16, dt);
    rightHand.group.rotation.z = THREE.MathUtils.damp(rightHand.group.rotation.z, rig.rightHandGripRot.z, 16, dt);

    if (reloadProgress > 0) {
      const p = reloadProgress;
      const smooth = (t: number) => t * t * (3 - 2 * t);
      const env = Math.sin(Math.min(1, p * 1.04) * Math.PI);
      reloadDropY = -0.048 * env;
      reloadTiltX = -0.22 * env;
      reloadTiltY = 0.24 * env;
      reloadTiltZ = 0.44 * env;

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
          rig.magRestPos.z + drop * 0.03
        );
        rig.magGroup.rotation.x = -drop * 0.35;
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
          rig.magRestPos.z + (1 - lift) * 0.03
        );
        rig.magGroup.rotation.x = -(1 - lift) * 0.35;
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
    } else {
      rig.magGroup.position.copy(rig.magRestPos);
      rig.magGroup.rotation.set(0, 0, 0);
    }

    leftHand.group.position.lerp(_targetLeftPos, 1 - Math.exp(-22 * dt));
    leftHand.group.rotation.x = THREE.MathUtils.damp(leftHand.group.rotation.x, _targetLeftRot.x, 20, dt);
    leftHand.group.rotation.y = THREE.MathUtils.damp(leftHand.group.rotation.y, _targetLeftRot.y, 20, dt);
    leftHand.group.rotation.z = THREE.MathUtils.damp(leftHand.group.rotation.z, _targetLeftRot.z, 20, dt);

    rig.chargingHandle.position.z = rig.chargingRestZ + Math.max(chOffset, recoilKickZ * 0.65);
    rig.boltCarrier.position.z = rig.boltRestZ + Math.max(chOffset * 0.72, boltKickZ);

    const swEase = switchProgress * switchProgress * (3 - 2 * switchProgress);

    // Smooth ADS optic-to-center alignment
    const totalScale = responsiveScale * userScale;
    const adsPosX = 0;
    const adsPosY = -rig.opticHeightY * totalScale;
    const adsPosZ = currentWeapon === 'precision' ? -0.25 : -0.27;
    const hipSteady = 1 - adsBlend * 0.76;

    const restX = THREE.MathUtils.lerp(basePos.x, adsPosX, adsBlend);
    const restY = THREE.MathUtils.lerp(basePos.y, adsPosY, adsBlend);
    const restZ = THREE.MathUtils.lerp(basePos.z, adsPosZ, adsBlend);
    const restRotX = THREE.MathUtils.lerp(baseRot.x, 0, adsBlend);
    const restRotY = THREE.MathUtils.lerp(baseRot.y, 0, adsBlend);
    const restRotZ = THREE.MathUtils.lerp(baseRot.z, 0, adsBlend);

    // Subtle tactical sprint carry tuck + rhythmic running bob
    const spActive = sprintBlend * (1 - adsBlend) * (reloadProgress > 0 ? 0 : 1);
    const bobRate = spActive > 0.2 ? 10.6 : 7.0;
    const bobAmp =
      Math.max(moveSpeedRatio * 0.0068, spActive * 0.0125) * motionMult * (1 - adsBlend * 0.8);
    const bobX = Math.cos(time * bobRate * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(time * bobRate * 0.5)) * bobAmp * -1.05;

    swayGroup.position.set(
      restX +
        breathX * hipSteady +
        bobX -
        smoothSwayX * 0.022 * motionMult * hipSteady -
        spActive * 0.062,
      restY +
        breathY * hipSteady +
        bobY -
        smoothSwayY * 0.016 * motionMult * hipSteady +
        reloadDropY -
        swEase * 0.26 -
        spActive * 0.05,
      restZ + recoilKickZ * (1 - adsBlend * 0.35) + spActive * 0.026
    );

    swayGroup.rotation.set(
      restRotX +
        breathPitch * hipSteady +
        recoilAmt * (0.64 - adsBlend * 0.32) +
        reloadTiltX -
        swEase * 0.56 -
        smoothSwayY * 0.036 * motionMult * hipSteady -
        spActive * 0.13,
      restRotY +
        reloadTiltY -
        smoothSwayX * 0.065 * motionMult * hipSteady +
        spActive * 0.38,
      restRotZ +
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

  // Suppress unused variable warning for currentQuality
  void currentQuality;

  return {
    root,
    muzzlePoint,
    muzzleLight,
    setWeapon,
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
