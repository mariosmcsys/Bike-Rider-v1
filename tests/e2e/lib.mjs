// Shared helpers for the Apex Rider e2e suite (Playwright + local Chrome).

import fs from 'node:fs';
import path from 'node:path';

export const URL = process.env.APP_URL || 'http://127.0.0.1:5173/';
export const EXE = fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
export const SHOTS = path.resolve('tests/shots/e2e');
fs.mkdirSync(SHOTS, { recursive: true });

export const SAVE_KEY = 'apex_rider_save_v1';
export const DEFAULTS = {
  version: 1,
  money: 0,
  selectedBike: 'corsa150',
  ownedBikes: ['corsa150'],
  upgrades: {},
  missions: { completed: [] },
  best: { endless: { score: 0, distance: 0 }, timetrial: { score: 0, distance: 0 } },
  stats: { runs: 0, totalDistance: 0, totalOvertakes: 0, crashes: 0, bestCombo: 0 },
  settings: { master: 0.8, music: 0.4, sfx: 0.85, quality: 'auto', shake: true, touch: 'auto' },
  tutorialSeen: false,
};

// ------------------------------------------------------------------ check framework

let passed = 0;
let failed = 0;
const failures = [];
let currentSection = '';

export function section(title) {
  currentSection = title;
  console.log(`\n=== ${title} ===`);
}

export function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    let msg = '';
    if (detail !== '' && detail !== undefined && detail !== null) {
      msg = typeof detail === 'string' ? detail : JSON.stringify(detail);
      if (msg.length > 600) msg = msg.slice(0, 600) + '…';
    }
    failures.push(`[${currentSection}] ${name}${msg ? ' — ' + msg : ''}`);
    console.log(`  FAIL  ${name}${msg ? ' — ' + msg : ''}`);
  }
}

export function summary() {
  console.log(`\n==================================================`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) {
    console.log('\nFailures:');
    for (const f of failures) console.log('  - ' + f);
  }
  return { passed, failed, failures };
}

// ------------------------------------------------------------------ formatting (mirrors src/core/Utils.js)

export const fmtInt = (n) => Math.floor(n).toLocaleString('en-US');
export const fmtMoney = (n) => '$' + Math.max(0, Math.floor(n)).toLocaleString('en-US');
export function fmtDistance(m) {
  if (m >= 1000) return (m / 1000).toFixed(2) + ' km';
  return Math.floor(m) + ' m';
}
export const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ------------------------------------------------------------------ page helpers

/** Runs before any page script: records HUD popups and toasts as they are added to the DOM. */
function initRecorder() {
  window.__rec = { popups: [], toasts: [] };
  const grab = (el) => {
    if (el.classList.contains('hud-popup')) {
      window.__rec.popups.push({
        title: el.querySelector('.hud-popup-title')?.textContent || '',
        sub: el.querySelector('.hud-popup-sub')?.textContent || '',
        cls: el.className,
      });
    } else if (el.classList.contains('toast')) {
      window.__rec.toasts.push({ text: el.textContent || '', cls: el.className });
    }
  };
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (!(n instanceof Element)) continue;
        if (n.classList.contains('hud-popup') || n.classList.contains('toast')) grab(n);
        n.querySelectorAll?.('.hud-popup, .toast').forEach(grab);
      }
    }
  });
  // addInitScript runs before <html> exists, so observe the document itself.
  obs.observe(document, { childList: true, subtree: true });
}

