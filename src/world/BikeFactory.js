// Procedural sport motorcycle. The same builder produces:
//  - third-person showroom / attract-mode models
//  - the first-person cockpit (adds rider arms + gloves and keeps everything in view)

import * as THREE from 'three';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function wedge(w, h, d, { topX = 1, topZ = 1, topShiftZ = 0, bottomX = 1, bottomZ = 1 } = {}) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    if (y > 0) {
      x *= topX;
      z = z * topZ + topShiftZ;
    } else {
      x *= bottomX;
      z *= bottomZ;
    }
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

function tubeMesh(a, b, r, material, seg = 10, rEnd = null) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geom = new THREE.CylinderGeometry(rEnd ?? r, r, len, seg);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
  return mesh;
}

function sphereMesh(material, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0, seg = 18) {
  const geom = new THREE.SphereGeometry(1, seg, Math.max(8, Math.floor(seg * 0.7)));
  const mesh = new THREE.Mesh(geom, material);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}

function boxMesh(material, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}

function wedgeMesh(material, w, h, d, opts, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(wedge(w, h, d, opts), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}

function cylMesh(material, r, h, x, y, z, axis = 'x', seg = 14, r2 = null) {
  const geom = new THREE.CylinderGeometry(r2 ?? r, r, h, seg);
  if (axis === 'x') geom.rotateZ(Math.PI / 2);
  else if (axis === 'z') geom.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.set(x, y, z);
  return mesh;
}

let dashTexture = null;
function getDashTexture() {
  if (dashTexture) return dashTexture;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 112;
  const g = c.getContext('2d');
  g.fillStyle = '#031018';
  g.fillRect(0, 0, 256, 112);
  // Tach arc
  g.lineWidth = 12;
  g.strokeStyle = '#0e3a4a';
  g.beginPath();
  g.arc(128, 108, 78, Math.PI * 1.08, Math.PI * 1.92);
  g.stroke();
  const grad = g.createLinearGradient(40, 0, 220, 0);
  grad.addColorStop(0, '#35e6ff');
  grad.addColorStop(0.72, '#35e6ff');
  grad.addColorStop(0.88, '#ffbe3d');
  grad.addColorStop(1, '#ff4633');
  g.strokeStyle = grad;
  g.beginPath();
  g.arc(128, 108, 78, Math.PI * 1.08, Math.PI * 1.74);
  g.stroke();
  // Small bar gauge
  g.fillStyle = '#35e6ff';
  g.fillRect(36, 22, 46, 6);
  g.fillStyle = '#0e3a4a';
  g.fillRect(88, 22, 40, 6);
  g.fillStyle = '#ffbe3d';
  g.fillRect(174, 22, 46, 6);
  g.fillStyle = '#8ff2ff';
  g.font = 'bold 15px monospace';
  g.textAlign = 'center';
  g.fillText('APEX', 128, 48);
  dashTexture = new THREE.CanvasTexture(c);
  dashTexture.colorSpace = THREE.SRGBColorSpace;
  dashTexture.anisotropy = 4;
  return dashTexture;
}

function createMaterials(look) {
  return {
    primary: new THREE.MeshStandardMaterial({ color: look.primary, metalness: 0.55, roughness: 0.26, envMapIntensity: 1.2 }),
    secondary: new THREE.MeshStandardMaterial({ color: look.secondary, metalness: 0.5, roughness: 0.34, envMapIntensity: 1.05 }),
    accent: new THREE.MeshStandardMaterial({ color: look.accent, metalness: 0.42, roughness: 0.32, envMapIntensity: 1.05 }),
    metal: new THREE.MeshStandardMaterial({ color: look.metal, metalness: 0.92, roughness: 0.25, envMapIntensity: 1.25 }),
    exhaust: new THREE.MeshStandardMaterial({ color: look.exhaust, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.35 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1d21, metalness: 0.6, roughness: 0.45 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.93, metalness: 0.04 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.88, metalness: 0.04 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x9cc6e0,
      transparent: true,
      opacity: 0.3,
      roughness: 0.06,
      metalness: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xa9c2dd, metalness: 1.0, roughness: 0.04, envMapIntensity: 1.7 }),
    plate: new THREE.MeshStandardMaterial({ color: 0xe9e9e2, roughness: 0.6, metalness: 0.1 }),
    headlight: new THREE.MeshBasicMaterial({ color: 0xfff5da, toneMapped: false }),
    taillight: new THREE.MeshBasicMaterial({ color: 0xff2d1a, toneMapped: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffa62b, toneMapped: false }),
    jacket: new THREE.MeshStandardMaterial({ color: 0x1d2029, roughness: 0.86, metalness: 0.05 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x121318, roughness: 0.7, metalness: 0.12 }),
    screen: new THREE.MeshBasicMaterial({ map: getDashTexture(), toneMapped: false }),
  };
}

function buildWheel(M) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.242, 0.068, 12, 30).rotateY(Math.PI / 2), M.rubber);
  g.add(tire);
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.188, 0.021, 8, 26).rotateY(Math.PI / 2), M.exhaust));
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.376, 0.036), M.metal);
    spoke.rotation.x = (i * Math.PI) / 5;
    g.add(spoke);
  }
  g.add(cylMesh(M.metal, 0.055, 0.15, 0, 0, 0, 'x', 12));
  for (const side of [-1, 1]) {
    g.add(cylMesh(M.exhaust, 0.142, 0.012, side * 0.072, 0, 0, 'x', 20));
  }
  return g;
}

