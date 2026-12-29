// Golden-hour highway environment: sky dome, sun + shadows, scrolling road textures,
// instanced/recycled roadside scenery (trees, streetlights, buildings, guardrails, billboards),
// distant mountain layers and clouds.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, clamp01 } from '../core/Utils.js';
import { trs, mergeTransformed } from './geoUtils.js';
import { LANES, ONCOMING_LANES } from '../data/traffic.js';

export const WORLD_SPAN = 800;
export const BEHIND_Z = 45;
const ROAD_LEN = 800;
const ROAD_CENTER_Z = 40 - ROAD_LEN / 2; // +40 .. -760
const ROAD_TILE = 16; // metres per texture tile

export const SUN_DIR = new THREE.Vector3(-0.45, 0.42, -0.79).normalize();
export const FOG_COLOR = 0xefa77c;

const _dummy = new THREE.Object3D();

// ----------------------------------------------------------------------------- Canvas textures

function canvasTexture(w, h, draw, { anisotropy = 4, repeat = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = anisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createRoadTexture(aniso) {
  return canvasTexture(
    512,
    1024,
    (g, w, h) => {
      const rng = makeRng(1337);
      g.fillStyle = '#34363c';
      g.fillRect(0, 0, w, h);
      // Asphalt speckle
      for (let i = 0; i < 15000; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const s = 0.6 + rng() * 1.6;
        const v = Math.floor(34 + rng() * 54);
        g.fillStyle = `rgba(${v},${v + 2},${v + 7},${0.22 + rng() * 0.35})`;
        g.fillRect(x, y, s, s);
      }
      // Polished tyre tracks in every lane
      const centers = LANES.map((x) => (x + 7.2) / 14.4);
      for (const lc of centers) {
        for (const off of [-0.048, 0.048]) {
          const x = (lc + off) * w;
          const grad = g.createLinearGradient(x - 34, 0, x + 34, 0);
          grad.addColorStop(0, 'rgba(14,15,19,0)');
          grad.addColorStop(0.5, 'rgba(14,15,19,0.4)');
          grad.addColorStop(1, 'rgba(14,15,19,0)');
          g.fillStyle = grad;
          g.fillRect(x - 34, 0, 68, h);
        }
      }
      // Faint longitudinal streaks
      for (let i = 0; i < 70; i++) {
        const x = rng() * w;
        g.fillStyle = `rgba(255,255,255,${0.012 + rng() * 0.022})`;
        g.fillRect(x, rng() * h, 1 + rng() * 2, 40 + rng() * 260);
      }
      // Tar crack repairs
      g.strokeStyle = 'rgba(15,16,20,0.55)';
      g.lineWidth = 2;
      for (let i = 0; i < 9; i++) {
        let x = rng() * w;
        let y = rng() * h;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += (rng() - 0.5) * 26;
          y += 18 + rng() * 30;
          g.lineTo(x, y);
        }
        g.stroke();
      }

      // Lane markings: one 5m dash per 16m tile on the three lane dividers
      g.fillStyle = '#e7e3d6';
      const dashH = 320;
      for (const lc of [0.25, 0.5, 0.75]) {
        g.fillRect(lc * w - 3.5, 0, 7, dashH);
      }
      // Edge lines: yellow by the median (left), white on the outside (right)
      g.fillStyle = '#e7b13a';
      g.fillRect(0.036 * w, 0, 9, h);
      g.fillStyle = '#e7e3d6';
      g.fillRect(0.955 * w, 0, 9, h);

      // Wear over the paint
      for (let i = 0; i < 900; i++) {
        const x = rng() * w;
        const y = rng() * h;
        g.fillStyle = `rgba(38,40,46,${0.25 + rng() * 0.4})`;
        g.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 3);
      }
    },
    { anisotropy: aniso }
  );
}

function createConcreteTexture(aniso, seed = 5, base = [110, 110, 108]) {
  return canvasTexture(
    128,
    128,
    (g, w, h) => {
      const rng = makeRng(seed);
      g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        const v = Math.floor(base[0] - 26 + rng() * 54);
        g.fillStyle = `rgba(${v},${v},${v - 2},${0.25 + rng() * 0.3})`;
        g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
      }
      // Expansion joint
      g.fillStyle = 'rgba(30,30,32,0.55)';
      g.fillRect(0, 0, w, 3);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(0, 3, w, 1);
    },
    { anisotropy: aniso }
  );
}

