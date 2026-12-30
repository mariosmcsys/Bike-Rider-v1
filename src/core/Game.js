// Core game controller: renderer, scenes, state machine, bike physics, run rules,
// economy, progression, audio/visual feedback and UI orchestration.

import * as THREE from 'three';
import { Environment } from '../world/Environment.js';
import { Traffic } from '../world/Traffic.js';
import { Effects } from '../world/Effects.js';
import { Garage } from '../world/Garage.js';
import { createBikeModel } from '../world/BikeFactory.js';
import { loadCarModels } from '../world/CarModels.js';
import { loadBikeModels, hasBikeModel } from '../world/BikeModels.js';
import { loadSave, writeSave, clearSave, defaultSave } from './Storage.js';
import { Input } from './Input.js';
import { AudioManager } from './Audio.js';
import {
  BIKES,
  getBike,
  getEffectiveStats,
  upgradeCost,
  MAX_UPGRADE_LEVEL,
  UPGRADE_TYPES,
} from '../data/bikes.js';
import { MISSIONS, getMission, evaluateMission, isMissionUnlocked } from '../data/missions.js';
import { PLAYER_START_X, PLAYER_X_MIN, PLAYER_X_MAX } from '../data/traffic.js';
import { clamp, clamp01, lerp, damp, smoothstep, formatInt, formatDistance, formatMoney } from './Utils.js';

