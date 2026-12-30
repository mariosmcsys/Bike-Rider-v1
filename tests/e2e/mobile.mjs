// Mobile e2e coverage (390x844, touch). Run via tests/e2e.mjs.

import {
  SAVE_KEY,
  check, section, newTestPage, boot, shot,
  waitRun, waitMenu, waitPaused, waitScreen, waitGameover,
  isolateTraffic, spawnVehicle, runSnap, readGame, getRec, menuInfo, gameoverInfo,
  rectOf, overlaps, insideViewport, noHOverflow, layoutInfo, fmtMoney, near, reportErrors,
} from './lib.mjs';

const W = 390;
const H = 844;

const touchState = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const r = g.run;
    return {
      pressed: [...document.querySelectorAll('.touch-btn.is-pressed')].map((n) => n.dataset.touch).sort(),
      steer: g.input.steer,
      throttle: g.input.throttle,
      brake: g.input.brake,
      touch: Object.fromEntries(Object.entries(g.input.touch).map(([k, s]) => [k, s.size])),
      v: r ? r.v : null,
      x: r ? r.x : null,
      vx: r ? r.vx : null,
      mode: document.getElementById('hud-throttle').dataset.mode,
      modeText: document.getElementById('hud-throttle').textContent,
    };
  });

const rectsOf = (page, selectors) =>
  page.evaluate((sels) => {
    const out = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) { out[s] = null; continue; }
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') { out[s] = null; continue; }
      const b = el.getBoundingClientRect();
      out[s] = { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height, display: cs.display };
    }
    return out;
  }, selectors);

