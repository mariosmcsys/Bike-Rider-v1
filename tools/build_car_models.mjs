#!/usr/bin/env node
// Builds the optimised per-car traffic GLBs from the Sketchfab "Generic passenger car pack"
// (Comrade1280, CC-BY-4.0, https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5).
//
// What it does:
//   1. Parses the downloaded showcase GLB (10 cars arranged in a ring + ground disc).
//   2. Isolates each car (body + 4 wheels + glass + optics), drops the ground disc.
//   3. Bakes every vertex into car-local space: origin at footprint centre, wheels on y = 0,
//      front pointing along -Z (the game's forward axis).
//   4. Merges each car into one mesh per material role (body / glass / optics / wheels / rim)
//      so one car costs 4 draw calls (5 for the SUV) instead of 7-11.
//   5. Downscales the 2048 px textures to web/mobile friendly JPEGs with headless Chrome.
//   6. Writes one self-contained GLB per car (glTF 2.0, core spec, no extensions).
//
// Usage: node tools/build_car_models.mjs [--src <pack.glb>] [--out <dir>] [--dump <dir>]
// Requires: playwright-core (already a devDependency) and a local Chrome/Edge install
// (override with CHROME_PATH).

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const SRC = path.resolve(ROOT, arg('src', 'source-assets/models/cars/generic_passenger_car_pack.glb'));
const OUT = path.resolve(ROOT, arg('out', 'public/models/cars'));
const DUMP = arg('dump', '') ? path.resolve(ROOT, arg('dump', '')) : null;

// Car id -> exact body part name in the pack.
const CAR_DEFS = [
  { id: 'hatchback', body: 'Hatchback Body' },
  { id: 'compact', body: 'Compact Body' },
  { id: 'sedan', body: 'Sedan Body' },
  { id: 'coupe', body: 'Coupe Body' },
  { id: 'wagon', body: 'Wagon Body' },
  { id: 'sport', body: 'Sport body' },
  { id: 'suv', body: 'SUV Body' },
  { id: 'offroad', body: 'Offroad Body' },
  { id: 'pickup', body: 'Pickup Body' },
  { id: 'minivan', body: 'minivan body' },
];

// Texture targets by role (source textures are 2048 px PNG/JPEG, way too heavy for a mobile game).
const TEX_TARGET = {
  bodyBase: { w: 1024, quality: 0.84 },
  bodyMR: { w: 512, quality: 0.86 },
  optics: { w: 512, quality: 0.86 },
  wheelBase: { w: 512, quality: 0.86 },
  wheelMR: { w: 256, quality: 0.86 },
};

// --------------------------------------------------------------------------- GLB parsing
const fileBuf = fs.readFileSync(SRC);
if (fileBuf.toString('ascii', 0, 4) !== 'glTF') throw new Error('Not a GLB file: ' + SRC);
const jsonLen = fileBuf.readUInt32LE(12);
const gltf = JSON.parse(fileBuf.toString('utf8', 20, 20 + jsonLen));
const bin = fileBuf.subarray(20 + jsonLen + 8);