function createGroundTexture(aniso) {
  return canvasTexture(
    256,
    256,
    (g, w, h) => {
      const rng = makeRng(99);
      g.fillStyle = '#6f6546';
      g.fillRect(0, 0, w, h);
      const palette = ['#7c7350', '#665c40', '#857650', '#5d5740', '#8a7c58', '#6a6347'];
      for (let i = 0; i < 220; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 6 + rng() * 26;
        g.fillStyle = palette[Math.floor(rng() * palette.length)];
        g.globalAlpha = 0.25 + rng() * 0.3;
        g.beginPath();
        g.ellipse(x, y, r, r * (0.4 + rng() * 0.5), rng() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 3500; i++) {
        const v = Math.floor(70 + rng() * 80);
        g.fillStyle = `rgba(${v + 14},${v + 4},${v - 18},${0.2 + rng() * 0.3})`;
        g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
      }
    },
    { anisotropy: aniso }
  );
}

function createBuildingTexture({ base, win, lit, cols, rows, frame }) {
  return canvasTexture(
    160,
    320,
    (g, w, h) => {
      const rng = makeRng(Math.floor(base.length * 31 + cols * 7 + rows));
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      // vertical shading
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(255,220,180,0.14)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.32)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);

      const mx = 10;
      const myTop = 14;
      const myBottom = 12;
      const cellW = (w - mx * 2) / cols;
      const cellH = (h - myTop - myBottom) / rows;
      const padX = cellW * 0.2;
      const padY = cellH * 0.26;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = mx + c * cellW + padX;
          const y = myTop + r * cellH + padY;
          const ww = cellW - padX * 2;
          const wh = cellH - padY * 2;
          g.fillStyle = frame;
          g.fillRect(x - 1.5, y - 1.5, ww + 3, wh + 3);
          if (rng() < lit) {
            const a = 0.65 + rng() * 0.35;
            g.fillStyle = win;
            g.globalAlpha = a;
            g.fillRect(x, y, ww, wh);
            g.globalAlpha = 1;
            g.fillStyle = 'rgba(255,255,255,0.22)';
            g.fillRect(x, y, ww, wh * 0.35);
          } else {
            const sg = g.createLinearGradient(x, y, x + ww, y + wh);
            sg.addColorStop(0, '#33465c');
            sg.addColorStop(1, '#141b26');
            g.fillStyle = sg;
            g.fillRect(x, y, ww, wh);
          }
        }
      }
      // Ground floor plinth
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(0, h - myBottom, w, myBottom);
    },
    { anisotropy: 2, repeat: false }
  );
}

function createBillboardTexture(title, sub, c1, c2, accent) {
  return canvasTexture(
    512,
    220,
    (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      // diagonal speed stripes
      g.globalAlpha = 0.16;
      g.fillStyle = '#ffffff';
      for (let i = -2; i < 12; i++) {
        g.beginPath();
        g.moveTo(i * 70, h);
        g.lineTo(i * 70 + 34, h);
        g.lineTo(i * 70 + 150, 0);
        g.lineTo(i * 70 + 116, 0);
        g.closePath();
        g.fill();
      }
      g.globalAlpha = 1;
      // border
      g.strokeStyle = accent;
      g.lineWidth = 10;
      g.strokeRect(5, 5, w - 10, h - 10);
      // title
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'italic 900 84px Arial Black, Arial, sans-serif';
      g.shadowColor = 'rgba(0,0,0,0.45)';
      g.shadowBlur = 8;
      g.shadowOffsetY = 5;
      g.fillText(title, w / 2, h * 0.42);
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      g.fillStyle = accent;
      g.font = 'bold 30px Arial, sans-serif';
      g.fillText(sub.toUpperCase(), w / 2, h * 0.76);
    },
    { anisotropy: 4, repeat: false }
  );
}

