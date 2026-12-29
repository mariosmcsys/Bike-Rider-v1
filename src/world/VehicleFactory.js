// Traffic vehicle factory: prefers the pre-built GLB car models (CarModels.js) and falls back
// to lightweight procedural vehicles (merged into two geometries: vertex-coloured body +
// emissive lights, 2 draw calls) for trucks/buses or if a model is unavailable.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEHICLE_SPECS } from '../data/traffic.js';
import { hasCarModel, getCarModelDims, createCarModelMesh } from './CarModels.js';

const C = {
  glass: 0x111a25,
  glassBlue: 0x1a2939,
  trim: 0x16181c,
  tire: 0x0b0b0d,
  hub: 0x9aa1ab,
  chrome: 0xc7ccd5,
  plate: 0xe8e8e2,
  tail: 0xff2412,
  head: 0xfff3d2,
  amber: 0xffa62b,
  taxiSign: 0xffe27a,
  bedLiner: 0x1d1f23,
};

const bodyMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.4,
  metalness: 0.35,
  envMapIntensity: 0.95,
});

const lightMaterial = new THREE.MeshBasicMaterial({
  vertexColors: true,
  toneMapped: false,
});

const _color = new THREE.Color();
const _matrix = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);

function makePart(geometry, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  let g = geometry;
  if (g.index) {
    const nonIndexed = g.toNonIndexed();
    g.dispose();
    g = nonIndexed;
  }
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _pos.set(x, y, z);
  _matrix.compose(_pos, _quat, _one);
  g.applyMatrix4(_matrix);

  _color.set(color);
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = _color.r;
    colors[i * 3 + 1] = _color.g;
    colors[i * 3 + 2] = _color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Box whose top / bottom faces can be independently scaled & shifted -> cabins, hoods, wedges. */
function taperedBox(w, h, d, { topX = 1, topZ = 1, topShiftZ = 0, bottomX = 1, bottomZ = 1, bottomShiftZ = 0 } = {}) {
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
      z = z * bottomZ + bottomShiftZ;
    }
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

class Builder {
  constructor() {
    this.body = [];
    this.lights = [];
  }
  _add(list, geometry, color, x, y, z, rx, ry, rz) {
    list.push(makePart(geometry, color, x, y, z, rx, ry, rz));
  }
  box(color, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    this._add(this.body, new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  tbox(color, w, h, d, opts, x, y, z, rx = 0, ry = 0, rz = 0) {
    this._add(this.body, taperedBox(w, h, d, opts), color, x, y, z, rx, ry, rz);
  }
  light(color, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    this._add(this.lights, new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  cyl(color, rBottom, length, x, y, z, axis = 'x', seg = 14, rTop = null, light = false) {
    const g = new THREE.CylinderGeometry(rTop ?? rBottom, rBottom, length, seg);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    else if (axis === 'z') g.rotateX(Math.PI / 2);
    this._add(light ? this.lights : this.body, g, color, x, y, z, 0, 0, 0);
  }
  wheels(W, r, positions, width = 0.24, inset = 0.09, dual = false) {
    for (const z of positions) {
      for (const side of [-1, 1]) {
        const x = side * (W / 2 - inset);
        const w = dual ? width * 1.9 : width;
        this.cyl(C.tire, r, w, x, r, z, 'x', 16);
        this.cyl(C.hub, r * 0.52, w + 0.025, x, r, z, 'x', 12);
      }
    }
  }
  finish() {
    if (!this.body.length) throw new Error('Empty vehicle geometry');
    const body = mergeGeometries(this.body, false);
    this.body.forEach((g) => g.dispose());
    let lights = null;
    if (this.lights.length) {
      lights = mergeGeometries(this.lights, false);
      this.lights.forEach((g) => g.dispose());
    }
    return { body, lights };
  }
}

// --------------------------------------------------------------------------- Cars

function buildPassengerCar(spec, palette, kind) {
  const b = new Builder();
  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const body = palette.body;
  const accent = palette.accent;

  const cfg = {
    sedan: {
      clearance: 0.26, belt: 0.87, wheelR: 0.33, axleF: 0.88, axleR: 0.88, wheelW: 0.24,
      lowerW: W * 0.99, lowerL: L * 0.99,
      cabBottomLen: L * 0.52, cabBottomZ: 0.32, cabTopLen: L * 0.3, cabShift: 0.26,
      cabBotX: 0.9, cabTopX: 0.73, mirrors: true,
    },
    hatch: {
      clearance: 0.26, belt: 0.9, wheelR: 0.33, axleF: 0.8, axleR: 0.72, wheelW: 0.24,
      lowerW: W * 0.99, lowerL: L * 0.98,
      cabBottomLen: L * 0.6, cabBottomZ: 0.28, cabTopLen: L * 0.44, cabShift: 0.24,
      cabBotX: 0.92, cabTopX: 0.76, mirrors: true,
    },
    taxi: {
      clearance: 0.26, belt: 0.87, wheelR: 0.33, axleF: 0.88, axleR: 0.88, wheelW: 0.24,
      lowerW: W * 0.99, lowerL: L * 0.99,
      cabBottomLen: L * 0.52, cabBottomZ: 0.32, cabTopLen: L * 0.3, cabShift: 0.26,
      cabBotX: 0.9, cabTopX: 0.73, mirrors: true, taxi: true,
    },
    suv: {
      clearance: 0.34, belt: 1.1, wheelR: 0.38, axleF: 0.96, axleR: 0.92, wheelW: 0.27,
      lowerW: W * 0.99, lowerL: L * 0.98,
      cabBottomLen: L * 0.63, cabBottomZ: 0.3, cabTopLen: L * 0.5, cabShift: 0.28,
      cabBotX: 0.93, cabTopX: 0.8, mirrors: true,
    },
  }[kind];

  const { clearance, belt } = cfg;
  const bodyH = belt - clearance;

  // Lower body
  b.tbox(body, cfg.lowerW, bodyH, cfg.lowerL, { topX: 1, bottomX: 0.95, bottomZ: 0.985, topZ: 1 }, 0, clearance + bodyH / 2, 0);

  // Hood / trunk subtle wedge shading strip (accent pinstripe along the beltline)
  if (kind !== 'hatch' || true) {
    const stripeLen = kind === 'hatch' ? L * 0.9 : L * 0.97;
    b.box(accent, 0.03, 0.045, stripeLen, W / 2 - 0.01, belt - 0.03, 0.02, 0, 0, 0);
    b.box(accent, 0.03, 0.045, stripeLen, -(W / 2 - 0.01), belt - 0.03, 0.02, 0, 0, 0);
  }

  // Greenhouse (dark glass) + roof plate
  const cabH = H - belt;
  const cabBotW = W * cfg.cabBotX;
  const cabTopW = W * cfg.cabTopX;
  b.tbox(
    C.glass,
    cabBotW,
    cabH,
    cfg.cabBottomLen,
    { topX: cfg.cabTopX / cfg.cabBotX, topZ: cfg.cabTopLen / cfg.cabBottomLen, topShiftZ: cfg.cabShift },
    0,
    belt + cabH / 2,
    cfg.cabBottomZ
  );
  const topW = cabTopW;
  const topLen = cfg.cabTopLen;
  const topZ = cfg.cabBottomZ + cfg.cabShift;
  b.box(body, topW + 0.05, 0.055, topLen + 0.04, 0, belt + cabH + 0.012, topZ);

  // Pillars: B-pillars on each side + A-pillar hint strip along roof edge
  const pillarZ = cfg.cabBottomZ + cfg.cabShift * 0.35;
  for (const side of [-1, 1]) {
    const xMid = side * ((cabBotW + cabTopW) / 4 + 0.015);
    b.box(body, 0.045, cabH * 0.96, 0.1, xMid, belt + cabH / 2, pillarZ + 0.08, 0, 0, side * -0.13);
    // window trim line
    b.box(C.glassBlue, 0.02, cabH * 0.84, cfg.cabBottomLen * 0.7, side * (cabBotW / 2 + 0.005), belt + cabH * 0.52, cfg.cabBottomZ + 0.06, 0, 0, side * -0.13);
    if (cfg.mirrors) {
      const mirrorZ = cfg.cabBottomZ - cfg.cabBottomLen / 2 + 0.28;
      b.box(body, 0.16, 0.08, 0.1, side * (W / 2 + 0.03), belt + 0.13, mirrorZ);
    }
  }

  // Bumpers + grille + plates
  b.box(C.trim, W * 0.93, 0.17, 0.14, 0, clearance + 0.08, L / 2 + 0.015);
  b.box(C.trim, W * 0.93, 0.17, 0.14, 0, clearance + 0.08, -(L / 2 + 0.015));
  b.box(C.trim, W * 0.48, 0.13, 0.05, 0, clearance + bodyH * 0.55, -(L / 2 + 0.025));
  b.box(C.plate, 0.44, 0.12, 0.025, 0, clearance + 0.3, L / 2 + 0.045);
  b.box(C.plate, 0.44, 0.12, 0.025, 0, clearance + 0.24, -(L / 2 + 0.045));

  // Wheels
  b.wheels(W, cfg.wheelR, [-(L / 2 - cfg.axleF), L / 2 - cfg.axleR], cfg.wheelW);
  // Dark wheel arch strips
  b.box(C.trim, 0.03, 0.06, cfg.wheelR * 2.35, W / 2 + 0.005, cfg.wheelR + 0.05, -(L / 2 - cfg.axleF));
  b.box(C.trim, 0.03, 0.06, cfg.wheelR * 2.35, -(W / 2 + 0.005), cfg.wheelR + 0.05, -(L / 2 - cfg.axleF));
  b.box(C.trim, 0.03, 0.06, cfg.wheelR * 2.35, W / 2 + 0.005, cfg.wheelR + 0.05, L / 2 - cfg.axleR);
  b.box(C.trim, 0.03, 0.06, cfg.wheelR * 2.35, -(W / 2 + 0.005), cfg.wheelR + 0.05, L / 2 - cfg.axleR);

  // Lights
  const tailY = belt - 0.16;
  const headY = belt - 0.22;
  for (const side of [-1, 1]) {
    b.light(C.tail, 0.38, 0.11, 0.05, side * (W / 2 - 0.31), tailY, L / 2 + 0.03);
    b.light(C.head, 0.36, 0.1, 0.05, side * (W / 2 - 0.32), headY, -(L / 2 + 0.03));
  }
  // High-mount centre brake light
  b.light(C.tail, 0.34, 0.035, 0.04, 0, belt + cabH - 0.05, cfg.cabBottomZ + cfg.cabShift + topLen / 2 - 0.01);

  if (cfg.taxi) {
    const signY = belt + cabH + 0.1;
    b.box(C.trim, 0.42, 0.06, 0.2, 0, signY - 0.055, topZ);
    b.light(C.taxiSign, 0.46, 0.14, 0.22, 0, signY + 0.045, topZ);
  }

  return b.finish();
}

function buildPickup(spec, palette) {
  const b = new Builder();
  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const body = palette.body;
  const accent = palette.accent;
  const clearance = 0.36;
  const belt = 1.14;
  const bodyH = belt - clearance;

  b.tbox(body, W * 0.99, bodyH, L * 0.99, { topX: 1, bottomX: 0.95, bottomZ: 0.985 }, 0, clearance + bodyH / 2, 0);
  b.box(accent, 0.03, 0.05, L * 0.96, W / 2 - 0.01, belt - 0.035, 0.02);
  b.box(accent, 0.03, 0.05, L * 0.96, -(W / 2 - 0.01), belt - 0.035, 0.02);

  // Cab
  const cabH = H - belt;
  const cabBotLen = 2.0;
  const cabTopLen = 1.25;
  const cabBottomZ = -0.2;
  b.tbox(C.glass, W * 0.9, cabH, cabBotLen, { topX: 0.86, topZ: 0.64, topShiftZ: 0.24 }, 0, belt + cabH / 2, cabBottomZ);
  b.box(body, W * 0.82, 0.055, cabTopLen + 0.06, 0, belt + cabH + 0.01, cabBottomZ + 0.24);
  for (const side of [-1, 1]) {
    b.box(body, 0.045, cabH * 0.96, 0.11, side * W * 0.435, belt + cabH / 2, cabBottomZ + 0.1, 0, 0, side * -0.14);
    b.box(body, 0.16, 0.08, 0.1, side * (W / 2 + 0.03), belt + 0.13, cabBottomZ - cabBotLen / 2 + 0.25);
  }
  // Rear cab wall
  b.box(body, W * 0.86, cabH * 0.94, 0.08, 0, belt + cabH / 2 - 0.02, cabBottomZ + cabBotLen / 2 - 0.04);

  // Cargo bed
  const bedStart = cabBottomZ + cabBotLen / 2;
  const bedLen = L / 2 - bedStart;
  const bedCenter = bedStart + bedLen / 2;
  b.box(C.bedLiner, W * 0.86, 0.04, bedLen - 0.1, 0, belt + 0.01, bedCenter);
  for (const side of [-1, 1]) {
    b.box(body, 0.085, 0.36, bedLen, side * (W / 2 - 0.05), belt + 0.18, bedCenter);
  }
  b.box(body, W, 0.36, 0.09, 0, belt + 0.18, L / 2 - 0.045);
  b.box(body, W, 0.36, 0.075, 0, belt + 0.18, bedStart + 0.03);

  // Bumpers, grille, plates
  b.box(C.chrome, W * 0.94, 0.18, 0.14, 0, clearance + 0.07, L / 2 + 0.02);
  b.box(C.chrome, W * 0.92, 0.2, 0.14, 0, clearance + 0.08, -(L / 2 + 0.02));
  b.box(C.trim, W * 0.52, 0.22, 0.05, 0, clearance + bodyH * 0.55, -(L / 2 + 0.025));
  b.box(C.plate, 0.44, 0.12, 0.025, 0, clearance + 0.24, L / 2 + 0.055);

  // Wheels
  b.wheels(W, 0.39, [-(L / 2 - 1.02), L / 2 - 1.2], 0.27);

  // Lights
  for (const side of [-1, 1]) {
    b.light(C.tail, 0.2, 0.28, 0.05, side * (W / 2 - 0.16), belt + 0.16, L / 2 + 0.012);
    b.light(C.head, 0.34, 0.12, 0.05, side * (W / 2 - 0.32), belt - 0.25, -(L / 2 + 0.03));
  }
  return b.finish();
}

function buildVan(spec, palette) {
  const b = new Builder();
  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const body = palette.body;
  const accent = palette.accent;
  const clearance = 0.3;
  const belt = 1.22;
  const bodyH = belt - clearance;

  // Lower body
  b.tbox(body, W, bodyH, L * 0.99, { topX: 1, bottomX: 0.96, bottomZ: 0.985 }, 0, clearance + bodyH / 2, 0);
  // Accent stripe
  b.box(accent, 0.03, 0.22, L * 0.96, W / 2 - 0.005, 0.86, 0.02);
  b.box(accent, 0.03, 0.22, L * 0.96, -(W / 2 - 0.005), 0.86, 0.02);
  b.box(accent, W * 0.94, 0.22, 0.03, 0, 0.86, L / 2 + 0.005);

  // Tall cargo box (flat rear face)
  const upperH = H - belt - 0.03;
  const upperLen = L - 0.62;
  const upperZ = 0.29;
  b.tbox(body, W * 0.95, upperH, upperLen, { topX: 0.88, topZ: 0.985, topShiftZ: -0.02, bottomX: 1 }, 0, belt + upperH / 2, upperZ);
  // Roof
  b.box(body, W * 0.84, 0.05, upperLen * 0.9, 0, H - 0.01, upperZ - 0.04);

  // Rear doors: seams, windows, handles
  const rearZ = upperZ + upperLen / 2 + 0.012;
  b.box(C.trim, 0.035, upperH * 0.94, 0.025, 0, belt + upperH / 2, rearZ + 0.004);
  for (const side of [-1, 1]) {
    b.box(C.glass, W * 0.3, 0.52, 0.035, side * W * 0.2, belt + upperH * 0.64, rearZ - 0.02);
    b.box(C.trim, 0.05, 0.16, 0.035, side * 0.09, belt + upperH * 0.42, rearZ + 0.012);
    b.box(C.trim, 0.05, 0.1, 0.05, side * W * 0.455, belt + upperH * 0.84, rearZ - 0.02);
    b.box(C.trim, 0.05, 0.1, 0.05, side * W * 0.455, belt + upperH * 0.2, rearZ - 0.02);
  }

  // Front windshield & cab side windows
  const frontZ = upperZ - upperLen / 2;
  b.box(C.glass, W * 0.8, upperH * 0.56, 0.05, 0, belt + upperH * 0.68, frontZ - 0.012, 0.12, 0, 0);
  for (const side of [-1, 1]) {
    b.box(C.glass, 0.035, upperH * 0.46, 1.05, side * (W * 0.475 - 0.008), belt + upperH * 0.66, frontZ + 1.15, 0, 0, side * 0.05);
    b.box(body, 0.14, 0.16, 0.09, side * (W / 2 + 0.05), belt + 0.26, frontZ + 1.2);
  }
  b.box(C.glassBlue, 0.035, upperH * 0.4, 1.8, -(W * 0.475 - 0.006), belt + upperH * 0.66, frontZ + 2.5);

  // Bumpers & grille
  b.box(C.trim, W * 0.95, 0.24, 0.16, 0, clearance + 0.1, L / 2 + 0.02);
  b.box(C.trim, W * 0.94, 0.24, 0.16, 0, clearance + 0.1, -(L / 2 + 0.02));
  b.box(C.trim, W * 0.56, 0.18, 0.05, 0, clearance + bodyH * 0.52, -(L / 2 + 0.022));
  b.box(C.plate, 0.44, 0.12, 0.025, 0, clearance + 0.33, L / 2 + 0.055);

  // Wheels
  b.wheels(W, 0.37, [-(L / 2 - 1.0), L / 2 - 1.25], 0.26);

  // Lights: tall vertical tail lamps (iconic van look)
  for (const side of [-1, 1]) {
    b.light(C.tail, 0.16, 0.5, 0.05, side * (W / 2 - 0.14), belt - 0.12, L / 2 + 0.02);
    b.light(C.head, 0.36, 0.14, 0.05, side * (W / 2 - 0.32), belt - 0.3, -(L / 2 + 0.03));
  }
  return b.finish();
}

// --------------------------------------------------------------------------- Truck

function buildTruck(spec, palette) {
  const b = new Builder();
  const L = spec.length;
  const W = spec.width;
  const cargo = palette.cargo;
  const cab = palette.cab;
  const accent = palette.accent;

  // Chassis rails
  b.box(C.trim, W * 0.56, 0.32, L * 0.95, 0, 0.76, 0.05);
  // Fuel tanks
  b.cyl(C.chrome, 0.3, 1.15, W / 2 - 0.2, 0.84, -L / 2 + 2.55, 'z', 12);
  b.cyl(C.chrome, 0.3, 1.15, -(W / 2 - 0.2), 0.84, -L / 2 + 2.55, 'z', 12);

  // Cab
  const cabLen = 2.25;
  const cabZ = -L / 2 + cabLen / 2 + 0.02;
  b.tbox(cab, W * 0.96, 2.32, cabLen, { topX: 0.92, topZ: 0.82, topShiftZ: 0.2 }, 0, 0.62 + 1.16, cabZ);
  // Roof fairing
  b.tbox(cab, W * 0.86, 0.72, 1.35, { topX: 0.88, topZ: 0.45, topShiftZ: 0.42 }, 0, 2.95 + 0.34, cabZ + 0.22);
  // Windshield
  b.box(C.glass, W * 0.8, 0.74, 0.06, 0, 2.42, -L / 2 + 0.07, 0.14, 0, 0);
  for (const side of [-1, 1]) {
    b.box(C.glass, 0.04, 0.56, 0.95, side * (W * 0.482), 2.36, cabZ + 0.25);
    // mirrors
    b.box(C.trim, 0.09, 0.46, 0.22, side * (W / 2 + 0.13), 2.45, -L / 2 + 0.28);
    b.box(C.trim, 0.04, 0.04, 0.28, side * (W / 2 + 0.02), 2.62, -L / 2 + 0.33);
  }
  // Front grille + bumper + steps
  b.box(C.trim, W * 0.78, 0.5, 0.07, 0, 1.42, -L / 2 - 0.01);
  b.box(C.chrome, W * 0.9, 0.22, 0.14, 0, 1.24, -L / 2 - 0.02);
  b.box(C.trim, W * 0.99, 0.4, 0.28, 0, 0.86, -L / 2 + 0.03);
  b.box(C.chrome, W * 0.6, 0.14, 0.05, 0, 1.42, -L / 2 - 0.05);
  // Exhaust stack
  b.cyl(C.chrome, 0.075, 2.3, W * 0.46, 2.2, -L / 2 + cabLen + 0.12, 'y', 10);
  // Cab side stripe
  b.box(accent, 0.03, 0.3, cabLen * 0.86, W * 0.482, 1.48, cabZ);
  b.box(accent, 0.03, 0.3, cabLen * 0.86, -W * 0.482, 1.48, cabZ);

  // Cargo box
  const cargoLen = L - cabLen - 0.55;
  const cargoFront = -L / 2 + cabLen + 0.35;
  const cargoZ = cargoFront + cargoLen / 2;
  const cargoBottom = 0.98;
  const cargoH = 2.68;
  b.box(cargo, W, cargoH, cargoLen, 0, cargoBottom + cargoH / 2, cargoZ);
  // Roof cap + bottom rail
  b.box(accent, W * 0.99, 0.1, cargoLen * 0.995, 0, cargoBottom + cargoH + 0.03, cargoZ);
  b.box(C.trim, W * 0.99, 0.14, cargoLen * 0.99, 0, cargoBottom - 0.03, cargoZ);
  // Side accent stripes
  for (const side of [-1, 1]) {
    b.box(accent, 0.03, 0.42, cargoLen * 0.97, side * (W / 2 + 0.008), 1.72, cargoZ);
    // side under-run guards
    b.box(C.trim, 0.05, 0.1, cargoLen * 0.72, side * (W / 2 - 0.02), 0.62, cargoZ + 0.4);
  }
  // Rear doors details
  const rearZ = L / 2 + 0.006;
  b.box(C.trim, 0.045, cargoH - 0.3, 0.025, 0, cargoBottom + cargoH / 2, rearZ);
  b.box(C.trim, W * 0.92, 0.07, 0.03, 0, cargoBottom + 0.12, rearZ);
  b.box(C.trim, W * 0.92, 0.07, 0.03, 0, cargoBottom + cargoH - 0.12, rearZ);
  for (const side of [-1, 1]) {
    for (const hy of [-0.7, 0.7]) {
      b.box(C.hub, 0.05, 0.18, 0.05, side * W * 0.4, cargoBottom + cargoH / 2 + hy, L / 2 + 0.03);
    }
    // mudflaps
    b.box(C.trim, 0.56, 0.52, 0.05, side * (W / 2 - 0.32), 0.52, L / 2 - 0.45);
  }
  b.box(C.plate, 0.5, 0.14, 0.025, 0, 0.82, L / 2 + 0.03);

  // Wheels
  b.wheels(W, 0.5, [-L / 2 + 1.3], 0.32, 0.2);
  b.wheels(W, 0.5, [L / 2 - 2.7, L / 2 - 1.35], 0.3, 0.3, true);

  // Lights
  for (const side of [-1, 1]) {
    b.light(C.tail, 0.36, 0.16, 0.05, side * (W / 2 - 0.3), 1.14, L / 2 + 0.03);
    b.light(C.amber, 0.12, 0.12, 0.05, side * (W / 2 - 0.56), 1.14, L / 2 + 0.03);
    b.light(C.head, 0.38, 0.2, 0.05, side * (W * 0.34), 1.52, -L / 2 - 0.04);
    b.light(C.amber, 0.12, 0.1, 0.05, side * (W * 0.34), 1.14, -L / 2 - 0.045);
  }
  // Cab roof marker lights
  for (const mx of [-0.32, -0.16, 0, 0.16, 0.32]) {
    b.light(C.amber, 0.08, 0.055, 0.08, mx, 3.34, -L / 2 + 0.35);
  }
  return b.finish();
}

// --------------------------------------------------------------------------- Bus

function buildBus(spec, palette) {
  const b = new Builder();
  const L = spec.length;
  const W = spec.width;
  const body = palette.body;
  const accent = palette.accent;
  const roof = palette.roof ?? body;

  const clearance = 0.42;
  const bodyH = 2.55;
  const belt = clearance + bodyH; // 2.97
  const bodyBottom = clearance;

  // Main shell
  b.tbox(body, W, bodyH, L, { topX: 0.96, topZ: 0.988, bottomX: 0.98, bottomZ: 0.99 }, 0, bodyBottom + bodyH / 2, 0);
  // Roof + AC pod
  b.box(roof, W * 0.82, 0.13, L * 0.9, 0, belt + 0.03, 0);
  b.box(roof, W * 0.56, 0.2, 2.4, 0, belt + 0.13, 0.6);
  b.box(C.trim, W * 0.46, 0.06, 2.0, 0, belt + 0.24, 0.6);

  // Side window band + pillars
  const winY = 2.16;
  const winH = 0.88;
  for (const side of [-1, 1]) {
    b.box(C.glassBlue, 0.035, winH, L * 0.9, side * (W / 2 - 0.055), winY, 0);
    for (let i = 0; i < 7; i++) {
      const z = -L / 2 + 0.75 + i * ((L - 1.5) / 6);
      b.box(body, 0.055, winH + 0.06, 0.17, side * (W / 2 - 0.05), winY, z);
    }
    // Lower accent stripe
    b.box(accent, 0.04, 0.3, L * 0.975, side * (W / 2 - 0.035), 1.22, 0);
    // Small vents
    b.box(accent, 0.04, 0.16, 0.7, side * (W / 2 - 0.045), 1.62, L / 2 - 1.2);
    // Front door (kerb side only on right-hand traffic buses: right = +x)
    if (side === 1) {
      b.box(C.glass, 0.045, 1.95, 0.95, side * (W / 2 - 0.035), 1.58, -L / 2 + 1.25);
      b.box(C.trim, 0.055, 2.0, 0.06, side * (W / 2 - 0.03), 1.58, -L / 2 + 0.76);
      b.box(C.trim, 0.055, 2.0, 0.06, side * (W / 2 - 0.03), 1.58, -L / 2 + 1.74);
    }
  }

  // Rear face: window, vents, stripe
  const rearZ = L / 2 + 0.004;
  b.box(C.glass, W * 0.74, 0.72, 0.04, 0, 2.34, rearZ + 0.006);
  b.box(accent, W * 0.9, 0.26, 0.035, 0, 1.22, rearZ + 0.008);
  b.box(C.trim, W * 0.62, 0.22, 0.04, 0, 1.0, rearZ + 0.01);
  for (const side of [-1, 1]) {
    b.box(C.trim, 0.5, 0.34, 0.04, side * W * 0.24, 1.52, rearZ + 0.008);
  }

  // Front: windshield, destination sign, wipers
  const frontZ = -L / 2 - 0.006;
  b.box(C.glass, W * 0.86, 1.18, 0.05, 0, 2.05, frontZ, 0.05, 0, 0);
  b.box(C.trim, 0.05, 1.2, 0.06, 0, 2.05, frontZ - 0.025);
  b.light(0xffb43a, W * 0.52, 0.24, 0.05, 0, 2.8, frontZ - 0.01);
  b.box(C.trim, W * 0.58, 0.32, 0.05, 0, 2.8, frontZ + 0.006);

  // Bumpers (front/rear) + skirt
  b.box(C.trim, W * 0.98, 0.32, 0.2, 0, 0.66, L / 2 + 0.03);
  b.box(C.trim, W * 0.97, 0.32, 0.2, 0, 0.66, -L / 2 - 0.03);
  b.box(C.plate, 0.5, 0.14, 0.025, 0, 0.76, L / 2 + 0.145);

  // Wheels
  b.wheels(W, 0.48, [-L / 2 + 2.2, L / 2 - 2.55], 0.32, 0.18);

  // Lights
  for (const side of [-1, 1]) {
    b.light(C.tail, 0.24, 0.36, 0.05, side * (W / 2 - 0.28), 1.5, L / 2 + 0.03);
    b.light(C.head, 0.36, 0.16, 0.05, side * (W / 2 - 0.4), 1.02, -L / 2 - 0.04);
    b.light(C.amber, 0.1, 0.1, 0.05, side * (W / 2 - 0.33), 1.5, L / 2 + 0.032);
  }
  b.light(C.tail, 0.5, 0.05, 0.04, 0, 2.76, L / 2 + 0.03);
  return b.finish();
}

// --------------------------------------------------------------------------- Registry

const cache = new Map();

function buildVehicle(type, spec, palette) {
  switch (type) {
    case 'sedan':
      return buildPassengerCar(spec, palette, 'sedan');
    case 'hatch':
      return buildPassengerCar(spec, palette, 'hatch');
    case 'taxi':
      return buildPassengerCar(spec, palette, 'taxi');
    case 'suv':
      return buildPassengerCar(spec, palette, 'suv');
    case 'pickup':
      return buildPickup(spec, palette);
    case 'van':
      return buildVan(spec, palette);
    case 'truck':
      return buildTruck(spec, palette);
    case 'bus':
      return buildBus(spec, palette);
    default:
      return buildPassengerCar(spec, palette, 'sedan');
  }
}

function modelForVariant(spec, variant) {
  const models = spec.models;
  if (!models || !models.length) return null;
  const i = ((variant % models.length) + models.length) % models.length;
  const id = models[i];
  return hasCarModel(id) ? id : null;
}

/** Create a renderable vehicle group: cloned GLB model when available, else procedural mesh. */
export function createVehicleMesh(type, variant = 0) {
  const spec = VEHICLE_SPECS[type] || VEHICLE_SPECS.sedan;
  const modelId = modelForVariant(spec, variant);
  if (modelId) {
    const model = createCarModelMesh(modelId);
    if (model) return model;
  }
  const v = ((variant % spec.palettes.length) + spec.palettes.length) % spec.palettes.length;
  const key = `${type}:${v}`;
  let geo = cache.get(key);
  if (!geo) {
    geo = buildVehicle(type, spec, spec.palettes[v]);
    cache.set(key, geo);
  }
  const group = new THREE.Group();
  const body = new THREE.Mesh(geo.body, bodyMaterial);
  body.castShadow = true;
  group.add(body);
  if (geo.lights) {
    const lights = new THREE.Mesh(geo.lights, lightMaterial);
    group.add(lights);
  }
  return group;
}

/** Number of visual variants for a type (loaded models, or procedural palettes as fallback). */
export function getVariantCount(type) {
  const spec = VEHICLE_SPECS[type] || VEHICLE_SPECS.sedan;
  const models = spec.models;
  if (models && models.length && models.some((id) => hasCarModel(id))) return models.length;
  return spec.palettes.length;
}

/** Footprint of the vehicle that `createVehicleMesh(type, variant)` actually builds. */
export function getVehicleDims(type, variant = 0) {
  const spec = VEHICLE_SPECS[type] || VEHICLE_SPECS.sedan;
  const modelId = modelForVariant(spec, variant);
  const dims = modelId ? getCarModelDims(modelId) : null;
  if (dims) return dims;
  return { length: spec.length, width: spec.width, height: spec.height };
}

/** Number of distinct vehicle types × variants cached so far (debug helper). */
export function getCacheSize() {
  return cache.size;
}
