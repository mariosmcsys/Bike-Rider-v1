// 3D showroom used by the Garage screen: rotating bike on a lit pedestal with neon backdrop.

import * as THREE from 'three';
import { createBikeModel } from './BikeFactory.js';
import { getBike } from '../data/bikes.js';

export class Garage {
  constructor(renderer, envTexture) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060911);
    this.scene.fog = new THREE.Fog(0x060911, 11, 30);
    this.scene.environment = envTexture || null;
    this.scene.environmentIntensity = 0.8;

    this.camera = new THREE.PerspectiveCamera(33, 1, 0.1, 80);
    this.yaw = -0.75;
    this.yawVel = 0;
    this.dragging = false;
    this.lastDragX = 0;
    this.idleTime = 0;
    this.currentBikeId = null;
    this.model = null;
    this.stacked = false;

    this._build();
  }

  _build() {
    const scene = this.scene;

    this.turntable = new THREE.Group();
    scene.add(this.turntable);

    // ---- Floor
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f18,
      metalness: 0.82,
      roughness: 0.3,
      envMapIntensity: 0.6,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    scene.add(floor);

    // ---- Pedestal
    const pedMat = new THREE.MeshStandardMaterial({ color: 0x131924, metalness: 0.85, roughness: 0.32, envMapIntensity: 0.9 });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 2.08, 0.16, 64), pedMat);
    pedestal.position.y = 0.08;
    pedestal.receiveShadow = true;
    pedestal.castShadow = true;
    scene.add(pedestal);
    const pedTop = new THREE.Mesh(
      new THREE.CircleGeometry(1.9, 64),
      new THREE.MeshStandardMaterial({ color: 0x0d131d, metalness: 0.9, roughness: 0.24, envMapIntensity: 1.1 })
    );
    pedTop.rotation.x = -Math.PI / 2;
    pedTop.position.y = 0.162;
    pedTop.receiveShadow = true;
    scene.add(pedTop);

    // Glowing rings around the pedestal
    const ringOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.96, 0.026, 10, 96),
      new THREE.MeshBasicMaterial({ color: 0xffa22b, toneMapped: false })
    );
    ringOuter.rotation.x = Math.PI / 2;
    ringOuter.position.y = 0.165;
    scene.add(ringOuter);

    const ringInner = new THREE.Mesh(
      new THREE.TorusGeometry(1.56, 0.011, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x3fe3ff, toneMapped: false })
    );
    ringInner.rotation.x = Math.PI / 2;
    ringInner.position.y = 0.168;
    scene.add(ringInner);

    const ringFloor = new THREE.Mesh(
      new THREE.RingGeometry(3.15, 3.2, 96),
      new THREE.MeshBasicMaterial({ color: 0x2b456e, toneMapped: false, side: THREE.DoubleSide })
    );
    ringFloor.rotation.x = -Math.PI / 2;
    ringFloor.position.y = 0.01;
    scene.add(ringFloor);

    // Rotating tick marks on the pedestal (visualises the turntable motion)
    const tickGroup = new THREE.Group();
    tickGroup.position.y = 0.175;
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x7fb8ff, toneMapped: false, transparent: true, opacity: 0.55 });
    const tickGeo = new THREE.BoxGeometry(0.035, 0.02, 0.16);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, tickMat);
      const long = i % 3 === 0;
      tick.scale.z = long ? 1.7 : 0.9;
      tick.position.set(Math.sin(a) * 1.76, 0, Math.cos(a) * 1.76);
      tick.rotation.y = a;
      tickGroup.add(tick);
    }
    this.ticks = tickGroup;
    scene.add(tickGroup);

    // ---- Stage backdrop: curved wall + vertical light bars
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(13, 13, 16, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0a1222, roughness: 0.92, metalness: 0.15, side: THREE.BackSide })
    );
    wall.position.y = 6;
    scene.add(wall);

    const barColors = [0xff9f1c, 0x274a86, 0x35e6ff, 0x1d3562, 0xffb347, 0x1d3562, 0x35e6ff, 0x274a86, 0xff9f1c];
    const barGeo = new THREE.BoxGeometry(0.18, 7.4, 0.08);
    for (let i = 0; i < barColors.length; i++) {
      const a = ((i - 4) / 4.6) * 1.05; // arc across the back wall
      const r = 11.4;
      const bar = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: barColors[i], toneMapped: false }));
      bar.position.set(Math.sin(a) * r, 4.4, -Math.cos(a) * r);
      bar.lookAt(0, 4.4, 0);
      scene.add(bar);
    }
    // Horizontal halo strip behind the bike
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(5.6, 0.04, 8, 96, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0xff9f1c, toneMapped: false, transparent: true, opacity: 0.6 })
    );
    halo.position.set(0, 0.6, -8.5);
    scene.add(halo);

    // ---- Lights
    scene.add(new THREE.HemisphereLight(0x9fb9ff, 0x241c14, 0.55));

    const key = new THREE.SpotLight(0xffe0bd, 260, 34, 0.52, 0.65, 1.4);
    key.position.set(3.6, 6.6, 4.6);
    key.target.position.set(0, 0.85, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 20;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    scene.add(key, key.target);

    const rimCyan = new THREE.SpotLight(0x49c8ff, 240, 34, 0.6, 0.7, 1.4);
    rimCyan.position.set(-4.2, 5.2, -4.6);
    rimCyan.target.position.set(0, 0.9, 0);
    scene.add(rimCyan, rimCyan.target);

    const rimWarm = new THREE.SpotLight(0xff8a3c, 170, 30, 0.62, 0.6, 1.4);
    rimWarm.position.set(4.6, 3.4, -4.4);
    rimWarm.target.position.set(0, 0.95, 0);
    scene.add(rimWarm, rimWarm.target);

    const frontFill = new THREE.PointLight(0x88a8ff, 26, 14, 1.6);
    frontFill.position.set(-2.4, 1.6, 4.2);
    scene.add(frontFill);
  }

  setBike(bikeId, force = false) {
    if (this.currentBikeId === bikeId && !force) return;
    this.currentBikeId = bikeId;
    if (this.model) {
      this.turntable.remove(this.model.root);
      this._disposeModel(this.model.root);
      this.model = null;
    }
    const built = createBikeModel(getBike(bikeId));
    built.root.scale.setScalar(1.2);
    built.root.position.set(0, 0.168, 0);
    built.steer.rotation.y = built.showroomSteer ?? 0.28;
    this.turntable.add(built.root);
    this.model = built;
    this.idleTime = 0;
    this.yawVel = 0.35;
  }

  _disposeModel(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      // Imported GLB instances share geometry/materials with the cached template.
      if (o.userData.shared) return;
      o.geometry.dispose();
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else if (o.material) o.material.dispose();
    });
  }

  /** Toggle mobile stacked layout (bike rendered in the top preview area). */
  setStacked(stacked) {
    this.stacked = stacked;
  }

  /**
   * Frame the showroom camera for a stage rectangle of `rect.width x rect.height` CSS pixels.
   * The game renders this camera into a viewport/scissor limited to the stage, so the
   * camera aspect must simply match the rectangle. Fits the bike (incl. mirrors) with margin.
   */
  applyView(rect, { stacked = false } = {}) {
    const cam = this.camera;
    const sw = Math.max(40, rect.width);
    const sh = Math.max(40, rect.height);
    const aspect = sw / sh;
    const fovV = stacked ? 29 : 27;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fovV / 2));
    const halfW = 2.02; // world half-width that should fit across the stage
    const halfH = 1.08; // world half-height (bike + pedestal breathing room)
    const dist = Math.max(halfW / (tanHalf * aspect), halfH / tanHalf, 5.4);
    cam.fov = fovV;
    cam.aspect = aspect;
    cam.position.set(0, 0.9 + dist * 0.095, dist);
    cam.lookAt(0, 0.86, 0);
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }

  /** Generic widescreen framing (used while the stage is scrolled out of view). */
  clearView() {
    const cam = this.camera;
    cam.fov = 30;
    cam.aspect = 16 / 9;
    cam.position.set(0, 1.55, 7.4);
    cam.lookAt(0, 0.86, 0);
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }

  startDrag(x) {
    this.dragging = true;
    this.lastDragX = x;
    this.yawVel = 0;
    this.idleTime = 0;
  }

  dragTo(x) {
    if (!this.dragging) return;
    const dx = x - this.lastDragX;
    this.lastDragX = x;
    this.yaw += dx * 0.011;
    this.yawVel = dx * 0.011 * 60;
  }

  endDrag() {
    this.dragging = false;
    this.idleTime = 0;
    // Clamp inertia
    this.yawVel = THREE.MathUtils.clamp(this.yawVel, -2.2, 2.2);
  }

  update(dt) {
    if (!this.dragging) {
      // Inertia decays, then gentle auto-rotation takes over
      this.yawVel += (0.45 - this.yawVel) * Math.min(1, dt * 1.4);
      this.yaw += this.yawVel * dt;
    }
    this.turntable.rotation.y = this.yaw;
    this.ticks.rotation.y = this.yaw;
  }
}