// --------------------------------------------------------------------------- math (column-major)
function nodeMatrix(n) {
  if (n.matrix) {
    const m = n.matrix;
    return [m.slice(0, 4), m.slice(4, 8), m.slice(8, 12), m.slice(12, 16)];
  }
  const t = n.translation || [0, 0, 0];
  const r = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  const [x, y, z, w] = r;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    [(1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0],
    [(xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0],
    [(xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0],
    [t[0], t[1], t[2], 1],
  ];
}
const mul = (a, b) => [0, 1, 2, 3].map((c) => [0, 1, 2, 3].map((i) => a[0][i] * b[c][0] + a[1][i] * b[c][1] + a[2][i] * b[c][2] + a[3][i] * b[c][3]));
function invert(m) {
  const A = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => m[c][r]));
  const M = A.map((row, i) => [...row, ...[0, 1, 2, 3].map((k) => (k === i ? 1 : 0))]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let k = 0; k < 8; k++) M[c][k] /= d;
    for (let r = 0; r < 4; r++) if (r !== c) {
      const f = M[r][c];
      for (let k = 0; k < 8; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [0, 1, 2, 3].map((c) => [0, 1, 2, 3].map((r) => M[r][c + 4]));
}
const xf = (m, x, y, z) => [
  m[0][0] * x + m[1][0] * y + m[2][0] * z + m[3][0],
  m[0][1] * x + m[1][1] * y + m[2][1] * z + m[3][1],
  m[0][2] * x + m[1][2] * y + m[2][2] * z + m[3][2],
];
// normal matrix (3x3 rows) = transpose(upper-left inverse(world))
function normalMatrix(m) {
  const inv = invert(m);
  // inv is column-major; normal matrix = transpose(inv3x3).
  // inv[col][row] = A^-1[row][col]  =>  B = (A^-1)^T has B[i][j] = A^-1[j][i] = inv[i][j].
  return [
    [inv[0][0], inv[0][1], inv[0][2]],
    [inv[1][0], inv[1][1], inv[1][2]],
    [inv[2][0], inv[2][1], inv[2][2]],
  ];
}
const xfDir = (nm, x, y, z) => {
  const nx = nm[0][0] * x + nm[0][1] * y + nm[0][2] * z;
  const ny = nm[1][0] * x + nm[1][1] * y + nm[1][2] * z;
  const nz = nm[2][0] * x + nm[2][1] * y + nm[2][2] * z;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
};

const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readAccessor(idx) {
  const acc = gltf.accessors[idx];
  const bv = gltf.bufferViews[acc.bufferView];
  const [Arr, bytes] = COMP[acc.componentType];
  const num = NUM[acc.type];
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || bytes * num;
  const out = new Arr(acc.count * num);
  for (let i = 0; i < acc.count; i++) {
    for (let k = 0; k < num; k++) {
      const off = base + i * stride + k * bytes;
      let v;
      if (Arr === Float32Array) v = bin.readFloatLE(off);
      else if (Arr === Uint32Array) v = bin.readUInt32LE(off);
      else if (Arr === Uint16Array) v = bin.readUInt16LE(off);
      else if (Arr === Uint8Array) v = bin.readUInt8(off);
      else if (Arr === Int16Array) v = bin.readInt16LE(off);
      else throw new Error('accessor componentType ' + acc.componentType);
      out[i * num + k] = v;
    }
  }
  return out;
}

// --------------------------------------------------------------------------- collect parts
const sceneRoot = gltf.scenes[gltf.scene || 0].nodes[0];
const rootM = mul(mul(nodeMatrix(gltf.nodes[sceneRoot]), nodeMatrix(gltf.nodes[gltf.nodes[sceneRoot].children[0]])), nodeMatrix(gltf.nodes[gltf.nodes[gltf.nodes[sceneRoot].children[0]].children[0]]));
const rootIdx = gltf.nodes[gltf.nodes[sceneRoot].children[0]].children[0];
if (gltf.nodes[rootIdx].name !== 'RootNode') throw new Error('Unexpected scene hierarchy');

const parts = gltf.nodes[rootIdx].children.map((idx) => {
  const n = gltf.nodes[idx];
  const M = mul(rootM, nodeMatrix(n));
  const meshNodes = [];
  const walk = (ni, pm) => {
    const nn = gltf.nodes[ni];
    const m = mul(pm, nodeMatrix(nn));
    if (nn.mesh != null) meshNodes.push({ node: nn, mesh: gltf.meshes[nn.mesh], world: m, normalMat: normalMatrix(m) });
    for (const c of nn.children || []) walk(c, m);
  };
  for (const c of n.children || []) walk(c, M);
  // world-space bounds from real vertices
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  let count = 0;
  for (const mi of meshNodes) {
    for (const p of mi.mesh.primitives) {
      const pos = readAccessor(p.attributes.POSITION);
      for (let i = 0; i < pos.length; i += 3) {
        const w = xf(mi.world, pos[i], pos[i + 1], pos[i + 2]);
        count++;
        for (let k = 0; k < 3; k++) { if (w[k] < mn[k]) mn[k] = w[k]; if (w[k] > mx[k]) mx[k] = w[k]; }
      }
    }
  }
  return { idx, name: n.name || '', meshNodes, mn, mx, count, center: mn.map((v, k) => (v + mx[k]) / 2), isWheel: /^Wheel_/i.test(n.name || '') };
});

const bodies = parts.filter((p) => !p.isWheel && p.name !== 'Cylinder001');
const wheels = parts.filter((p) => p.isWheel);
const usedWheels = new Set();

function imgIndex(texInfo) {
  if (!texInfo) return null;
  const tex = gltf.textures[texInfo.index];
  return tex && tex.source != null ? tex.source : null;
}

// --------------------------------------------------------------------------- per-car geometry
const carsOut = [];
const texJobs = new Map(); // source image index -> target {w, quality, roles:Set}

for (const def of CAR_DEFS) {
  const body = bodies.find((b) => b.name === def.body);
  if (!body) throw new Error('Body part not found: ' + def.body);
  // 4 nearest unused wheels to the body centre (the pack is a ring, no ambiguity)
  const near = wheels
    .filter((w) => !usedWheels.has(w.idx))
    .map((w) => ({ w, d: Math.hypot(w.center[0] - body.center[0], w.center[2] - body.center[2]) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map((x) => x.w);
  if (near.length !== 4) throw new Error('Expected 4 wheels for ' + def.id);
  near.forEach((w) => usedWheels.add(w.idx));

  // ---- gather raw primitives with roles
  const raw = []; // { role, materialName, pos[], nrm[], uv[], idx[], mat }
  const collectPart = (part, isWheelPart) => {
    for (const mi of part.meshNodes) {
      for (const p of mi.mesh.primitives) {
        const mat = gltf.materials[p.material];
        let role;
        if (isWheelPart) role = /^Wheel|^Wheek/i.test(mat.name || '') ? 'wheel' : 'rim';
        else if (/_Glass_/i.test(mi.mesh.name || '')) role = 'glass';
        else if (/_Optics_/i.test(mi.mesh.name || '')) role = 'optics';
        else role = 'body';
        const pos = readAccessor(p.attributes.POSITION);
        const nrm = readAccessor(p.attributes.NORMAL);
        const uv = readAccessor(p.attributes.TEXCOORD_0);
        const idx = readAccessor(p.indices);
        raw.push({ role, materialName: mat.name, mat, pos, nrm, uv, idx, world: mi.world, normalMat: mi.normalMat });
      }
    }
  };
  collectPart(body, false);
  near.forEach((w) => collectPart(w, true));

  // ---- normalisation: rotate front to -Z, centre footprint, drop onto y = 0
  // PCA major axis in XZ over body + wheels, signed toward the showcase centre (= front).
  const allW = [];
  for (const r of raw) {
    const isWheel = r.role === 'wheel' || r.role === 'rim';
    // wheel data was pushed after the body; both are part of the footprint
    void isWheel;
    for (let i = 0; i < r.pos.length; i += 3) allW.push(xf(r.world, r.pos[i], r.pos[i + 1], r.pos[i + 2]));
  }
  const nW = allW.length;
  let cx0 = 0, cz0 = 0;
  for (const v of allW) { cx0 += v[0]; cz0 += v[2]; }
  cx0 /= nW; cz0 /= nW;
  let sxx = 0, sxz = 0, szz = 0;
  for (const v of allW) { const dx = v[0] - cx0, dz = v[2] - cz0; sxx += dx * dx; sxz += dx * dz; szz += dz * dz; }
  const theta = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  let ux = Math.cos(theta), uz = Math.sin(theta);
  // front points toward the centre of the showcase ring (origin)
  if (ux * -body.center[0] + uz * -body.center[2] < 0) { ux = -ux; uz = -uz; }
  const fixAngle = Math.atan2(ux, -uz);
  const ca = Math.cos(fixAngle), sa = Math.sin(fixAngle);
  const rotY = (x, z) => [x * ca + z * sa, -x * sa + z * ca];

  // rotate all world verts, find combined bounds
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const worldRot = allW.map((v) => {
    const [rx, rz] = rotY(v[0], v[2]);
    const w = [rx, v[1], rz];
    for (let k = 0; k < 3; k++) { if (w[k] < mn[k]) mn[k] = w[k]; if (w[k] > mx[k]) mx[k] = w[k]; }
    return w;
  });
  void worldRot;
  const offX = -(mn[0] + mx[0]) / 2;
  const offY = -mn[1];
  const offZ = -(mn[2] + mx[2]) / 2;
  const place = (x, y, z) => { const [rx, rz] = rotY(x, z); return [rx + offX, y + offY, rz + offZ]; };

  // ---- transform + merge primitives per role
  const roleOrder = ['body', 'glass', 'optics', 'wheel', 'rim'];
  const byRole = new Map();
  for (const r of raw) {
    let g = byRole.get(r.role);
    if (!g) { g = { role: r.role, materialName: r.materialName, mat: r.mat, positions: [], normals: [], uvs: [], indices: [], vertexCount: 0 }; byRole.set(r.role, g); }
    const baseVertex = g.vertexCount;
    const cnt = r.pos.length / 3;
    for (let i = 0; i < cnt; i++) {
      const w = xf(r.world, r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]);
      const p = place(w[0], w[1], w[2]);
      g.positions.push(p[0], p[1], p[2]);
      // rotate normal by fixAngle after world normal transform
      const nm = r.normalMat;
      const nx = nm[0][0] * r.nrm[i * 3] + nm[0][1] * r.nrm[i * 3 + 1] + nm[0][2] * r.nrm[i * 3 + 2];
      const ny = nm[1][0] * r.nrm[i * 3] + nm[1][1] * r.nrm[i * 3 + 1] + nm[1][2] * r.nrm[i * 3 + 2];
      const nz = nm[2][0] * r.nrm[i * 3] + nm[2][1] * r.nrm[i * 3 + 1] + nm[2][2] * r.nrm[i * 3 + 2];
      const [rnx, rnz] = rotY(nx, nz);
      const l = Math.hypot(rnx, ny, rnz) || 1;
      g.normals.push(rnx / l, ny / l, rnz / l);
      g.uvs.push(r.uv[i * 2], r.uv[i * 2 + 1]);
    }
    for (let i = 0; i < r.idx.length; i++) g.indices.push(r.idx[i] + baseVertex);
    g.vertexCount += cnt;
  }

  // ---- materials / texture usage
  const roles = [];
  for (const role of roleOrder) {
    const g = byRole.get(role);
    if (!g) continue;
    const pbr = g.mat.pbrMetallicRoughness || {};
    const spec = {
      role,
      materialName: g.materialName,
      doubleSided: !!g.mat.doubleSided,
      alphaMode: g.mat.alphaMode || 'OPAQUE',
      baseColorFactor: g.mat.baseColorFactor || pbr.baseColorFactor || null,
      metallicFactor: pbr.metallicFactor,
      roughnessFactor: pbr.roughnessFactor,
    };
    if (role === 'body' || role === 'wheel' || role === 'rim') {
      spec.base = imgIndex(pbr.baseColorTexture);
      spec.mr = imgIndex(pbr.metallicRoughnessTexture);
      if (spec.base == null || spec.mr == null) throw new Error(`${def.id}/${role}: missing base/MR texture`);
      registerTex(spec.base, role === 'body' ? TEX_TARGET.bodyBase : TEX_TARGET.wheelBase, def.id);
      registerTex(spec.mr, role === 'body' ? TEX_TARGET.bodyMR : TEX_TARGET.wheelMR, def.id);
    } else if (role === 'optics') {
      spec.base = imgIndex(pbr.baseColorTexture);
      if (spec.base == null) throw new Error(`${def.id}/optics: missing texture`);
      registerTex(spec.base, TEX_TARGET.optics, def.id);
    } else if (role === 'glass') {
      spec.alpha = (pbr.baseColorFactor || [0, 0, 0, 1])[3];
    }
    const vc = g.vertexCount;
    roles.push({
      ...spec,
      positions: new Float32Array(g.positions),
      normals: new Float32Array(g.normals),
      uvs: new Float32Array(g.uvs),
      indices: vc > 65535 ? new Uint32Array(g.indices) : new Uint16Array(g.indices),
      tris: g.indices.length / 3,
    });
  }

  const dims = { length: mx[2] - mn[2], width: mx[0] - mn[0], height: mx[1] - mn[1] };
  carsOut.push({ id: def.id, dims, fixAngleDeg: (fixAngle * 180) / Math.PI, roles });
  console.log(
    `${def.id.padEnd(9)} L=${dims.length.toFixed(3)} W=${dims.width.toFixed(3)} H=${dims.height.toFixed(3)}  fixRotY=${((fixAngle * 180) / Math.PI).toFixed(1)}°  parts: ${roles.map((r) => `${r.role}(${r.tris}t)`).join(' ')}`
  );
}

function registerTex(srcIdx, target, carId) {
  const cur = texJobs.get(srcIdx);
  if (!cur) texJobs.set(srcIdx, { ...target, cars: new Set([carId]) });
  else {
    cur.w = Math.max(cur.w, target.w);
    cur.quality = Math.max(cur.quality, target.quality);
    cur.cars.add(carId);
  }
}

const unassigned = wheels.filter((w) => !usedWheels.has(w.idx));
if (unassigned.length) throw new Error('Unassigned wheel parts: ' + unassigned.map((w) => w.name).join(', '));
console.log(`\nTextures to downscale: ${texJobs.size} source images (${[...texJobs.entries()].map(([i, j]) => `#${i}→${j.w}px`).join(', ')})`);

// --------------------------------------------------------------------------- texture resizing (headless Chrome)
async function resizeTextures() {
  const ids = [...texJobs.keys()].sort((a, b) => a - b);
  const originals = new Map();
  for (const i of ids) {
    const img = gltf.images[i];
    const bv = gltf.bufferViews[img.bufferView];
    originals.set(i, { mime: img.mimeType, data: bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength) });
  }
  const server = http.createServer((req, res) => {
    const m = /^\/img\/(\d+)$/.exec(req.url || '');
    if (m && originals.has(Number(m[1]))) {
      const o = originals.get(Number(m[1]));
      res.writeHead(200, { 'Content-Type': o.mime, 'Content-Length': o.data.length });
      res.end(o.data);
    } else if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><meta charset="utf-8"><title>resize</title>');
    } else {
      res.writeHead(404); res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const candidates = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
  const executablePath = candidates.find((p) => fs.existsSync(p));
  if (!executablePath) throw new Error('Chrome/Edge not found. Set CHROME_PATH.');
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);
  const resized = new Map();
  for (const i of ids) {
    const job = texJobs.get(i);
    const b64 = await page.evaluate(async ({ i, w, quality, mime }) => {
      const buf = await (await fetch('/img/' + i)).arrayBuffer();
      const blob = new Blob([buf], { type: mime });
      const bmp = await createImageBitmap(blob);
      const srcW = bmp.width, srcH = bmp.height;
      const h = Math.max(1, Math.round((w * srcH) / srcW));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close();
      const out = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      const outBuf = new Uint8Array(await out.arrayBuffer());
      let s = '';
      const CH = 0x8000;
      for (let k = 0; k < outBuf.length; k += CH) s += String.fromCharCode.apply(null, outBuf.subarray(k, k + CH));
      return { b64: btoa(s), w, h, bytes: outBuf.length };
    }, { i, w: job.w, quality: job.quality, mime: originals.get(i).mime });
    const data = Buffer.from(b64.b64, 'base64');
    resized.set(i, { data, w: b64.w, h: b64.h, mime: 'image/jpeg' });
    if (DUMP) {
      fs.mkdirSync(DUMP, { recursive: true });
      fs.writeFileSync(path.join(DUMP, `tex_${String(i).padStart(2, '0')}_${b64.w}px.jpg`), data);
    }
  }
  await browser.close();
  await new Promise((r) => server.close(r));
  const total = [...resized.values()].reduce((a, r) => a + r.data.length, 0);
  console.log(`Resized ${resized.size} textures → ${(total / 1024).toFixed(0)} KB total (was ${(ids.reduce((a, i) => a + originals.get(i).data.length, 0) / 1024).toFixed(0)} KB)`);
  return resized;
}

const textures = await resizeTextures();

// --------------------------------------------------------------------------- GLB writer
function pad4(n) { return (4 - (n % 4)) % 4; }

function buildCarGlb(car) {
  const chunks = [];
  let byteLen = 0;
  const bufferViews = [];
  const accessors = [];
  function addView(buf, target) {
    const off = byteLen;
    chunks.push(buf);
    byteLen += buf.length;
    const pad = pad4(byteLen);
    if (pad) { chunks.push(Buffer.alloc(pad)); byteLen += pad; }
    bufferViews.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  }

  // images + textures + sampler
  const imageSlots = new Map(); // srcIdx -> texture index
  const images = [];
  const texturesJson = [];
  function texFor(srcIdx) {
    if (imageSlots.has(srcIdx)) return imageSlots.get(srcIdx);
    const t = textures.get(srcIdx);
    const bv = addView(t.data);
    images.push({ bufferView: bv, mimeType: t.mime, name: `${car.id}_tex${srcIdx}` });
    texturesJson.push({ sampler: 0, source: images.length - 1 });
    const idx = texturesJson.length - 1;
    imageSlots.set(srcIdx, idx);
    return idx;
  }

  const materials = [];
  const meshes = [];
  const nodes = [];
  const roleMeta = {};
  for (const r of car.roles) {
    const pbr = {};
    const matName = r.role;
    if (r.role === 'body' || r.role === 'wheel' || r.role === 'rim' || r.role === 'optics') {
      pbr.baseColorTexture = { index: texFor(r.base) };
      if (r.mr != null) pbr.metallicRoughnessTexture = { index: texFor(r.mr) };
      if (r.metallicFactor !== undefined) pbr.metallicFactor = r.metallicFactor;
      if (r.roughnessFactor !== undefined) pbr.roughnessFactor = r.roughnessFactor;
    } else if (r.role === 'glass') {
      pbr.baseColorFactor = [0, 0, 0, r.alpha ?? 0.7];
      pbr.metallicFactor = 0;
      pbr.roughnessFactor = 0;
    }
    const mat = { name: matName, pbrMetallicRoughness: pbr };
    if (r.role === 'glass') mat.alphaMode = 'BLEND';
    if (r.doubleSided || r.role === 'glass') mat.doubleSided = true;
    materials.push(mat);

    const posView = addView(Buffer.from(r.positions.buffer, r.positions.byteOffset, r.positions.byteLength), 34962);
    const nrmView = addView(Buffer.from(r.normals.buffer, r.normals.byteOffset, r.normals.byteLength), 34962);
    const uvView = addView(Buffer.from(r.uvs.buffer, r.uvs.byteOffset, r.uvs.byteLength), 34962);
    const idxView = addView(Buffer.from(r.indices.buffer, r.indices.byteOffset, r.indices.byteLength), 34963);

    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < r.positions.length; i += 3) for (let k = 0; k < 3; k++) { const v = r.positions[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    const vc = r.positions.length / 3;
    const posAcc = accessors.push({ bufferView: posView, componentType: 5126, count: vc, type: 'VEC3', min: mn, max: mx }) - 1;
    const nrmAcc = accessors.push({ bufferView: nrmView, componentType: 5126, count: vc, type: 'VEC3' }) - 1;
    const uvAcc = accessors.push({ bufferView: uvView, componentType: 5126, count: vc, type: 'VEC2' }) - 1;
    const idxAcc = accessors.push({ bufferView: idxView, componentType: r.indices instanceof Uint16Array ? 5123 : 5125, count: r.indices.length, type: 'SCALAR' }) - 1;

    const meshName = { body: 'Body', glass: 'Glass', optics: 'Optics', wheel: 'Wheels', rim: 'Rims' }[r.role];
    meshes.push({ name: meshName, primitives: [{ attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc }, indices: idxAcc, material: materials.length - 1, mode: 4 }] });
    nodes.push({ mesh: meshes.length - 1, name: meshName });
    roleMeta[r.role] = { triangles: r.tris, vertices: vc, materialName: r.materialName };
  }

  const json = {
    asset: {
      version: '2.0',
      generator: 'Apex Rider car pack optimiser (tools/build_car_models.mjs)',
      extras: {
        author: 'Comrade1280 (https://sketchfab.com/comrade1280)',
        license: 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)',
        source: 'https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5',
        title: 'Generic passenger car pack',
        model: car.id,
      },
    },
    scene: 0,
    scenes: [{ name: car.id, nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    textures: texturesJson,
    images,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteLen }],
  };

  const binBuf = Buffer.concat(chunks);
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  if (jsonBuf.length % 4) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad4(jsonBuf.length), 0x20)]);
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const out = Buffer.alloc(12);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(jsonBuf.length, 0);
  jh.write('JSON', 4, 'ascii');
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(binBuf.length, 0);
  bh.write('BIN\0', 4, 'ascii');
  return { glb: Buffer.concat([out, jh, jsonBuf, bh, binBuf]), roleMeta, images: images.length };
}

fs.mkdirSync(OUT, { recursive: true });
console.log('\nWriting GLBs →', OUT);
const manifest = {};
let totalBytes = 0;
for (const car of carsOut) {
  const { glb, roleMeta, images } = buildCarGlb(car);
  const file = path.join(OUT, `${car.id}.glb`);
  fs.writeFileSync(file, glb);
  totalBytes += glb.length;
  manifest[car.id] = {
    file: `${car.id}.glb`,
    length: +car.dims.length.toFixed(2),
    width: +car.dims.width.toFixed(2),
    height: +car.dims.height.toFixed(2),
    triangles: Object.values(roleMeta).reduce((a, m) => a + m.triangles, 0),
    drawCalls: Object.keys(roleMeta).length,
    textures: images,
    bytes: glb.length,
  };
  console.log(`  ${car.id.padEnd(9)} ${(glb.length / 1024).toFixed(0).padStart(5)} KB  ${(manifest[car.id].triangles + '').padStart(5)} tris  ${manifest[car.id].drawCalls} draw calls  ${images} textures  L×W×H=${manifest[car.id].length}×${manifest[car.id].width}×${manifest[car.id].height}`);
}
console.log(`Total: ${carsOut.length} cars, ${(totalBytes / 1048576).toFixed(2)} MB (source pack: ${(fileBuf.length / 1048576).toFixed(2)} MB)`);
if (DUMP) fs.writeFileSync(path.join(DUMP, 'manifest.json'), JSON.stringify(manifest, null, 2));
