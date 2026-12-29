// Realistic traffic car models.
// Loads the optimised per-car GLBs in public/models/cars/ (built from the Sketchfab
// "Generic passenger car pack" by Comrade1280, CC-BY-4.0 — see tools/build_car_models.mjs)
// and hands out lightweight scene clones that share geometry, materials and textures.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Model ids produced by tools/build_car_models.mjs (file = `${id}.glb`). */
export const CAR_MODEL_IDS = [
  'hatchback',
  'compact',
  'sedan',
  'coupe',
  'wagon',
  'sport',
  'suv',
  'offroad',
  'pickup',
  'minivan',
];

/** id -> { template: THREE.Group, dims: { length, width, height } } */
const registry = new Map();
let loadingPromise = null;

function modelsBaseUrl() {
  const base = (import.meta.env && import.meta.env.BASE_URL) || './';
  return base.endsWith('/') ? base : `${base}/`;
}

function prepareTemplate(scene) {
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    // Node names from the converter: Body, Glass, Optics, Wheels, Rims.
    const role = o.name;
    const solid = role === 'Body' || role === 'Wheels' || role === 'Rims';
    o.castShadow = solid;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      // The game scene uses a dim 0.55 global environment; metallic paint needs a bit more
      // image-based light here to keep the bodies from going flat/dark in the shade.
      if (role === 'Body' || role === 'Wheels' || role === 'Rims') m.envMapIntensity = 1.45;
      else if (role === 'Glass') {
        m.envMapIntensity = 1.25;
        m.depthWrite = false;
      } else if (role === 'Optics') m.envMapIntensity = 0.85;
    }
  });
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  return {
    template: scene,
    dims: { length: size.z, width: size.x, height: size.y },
  };
}

/**
 * Load every car model once. Individual failures are non-fatal: that model just falls back to
 * the procedural vehicle for its traffic type. Never rejects.
 * @param {{onProgress?: (fraction: number, id: string) => void}} [opts]
 */
export function loadCarModels({ onProgress } = {}) {
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    const loader = new GLTFLoader();
    let done = 0;
    await Promise.all(
      CAR_MODEL_IDS.map(async (id) => {
        try {
          const gltf = await loader.loadAsync(`${modelsBaseUrl()}models/cars/${id}.glb`);
          registry.set(id, prepareTemplate(gltf.scene));
        } catch (err) {
          console.warn(`[Apex Rider] Car model "${id}" failed to load; using procedural fallback.`, err);
        } finally {
          done++;
          if (onProgress) onProgress(done / CAR_MODEL_IDS.length, id);
        }
      })
    );
    return registry;
  })();
  return loadingPromise;
}

export function hasCarModel(id) {
  return registry.has(id);
}

export function getCarModelDims(id) {
  const entry = registry.get(id);
  return entry ? entry.dims : null;
}

/** Fresh vehicle group for a loaded model (geometry/materials shared with the template). */
export function createCarModelMesh(id) {
  const entry = registry.get(id);
  if (!entry) return null;
  return entry.template.clone(true);
}

/** Number of loaded models (debug helper). */
export function getLoadedCarModelCount() {
  return registry.size;
}
