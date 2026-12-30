#!/usr/bin/env node
// Builds the optimised Suzuki GSX-R 600 GLB for the starter motorcycle from the
// Sketchfab "2017 SUZUKI GSX-R 600" model by dragos12_ (CC-BY-4.0).
//
// What it does:
//   1. Parses the downloaded Sketchfab GLB, drops the display stand, bakes all parts
//      into bike-local space (front -Z, wheels on y = 0, centred on the footprint).
//   2. Splits the shared rim mesh into front/rear wheels and moves each wheel around
//      its own axle so the game can spin and lightly steer them.
//   3. Groups parts by material, keeps only the UV sets each material uses and drops
//      unused tangents / extra UV channels (the source wastes ~15 MB on those).
//   4. Downscales all embedded 2K/4K textures to web-friendly sizes with headless
//      Chrome, keeping alpha for transparent decals/glass.
//   5. Drops the expensive KHR_materials_transmission extension (glass stays as
//      regular alpha-blended glass) and writes one core-spec + clearcoat/specular GLB.
//
// Usage: node tools/build_bike_models.mjs [--src <source.glb>] [--out <file.glb>] [--dump <dir>]
// Requires: playwright-core (devDependency) and a local Chrome/Edge install (CHROME_PATH).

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

const SRC = path.resolve(ROOT, arg('src', 'source-assets/models/bikes/2017_suzuki_gsx-r_600.glb'));
const OUT = path.resolve(ROOT, arg('out', 'public/models/bike/2017_suzuki_gsx-r_600.glb'));
const DUMP = arg('dump', '') ? path.resolve(ROOT, arg('dump', '')) : null;

// --------------------------------------------------------------------------- GLB parsing
const fileBuf = fs.readFileSync(SRC);
if (fileBuf.toString('ascii', 0, 4) !== 'glTF') throw new Error('Not a GLB file: ' + SRC);
let off = 12;
let gltf = null;
let bin = null;
while (off < fileBuf.length) {
  const len = fileBuf.readUInt32LE(off);
  const type = fileBuf.readUInt32LE(off + 4);
  const data = fileBuf.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) gltf = JSON.parse(data.toString('utf8'));
  else if (type === 0x004e4942) bin = data;
  off += 8 + len;
}
if (!gltf || !bin) throw new Error('Invalid GLB: missing JSON or BIN chunk');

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
  const x2 = x + x,
    y2 = y + y,
    z2 = z + z;
  const xx = x * x2,
    xy = x * y2,
    xz = x * z2,
    yy = y * y2,
    yz = y * z2,
    zz = z * z2,
    wx = w * x2,
    wy = w * y2,
    wz = w * z2;
  return [
    [(1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0],
    [(xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0],
    [(xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0],
    [t[0], t[1], t[2], 1],
  ];
}
const IDENTITY = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 1],
];
const mul = (a, b) =>
  [0, 1, 2, 3].map((c) =>
    [0, 1, 2, 3].map(
      (i) => a[0][i] * b[c][0] + a[1][i] * b[c][1] + a[2][i] * b[c][2] + a[3][i] * b[c][3]
    )
  );
function invert(m) {
  const A = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => m[c][r]));
  const M = A.map((row, i) => [...row, ...[0, 1, 2, 3].map((k) => (k === i ? 1 : 0))]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let k = 0; k < 8; k++) M[c][k] /= d;
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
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
function normalMatrix(m) {
  const inv = invert(m);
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

const COMP = {
  5120: [Int8Array, 1],
  5121: [Uint8Array, 1],
  5122: [Int16Array, 2],
  5123: [Uint16Array, 2],
  5125: [Uint32Array, 4],
  5126: [Float32Array, 4],
};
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
      const o = base + i * stride + k * bytes;
      let v;
      if (Arr === Float32Array) v = bin.readFloatLE(o);
      else if (Arr === Uint32Array) v = bin.readUInt32LE(o);
      else if (Arr === Uint16Array) v = bin.readUInt16LE(o);
      else if (Arr === Uint8Array) v = bin.readUInt8(o);
      else if (Arr === Int16Array) v = bin.readInt16LE(o);
      else if (Arr === Int8Array) v = bin.readInt8(o);
      else throw new Error('accessor componentType ' + acc.componentType);
      out[i * num + k] = v;
    }
  }
  return out;
}

