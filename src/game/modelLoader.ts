import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AnimClip } from './types.ts';

export interface LoadedGlbCharacter {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<AnimClip, THREE.AnimationAction>>;
}

/**
 * Clean GLB loader hook for swapping in rigged external character models later.
 * Returns null gracefully when no asset URL is configured or loading fails,
 * so the procedural articulated rig acts as the reliable fallback.
 */
export async function tryLoadGlbCharacter(
  url: string | null | undefined,
): Promise<LoadedGlbCharacter | null> {
  if (!url) return null;

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const mixer = new THREE.AnimationMixer(root);
    const actions: Partial<Record<AnimClip, THREE.AnimationAction>> = {};
    for (const clip of gltf.animations) {
      const lower = clip.name.toLowerCase();
      if (lower.includes('idle')) actions.idle = mixer.clipAction(clip);
      else if (lower.includes('walk')) actions.walk = mixer.clipAction(clip);
      else if (lower.includes('run')) actions.run = mixer.clipAction(clip);
      else if (lower.includes('work') || lower.includes('type')) actions.work = mixer.clipAction(clip);
      else if (lower.includes('sit')) actions.sit = mixer.clipAction(clip);
    }

    return { root, mixer, actions };
  } catch {
    return null;
  }
}
