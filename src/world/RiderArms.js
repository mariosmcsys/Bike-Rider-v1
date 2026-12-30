// Rider forearms + gloves for the first-person cockpit view. Shared by the procedural
// bikes and the imported GSX-R 600 model so both cockpits show the rider's hands on the grips.

import * as THREE from 'three';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function tube(a, b, r, material, seg = 14, rEnd = null) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rEnd ?? r, r, len, seg), material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
  return mesh;
}

function ellipsoid(material, sx, sy, sz, x, y, z, seg = 12) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.max(8, Math.floor(seg * 0.7))), material);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  return mesh;
}

function box(material, w, h, d, x, y, z, ry = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  return mesh;
}

/**
 * @param {{side:number, a:THREE.Vector3, b:THREE.Vector3}[]} grips handlebar grip segments
 * @param {{jacket?: THREE.Material, glove?: THREE.Material, accent?: THREE.Material}} [materials]
 */
export function createRiderArms(grips, materials = {}) {
  const jacket =
    materials.jacket ||
    new THREE.MeshStandardMaterial({ color: 0x1d2029, roughness: 0.86, metalness: 0.05 });
  const glove =
    materials.glove ||
    new THREE.MeshStandardMaterial({ color: 0x121318, roughness: 0.7, metalness: 0.12 });
  const accent =
    materials.accent ||
    new THREE.MeshStandardMaterial({ color: 0xf3f1ea, metalness: 0.42, roughness: 0.32, envMapIntensity: 1.05 });

  const group = new THREE.Group();
  group.name = 'rider-arms';

  for (const gp of grips) {
    const side = gp.side;
    const shoulder = V3(side * 0.34, 1.275, 0.34);
    const elbow = V3(side * 0.395, 1.085, 0.03);
    const gripCenter = new THREE.Vector3().addVectors(gp.a, gp.b).multiplyScalar(0.5);
    const wrist = V3(gripCenter.x + side * 0.02, gripCenter.y + 0.045, gripCenter.z + 0.095);

    group.add(tube(shoulder, elbow, 0.064, jacket, 14, 0.058));
    group.add(ellipsoid(jacket, 0.064, 0.064, 0.07, elbow.x, elbow.y, elbow.z, 12));
    group.add(tube(elbow, wrist, 0.055, jacket, 14, 0.047));
    // Glove cuff
    const cuffA = new THREE.Vector3().lerpVectors(elbow, wrist, 0.78);
    group.add(tube(cuffA, wrist, 0.058, glove, 12, 0.056));
    // Glove hand on the grip
    const dir = new THREE.Vector3().subVectors(gp.b, gp.a);
    const theta = Math.atan2(dir.z, dir.x);
    group.add(box(glove, 0.108, 0.082, 0.108, gripCenter.x, gripCenter.y + 0.004, gripCenter.z, -side * theta));
    // Knuckle guard (accent)
    group.add(
      box(accent, 0.082, 0.026, 0.036, gripCenter.x, gripCenter.y + 0.044, gripCenter.z + 0.028, -side * theta)
    );
  }

  return group;
}