function texInfoList(info) {
  if (!info || typeof info !== 'object' || Array.isArray(info) || info.index == null) return [];
  return [info];
}

/** Highest texCoord channel used by any texture in the material. */
function maxUvForMaterial(mat) {
  const infos = [];
  const pbr = mat.pbrMetallicRoughness || {};
  infos.push(...texInfoList(pbr.baseColorTexture), ...texInfoList(pbr.metallicRoughnessTexture));
  infos.push(
    ...texInfoList(mat.normalTexture),
    ...texInfoList(mat.occlusionTexture),
    ...texInfoList(mat.emissiveTexture)
  );
  const ext = mat.extensions || {};
  for (const e of Object.values(ext)) {
    if (!e || typeof e !== 'object') continue;
    for (const [k, v] of Object.entries(e)) {
      if (/Texture$/i.test(k)) infos.push(...texInfoList(v));
    }
  }
  let max = 0;
  for (const info of infos) max = Math.max(max, info.texCoord || 0);
  return max;
}

function materialHasAlpha(mat) {
  return mat.alphaMode === 'BLEND' || mat.alphaMode === 'MASK';
}

// --------------------------------------------------------------------------- collect primitives
// Rotate the Sketchfab bike (+X forward) so it faces -Z (the game's forward axis):
//   (x, y, z) -> (z, y, -x)
const prims = [];
const globalMin = [Infinity, Infinity, Infinity];
const globalMax = [-Infinity, -Infinity, -Infinity];

function walk(nodeIdx, parentM) {
  const n = gltf.nodes[nodeIdx];
  const name = n.name || '';
  if (/^stand/i.test(name)) return;
  // The Sketchfab wrapper tilts the whole bike 2° around Z for its showcase pose, which
  // leaves the rear tyre floating once grounded. Drop that wrapper pose and keep it level.
  const localM = name === 'gsxr600_0' ? IDENTITY : nodeMatrix(n);
  const M = mul(parentM, localM);
  if (n.mesh != null) {
    const mesh = gltf.meshes[n.mesh];
    for (const p of mesh.primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      const mat = gltf.materials[p.material];
      const posRaw = readAccessor(p.attributes.POSITION);
      const nrmRaw = readAccessor(p.attributes.NORMAL);
      const idxRaw = readAccessor(p.indices);
      const nm = normalMatrix(M);
      const count = posRaw.length / 3;
      const positions = new Float32Array(count * 3);
      const normals = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const w = xf(M, posRaw[i * 3], posRaw[i * 3 + 1], posRaw[i * 3 + 2]);
        // rotate +90° around Y: (x, y, z) -> (z, y, -x)
        positions[i * 3] = w[2];
        positions[i * 3 + 1] = w[1];
        positions[i * 3 + 2] = -w[0];
        const wn = xfDir(nm, nrmRaw[i * 3], nrmRaw[i * 3 + 1], nrmRaw[i * 3 + 2]);
        normals[i * 3] = wn[2];
        normals[i * 3 + 1] = wn[1];
        normals[i * 3 + 2] = -wn[0];
      }
      const uvCount = maxUvForMaterial(mat) + 1;
      const uvs = [];
      for (let u = 0; u < uvCount; u++) {
        const acc = p.attributes[`TEXCOORD_${u}`];
        uvs.push(acc != null ? readAccessor(acc) : new Float32Array(count * 2));
      }
      const indices = Uint32Array.from(idxRaw);
      prims.push({
        sourceNode: name,
        sourceMesh: mesh.name || '',
        materialName: mat.name || '',
        materialIndex: p.material,
        positions,
        normals,
        uvs,
        indices,
      });
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) {
          const v = positions[i * 3 + k];
          if (v < globalMin[k]) globalMin[k] = v;
          if (v > globalMax[k]) globalMax[k] = v;
        }
      }
    }
  }
  for (const c of n.children || []) walk(c, M);
}

const sceneIdx = gltf.scene ?? 0;
for (const rootNode of gltf.scenes[sceneIdx].nodes || []) walk(rootNode, IDENTITY);