/**
 * Build a motorcycle model. Returns { root, steer, frontWheel, rearWheel }.
 * @param {object} bikeDef entry from data/bikes.js
 * @param {{firstPerson?: boolean}} opts
 */
export function createBikeModel(bikeDef, { firstPerson = false } = {}) {
  const M = createMaterials(bikeDef.look);
  const style = bikeDef.look.style;
  const naked = style === 'street';
  const isSuper = style === 'super';

  const root = new THREE.Group();
  root.name = `bike-${bikeDef.id}`;
  const chassis = new THREE.Group();
  root.add(chassis);

  // ------------------------------------------------------------------ Wheels
  const frontWheel = buildWheel(M);
  frontWheel.position.set(0, 0.31, -0.72);

  const rearWheel = buildWheel(M);
  rearWheel.position.set(0, 0.31, 0.7);
  chassis.add(rearWheel);

  // ------------------------------------------------------------------ Chassis
  // Engine
  chassis.add(boxMesh(M.dark, 0.34, 0.32, 0.46, 0, 0.45, 0.0));
  chassis.add(boxMesh(M.dark, 0.31, 0.2, 0.3, 0, 0.6, -0.12, 0.42, 0, 0));
  chassis.add(boxMesh(M.dark, 0.29, 0.1, 0.4, 0, 0.27, 0.02));
  for (const side of [-1, 1]) {
    chassis.add(cylMesh(M.exhaust, 0.122, 0.045, side * 0.195, 0.44, 0.02, 'x', 16));
    chassis.add(cylMesh(M.accent, 0.066, 0.055, side * 0.2, 0.44, 0.02, 'x', 14));
    // Cooling fin hints
    for (let i = 0; i < 3; i++) {
      chassis.add(boxMesh(M.metal, 0.36, 0.014, 0.05, 0, 0.555 + i * 0.045, -0.215 + i * 0.022, 0.42, 0, 0));
    }
  }

  // Frame beams
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(M.dark, 0.042, 0.078, 0.74, side * 0.152, 0.67, -0.14, 0.687, 0, 0));
    // Swingarm
    chassis.add(boxMesh(M.metal, 0.046, 0.072, 0.6, side * 0.128, 0.385, 0.42, 0.245, 0, 0));
  }
  // Chain + sprocket
  chassis.add(boxMesh(M.dark, 0.022, 0.036, 0.58, 0.148, 0.352, 0.42, 0.245, 0, 0));
  chassis.add(cylMesh(M.metal, 0.105, 0.02, 0.148, 0.31, 0.7, 'x', 16));

  // Rear hugger
  chassis.add(boxMesh(M.dark, 0.17, 0.035, 0.36, 0, 0.6, 0.755, 0.32, 0, 0));

  // Belly pan / lower fairing
  if (!naked) {
    chassis.add(
      wedgeMesh(isSuper ? M.primary : M.secondary, 0.3, 0.16, 0.52, { bottomX: 0.55, bottomZ: 0.72 }, 0, 0.245, -0.13)
    );
    if (isSuper) {
      for (const side of [-1, 1]) {
        chassis.add(boxMesh(M.secondary, 0.02, 0.07, 0.42, side * 0.165, 0.26, -0.18));
      }
    }
  }

  // Exhaust
  const exA = V3(0.07, 0.33, -0.28);
  const exB = V3(0.15, 0.255, 0.02);
  const exC = V3(0.205, 0.37, 0.3);
  chassis.add(tubeMesh(exA, exB, 0.032, M.exhaust, 9));
  chassis.add(tubeMesh(exB, exC, 0.034, M.exhaust, 9));
  const muA = V3(0.225, 0.39, 0.33);
  const muB = V3(0.252, 0.51, 0.88);
  chassis.add(tubeMesh(muA, muB, 0.062, M.exhaust, 14, 0.078));
  chassis.add(tubeMesh(V3(0.252, 0.51, 0.88), V3(0.258, 0.528, 0.96), 0.066, M.dark, 14));
  if (naked) {
    // second stubby muffler on the left
    const mA = V3(-0.225, 0.37, 0.36);
    const mB = V3(-0.252, 0.47, 0.78);
    chassis.add(tubeMesh(V3(-0.15, 0.33, 0.25), V3(-0.225, 0.37, 0.36), 0.036, M.exhaust, 9));
    chassis.add(tubeMesh(mA, mB, 0.06, M.exhaust, 14, 0.07));
    chassis.add(tubeMesh(mB, V3(-0.256, 0.484, 0.86), 0.06, M.dark, 14));
  }

  // Tank (two-tone + centre stripe)
  chassis.add(sphereMesh(M.secondary, 0.242, 0.11, 0.31, 0, 0.8, -0.07));
  chassis.add(sphereMesh(M.primary, 0.236, 0.156, 0.315, 0, 0.862, -0.07));
  chassis.add(sphereMesh(M.accent, 0.062, 0.16, 0.32, 0, 0.864, -0.07));
  chassis.add(cylMesh(M.metal, 0.035, 0.022, 0, 1.021, 0.0, 'y', 14));
  chassis.add(boxMesh(M.dark, 0.2, 0.085, 0.13, 0, 0.895, -0.33, 0.42, 0, 0));

  // Seat + tail
  chassis.add(boxMesh(M.seat, 0.3, 0.085, 0.44, 0, 0.925, 0.35, -0.05, 0, 0));
  chassis.add(boxMesh(M.seat, 0.255, 0.075, 0.24, 0, 0.985, 0.64, -0.12, 0, 0));
  chassis.add(
    wedgeMesh(M.primary, 0.27, 0.14, 0.5, { topX: 0.55, topZ: 0.72, topShiftZ: -0.05 }, 0, 1.0, 0.76, -0.22, 0, 0)
  );
  chassis.add(
    wedgeMesh(M.primary, 0.2, 0.11, 0.25, { topX: 0.4, topZ: 0.42, topShiftZ: -0.03 }, 0, 1.072, 1.025, -0.34, 0, 0)
  );
  chassis.add(boxMesh(M.secondary, 0.225, 0.028, 0.22, 0, 1.045, 0.9, -0.28, 0, 0));
  // Taillight + signals
  chassis.add(boxMesh(M.taillight, 0.125, 0.042, 0.03, 0, 1.078, 1.14, -0.34, 0, 0));
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(M.amber, 0.05, 0.028, 0.035, side * 0.15, 1.0, 1.1, 0, 0, 0));
    chassis.add(tubeMesh(V3(side * 0.1, 0.985, 1.07), V3(side * 0.15, 1.0, 1.1), 0.01, M.dark, 6));
  }
  // Plate holder + plate
  chassis.add(boxMesh(M.dark, 0.15, 0.03, 0.28, 0, 0.86, 1.05, 0.62, 0, 0));
  chassis.add(boxMesh(M.plate, 0.155, 0.09, 0.014, 0, 0.765, 1.135, 0.62, 0, 0));
  chassis.add(boxMesh(M.dark, 0.17, 0.02, 0.04, 0, 0.805, 1.165, 0.62, 0, 0));

  // Side fairings / shrouds
  if (!naked) {
    const fw = isSuper ? 0.085 : 0.075;
    const fh = isSuper ? 0.38 : 0.34;
    for (const side of [-1, 1]) {
      chassis.add(
        wedgeMesh(
          M.primary,
          fw,
          fh,
          0.72,
          { topX: 0.7, topZ: 0.78, bottomZ: 0.86, bottomX: 0.85 },
          side * 0.208,
          0.585,
          -0.18,
          0,
          side * -0.05,
          side * -0.2
        )
      );
      // Accent lower blade
      chassis.add(boxMesh(M.accent, 0.024, 0.075, 0.5, side * 0.248, 0.47, -0.2, 0, 0, side * -0.2));
      // Dark intake vent
      chassis.add(boxMesh(M.dark, 0.02, 0.1, 0.24, side * 0.252, 0.585, -0.22, 0, 0, side * -0.2));
      if (isSuper) {
        // Winglet
        chassis.add(boxMesh(M.accent, 0.12, 0.022, 0.16, side * 0.275, 0.63, -0.36, 0, side * 0.35, side * 0.12));
      }
    }
  } else {
    for (const side of [-1, 1]) {
      chassis.add(
        wedgeMesh(M.primary, 0.07, 0.24, 0.34, { topX: 0.65, topZ: 0.68 }, side * 0.19, 0.68, -0.22, 0, side * 0.08, side * -0.16)
      );
      chassis.add(boxMesh(M.dark, 0.02, 0.08, 0.18, side * 0.226, 0.645, -0.2, 0, 0, side * -0.16));
    }
  }
  // Radiator
  chassis.add(boxMesh(M.dark, 0.3, 0.25, 0.05, 0, 0.6, -0.37));

  // ------------------------------------------------------------------ Steering assembly
  const PIVOT = V3(0, 0.94, -0.44);
  const steer = new THREE.Group();
  const steerParts = [];
  const addS = (m) => {
    steerParts.push(m);
    return m;
  };

  // Forks (rake angle 0.42 rad)
  for (const side of [-1, 1]) {
    const x = side * 0.095;
    // lower slider
    addS(tubeMesh(V3(x, 0.325, -0.714), V3(x, 0.63, -0.578), 0.035, M.dark, 12));
    // upper stanchion
    addS(tubeMesh(V3(x, 0.63, -0.578), V3(x, 0.915, -0.446), 0.025, M.metal, 12));
    // fork cap
    addS(cylMesh(M.accent, 0.031, 0.032, x, 0.922, -0.443, 'y', 12));
    // brake caliper
    addS(boxMesh(M.accent, 0.05, 0.13, 0.1, side * 0.118, 0.37, -0.655, 0.42, 0, 0));
  }
  // Triple clamps
  addS(boxMesh(M.dark, 0.265, 0.045, 0.115, 0, 0.892, -0.457, 0.42, 0, 0));
  addS(boxMesh(M.dark, 0.265, 0.045, 0.115, 0, 0.6, -0.6 - 0.0, 0.42, 0, 0));

  // Front fender (arc)
  {
    const fenderGeom = new THREE.TorusGeometry(0.338, 0.032, 6, 18, Math.PI * 0.8).rotateY(Math.PI / 2);
    const fender = new THREE.Mesh(fenderGeom, M.primary);
    fender.position.set(0, 0.31, -0.72);
    addS(fender);
    // fender accent tip
    const tip = new THREE.Mesh(new THREE.TorusGeometry(0.338, 0.036, 6, 6, Math.PI * 0.14).rotateY(Math.PI / 2), M.accent);
    tip.position.set(0, 0.31, -0.72);
    tip.rotation.x = Math.PI * 0.68;
    addS(tip);
  }

  // Nose / headlight
  if (!naked) {
    addS(sphereMesh(M.primary, 0.2, 0.135, 0.22, 0, 0.83, -0.66));
    for (const side of [-1, 1]) {
      addS(
        wedgeMesh(M.primary, 0.085, 0.2, 0.34, { topX: 0.7, topZ: 0.7, bottomZ: 0.82 }, side * 0.175, 0.77, -0.58, 0, side * -0.3, side * -0.08)
      );
      addS(boxMesh(M.accent, 0.02, 0.05, 0.2, side * 0.215, 0.7, -0.62, 0, side * -0.3, 0));
      addS(boxMesh(M.amber, 0.05, 0.03, 0.03, side * 0.215, 0.745, -0.72, 0, side * -0.3, 0));
    }
    addS(boxMesh(M.dark, 0.22, 0.1, 0.08, 0, 0.822, -0.79, -0.12, 0, 0));
    addS(boxMesh(M.headlight, 0.125, 0.052, 0.03, 0, 0.826, -0.835, -0.12, 0, 0));
    for (const side of [-1, 1]) {
      addS(boxMesh(M.headlight, 0.034, 0.078, 0.03, side * 0.095, 0.83, -0.826, -0.12, side * 0.3, side * -0.15));
    }
    // Windscreen
    const ws = boxMesh(M.glass, isSuper ? 0.32 : 0.3, isSuper ? 0.26 : 0.23, 0.015, 0, isSuper ? 1.005 : 0.995, -0.607, 0.82, 0, 0);
    addS(ws);
  } else {
    // Round headlight + small flyscreen
    addS(cylMesh(M.dark, 0.102, 0.12, 0, 0.82, -0.74, 'z', 20));
    addS(cylMesh(M.headlight, 0.08, 0.025, 0, 0.82, -0.803, 'z', 20));
    addS(cylMesh(M.accent, 0.105, 0.03, 0, 0.82, -0.71, 'z', 20));
    addS(boxMesh(M.glass, 0.24, 0.14, 0.015, 0, 0.955, -0.625, 0.52, 0, 0));
    for (const side of [-1, 1]) {
      addS(tubeMesh(V3(side * 0.12, 0.87, -0.7), V3(side * 0.2, 0.86, -0.7), 0.012, M.dark, 6));
      addS(boxMesh(M.amber, 0.055, 0.032, 0.032, side * 0.21, 0.86, -0.7));
    }
  }

  // Handlebar geometry per style
  const gripPoints = [];
  if (!naked) {
    for (const side of [-1, 1]) {
      const barA = V3(side * 0.1, 0.915, -0.452);
      const barB = V3(side * 0.305, 0.931, -0.366);
      addS(tubeMesh(barA, barB, 0.016, M.metal, 10));
      const gripA = V3(side * 0.222, 0.925, -0.399);
      const gripB = V3(side * 0.318, 0.931, -0.36);
      addS(tubeMesh(gripA, gripB, 0.024, M.rubber, 12));
      addS(sphereMesh(M.accent, 0.022, 0.022, 0.022, side * 0.326, 0.932, -0.357, 0, 0, 0, 10));
      // brake / clutch lever
      addS(tubeMesh(V3(side * 0.225, 0.936, -0.43), V3(side * 0.355, 0.928, -0.452), 0.007, M.metal, 8));
      addS(tubeMesh(V3(side * 0.205, 0.93, -0.42), V3(side * 0.235, 0.94, -0.432), 0.011, M.dark, 8));
      gripPoints.push({ side, a: gripA, b: gripB });
    }
  } else {
    const l = V3(-0.36, 0.995, -0.398);
    const l2 = V3(-0.13, 1.02, -0.44);
    const r2 = V3(0.13, 1.02, -0.44);
    const r = V3(0.36, 0.995, -0.398);
    addS(tubeMesh(l, l2, 0.016, M.metal, 10));
    addS(tubeMesh(l2, r2, 0.018, M.metal, 10));
    addS(tubeMesh(r2, r, 0.016, M.metal, 10));
    for (const side of [-1, 1]) {
      addS(tubeMesh(V3(side * 0.075, 0.88, -0.452), V3(side * 0.075, 1.018, -0.438), 0.024, M.dark, 10));
      const gripA = V3(side * 0.222, 1.012, -0.425);
      const gripB = V3(side * 0.338, 0.999, -0.402);
      addS(tubeMesh(gripA, gripB, 0.025, M.rubber, 12));
      addS(sphereMesh(M.accent, 0.024, 0.024, 0.024, side * 0.346, 0.998, -0.4, 0, 0, 0, 10));
      addS(tubeMesh(V3(side * 0.232, 1.022, -0.44), V3(side * 0.36, 1.008, -0.465), 0.007, M.metal, 8));
      gripPoints.push({ side, a: gripA, b: gripB });
    }
  }

  // Mirrors
  for (const side of [-1, 1]) {
    addS(tubeMesh(V3(side * 0.19, 0.945, -0.49), V3(side * 0.365, 1.082, -0.452), 0.013, M.dark, 8));
    addS(sphereMesh(naked ? M.dark : M.primary, 0.092, 0.058, 0.03, side * 0.405, 1.1, -0.432, 0, side * -0.22, 0));
    addS(sphereMesh(M.mirror, 0.079, 0.048, 0.01, side * 0.4, 1.097, -0.411, 0, side * -0.22, 0));
  }

  // Dashboard
  addS(boxMesh(M.dark, 0.215, 0.095, 0.065, 0, 1.0, -0.458, -0.5, 0, 0));
  {
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.172, 0.068), M.screen);
    screen.position.set(0, 1.021, -0.429);
    screen.rotation.x = -0.5;
    addS(screen);
    const bezel = boxMesh(M.accent, 0.226, 0.012, 0.075, 0, 1.0, -0.474, -0.5, 0, 0);
    // (placed as thin accent lip above the screen)
    bezel.position.set(0, 1.046, -0.452);
    addS(bezel);
  }

  // Shift steering parts so the group pivots around the headstock
  for (const part of steerParts) {
    part.position.sub(PIVOT);
    steer.add(part);
  }
  frontWheel.position.sub(PIVOT);
  steer.add(frontWheel);
  steer.position.copy(PIVOT);
  root.add(steer);

  // ------------------------------------------------------------------ Rider arms (first person only)
  if (firstPerson) {
    for (const gp of gripPoints) {
      const side = gp.side;
      const shoulder = V3(side * 0.34, 1.275, 0.34);
      const elbow = V3(side * 0.395, 1.085, 0.03);
      const gripCenter = new THREE.Vector3().addVectors(gp.a, gp.b).multiplyScalar(0.5);
      const wrist = V3(gripCenter.x + side * 0.02, gripCenter.y + 0.045, gripCenter.z + 0.095);

      chassis.add(tubeMesh(shoulder, elbow, 0.064, M.jacket, 14, 0.058));
      chassis.add(sphereMesh(M.jacket, 0.064, 0.064, 0.07, elbow.x, elbow.y, elbow.z, 0, 0, 0, 12));
      chassis.add(tubeMesh(elbow, wrist, 0.055, M.jacket, 14, 0.047));
      // Glove cuff
      const cuffA = new THREE.Vector3().lerpVectors(elbow, wrist, 0.78);
      chassis.add(tubeMesh(cuffA, wrist, 0.058, M.glove, 12, 0.056));
      // Glove hand on the grip
      const dir = new THREE.Vector3().subVectors(gp.b, gp.a);
      const theta = Math.atan2(dir.z, dir.x);
      const hand = boxMesh(M.glove, 0.108, 0.082, 0.108, gripCenter.x, gripCenter.y + 0.004, gripCenter.z, 0, -side * theta, 0);
      chassis.add(hand);
      // Knuckle guard (accent)
      const knuckle = boxMesh(M.accent, 0.082, 0.026, 0.036, gripCenter.x, gripCenter.y + 0.044, gripCenter.z + 0.028, 0, -side * theta, 0);
      chassis.add(knuckle);
    }
  }

  // Shadows
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = obj.material !== M.glass && obj.material !== M.screen;
      obj.receiveShadow = false;
      if (obj.material === M.mirror) obj.castShadow = false;
    }
  });

  return { root, steer, frontWheel, rearWheel, materials: M };
}
