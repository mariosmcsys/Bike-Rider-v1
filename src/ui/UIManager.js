// UI layer: builds all screens, renders dynamic lists, binds controls and updates the HUD.

import { buildUI } from './templates.js';
import { icon } from './icons.js';
import {
  BIKES,
  getBike,
  getEffectiveStats,
  getStatBars,
  upgradeCost,
  MAX_UPGRADE_LEVEL,
  UPGRADE_TYPES,
  UPGRADE_INFO,
} from '../data/bikes.js';
import { MISSIONS, isMissionUnlocked, missionTypeLabel } from '../data/missions.js';
import { formatInt, formatMoney, formatDistance, clamp01 } from '../core/Utils.js';

const GAUGE_LEN = 234.6;
const SCREENS = ['loading', 'menu', 'missions', 'garage', 'settings', 'pause', 'gameover'];
const UPGRADE_ICON = { engine: 'bolt', brakes: 'brake', handling: 'steering' };

function hex(n) {
  return '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
}

function missionIcon(type) {
  switch (type) {
    case 'distance':
      return 'road';
    case 'timedDistance':
      return 'timer';
    case 'overtake':
      return 'speed';
    case 'nearMiss':
      return 'spark';
    case 'closeCall':
      return 'bolt';
    case 'speed':
      return 'speed';
    case 'score':
      return 'trophy';
    default:
      return 'flag';
  }
}

function missionValueText(p) {
  if (!p) return '';
  if (p.unit === 'km/h') return `${Math.round(p.value)} / ${p.target} km/h`;
  return `${formatInt(p.value)} / ${formatInt(p.target)}${p.unit ? ' ' + p.unit : ''}`;
}

export class UIManager {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.root.innerHTML = buildUI();
    this.body = document.body;
    this.toastWrap = document.getElementById('toast-wrap');
    this.fxFlash = document.getElementById('fx-flash');
    this.fxSpeed = document.getElementById('fx-speed');
    this.fxVignette = document.getElementById('fx-vignette');

    this.screen = 'loading';
    this.screens = {};
    for (const name of SCREENS) this.screens[name] = document.getElementById(`screen-${name}`);

    const byId = (id) => document.getElementById(id);
    this.garageStage = byId('garage-stage');
    this.el = {
      hud: byId('hud'),
      speed: byId('hud-speed'),
      arc: byId('speedo-arc'),
      throttle: byId('hud-throttle'),
      objective: byId('hud-objective'),
      objLabel: byId('hud-obj-label'),
      objValue: byId('hud-obj-value'),
      objFill: byId('hud-obj-fill'),
      objSub: byId('hud-obj-sub'),
      score: byId('hud-score'),
      distance: byId('hud-distance'),
      cash: byId('hud-cash'),
      combo: byId('hud-combo'),
      comboX: byId('hud-combo-x'),
      popups: byId('hud-popups'),
      hint: byId('hud-hint'),
      pauseBtn: byId('btn-pause'),

      loaderFill: byId('loader-fill'),
      loaderText: byId('loader-text'),

      menuCareerSub: byId('menu-career-sub'),
      menuEndlessSub: byId('menu-endless-sub'),
      menuTrialSub: byId('menu-timetrial-sub'),
      menuBikeName: byId('menu-bike-name'),
      menuBestScore: byId('menu-best-score'),
      menuBestDistance: byId('menu-best-distance'),

      missionsProgressText: byId('missions-progress-text'),
      missionsProgressFill: byId('missions-progress-fill'),
      missionsGrid: byId('missions-grid'),

      garageList: byId('garage-bike-list'),
      garageTag: byId('garage-bike-tag'),
      garageName: byId('garage-bike-name'),
      garageBlurb: byId('garage-bike-blurb'),
      garageStats: byId('garage-stats'),
      garageSelect: byId('garage-select-btn'),
      garageBuy: byId('garage-buy-btn'),
      garageUpgrades: byId('garage-upgrades'),

      profileStats: byId('profile-stats'),
      resetBtn: byId('set-reset'),
      resetNote: byId('set-reset-note'),
      shakeBtn: byId('set-shake'),
      qualityGroup: byId('set-quality'),
      touchGroup: byId('set-touch'),

      pauseObjective: byId('pause-objective'),

      gameCard: document.querySelector('#screen-gameover .gameover-card'),
      goKicker: byId('gameover-kicker'),
      goTitle: byId('gameover-title'),
      goSub: byId('gameover-sub'),
      goStats: byId('gameover-stats'),
      goReward: byId('gameover-reward'),
      goRetry: byId('gameover-retry'),
      goNext: byId('gameover-next'),
      goGarage: byId('gameover-garage'),
      goMenu: byId('gameover-menu'),
    };