function createRidge({ z, xSpread, count, minH, maxH, minR, maxR, peakColor, baseColor, seed }) {
  const rng = makeRng(seed);
  const parts = [];
  const peak = new THREE.Color(peakColor);
  const base = new THREE.Color(baseColor);
  const tmp = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const x = -xSpread + 2 * xSpread * ((i + 0.15 + rng() * 0.7) / count);
    const r = minR + rng() * (maxR - minR);
    const h = minH + rng() * (maxH - minH);
    const geom = new THREE.ConeGeometry(r, h, 5 + Math.floor(rng() * 3), 1).toNonIndexed();
    geom.deleteAttribute('uv');
    const pos = geom.getAttribute('position');
    const nor = geom.getAttribute('normal');
    const colors = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v) + h / 2;
      const t = clamp01(y / h);
      const shade = 0.92 + clamp01(nor.getX(v) * -0.35 + 0.2) * 0.16;
      tmp.copy(base).lerp(peak, Math.pow(t, 0.8)).multiplyScalar(shade);
      colors[v * 3] = tmp.r;
      colors[v * 3 + 1] = tmp.g;
      colors[v * 3 + 2] = tmp.b;
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.applyMatrix4(trs(x, h / 2 - 6, 0, 0, rng() * Math.PI * 2, 0, 1, 1, 0.62));
    parts.push(geom);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.position.z = z;
  mesh.renderOrder = -5;
  mesh.frustumCulled = false;
  return mesh;
}

// ----------------------------------------------------------------------------- Scrollers

class InstancedScroller {
  constructor(geometry, material, transforms, { span = WORLD_SPAN, behind = BEHIND_Z, castShadow = false, receiveShadow = false } = {}) {
    this.span = span;
    this.behind = behind;
    this.items = transforms.map((t) => ({
      x: t.x,
      y: t.y ?? 0,
      z: t.z,
      rx: t.rx ?? 0,
      ry: t.ry ?? 0,
      rz: t.rz ?? 0,
      sx: t.sx ?? t.s ?? 1,
      sy: t.sy ?? t.s ?? 1,
      sz: t.sz ?? t.s ?? 1,
    }));
    this.mesh = new THREE.InstancedMesh(geometry, material, this.items.length);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = receiveShadow;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._write();
  }

  _write() {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      _dummy.position.set(it.x, it.y, it.z);
      _dummy.rotation.set(it.rx, it.ry, it.rz);
      _dummy.scale.set(it.sx, it.sy, it.sz);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dz) {
    let wrapped = false;
    for (const it of this.items) {
      it.z += dz;
      if (it.z > this.behind) {
        it.z -= this.span;
        wrapped = true;
      }
    }
    if (wrapped) this._write();
  }
}

class GroupScroller {
  constructor(entries, { span = WORLD_SPAN, behind = BEHIND_Z } = {}) {
    this.span = span;
    this.behind = behind;
    this.entries = entries;
  }
  update(dz) {
    for (const e of this.entries) {
      e.z += dz;
      if (e.z > this.behind) e.z -= this.span;
      e.group.position.z = e.z;
    }
  }
}

