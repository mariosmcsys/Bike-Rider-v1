// Speed sensation + crash effects: camera-space speed lines and pooled point particles.

import * as THREE from 'three';
import { rand, smoothstep, clamp01 } from '../core/Utils.js';

function makeSoftDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class ParticleSystem {
  constructor(count, { size, opacity, additive, gravity, drag, texture }) {
    this.count = count;
    this.gravity = gravity;
    this.drag = drag;
    this.cursor = 0;
    this.alive = 0;

    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.baseColors = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    for (let i = 0; i < count; i++) this.positions[i * 3 + 1] = -9999;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size,
        map: texture,
        vertexColors: true,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        sizeAttenuation: true,
      })
    );
    this.points.frustumCulled = false;
    this.geometry = geo;
  }

  emit(x, y, z, vx, vy, vz, color, life) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.velocities[i * 3] = vx;
    this.velocities[i * 3 + 1] = vy;
    this.velocities[i * 3 + 2] = vz;
    this.baseColors[i * 3] = color.r;
    this.baseColors[i * 3 + 1] = color.g;
    this.baseColors[i * 3 + 2] = color.b;
    this.colors[i * 3] = color.r;
    this.colors[i * 3 + 1] = color.g;
    this.colors[i * 3 + 2] = color.b;
    this.life[i] = life;
    this.maxLife[i] = life;
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      dirty = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = -9999;
        continue;
      }
      const k = Math.max(0, 1 - this.drag * dt);
      this.velocities[i * 3] *= k;
      this.velocities[i * 3 + 1] = this.velocities[i * 3 + 1] * k + this.gravity * dt;
      this.velocities[i * 3 + 2] *= k;
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
      const t = clamp01(this.life[i] / this.maxLife[i]);
      const fade = Math.min(1, t * 2.2);
      this.colors[i * 3] = this.baseColors[i * 3] * fade;
      this.colors[i * 3 + 1] = this.baseColors[i * 3 + 1] * fade;
      this.colors[i * 3 + 2] = this.baseColors[i * 3 + 2] * fade;
    }
    if (dirty) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;
    }
  }

  clear() {
    for (let i = 0; i < this.count; i++) {
      this.life[i] = 0;
      this.positions[i * 3 + 1] = -9999;
    }
    this.geometry.attributes.position.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, camera) {
    this.camera = camera;
    this.active = false;
    this._buildSpeedLines();
    const dot = makeSoftDot();
    this.sparks = new ParticleSystem(130, {
      size: 0.16,
      opacity: 1,
      additive: true,
      gravity: -9.5,
      drag: 0.9,
      texture: dot,
    });
    this.smoke = new ParticleSystem(70, {
      size: 0.85,
      opacity: 0.42,
      additive: false,
      gravity: 0.9,
      drag: 1.4,
      texture: dot,
    });
    // Particles live in world space around the player (bike root is at z=0)
    scene.add(this.sparks.points, this.smoke.points);

    this._sparkColorA = new THREE.Color(0xffd27a);
    this._sparkColorB = new THREE.Color(0xff8a2a);
    this._sparkColorC = new THREE.Color(0xfff3d0);
    this._smokeColor = new THREE.Color(0x9a948c);
  }

  _buildSpeedLines() {
    this.LINE_COUNT = 70;
    this.lineData = [];
    const positions = new Float32Array(this.LINE_COUNT * 6);
    for (let i = 0; i < this.LINE_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = rand(1.5, 6.8);
      this.lineData.push({
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * 0.75,
        z: rand(-30, -1.5),
      });
      positions[i * 6 + 1] = -9999;
      positions[i * 6 + 4] = -9999;
    }
    this.linePositions = positions;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.lineMaterial = new THREE.LineBasicMaterial({
      color: 0xfff1dc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    this.speedLines = new THREE.LineSegments(geo, this.lineMaterial);
    this.speedLines.frustumCulled = false;
    this.speedLines.renderOrder = 20;
    this.speedLines.visible = false;
    this.camera.add(this.speedLines);
  }

  _respawnLine(line) {
    const angle = Math.random() * Math.PI * 2;
    const radius = rand(1.5, 6.8);
    line.x = Math.cos(angle) * radius;
    line.y = Math.sin(angle) * radius * 0.72;
    line.z = rand(-32, -26);
  }

  reset() {
    this.sparks.clear();
    this.smoke.clear();
    this.lineMaterial.opacity = 0;
    this.speedLines.visible = false;
  }

  /** Scale how many speed lines are drawn (quality setting). Fraction 0..1. */
  setDensity(fraction) {
    const count = Math.max(0, Math.floor(this.LINE_COUNT * fraction));
    this.speedLines.geometry.setDrawRange(0, count * 2);
  }

  /** speedFrac = speed / topSpeed, boost 0..1 extra intensity. */
  update(dt, speedFrac, active) {
    // ---- Speed lines ----
    const show = active && speedFrac > 0.42;
    this.speedLines.visible = show;
    if (show) {
      const intensity = smoothstep(0.42, 0.98, speedFrac);
      this.lineMaterial.opacity = intensity * 0.42;
      const len = 0.7 + intensity * 3.6;
      const move = (26 + speedFrac * 70) * dt;
      const pos = this.linePositions;
      for (let i = 0; i < this.LINE_COUNT; i++) {
        const l = this.lineData[i];
        l.z += move;
        if (l.z > -0.6) this._respawnLine(l);
        const j = i * 6;
        pos[j] = l.x;
        pos[j + 1] = l.y;
        pos[j + 2] = l.z;
        pos[j + 3] = l.x;
        pos[j + 4] = l.y;
        pos[j + 5] = l.z - len;
      }
      this.speedLines.geometry.attributes.position.needsUpdate = true;
    }
    // ---- Particles ----
    this.sparks.update(dt);
    this.smoke.update(dt);
  }

  /** Big spark + smoke burst for a crash. */
  crashBurst(x, speed) {
    const sp = Math.min(45, 22 + speed * 0.4);
    for (let i = 0; i < sp; i++) {
      const col = Math.random() < 0.5 ? this._sparkColorA : Math.random() < 0.5 ? this._sparkColorB : this._sparkColorC;
      const vx = rand(-3.5, 3.5);
      const vy = rand(1.2, 6.5);
      const vz = rand(-6, 9) + speed * 0.12;
      this.sparks.emit(x + rand(-0.5, 0.5), rand(0.35, 1.1), rand(-1.6, -0.4), vx, vy, vz, col, rand(0.35, 0.85));
    }
    for (let i = 0; i < 26; i++) {
      this.smoke.emit(
        x + rand(-0.7, 0.7),
        rand(0.25, 0.9),
        rand(-1.4, 0.4),
        rand(-1.4, 1.4),
        rand(0.4, 1.8),
        rand(-1, 3),
        this._smokeColor,
        rand(0.7, 1.5)
      );
    }
  }

  /** Small streak of light when brushing past a vehicle. */
  nearMissBurst(x, side, strong) {
    const n = strong ? 14 : 8;
    const col = strong ? this._sparkColorC : this._sparkColorA;
    for (let i = 0; i < n; i++) {
      this.sparks.emit(
        x + side * rand(0.55, 0.85),
        rand(0.45, 1.15),
        rand(-1.8, 0.6),
        -side * rand(0.2, 0.9),
        rand(0.1, 0.9),
        rand(2, 7),
        col,
        rand(0.18, 0.38)
      );
    }
  }
}