const COMBO_WINDOW = 4.0;
const NEAR_MISS_GAP = 1.5;
const CLOSE_CALL_GAP = 0.55;
const TT_DURATION = 60;
const CRASH_DURATION = 1.55;
const MIN_SPEED = 8.5; // m/s — braking never brings the bike to a full stop
const MAX_DT = 0.05;
const GARAGE_STACKED_MQ = '(max-width: 900px)';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ui = null;

    // ---- Shell elements
    this.fxSpeed = document.getElementById('fx-speed');
    this.fxVignette = document.getElementById('fx-vignette');
    this.fxFlash = document.getElementById('fx-flash');

    // ---- Persistent data + audio + input
    this.save = loadSave();
    this.audio = new AudioManager();
    this.audio.setVolumes({
      master: this.save.settings.master,
      music: this.save.settings.music,
      sfx: this.save.settings.sfx,
    });

    this.input = new Input();
    this.input.onGesture = () => this.audio.ensure();
    this.input.onPause = () => this.togglePause();

    // ---- Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // ---- World
    this.scene = new THREE.Scene();
    this.env = new Environment(this.scene, this.renderer);

    // First-person camera rig (camera is a child so Effects lines can attach to it)
    this.camRig = new THREE.Group();
    this.scene.add(this.camRig);
    this.cam = new THREE.PerspectiveCamera(70, 1, 0.05, 2600);
    this.camBase = new THREE.Vector3(0, 1.43, 0.24);
    this.cam.position.copy(this.camBase);
    this.cam.rotation.x = -0.06;
    this.camRig.add(this.cam);

    // Third-person attract camera for the main menu backdrop
    this.attractCam = new THREE.PerspectiveCamera(46, 1, 0.1, 2600);

    this.effects = new Effects(this.scene, this.cam);

    this.traffic = new Traffic(this.scene);
    this.traffic.onPass = (vehicle, gap) => this._handlePass(vehicle, gap);
    this.traffic.onCloseRide = (vehicle, gap) => this._handleCloseRide(vehicle, gap);

    this.garage = new Garage(this.renderer, this.env.envRT ? this.env.envRT.texture : null);
    this.garageMq = window.matchMedia(GARAGE_STACKED_MQ);

    // ---- State
    this.ready = false;
    this.booted = false;
    this.state = 'boot'; // boot | menu | run | paused | crashed | gameover
    this.screen = 'loading';
    this.mode = 'endless';
    this.mission = null;
    this.run = null;
    this.runStats = null;
    this.lastResults = null;
    this.attractActive = false;
    this.attractT = 0;
    this.attractSpeed = 26;
    this.attractX = PLAYER_START_X;
    this.garageBikeId = this.save.selectedBike;
    this.garageRendered = false;
    this.time = 0;
    this.lastTime = 0;
    this.needsRedraw = false;
    this.runGaugeMax = 200;
    this.tutorial = false;

    this.attractBike = null;
    this.fpBike = null;
    this._buildBikes();

    this._onResize = this._onResize.bind(this);
    this._frame = this._frame.bind(this);
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', () => setTimeout(this._onResize, 120));

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'run' && this.screen === 'run') this.pause();
    });
  }

  // =========================================================================
  // Boot / wiring

  attachUI(ui) {
    this.ui = ui;
    this.ui.garageViewId = this.save.selectedBike;
    this.input.bindTouchControls(ui.root);
    ui.applyTouchMode();
  }

  boot() {
    const startedAt = performance.now();
    this._applyQuality();
    this._onResize();
    this.ready = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this._frame);

    // Load the traffic car models and the imported starter motorcycle while the loading screen
    // is up; any failure falls back to procedural models, and a stalled request can never trap
    // the player on the loader.
    this.ui.setLoader(0.1, 'Loading models…');
    let carFrac = 0;
    let bikeFrac = 0;
    const updateLoader = () => {
      const f = carFrac * 0.72 + bikeFrac * 0.28;
      this.ui.setLoader(0.1 + f * 0.82, `Loading models… ${Math.round(f * 100)}%`);
    };
    const modelsReady = loadCarModels({
      onProgress: (fraction) => {
        carFrac = fraction;
        updateLoader();
      },
    }).catch((err) => {
      console.warn('[Apex Rider] Traffic car models unavailable — using procedural vehicles.', err);
    });
    const bikeReady = loadBikeModels({
      onProgress: (fraction) => {
        bikeFrac = fraction;
        updateLoader();
        if (fraction >= 1) this._onBikeModelsLoaded();
      },
    }).catch((err) => {
      console.warn('[Apex Rider] Imported motorcycle model unavailable — using procedural fallback.', err);
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 10000));

    Promise.race([Promise.all([modelsReady, bikeReady]), timeout]).then(() => {
      // Give the loading screen one short beat so the first frames are ready before revealing the menu.
      const delay = Math.max(0, 650 - (performance.now() - startedAt));
      setTimeout(() => {
        if (this.booted) return;
        this.booted = true;
        this.ui.setLoader(1, 'Ready');
        this.showMenu();
        this.ui.finishLoading();
      }, delay);
    });
  }

  // =========================================================================
  // Quality & resize

  _applyQuality() {
    const s = this.save.settings;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    let q = s.quality;
    if (q === 'auto') {
      if (coarse || window.innerWidth < 820) q = cores >= 6 ? 'medium' : 'low';
      else q = 'high';
    }
    const presets = {
      high: { dpr: 2, shadows: true, mapSize: 2048, lines: 1 },
      medium: { dpr: 1.5, shadows: true, mapSize: 1024, lines: 0.66 },
      low: { dpr: 1, shadows: false, mapSize: 1024, lines: 0.32 },
    };
    const preset = presets[q] || presets.medium;
    this.resolvedQuality = q;
    this.qualityPreset = preset;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dpr));
    this.env.setShadows(preset.shadows, preset.mapSize);
    this.effects.setDensity(preset.lines);
    this._onResize();
  }

  _onResize() {
    if (!this.renderer) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.viewW = w;
    this.viewH = h;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.attractCam.aspect = w / h;
    this.attractCam.updateProjectionMatrix();
    if (this.state !== 'run' && this.state !== 'crashed') this.cam.fov = this._baseFov();
    this.cam.updateProjectionMatrix();
    this.garage.setStacked(this.garageMq.matches);
    this.needsRedraw = true;
  }

  _baseFov() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return lerp(82, 70, clamp01((aspect - 0.55) / 0.9));
  }

  // =========================================================================
  // Bikes (attract + first-person models rebuilt when selection changes)

  _onBikeModelsLoaded() {
    if (!hasBikeModel('corsa150')) return;
    this._buildBikes(true);
    if (this.garage && this.garage.currentBikeId) this.garage.setBike(this.garage.currentBikeId, true);
    this.needsRedraw = true;
  }

  _buildBikes(preserveState = false) {
    const def = getBike(this.save.selectedBike);
    const snap = (m) =>
      m
        ? {
            visible: m.root.visible,
            pos: m.root.position.clone(),
            rot: m.root.rotation.clone(),
            steer: m.steer.rotation.clone(),
            fw: m.frontWheel.rotation.clone(),
            rw: m.rearWheel.rotation.clone(),
          }
        : null;
    const prevAttract = preserveState ? snap(this.attractBike) : null;
    const prevFp = preserveState ? snap(this.fpBike) : null;

    this._disposeModel(this.attractBike);
    this._disposeModel(this.fpBike);
    this.scene.remove(this.attractBike ? this.attractBike.root : null);
    this.scene.remove(this.fpBike ? this.fpBike.root : null);

    const apply = (model, s) => {
      if (!s) {
        model.root.visible = false;
        return;
      }
      model.root.visible = s.visible;
      model.root.position.copy(s.pos);
      model.root.rotation.copy(s.rot);
      model.steer.rotation.copy(s.steer);
      model.frontWheel.rotation.copy(s.fw);
      model.rearWheel.rotation.copy(s.rw);
    };

    this.attractBike = createBikeModel(def);
    this.scene.add(this.attractBike.root);
    apply(this.attractBike, prevAttract);

    this.fpBike = createBikeModel(def, { firstPerson: true });
    this.scene.add(this.fpBike.root);
    apply(this.fpBike, prevFp);
  }

  _disposeModel(model) {
    if (!model) return;
    const mats = new Set();
    const geos = new Set();
    model.root.traverse((o) => {
      if (!o.isMesh) return;
      // Imported GLB meshes share geometry/materials/textures with the cached template.
      if (o.userData.shared) return;
      geos.add(o.geometry);
      if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m));
      else if (o.material) mats.add(o.material);
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  }

  // =========================================================================
  // Screen / state transitions

  _setScreen(name) {
    this.screen = name;
    this.ui.showScreen(name);
  }

  _activateAttract() {
    this.attractActive = true;
    this.attractT = 0;
    this.attractSpeed = 26;
    this.attractX = PLAYER_START_X;
    this.run = null;
    this.traffic.clear();
    this.traffic.targetOwn = 9;
    this.traffic.targetOncoming = 6;
    this.traffic.seed({ own: 8, oncoming: 5, zMin: -400, zMax: -70 });
    this.attractBike.root.visible = true;
    this.fpBike.root.visible = false;
    this.attractBike.root.rotation.set(0, 0, 0);
    this.attractBike.steer.rotation.set(0, 0, 0);
    this.effects.reset();
    this.fxSpeed.style.opacity = '0';
    this.fxVignette.style.opacity = '0.22';
    this.input.capture = false;
    this.input.reset();
  }

  _leaveRunVisuals() {
    this.run = null;
    this.audio.stopEngine();
    this.audio.setPaused(false);
    this.effects.reset();
    this.fxSpeed.style.opacity = '0';
    this.fxVignette.style.opacity = '0.22';
    this.ui.resetRunFx();
    this.input.capture = false;
    this.input.reset();
  }

  showMenu() {
    this._leaveRunVisuals();
    this.state = 'menu';
    this._activateAttract();
    this._setScreen('menu');
  }

  goToMenu() {
    this.showMenu();
  }

  openCareer() {
    if (this.state !== 'menu') return;
    this._setScreen('missions');
  }

  openSettings() {
    if (this.state !== 'menu') return;
    this._setScreen('settings');
  }

  openGarage() {
    if (this.state === 'run' || this.state === 'paused' || this.state === 'crashed') return;
    if (this.state !== 'menu') {
      // Coming from the game-over screen
      this._leaveRunVisuals();
      this.state = 'menu';
      this.attractActive = false;
    }
    this.attractActive = false;
    const id = this.save.selectedBike;
    this.ui.garageViewId = id;
    this.garageView(id);
    this._setScreen('garage');
  }

  backToMenu() {
    if (this.state !== 'menu') return;
    if (!this.attractActive) this._activateAttract();
    this._setScreen('menu');
  }

  garageView(bikeId) {
    const bike = getBike(bikeId);
    this.garageBikeId = bike.id;
    this.garage.setBike(bike.id);
  }

  // =========================================================================
  // Garage economy

  buyBike(id) {
    const save = this.save;
    const bike = getBike(id);
    if (bike.id !== id) return { ok: false, reason: 'invalid' };
    if (save.ownedBikes.includes(id)) return { ok: false, reason: 'owned' };
    if (save.money < bike.price) return { ok: false, reason: 'poor', cost: bike.price };
    save.money -= bike.price;
    save.ownedBikes.push(id);
    save.selectedBike = id;
    writeSave(save);
    this._buildBikes();
    this.audio.purchase();
    return { ok: true, bike };
  }

  selectBike(id) {
    const save = this.save;
    if (!save.ownedBikes.includes(id)) return { ok: false, reason: 'locked' };
    if (save.selectedBike !== id) {
      save.selectedBike = id;
      writeSave(save);
      this._buildBikes();
    }
    return { ok: true };
  }

  upgradeBike(id, type) {
    if (!UPGRADE_TYPES.includes(type)) return { ok: false, reason: 'invalid' };
    const save = this.save;
    if (!save.ownedBikes.includes(id)) return { ok: false, reason: 'locked' };
    const ups = save.upgrades[id] || (save.upgrades[id] = { engine: 0, brakes: 0, handling: 0 });
    const level = ups[type] || 0;
    if (level >= MAX_UPGRADE_LEVEL) return { ok: false, reason: 'max' };
    const cost = upgradeCost(id, type, level);
    if (save.money < cost) return { ok: false, reason: 'poor', cost };
    save.money -= cost;
    ups[type] = level + 1;
    writeSave(save);
    this.audio.purchase();
    return { ok: true, cost, level: level + 1 };
  }

  // =========================================================================
  // Settings / save data

  setSetting(key, value) {
    const s = this.save.settings;
    if (!(key in s)) return;
    s[key] = value;
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    if (key === 'quality') this._applyQuality();
    if (key === 'touch' && this.ui) this.ui.applyTouchMode();
    writeSave(this.save);
  }

  resetProgress() {
    clearSave();
    this.save = defaultSave();
    writeSave(this.save);
    const s = this.save.settings;
    this.audio.settings.master = s.master;
    this.audio.settings.music = s.music;
    this.audio.settings.sfx = s.sfx;
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    this._applyQuality();
    if (this.ui) this.ui.applyTouchMode();
    this._buildBikes();
    this.garageView(this.save.selectedBike);
    this.mode = 'endless';
    this.mission = null;
  }

  // =========================================================================
  // Run lifecycle

  startRun(mode, missionId = null) {
    let mission = null;
    if (mode === 'career') {
      mission = getMission(missionId);
      if (!mission || !isMissionUnlocked(mission, this.save.missions.completed)) return false;
    } else if (mode !== 'endless' && mode !== 'timetrial') {
      return false;
    }

    this.audio.ensure();
    this.audio.setPaused(false);
    this.audio.stopEngine();

    this.mode = mode;
    this.mission = mission;

    const bike = getBike(this.save.selectedBike);
    const ups = this.save.upgrades[bike.id] || {};
    const stats = getEffectiveStats(bike, ups);
    this.runStats = stats;

    const startV = stats.topSpeed * 0.38;
    const timeLimit =
      mode === 'timetrial' ? TT_DURATION : mission && mission.type === 'timedDistance' ? mission.timeLimit : null;
    const mult = mission ? mission.traffic || 1 : 1;
    const baseOwn = Math.round(clamp((mode === 'timetrial' ? 11 : 12) * mult, 8, 19));
    const targetOncoming = Math.round(clamp(7 * mult, 5, 10));

    this.traffic.clear();
    this.traffic.targetOwn = baseOwn;
    this.traffic.targetOncoming = targetOncoming;
    this.traffic.seed({
      own: Math.min(baseOwn, 10),
      oncoming: Math.min(targetOncoming, 5),
      zMin: -430,
      zMax: -55,
      safeLane: 2,
      safeZ: -125,
    });

    const emptyRun = {
      distance: 0,
      overtakes: 0,
      nearMisses: 0,
      closeCalls: 0,
      topSpeedKmh: startV * 3.6,
      score: 0,
    };
    this.run = {
      mode,
      mission,
      elapsed: 0,
      distance: 0,
      score: 0,
      cash: 0,
      combo: 1,
      comboTimer: 0,
      bestCombo: 1,
      overtakes: 0,
      nearMisses: 0,
      closeCalls: 0,
      closeRides: 0,
      topSpeedKmh: startV * 3.6,
      v: startV,
      x: PLAYER_START_X,
      vx: 0,
      lean: 0,
      steer: 0,
      accel: 0,
      throttle: false,
      braking: false,
      crashed: false,
      crashTime: 0,
      finished: false,
      timeLeft: timeLimit,
      timeTotal: timeLimit,
      baseOwn,
      missionProgress: mission ? evaluateMission(mission, emptyRun) : null,
    };

    // Tutorial hint only on the very first run
    this.tutorial = !this.save.tutorialSeen;
    if (this.tutorial) {
      this.save.tutorialSeen = true;
      writeSave(this.save);
    }

    this.attractActive = false;
    this.attractBike.root.visible = false;
    this.fpBike.root.visible = true;
    this.fpBike.root.rotation.set(0, 0, 0);
    this.fpBike.steer.rotation.set(0, 0, 0);
    this.fpBike.frontWheel.rotation.set(0, 0, 0);
    this.fpBike.rearWheel.rotation.set(0, 0, 0);
    this.effects.reset();

    this.camRig.position.set(PLAYER_START_X, 0, 0);
    this.camRig.rotation.set(0, 0, 0);
    this.cam.position.copy(this.camBase);
    this.cam.rotation.set(-0.06, 0, 0);
    this.cam.fov = this._baseFov();
    this.cam.updateProjectionMatrix();
    this.fxSpeed.style.opacity = '0';
    this.fxVignette.style.opacity = '0.35';

    this.runGaugeMax = Math.ceil((stats.topSpeedKmh * 1.05) / 10) * 10;

    this.ui.setRunInfo({
      mode,
      mission,
      bikeName: bike.name,
      gaugeMax: this.runGaugeMax,
      topSpeedKmh: stats.topSpeedKmh,
      timeTotal: timeLimit,
      bestTrialScore: this.save.best.timetrial.score,
    });
    this.ui.prepareRun(this.tutorial);

    this._updateFpBike(this.run, 0.016);
    this._updateCamera(this.run, 0.016);

    this.state = 'run';
    this.input.reset();
    this.input.capture = true;
    this.audio.startEngine();
    this.audio.setPaused(false);
    this._setScreen('run');
    this.lastTime = performance.now();
    return true;
  }

  restartRun() {
    if (!this.mode) return;
    const missionId = this.mission ? this.mission.id : null;
    this.startRun(this.mode, missionId);
  }

  quitToMenu() {
    this.showMenu();
  }

  pause() {
    if (this.state !== 'run' || this.screen !== 'run') return;
    this.state = 'paused';
    this.input.reset();
    this.input.capture = true;
    this.audio.setPaused(true);
    this.ui.setPauseObjective(this._pauseObjectiveText());
    this._setScreen('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'run';
    this.audio.setPaused(false);
    this.input.reset();
    this.input.capture = true;
    this._setScreen('run');
    this.lastTime = performance.now();
  }

  togglePause() {
    if (this.state === 'run' && this.screen === 'run') this.pause();
    else if (this.state === 'paused') this.resume();
  }

  _pauseObjectiveText() {
    const run = this.run;
    if (!run) return '';
    if (run.mission) {
      const p = run.missionProgress || evaluateMission(run.mission, run);
      let text = `Mission ${run.mission.id} · ${run.mission.title} — ${this._missionValueText(p)}`;
      if (run.mission.type === 'timedDistance' && run.timeLeft != null) text += ` · ${Math.ceil(run.timeLeft)}s left`;
      return text;
    }
    if (run.mode === 'timetrial') return `Time Trial · ${run.timeLeft.toFixed(1)}s left · Score ${formatInt(run.score)}`;
    return `Endless Ride · ${formatDistance(run.distance)} · Score ${formatInt(run.score)}`;
  }

  // =========================================================================
  // Run simulation

  _missionValueText(p) {
    if (p.unit === 'km/h') return `${Math.round(p.value)} / ${p.target} km/h`;
    return `${formatInt(p.value)} / ${formatInt(p.target)}${p.unit ? ' ' + p.unit : ''}`;
  }

  _bumpCombo() {
    const run = this.run;
    const prev = run.combo;
    run.combo = Math.min(5, run.combo + 1);
    run.comboTimer = COMBO_WINDOW;
    if (run.combo > run.bestCombo) run.bestCombo = run.combo;
    if (run.combo > prev && run.combo >= 3) this.audio.comboUp(run.combo);
    return run.combo;
  }

  _handlePass(vehicle, gap) {
    if (this.state !== 'run' || this.screen !== 'run') return;
    const run = this.run;
    if (!run || run.finished) return;

    run.overtakes++;
    const near = gap < NEAR_MISS_GAP;
    const close = gap < CLOSE_CALL_GAP;
    const mult = this._bumpCombo();
    const side = Math.sign(vehicle.x - run.x) || 1;

    if (close) {
      run.closeCalls++;
      run.nearMisses++;
      const cash = 18 * mult;
      const pts = 400 * mult;
      run.cash += cash;
      run.score += pts;
      this.ui.popup({ title: 'CLOSE CALL', sub: `+$${cash} · +${formatInt(pts)}`, tone: 'close' });
      this.audio.nearMiss(true);
      this.effects.nearMissBurst(vehicle.x, side, true);
      this.ui.flash('close');
      this.ui.shakeKick(1);
    } else if (near) {
      run.nearMisses++;
      const cash = 10 * mult;
      const pts = 250 * mult;
      run.cash += cash;
      run.score += pts;
      this.ui.popup({ title: 'NEAR MISS', sub: `+$${cash} · +${formatInt(pts)}`, tone: 'near' });
      this.audio.nearMiss(false);
      this.effects.nearMissBurst(vehicle.x, side, false);
      this.ui.flash('near');
    } else {
      const cash = 6 * mult;
      const pts = 150 * mult;
      run.cash += cash;
      run.score += pts;
      this.ui.popup({ title: 'OVERTAKE', sub: `+$${cash}`, tone: 'overtake' });
      this.audio.overtake(run.combo);
    }
  }

  _handleCloseRide(vehicle, gap) {
    if (this.state !== 'run' || this.screen !== 'run') return;
    const run = this.run;
    if (!run || run.finished) return;
    const mult = run.combo;
    const cash = 8 * mult;
    const pts = 120 * mult;
    run.cash += cash;
    run.score += pts;
    run.closeRides++;
    run.comboTimer = Math.max(run.comboTimer, 2.4);
    this.ui.popup({ title: 'CLOSE RIDE', sub: `+$${cash} · +${formatInt(pts)}`, tone: 'ride' });
    this.audio.closeRide();
  }

  _updateRun(dt) {
    const run = this.run;
    const stats = this.runStats;
    const input = this.input;

    const steer = clamp(input.steer, -1, 1);
    const brake = input.brake;
    const throttle = input.throttle && !brake;

    // ---- Longitudinal physics
    let accel = 0;
    const top = stats.topSpeed;
    if (brake) {
      accel = -stats.brake;
      run.v = Math.max(MIN_SPEED, run.v - stats.brake * dt);
    } else if (throttle) {
      accel = stats.accel * Math.max(0.06, 1 - Math.pow(run.v / top, 2.4));
      run.v = Math.min(top, run.v + accel * dt);
    } else {
      const cruise = top * 0.62;
      if (run.v < cruise) {
        accel = stats.accel * 0.42 * Math.max(0.05, 1 - run.v / cruise);
        run.v = Math.min(cruise, run.v + accel * dt);
      } else {
        accel = -(run.v - cruise) * 0.9;
        run.v = Math.max(cruise, run.v + accel * dt);
      }
    }

    // ---- Lateral physics
    const maxLat = stats.handling;
    const grip = 0.78 + 0.22 * clamp01(run.v / (top * 0.55));
    const targetVx = steer * maxLat * grip;
    run.vx = damp(run.vx, targetVx, steer === 0 ? 7.5 : 9.5, dt);
    run.x += run.vx * dt;
    if (run.x < PLAYER_X_MIN) {
      run.x = PLAYER_X_MIN;
      if (run.vx < 0) run.vx = 0;
    } else if (run.x > PLAYER_X_MAX) {
      run.x = PLAYER_X_MAX;
      if (run.vx > 0) run.vx = 0;
    }
    const leanTarget = -(run.vx / maxLat) * 0.36;
    run.lean = damp(run.lean, leanTarget, 8, dt);

    run.steer = steer;
    run.throttle = throttle;
    run.braking = brake;
    run.accel = accel;

    // ---- Progress, score and cash
    run.elapsed += dt;
    const ds = run.v * dt;
    run.distance += ds;
    run.score += ds; // 1 point per metre
    run.cash += ds * 0.1; // $0.10 per metre
    run.topSpeedKmh = Math.max(run.topSpeedKmh, run.v * 3.6);

    if (run.comboTimer > 0) {
      run.comboTimer -= dt;
      if (run.comboTimer <= 0) {
        run.comboTimer = 0;
        run.combo = 1;
      }
    }

    // ---- World
    this.env.update(dt, run.v);
    const hit = this.traffic.update(dt, run.v, { bikeX: run.x, collide: true, spawn: true });
    this.traffic.targetOwn = run.baseOwn + Math.min(4, Math.floor(run.distance / 1300));

    // ---- Visuals
    this._updateFpBike(run, dt);
    this._updateCamera(run, dt);
    const speedFrac = clamp01(run.v / top);
    this.effects.update(dt, speedFrac, true);
    this._updateEngineAudio(run, speedFrac, throttle);

    const fx = smoothstep(0.42, 1, speedFrac);
    this.fxSpeed.style.opacity = (fx * 0.85).toFixed(3);
    this.fxVignette.style.opacity = (0.35 + speedFrac * 0.45).toFixed(3);

    // ---- Collision
    if (hit) {
      this._crash(hit);
      return;
    }

    // ---- Mission / timer rules
    if (run.mission) {
      const p = evaluateMission(run.mission, run);
      run.missionProgress = p;
      if (run.mission.type === 'timedDistance') {
        run.timeLeft = Math.max(0, run.mission.timeLimit - run.elapsed);
      }
      if (p.done) {
        this.audio.missionComplete();
        this.finishRun({ outcome: 'complete', reason: 'complete' });
        return;
      }
      if (run.mission.type === 'timedDistance' && run.timeLeft <= 0) {
        this.audio.timeUp();
        this.finishRun({ outcome: 'timeout', reason: 'timeout' });
        return;
      }
    } else if (run.mode === 'timetrial') {
      run.timeLeft = Math.max(0, TT_DURATION - run.elapsed);
      if (run.timeLeft <= 0) {
        this.audio.timeUp();
        this.finishRun({ outcome: 'complete', reason: 'time' });
        return;
      }
    }

    // ---- HUD
    this._sendHud(run, speedFrac);
  }

  _sendHud(run, speedFrac) {
    const d = this._hudData || (this._hudData = {});
    d.speedKmh = run.v * 3.6;
    d.speedFrac = speedFrac;
    d.gaugeMax = this.runGaugeMax;
    d.score = Math.floor(run.score);
    d.distance = run.distance;
    d.cash = Math.floor(run.cash);
    d.combo = run.combo;
    d.comboFrac = clamp01(run.comboTimer / COMBO_WINDOW);
    d.mode = run.mode;
    d.throttleState = run.braking ? 'brake' : run.throttle ? 'throttle' : 'cruise';
    d.mission = run.mission
      ? {
          id: run.mission.id,
          title: run.mission.title,
          hint: run.mission.hint,
          timed: run.mission.type === 'timedDistance',
          progress: run.missionProgress,
          valueText: this._missionValueText(run.missionProgress),
        }
      : null;
    d.timeLeft = run.timeLeft;
    d.timeTotal = run.timeTotal || TT_DURATION;
    d.bestTrialScore = this.save.best.timetrial.score;
    d.totalMissions = MISSIONS.length;
    this.ui.updateHud(d);
  }

  _updateEngineAudio(run, speedFrac, throttle) {
    const gears = 6;
    const g = Math.min(gears - 1, Math.floor(speedFrac * gears));
    const within = clamp01(speedFrac * gears - g);
    const rpm = clamp01(0.24 + 0.68 * (0.25 + 0.75 * within) + (throttle ? 0.06 : 0));
    this.audio.updateEngine(speedFrac, throttle ? 1 : 0, rpm);
  }

  _updateFpBike(run, dt) {
    const b = this.fpBike;
    const stats = this.runStats;
    b.root.position.set(run.x, 0, 0);
    b.root.rotation.z = run.lean;
    b.root.rotation.y = (run.vx / stats.handling) * 0.025;
    const steerVis = run.steer * (0.28 - 0.1 * clamp01(run.v / stats.topSpeed));
    b.steer.rotation.y = damp(b.steer.rotation.y, -steerVis, 12, dt);
    const spin = (run.v / 0.315) * dt;
    b.frontWheel.rotation.x -= spin;
    b.rearWheel.rotation.x -= spin;
  }

  _updateCamera(run, dt) {
    const cam = this.cam;
    const rig = this.camRig;
    const stats = this.runStats;
    const speedFrac = clamp01(run.v / stats.topSpeed);

    rig.position.x = run.x;
    rig.rotation.z = damp(rig.rotation.z, run.lean * 0.42, 10, dt);

    const t = this.time;
    const bobScale = (0.35 + 0.65 * speedFrac) * (run.braking ? 0.55 : 1);
    const bob = Math.sin(t * 9.3) * 0.006 * bobScale + Math.sin(t * 23.7 + 1.1) * 0.0035 * bobScale;
    let shakeX = 0;
    let shakeY = 0;
    let shakeRot = 0;
    if (this.save.settings.shake) {
      const amp = 0.0014 * smoothstep(0.6, 1, speedFrac);
      shakeY = Math.sin(t * 71.3) * amp;
      shakeX = Math.sin(t * 63.1 + 2.1) * amp * 0.6;
      shakeRot = Math.sin(t * 57.7) * amp * 0.25;
    }

    const pitch = -0.06 - clamp(run.accel / stats.accel, -1, 1) * 0.012;
    cam.position.set(shakeX, this.camBase.y + bob + shakeY, this.camBase.z);
    cam.rotation.x = pitch + shakeRot;
    cam.rotation.z = shakeRot * 0.8;
    cam.rotation.y = -(run.vx / stats.handling) * 0.03;

    const targetFov = this._baseFov() + 20 * Math.pow(speedFrac, 1.45) + (run.throttle ? 1.5 : 0);
    cam.fov = damp(cam.fov, targetFov, 3.5, dt);
    cam.updateProjectionMatrix();
  }

  _crash(vehicle) {
    const run = this.run;
    if (!run || run.crashed) return;
    run.crashed = true;
    run.crashTime = 0;
    run.crashSide = Math.sign(vehicle.x - run.x) || 1;
    run.hitType = vehicle.type;
    run.hitX = vehicle.x;
    run.crashedInto = vehicle;

    this.state = 'crashed';
    this.input.reset();
    this.input.capture = false;
    this.audio.crash();
    this.audio.stopEngine();
    this.ui.flash('crash');
    this.ui.shakeKick(2.5);
    this.ui.popup({ title: 'CRASHED', sub: `Hit ${vehicle.type.toUpperCase()}`, tone: 'crash' });
    this.effects.crashBurst(run.x + run.crashSide * 0.3, run.v);
  }

  _updateCrash(dt) {
    const run = this.run;
    if (!run) return;
    run.crashTime += dt;
    const t = run.crashTime;
    const side = run.crashSide;

    // Slow-motion slide to a halt
    run.v *= Math.exp(-3.4 * dt);
    run.vx = 0;
    this.env.update(dt, run.v);

    const rig = this.camRig;
    const cam = this.cam;
    const decay = Math.exp(-2.4 * t);
    const sh = 0.05 * decay + 0.01 * Math.max(0, 1 - t / 0.6);
    const ease = 1 - Math.exp(-5 * t);

    rig.position.x = run.x + side * ease * 0.3;
    rig.rotation.z = -side * ease * 0.34;
    cam.position.set(Math.sin(t * 61) * sh * 0.5, this.camBase.y - ease * 0.16 + Math.sin(t * 53 + 0.7) * sh, this.camBase.z - ease * 0.08);
    cam.rotation.x = -0.06 + Math.sin(t * 47) * sh * 0.3 + ease * 0.07;
    cam.rotation.z = Math.sin(t * 39) * sh * 0.55 + side * ease * 0.24;
    cam.rotation.y = side * ease * 0.1;
    cam.fov = damp(cam.fov, 68, 3, dt);
    cam.updateProjectionMatrix();

    const b = this.fpBike;
    b.root.position.x = rig.position.x;
    b.root.rotation.z = -side * ease * 0.52;
    b.root.rotation.y = side * ease * 0.2;

    this.effects.update(dt, 0, false);
    this.fxSpeed.style.opacity = '0';
    this.fxVignette.style.opacity = (0.35 + Math.min(0.45, t * 0.6)).toFixed(3);

    if (t >= CRASH_DURATION) {
      this.finishRun({ outcome: 'crash', reason: 'crash' });
    }
  }

  finishRun({ outcome, reason }) {
    const run = this.run;
    if (!run || run.finished) return;
    run.finished = true;
    run.active = false;

    const save = this.save;
    const bike = getBike(save.selectedBike);
    const completedIds = save.missions.completed;

    let completed = false;
    let reward = 0;
    let alreadyCompleted = false;
    let missionResult = null;
    let nextMissionId = null;

    if (run.mission) {
      missionResult = evaluateMission(run.mission, run);
      run.missionProgress = missionResult;
      alreadyCompleted = completedIds.includes(run.mission.id);
      completed = outcome === 'complete';
      if (completed) {
        if (!alreadyCompleted) {
          completedIds.push(run.mission.id);
          completedIds.sort((a, b) => a - b);
          reward = run.mission.reward;
        }
        const next = getMission(run.mission.id + 1);
        if (next && isMissionUnlocked(next, completedIds)) nextMissionId = next.id;
      }
    }

    const cashEarned = Math.max(0, Math.floor(run.cash));
    save.money += cashEarned + reward;

    // ---- Best records
    let newBest = false;
    let bestKey = null;
    const keys = [];
    if (run.mode === 'timetrial') keys.push('timetrial');
    else if (run.mode === 'endless') keys.push('endless');
    for (const key of keys) {
      const best = save.best[key];
      const score = Math.floor(run.score);
      if (score > best.score) {
        best.score = score;
        newBest = true;
        bestKey = 'score';
      }
      if (run.distance > best.distance) {
        best.distance = run.distance;
        if (!newBest) bestKey = 'distance';
      }
    }

    // ---- Lifetime stats
    save.stats.runs += 1;
    save.stats.totalDistance += run.distance;
    save.stats.totalOvertakes += run.overtakes;
    save.stats.bestCombo = Math.max(save.stats.bestCombo, run.bestCombo);
    if (outcome === 'crash') save.stats.crashes += 1;
    writeSave(save);

    const results = {
      mode: run.mode,
      mission: run.mission,
      outcome,
      reason,
      completed,
      alreadyCompleted,
      reward,
      cashEarned,
      totalBanked: cashEarned + reward,
      money: save.money,
      distance: run.distance,
      score: Math.floor(run.score),
      topSpeedKmh: run.topSpeedKmh,
      overtakes: run.overtakes,
      nearMisses: run.nearMisses,
      closeCalls: run.closeCalls,
      closeRides: run.closeRides,
      bestCombo: run.bestCombo,
      elapsed: run.elapsed,
      timeLeft: run.timeLeft,
      newBest,
      bestKey,
      nextMissionId,
      missionProgress: missionResult,
      bikeName: bike.name,
      timeTrialBest: save.best.timetrial.score,
      hitType: run.hitType || null,
    };
    this.lastResults = results;

    // ---- Wrap up state
    this.audio.stopEngine();
    this.audio.setPaused(false);
    this.effects.reset();
    this.input.reset();
    this.input.capture = false;
    this.state = 'gameover';

    this.ui.showGameOver(results);
    this._setScreen('gameover');
    this.needsRedraw = true;
    if (this.ui) {
      this.ui.updateHud({
        speedKmh: 0,
        speedFrac: 0,
        gaugeMax: this.runGaugeMax,
        score: results.score,
        distance: results.distance,
        cash: results.cashEarned,
        combo: 1,
        comboFrac: 0,
        mode: results.mode,
        throttleState: 'cruise',
        mission: null,
        timeLeft: 0,
        timeTotal: 1,
        bestTrialScore: results.timeTrialBest,
        totalMissions: MISSIONS.length,
      });
    }
  }

  // =========================================================================
  // Attract mode (main menu backdrop)

  _updateAttract(dt) {
    this.attractT += dt;
    const t = this.attractT;
    this.attractSpeed = damp(this.attractSpeed, 27.5, 1.2, dt);
    this.env.update(dt, this.attractSpeed);
    this.traffic.update(dt, this.attractSpeed, { collide: false, spawn: true });

    const x = clamp(1.25 + Math.sin(t * 0.34) * 2.5 + Math.sin(t * 0.19 + 1.3) * 1.4, -5.2, 5.7);
    const dxdt = Math.cos(t * 0.34) * 2.5 * 0.34 + Math.cos(t * 0.19 + 1.3) * 1.4 * 0.19;
    this.attractX = x;
    const b = this.attractBike;
    b.root.position.set(x, 0, 0);
    b.root.rotation.z = -dxdt * 0.085;
    b.root.rotation.y = -dxdt * 0.03;
    b.root.rotation.x = Math.sin(t * 0.7) * 0.004;
    b.steer.rotation.y = -dxdt * 0.2;
    const spin = (this.attractSpeed / 0.31) * dt;
    b.frontWheel.rotation.x -= spin;
    b.rearWheel.rotation.x -= spin;

    const cam = this.attractCam;
    const aspect = cam.aspect || 1.6;
    const wide = clamp01((aspect - 0.62) / 0.9); // 0 = portrait, 1 = wide desktop
    const camX = lerp(x + 0.15, x - 1.55, wide) + Math.sin(t * 0.23) * 0.22 * wide;
    const camY = lerp(1.78, 1.5, wide) + Math.sin(t * 0.31) * 0.05;
    const camZ = lerp(5.9, 4.9, wide);
    cam.position.set(camX, camY, camZ);
    const lookX = lerp(x + 0.05, x - 2.9, wide);
    const lookY = lerp(-2.35, 0.62, wide);
    cam.lookAt(lookX, lookY, -9);
  }

  // =========================================================================
  // Main loop

  _frame(now) {
    requestAnimationFrame(this._frame);
    if (!this.ready) return;
    const dt = Math.min(MAX_DT, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.time += dt;
    this._tick(dt);
  }

  _tick(dt) {
    if (!this.ui) return;

    if (this.screen === 'garage') {
      this.garage.update(dt);
      this._renderGarage();
      return;
    }

    if (this.state === 'run' && this.screen === 'run') {
      this._updateRun(dt);
      this._renderWorld(this.cam);
      return;
    }

    if (this.state === 'crashed') {
      this._updateCrash(dt);
      this._renderWorld(this.cam);
      return;
    }

    if (this.state === 'paused') {
      if (this.needsRedraw) {
        this.needsRedraw = false;
        this._renderWorld(this.cam);
      }
      return;
    }

    if (this.state === 'gameover') {
      if (this.needsRedraw) {
        this.needsRedraw = false;
        this._renderWorld(this.cam);
      }
      return;
    }

    if (this.state === 'menu' && this.screen === 'menu') {
      this._updateAttract(dt);
      this._renderWorld(this.attractCam);
    }
  }

  _renderWorld(camera) {
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, this.viewW, this.viewH);
    this.renderer.render(this.scene, camera);
  }

  _renderGarage() {
    const r = this.renderer;
    const fullW = this.viewW;
    const fullH = this.viewH;
    const rect = this.ui.garageStage.getBoundingClientRect();
    const stacked = this.garageMq.matches;
    this.garage.setStacked(stacked);

    // Clear the whole canvas to the garage backdrop colour first.
    r.setScissorTest(false);
    r.setViewport(0, 0, fullW, fullH);
    r.setClearColor(0x05070d, 1);
    r.clear(true, true, true);

    const visible = rect.width >= 40 && rect.height >= 40 && rect.bottom > 16 && rect.top < fullH - 16;
    if (!visible) {
      this.garageRendered = true;
      return;
    }

    this.garage.applyView(rect, { stacked });

    // Intersect the stage rect with the viewport for the scissor box (GL origin is bottom-left).
    const x0 = Math.max(0, rect.left);
    const x1 = Math.min(fullW, rect.right);
    const y0 = Math.max(0, fullH - rect.bottom);
    const y1 = Math.min(fullH, fullH - rect.top);
    const vx = rect.left;
    const vy = fullH - rect.bottom;
    const vw = rect.width;
    const vh = rect.height;

    r.setViewport(vx, vy, vw, vh);
    r.setScissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
    r.setScissorTest(true);
    r.clearDepth();
    r.render(this.garage.scene, this.garage.camera);
    r.setScissorTest(false);
    r.setViewport(0, 0, fullW, fullH);
    this.garageRendered = true;
  }
}