// Centre the footprint on X/Z and rest the tyres on y = 0.
const offset = [
  -(globalMin[0] + globalMax[0]) / 2,
  -globalMin[1],
  -(globalMin[2] + globalMax[2]) / 2,
];
for (const p of prims) {
  for (let i = 0; i < p.positions.length; i += 3) {
    p.positions[i] += offset[0];
    p.positions[i + 1] += offset[1];
    p.positions[i + 2] += offset[2];
  }
}
const bounds = {
  min: globalMin.map((v, k) => v + offset[k]),
  max: globalMax.map((v, k) => v + offset[k]),
};

function primBounds(p) {
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = p.positions[i + k];
      if (v < mn[k]) mn[k] = v;
      if (v > mx[k]) mx[k] = v;
    }
  }
  return { min: mn, max: mx, center: mn.map((v, k) => (v + mx[k]) / 2), size: mx.map((v, k) => v - mn[k]) };
}

// Wheel centres come from the front/back tyre primitives.
const frontTyre = prims.find((p) => /fronttyre/i.test(p.materialName));
const rearTyre = prims.find((p) => /backtyre/i.test(p.materialName));
if (!frontTyre || !rearTyre) throw new Error('Could not locate front/back tyre meshes');
const frontCenter = primBounds(frontTyre).center;
const rearCenter = primBounds(rearTyre).center;
const frontRadius = primBounds(frontTyre).size[1] / 2;
const rearRadius = primBounds(rearTyre).size[1] / 2;
console.log('Bike bounds:', {
  size: bounds.max.map((v, k) => +(v - bounds.min[k]).toFixed(3)),
  min: bounds.min.map((v) => +v.toFixed(3)),
  max: bounds.max.map((v) => +v.toFixed(3)),
});
console.log('Front wheel:', frontCenter.map((v) => +v.toFixed(3)), 'r=', +frontRadius.toFixed(3));
console.log('Rear wheel: ', rearCenter.map((v) => +v.toFixed(3)), 'r=', +rearRadius.toFixed(3));

// --------------------------------------------------------------------------- split roles + merge per material
// Roles: body (static chassis), front (steers + spins), rear (spins).
// Tyres map directly; the shared rim mesh is split by triangle centroid proximity to each wheel.
const ROLE_ORDER = ['body', 'front', 'rear'];
const groups = new Map(); // `${role}|${matIdx}` -> group

function getGroup(role, p) {
  const key = `${role}|${p.materialIndex}`;
  let g = groups.get(key);
  if (!g) {
    g = {
      role,
      materialIndex: p.materialIndex,
      materialName: p.materialName,
      positions: [],
      normals: [],
      uvs: Array.from({ length: p.uvs.length }, () => []),
      indices: [],
      vertexCount: 0,
    };
    groups.set(key, g);
  }
  return g;
}

for (const p of prims) {
  const name = p.materialName.toLowerCase();
  let baseRole = 'body';
  if (name.includes('fronttyre')) baseRole = 'front';
  else if (name.includes('backtyre')) baseRole = 'rear';
  else if (name.includes('rim516')) baseRole = 'split';

  const triCount = p.indices.length / 3;
  const triRole = new Array(triCount);
  for (let t = 0; t < triCount; t++) {
    let role = baseRole;
    if (baseRole === 'split') {
      const i0 = p.indices[t * 3] * 3;
      const i1 = p.indices[t * 3 + 1] * 3;
      const i2 = p.indices[t * 3 + 2] * 3;
      const cy = (p.positions[i0 + 1] + p.positions[i1 + 1] + p.positions[i2 + 1]) / 3;
      const cz = (p.positions[i0 + 2] + p.positions[i1 + 2] + p.positions[i2 + 2]) / 3;
      const df = Math.hypot(cy - frontCenter[1], cz - frontCenter[2]);
      const dr = Math.hypot(cy - rearCenter[1], cz - rearCenter[2]);
      if (df <= frontRadius + 0.025 && df <= dr) role = 'front';
      else if (dr <= rearRadius + 0.025) role = 'rear';
      else role = 'body';
    }
    triRole[t] = role;
  }

  const maps = {};
  for (let t = 0; t < triCount; t++) {
    const role = triRole[t];
    const g = getGroup(role, p);
    if (!maps[role]) maps[role] = new Map();
    const map = maps[role];
    for (let c = 0; c < 3; c++) {
      const oldIdx = p.indices[t * 3 + c];
      let newIdx = map.get(oldIdx);
      if (newIdx === undefined) {
        newIdx = g.vertexCount++;
        map.set(oldIdx, newIdx);
        g.positions.push(p.positions[oldIdx * 3], p.positions[oldIdx * 3 + 1], p.positions[oldIdx * 3 + 2]);
        g.normals.push(p.normals[oldIdx * 3], p.normals[oldIdx * 3 + 1], p.normals[oldIdx * 3 + 2]);
        for (let u = 0; u < p.uvs.length; u++) {
          g.uvs[u].push(p.uvs[u][oldIdx * 2], p.uvs[u][oldIdx * 2 + 1]);
        }
      }
      g.indices.push(newIdx);
    }
  }
  // Groups for roles that use a different UV count than this primitive need matching arrays.
  void baseRole;
}