    this.garageViewId = null;
    this.runInfo = null;
    this.resetArmed = false;
    this.resetTimer = null;
    this.hintTimer = null;
    this.flashTimer = null;
    this.last = {};
    this.coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    this.touchCapable = this.coarsePointer || (navigator.maxTouchPoints || 0) > 0;

    this._bind();
  }

  // =========================================================================
  // Wiring

  _click(fn) {
    const a = this.game.audio;
    a.ensure();
    a.uiClick();
    fn();
  }

  _bind() {
    const g = this.game;
    const byId = (id) => document.getElementById(id);
    const on = (id, fn, sound = true) => {
      const el = byId(id);
      if (!el) return;
      el.addEventListener('click', () => (sound ? this._click(fn) : fn()));
    };

    // ---- Main menu
    on('menu-career', () => g.openCareer());
    on('menu-endless', () => g.startRun('endless'));
    on('menu-timetrial', () => g.startRun('timetrial'));
    on('menu-garage', () => g.openGarage());
    on('menu-bike-chip', () => g.openGarage());
    on('menu-settings', () => g.openSettings());

    // ---- Back buttons on sub pages
    this.root.querySelectorAll('[data-action="back-to-menu"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.audio.ensure();
        g.audio.uiBack();
        g.backToMenu();
      });
    });

    // ---- Missions
    this.el.missionsGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mission-play]');
      if (!btn || btn.disabled) return;
      const id = Number(btn.dataset.missionPlay);
      this._click(() => g.startRun('career', id));
    });

    // ---- HUD pause
    this.el.pauseBtn.addEventListener('click', () => this._click(() => g.togglePause()));

    // ---- Pause modal actions
    this.root.querySelectorAll('#screen-pause [data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (action === 'resume') this._click(() => g.resume());
        else if (action === 'restart') this._click(() => g.restartRun());
        else if (action === 'quit') {
          g.audio.ensure();
          g.audio.uiBack();
          g.quitToMenu();
        }
      });
    });

    // ---- Game over actions
    on('gameover-retry', () => g.restartRun());
    on('gameover-next', () => {
      const id = Number(this.el.goNext.dataset.next || 0);
      if (id) g.startRun('career', id);
    });
    on('gameover-garage', () => g.openGarage());
    on('gameover-menu', () => {
      g.audio.ensure();
      g.audio.uiBack();
      g.quitToMenu();
    }, false);

    // ---- Garage
    this.el.garageList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-bike]');
      if (!btn) return;
      const id = btn.dataset.bike;
      this._click(() => this.viewBike(id));
    });
    on('garage-select-btn', () => this._handleSelect());
    on('garage-buy-btn', () => this._handleBuy());
    this.el.garageUpgrades.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-upgrade]');
      if (!btn || btn.disabled) return;
      this._click(() => this._handleUpgrade(btn.dataset.upgrade));
    });

    // Garage drag-to-rotate
    const stage = this.garageStage;
    stage.addEventListener('pointerdown', (e) => {
      if (this.screen !== 'garage') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stage.classList.add('is-dragging');
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      g.garage.startDrag(e.clientX);
    });
    stage.addEventListener('pointermove', (e) => {
      if (this.screen !== 'garage') return;
      g.garage.dragTo(e.clientX);
    });
    const endDrag = () => {
      if (!stage.classList.contains('is-dragging')) return;
      stage.classList.remove('is-dragging');
      g.garage.endDrag();
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('lostpointercapture', endDrag);

    // ---- Settings sliders
    for (const key of ['master', 'music', 'sfx']) {
      const input = byId(`set-${key}`);
      const out = byId(`out-${key}`);
      if (!input) continue;
      input.addEventListener('input', () => {
        const v = Number(input.value);
        if (out) out.textContent = `${v}%`;
        g.setSetting(key, v / 100);
      });
      input.addEventListener('change', () => {
        g.audio.ensure();
        g.audio.uiClick();
      });
    }

    // Quality
    this.el.qualityGroup.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._click(() => {
          g.setSetting('quality', btn.dataset.quality);
          this.refreshSettings();
          const resolved = g.resolvedQuality || btn.dataset.quality;
          this.toast(`Graphics quality: ${btn.dataset.quality}${btn.dataset.quality === 'auto' ? ` (${resolved})` : ''}`, 'info');
        });
      });
    });

    // Shake toggle
    this.el.shakeBtn.addEventListener('click', () => {
      this._click(() => {
        g.setSetting('shake', !g.save.settings.shake);
        this.refreshSettings();
      });
    });

    // Touch mode
    this.el.touchGroup.querySelectorAll('[data-touchmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._click(() => {
          g.setSetting('touch', btn.dataset.touchmode);
          this.refreshSettings();
        });
      });
    });

    // Reset progress (two-step confirm)
    this.el.resetBtn.addEventListener('click', () => {
      g.audio.ensure();
      if (!this.resetArmed) {
        this.resetArmed = true;
        g.audio.error();
        this.el.resetBtn.classList.add('is-armed');
        this.el.resetNote.classList.add('is-visible');
        clearTimeout(this.resetTimer);
        this.resetTimer = setTimeout(() => this._disarmReset(), 3500);
        return;
      }
      this._disarmReset();
      g.audio.uiBack();
      g.resetProgress();
      this.refreshAll();
      this.refreshSettings();
      this.toast('All progress has been reset.', 'info');
    });

    window.addEventListener('resize', () => {
      // touch-capability heuristics can change on rotation
      const prev = this.touchOn;
      this._evaluateTouch();
      if (prev !== this.touchOn) this.applyTouchMode();
    });
  }

  _disarmReset() {
    this.resetArmed = false;
    clearTimeout(this.resetTimer);
    this.el.resetBtn.classList.remove('is-armed');
    this.el.resetNote.classList.remove('is-visible');
  }

  // =========================================================================
  // Screen management

  showScreen(name) {
    this.screen = name;
    for (const key of SCREENS) {
      const el = this.screens[key];
      if (el) el.classList.toggle('is-active', key === name);
    }
    const hudVisible = name === 'run' || name === 'pause';
    this.el.hud.classList.toggle('is-hidden', !hudVisible);
    this.el.hud.setAttribute('aria-hidden', hudVisible ? 'false' : 'true');
    this.body.dataset.screen = name;

    if (name === 'menu') this.refreshMenu();
    else if (name === 'missions') this.refreshMissions();
    else if (name === 'garage') this.refreshGarage();
    else if (name === 'settings') this.refreshSettings();
  }

  setLoader(progress, text) {
    if (this.el.loaderFill) this.el.loaderFill.style.width = `${Math.round(clamp01(progress) * 100)}%`;
    if (text && this.el.loaderText) this.el.loaderText.textContent = text;
  }

  finishLoading() {
    const loader = this.screens.loading;
    if (!loader) return;
    loader.classList.add('is-done');
    setTimeout(() => {
      loader.classList.remove('is-active');
    }, 600);
  }

  // =========================================================================
  // Touch / hints

  _evaluateTouch() {
    const mode = this.game.save.settings.touch;
    this.coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    this.touchCapable = this.coarsePointer || (navigator.maxTouchPoints || 0) > 0;
    const small = Math.min(window.innerWidth, window.innerHeight) < 720;
    return mode === 'always' || (mode === 'auto' && (this.coarsePointer || (this.touchCapable && small)));
  }

  applyTouchMode() {
    this.touchOn = this._evaluateTouch();
    this.body.classList.toggle('touch-on', this.touchOn);
    this.body.classList.toggle('has-touch', this.touchCapable);
  }

  // =========================================================================
  // Money helpers

  setMoney() {
    const money = formatMoney(this.game.save.money);
    this.root.querySelectorAll('[data-bind="money"]').forEach((el) => {
      el.textContent = money;
    });
  }

  refreshAll() {
    this.setMoney();
    if (this.screen === 'menu') this.refreshMenu();
    else if (this.screen === 'missions') this.refreshMissions();
    else if (this.screen === 'garage') this.refreshGarage();
    else if (this.screen === 'settings') this.refreshSettings();
  }

  // =========================================================================
  // Main menu

  refreshMenu() {
    const save = this.game.save;
    const completed = save.missions.completed;
    this.setMoney();

    const next = MISSIONS.find((m) => !completed.includes(m.id) && isMissionUnlocked(m, completed));
    if (!next && completed.length >= MISSIONS.length) {
      this.el.menuCareerSub.textContent = 'All missions complete — replay for cash';
    } else if (next) {
      this.el.menuCareerSub.textContent = `${completed.length} / ${MISSIONS.length} completed · Next: ${next.title}`;
    } else {
      this.el.menuCareerSub.textContent = `${completed.length} / ${MISSIONS.length} missions completed`;
    }

    const be = save.best.endless;
    this.el.menuEndlessSub.textContent =
      be.score > 0 ? `Best ${formatInt(be.score)} pts · ${formatDistance(be.distance)}` : 'Free roam · no time limit';

    const bt = save.best.timetrial;
    this.el.menuTrialSub.textContent =
      bt.score > 0 ? `Best ${formatInt(bt.score)} pts · 60 seconds` : '60 seconds · chase the high score';

    this.el.menuBikeName.textContent = getBike(save.selectedBike).name;

    const bestScore = Math.max(be.score, bt.score);
    const bestDist = Math.max(be.distance, bt.distance);
    this.el.menuBestScore.textContent = formatInt(bestScore);
    this.el.menuBestDistance.textContent = formatDistance(bestDist);
  }

  // =========================================================================
  // Career / missions

  refreshMissions() {
    const save = this.game.save;
    const completed = save.missions.completed;
    const doneCount = MISSIONS.filter((m) => completed.includes(m.id)).length;
    const next = MISSIONS.find((m) => !completed.includes(m.id) && isMissionUnlocked(m, completed));
    this.setMoney();

    this.el.missionsProgressText.textContent =
      doneCount >= MISSIONS.length
        ? `All ${MISSIONS.length} missions completed — you are a Highway Legend!`
        : `${doneCount} / ${MISSIONS.length} completed`;
    this.el.missionsProgressFill.style.transform = `scaleX(${doneCount / MISSIONS.length})`;

    this.el.missionsGrid.innerHTML = MISSIONS.map((m) => {
      const done = completed.includes(m.id);
      const unlocked = isMissionUnlocked(m, completed);
      const isNext = next && next.id === m.id;
      let btn;
      if (!unlocked) {
        btn = `<button class="btn btn-mission btn-locked" disabled>${icon('lock')}<span>COMPLETE MISSION ${m.id - 1} FIRST</span></button>`;
      } else if (done) {
        btn = `<button class="btn btn-mission btn-ghost" data-mission-play="${m.id}">${icon('restart')}<span>REPLAY MISSION</span></button>`;
      } else {
        btn = `<button class="btn btn-mission ${isNext ? 'btn-primary' : 'btn-outline'}" data-mission-play="${m.id}">${icon('play')}<span>START MISSION</span></button>`;
      }
      return `
        <article class="mission-card ${done ? 'is-done' : ''} ${unlocked ? '' : 'is-locked'} ${isNext ? 'is-next' : ''}" data-mission="${m.id}">
          <div class="mission-top">
            <span class="mission-num">${String(m.id).padStart(2, '0')}</span>
            <span class="mission-type">${icon(missionIcon(m.type))}${missionTypeLabel(m.type)}</span>
          </div>
          <h3 class="mission-title">${m.title}</h3>
          <p class="mission-desc">${m.desc}</p>
          <div class="mission-meta">
            <span class="mission-reward">${icon('coin')}${formatMoney(m.reward)}</span>
            ${m.timeLimit ? `<span class="mission-chip">${icon('timer')}${m.timeLimit}s limit</span>` : ''}
            ${done ? `<span class="mission-chip mission-done">${icon('check')}COMPLETED</span>` : ''}
            ${isNext ? `<span class="mission-chip mission-next-chip">NEXT UP</span>` : ''}
          </div>
          ${btn}
        </article>`;
    }).join('');
  }

  // =========================================================================
  // Garage

  viewBike(id) {
    this.garageViewId = id;
    this.game.garageView(id);
    this.refreshGarage();
  }

  _handleSelect() {
    const g = this.game;
    const id = this.garageViewId;
    const res = g.selectBike(id);
    if (!res.ok) {
      g.audio.error();
      this.toast('Buy this motorcycle before selecting it.', 'error');
      return;
    }
    this.refreshGarage();
    this.setMoney();
    this.toast(`Now riding the ${getBike(id).name}`, 'success');
  }

  _handleBuy() {
    const g = this.game;
    const id = this.garageViewId;
    const res = g.buyBike(id);
    if (!res.ok) {
      g.audio.error();
      if (res.reason === 'poor') {
        const price = getBike(id).price;
        this.toast(`Not enough cash — you need ${formatMoney(price - g.save.money)} more.`, 'error');
      }
      return;
    }
    this.refreshGarage();
    this.setMoney();
    this.toast(`${res.bike.name} purchased and selected — enjoy the ride!`, 'success');
  }

  _handleUpgrade(type) {
    const g = this.game;
    const id = this.garageViewId;
    const res = g.upgradeBike(id, type);
    if (!res.ok) {
      g.audio.error();
      if (res.reason === 'poor') {
        this.toast(`Not enough cash — this upgrade costs ${formatMoney(res.cost)}.`, 'error');
      } else if (res.reason === 'locked') {
        this.toast('Buy this motorcycle before upgrading it.', 'error');
      }
      return;
    }
    const info = UPGRADE_INFO[type];
    this.refreshGarage();
    this.setMoney();
    this.toast(`${info.name} upgraded to level ${res.level}!`, 'success');
  }

  refreshGarage() {
    const save = this.game.save;
    if (!this.garageViewId) this.garageViewId = save.selectedBike;
    const bike = getBike(this.garageViewId);
    this.setMoney();

    // ---- Bike list
    this.el.garageList.innerHTML = BIKES.map((b) => {
      const owned = save.ownedBikes.includes(b.id);
      const selected = save.selectedBike === b.id;
      const active = bike.id === b.id;
      const swatch = `style="--sw1:${hex(b.look.primary)};--sw2:${hex(b.look.secondary)};--sw3:${hex(b.look.accent)}"`;
      let sub;
      if (!owned) sub = formatMoney(b.price);
      else if (selected) sub = 'RIDING NOW';
      else sub = b.tag;
      const badge = selected ? `<span class="bike-item-check">${icon('check')}</span>` : !owned ? `<span class="bike-item-check">${icon('lock')}</span>` : '';
      return `
        <button class="bike-item ${active ? 'is-active' : ''} ${selected ? 'is-selected' : ''} ${owned ? 'is-owned' : 'is-locked'}" data-bike="${b.id}">
          <span class="bike-swatch" ${swatch}><i></i></span>
          <span class="bike-item-main">
            <span class="bike-item-name">${b.name}</span>
            <span class="bike-item-sub">${sub}</span>
          </span>
          ${badge}
        </button>`;
    }).join('');

    // ---- Detail
    const owned = save.ownedBikes.includes(bike.id);
    const selected = save.selectedBike === bike.id;
    const ups = save.upgrades[bike.id] || {};
    const eff = getEffectiveStats(bike, ups);
    const bars = getStatBars(bike, ups);
    const base = getEffectiveStats(bike, {});
    const boosted = {
      speed: (ups.engine || 0) > 0,
      accel: (ups.engine || 0) > 0,
      brake: (ups.brakes || 0) > 0,
      handling: (ups.handling || 0) > 0,
    };

    this.el.garageTag.textContent = bike.tag;
    this.el.garageName.textContent = bike.name;
    this.el.garageBlurb.textContent = bike.blurb;

    const stats = [
      { key: 'speed', label: 'Top Speed', value: `${Math.round(eff.topSpeedKmh)} km/h`, bar: bars.speed, boosted: boosted.speed },
      { key: 'accel', label: 'Acceleration', value: eff.accel.toFixed(1), bar: bars.accel, boosted: boosted.accel },
      { key: 'brake', label: 'Braking', value: eff.brake.toFixed(1), bar: bars.brake, boosted: boosted.brake },
      { key: 'handling', label: 'Handling', value: eff.handling.toFixed(1), bar: bars.handling, boosted: boosted.handling },
    ];
    const baseVals = {
      speed: Math.round(base.topSpeedKmh),
      accel: Number(base.accel.toFixed(1)),
      brake: Number(base.brake.toFixed(1)),
      handling: Number(base.handling.toFixed(1)),
    };
    this.el.garageStats.innerHTML = stats
      .map(
        (s) => `
        <div class="stat ${s.boosted ? 'is-boosted' : ''}" data-stat="${s.key}">
          <div class="stat-head"><span class="stat-label">${s.label}</span><span class="stat-value">${s.value}${s.boosted ? `<em>+${(Number(s.value.replace(/[^\d.]/g, '')) - baseVals[s.key]).toFixed(s.key === 'speed' ? 0 : 1)}</em>` : ''}</span></div>
          <div class="stat-bar"><i style="transform:scaleX(${clamp01(s.bar).toFixed(3)})"></i></div>
        </div>`
      )
      .join('');

    // ---- Select / Buy buttons
    if (owned) {
      this.el.garageBuy.classList.add('is-hidden');
      this.el.garageSelect.classList.remove('is-hidden');
      if (selected) {
        this.el.garageSelect.className = 'btn btn-primary';
        this.el.garageSelect.innerHTML = `${icon('check')}<span>SELECTED</span>`;
        this.el.garageSelect.disabled = true;
      } else {
        this.el.garageSelect.className = 'btn btn-primary';
        this.el.garageSelect.innerHTML = `${icon('play')}<span>SELECT &amp; RIDE</span>`;
        this.el.garageSelect.disabled = false;
      }
    } else {
      this.el.garageSelect.classList.add('is-hidden');
      this.el.garageBuy.classList.remove('is-hidden');
      const afford = save.money >= bike.price;
      this.el.garageBuy.className = `btn btn-buy${afford ? '' : ' is-short'}`;
      this.el.garageBuy.innerHTML = `${icon('coin')}<span>BUY · ${formatMoney(bike.price)}</span>`;
      this.el.garageBuy.disabled = false;
    }

    // ---- Upgrades
    this.el.garageUpgrades.innerHTML = UPGRADE_TYPES.map((type) => {
      const info = UPGRADE_INFO[type];
      const level = Math.min(MAX_UPGRADE_LEVEL, ups[type] || 0);
      const maxed = level >= MAX_UPGRADE_LEVEL;
      const cost = maxed ? null : upgradeCost(bike.id, type, level);
      const canBuy = owned && !maxed && save.money >= cost;
      let pips = '';
      for (let i = 0; i < MAX_UPGRADE_LEVEL; i++) pips += `<i class="${i < level ? 'on' : ''}"></i>`;
      let btn;
      if (!owned) {
        btn = `<button class="btn-upgrade is-locked" disabled>${icon('lock')}<span>LOCKED</span></button>`;
      } else if (maxed) {
        btn = `<button class="btn-upgrade is-maxed" disabled><span>MAX</span></button>`;
      } else {
        btn = `<button class="btn-upgrade ${canBuy ? '' : 'is-short'}" data-upgrade="${type}">${icon('coin')}<span>${formatMoney(cost)}</span></button>`;
      }
      return `
        <div class="upgrade ${owned ? '' : 'is-locked'} ${maxed ? 'is-maxed' : ''}">
          <div class="upgrade-icon">${icon(UPGRADE_ICON[type] || 'bolt')}</div>
          <div class="upgrade-main">
            <div class="upgrade-head"><strong>${info.name}</strong><span class="upgrade-lvl">LV ${level}<small>/${MAX_UPGRADE_LEVEL}</small></span></div>
            <div class="upgrade-pips">${pips}</div>
            <div class="upgrade-desc">${info.desc}</div>
          </div>
          ${btn}
        </div>`;
    }).join('');
  }

  // =========================================================================
  // Settings

  refreshSettings() {
    const g = this.game;
    const s = g.save.settings;
    this.setMoney();

    for (const key of ['master', 'music', 'sfx']) {
      const input = document.getElementById(`set-${key}`);
      const out = document.getElementById(`out-${key}`);
      const pct = Math.round(s[key] * 100);
      if (input) input.value = String(pct);
      if (out) out.textContent = `${pct}%`;
    }

    this.el.qualityGroup.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.quality === s.quality);
      btn.setAttribute('aria-pressed', String(btn.dataset.quality === s.quality));
    });
    this.el.touchGroup.querySelectorAll('[data-touchmode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.touchmode === s.touch);
      btn.setAttribute('aria-pressed', String(btn.dataset.touchmode === s.touch));
    });
    this.el.shakeBtn.classList.toggle('is-on', !!s.shake);
    this.el.shakeBtn.setAttribute('aria-checked', String(!!s.shake));

    this._disarmReset();

    const st = g.save.stats;
    const completed = g.save.missions.completed.length;
    const rows = [
      ['Runs', formatInt(st.runs)],
      ['Distance', formatDistance(st.totalDistance)],
      ['Overtakes', formatInt(st.totalOvertakes)],
      ['Crashes', formatInt(st.crashes)],
      ['Missions', `${completed} / ${MISSIONS.length}`],
      ['Best combo', `x${Math.max(1, Math.floor(st.bestCombo))}`],
    ];
    this.el.profileStats.innerHTML = rows
      .map(([label, value]) => `<div class="profile-stat"><strong>${value}</strong><span>${label}</span></div>`)
      .join('');
  }

  // =========================================================================
  // HUD

  setRunInfo(info) {
    this.runInfo = { ...info };
  }

  prepareRun(tutorial) {
    const el = this.el;
    el.popups.innerHTML = '';
    el.combo.classList.add('is-hidden');
    el.combo.classList.remove('bump');
    el.combo.style.setProperty('--combo', '0');
    el.hint.classList.add('is-hidden');
    el.objective.classList.remove('is-danger');
    this.clearFlash();
    clearTimeout(this.hintTimer);
    this.last = {
      speed: -1,
      arc: -1,
      score: -1,
      distance: '',
      cash: -1,
      throttle: '',
      combo: 1,
      comboShown: false,
      comboFrac: -1,
      objKey: '',
      objRatio: -1,
    };
    if (tutorial) this.showHint(true);
  }

  showHint(show, duration = 10000) {
    clearTimeout(this.hintTimer);
    if (!show) {
      this.el.hint.classList.add('is-hidden');
      return;
    }
    this.el.hint.classList.remove('is-hidden');
    this.hintTimer = setTimeout(() => this.el.hint.classList.add('is-hidden'), duration);
  }

  resetRunFx() {
    clearTimeout(this.hintTimer);
    this.el.hint.classList.add('is-hidden');
    this.el.popups.innerHTML = '';
    this.el.combo.classList.add('is-hidden');
    this.el.combo.classList.remove('bump');
    this.el.objective.classList.remove('is-danger');
    this.clearFlash();
    this.el.hud.classList.remove('is-kick');
  }

  setPauseObjective(text) {
    this.el.pauseObjective.textContent = text || '';
  }

  updateHud(d) {
    const L = this.last;
    const el = this.el;
    if (!L) return;

    // ---- Speed
    const kmh = Math.max(0, Math.round(d.speedKmh));
    if (kmh !== L.speed) {
      L.speed = kmh;
      el.speed.textContent = String(kmh);
    }
    const arc = GAUGE_LEN * (1 - clamp01(d.speedKmh / (d.gaugeMax || 240)));
    if (Math.abs(arc - L.arc) > 0.12) {
      L.arc = arc;
      el.arc.style.strokeDashoffset = arc.toFixed(1);
    }

    // ---- Throttle state
    const ts = d.throttleState || 'cruise';
    if (ts !== L.throttle) {
      L.throttle = ts;
      el.throttle.textContent = ts === 'brake' ? 'BRAKING' : ts === 'throttle' ? 'FULL THROTTLE' : 'CRUISE';
      el.throttle.dataset.mode = ts;
    }

    // ---- Score / distance / cash
    if (d.score !== L.score) {
      L.score = d.score;
      el.score.textContent = formatInt(d.score);
    }
    const distText = d.distance >= 1000 ? formatDistance(d.distance) : `${Math.floor(d.distance)} m`;
    if (distText !== L.distance) {
      L.distance = distText;
      el.distance.textContent = distText;
    }
    if (d.cash !== L.cash) {
      L.cash = d.cash;
      el.cash.textContent = formatMoney(d.cash);
    }

    // ---- Combo
    if (d.combo >= 2) {
      if (L.comboShown !== true) {
        L.comboShown = true;
        el.combo.classList.remove('is-hidden');
      }
      if (d.combo !== L.combo) {
        L.combo = d.combo;
        el.comboX.textContent = `x${d.combo}`;
        el.combo.classList.remove('bump');
        void el.combo.offsetWidth;
        el.combo.classList.add('bump');
      }
      const frac = Math.round(clamp01(d.comboFrac) * 100) / 100;
      if (frac !== L.comboFrac) {
        L.comboFrac = frac;
        el.combo.style.setProperty('--combo', String(frac));
      }
    } else if (L.comboShown !== false) {
      L.comboShown = false;
      L.combo = 1;
      L.comboFrac = -1;
      el.combo.classList.add('is-hidden');
      el.combo.classList.remove('bump');
    }

    // ---- Objective
    let label;
    let value;
    let sub;
    let ratio = 0;
    let danger = false;
    let objType = d.mode;
    if (d.mode === 'career' && d.mission) {
      const p = d.mission.progress;
      label = `MISSION ${d.mission.id} · ${d.mission.title}`;
      value = d.mission.valueText;
      ratio = p ? p.ratio : 0;
      if (d.mission.timed) {
        const tl = Math.max(0, d.timeLeft || 0);
        sub = `TIME LEFT ${tl.toFixed(1)}s`;
        danger = tl <= 10;
        ratio = Math.min(ratio, 1);
      } else {
        sub = d.mission.hint;
      }
      objType = 'career';
    } else if (d.mode === 'timetrial') {
      const tl = Math.max(0, d.timeLeft || 0);
      label = 'TIME TRIAL';
      value = `${tl.toFixed(1)}s`;
      sub = `Best score ${formatInt(d.bestTrialScore)}`;
      ratio = clamp01(tl / (d.timeTotal || 60));
      danger = tl <= 10;
      objType = 'timetrial';
    } else {
      label = 'ENDLESS RIDE';
      value = formatDistance(d.distance);
      const next = (Math.floor(d.distance / 1000) + 1) * 1000;
      sub = `Next milestone ${formatInt(next)} m`;
      ratio = (d.distance % 1000) / 1000;
      objType = 'endless';
    }
    const objKey = `${objType}|${label}|${value}|${sub}|${danger}`;
    if (objKey !== L.objKey) {
      L.objKey = objKey;
      el.objLabel.textContent = label;
      el.objValue.textContent = value;
      el.objSub.textContent = sub;
      el.objective.dataset.mode = objType;
      el.objective.classList.toggle('is-danger', danger);
    }
    const r = Math.round(clamp01(ratio) * 250) / 250;
    if (r !== L.objRatio) {
      L.objRatio = r;
      el.objFill.style.transform = `scaleX(${r})`;
    }
  }

  // =========================================================================
  // Popups, toasts, flashes

  popup({ title, sub, tone = 'overtake' }) {
    const container = this.el.popups;
    const node = document.createElement('div');
    node.className = `hud-popup tone-${tone}`;
    node.innerHTML = `<span class="hud-popup-title">${title}</span>${sub ? `<span class="hud-popup-sub">${sub}</span>` : ''}`;
    while (container.children.length >= 4) container.removeChild(container.firstChild);
    container.appendChild(node);
    setTimeout(() => {
      if (node.parentNode === container) container.removeChild(node);
    }, 1700);
  }

  toast(message, tone = 'info') {
    if (!this.toastWrap) return;
    const node = document.createElement('div');
    node.className = `toast tone-${tone}`;
    node.textContent = message;
    this.toastWrap.appendChild(node);
    setTimeout(() => {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 2800);
  }

  flash(type) {
    const el = this.fxFlash;
    el.className = '';
    void el.offsetWidth;
    el.classList.add(`flash-${type}`);
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => {
      el.className = '';
    }, 450);
  }

  clearFlash() {
    clearTimeout(this.flashTimer);
    this.fxFlash.className = '';
  }

  shakeKick(strength = 1) {
    const hud = this.el.hud;
    hud.style.setProperty('--kick', String(Math.min(2.4, strength)));
    hud.classList.remove('is-kick');
    void hud.offsetWidth;
    hud.classList.add('is-kick');
  }

  // =========================================================================
  // Game over

  showGameOver(r) {
    const m = r.mission;
    let kicker;
    let title;
    let sub;
    let outcomeClass;

    if (r.mode === 'career' && m) {
      if (r.outcome === 'complete') {
        kicker = `MISSION ${m.id} COMPLETE`;
        title = m.id === MISSIONS.length ? 'HIGHWAY LEGEND' : 'OBJECTIVE CLEARED';
        sub = r.nextMissionId
          ? `Mission ${r.nextMissionId} unlocked — keep the streak going.`
          : 'You conquered every career mission. The highway is yours.';
        outcomeClass = 'complete';
      } else if (r.outcome === 'timeout') {
        kicker = `MISSION ${m.id} FAILED`;
        title = "TIME'S UP";
        sub = `The clock ran out on “${m.title}”. Your run cash is still banked — give it another go.`;
        outcomeClass = 'timeout';
      } else {
        kicker = `MISSION ${m.id} FAILED`;
        title = 'CRASHED';
        sub = `“${m.title}” ended in a collision. Shake it off — your run cash is banked.`;
        outcomeClass = 'crash';
      }
    } else if (r.mode === 'timetrial') {
      if (r.outcome === 'crash') {
        kicker = 'TIME TRIAL OVER';
        title = 'CRASHED';
        sub = 'The run ended early — your cash is banked.';
        outcomeClass = 'crash';
      } else {
        kicker = 'TIME TRIAL COMPLETE';
        title = "TIME'S UP";
        sub = 'Sixty seconds on the clock. Beat your best score to climb the ranks.';
        outcomeClass = 'complete';
      }
    } else {
      kicker = 'RUN ENDED';
      title = 'CRASHED';
      sub = `You rode ${formatDistance(r.distance)} and threaded past ${formatInt(r.overtakes)} vehicles.`;
      outcomeClass = 'crash';
    }

    this.el.goKicker.textContent = kicker;
    this.el.goTitle.textContent = title;
    this.el.goSub.textContent = sub;
    this.el.gameCard.dataset.outcome = outcomeClass;

    const items = [
      ['SCORE', formatInt(r.score)],
      ['DISTANCE', formatDistance(r.distance)],
      ['TOP SPEED', `${Math.round(r.topSpeedKmh)} km/h`],
      ['OVERTAKES', formatInt(r.overtakes)],
      ['NEAR MISSES', formatInt(r.nearMisses)],
      r.mission ? ['OBJECTIVE', missionValueText(r.missionProgress)] : ['BEST COMBO', `x${r.bestCombo}`],
    ];
    this.el.goStats.innerHTML = items
      .map(([label, value]) => `<div class="result-tile"><span class="result-value">${value}</span><span class="result-label">${label}</span></div>`)
      .join('');

    let html = '';
    if (r.newBest) {
      html += `<div class="newbest-badge">${icon('spark')} NEW BEST ${r.bestKey === 'distance' ? 'DISTANCE' : 'SCORE'}</div>`;
    }
    html += `<div class="reward-line"><span>Run cash</span><strong>+${formatMoney(r.cashEarned)}</strong></div>`;
    if (r.mission) {
      const label =
        r.reward > 0
          ? `Mission ${r.mission.id} reward`
          : r.completed && r.alreadyCompleted
            ? 'Mission reward (already claimed)'
            : 'Mission reward';
      html += `<div class="reward-line ${r.reward > 0 ? 'is-highlight' : ''}"><span>${label}</span><strong>${r.reward > 0 ? '+' + formatMoney(r.reward) : '$0'}</strong></div>`;
    }
    html += `<div class="reward-line reward-total"><span>Banked to wallet</span><strong>+${formatMoney(r.totalBanked)}</strong></div>`;
    this.el.goReward.innerHTML = html;

    const showNext = r.mode === 'career' && r.outcome === 'complete' && !!r.nextMissionId;
    this.el.goNext.classList.toggle('is-hidden', !showNext);
    if (showNext) this.el.goNext.dataset.next = String(r.nextMissionId);
    this.el.goNext.classList.toggle('btn-primary', showNext);
    this.el.goRetry.classList.toggle('btn-primary', !showNext);
  }
}
