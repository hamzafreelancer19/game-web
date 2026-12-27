import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { WeaponId } from '../types.ts';

/**
 * Standard named socket convention expected inside any external rigged `.glb`
 * weapon asset dropped into `/public/models/weapons/`.
 */
export interface WeaponGlbSockets {
  root: THREE.Group;
  muzzle?: THREE.Object3D;
  magazine?: THREE.Object3D;
  chargingHandle?: THREE.Object3D;
  boltHandle?: THREE.Object3D;
  slide?: THREE.Object3D;
  optic?: THREE.Object3D;
  leftGrip?: THREE.Object3D;
  rightGrip?: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  clips: Partial<Record<'idle' | 'fire' | 'reload' | 'inspect' | 'switch_in', THREE.AnimationAction>>;
  meshCount: number;
  triangleCount: number;
  dispose: () => void;
}

/**
 * Optional external GLB URL registry.
 *
 * No external `.glb` weapon files are bundled in `public/models/weapons/` yet,
 * so every slot remains `undefined` and the studio-grade procedural PBR rigs
 * render cleanly with zero 404 network errors. Dropping a `.glb` under
 * `public/models/weapons/` and setting its URL here will activate GLTF/DRACO/KTX2 loading.
 */
export const WEAPON_GLB_URLS: Partial<Record<WeaponId, string>> = {};

let sharedDraco: DRACOLoader | null = null;
let sharedKtx2: KTX2Loader | null = null;

function createConfiguredLoader(onProgress?: (pct: number, itemUrl: string) => void): GLTFLoader {
  const manager = new THREE.LoadingManager();
  if (onProgress) {
    manager.onProgress = (itemUrl, loaded, total) => {
      const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      onProgress(pct, itemUrl);
    };
  }

  const loader = new GLTFLoader(manager);
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader();
    sharedDraco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  }
  loader.setDRACOLoader(sharedDraco);
  if (sharedKtx2) {
    loader.setKTX2Loader(sharedKtx2);
  }
  return loader;
}

export function configureWeaponAssetLoaders(renderer: THREE.WebGLRenderer): void {
  if (!sharedKtx2) {
    sharedKtx2 = new KTX2Loader();
    sharedKtx2.setTranscoderPath('https://www.gstatic.com/basis-universal/versioned/decoders/1.0.0/');
  }
  sharedKtx2.detectSupport(renderer);
}

/**
 * Loads an optional `.glb` first-person weapon asset with DRACO + KTX2 support,
 * LoadingManager progress events, AnimationClip extraction, and socket binding.
 * Returns `null` cleanly when no URL is configured or loading fails.
 */
export async function loadWeaponGlbAsset(
  weaponId: WeaponId,
  overrideUrl?: string,
  onProgress?: (pct: number, itemUrl: string) => void
): Promise<WeaponGlbSockets | null> {
  const url = overrideUrl ?? WEAPON_GLB_URLS[weaponId];
  if (!url) return null;

  try {
    const loader = createConfiguredLoader(onProgress);
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    root.name = `glb_weapon_${weaponId}`;

    let meshCount = 0;
    let triangleCount = 0;

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        const geo = obj.geometry;
        if (geo) {
          if (geo.index) {
            triangleCount += Math.round(geo.index.count / 3);
          } else if (geo.attributes.position) {
            triangleCount += Math.round(geo.attributes.position.count / 3);
          }
        }
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;
      }
    });

    const findSocket = (name: string): THREE.Object3D | undefined =>
      root.getObjectByName(name) ?? root.getObjectByName(name.toLowerCase());

    let mixer: THREE.AnimationMixer | undefined;
    const clips: WeaponGlbSockets['clips'] = {};
    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(root);
      for (const clip of gltf.animations) {
        const key = clip.name.toLowerCase();
        if (key.includes('idle')) clips.idle = mixer.clipAction(clip);
        else if (key.includes('fire') || key.includes('shoot')) clips.fire = mixer.clipAction(clip);
        else if (key.includes('reload')) clips.reload = mixer.clipAction(clip);
        else if (key.includes('inspect')) clips.inspect = mixer.clipAction(clip);
        else if (key.includes('switch') || key.includes('draw')) clips.switch_in = mixer.clipAction(clip);
      }
    }

    onProgress?.(100, url);

    return {
      root,
      muzzle: findSocket('Muzzle'),
      magazine: findSocket('Magazine'),
      chargingHandle: findSocket('ChargingHandle'),
      boltHandle: findSocket('BoltHandle'),
      slide: findSocket('Slide'),
      optic: findSocket('Optic'),
      leftGrip: findSocket('LeftGrip'),
      rightGrip: findSocket('RightGrip'),
      mixer,
      clips,
      meshCount,
      triangleCount,
      dispose: () => {
        mixer?.stopAllAction();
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
