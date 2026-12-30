// Imported motorcycle models. The starter bike uses the optimised Suzuki GSX-R 600 GLB in
// public/models/bike/ (built from the Sketchfab model by dragos12_, CC-BY-4.0 — see
// tools/build_bike_models.mjs); every other bike uses the procedural BikeFactory meshes.
// Loaded instances are lightweight clones that share geometry, materials and textures.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRiderArms } from './RiderArms.js';

/** bike id -> source file (all converted by tools/build_bike_models.mjs). */
export const BIKE_MODEL_FILES = {
  corsa150: '2017_suzuki_gsx-r_600.glb',
};

/** bike id -> { template: THREE.Group } */
const registry = new Map();
let loadingPromise = null;

function modelsBaseUrl() {
  const base = (import.meta.env && import.meta.env.BASE_URL) || './';
  return base.endsWith('/') ? base : `${base}/`;
}

// Approximate grip segments on the GSX-R cockpit (bike-local, front = -Z).
const GSXR_GRIPS = [
  { side: -1, a: new THREE.Vector3(-0.25, 0.935, -0.44), b: new THREE.Vector3(-0.335, 0.935, -0.42) },
  { side: 1, a: new THREE.Vector3(0.25, 0.935, -0.44), b: new THREE.Vector3(0.335, 0.935, -0.42) },
];

function prepareTemplate(scene) {
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.shared = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const transparent = mats.some((m) => m && m.transparent);
    const matName = mats.map((m) => (m && m.name) || '').join(' ');
    const glassy = /glass|mirror|gauge/i.test(matName);
    o.castShadow = !transparent && !glassy;
    o.receiveShadow = false;
    for (const m of mats) {
      if (!m) continue;
      // The game environment is fairly dim; give the painted fairings and metals enough IBL.
      if (/livery|cockpit|mechanics|rim|muffler|exmanifold|brake/i.test(m.name || '')) m.envMapIntensity = 1.25;
      else if (/tyre/i.test(m.name || '')) m.envMapIntensity = 0.7;
      else m.envMapIntensity = 1.0;
      if (m.name === 'mat_light516') m.emissiveIntensity = 1.25;
      if (m.transparent) {
        m.depthWrite = false;
        if (/glass/i.test(m.name || '')) m.side = THREE.DoubleSide;
      }
    }
    // The headlight / taillight / gauge meshes should not cast heavy shadows.
    if (/light|gauge/i.test(matName)) o.castShadow = false;
  });
}

/**
 * Load every imported bike model once. Failures are non-fatal: that bike falls back to
 * its procedural model. Never rejects.
 * @param {{onProgress?: (fraction: number, id: string) => void}} [opts]
 */
export function loadBikeModels({ onProgress } = {}) {
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    const loader = new GLTFLoader();
    const entries = Object.entries(BIKE_MODEL_FILES);
    let done = 0;
    await Promise.all(
      entries.map(async ([id, file]) => {
        try {
          const gltf = await loader.loadAsync(`${modelsBaseUrl()}models/bike/${encodeURIComponent(file)}`);
          prepareTemplate(gltf.scene);
          registry.set(id, { template: gltf.scene });
        } catch (err) {
          console.warn(`[Apex Rider] Bike model "${id}" failed to load; using procedural fallback.`, err);
        } finally {
          done++;
          if (onProgress) onProgress(done / entries.length, id);
        }
      })
    );
    return registry;
  })();
  return loadingPromise;
}

export function hasBikeModel(id) {
  return registry.has(id);
}

export function getLoadedBikeModelCount() {
  return registry.size;
}

/**
 * Create a fresh model instance for a loaded bike. Returns null when the bike has no
 * imported model (caller then builds the procedural bike).
 * @param {object} bikeDef
 * @param {{firstPerson?: boolean}} opts
 */
export function createLoadedBikeModel(bikeDef, { firstPerson = false } = {}) {
  const entry = registry.get(bikeDef.id);
  if (!entry) return null;

  const root = entry.template.clone(true);
  root.name = `bike-${bikeDef.id}`;
  const steer = root.getObjectByName('Steer') || new THREE.Group();
  const frontWheel = root.getObjectByName('FrontWheel') || new THREE.Group();
  const rearWheel = root.getObjectByName('RearWheel') || new THREE.Group();

  if (firstPerson) {
    const arms = createRiderArms(GSXR_GRIPS, {
      accent: new THREE.MeshStandardMaterial({ color: bikeDef.look.accent, metalness: 0.42, roughness: 0.32 }),
    });
    // Rider arms are owned by this instance (not shared with the template), so they are
    // safe to dispose when the bike is rebuilt.
    arms.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    root.add(arms);
  }

  return { root, steer, frontWheel, rearWheel, sharedResources: true, showroomSteer: 0 };
}