// Normalise UV array lengths across merged primitives (same material always has the same count,
// but guard against missing channels).
const orderedGroups = [...groups.values()].sort((a, b) => {
  const rr = ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role);
  return rr !== 0 ? rr : a.materialIndex - b.materialIndex;
});
for (const g of orderedGroups) {
  g.positions = new Float32Array(g.positions);
  g.normals = new Float32Array(g.normals);
  g.uvs = g.uvs.map((a) => new Float32Array(a));
  const idx = new Uint16Array(g.indices);
  g.indices = g.vertexCount > 65535 ? new Uint32Array(g.indices) : idx;
  console.log(
    `  role=${g.role.padEnd(5)} mat=${g.materialName.padEnd(24)} verts=${String(g.vertexCount).padStart(6)} tris=${String(g.indices.length / 3).padStart(6)} uvSets=${g.uvs.length}`
  );
}

// --------------------------------------------------------------------------- texture jobs + material output
// Source image index -> { target width, mime, quality, alpha }
const texJobs = new Map();
const materialCache = new Map();
const outputTextures = [];
const outputImages = [];
const srcToOutputTex = new Map();
let outputMats = [];

const ROLE_TARGET = {
  base: { w: 1024, quality: 0.87 },
  normal: { w: 1024, quality: 0.87 },
  mr: { w: 512, quality: 0.85 },
  emissive: { w: 512, quality: 0.87 },
  ao: { w: 512, quality: 0.85 },
  clearcoat: { w: 512, quality: 0.85 },
  specular: { w: 512, quality: 0.87 },
};

function registerTex(srcIdx, role, alpha) {
  const t = ROLE_TARGET[role] || ROLE_TARGET.base;
  const cur = texJobs.get(srcIdx);
  const mime = alpha ? 'image/png' : 'image/jpeg';
  if (!cur) texJobs.set(srcIdx, { w: t.w, quality: t.quality, mime, alpha: !!alpha });
  else {
    cur.w = Math.max(cur.w, t.w);
    cur.quality = Math.max(cur.quality, t.quality);
    if (alpha) {
      cur.alpha = true;
      cur.mime = 'image/png';
    }
  }
}

function mapTexture(srcIdx, role, alpha) {
  if (!srcToOutputTex.has(srcIdx)) {
    registerTex(srcIdx, role, alpha);
    const outImageIndex = outputImages.length;
    outputImages.push(null); // filled after resize
    const outTexIndex = outputTextures.length;
    outputTextures.push({ sampler: 0, source: outImageIndex });
    srcToOutputTex.set(srcIdx, outTexIndex);
  } else if (alpha) {
    registerTex(srcIdx, role, true);
  }
  return srcToOutputTex.get(srcIdx);
}

function remapInfo(info, role, alpha) {
  const tex = gltf.textures[info.index];
  const srcIdx = tex.source;
  const out = { ...info, index: mapTexture(srcIdx, role, alpha) };
  return out;
}