// ----------------------------------------------------------------------------- Environment

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.distance = 0;
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.scrollers = [];
    this.scrollTextures = [];
    this.clouds = [];
    this.shadowsEnabled = true;

    scene.background = new THREE.Color(FOG_COLOR);
    scene.fog = new THREE.Fog(FOG_COLOR, 115, 640);

    this._buildLighting();
    this._buildSky();
    this._buildEnvironmentMap();
    this._buildRoad();
    this._buildBarriers();
    this._buildStreetlights();
    this._buildTrees();
    this._buildBuildings();
    this._buildBillboards();
    this._buildRelief();
  }

  // --------------------------------------------------------------- lighting & sky
  _buildLighting() {
    const scene = this.scene;
    this.hemi = new THREE.HemisphereLight(0xbcd2ff, 0x806853, 0.95);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffd0a0, 3.2);
    const target = new THREE.Vector3(0, 0, -40);
    this.sun.position.copy(target).addScaledVector(SUN_DIR, 180);
    this.sun.target.position.copy(target);
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -90;
    sc.right = 90;
    sc.top = 95;
    sc.bottom = -95;
    sc.near = 20;
    sc.far = 430;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.055;
    this.sun.shadow.radius = 2.2;

    // Cool sky fill from behind/right to lift shadows
    this.fill = new THREE.DirectionalLight(0x86a8ff, 0.55);
    this.fill.position.set(70, 45, 60);
    scene.add(this.fill);
  }

  _buildSky() {
    const skyGeo = new THREE.SphereGeometry(1400, 40, 24);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1d3c78) },
        midColor: { value: new THREE.Color(0xa8709a) },
        horizonColor: { value: new THREE.Color(0xffbb7a) },
        sunColor: { value: new THREE.Color(0xffd9a4) },
        sunDir: { value: SUN_DIR.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float t1 = smoothstep(0.0, 0.14, h);
          float t2 = smoothstep(0.06, 0.55, h);
          vec3 col = mix(horizonColor, midColor, t1);
          col = mix(col, topColor, t2);
          float s = max(dot(dir, normalize(sunDir)), 0.0);
          float lowGlow = pow(1.0 - h, 3.5);
          col += sunColor * lowGlow * 0.10;
          col += sunColor * pow(s, 5.0) * 0.26;
          col += sunColor * pow(s, 36.0) * 0.5;
          col += vec3(1.0, 0.95, 0.86) * smoothstep(0.9992, 0.99975, s) * 2.2;
          col = mix(col, horizonColor, smoothstep(0.0, -0.1, dir.y));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, this.skyMat);
    sky.position.set(0, -40, -120);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.sky = sky;

    // Sun billboard glow (soft halo)
    const glowTex = canvasTexture(
      128,
      128,
      (g, w, h) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
        grad.addColorStop(0, 'rgba(255,244,220,1)');
        grad.addColorStop(0.18, 'rgba(255,224,170,0.85)');
        grad.addColorStop(0.5, 'rgba(255,190,120,0.28)');
        grad.addColorStop(1, 'rgba(255,170,100,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      },
      { repeat: false, anisotropy: 1 }
    );
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
      })
    );
    glow.position.copy(SUN_DIR).multiplyScalar(1300).add(new THREE.Vector3(0, -30, -120));
    glow.lookAt(0, 1.4, 0);
    glow.renderOrder = -9;
    this.scene.add(glow);
  }

  _buildEnvironmentMap() {
    const renderer = this.renderer;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const skyMat = this.skyMat.clone();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), skyMat);
    envScene.add(envSky);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(90, 24),
      new THREE.MeshBasicMaterial({ color: 0x8a7458, toneMapped: false })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.5;
    envScene.add(ground);
    // A few dark blocks so reflections have contrast
    const blockMat = new THREE.MeshBasicMaterial({ color: 0x3a3f52, toneMapped: false });
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(8, 14 + i * 3, 8), blockMat);
      const a = (i / 6) * Math.PI * 2 + 0.4;
      b.position.set(Math.cos(a) * 45, 5, Math.sin(a) * 45);
      envScene.add(b);
    }
    const rt = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 0.55;
    this.envRT = rt;
    pmrem.dispose();
    envScene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    skyMat.dispose();
  }

  // ---------------------------------------------------------------------- road
  _addPlane(w, l, x, y, z, material, { receiveShadow = true } = {}) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = receiveShadow;
    this.scene.add(mesh);
    return mesh;
  }

  _buildRoad() {
    const aniso = this.aniso;
    const roadTexA = createRoadTexture(aniso);
    roadTexA.repeat.set(1, ROAD_LEN / ROAD_TILE);
    const roadMatA = new THREE.MeshStandardMaterial({ map: roadTexA, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.25 });
    this._addPlane(14.4, ROAD_LEN, 0, 0.02, ROAD_CENTER_Z, roadMatA);
    this.scrollTextures.push({ tex: roadTexA, tile: ROAD_TILE, baseX: 0 });

    const roadTexB = roadTexA.clone();
    roadTexB.needsUpdate = true;
    roadTexB.repeat.set(-1, ROAD_LEN / ROAD_TILE);
    roadTexB.offset.x = 1;
    const roadMatB = roadMatA.clone();
    roadMatB.map = roadTexB;
    this._addPlane(14.4, ROAD_LEN, -19.0, 0.02, ROAD_CENTER_Z, roadMatB);
    this.scrollTextures.push({ tex: roadTexB, tile: ROAD_TILE, baseX: 1 });

    // Shoulders / median strip
    const shoulderTex = createConcreteTexture(aniso, 5, [104, 104, 102]);
    shoulderTex.repeat.set(1, ROAD_LEN / 8);
    const shoulderMat = new THREE.MeshStandardMaterial({ map: shoulderTex, roughness: 0.95, envMapIntensity: 0.2 });
    this._addPlane(1.9, ROAD_LEN, 8.15, 0.015, ROAD_CENTER_Z, shoulderMat); // own right shoulder
    this._addPlane(1.8, ROAD_LEN, -8.1, 0.015, ROAD_CENTER_Z, shoulderMat); // own left shoulder
    this.scrollTextures.push({ tex: shoulderTex, tile: 8, baseX: 0 });

    const shoulderTexB = shoulderTex.clone();
    shoulderTexB.needsUpdate = true;
    const shoulderMatB = new THREE.MeshStandardMaterial({ map: shoulderTexB, roughness: 0.95, envMapIntensity: 0.2 });
    const oppShoulder = this._addPlane(1.8, ROAD_LEN, -27.1, 0.015, ROAD_CENTER_Z, shoulderMatB);
    oppShoulder.visible = true;
    this._addPlane(1.7, ROAD_LEN, -10.65, 0.012, ROAD_CENTER_Z, shoulderMat.clone());
    this.scrollTextures.push({ tex: shoulderTexB, tile: 8, baseX: 0 });

    // Ground
    const groundTex = createGroundTexture(aniso);
    groundTex.repeat.set(150, 150);
    const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, metalness: 0, envMapIntensity: 0.15 });
    const ground = this._addPlane(2100, 2100, 0, -0.04, -520, groundMat);
    ground.receiveShadow = true;
    this.scrollTextures.push({ tex: groundTex, tile: 14, baseX: 0 });
  }

  _buildBarriers() {
    const aniso = this.aniso;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xc3c9d1, metalness: 0.82, roughness: 0.36, envMapIntensity: 1.1 });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x7f8791, metalness: 0.7, roughness: 0.5 });
    const addBox = (w, h, d, x, y, z, mat, opts = {}) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (opts.castShadow) m.castShadow = true;
      if (opts.receiveShadow) m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };

    // Right guardrail (own carriageway)
    addBox(0.08, 0.3, ROAD_LEN, 9.02, 0.6, ROAD_CENTER_Z, steelMat, { receiveShadow: true });
    addBox(0.1, 0.07, ROAD_LEN, 9.0, 0.71, ROAD_CENTER_Z, steelDark);
    addBox(0.1, 0.07, ROAD_LEN, 9.0, 0.49, ROAD_CENTER_Z, steelDark);
    // Left outer guardrail (opposite carriageway)
    addBox(0.08, 0.3, ROAD_LEN, -27.98, 0.6, ROAD_CENTER_Z, steelMat, { receiveShadow: true });
    addBox(0.1, 0.07, ROAD_LEN, -27.96, 0.71, ROAD_CENTER_Z, steelDark);

    // Guardrail posts (instanced, recycled)
    const postGeo = new THREE.BoxGeometry(0.11, 0.74, 0.15);
    postGeo.translate(0, 0.37, 0);
    const posts = [];
    const postSpacing = 4;
    for (let i = 0; i < WORLD_SPAN / postSpacing; i++) {
      const z = 43 - i * postSpacing;
      posts.push({ x: 9.12, z });
      posts.push({ x: -27.9 + 0.12, z: z - 2 });
    }
    const postScroller = new InstancedScroller(postGeo, steelDark, posts, { castShadow: false });
    this.scene.add(postScroller.mesh);
    this.scrollers.push(postScroller);

    // Median concrete barrier
    const concTex = createConcreteTexture(aniso, 12, [168, 163, 152]);
    concTex.repeat.set(1, 44);
    const concMat = new THREE.MeshStandardMaterial({ map: concTex, roughness: 0.92, envMapIntensity: 0.3 });
    const barrier = addBox(0.56, 0.86, ROAD_LEN, -9.55, 0.43, ROAD_CENTER_Z, concMat, { castShadow: true, receiveShadow: true });
    barrier.castShadow = false;
    addBox(0.68, 0.1, ROAD_LEN, -9.55, 0.9, ROAD_CENTER_Z, concMat);
    this.scrollTextures.push({ tex: concTex, tile: 18, baseX: 0 });

    // Amber reflectors along the median barrier
    const reflGeo = new THREE.BoxGeometry(0.1, 0.14, 0.05);
    const reflMat = new THREE.MeshBasicMaterial({ color: 0xffb347, fog: true });
    const refl = [];
    for (let i = 0; i < 64; i++) {
      refl.push({ x: -9.55, y: 1.02, z: 42 - i * (WORLD_SPAN / 64) });
    }
    const reflScroller = new InstancedScroller(reflGeo, reflMat, refl);
    this.scene.add(reflScroller.mesh);
    this.scrollers.push(reflScroller);
  }

  _buildStreetlights() {
    // Local geometry: pole at origin, arm reaching toward -X (over the road)
    const structGeo = mergeTransformed([
      { geometry: new THREE.CylinderGeometry(0.085, 0.15, 9.2, 8), matrix: trs(0, 4.6, 0) },
      { geometry: new THREE.CylinderGeometry(0.2, 0.26, 0.55, 8), matrix: trs(0, 0.275, 0) },
      { geometry: new THREE.BoxGeometry(3.5, 0.1, 0.12), matrix: trs(-1.7, 9.12, 0, 0, 0, 0.04) },
      { geometry: new THREE.BoxGeometry(0.08, 1.35, 0.08), matrix: trs(-0.52, 8.52, 0, 0, 0, 0.72) },
      { geometry: new THREE.BoxGeometry(1.05, 0.14, 0.36), matrix: trs(-3.3, 9.06, 0) },
    ]);
    const lensGeo = new THREE.BoxGeometry(0.84, 0.05, 0.26);
    lensGeo.translate(-3.3, 8.975, 0);

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x474d57, metalness: 0.65, roughness: 0.48 });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xfff0c9, toneMapped: false, fog: true });

    const transforms = [];
    const spacing = 40;
    const perSide = WORLD_SPAN / spacing;
    for (let i = 0; i < perSide; i++) {
      const z = 38 - i * spacing;
      transforms.push({ x: 9.75, y: 0, z, ry: 0 });
      transforms.push({ x: -28.75, y: 0, z: z - spacing / 2, ry: Math.PI });
    }
    const poles = new InstancedScroller(structGeo, poleMat, transforms);
    const lenses = new InstancedScroller(lensGeo, lensMat, transforms);
    this.scene.add(poles.mesh, lenses.mesh);
    // Keep both in lock-step: update lenses then poles with same dz — identical item z lists.
    this.scrollers.push(lenses, poles);
  }

  _buildTrees() {
    const rng = makeRng(2024);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 2.6, 6);
    trunkGeo.translate(0, 1.3, 0);
    const coniferGeo = mergeTransformed([
      { geometry: new THREE.ConeGeometry(1.75, 3.3, 7), matrix: trs(0, 3.2, 0) },
      { geometry: new THREE.ConeGeometry(1.32, 2.7, 7), matrix: trs(0, 4.9, 0) },
      { geometry: new THREE.ConeGeometry(0.85, 2.0, 7), matrix: trs(0, 6.35, 0) },
    ]);
    const leafGeo = mergeGeometries(
      [
        new THREE.IcosahedronGeometry(1.95, 1).translate(0, 4.25, 0),
        new THREE.IcosahedronGeometry(1.35, 1).translate(0.95, 3.55, 0.45),
        new THREE.IcosahedronGeometry(1.25, 1).translate(-0.85, 3.65, -0.35),
      ].map((g) => {
        g.deleteAttribute('uv');
        return g;
      }),
      false
    );

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2c, roughness: 0.95 });
    const folMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
    const coniferColors = [0x39543a, 0x42603d, 0x4d6a42, 0x355048, 0x56704a];
    const leafColors = [0x74813f, 0x8b833d, 0x9c7a3a, 0x6c7e46, 0xa6693a, 0x7c8c4a];

    const trunks = [];
    const conifers = [];
    const leaves = [];

    const placeTree = (list, side, count, xMin, xMax, kind) => {
      for (let i = 0; i < count; i++) {
        const z = 42 - rng() * (WORLD_SPAN - 12);
        const x = side * (xMin + rng() * (xMax - xMin));
        const s = 0.68 + rng() * 0.72;
        const ry = rng() * Math.PI * 2;
        const item = { x, y: 0, z, ry, sx: s * (0.85 + rng() * 0.3), sy: s, sz: s * (0.85 + rng() * 0.3) };
        list.push(item);
        trunks.push({ x, y: 0, z, ry, sx: s, sy: s, sz: s });
      }
    };

    // Concentrate trees in view-relevant strips beside both carriageways
    placeTree(conifers, 1, 40, 12, 28, 'conifer');
    placeTree(conifers, -1, 34, 31, 42, 'conifer');
    placeTree(leaves, 1, 26, 11.5, 26, 'leaf');
    placeTree(leaves, -1, 24, 30.5, 41, 'leaf');

    // Instance colours
    const buildColored = (geo, mat, list, colors) => {
      const scroller = new InstancedScroller(geo, mat, list, { castShadow: true });
      const col = new THREE.Color();
      list.forEach((_, i) => {
        col.set(colors[Math.floor(rng() * colors.length)]);
        col.multiplyScalar(0.88 + rng() * 0.24);
        scroller.mesh.setColorAt(i, col);
      });
      scroller.mesh.instanceColor.needsUpdate = true;
      return scroller;
    };

    const trunkScroller = new InstancedScroller(trunkGeo, trunkMat, trunks, { castShadow: true });
    const coniferScroller = buildColored(coniferGeo, folMat, conifers, coniferColors);
    const leafScroller = buildColored(leafGeo, folMat, leaves, leafColors);
    this.scene.add(trunkScroller.mesh, coniferScroller.mesh, leafScroller.mesh);
    this.scrollers.push(trunkScroller, coniferScroller, leafScroller);
  }

  _buildBuildings() {
    const protos = [
      { w: 12, d: 12, h: 27, base: '#3c4250', win: '#ffd27a', lit: 0.4, cols: 5, rows: 9, frame: '#262b35' },
      { w: 16, d: 13, h: 17, base: '#5b4b43', win: '#ffcf87', lit: 0.36, cols: 6, rows: 5, frame: '#3a302b' },
      { w: 10, d: 10, h: 36, base: '#2c3a4e', win: '#c4e2ff', lit: 0.3, cols: 4, rows: 12, frame: '#1d2735' },
      { w: 21, d: 15, h: 12, base: '#4d4742', win: '#ffe0a3', lit: 0.46, cols: 8, rows: 4, frame: '#34302c' },
      { w: 13, d: 13, h: 22, base: '#423c4a', win: '#ffd9a0', lit: 0.38, cols: 5, rows: 8, frame: '#2c2832' },
    ];
    const rng = makeRng(777);
    const lists = protos.map(() => []);
    const sideCount = 15;
    for (const side of [1, -1]) {
      for (let i = 0; i < sideCount; i++) {
        const pi = Math.floor(rng() * protos.length);
        const z = 40 - i * (WORLD_SPAN / sideCount) - rng() * 18;
        const x = side === 1 ? 42 + rng() * 28 : -(55 + rng() * 30);
        const sy = 0.72 + rng() * 0.62;
        const sxz = 0.9 + rng() * 0.2;
        lists[pi].push({ x, y: 0, z, ry: (rng() - 0.5) * 0.25, sx: sxz, sy, sz: sxz });
      }
    }

    const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a2c33, roughness: 0.85 });
    protos.forEach((p, idx) => {
      const tex = createBuildingTexture(p);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.08, envMapIntensity: 0.4 });
      const geo = new THREE.BoxGeometry(p.w, p.h, p.d);
      geo.translate(0, p.h / 2, 0);
      const scroller = new InstancedScroller(geo, mat, lists[idx]);
      // Roof caps: identical x/z tracks (so both wrap in lock-step), sitting on top of each scaled tower
      const roofList = lists[idx].map((t) => ({ ...t, y: p.h * t.sy + 0.2 }));
      const roofScroller = new InstancedScroller(new THREE.BoxGeometry(p.w + 0.6, 0.45, p.d + 0.6), roofMat, roofList);
      this.scene.add(scroller.mesh, roofScroller.mesh);
      this.scrollers.push(roofScroller, scroller);
    });
  }

  _buildBillboards() {
    const ads = [
      { title: 'APEX RIDER', sub: 'Ride the edge', c1: '#ff8a1e', c2: '#c2280c', accent: '#ffe9c2' },
      { title: 'TURBO COLA', sub: 'Ice cold speed', c1: '#1c8fd6', c2: '#0b3d7a', accent: '#7fe8ff' },
      { title: 'NITRO FUEL', sub: '0 to 100 energy', c1: '#22b573', c2: '#0c5a3c', accent: '#d8ffe9' },
      { title: 'MOTO CITY', sub: 'Gear up · Ride on', c1: '#7a3df0', c2: '#2c1470', accent: '#e7d8ff' },
      { title: 'HIGHWAY 66', sub: 'Next exit 2 km', c1: '#f2b11b', c2: '#8a4b08', accent: '#fff6d8' },
      { title: 'VELOCITY', sub: 'Performance parts', c1: '#e33f6d', c2: '#6d1030', accent: '#ffd9e3' },
    ];
    const postMat = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.6, roughness: 0.5 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c1f25, metalness: 0.5, roughness: 0.5 });
    this.billboardEntries = [];
    ads.forEach((ad, i) => {
      const group = new THREE.Group();
      const side = i % 2 === 0 ? 1 : -1;
      group.position.x = side === 1 ? 15.5 : -33.2;
      group.rotation.y = side === 1 ? -0.18 : 0.2;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 3.6), new THREE.MeshBasicMaterial({ map: createBillboardTexture(ad.title, ad.sub, ad.c1, ad.c2, ad.accent), toneMapped: false }));
      panel.position.set(0, 7.2, 0.16);
      const back = new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.0, 0.22), frameMat);
      back.position.set(0, 7.2, 0);
      const postGeoL = new THREE.BoxGeometry(0.28, 5.6, 0.28);
      const p1 = new THREE.Mesh(postGeoL, postMat);
      p1.position.set(-2.6, 2.8, 0);
      const p2 = new THREE.Mesh(postGeoL, postMat);
      p2.position.set(2.6, 2.8, 0);
      const catwalk = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.16, 0.7), frameMat);
      catwalk.position.set(0, 5.25, 0.2);
      group.add(back, panel, p1, p2, catwalk);
      const z = 8 - i * 137 - (i % 2) * 20;
      group.position.z = z;
      this.scene.add(group);
      this.billboardEntries.push({ group, z });
    });
    this.scrollers.push(new GroupScroller(this.billboardEntries));
  }

  _buildRelief() {
    // Distant ridges (unaffected by scene fog so they layer in front of the sky)
    this.scene.add(
      createRidge({
        z: -980,
        xSpread: 900,
        count: 15,
        minH: 120,
        maxH: 250,
        minR: 160,
        maxR: 280,
        peakColor: 0x9a7490,
        baseColor: 0xf3ad85,
        seed: 11,
      }),
      createRidge({
        z: -860,
        xSpread: 800,
        count: 13,
        minH: 75,
        maxH: 160,
        minR: 125,
        maxR: 215,
        peakColor: 0x86627f,
        baseColor: 0xe9a07f,
        seed: 23,
      }),
      createRidge({
        z: -745,
        xSpread: 720,
        count: 12,
        minH: 30,
        maxH: 78,
        minR: 105,
        maxR: 175,
        peakColor: 0x735c69,
        baseColor: 0xd69072,
        seed: 37,
      })
    );

    // Soft dusk clouds
    const cloudTex = canvasTexture(
      128,
      64,
      (g, w, h) => {
        g.clearRect(0, 0, w, h);
        const blobs = [
          [0.3, 0.55, 0.24],
          [0.5, 0.45, 0.28],
          [0.69, 0.57, 0.22],
          [0.42, 0.62, 0.22],
        ];
        for (const [bx, by, br] of blobs) {
          const gr = g.createRadialGradient(bx * w, by * h, 1, bx * w, by * h, br * w);
          gr.addColorStop(0, 'rgba(255,255,255,0.75)');
          gr.addColorStop(0.55, 'rgba(255,255,255,0.32)');
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr;
          g.fillRect(0, 0, w, h);
        }
      },
      { repeat: false, anisotropy: 1 }
    );
    const rng = makeRng(4242);
    const cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      color: 0xffd9c2,
      opacity: 0.75,
    });
    const cloudGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 9; i++) {
      const mat = cloudMat.clone();
      mat.opacity = 0.32 + rng() * 0.34;
      const m = new THREE.Mesh(cloudGeo, mat);
      const w = 170 + rng() * 170;
      m.scale.set(w, w * (0.2 + rng() * 0.1), 1);
      m.position.set(-780 + rng() * 1560, 170 + rng() * 160, -1040 - rng() * 60);
      m.renderOrder = -6;
      this.scene.add(m);
      this.clouds.push({ mesh: m, speed: 0.9 + rng() * 1.4 });
    }
  }

  // ------------------------------------------------------------------- runtime

  update(dt, speed) {
    const dz = speed * dt;
    this.distance += dz;
    for (const st of this.scrollTextures) {
      st.tex.offset.y = (this.distance / st.tile) % 1;
      if (st.baseX !== undefined && st.tex.repeat.x < 0) st.tex.offset.x = st.baseX;
    }
    if (dz > 0) {
      for (const s of this.scrollers) s.update(dz);
    }
    for (const c of this.clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 860) c.mesh.position.x -= 1720;
    }
  }

  /** Toggle real-time shadows for quality settings. */
  setShadows(enabled, mapSize = 2048) {
    this.shadowsEnabled = enabled;
    this.sun.castShadow = enabled;
    if (enabled && this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
  }
}