export async function newTestPage(ctx) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => errs.push(`[pageerror] ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errs.push(`[http ${r.status()}] ${r.url()}`);
  });
  page.on('requestfailed', (r) => errs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  await page.addInitScript(initRecorder);
  return { page, errs };
}

export async function boot(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__game && window.__game.booted && window.__game.state === 'menu', null, { timeout: 30000 });
  await page.waitForTimeout(700); // loader fade + menu fade-in
}

export const waitRun = (page) =>
  page.waitForFunction(() => window.__game.state === 'run' && window.__game.screen === 'run', null, { timeout: 12000 });
export const waitMenu = (page) =>
  page.waitForFunction(() => window.__game.state === 'menu' && window.__game.screen === 'menu', null, { timeout: 12000 });
export const waitPaused = (page) =>
  page.waitForFunction(() => window.__game.state === 'paused' && window.__game.screen === 'pause', null, { timeout: 6000 });
export const waitScreen = (page, name) =>
  page.waitForFunction((n) => window.__game.screen === n, name, { timeout: 6000 });
export const waitGameover = (page, timeout = 9000) =>
  page.waitForFunction(() => window.__game.state === 'gameover' && window.__game.screen === 'gameover', null, { timeout });

/** Clear all traffic and stop the spawner for the current page session. */
export const isolateTraffic = (page) =>
  page.evaluate(() => {
    const t = window.__game.traffic;
    t.clear();
    t._trySpawnOwn = () => false;
    t._trySpawnOncoming = () => false;
  });

export const spawnVehicle = (page, opts) =>
  page.evaluate((o) => {
    const g = window.__game;
    const r = g.run;
    const kmh = o.rel ? r.v * 3.6 : o.kmh ?? 0;
    const v = g.traffic._spawn(o.dir ?? 1, o.lane ?? 2, o.z ?? -6, o.type ?? 'sedan', kmh);
    if (o.follow) {
      v.x = r.x;
      v.group.position.x = r.x;
    } else if (o.x != null) {
      v.x = o.x;
      v.group.position.x = o.x;
    }
    return { x: v.x, z: v.z, speed: v.speed, halfW: v.halfW, halfL: v.halfL, type: v.type };
  }, opts);

export const runSnap = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const r = g.run;
    if (!r) return null;
    return {
      state: g.state,
      screen: g.screen,
      mode: r.mode,
      mission: r.mission ? r.mission.id : null,
      x: r.x,
      v: r.v,
      vx: r.vx,
      lean: r.lean,
      elapsed: r.elapsed,
      distance: r.distance,
      score: r.score,
      cash: r.cash,
      combo: r.combo,
      comboTimer: r.comboTimer,
      bestCombo: r.bestCombo,
      ot: r.overtakes,
      nm: r.nearMisses,
      cc: r.closeCalls,
      cr: r.closeRides,
      timeLeft: r.timeLeft,
      finished: r.finished,
      crashed: r.crashed,
      camRoll: g.camRig.rotation.z,
      fov: g.cam.fov,
    };
  });

export const readGame = (page) =>
  page.evaluate((key) => {
    const g = window.__game;
    return {
      results: g.lastResults ? JSON.parse(JSON.stringify(g.lastResults)) : null,
      save: JSON.parse(JSON.stringify(g.save)),
      ls: JSON.parse(localStorage.getItem(key) || 'null'),
      money: g.save.money,
      state: g.state,
      screen: g.screen,
    };
  }, SAVE_KEY);

export const getRec = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__rec)));

export const menuInfo = (page) =>
  page.evaluate(() => ({
    money: [...document.querySelectorAll('#screen-menu [data-bind="money"]')].map((n) => n.textContent),
    bikeName: document.getElementById('menu-bike-name').textContent,
    careerSub: document.getElementById('menu-career-sub').textContent,
    endlessSub: document.getElementById('menu-endless-sub').textContent,
    trialSub: document.getElementById('menu-timetrial-sub').textContent,
    bestScore: document.getElementById('menu-best-score').textContent,
    bestDist: document.getElementById('menu-best-distance').textContent,
    attract: window.__game.attractActive,
    state: window.__game.state,
    screen: window.__game.screen,
  }));

export const gameoverInfo = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const visible = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
    const card = q('#screen-gameover .gameover-card');
    const next = q('#gameover-next');
    const retry = q('#gameover-retry');
    return {
      active: q('#screen-gameover').classList.contains('is-active'),
      outcome: card.dataset.outcome,
      kicker: q('#gameover-kicker').textContent,
      title: q('#gameover-title').textContent,
      sub: q('#gameover-sub').textContent,
      tiles: [...document.querySelectorAll('#gameover-stats .result-tile')].map((t) => ({
        value: t.querySelector('.result-value').textContent,
        label: t.querySelector('.result-label').textContent,
      })),
      rewards: [...document.querySelectorAll('#gameover-reward .reward-line')].map((l) => ({
        label: l.querySelector('span').textContent,
        value: l.querySelector('strong').textContent,
        highlight: l.classList.contains('is-highlight'),
        total: l.classList.contains('reward-total'),
      })),
      newBest: q('#gameover-reward .newbest-badge')?.textContent.trim() || null,
      next: { visible: visible(next), hiddenClass: next.classList.contains('is-hidden'), next: next.dataset.next || null, primary: next.classList.contains('btn-primary') },
      retry: { visible: visible(retry), primary: retry.classList.contains('btn-primary') },
      garageVisible: visible(q('#gameover-garage')),
      menuVisible: visible(q('#gameover-menu')),
      hudHidden: q('#hud').classList.contains('is-hidden'),
    };
  });

export const toastInfo = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#toast-wrap .toast')].map((t) => ({ text: t.textContent, cls: t.className }))
  );

// ------------------------------------------------------------------ geometry helpers

/** Round a rect to plain numbers; null when the element is missing or display:none. */
export const rectOf = (page, selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const b = el.getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height, display: cs.display };
  }, selector);

export const overlaps = (a, b) => !!a && !!b && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
export const insideViewport = (r, w, h) => !!r && r.left >= -1 && r.top >= -1 && r.right <= w + 1 && r.bottom <= h + 1;

export const layoutInfo = (page) =>
  page.evaluate(() => ({
    iw: window.innerWidth,
    ih: window.innerHeight,
    scrollW: document.documentElement.scrollWidth,
    bodyScrollW: document.body.scrollWidth,
    scrollH: document.documentElement.scrollHeight,
  }));

export const noHOverflow = (li) => li.scrollW <= li.iw + 1 && li.bodyScrollW <= li.iw + 1;

export async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

export function reportErrors(label, errs) {
  check(`${label}: no console errors, warnings or failed requests`, errs.length === 0, errs.join(' | '));
}