function convertMaterial(mat) {
  if (materialCache.has(mat)) return materialCache.get(mat);
  const out = { name: mat.name };
  const pbrSrc = mat.pbrMetallicRoughness || {};
  const pbr = {};
  for (const [k, v] of Object.entries(pbrSrc)) {
    if (/Texture$/i.test(k)) pbr[k] = remapInfo(v, k === 'baseColorTexture' ? 'base' : 'mr', false);
    else pbr[k] = v;
  }
  out.pbrMetallicRoughness = pbr;
  if (mat.normalTexture) out.normalTexture = remapInfo(mat.normalTexture, 'normal', false);
  if (mat.occlusionTexture) out.occlusionTexture = remapInfo(mat.occlusionTexture, 'ao', false);
  if (mat.emissiveTexture) out.emissiveTexture = remapInfo(mat.emissiveTexture, 'emissive', false);
  if (mat.emissiveFactor) out.emissiveFactor = mat.emissiveFactor;
  const isAlpha = materialHasAlpha(mat);
  if (isAlpha) {
    out.alphaMode = mat.alphaMode;
    if (mat.alphaCutoff != null) out.alphaCutoff = mat.alphaCutoff;
  }
  const isGlass = /glass/i.test(mat.name || '');
  if (isGlass) {
    out.alphaMode = 'BLEND';
    out.doubleSided = true;
  }
  if (mat.doubleSided) out.doubleSided = true;

  // Keep clearcoat/specular (they don't trigger extra render passes); drop transmission.
  const extOut = {};
  const ext = mat.extensions || {};
  if (ext.KHR_materials_clearcoat) {
    const cc = { ...ext.KHR_materials_clearcoat };
    if (cc.clearcoatTexture) cc.clearcoatTexture = remapInfo(cc.clearcoatTexture, 'clearcoat', false);
    if (cc.clearcoatRoughnessTexture)
      cc.clearcoatRoughnessTexture = remapInfo(cc.clearcoatRoughnessTexture, 'clearcoat', false);
    if (cc.clearcoatNormalTexture)
      cc.clearcoatNormalTexture = remapInfo(cc.clearcoatNormalTexture, 'normal', false);
    extOut.KHR_materials_clearcoat = cc;
  }
  if (ext.KHR_materials_specular) {
    const sp = { ...ext.KHR_materials_specular };
    if (sp.specularTexture) sp.specularTexture = remapInfo(sp.specularTexture, 'specular', false);
    if (sp.specularColorTexture) sp.specularColorTexture = remapInfo(sp.specularColorTexture, 'specular', false);
    extOut.KHR_materials_specular = sp;
  }
  if (Object.keys(extOut).length) out.extensions = extOut;

  const idx = outputMats.length;
  outputMats.push(out);
  materialCache.set(mat, idx);
  return idx;
}

// Convert materials in deterministic group order.
for (const g of orderedGroups) {
  g.materialOutputIndex = convertMaterial(gltf.materials[g.materialIndex]);
  if (g.uvs.length !== maxUvForMaterial(gltf.materials[g.materialIndex]) + 1) {
    throw new Error(`UV set mismatch for ${g.materialName}`);
  }
  // Alpha materials need their base-color texture kept as PNG with alpha.
  const matSrc = gltf.materials[g.materialIndex];
  if (materialHasAlpha(matSrc)) {
    const baseInfo = matSrc.pbrMetallicRoughness?.baseColorTexture;
    if (baseInfo) {
      const srcIdx = gltf.textures[baseInfo.index].source;
      registerTex(srcIdx, 'base', true);
    }
  }
}

// --------------------------------------------------------------------------- texture resizing (headless Chrome)
function imageDimensions(data, mime) {
  if (mime === 'image/png') {
    if (data.length < 24) return null;
    return { w: data.readUInt32BE(16), h: data.readUInt32BE(20) };
  }
  if (mime === 'image/jpeg' && data[0] === 0xff && data[1] === 0xd8) {
    let p = 2;
    while (p < data.length) {
      if (data[p] !== 0xff) {
        p++;
        continue;
      }
      const m = data[p + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { h: data.readUInt16BE(p + 5), w: data.readUInt16BE(p + 7) };
      }
      p += 2 + data.readUInt16BE(p + 2);
    }
  }
  return null;
}

