import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { WeaponId } from '../types.ts';

/**
 * Standard named socket convention expected inside any external rigged `.glb`
 * weapon asset dropped into `/public/models/`.
 */
export interface WeaponGlbSockets {
  root: THREE.Group;
  muzzle?: THREE.Object3D;
  magazine?: THREE.Object3D;
  chargingHandle?: THREE.Object3D;
  optic?: THREE.Object3D;
  leftGrip?: THREE.Object3D;
  rightGrip?: THREE.Object3D;
  dispose: () => void;
}

/**
 * Optional external GLB URL registry.
 *
 * NOTE: No external `.glb` weapon models are currently bundled in this
 * repository, so every slot intentionally remains `null` and the upgraded
 * procedural PBR viewmodel serves as the live runtime asset with zero 404s.
 * To swap in a studio-rigged `.glb`, place the file under `public/models/`
 * and set its URL here.
 */
export const WEAPON_GLB_URLS: Partial<Record<WeaponId, string>> = {};

let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

/**
 * Loads an optional `.glb` first-person weapon asset and extracts standard
 * animation sockets (`Muzzle`, `Magazine`, `ChargingHandle`, `Optic`,
 * `LeftGrip`, `RightGrip`). Returns `null` cleanly on missing URL or load
 * failure so callers fall back to the procedural PBR rig without breaking gameplay.
 */
export async function loadWeaponGlbAsset(
  weaponId: WeaponId,
  overrideUrl?: string
): Promise<WeaponGlbSockets | null> {
  const url = overrideUrl ?? WEAPON_GLB_URLS[weaponId];
  if (!url) return null;

  try {
    const gltf = await getLoader().loadAsync(url);
    const root = gltf.scene;
    root.name = `glb_weapon_${weaponId}`;

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;
      }
    });

    const findSocket = (name: string): THREE.Object3D | undefined =>
      root.getObjectByName(name) ?? root.getObjectByName(name.toLowerCase());

    return {
      root,
      muzzle: findSocket('Muzzle'),
      magazine: findSocket('Magazine'),
      chargingHandle: findSocket('ChargingHandle'),
      optic: findSocket('Optic'),
      leftGrip: findSocket('LeftGrip'),
      rightGrip: findSocket('RightGrip'),
      dispose: () => {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mat = obj.material;
            if (Array.isArray(mat)) {
              mat.forEach((m) => m.dispose());
            } else if (mat) {
              mat.dispose();
            }
          }
        });
      },
    };
  } catch {
    return null;
  }
}
