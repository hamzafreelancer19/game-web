import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AvatarId } from '../types.ts';

export type AvatarAnimState = 'idle' | 'move' | 'aim' | 'hit' | 'eliminate' | 'respawn';

export interface LoadedAvatarGlb {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: Partial<Record<AvatarAnimState, THREE.AnimationAction>>;
  muzzle?: THREE.Object3D;
  head?: THREE.Object3D;
  rightHand?: THREE.Object3D;
  setAnimState: (state: AvatarAnimState, fadeSec?: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

/**
 * Optional external GLB character model registry.
 *
 * NOTE: No photorealistic `.glb` human character models are bundled inside this
 * repository, so every slot intentionally remains `null` to prevent 404 requests.
 * To upgrade to studio-rigged skeletal avatars, place mobile-optimized GLB files
 * in `public/models/avatars/` and set their paths below:
 *   - male_vanguard:  '/models/avatars/vanguard_male.glb'
 *   - female_specter: '/models/avatars/specter_female.glb'
 *
 * Recommended animation clip names inside each GLB:
 *   Idle, Move (or Run / Walk), Aim, Hit, Eliminate (or Death), Respawn
 * Optional named socket empties:
 *   Muzzle, Head, RightHand
 */
export const AVATAR_GLB_URLS: Partial<Record<AvatarId, string>> = {};

let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

const CLIP_MATCHERS: Record<AvatarAnimState, RegExp> = {
  idle: /idle|stand|breath/i,
  move: /run|walk|move|locomotion|jog/i,
  aim: /aim|ads|shoot|fire/i,
  hit: /hit|flinch|damage|hurt/i,
  eliminate: /death|elim|die|down|fall/i,
  respawn: /respawn|spawn|rise|standup/i,
};

/**
 * Loads an optional skeletal `.glb` character model and prepares cross-fade
 * animation blending across standard shooter states. Returns `null` cleanly
 * when no URL is configured or loading fails, letting callers fall back to the
 * improved procedural operator rig with zero console noise or broken gameplay.
 */
export async function loadAvatarGlbAsset(
  avatarId: AvatarId,
  overrideUrl?: string
): Promise<LoadedAvatarGlb | null> {
  const url = overrideUrl ?? AVATAR_GLB_URLS[avatarId];
  if (!url) return null;

  try {
    const gltf = await getLoader().loadAsync(url);
    const root = gltf.scene;
    root.name = `glb_avatar_${avatarId}`;

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = true;
      }
    });

    const findSocket = (name: string): THREE.Object3D | undefined =>
      root.getObjectByName(name) ?? root.getObjectByName(name.toLowerCase());

    const mixer = gltf.animations.length > 0 ? new THREE.AnimationMixer(root) : null;
    const clips: Partial<Record<AvatarAnimState, THREE.AnimationAction>> = {};
    if (mixer) {
      for (const state of Object.keys(CLIP_MATCHERS) as AvatarAnimState[]) {
        const match = gltf.animations.find((clip) => CLIP_MATCHERS[state].test(clip.name));
        if (match) {
          const action = mixer.clipAction(match);
          if (state === 'hit' || state === 'eliminate' || state === 'respawn') {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = state === 'eliminate';
          }
          clips[state] = action;
        }
      }
    }

    let currentState: AvatarAnimState | null = null;
    let currentAction: THREE.AnimationAction | null = null;

    const setAnimState = (state: AvatarAnimState, fadeSec = 0.16) => {
      if (!mixer) return;
      const next = clips[state] ?? clips.idle;
      if (!next || (state === currentState && next === currentAction)) return;
      next.reset();
      next.fadeIn(fadeSec);
      next.play();
      if (currentAction && currentAction !== next) {
        currentAction.fadeOut(fadeSec);
      }
      currentAction = next;
      currentState = state;
    };

    if (clips.idle) setAnimState('idle', 0);

    return {
      root,
      mixer,
      clips,
      muzzle: findSocket('Muzzle'),
      head: findSocket('Head'),
      rightHand: findSocket('RightHand'),
      setAnimState,
      update: (dt: number) => {
        mixer?.update(dt);
      },
      dispose: () => {
        mixer?.stopAllAction();
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mat = obj.material;
            if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
            else mat?.dispose();
          }
        });
      },
    };
  } catch {
    return null;
  }
}