async function processTextures() {
  const ids = [...texJobs.keys()].sort((a, b) => a - b);
  const originals = new Map();
  for (const i of ids) {
    const img = gltf.images[i];
    const bv = gltf.bufferViews[img.bufferView];
    const data = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    originals.set(i, { mime: img.mimeType, data, dims: imageDimensions(data, img.mimeType) });
  }

  let browser = null;
  let page = null;
  let closeServer = null;
  const outputBySrc = new Map();

  // Fast path: keep already-small PNGs untouched (preserves palette/alpha exactly).
  const pending = [];
  for (const i of ids) {
    const job = texJobs.get(i);
    const orig = originals.get(i);
    const dims = orig.dims;
    if (job.mime === 'image/png' && orig.mime === 'image/png' && dims && dims.w <= job.w) {
      outputBySrc.set(i, { data: Buffer.from(orig.data), mime: 'image/png', w: dims.w, h: dims.h });
    } else if (job.mime === 'image/jpeg' && orig.mime === 'image/jpeg' && dims && dims.w <= job.w) {
      outputBySrc.set(i, { data: Buffer.from(orig.data), mime: 'image/jpeg', w: dims.w, h: dims.h });
    } else {
      pending.push(i);
    }
  }

  if (pending.length) {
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
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    closeServer = () => new Promise((r) => server.close(r));
    const port = server.address().port;

    const candidates = [
      process.env.CHROME_PATH,
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/usr/bin/google-chrome',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].filter(Boolean);
    const executablePath = candidates.find((p) => fs.existsSync(p));
    if (!executablePath) throw new Error('Chrome/Edge not found. Set CHROME_PATH.');
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--mute-audio'],
    });
    page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);

    for (const i of pending) {
      const job = texJobs.get(i);
      const orig = originals.get(i);
      const res = await page.evaluate(
        async ({ i, w, quality, mime, outMime }) => {
          const buf = await (await fetch('/img/' + i)).arrayBuffer();
          const blob = new Blob([buf], { type: mime });
          const bmp = await createImageBitmap(blob);
          const srcW = bmp.width;
          const srcH = bmp.height;
          const tw = Math.min(w, srcW);
          const th = Math.max(1, Math.round((tw * srcH) / srcW));
          const canvas = new OffscreenCanvas(tw, th);
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(bmp, 0, 0, tw, th);
          bmp.close();
          const out = await canvas.convertToBlob(
            outMime === 'image/png' ? { type: 'image/png' } : { type: 'image/jpeg', quality }
          );
          const outBuf = new Uint8Array(await out.arrayBuffer());
          let s = '';
          const CH = 0x8000;
          for (let k = 0; k < outBuf.length; k += CH) s += String.fromCharCode.apply(null, outBuf.subarray(k, k + CH));
          return { b64: btoa(s), w: tw, h: th };
        },
        { i, w: job.w, quality: job.quality, mime: orig.mime, outMime: job.mime }
      );
      const data = Buffer.from(res.b64, 'base64');
      outputBySrc.set(i, { data, mime: job.mime, w: res.w, h: res.h });
      if (DUMP) {
        fs.mkdirSync(DUMP, { recursive: true });
        const ext = job.mime === 'image/png' ? 'png' : 'jpg';
        fs.writeFileSync(path.join(DUMP, `tex_${String(i).padStart(2, '0')}_${res.w}px.${ext}`), data);
      }
    }
  }

  if (browser) await browser.close();
  if (closeServer) await closeServer();

  let total = 0;
  let totalOrig = 0;
  let kept = 0;
  for (const i of [...texJobs.keys()].sort((a, b) => a - b)) {
    const out = outputBySrc.get(i);
    total += out.data.length;
    totalOrig += originals.get(i).data.length;
    if (!pending.includes(i)) kept++;
  }
  // Image slots were allocated in mapTexture() call order (= sorted source index order? not guaranteed).
  // Rebuild slots by source-image registration order.
  return { outputBySrc, total, totalOrig, kept, pendingCount: pending.length };
}

// outputImages slots were created when mapTexture() registered sources; map source->slot is needed.
// srcToOutputTex maps source image -> texture index; texture.source is the image slot.
const srcToImageSlot = new Map();
for (const [srcIdx, texIdx] of srcToOutputTex.entries()) {
  srcToImageSlot.set(srcIdx, outputTextures[texIdx].source);
}