export async function runMobile(browser) {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const { page, errs } = await newTestPage(ctx);

  // ---------------------------------------------------------------- 1. Boot & menu
  section('Mobile 1 · Boot, touch detection, menu layout');
  await boot(page);
  const info0 = await page.evaluate(() => {
    const g = window.__game;
    const vis = (s) => { const el = document.querySelector(s); return el ? getComputedStyle(el).display !== 'none' : false; };
    return {
      state: g.state, screen: g.screen, touchOn: document.body.classList.contains('touch-on'),
      coarse: matchMedia('(pointer: coarse)').matches, touchPts: navigator.maxTouchPoints,
      quality: g.resolvedQuality, preset: g.qualityPreset, shadows: g.env.shadowsEnabled,
      footDesktop: vis('.menu-foot.hint-desktop'), footTouch: vis('.menu-foot.hint-touch'),
      loaderActive: document.getElementById('screen-loading').classList.contains('is-active'),
    };
  });
  check('boots to menu with touch controls auto-enabled', info0.state === 'menu' && info0.screen === 'menu' && info0.touchOn === true && info0.coarse === true, info0);
  check('mobile auto quality resolves to low or medium (never high)', ['low', 'medium'].includes(info0.quality) && info0.quality !== 'high', { quality: info0.quality, preset: info0.preset, shadows: info0.shadows });
  check('loading screen finished, menu footer shows touch hint', !info0.loaderActive && info0.footTouch === true && info0.footDesktop === false, info0);

  const l0 = await layoutInfo(page);
  check('menu has no horizontal overflow', noHOverflow(l0) && l0.ih === H, l0);

  const menuRects = await rectsOf(page, ['#menu-career', '#menu-endless', '#menu-timetrial', '#menu-garage', '#menu-settings', '#menu-bike-chip', '.menu-record', '.menu-right .money-chip', '.menu-foot.hint-touch']);
  console.log('  menu rects:', JSON.stringify(menuRects));
  check(
    'menu buttons + bike chip inside viewport, touch-friendly (>= 44 px)',
    ['#menu-career', '#menu-endless', '#menu-timetrial', '#menu-garage', '#menu-settings', '#menu-bike-chip'].every((s) => insideViewport(menuRects[s], W, H) && menuRects[s].height >= 44),
    menuRects
  );
  check('top bar (money + bike chip) fits without overlapping, touch hint visible', insideViewport(menuRects['.menu-right .money-chip'], W, H) && menuRects['.menu-right .money-chip'].right <= menuRects['#menu-bike-chip'].left && menuRects['.menu-right .money-chip'].top >= 0 && insideViewport(menuRects['.menu-foot.hint-touch'], W, H) && menuRects['.menu-record'] === null, { money: menuRects['.menu-right .money-chip'], bike: menuRects['#menu-bike-chip'], foot: menuRects['.menu-foot.hint-touch'], record: menuRects['.menu-record'] });
  const menuMi = await menuInfo(page);
  check('fresh save on mobile', menuMi.money.join() === '$0' && menuMi.bikeName === 'Suzuki GSX-R 600' && menuMi.bestScore === '0' && menuMi.bestDist === '0 m', menuMi);
  await shot(page, 'mobile-01-menu');

  // ---------------------------------------------------------------- 2. Missions
  section('Mobile 2 · Missions screen');
  await page.tap('#menu-career');
  await waitScreen(page, 'missions');
  await page.waitForTimeout(420);
  const missions = await page.evaluate(() => ({
    active: document.getElementById('screen-missions').classList.contains('is-active'),
    cards: document.querySelectorAll('#missions-grid .mission-card').length,
    progress: document.getElementById('missions-progress-text').textContent,
    playable: document.querySelectorAll('#missions-grid .btn-mission[data-mission-play]').length,
    locked: document.querySelectorAll('#missions-grid .mission-card.is-locked').length,
    scrollW: document.getElementById('screen-missions').scrollWidth,
    clientW: document.getElementById('screen-missions').clientWidth,
  }));
  const backM = await rectOf(page, '#screen-missions [data-action="back-to-menu"]');
  const lM = await layoutInfo(page);
  check('missions screen shows 12 cards, 1 playable + 11 locked', missions.active && missions.cards === 12 && missions.playable === 1 && missions.locked === 11 && missions.progress === '0 / 12 completed', missions);
  check('missions back button inside viewport, no horizontal overflow', insideViewport(backM, W, H) && backM.height >= 36 && noHOverflow(lM) && missions.scrollW <= missions.clientW + 1, { backM, lM, sw: missions.scrollW });
  await shot(page, 'mobile-02-missions');
  await page.tap('#screen-missions [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(400);

  // ---------------------------------------------------------------- 3. Garage (stacked)
  section('Mobile 3 · Garage stacked layout + 3D stage');
  await page.tap('#menu-garage');
  await waitScreen(page, 'garage');
  await page.waitForTimeout(820);
  const gr = await page.evaluate(() => {
    const g = window.__game;
    const rect = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
    const sc = document.getElementById('screen-garage');
    return {
      active: sc.classList.contains('is-active'),
      head: rect('.garage-head'), stage: rect('#garage-stage'), bikes: rect('#garage-bike-list'), card: rect('.stage-card'), upgrades: rect('.garage-upgrades'),
      camAspect: g.garage.camera.aspect, camFov: g.garage.camera.fov, yaw: g.garage.yaw,
      rendered: g.garageRendered, bikeCount: document.querySelectorAll('.bike-item').length,
      scrollH: sc.scrollHeight, clientH: sc.clientHeight, scrollW: sc.scrollWidth, clientW: sc.clientWidth,
      ordered: g.garage.order || null,
    };
  });
  console.log('  garage rects:', JSON.stringify({ head: gr.head, stage: gr.stage, bikes: gr.bikes, card: gr.card, upgrades: gr.upgrades }));
  check('garage opens with rendered 3D stage', gr.active && gr.rendered === true && gr.bikeCount === 6 && gr.scrollH > gr.clientH + 100, { active: gr.active, rendered: gr.rendered, bikeCount: gr.bikeCount, scrollH: gr.scrollH });
  check('garage is stacked on mobile (stage → bike list → card → upgrades)', gr.stage.top >= gr.head.bottom - 1 && gr.bikes.top >= gr.stage.bottom - 1 && gr.card.top >= gr.bikes.bottom - 1 && gr.upgrades.top >= gr.card.bottom - 1, { head: gr.head, stage: gr.stage, bikes: gr.bikes, card: gr.card, upgrades: gr.upgrades });
  check('3D stage sized for portrait screen (w ≥ 340, h 200–340)', gr.stage.width >= 340 && gr.stage.height >= 200 && gr.stage.height <= 340 && gr.stage.left >= 0 && gr.stage.right <= W, gr.stage);
  check('bike selector row stays compact (≤ 90 px tall)', gr.bikes.height <= 90 && gr.bikes.width >= 320, gr.bikes);
  check('garage camera adapted to landscape-ish stage viewport', gr.camAspect > 1 && gr.camFov > 20 && gr.camFov < 45, { aspect: gr.camAspect, fov: gr.camFov });
  check('garage screen has no horizontal overflow', gr.scrollW <= gr.clientW + 1, { sw: gr.scrollW, cw: gr.clientW });
  await shot(page, 'mobile-03-garage');
  await page.tap('#screen-garage [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(400);

  // ---------------------------------------------------------------- 4. Settings
  section('Mobile 4 · Settings screen');
  await page.tap('#menu-settings');
  await waitScreen(page, 'settings');
  await page.waitForTimeout(420);
  const setM = await page.evaluate(() => {
    const sc = document.getElementById('screen-settings');
    const panels = [...document.querySelectorAll('#screen-settings .settings-panel')].map((p) => { const b = p.getBoundingClientRect(); return { left: b.left, right: b.right, width: b.width, top: b.top, bottom: b.bottom }; });
    return { active: sc.classList.contains('is-active'), panels, scrollW: sc.scrollWidth, clientW: sc.clientWidth, scrollH: sc.scrollHeight, clientH: sc.clientHeight };
  });
  const backS = await rectOf(page, '#screen-settings [data-action="back-to-menu"]');
  const lS = await layoutInfo(page);
  check('settings screen opens with two panels stacked within width', setM.active && setM.panels.length === 2 && setM.panels.every((p) => p.left >= -0.5 && p.right <= W + 0.5 && p.width >= 340), setM);
  check('settings back button inside viewport, no horizontal overflow', insideViewport(backS, W, H) && backS.height >= 36 && noHOverflow(lS) && setM.scrollW <= setM.clientW + 1, { backS, lS, sw: setM.scrollW });
  await shot(page, 'mobile-04-settings');
  await page.tap('#screen-settings [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(400);

  // ---------------------------------------------------------------- 5. Endless run HUD + touch controls
  section('Mobile 5 · Endless run: touch HUD layout, tutorial hint, safe-area');
  await page.tap('#menu-endless');
  await waitRun(page);
  await page.waitForTimeout(260);
  const runD = await page.evaluate(() => {
    const g = window.__game;
    const hint = document.getElementById('hud-hint');
    const vis = (s) => { const el = document.querySelector(s); return el ? getComputedStyle(el).display !== 'none' : false; };
    const rect = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
    return {
      tcDisplay: getComputedStyle(document.getElementById('touch-controls')).display,
      tcPointer: getComputedStyle(document.getElementById('touch-controls')).pointerEvents,
      hintHidden: hint.classList.contains('is-hidden'),
      hintTouch: vis('#hud-hint .hint-touch'), hintDesktop: vis('#hud-hint .hint-desktop'),
      hintText: hint.textContent.replace(/\s+/g, ' ').trim(),
      tutorialSeen: g.save.tutorialSeen, tutorial: g.tutorial,
      rects: {
        speedo: rect('#speedo'), objective: rect('#hud-objective'), pause: rect('#btn-pause'), stats: rect('.hud-stats'),
        hint: rect('#hud-hint'), touch: rect('#touch-controls'),
        left: rect('[data-touch="left"]'), right: rect('[data-touch="right"]'), brake: rect('[data-touch="brake"]'), gas: rect('[data-touch="gas"]'),
      },
      buttons: [...document.querySelectorAll('.touch-btn')].map((b) => ({ key: b.dataset.touch, label: b.getAttribute('aria-label'), pressed: b.classList.contains('is-pressed') })),
    };
  });
  const rr = runD.rects;
  console.log('  run rects:', JSON.stringify(rr));
  check('touch controls shown as flex overlay with 4 labelled buttons', runD.tcDisplay === 'flex' && runD.buttons.map((b) => b.key).join() === 'left,right,brake,gas' && runD.buttons.every((b) => b.label), runD.buttons);
  check('touch targets are large (>= 60 x 60) and inside the viewport', ['left', 'right', 'brake', 'gas'].every((k) => insideViewport(rr[k], W, H) && rr[k].width >= 60 && rr[k].height >= 60), { left: rr.left, right: rr.right, brake: rr.brake, gas: rr.gas });
  check('tutorial hint shown on touch (GAS hint, desktop variant hidden)', !runD.hintHidden && runD.hintTouch && !runD.hintDesktop && /GAS/.test(runD.hintText) && runD.tutorialSeen === true && runD.tutorial === true, { hintHidden: runD.hintHidden, hintTouch: runD.hintTouch, hintDesktop: runD.hintDesktop, hintText: runD.hintText });
  check('HUD widgets inside viewport', ['speedo', 'objective', 'pause', 'stats', 'hint'].every((k) => insideViewport(rr[k], W, H)), { speedo: rr.speedo, objective: rr.objective, pause: rr.pause, stats: rr.stats, hint: rr.hint });
  const hudKeys = ['speedo', 'objective', 'pause', 'stats'];
  const hudOverlaps = [];
  for (let i = 0; i < hudKeys.length; i++) for (let j = i + 1; j < hudKeys.length; j++) if (overlaps(rr[hudKeys[i]], rr[hudKeys[j]])) hudOverlaps.push([hudKeys[i], hudKeys[j]]);
  check('HUD widgets never overlap each other', hudOverlaps.length === 0, hudOverlaps);
  check('tutorial hint sits above the touch controls', rr.hint.bottom <= rr.touch.top + 0.5 && rr.stats.bottom <= rr.touch.top + 0.5, { hintBottom: rr.hint.bottom, statsBottom: rr.stats.bottom, touchTop: rr.touch.top });
  check('touch controls occupy the bottom strip of the screen', rr.touch.left <= 0.5 && rr.touch.right >= W - 0.5 && rr.touch.bottom >= H - 0.5 && rr.touch.top >= 660, rr.touch);
  await shot(page, 'mobile-05-run');

  // Isolate traffic for deterministic input checks.
  await isolateTraffic(page);
  await page.waitForTimeout(150);
  const cdp = await ctx.newCDPSession(page);
  const pts = {};
  for (const k of ['gas', 'brake', 'left', 'right']) {
    const b = await page.locator(`[data-touch="${k}"]`).boundingBox();
    pts[k] = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  }
  const tStart = (keys) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: keys.map((k, i) => ({ x: pts[k].x, y: pts[k].y, id: 100 + i })) });
  const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  // --- GAS hold
  section('Mobile 6 · Touch controls: gas, brake, steer, multi-touch');
  const g0 = await touchState(page);
  await tStart(['gas']);
  await page.waitForTimeout(260);
  const gMid = await touchState(page);
  await page.waitForTimeout(1240);
  const gHold = await touchState(page);
  await tEnd();
  await page.waitForTimeout(140);
  const gRel = await touchState(page);
  await page.waitForTimeout(560);
  const gAfter = await touchState(page);
  check('holding GAS highlights the button and enters FULL THROTTLE', gMid.pressed.join() === 'gas' && gMid.throttle === true && gMid.touch.gas === 1 && gMid.mode === 'throttle' && gMid.modeText === 'FULL THROTTLE', gMid);
  check('GAS accelerates the bike', gHold.v > g0.v + 6 && gHold.mode === 'throttle', { v0: g0.v, vHold: gHold.v });
  check('releasing GAS clears the press, returns to CRUISE and slows toward cruise speed', gRel.pressed.length === 0 && gRel.throttle === false && gRel.touch.gas === 0 && gRel.modeText === 'CRUISE' && gAfter.v < gHold.v - 0.4, { gRel, vHold: gHold.v, vAfter: gAfter.v });

  // --- BRAKE hold
  const b0 = await touchState(page);
  await tStart(['brake']);
  await page.waitForTimeout(540);
  const bHold = await touchState(page);
  await tEnd();
  await page.waitForTimeout(160);
  const bRel = await touchState(page);
  check('holding BRAKE highlights the button, shows BRAKING and slows sharply', bHold.pressed.join() === 'brake' && bHold.brake === true && bHold.touch.brake === 1 && bHold.mode === 'brake' && bHold.modeText === 'BRAKING' && bHold.v < b0.v - 4, { b0: b0.v, bHold });
  check('releasing BRAKE clears the press and returns to CRUISE', bRel.pressed.length === 0 && bRel.brake === false && bRel.touch.brake === 0 && bRel.modeText === 'CRUISE', bRel);

  // --- Right steer
  await page.evaluate(() => { const r = window.__game.run; r.x = 0.2; r.vx = 0; r.lean = 0; });
  const r0 = await touchState(page);
  await tStart(['right']);
  await page.waitForTimeout(460);
  const rHold = await touchState(page);
  await tEnd();
  await page.waitForTimeout(220);
  const rRel = await touchState(page);
  check('holding → steers right (x and vx increase)', rHold.pressed.join() === 'right' && rHold.steer === 1 && rHold.touch.right === 1 && rHold.x > r0.x + 0.3 && rHold.vx > 3, { x0: r0.x, rHold });
  check('releasing → stops steering', rRel.pressed.length === 0 && rRel.steer === 0 && rRel.touch.right === 0, rRel);

  // --- Left steer
  await page.evaluate(() => { const r = window.__game.run; r.x = 3.4; r.vx = 0; r.lean = 0; });
  const l0r = await touchState(page);
  await tStart(['left']);
  await page.waitForTimeout(460);
  const lHold = await touchState(page);
  await tEnd();
  await page.waitForTimeout(220);
  const lRel = await touchState(page);
  check('holding ← steers left (x and vx decrease)', lHold.pressed.join() === 'left' && lHold.steer === -1 && lHold.touch.left === 1 && lHold.x < l0r.x - 0.3 && lHold.vx < -3, { x0: l0r.x, lHold });
  check('releasing ← stops steering', lRel.pressed.length === 0 && lRel.steer === 0 && lRel.touch.left === 0, lRel);

  // --- Multi-touch: gas + right
  await page.evaluate(() => { const r = window.__game.run; r.x = 0.4; r.vx = 0; r.v = 20; r.lean = 0; });
  const m0 = await touchState(page);
  await tStart(['gas', 'right']);
  await page.waitForTimeout(520);
  const mHold = await touchState(page);
  await tEnd();
  await page.waitForTimeout(240);
  const mRel = await touchState(page);
  check('multi-touch GAS + → presses both buttons at once', mHold.pressed.join() === 'gas,right' && mHold.touch.gas === 1 && mHold.touch.right === 1 && mHold.throttle === true && mHold.steer === 1, mHold);
  check('multi-touch accelerates and steers simultaneously', mHold.v > m0.v + 2 && mHold.x > m0.x + 0.25 && mHold.mode === 'throttle', { v0: m0.v, x0: m0.x, mHold });
  check('releasing multi-touch clears every input (no sticky controls)', mRel.pressed.length === 0 && mRel.throttle === false && mRel.steer === 0 && mRel.touch.gas === 0 && mRel.touch.right === 0 && mRel.modeText === 'CRUISE', mRel);
  await page.evaluate(() => { const r = window.__game.run; r.x = 1.8; r.vx = 0; r.lean = 0; });

  // ---------------------------------------------------------------- 7. Combo box placement
  section('Mobile 7 · Combo pass + combo box placement');
  await spawnVehicle(page, { lane: 1, z: -6, kmh: 4, type: 'sedan' });
  await page.waitForFunction(() => window.__game.run.combo >= 2, null, { timeout: 6000 });
  await page.waitForTimeout(280);
  const combo = await page.evaluate(() => {
    const rect = (s) => { const el = document.querySelector(s); const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
    return {
      hidden: document.getElementById('hud-combo').classList.contains('is-hidden'),
      x: document.getElementById('hud-combo-x').textContent,
      combo: rect('#hud-combo'), stats: rect('.hud-stats'), touch: rect('#touch-controls'),
      comboN: window.__game.run.combo, timer: window.__game.run.comboTimer,
    };
  });
  const lC = await layoutInfo(page);
  check('pass bumps combo to x2 and reveals the combo box', !combo.hidden && combo.x === 'x2' && combo.comboN === 2 && combo.timer > 0, combo);
  check('combo box sits below the stats without overlapping (and above touch controls)', combo.combo.top >= combo.stats.bottom - 0.5 && combo.combo.bottom <= combo.touch.top && insideViewport(combo.combo, W, H), { combo: combo.combo, stats: combo.stats, touchTop: combo.touch.top });
  check('no horizontal overflow while riding', noHOverflow(lC), lC);
  const popRec = (await getRec(page)).popups;
  check('OVERTAKE popup recorded on mobile', popRec.some((p) => p.title === 'OVERTAKE' && p.sub === '+$12'), popRec);
  await shot(page, 'mobile-06-run-combo');

  // ---------------------------------------------------------------- 8. Pause modal
  section('Mobile 8 · Pause modal');
  await page.tap('#btn-pause');
  await waitPaused(page);
  await page.waitForTimeout(460);
  const p0 = await runSnap(page);
  const pause = await page.evaluate(() => {
    const card = document.querySelector('#screen-pause .modal-card');
    const cb = card.getBoundingClientRect();
    const btns = [...card.querySelectorAll('.btn')].map((b) => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height }; });
    return {
      active: document.getElementById('screen-pause').classList.contains('is-active'),
      card: { left: cb.left, top: cb.top, right: cb.right, bottom: cb.bottom, height: cb.height, scrollH: card.scrollHeight, clientH: card.clientHeight },
      objective: document.getElementById('pause-objective').textContent,
      btns,
      padHintDisplay: getComputedStyle(document.querySelector('#screen-pause .pause-controls')).display,
      hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
    };
  });
  await page.waitForTimeout(460);
  const p1 = await runSnap(page);
  const lP = await layoutInfo(page);
  check('pause opens with card fully inside the viewport (no scroll needed)', pause.active && pause.card.top >= -0.5 && pause.card.bottom <= H + 0.5 && pause.card.left >= -0.5 && pause.card.right <= W + 0.5 && pause.card.scrollH <= pause.card.clientH + 1, pause.card);
  check('pause objective summarises the run; desktop key hint hidden on touch', pause.objective.startsWith('Endless Ride · ') && pause.objective.includes('Score') && pause.padHintDisplay === 'none', { objective: pause.objective, padHintDisplay: pause.padHintDisplay });
  check('pause buttons are stacked, >= 44 px tall and visible', pause.btns.length === 3 && pause.btns.map((b) => b.text).join('|') === 'RESUME|RESTART RUN|QUIT TO MENU' && pause.btns.every((b) => b.height >= 44 && b.left >= 0 && b.right <= W && b.top >= 0 && b.bottom <= H), pause.btns);
  check('simulation frozen while paused, HUD stays visible', p1.elapsed === p0.elapsed && p1.distance === p0.distance && p1.v === p0.v && pause.hudHidden === false, { e0: p0.elapsed, e1: p1.elapsed });
  check('pause modal has no horizontal overflow', noHOverflow(lP), lP);
  await shot(page, 'mobile-07-pause');

  await page.tap('#screen-pause [data-action="resume"]');
  await waitRun(page);
  await page.waitForTimeout(420);
  const p2 = await runSnap(page);
  check('tapping RESUME continues the run', p2.state === 'run' && p2.elapsed > p1.elapsed + 0.1 && p2.distance > p1.distance + 0.3, { e1: p1.elapsed, e2: p2.elapsed });

  // ---------------------------------------------------------------- 9. Crash -> game over
  section('Mobile 9 · Crash, game over modal, banking, retry, quit');
  await page.evaluate(() => window.__game.traffic.clear());
  await spawnVehicle(page, { follow: true, lane: 2, z: -20, kmh: 0, type: 'truck' });
  await page.waitForFunction(() => window.__game.state === 'crashed', null, { timeout: 8000 });
  const recCrash = await getRec(page);
  check('CRASHED popup shown on mobile', recCrash.popups.some((p) => p.title === 'CRASHED' && p.sub === 'Hit TRUCK'), recCrash.popups);
  await waitGameover(page, 7000);
  await page.waitForTimeout(600);
  const goRun = await runSnap(page);
  const g1 = await readGame(page);
  const res1 = g1.results;
  const gi = await gameoverInfo(page);
  const goLayout = await page.evaluate(() => {
    const card = document.querySelector('#screen-gameover .gameover-card');
    const cb = card.getBoundingClientRect();
    const actions = [...card.querySelectorAll('.gameover-actions .btn')].map((b) => {
      const cs = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      return { id: b.id, hidden: b.classList.contains('is-hidden'), display: cs.display, top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    });
    const tiles = [...card.querySelectorAll('.result-tile')].map((t) => { const r = t.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
    return {
      card: { left: cb.left, top: cb.top, right: cb.right, bottom: cb.bottom, height: cb.height, scrollH: card.scrollHeight, clientH: card.clientHeight },
      actions, tiles,
    };
  });
  const lG = await layoutInfo(page);
  const cash1 = Math.floor(goRun.cash);
  const visActions = goLayout.actions.filter((a) => !a.hidden && a.display !== 'none');
  console.log('  gameover card:', JSON.stringify({ card: goLayout.card, actions: goLayout.actions }));
  check('crash ends the run and banks the cash', res1.outcome === 'crash' && res1.mode === 'endless' && res1.cashEarned === cash1 && cash1 > 0 && g1.save.money === cash1 && g1.ls.money === cash1 && g1.save.stats.crashes === 1 && g1.save.stats.runs === 1, { cash1, money: g1.save.money, res: { outcome: res1.outcome, cash: res1.cashEarned } });
  check('game over modal shows CRASHED with 6 tiles + reward summary', gi.active && gi.title === 'CRASHED' && gi.kicker === 'RUN ENDED' && gi.tiles.length === 6 && gi.rewards.length === 2 && gi.rewards[1].value === '+' + fmtMoney(cash1) && gi.newBest === 'NEW BEST SCORE', { title: gi.title, tiles: gi.tiles.length, rewards: gi.rewards, best: gi.newBest });
  check('game over card fits the viewport without scrolling', goLayout.card.top >= -0.5 && goLayout.card.bottom <= H + 0.5 && goLayout.card.left >= -0.5 && goLayout.card.right <= W + 0.5 && goLayout.card.scrollH <= goLayout.card.clientH + 1, goLayout.card);
  check('game over actions: 3 visible touch-sized buttons (NEXT hidden for endless)', visActions.length === 3 && visActions.map((a) => a.id).join() === 'gameover-retry,gameover-garage,gameover-menu' && goLayout.actions.find((a) => a.id === 'gameover-next').hidden === true && visActions.every((a) => a.height >= 44 && a.left >= 0 && a.right <= W && a.top >= 0 && a.bottom <= H), visActions);
  check('game over has no horizontal overflow', noHOverflow(lG), lG);
  await shot(page, 'mobile-08-gameover');

  // --- Retry -> fresh run
  await page.tap('#gameover-retry');
  await waitRun(page);
  await page.waitForTimeout(220);
  const retry = await runSnap(page);
  const retryDom = await page.evaluate(() => ({ go: document.getElementById('screen-gameover').classList.contains('is-active'), hud: document.getElementById('hud').classList.contains('is-hidden') }));
  check('RETRY starts a fresh run from the game over screen', retry.mode === 'endless' && retry.distance < 10 && retry.elapsed < 0.7 && retry.ot === 0 && !retry.finished && !retryDom.go && !retryDom.hud, { retry, retryDom });

  // --- Pause -> quit to menu
  await page.evaluate(() => { window.__game.traffic.clear(); });
  await page.tap('#btn-pause');
  await waitPaused(page);
  await page.waitForTimeout(440);
  await page.tap('#screen-pause [data-action="quit"]');
  await waitMenu(page);
  await page.waitForTimeout(460);
  const g2 = await readGame(page);
  const mi2 = await menuInfo(page);
  const lEnd = await layoutInfo(page);
  check('QUIT TO MENU banks nothing from the abandoned run', g2.state === 'menu' && g2.save.money === cash1 && g2.ls.money === cash1 && g2.save.stats.runs === 1, { money: g2.save.money, runs: g2.save.stats.runs });
  check('menu shows updated bests after the run', mi2.endlessSub === `Best ${fmtIntSafe(res1.score)} pts · ${distSafe(res1.distance)}` && mi2.bestScore === fmtIntSafe(res1.score) && mi2.bestDist === distSafe(res1.distance) && mi2.trialSub === '60 seconds · chase the high score', { endlessSub: mi2.endlessSub, trialSub: mi2.trialSub, bestScore: mi2.bestScore, bestDist: mi2.bestDist, expectedScore: fmtIntSafe(res1.score) });
  check('menu after riding has no horizontal overflow', noHOverflow(lEnd), lEnd);

  reportErrors('mobile session', errs);
  await ctx.close();
}

function fmtIntSafe(n) {
  return Math.floor(n).toLocaleString('en-US');
}
function distSafe(m) {
  return m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.floor(m) + ' m';
}