const texResult = await processTextures();
console.log(
  `Textures: ${srcToOutputTex.size} used (${(texResult.totalOrig / 1048576).toFixed(2)} MB source → ${(
    texResult.total / 1048576
  ).toFixed(2)} MB output; resized ${texResult.pendingCount}, kept ${texResult.kept})`
);
for (const [srcIdx, slot] of srcToImageSlot.entries()) {
  const t = texResult.outputBySrc.get(srcIdx);
  if (!t) throw new Error('Missing resized texture ' + srcIdx);
  outputImages[slot] = {
    bufferView: -1,
    mimeType: t.mime,
    name: `gsxr600_tex${srcIdx}`,
  };
  outputImages[slot]._data = t.data;
}
if (outputImages.some((im) => !im)) throw new Error('Unfilled output image slot');

// --------------------------------------------------------------------------- GLB writer
function pad4(n) {
  return (4 - (n % 4)) % 4;
}

const chunks = [];
let byteLen = 0;
const bufferViews = [];
const accessors = [];

function addView(buf, target) {
  const o = byteLen;
  chunks.push(buf);
  byteLen += buf.length;
  const pad = pad4(byteLen);
  if (pad) {
    chunks.push(Buffer.alloc(pad));
    byteLen += pad;
  }
  bufferViews.push({ buffer: 0, byteOffset: o, byteLength: buf.length, ...(target ? { target } : {}) });
  return bufferViews.length - 1;
}

const images = [];
for (const im of outputImages) {
  const bv = addView(im._data);
  delete im._data;
  im.bufferView = bv;
  images.push(im);
}

// meshes + nodes
const meshes = [];
const nodes = [];

function addMeshForGroup(g, center) {
  const attrs = {};
  const pos = new Float32Array(g.positions);
  if (center) {
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] -= center[0];
      pos[i + 1] -= center[1];
      pos[i + 2] -= center[2];
    }
  }
  let mn = [Infinity, Infinity, Infinity];
  let mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = pos[i + k];
      if (v < mn[k]) mn[k] = v;
      if (v > mx[k]) mx[k] = v;
    }
  }
  const posView = addView(Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength), 34962);
  attrs.POSITION = accessors.push({
    bufferView: posView,
    componentType: 5126,
    count: pos.length / 3,
    type: 'VEC3',
    min: mn,
    max: mx,
  }) - 1;

  const nrmView = addView(Buffer.from(g.normals.buffer, g.normals.byteOffset, g.normals.byteLength), 34962);
  attrs.NORMAL = accessors.push({
    bufferView: nrmView,
    componentType: 5126,
    count: g.normals.length / 3,
    type: 'VEC3',
  }) - 1;

  for (let u = 0; u < g.uvs.length; u++) {
    const uv = g.uvs[u];
    const uvView = addView(Buffer.from(uv.buffer, uv.byteOffset, uv.byteLength), 34962);
    attrs[`TEXCOORD_${u}`] = accessors.push({
      bufferView: uvView,
      componentType: 5126,
      count: uv.length / 2,
      type: 'VEC2',
    }) - 1;
  }

  const idxView = addView(Buffer.from(g.indices.buffer, g.indices.byteOffset, g.indices.byteLength), 34963);
  const idxAcc = accessors.push({
    bufferView: idxView,
    componentType: g.indices instanceof Uint16Array ? 5123 : 5125,
    count: g.indices.length,
    type: 'SCALAR',
  }) - 1;

  const roleName = { body: 'Body', front: 'FrontWheel', rear: 'RearWheel' }[g.role];
  const matShort = g.materialName.replace(/^mat_/, '').replace(/[^a-z0-9]+/gi, '_');
  const meshName = `${roleName}_${matShort}`;
  meshes.push({
    name: meshName,
    primitives: [
      {
        attributes: attrs,
        indices: idxAcc,
        material: g.materialOutputIndex,
        mode: 4,
      },
    ],
  });
  return meshes.length - 1;
}

const rootNodes = [];
const frontMeshNodes = [];
const rearMeshNodes = [];
for (const g of orderedGroups) {
  if (g.role === 'body') {
    const meshIdx = addMeshForGroup(g, null);
    nodes.push({ name: `Body_${g.materialName}`, mesh: meshIdx });
    rootNodes.push(nodes.length - 1);
  } else if (g.role === 'front') {
    const meshIdx = addMeshForGroup(g, frontCenter);
    nodes.push({ name: `FrontWheel_${g.materialName}`, mesh: meshIdx });
    frontMeshNodes.push(nodes.length - 1);
  } else if (g.role === 'rear') {
    const meshIdx = addMeshForGroup(g, rearCenter);
    nodes.push({ name: `RearWheel_${g.materialName}`, mesh: meshIdx });
    rearMeshNodes.push(nodes.length - 1);
  }
}

// FrontWheel spins around its local X axis; Steer yaws around the front axle (visual steering).
nodes.push({ name: 'FrontWheel', children: frontMeshNodes });
const frontWheelNode = nodes.length - 1;
nodes.push({ name: 'Steer', translation: [0, frontCenter[1], frontCenter[2]], children: [frontWheelNode] });
const steerNode = nodes.length - 1;
rootNodes.push(steerNode);

nodes.push({ name: 'RearWheel', translation: [0, rearCenter[1], rearCenter[2]], children: rearMeshNodes });
const rearWheelNode = nodes.length - 1;
rootNodes.push(rearWheelNode);

const usedExt = new Set();
for (const m of outputMats) for (const k of Object.keys(m.extensions || {})) usedExt.add(k);

const json = {
  asset: {
    version: '2.0',
    generator: 'Apex Rider bike model optimiser (tools/build_bike_models.mjs)',
    extras: {
      author: 'dragos12_ (https://sketchfab.com/dragos12_)',
      license: 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)',
      source:
        'https://sketchfab.com/3d-models/2017-suzuki-gsx-r-600-213987aa811240328b97b125e35e22a2',
      title: '2017 SUZUKI GSX-R 600',
      model: 'corsa150',
    },
  },
  scene: 0,
  scenes: [{ name: 'gsxr600', nodes: rootNodes }],
  nodes,
  meshes,
  materials: outputMats,
  textures: outputTextures,
  images,
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  accessors,
  bufferViews,
  buffers: [{ byteLength: byteLen }],
};
if (usedExt.size) json.extensionsUsed = [...usedExt];

const binBuf = Buffer.concat(chunks);
let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
if (jsonBuf.length % 4) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad4(jsonBuf.length), 0x20)]);
const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
const header = Buffer.alloc(12);
header.write('glTF', 0, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8);
jh.writeUInt32LE(jsonBuf.length, 0);
jh.write('JSON', 4, 'ascii');
const bh = Buffer.alloc(8);
bh.writeUInt32LE(binBuf.length, 0);
bh.write('BIN\0', 4, 'ascii');
const glb = Buffer.concat([header, jh, jsonBuf, bh, binBuf]);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, glb);
if (DUMP) {
  fs.mkdirSync(DUMP, { recursive: true });
  fs.writeFileSync(
    path.join(DUMP, 'manifest.json'),
    JSON.stringify(
      {
        file: path.basename(OUT),
        bytes: glb.length,
        sourceBytes: fileBuf.length,
        dimensions: { length: +(bounds.max[2] - bounds.min[2]).toFixed(3), width: +(bounds.max[0] - bounds.min[0]).toFixed(3), height: +(bounds.max[1] - bounds.min[1]).toFixed(3) },
        frontWheel: frontCenter.map((v) => +v.toFixed(3)),
        rearWheel: rearCenter.map((v) => +v.toFixed(3)),
        nodes: nodes.length,
        meshes: meshes.length,
        materials: outputMats.length,
        images: images.length,
      },
      null,
      2
    )
  );
}
console.log(
  `Wrote ${path.relative(ROOT, OUT)} — ${(glb.length / 1048576).toFixed(2)} MB (source ${(
    fileBuf.length / 1048576
  ).toFixed(2)} MB), ${nodes.length} nodes, ${meshes.length} meshes, ${outputMats.length} materials, ${images.length} textures`
);
