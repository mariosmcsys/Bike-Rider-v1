// Desktop e2e coverage (1440x900, keyboard + mouse). Run via tests/e2e.mjs.

import {
  SAVE_KEY, DEFAULTS,
  check, section, newTestPage, boot, shot,
  waitRun, waitMenu, waitPaused, waitScreen, waitGameover,
  isolateTraffic, spawnVehicle, runSnap, readGame, getRec, menuInfo, gameoverInfo, toastInfo,
  rectOf, insideViewport, fmtInt, fmtMoney, fmtDistance, near, reportErrors,
} from './lib.mjs';

// ---------------------------------------------------------------- page probes

const garageInfo = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const stats = {};
    document.querySelectorAll('#garage-stats .stat').forEach((s) => {
      const val = s.querySelector('.stat-value');
      const em = val.querySelector('em');
      const emText = em ? em.textContent : null;
      const clone = val.cloneNode(true);
      clone.querySelector('em')?.remove();
      stats[s.dataset.stat] = { value: clone.textContent.trim(), boost: emText, boosted: s.classList.contains('is-boosted') };
    });
    const btnS = document.getElementById('garage-select-btn');
    const btnB = document.getElementById('garage-buy-btn');
    const items = {};
    document.querySelectorAll('.bike-item').forEach((it) => {
      items[it.dataset.bike] = {
        selected: it.classList.contains('is-selected'),
        owned: it.classList.contains('is-owned'),
        locked: it.classList.contains('is-locked'),
        active: it.classList.contains('is-active'),
        name: it.querySelector('.bike-item-name')?.textContent,
        sub: it.querySelector('.bike-item-sub')?.textContent,
      };
    });
    return {
      active: document.getElementById('screen-garage').classList.contains('is-active'),
      name: document.getElementById('garage-bike-name').textContent,
      tag: document.getElementById('garage-bike-tag').textContent,
      blurb: document.getElementById('garage-bike-blurb').textContent.slice(0, 40),
      viewId: g.garageBikeId,
      rendered: g.garageRendered,
      stats,
      select: { hidden: btnS.classList.contains('is-hidden'), disabled: btnS.disabled, text: btnS.textContent.trim(), visible: getComputedStyle(btnS).display !== 'none' },
      buy: { hidden: btnB.classList.contains('is-hidden'), disabled: btnB.disabled, text: btnB.textContent.trim(), visible: getComputedStyle(btnB).display !== 'none', cls: btnB.className },
      upgrades: [...document.querySelectorAll('#garage-upgrades .upgrade')].map((u) => {
        const btn = u.querySelector('.btn-upgrade');
        return {
          name: u.querySelector('.upgrade-head strong')?.textContent,
          lvl: u.querySelector('.upgrade-lvl')?.textContent,
          pips: u.querySelectorAll('.upgrade-pips i.on').length,
          locked: u.classList.contains('is-locked'),
          maxed: u.classList.contains('is-maxed'),
          btnText: btn ? btn.textContent.trim() : null,
          btnDisabled: btn ? btn.disabled : null,
          btnType: btn ? btn.dataset.upgrade || null : null,
        };
      }),
      moneyChips: [...document.querySelectorAll('#screen-garage [data-bind="money"]')].map((n) => n.textContent),
      items,
      itemCount: document.querySelectorAll('.bike-item').length,
    };
  });

const missionsInfo = (page) =>
  page.evaluate(() => ({
    active: document.getElementById('screen-missions').classList.contains('is-active'),
    progressText: document.getElementById('missions-progress-text').textContent,
    progressTransform: document.getElementById('missions-progress-fill').style.transform,
    cards: [...document.querySelectorAll('#missions-grid .mission-card')].map((c) => {
      const b = c.querySelector('.btn-mission');
      return {
        id: Number(c.dataset.mission),
        done: c.classList.contains('is-done'),
        locked: c.classList.contains('is-locked'),
        next: c.classList.contains('is-next'),
        type: c.querySelector('.mission-type')?.textContent.trim(),
        title: c.querySelector('.mission-title')?.textContent,
        reward: c.querySelector('.mission-reward')?.textContent.trim(),
        chips: [...c.querySelectorAll('.mission-chip')].map((x) => x.textContent.trim()),
        button: { text: b ? b.textContent.trim() : '', disabled: b ? b.disabled : null, play: b ? b.dataset.missionPlay || null : null },
      };
    }),
    moneyChips: [...document.querySelectorAll('#screen-missions [data-bind="money"]')].map((n) => n.textContent),
  }));

const hudState = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const r = g.run;
    return {
      score: document.getElementById('hud-score').textContent,
      distance: document.getElementById('hud-distance').textContent,
      cash: document.getElementById('hud-cash').textContent,
      speed: document.getElementById('hud-speed').textContent,
      comboHidden: document.getElementById('hud-combo').classList.contains('is-hidden'),
      comboX: document.getElementById('hud-combo-x').textContent,
      runScore: Math.floor(r.score),
      runCash: Math.floor(r.cash),
      runDist: r.distance,
      hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
    };
  });

const getSnaps = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__snap || [])));
const payout = (s0, s1) => {
  const dDist = s1.dist - s0.dist;
  return { cash: s1.cash - s0.cash - 0.1 * dDist, pts: s1.score - s0.score - dDist };
};

// ============================================================================

export async function runDesktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const { page, errs } = await newTestPage(ctx);
  let money = 0;

  // ---------------------------------------------------------------- 1. Boot & menu
  section('Desktop 1 · Boot & main menu');
  await boot(page);
  const bootInfo = await page.evaluate(() => {
    const g = window.__game;
    const loader = document.getElementById('screen-loading');
    return {
      state: g.state,
      screen: g.screen,
      quality: g.resolvedQuality,
      preset: g.qualityPreset,
      shadows: g.env.shadowsEnabled,
      dpr: g.renderer.getPixelRatio(),
      viewW: g.viewW,
      viewH: g.viewH,
      ctxLost: g.renderer.getContext().isContextLost(),
      loaderActive: loader.classList.contains('is-active') && getComputedStyle(loader).visibility !== 'hidden',
      menuActive: document.getElementById('screen-menu').classList.contains('is-active'),
      hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
      touchOn: document.body.classList.contains('touch-on'),
      touchCapable: document.body.classList.contains('has-touch'),
      calls: g.renderer.info.render.calls,
      attract: g.attractActive,
    };
  });
  check('boots to menu state/screen', bootInfo.state === 'menu' && bootInfo.screen === 'menu' && bootInfo.menuActive, bootInfo);
  check('loading screen finished', !bootInfo.loaderActive);
  check('auto quality resolves to high on desktop', bootInfo.quality === 'high' && bootInfo.preset.mapSize === 2048 && bootInfo.shadows === true, bootInfo);
  check('renderer sized to viewport, WebGL context alive', bootInfo.viewW === 1440 && bootInfo.viewH === 900 && !bootInfo.ctxLost && bootInfo.dpr === 1, bootInfo);
  check('desktop has no touch UI', bootInfo.touchOn === false && bootInfo.touchCapable === false, bootInfo);
  check('attract world renders', bootInfo.attract === true && bootInfo.calls > 0, bootInfo);

  const mi0 = await menuInfo(page);
  check('menu money $0 and starter bike', mi0.money.join() === '$0' && mi0.bikeName === 'Suzuki GSX-R 600', mi0);
  check('menu career subtitle', mi0.careerSub === '0 / 12 completed · Next: First Ride', mi0.careerSub);
  check('menu endless subtitle', mi0.endlessSub === 'Free roam · no time limit', mi0.endlessSub);
  check('menu time trial subtitle', mi0.trialSub === '60 seconds · chase the high score', mi0.trialSub);
  check('menu records start at zero', mi0.bestScore === '0' && mi0.bestDist === '0 m', mi0);
  const starterModel = await page.evaluate(() => {
    const b = window.__game.attractBike;
    return {
      loaded: !!b.sharedResources,
      root: b.root.name,
      steer: !!b.steer && b.steer.name === 'Steer',
      frontWheel: !!b.frontWheel && b.frontWheel.name === 'FrontWheel',
      rearWheel: !!b.rearWheel && b.rearWheel.name === 'RearWheel',
    };
  });
  check('starter bike uses imported Suzuki GSX-R 600 model', starterModel.loaded && starterModel.root === 'bike-corsa150' && starterModel.steer && starterModel.frontWheel && starterModel.rearWheel, starterModel);

  const menuRects = {};
  for (const sel of ['#menu-career', '#menu-endless', '#menu-timetrial', '#menu-garage', '#menu-settings', '#menu-bike-chip']) {
    menuRects[sel] = await rectOf(page, sel);
  }
  check(
    'all menu controls visible inside viewport',
    Object.values(menuRects).every((r) => insideViewport(r, 1440, 900) && r.height >= 36),
    menuRects
  );
  check('primary menu buttons are large targets (>= 56px)', ['#menu-career', '#menu-endless', '#menu-timetrial'].every((s) => menuRects[s].height >= 56), menuRects['#menu-career']);
  await shot(page, 'desktop-01-menu');

  // ---------------------------------------------------------------- 2. Navigation & garage browse
  section('Desktop 2 · Missions, garage browse & drag rotate, settings defaults');
  await page.click('#menu-career');
  await waitScreen(page, 'missions');
  await page.waitForTimeout(380);
  const mi1 = await missionsInfo(page);
  check('career screen opens', mi1.active === true && mi1.cards.length === 12, { active: mi1.active, cards: mi1.cards.length });
  check('missions progress 0 / 12', mi1.progressText === '0 / 12 completed' && mi1.progressTransform.includes('scaleX(0)'), { t: mi1.progressText, f: mi1.progressTransform });
  const playable0 = mi1.cards.filter((c) => c.button.play);
  const locked0 = mi1.cards.filter((c) => c.locked && c.button.disabled);
  check('only mission 1 playable, 11 locked', playable0.length === 1 && playable0[0].id === 1 && locked0.length === 11, { playable: playable0.length, locked: locked0.length });
  check('mission 1 marked NEXT UP with START MISSION', mi1.cards[0].next && mi1.cards[0].chips.includes('NEXT UP') && mi1.cards[0].button.text === 'START MISSION', mi1.cards[0]);
  check('mission 2 locked behind mission 1', mi1.cards[1].locked && mi1.cards[1].button.text === 'COMPLETE MISSION 1 FIRST', mi1.cards[1].button);
  check('mission rewards listed', mi1.cards[0].reward === '$250' && mi1.cards[11].reward === '$3,200', [mi1.cards[0].reward, mi1.cards[11].reward]);
  check('mission 8 shows 70s limit chip', mi1.cards[7].chips.includes('70s limit'), mi1.cards[7].chips);
  check('missions header money chip', mi1.moneyChips.join() === '$0', mi1.moneyChips);

  await page.click('#screen-missions [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(360);

  await page.click('#menu-garage');
  await waitScreen(page, 'garage');
  await page.waitForTimeout(750);
  let gi = await garageInfo(page);
  check('garage opens with 6 bikes and 3D stage rendered', gi.active && gi.itemCount === 6 && gi.rendered === true, { active: gi.active, count: gi.itemCount, rendered: gi.rendered });
  check('starter bike owned + selected', gi.name === 'Suzuki GSX-R 600' && gi.tag === 'Supersport Icon' && gi.items.corsa150.selected && gi.items.corsa150.sub === 'RIDING NOW', { name: gi.name, corsa: gi.items.corsa150 });
  check('unowned bikes locked with price', gi.items.viper400.locked === true && gi.items.viper400.sub === '$3,200' && gi.items.legendV4.sub === '$85,000', gi.items.viper400);
  check('SELECTED button disabled, BUY hidden', gi.select.visible && gi.select.disabled && gi.select.text === 'SELECTED' && gi.buy.hidden, gi.select);
  check('owned bike upgrades locked while unowned? no — 3 upgrade buttons enabled', gi.upgrades.length === 3 && gi.upgrades.every((u) => !u.locked && u.btnType && !u.btnDisabled), gi.upgrades);
  check('starter stats panel', gi.stats.speed.value === '158 km/h' && !gi.stats.speed.boosted && Object.keys(gi.stats).length === 4, gi.stats);
  check('garage money chip $0', gi.moneyChips.join() === '$0', gi.moneyChips);

  await page.click('.bike-item[data-bike="viper400"]');
  await page.waitForTimeout(220);
  gi = await garageInfo(page);
  check('viewing Viper 400 shows BUY · $3,200 (short on cash)', gi.name === 'Viper 400' && gi.tag === 'City Predator' && gi.viewId === 'viper400' && gi.buy.visible && gi.buy.text === 'BUY · $3,200' && gi.buy.cls.includes('is-short'), gi.buy);
  check('unowned bike hides SELECT and locks upgrades', gi.select.hidden && gi.upgrades.every((u) => u.locked && u.btnDisabled && u.btnText === 'LOCKED'), gi.upgrades.map((u) => u.btnText));
  check('Viper base stats shown (180 km/h)', gi.stats.speed.value === '180 km/h' && gi.stats.accel.value === '10.8', gi.stats);
  await shot(page, 'desktop-02-garage');

  const stageBox = await page.locator('#garage-stage').boundingBox();
  const cx = stageBox.x + stageBox.width / 2;
  const cy = stageBox.y + stageBox.height / 2;
  const yaw0 = await page.evaluate(() => window.__game.garage.yaw);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 150, cy, { steps: 8 });
  const dragMid = await page.evaluate(() => ({
    dragging: window.__game.garage.dragging,
    cls: document.getElementById('garage-stage').classList.contains('is-dragging'),
  }));
  await page.mouse.up();
  await page.waitForTimeout(60);
  const yaw1 = await page.evaluate(() => window.__game.garage.yaw);
  const dragEnd = await page.evaluate(() => ({
    dragging: window.__game.garage.dragging,
    cls: document.getElementById('garage-stage').classList.contains('is-dragging'),
  }));
  check('dragging the stage rotates the showroom bike', dragMid.dragging && dragMid.cls && yaw1 - yaw0 > 0.9 && yaw1 - yaw0 < 3.4, { delta: yaw1 - yaw0, dragMid });
  check('drag ends cleanly', dragEnd.dragging === false && dragEnd.cls === false, dragEnd);
  await page.mouse.move(cx + 40, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 80, cy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(50);
  const yaw2 = await page.evaluate(() => window.__game.garage.yaw);
  check('dragging left rotates the other way', yaw2 - yaw1 < -0.4, { delta: yaw2 - yaw1 });

  await page.click('#screen-garage [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(400);
  const miBack = await menuInfo(page);
  check('back from garage returns to animated menu with unchanged selection', miBack.screen === 'menu' && miBack.attract === true && miBack.bikeName === 'Suzuki GSX-R 600' && miBack.money.join() === '$0', miBack);

  await page.click('#menu-settings');
  await waitScreen(page, 'settings');
  await page.waitForTimeout(380);
  const set0 = await page.evaluate(() => ({
    active: document.getElementById('screen-settings').classList.contains('is-active'),
    master: document.getElementById('set-master').value,
    outMaster: document.getElementById('out-master').textContent,
    music: document.getElementById('set-music').value,
    outMusic: document.getElementById('out-music').textContent,
    sfx: document.getElementById('set-sfx').value,
    outSfx: document.getElementById('out-sfx').textContent,
    qualityActive: document.querySelector('#set-quality .is-active')?.dataset.quality,
    qualityPressed: [...document.querySelectorAll('#set-quality [data-quality]')].map((b) => [b.dataset.quality, b.getAttribute('aria-pressed')]),
    shake: document.getElementById('set-shake').getAttribute('aria-checked'),
    touchActive: document.querySelector('#set-touch .is-active')?.dataset.touchmode,
    profile: [...document.querySelectorAll('#profile-stats .profile-stat')].map((p) => ({ v: p.querySelector('strong').textContent, l: p.querySelector('span').textContent })),
    resetNote: getComputedStyle(document.getElementById('set-reset-note')).display,
  }));
  check('settings screen opens with default audio sliders', set0.active && set0.master === '80' && set0.outMaster === '80%' && set0.music === '40' && set0.outMusic === '40%' && set0.sfx === '85' && set0.outSfx === '85%', set0);
  check('default quality auto (pressed), shake on, touch auto', set0.qualityActive === 'auto' && set0.shake === 'true' && set0.touchActive === 'auto' && set0.qualityPressed.some(([q, p]) => q === 'auto' && p === 'true'), set0);
  check('profile stats start empty', set0.profile.length === 6 && set0.profile.map((p) => p.v).join('|') === '0|0 m|0|0|0 / 12|x1', set0.profile);
  check('reset note hidden by default', set0.resetNote === 'none', set0.resetNote);
  await page.click('#screen-settings [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(360);

  // ---------------------------------------------------------------- 4. Endless controls, pause, quit
  section('Desktop 3 · Endless first run: tutorial, keyboard controls, pause, restart, quit');
  await page.click('#menu-endless');
  await waitRun(page);
  await page.waitForTimeout(220);
  const first = await page.evaluate(() => {
    const g = window.__game;
    const t = g.traffic;
    const hint = document.getElementById('hud-hint');
    const vis = (el) => getComputedStyle(el).display !== 'none';
    return {
      hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
      hintHiddenClass: hint.classList.contains('is-hidden'),
      hintDisplay: getComputedStyle(hint).display,
      hintDesktop: vis(hint.querySelector('.hint-desktop')),
      hintTouch: vis(hint.querySelector('.hint-touch')),
      hintText: hint.textContent.replace(/\s+/g, ' ').trim(),
      tutorial: g.tutorial,
      tutorialSeen: g.save.tutorialSeen,
      objLabel: document.getElementById('hud-obj-label').textContent,
      objSub: document.getElementById('hud-obj-sub').textContent,
      throttle: document.getElementById('hud-throttle').textContent,
      thrMode: document.getElementById('hud-throttle').dataset.mode,
      own: t.ownCount,
      onc: t.oncomingCount,
      active: t.active.length,
      unsafeLane2: t.active.filter((v) => v.dir === 1 && v.lane === 2 && v.z > -124.5).length,
      comboHidden: document.getElementById('hud-combo').classList.contains('is-hidden'),
      captured: g.input.capture,
    };
  });
  check('run HUD visible with ENDLESS RIDE objective', !first.hudHidden && first.objLabel === 'ENDLESS RIDE' && first.objSub === 'Next milestone 1,000 m' && first.throttle === 'CRUISE' && first.thrMode === 'cruise', first);
  check('tutorial hint shown on first run (desktop variant)', !first.hintHiddenClass && first.hintDisplay !== 'none' && first.hintDesktop === true && first.hintTouch === false && /throttle/i.test(first.hintText) && /Esc/.test(first.hintText), first);
  check('tutorial flag persisted', first.tutorial === true && first.tutorialSeen === true);
  check('traffic seeded with player lane kept clear for 125 m', first.active >= 8 && first.own >= 5 && first.onc >= 3 && first.unsafeLane2 === 0, first);
  check('input captured and combo hidden', first.captured === true && first.comboHidden === true);

  await isolateTraffic(page);
  await page.waitForTimeout(150);
  check('traffic isolated for deterministic tests', (await page.evaluate(() => window.__game.traffic.active.length)) === 0);
  await page.waitForTimeout(350);
  check('no traffic spawns while isolated', (await page.evaluate(() => window.__game.traffic.active.length)) === 0);

  // --- Steering: A (left)
  await page.evaluate(() => { const r = window.__game.run; r.x = 1.8; r.vx = 0; r.lean = 0; });
  await page.waitForTimeout(90);
  const xStart = (await runSnap(page)).x;
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(360);
  const sLeft = await runSnap(page);
  await page.keyboard.up('KeyA');
  await page.waitForTimeout(260);
  const sLeftUp = await runSnap(page);
  check('A steers left (x decreases, negative vx)', sLeft.x < xStart - 0.35 && sLeft.vx < -3 && sLeft.x > -6.45, { xStart, sLeft });
  check('bike leans and camera rolls into a left turn', sLeft.lean > 0.05 && sLeft.camRoll > 0.01, { lean: sLeft.lean, camRoll: sLeft.camRoll });
  check('releasing steer settles lateral speed', sLeftUp.vx > sLeft.vx && Math.abs(sLeftUp.vx) < 2.6 && sLeftUp.x <= sLeft.x + 0.01, { vx: sLeftUp.vx, x: sLeftUp.x });

  // --- Steering: ArrowRight (right)
  const xBeforeRight = sLeftUp.x;
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  const sRight = await runSnap(page);
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(260);
  check('ArrowRight steers right (x increases, positive vx)', sRight.x > xBeforeRight + 0.8 && sRight.vx > 3 && sRight.x < 6.45, { xBeforeRight, x: sRight.x, vx: sRight.vx });
  check('bike leans and camera rolls into a right turn', sRight.lean < -0.03 && sRight.camRoll < -0.005, { lean: sRight.lean, camRoll: sRight.camRoll });

  // --- Road edge clamp
  await page.evaluate(() => { const r = window.__game.run; r.x = 6.3; r.vx = 0; });
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(340);
  const sClamp = await runSnap(page);
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(140);
  check('bike is clamped to the road edge', sClamp.x <= 6.45001 && sClamp.x >= 6.44, sClamp.x);
  await page.evaluate(() => { const r = window.__game.run; r.x = 1.8; r.vx = 0; r.lean = 0; });

  // --- Throttle: W
  const sBeforeW = await runSnap(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(180);
  const thrHud = await page.evaluate(() => ({ t: document.getElementById('hud-throttle').textContent, m: document.getElementById('hud-throttle').dataset.mode }));
  await page.waitForTimeout(2300);
  const sW = await runSnap(page);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  const cruiseHud = await page.evaluate(() => ({ t: document.getElementById('hud-throttle').textContent, m: document.getElementById('hud-throttle').dataset.mode }));
  await page.waitForTimeout(620);
  const sW2 = await runSnap(page);
  check('W shows FULL THROTTLE and accelerates hard', thrHud.t === 'FULL THROTTLE' && thrHud.m === 'throttle' && sW.v > sBeforeW.v + 5, { thrHud, v0: sBeforeW.v, v: sW.v });
  check('speed FOV widens under throttle', sW.fov > Math.max(76, sBeforeW.fov + 4), { fov0: sBeforeW.fov, fov: sW.fov });
  check('releasing throttle returns to CRUISE and slows down', cruiseHud.t === 'CRUISE' && cruiseHud.m === 'cruise' && sW2.v < sW.v - 2, { cruiseHud, vHeld: sW.v, vLater: sW2.v });

  // --- Throttle: ArrowUp
  const vBeforeUp = (await runSnap(page)).v;
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(450);
  const sUp = await runSnap(page);
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(200);
  check('ArrowUp also accelerates', sUp.v > vBeforeUp + 1.2, { vBeforeUp, v: sUp.v });

  // --- Brake: S (down to the minimum rolling speed)
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(160);
  const brakeHud = await page.evaluate(() => ({ t: document.getElementById('hud-throttle').textContent, m: document.getElementById('hud-throttle').dataset.mode }));
  await page.waitForTimeout(1950);
  const sBrake = await runSnap(page);
  const brakeHud2 = await hudState(page);
  await page.keyboard.up('KeyS');
  await page.waitForTimeout(260);
  const cruiseHud2 = await page.evaluate(() => document.getElementById('hud-throttle').textContent);
  await page.waitForTimeout(380);
  const sBrakeUp = await runSnap(page);
  check('S shows BRAKING and slows the bike', brakeHud.t === 'BRAKING' && brakeHud.m === 'brake' && sBrake.v < sUp.v - 8, { brakeHud, vFrom: sUp.v, vTo: sBrake.v });
  check('braking floors at 8.5 m/s (31 km/h on HUD)', Math.abs(sBrake.v - 8.5) < 0.02 && brakeHud2.speed === '31', { v: sBrake.v, speed: brakeHud2.speed });
  check('releasing brake restores cruise label and re-accelerates', cruiseHud2 === 'CRUISE' && sBrakeUp.v > 8.7, { cruiseHud2, v: sBrakeUp.v });

  // --- Pause: Esc freezes simulation
  await page.keyboard.press('Escape');
  await waitPaused(page);
  await page.waitForTimeout(420);
  const p0 = await runSnap(page);
  const pauseDom = await page.evaluate(() => ({
    active: document.getElementById('screen-pause').classList.contains('is-active'),
    hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
    kicker: document.querySelector('#screen-pause .modal-kicker').textContent,
    title: document.querySelector('#screen-pause .modal-title').textContent,
    obj: document.getElementById('pause-objective').textContent,
  }));
  await page.waitForTimeout(450);
  const p1 = await runSnap(page);
  check('Esc opens the pause screen with HUD still visible', pauseDom.active && !pauseDom.hudHidden && pauseDom.kicker === 'TAKE A BREATHER' && pauseDom.title === 'PAUSED', pauseDom);
  check('pause objective summarises the endless run', pauseDom.obj.startsWith('Endless Ride · ') && pauseDom.obj.includes('Score'), pauseDom.obj);
  check('simulation is frozen while paused', p1.elapsed === p0.elapsed && p1.distance === p0.distance && p1.x === p0.x && p1.v === p0.v, { p0, p1 });

  await page.keyboard.press('Escape');
  await waitRun(page);
  await page.waitForTimeout(350);
  const p2 = await runSnap(page);
  check('Esc resumes the run', p2.elapsed > p1.elapsed + 0.1 && p2.distance > p1.distance + 0.5, { before: p1.elapsed, after: p2.elapsed });

  // --- Pause button + resume button
  await page.click('#btn-pause');
  await waitPaused(page);
  await page.waitForTimeout(340);
  await page.click('#screen-pause [data-action="resume"]');
  await waitRun(page);
  await page.waitForTimeout(160);
  check('HUD pause button pauses and RESUME returns to the run', (await runSnap(page)).state === 'run');

  // --- Pause -> Restart
  await page.click('#btn-pause');
  await waitPaused(page);
  await page.waitForTimeout(340);
  await page.click('#screen-pause [data-action="restart"]');
  await waitRun(page);
  await page.waitForTimeout(140);
  const rs = await runSnap(page);
  const hintAfterRestart = await page.evaluate(() => document.getElementById('hud-hint').classList.contains('is-hidden'));
  check('RESTART RUN starts a fresh run', rs.distance < 10 && rs.elapsed < 0.6 && rs.ot === 0 && rs.combo === 1 && !rs.finished, { distance: rs.distance, elapsed: rs.elapsed });
  check('tutorial hint does not reappear after the first run', hintAfterRestart === true);

  // --- Pause -> Quit (cash forfeited)
  await page.keyboard.press('Escape');
  await waitPaused(page);
  await page.waitForTimeout(340);
  await page.click('#screen-pause [data-action="quit"]');
  await waitMenu(page);
  await page.waitForTimeout(380);
  const afterQuit = await readGame(page);
  const miAfterQuit = await menuInfo(page);
  check('QUIT TO MENU returns to menu without banking run cash', afterQuit.state === 'menu' && afterQuit.save.money === 0 && afterQuit.ls.money === 0 && afterQuit.results === null, { money: afterQuit.save.money, ls: afterQuit.ls?.money });
  check('menu attract mode resumes, HUD/pause hidden', miAfterQuit.attract === true && (await page.evaluate(() => window.__game.run === null && document.getElementById('hud').classList.contains('is-hidden') && !document.getElementById('screen-pause').classList.contains('is-active'))));

  // ---------------------------------------------------------------- 5. Scoring, combo, crash, game over
  section('Desktop 4 · Scoring: overtake, near miss, close call, close ride, combo expiry');
  await page.click('#menu-endless');
  await waitRun(page);
  await page.waitForTimeout(160);
  await isolateTraffic(page);
  await page.waitForTimeout(140);
  await page.evaluate(() => {
    const g = window.__game;
    const r = g.run;
    const snap = (window.__snap = []);
    const cur = () => ({ ot: r.overtakes, nm: r.nearMisses, cc: r.closeCalls, cr: r.closeRides });
    let prev = cur();
    snap.push({ ...prev, combo: r.combo, cash: r.cash, score: r.score, dist: r.distance });
    const tick = () => {
      if (g.run !== r) return;
      const c = cur();
      if (c.ot !== prev.ot || c.nm !== prev.nm || c.cc !== prev.cc || c.cr !== prev.cr) {
        snap.push({ ...c, combo: r.combo, cash: r.cash, score: r.score, dist: r.distance });
        prev = c;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  // --- Overtake (next lane, roomy gap)
  await spawnVehicle(page, { lane: 1, z: -6, kmh: 4, type: 'sedan' });
  await page.waitForFunction(() => window.__game.run.overtakes >= 1, null, { timeout: 6000 });
  await page.waitForTimeout(150);
  let snaps = await getSnaps(page);
  let d = payout(snaps[0], snaps[1]);
  let hud = await hudState(page);
  let rec = await getRec(page);
  check('overtake registers', snaps.length === 2 && snaps[1].ot === 1 && snaps[1].nm === 0 && snaps[1].cc === 0 && snaps[1].cr === 0, snaps[1]);
  check('overtake bumps combo to x2 and pays $12 / 300 pts', snaps[1].combo === 2 && near(d.cash, 12, 0.01) && near(d.pts, 300, 0.5), { d, combo: snaps[1].combo });
  check('OVERTAKE popup shown', rec.popups.length === 1 && rec.popups[0].title === 'OVERTAKE' && rec.popups[0].sub === '+$12' && rec.popups[0].cls.includes('tone-overtake'), rec.popups);
  check('HUD combo visible at x2 and stats match run', !hud.comboHidden && hud.comboX === 'x2' && hud.score === fmtInt(hud.runScore) && hud.cash === fmtMoney(hud.runCash), hud);

  // --- Near miss (gap ~0.92 m in the adjacent lane)
  await spawnVehicle(page, { x: 1.8 - 2.2, z: -6, kmh: 4, type: 'sedan' });
  await page.waitForFunction(() => window.__game.run.overtakes >= 2, null, { timeout: 6000 });
  await page.waitForTimeout(150);
  snaps = await getSnaps(page);
  d = payout(snaps[1], snaps[2]);
  hud = await hudState(page);
  rec = await getRec(page);
  check('near miss registers (counted as near miss, not close call)', snaps.length === 3 && snaps[2].ot === 2 && snaps[2].nm === 1 && snaps[2].cc === 0 && snaps[2].cr === 0, snaps[2]);
  check('near miss bumps combo to x3 and pays $30 / 750 pts', snaps[2].combo === 3 && near(d.cash, 30, 0.01) && near(d.pts, 750, 0.5), { d, combo: snaps[2].combo });
  check('NEAR MISS popup shown', rec.popups.length === 2 && rec.popups[1].title === 'NEAR MISS' && rec.popups[1].sub === '+$30 · +750' && rec.popups[1].cls.includes('tone-near'), rec.popups[1]);
  check('HUD combo updates to x3', !hud.comboHidden && hud.comboX === 'x3', hud);

  // --- Close call (gap ~0.27 m)
  await spawnVehicle(page, { x: 1.8 - 1.55, z: -6, kmh: 4, type: 'sedan' });
  await page.waitForFunction(() => window.__game.run.overtakes >= 3, null, { timeout: 6000 });
  await page.waitForTimeout(150);
  snaps = await getSnaps(page);
  d = payout(snaps[2], snaps[3]);
  hud = await hudState(page);
  rec = await getRec(page);
  check('close call registers (counts as near miss too)', snaps.length === 4 && snaps[3].ot === 3 && snaps[3].nm === 2 && snaps[3].cc === 1 && snaps[3].cr === 0, snaps[3]);
  check('close call bumps combo to x4 and pays $72 / 1,600 pts', snaps[3].combo === 4 && near(d.cash, 72, 0.01) && near(d.pts, 1600, 0.5), { d, combo: snaps[3].combo });
  check('CLOSE CALL popup shown', rec.popups.length === 3 && rec.popups[2].title === 'CLOSE CALL' && rec.popups[2].sub === '+$72 · +1,600' && rec.popups[2].cls.includes('tone-close'), rec.popups[2]);
  check('HUD combo updates to x4', !hud.comboHidden && hud.comboX === 'x4', hud);

  // --- Close ride (ride alongside an SUV at matched speed)
  await page.evaluate(() => window.__game.traffic.clear());
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(130);
  await page.evaluate(() => { window.__game.run.v = 42; });
  const rideVeh = await spawnVehicle(page, { x: 1.8 - 2.2, z: -0.5, rel: true, type: 'suv' });
  await page.waitForFunction(() => window.__game.run.closeRides >= 1, null, { timeout: 5000 });
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(160);
  snaps = await getSnaps(page);
  d = payout(snaps[3], snaps[4]);
  rec = await getRec(page);
  hud = await hudState(page);
  const cr = await page.evaluate(() => ({ awarded: window.__game.traffic.active.map((v) => v.closeAwarded), combo: window.__game.run.combo, timer: window.__game.run.comboTimer }));
  check('close ride registers alongside the SUV', snaps.length === 5 && snaps[4].cr === 1 && snaps[4].ot === 3 && snaps[4].nm === 2 && snaps[4].cc === 1 && cr.awarded.includes(true), { s: snaps[4], cr, veh: rideVeh });
  check('close ride keeps combo at x4 and pays $32 / 480 pts', snaps[4].combo === 4 && near(d.cash, 32, 0.01) && near(d.pts, 480, 0.5), { d, combo: snaps[4].combo });
  check('CLOSE RIDE popup shown', rec.popups.length === 4 && rec.popups[3].title === 'CLOSE RIDE' && rec.popups[3].sub === '+$32 · +480' && rec.popups[3].cls.includes('tone-ride'), rec.popups[3]);
  check('HUD combo stays at x4', !hud.comboHidden && hud.comboX === 'x4', hud);
  const dAll = payout(snaps[0], snaps[4]);
  check('combo payouts total $146 / 3,130 pts', near(dAll.cash, 146, 0.05) && near(dAll.pts, 3130, 1), dAll);

  await page.waitForTimeout(900);
  const afterRide = await page.evaluate(() => ({
    count: (window.__snap || []).length,
    cr: window.__game.run.closeRides,
    popups: window.__rec.popups.filter((p) => p.title === 'CLOSE RIDE').length,
    state: window.__game.state,
  }));
  check('close ride only pays once per vehicle', afterRide.count === 5 && afterRide.cr === 1 && afterRide.popups === 1 && afterRide.state === 'run', afterRide);
  await shot(page, 'desktop-03-run-combo');

  // --- Combo expiry after 4 s
  await page.evaluate(() => window.__game.traffic.clear());
  await page.waitForTimeout(4700);
  const cExp = await runSnap(page);
  const cExpHud = await hudState(page);
  check('combo resets after the 4 s window', cExp.state === 'run' && cExp.combo === 1 && cExp.comboTimer === 0 && cExp.bestCombo === 4 && cExpHud.comboHidden === true, { combo: cExp.combo, timer: cExp.comboTimer, best: cExp.bestCombo, hudHidden: cExpHud.comboHidden });

  // ---------------------------------------------------------------- Crash & game over
  section('Desktop 5 · Crash sequence, game over, banking, persistence');
  await spawnVehicle(page, { follow: true, lane: 2, z: -20, kmh: 0, type: 'truck' });
  await page.waitForFunction(() => window.__game.state === 'crashed', null, { timeout: 8000 });
  const tCrash = Date.now();
  const crashInfo = await page.evaluate(() => ({
    v: window.__game.run.v,
    crashed: window.__game.run.crashed,
    hitType: window.__game.run.hitType,
    screen: window.__game.screen,
    inputCapture: window.__game.input.capture,
  }));
  await page.waitForTimeout(300);
  const crashMid = await page.evaluate(() => ({ state: window.__game.state, v: window.__game.run.v, crashTime: window.__game.run.crashTime }));
  const recCrash = await getRec(page);
  check('collision enters slow-motion crash state', crashInfo.crashed && crashInfo.hitType === 'truck' && crashInfo.screen === 'run' && crashInfo.inputCapture === false, crashInfo);
  check('CRASHED popup shown', recCrash.popups.some((p) => p.title === 'CRASHED' && p.sub === 'Hit TRUCK' && p.cls.includes('tone-crash')), recCrash.popups);
  check('crash state is still slowing down after 300 ms', crashMid.state === 'crashed' && crashMid.crashTime > 0.2 && crashMid.v < crashInfo.v * 0.8, { v0: crashInfo.v, mid: crashMid });

  await waitGameover(page, 6000);
  const goMs = Date.now() - tCrash;
  await page.waitForTimeout(560); // let the modal settle
  const goRun = await runSnap(page);
  const g1 = await readGame(page);
  const res1 = g1.results;
  const gi1 = await gameoverInfo(page);
  const cash1 = Math.floor(goRun.cash);
  const score1 = Math.floor(goRun.score);
  check('crash slow-mo lasts about 1.5 s before game over', goMs > 1000 && goMs < 3800, goMs);
  check('endless crash results', res1.outcome === 'crash' && res1.reason === 'crash' && res1.mode === 'endless' && res1.mission === null && res1.completed === false && res1.reward === 0 && res1.nextMissionId === null, res1);
  check('run cash banked into wallet and localStorage', res1.cashEarned === cash1 && cash1 > 146 && res1.totalBanked === cash1 && res1.money === money + cash1 && g1.save.money === money + cash1 && g1.ls.money === g1.save.money, { cash1, resMoney: res1.money, saveMoney: g1.save.money, lsMoney: g1.ls.money });
  check('run counters summarised', res1.overtakes === 3 && res1.nearMisses === 2 && res1.closeCalls === 1 && res1.closeRides === 1 && res1.bestCombo === 4 && res1.score === score1 && res1.distance === goRun.distance, { ot: res1.overtakes, nm: res1.nearMisses, cc: res1.closeCalls, cr: res1.closeRides, combo: res1.bestCombo });
  check('first endless run sets new best score + distance', res1.newBest === true && res1.bestKey === 'score' && g1.save.best.endless.score === score1 && g1.save.best.endless.distance === res1.distance && g1.save.best.timetrial.score === 0, g1.save.best);
  check('lifetime stats updated', g1.save.stats.runs === 1 && near(g1.save.stats.totalDistance, res1.distance, 1e-6) && g1.save.stats.totalOvertakes === 3 && g1.save.stats.crashes === 1 && g1.save.stats.bestCombo === 4 && g1.ls.stats.runs === 1, g1.save.stats);
  check('game over modal content (endless crash)', gi1.active && gi1.outcome === 'crash' && gi1.kicker === 'RUN ENDED' && gi1.title === 'CRASHED' && gi1.sub === `You rode ${fmtDistance(res1.distance)} and threaded past 3 vehicles.`, { kicker: gi1.kicker, title: gi1.title, sub: gi1.sub, outcome: gi1.outcome });
  const tileLabels1 = gi1.tiles.map((t) => t.label).join('|');
  const tileValues1 = gi1.tiles.map((t) => t.value);
  check('six result tiles with correct values', gi1.tiles.length === 6 && tileLabels1 === 'SCORE|DISTANCE|TOP SPEED|OVERTAKES|NEAR MISSES|BEST COMBO' && tileValues1[0] === fmtInt(score1) && tileValues1[1] === fmtDistance(res1.distance) && tileValues1[2] === `${Math.round(res1.topSpeedKmh)} km/h` && tileValues1[3] === '3' && tileValues1[4] === '2' && tileValues1[5] === 'x4', gi1.tiles);
  check('reward lines: run cash + banked total', gi1.rewards.length === 2 && gi1.rewards[0].label === 'Run cash' && gi1.rewards[0].value === '+' + fmtMoney(cash1) && gi1.rewards[1].label === 'Banked to wallet' && gi1.rewards[1].value === '+' + fmtMoney(cash1) && gi1.rewards[1].total === true, gi1.rewards);
  check('NEW BEST SCORE badge shown', gi1.newBest === 'NEW BEST SCORE', gi1.newBest);
  check('game over actions: retry primary, NEXT hidden, garage/menu present', gi1.retry.visible && gi1.retry.primary && gi1.next.hiddenClass && !gi1.next.visible && gi1.garageVisible && gi1.menuVisible, { retry: gi1.retry, next: gi1.next });
  check('HUD hidden behind game over', gi1.hudHidden === true);
  money = g1.save.money;
  await shot(page, 'desktop-04-gameover-endless');

  // --- Retry restarts same mode; quitting forfeits the new run's cash
  await page.click('#gameover-retry');
  await waitRun(page);
  await page.waitForTimeout(160);
  const retrySnap = await runSnap(page);
  const retryDom = await page.evaluate(() => ({
    gameoverActive: document.getElementById('screen-gameover').classList.contains('is-active'),
    hudHidden: document.getElementById('hud').classList.contains('is-hidden'),
  }));
  check('RETRY starts a fresh endless run', retrySnap.mode === 'endless' && retrySnap.distance < 10 && retrySnap.elapsed < 0.6 && retrySnap.ot === 0 && retrySnap.finished === false && !retryDom.gameoverActive && !retryDom.hudHidden, { snap: retrySnap, dom: retryDom });
  await page.keyboard.press('Escape');
  await waitPaused(page);
  await page.waitForTimeout(340);
  await page.click('#screen-pause [data-action="quit"]');
  await waitMenu(page);
  await page.waitForTimeout(360);
  const afterQuit2 = await readGame(page);
  check('quitting a fresh run does not change wallet', afterQuit2.save.money === money && afterQuit2.ls.money === money, { money, after: afterQuit2.save.money });

  // ---------------------------------------------------------------- 6. Time Trial
  section('Desktop 6 · Time Trial: 60 s countdown, finish, best score');
  await page.click('#menu-timetrial');
  await waitRun(page);
  await page.waitForTimeout(180);
  await isolateTraffic(page);
  const tt0 = await runSnap(page);
  const ttHud = await page.evaluate(() => ({
    label: document.getElementById('hud-obj-label').textContent,
    value: document.getElementById('hud-obj-value').textContent,
    sub: document.getElementById('hud-obj-sub').textContent,
    timeTotal: window.__game.run.timeTotal,
    danger: document.getElementById('hud-objective').classList.contains('is-danger'),
  }));
  check('time trial starts with a 60 s clock', tt0.mode === 'timetrial' && tt0.mission === null && ttHud.timeTotal === 60 && tt0.timeLeft > 58 && tt0.timeLeft <= 60, { snap: tt0, hud: ttHud });
  check('time trial HUD label/value/subtitle', ttHud.label === 'TIME TRIAL' && /^\d+\.\ds$/.test(ttHud.value) && parseFloat(ttHud.value) > 58 && ttHud.sub === 'Best score 0' && ttHud.danger === false, ttHud);

  await page.evaluate(() => { window.__game.run.elapsed = 59.5; });
  await waitGameover(page, 6000);
  await page.waitForTimeout(560);
  const goRun2 = await runSnap(page);
  const g2 = await readGame(page);
  const res2 = g2.results;
  const gi2 = await gameoverInfo(page);
  const cash2 = Math.floor(goRun2.cash);
  const score2 = Math.floor(goRun2.score);
  check('time trial ends with complete outcome at 0:00', res2.outcome === 'complete' && res2.reason === 'time' && res2.mode === 'timetrial' && res2.completed === false && res2.reward === 0 && res2.nextMissionId === null, res2);
  check('time trial cash banked', res2.cashEarned === cash2 && g2.save.money === money + cash2 && g2.ls.money === g2.save.money, { cash2, money: g2.save.money });
  check('time trial best score/distance recorded separately from endless', g2.save.best.timetrial.score === score2 && score2 > 0 && g2.save.best.timetrial.distance === res2.distance && g2.save.best.endless.score === g1.save.best.endless.score && g2.save.best.endless.distance === g1.save.best.endless.distance && res2.timeTrialBest === score2 && res2.newBest === true, g2.save.best);
  check('stats accumulate runs without adding crashes', g2.save.stats.runs === 2 && g2.save.stats.crashes === 1 && g2.save.stats.totalOvertakes === 3 && near(g2.save.stats.totalDistance, g1.save.stats.totalDistance + res2.distance, 1e-6), g2.save.stats);
  check('time trial game over content', gi2.active && gi2.outcome === 'complete' && gi2.kicker === 'TIME TRIAL COMPLETE' && gi2.title === "TIME'S UP" && gi2.sub === 'Sixty seconds on the clock. Beat your best score to climb the ranks.', { kicker: gi2.kicker, title: gi2.title, sub: gi2.sub, outcome: gi2.outcome });
  check('time trial tiles + rewards (no mission line)', gi2.tiles.length === 6 && gi2.tiles[5].label === 'BEST COMBO' && gi2.tiles[5].value === 'x1' && gi2.tiles[0].value === fmtInt(score2) && gi2.rewards.length === 2 && gi2.rewards[0].label === 'Run cash' && gi2.rewards[1].value === '+' + fmtMoney(cash2), { tiles: gi2.tiles, rewards: gi2.rewards });
  check('time trial game over: NEXT hidden, NEW BEST badge, retry primary', gi2.newBest === 'NEW BEST SCORE' && gi2.next.hiddenClass && !gi2.next.visible && gi2.retry.primary === true, { best: gi2.newBest, next: gi2.next, retry: gi2.retry });
  money = g2.save.money;
  await shot(page, 'desktop-05-gameover-timetrial');

  await page.click('#gameover-menu');
  await waitMenu(page);
  await page.waitForTimeout(400);
  const mi2 = await menuInfo(page);
  const bestScore2 = Math.max(g2.save.best.endless.score, g2.save.best.timetrial.score);
  const bestDist2 = Math.max(g2.save.best.endless.distance, g2.save.best.timetrial.distance);
  check('menu shows updated mode bests and wallet', mi2.endlessSub === `Best ${fmtInt(g2.save.best.endless.score)} pts · ${fmtDistance(g2.save.best.endless.distance)}` && mi2.trialSub === `Best ${fmtInt(g2.save.best.timetrial.score)} pts · 60 seconds` && mi2.bestScore === fmtInt(bestScore2) && mi2.bestDist === fmtDistance(bestDist2) && mi2.money.join() === fmtMoney(money), mi2);

  // ---------------------------------------------------------------- 7. Career missions
  section('Desktop 7 · Career: mission complete, next mission, fail, replay, timed mission');
  await page.click('#menu-career');
  await waitScreen(page, 'missions');
  await page.waitForTimeout(360);
  await page.click('[data-mission-play="1"]');
  await waitRun(page);
  await page.waitForTimeout(200);
  await isolateTraffic(page);
  const m1Hud = await page.evaluate(() => ({
    label: document.getElementById('hud-obj-label').textContent,
    value: document.getElementById('hud-obj-value').textContent,
    sub: document.getElementById('hud-obj-sub').textContent,
    mode: document.getElementById('hud-objective').dataset.mode,
  }));
  const m1Snap = await runSnap(page);
  check('mission 1 starts (First Ride)', m1Snap.mode === 'career' && m1Snap.mission === 1, m1Snap);
  check('mission 1 HUD shows objective + hint', m1Hud.label === 'MISSION 1 · First Ride' && /^\d+ \/ 800 m$/.test(m1Hud.value) && m1Hud.sub === 'Hold W / ↑ to accelerate. Release to cruise automatically.' && m1Hud.mode === 'career', m1Hud);

  await page.evaluate(() => { window.__game.run.distance = 795; });
  await waitGameover(page, 6000);
  await page.waitForTimeout(560);
  const goRun3 = await runSnap(page);
  const g3 = await readGame(page);
  const res3 = g3.results;
  const gi3 = await gameoverInfo(page);
  const cash3 = Math.floor(goRun3.cash);
  check('mission 1 completes when passing 800 m', res3.outcome === 'complete' && res3.completed === true && res3.alreadyCompleted === false && res3.reward === 250 && res3.nextMissionId === 2 && res3.mission.id === 1 && res3.missionProgress.done === true, res3);
  check('mission 1 pays run cash + $250 reward', g3.save.money === money + cash3 + 250 && g3.ls.money === g3.save.money && res3.totalBanked === cash3 + 250 && res3.cashEarned === cash3, { money: g3.save.money, expected: money + cash3 + 250, cash3 });
  check('mission 1 recorded as completed', JSON.stringify(g3.save.missions.completed) === '[1]' && JSON.stringify(g3.ls.missions.completed) === '[1]', g3.save.missions.completed);
  check('career runs do not overwrite endless best or count crashes', g3.save.best.endless.score === g2.save.best.endless.score && g3.save.best.timetrial.score === g2.save.best.timetrial.score && g3.save.stats.runs === 3 && g3.save.stats.crashes === 1, { runs: g3.save.stats.runs, crashes: g3.save.stats.crashes });
  check('mission 1 complete modal', gi3.active && gi3.outcome === 'complete' && gi3.kicker === 'MISSION 1 COMPLETE' && gi3.title === 'OBJECTIVE CLEARED' && gi3.sub === 'Mission 2 unlocked — keep the streak going.', { kicker: gi3.kicker, title: gi3.title, sub: gi3.sub, outcome: gi3.outcome });
  check('career modal: OBJECTIVE tile + three reward lines', gi3.tiles.length === 6 && gi3.tiles[5].label === 'OBJECTIVE' && /^80[01] \/ 800 m$/.test(gi3.tiles[5].value) && gi3.rewards.length === 3 && gi3.rewards[0].label === 'Run cash' && gi3.rewards[1].label === 'Mission 1 reward' && gi3.rewards[1].value === '+$250' && gi3.rewards[1].highlight === true && gi3.rewards[2].value === '+' + fmtMoney(cash3 + 250), { tiles: gi3.tiles, rewards: gi3.rewards });
  check('NEXT MISSION button visible + primary, no new best badge', gi3.next.visible && !gi3.next.hiddenClass && gi3.next.next === '2' && gi3.next.primary === true && gi3.retry.primary === false && gi3.newBest === null, { next: gi3.next, retry: gi3.retry, best: gi3.newBest });
  money = g3.save.money;
  await shot(page, 'desktop-06-gameover-career-complete');

  // --- NEXT MISSION -> mission 2, then crash to fail it
  await page.click('#gameover-next');
  await waitRun(page);
  await page.waitForTimeout(200);
  await isolateTraffic(page);
  const m2Hud = await page.evaluate(() => ({
    label: document.getElementById('hud-obj-label').textContent,
    value: document.getElementById('hud-obj-value').textContent,
    mission: window.__game.run.mission?.id,
    mode: window.__game.run.mode,
  }));
  check('NEXT MISSION launches mission 2 (Warm Up)', m2Hud.mission === 2 && m2Hud.mode === 'career' && m2Hud.label === 'MISSION 2 · Warm Up' && /^\d+ \/ 6$/.test(m2Hud.value), m2Hud);

  await spawnVehicle(page, { follow: true, lane: 2, z: -18, kmh: 0, type: 'truck' });
  await page.waitForFunction(() => window.__game.state === 'crashed', null, { timeout: 7000 });
  await waitGameover(page, 6000);
  await page.waitForTimeout(560);
  const goRun4 = await runSnap(page);
  const g4 = await readGame(page);
  const res4 = g4.results;
  const gi4 = await gameoverInfo(page);
  const cash4 = Math.floor(goRun4.cash);
  check('crash fails mission 2', res4.outcome === 'crash' && res4.reason === 'crash' && res4.mission.id === 2 && res4.completed === false && res4.reward === 0 && res4.nextMissionId === null, res4);
  check('failed mission banks run cash only; completed list unchanged', g4.save.money === money + cash4 && g4.ls.money === g4.save.money && JSON.stringify(g4.save.missions.completed) === '[1]', { money: g4.save.money, expected: money + cash4, completed: g4.save.missions.completed });
  check('stats count second crash and fourth run', g4.save.stats.runs === 4 && g4.save.stats.crashes === 2, g4.save.stats);
  check('failed mission modal (crash)', gi4.outcome === 'crash' && gi4.kicker === 'MISSION 2 FAILED' && gi4.title === 'CRASHED' && gi4.sub.includes('“Warm Up”') && gi4.sub.includes('collision'), { kicker: gi4.kicker, title: gi4.title, sub: gi4.sub, outcome: gi4.outcome });
  check('failed mission rewards: run cash banked, $0 mission reward', gi4.rewards.length === 3 && gi4.rewards[1].label === 'Mission reward' && gi4.rewards[1].value === '$0' && gi4.rewards[1].highlight === false && gi4.rewards[2].value === '+' + fmtMoney(cash4) && gi4.tiles[5].label === 'OBJECTIVE', gi4.rewards);
  check('failed mission: NEXT hidden, retry primary', gi4.next.hiddenClass && !gi4.next.visible && gi4.retry.primary === true && gi4.newBest === null, { next: gi4.next, retry: gi4.retry });
  money = g4.save.money;

  await page.click('#gameover-menu');
  await waitMenu(page);
  await page.waitForTimeout(400);
  const mi4 = await menuInfo(page);
  check('menu career subtitle advances to Warm Up', mi4.careerSub === '1 / 12 completed · Next: Warm Up' && mi4.money.join() === fmtMoney(money), mi4);
  await page.click('#menu-career');
  await waitScreen(page, 'missions');
  await page.waitForTimeout(400);
  const mi4b = await missionsInfo(page);
  check('missions list reflects progress (mission 1 replayable, mission 2 next, 3 locked)', mi4b.progressText === '1 / 12 completed' && mi4b.cards[0].done === true && mi4b.cards[0].chips.includes('COMPLETED') && mi4b.cards[0].button.text === 'REPLAY MISSION' && mi4b.cards[0].button.play === '1' && mi4b.cards[1].next === true && mi4b.cards[1].button.text === 'START MISSION' && mi4b.cards[1].button.play === '2' && mi4b.cards[2].locked === true && mi4b.cards[2].button.text === 'COMPLETE MISSION 2 FIRST' && mi4b.cards.filter((c) => c.button.play).length === 2, { progress: mi4b.progressText, m1: mi4b.cards[0], m2: mi4b.cards[1], m3: mi4b.cards[2].button, playable: mi4b.cards.filter((c) => c.button.play).length });
  await shot(page, 'desktop-07-missions-progress');

  // --- Replay mission 1: no second reward
  await page.click('[data-mission-play="1"]');
  await waitRun(page);
  await page.waitForTimeout(200);
  await isolateTraffic(page);
  check('REPLAY MISSION starts mission 1 again', (await runSnap(page)).mission === 1);
  await page.evaluate(() => { window.__game.run.distance = 797; });
  await waitGameover(page, 6000);
  await page.waitForTimeout(560);
  const goRun5 = await runSnap(page);
  const g5 = await readGame(page);
  const res5 = g5.results;
  const gi5 = await gameoverInfo(page);
  const cash5 = Math.floor(goRun5.cash);
  check('replayed mission completes without paying the reward again', res5.outcome === 'complete' && res5.completed === true && res5.alreadyCompleted === true && res5.reward === 0 && res5.nextMissionId === 2 && res5.cashEarned === cash5, res5);
  check('replay banks run cash only', g5.save.money === money + cash5 && g5.ls.money === g5.save.money && JSON.stringify(g5.save.missions.completed) === '[1]' && g5.save.stats.runs === 5, { money: g5.save.money, expected: money + cash5, completed: g5.save.missions.completed, runs: g5.save.stats.runs });
  check('replay modal explains already-claimed reward', gi5.kicker === 'MISSION 1 COMPLETE' && gi5.title === 'OBJECTIVE CLEARED' && gi5.rewards.length === 3 && gi5.rewards[1].label === 'Mission reward (already claimed)' && gi5.rewards[1].value === '$0' && gi5.rewards[2].value === '+' + fmtMoney(cash5) && gi5.next.visible && gi5.next.next === '2', { kicker: gi5.kicker, rewards: gi5.rewards, next: gi5.next });
  money = g5.save.money;
  await page.click('#gameover-menu');
  await waitMenu(page);
  await page.waitForTimeout(360);

  // --- Timed mission 8: unlock via progress, then run out the clock
  await page.evaluate((key) => {
    const g = window.__game;
    g.save.missions.completed = [1, 2, 3, 4, 5, 6, 7];
    localStorage.setItem(key, JSON.stringify(g.save));
    g.ui.refreshMenu();
  }, SAVE_KEY);
  const mi5 = await menuInfo(page);
  check('unlocking missions 1-7 updates the career subtitle', mi5.careerSub === '7 / 12 completed · Next: Against the Clock', mi5.careerSub);

  await page.click('#menu-career');
  await waitScreen(page, 'missions');
  await page.waitForTimeout(400);
  const mi5b = await missionsInfo(page);
  check('missions 1-7 done/replayable, mission 8 next with 70s limit, 9-12 locked', mi5b.progressText === '7 / 12 completed' && mi5b.cards.slice(0, 7).every((c) => c.done && c.button.text === 'REPLAY MISSION') && mi5b.cards[7].next === true && !mi5b.cards[7].done && mi5b.cards[7].chips.includes('70s limit') && mi5b.cards[7].button.text === 'START MISSION' && mi5b.cards.slice(8).every((c) => c.locked && c.button.disabled) && mi5b.cards.filter((c) => c.button.play).length === 8, { progress: mi5b.progressText, m8: mi5b.cards[7], locked: mi5b.cards.slice(8).map((c) => c.locked) });

  await page.click('[data-mission-play="8"]');
  await waitRun(page);
  await page.waitForTimeout(200);
  await isolateTraffic(page);
  const m8 = await page.evaluate(() => {
    const g = window.__game;
    return {
      label: document.getElementById('hud-obj-label').textContent,
      value: document.getElementById('hud-obj-value').textContent,
      sub: document.getElementById('hud-obj-sub').textContent,
      mission: g.run.mission?.id,
      timeTotal: g.run.timeTotal,
      timeLeft: g.run.timeLeft,
      hint: g.run.mission?.hint,
    };
  });
  const m8left = m8.sub.match(/^TIME LEFT (\d+\.\d)s$/);
  check('timed mission 8 starts with 70 s clock', m8.mission === 8 && m8.timeTotal === 70 && m8.timeLeft > 68 && m8.timeLeft <= 70, m8);
  check('timed mission HUD: label, distance value, countdown', m8.label === 'MISSION 8 · Against the Clock' && /^\d+ \/ 3,000 m$/.test(m8.value) && !!m8left && parseFloat(m8left[1]) > 68 && parseFloat(m8left[1]) <= 70.02, m8);

  await page.keyboard.press('Escape');
  await waitPaused(page);
  await page.waitForTimeout(380);
  const pauseObj8 = await page.evaluate(() => document.getElementById('pause-objective').textContent);
  check('pause objective shows timed mission progress', pauseObj8.startsWith('Mission 8 · Against the Clock') && pauseObj8.includes('/ 3,000 m') && /\d+s left/.test(pauseObj8), pauseObj8);
  await page.keyboard.press('Escape');
  await waitRun(page);
  await page.waitForTimeout(160);

  await page.evaluate(() => { window.__game.run.elapsed = 69.4; });
  await waitGameover(page, 6000);
  await page.waitForTimeout(560);
  const goRun6 = await runSnap(page);
  const g6 = await readGame(page);
  const res6 = g6.results;
  const gi6 = await gameoverInfo(page);
  const cash6 = Math.floor(goRun6.cash);
  check('timed mission fails when clock reaches 0', res6.outcome === 'timeout' && res6.reason === 'timeout' && res6.mission.id === 8 && res6.completed === false && res6.reward === 0 && res6.nextMissionId === null, res6);
  check('timed mission failure banks run cash only', g6.save.money === money + cash6 && g6.ls.money === g6.save.money && JSON.stringify(g6.save.missions.completed) === '[1,2,3,4,5,6,7]' && g6.save.stats.runs === 6 && g6.save.stats.crashes === 2, { money: g6.save.money, expected: money + cash6, completed: g6.save.missions.completed, runs: g6.save.stats.runs });
  check('timed failure modal (TIME\'S UP)', gi6.outcome === 'timeout' && gi6.kicker === 'MISSION 8 FAILED' && gi6.title === "TIME'S UP" && gi6.sub.includes('The clock ran out') && gi6.sub.includes('Against the Clock'), { kicker: gi6.kicker, title: gi6.title, sub: gi6.sub, outcome: gi6.outcome });
  check('timed failure rewards + actions', gi6.rewards.length === 3 && gi6.rewards[1].label === 'Mission reward' && gi6.rewards[1].value === '$0' && gi6.rewards[2].value === '+' + fmtMoney(cash6) && gi6.next.hiddenClass && gi6.retry.primary === true && gi6.tiles[5].label === 'OBJECTIVE', { rewards: gi6.rewards, next: gi6.next, tile: gi6.tiles[5] });
  money = g6.save.money;
  check('career earnings so far leave wallet below Viper price', money > 0 && money < 3200, money);

  await page.click('#gameover-menu');
  await waitMenu(page);
  await page.waitForTimeout(400);
  const mi6 = await menuInfo(page);
  check('menu reflects career progress and wallet before garage test', mi6.careerSub === '7 / 12 completed · Next: Against the Clock' && mi6.money.join() === fmtMoney(money), { careerSub: mi6.careerSub, money: mi6.money, expected: fmtMoney(money) });

  // ---------------------------------------------------------------- 8. Garage economy
  section('Desktop 8 · Garage: buy bike, upgrades, selection, persistence');
  await page.click('#menu-garage');
  await waitScreen(page, 'garage');
  await page.waitForTimeout(720);
  gi = await garageInfo(page);
  check('garage opens with career wallet', gi.active && gi.moneyChips.join() === fmtMoney(money), { money: gi.moneyChips, expected: fmtMoney(money) });
  await page.click('.bike-item[data-bike="viper400"]');
  await page.waitForTimeout(220);
  gi = await garageInfo(page);
  check('Viper 400 unaffordable at current wallet (BUY is-short)', gi.name === 'Viper 400' && gi.buy.text === 'BUY · $3,200' && gi.buy.cls.includes('is-short') && gi.buy.disabled === false, gi.buy);
  await page.click('#garage-buy-btn');
  await page.waitForTimeout(180);
  let gAfter = await readGame(page);
  let toasts = (await getRec(page)).toasts;
  check('buying without enough cash is rejected with a toast', gAfter.save.money === money && JSON.stringify(gAfter.save.ownedBikes) === '["corsa150"]' && gAfter.save.selectedBike === 'corsa150' && toasts.length === 1 && toasts[0].text === `Not enough cash — you need ${fmtMoney(3200 - money)} more.` && toasts[0].cls.includes('tone-error'), { toasts, money: gAfter.save.money });
  gi = await garageInfo(page);
  check('after failed purchase Viper stays previewed, unowned', gi.name === 'Viper 400' && gi.buy.visible && gi.select.hidden && gi.items.viper400.locked === true, { name: gi.name });

  // Fund the wallet to exercise buying + upgrades.
  await page.evaluate((key) => { const g = window.__game; g.save.money = 10000; localStorage.setItem(key, JSON.stringify(g.save)); g.ui.refreshGarage(); }, SAVE_KEY);
  await page.waitForTimeout(130);
  gi = await garageInfo(page);
  check('wallet refresh updates garage money + affordability', gi.moneyChips.join() === '$10,000' && !gi.buy.cls.includes('is-short'), { chips: gi.moneyChips, cls: gi.buy.cls });
  await page.click('#garage-buy-btn');
  await page.waitForTimeout(240);
  gAfter = await readGame(page);
  toasts = (await getRec(page)).toasts;
  gi = await garageInfo(page);
  check('purchase deducts $3,200, owns and selects Viper 400', gAfter.save.money === 6800 && gAfter.ls.money === 6800 && JSON.stringify(gAfter.save.ownedBikes) === '["corsa150","viper400"]' && gAfter.save.selectedBike === 'viper400', { money: gAfter.save.money, owned: gAfter.save.ownedBikes, selected: gAfter.save.selectedBike });
  check('purchase toast + garage state', toasts.some((t) => t.text === 'Viper 400 purchased and selected — enjoy the ride!' && t.cls.includes('tone-success')) && gi.name === 'Viper 400' && gi.select.visible && gi.select.disabled && gi.select.text === 'SELECTED' && gi.buy.hidden && gi.moneyChips.join() === '$6,800' && gi.items.viper400.selected === true && gi.items.corsa150.selected === false, { toasts, select: gi.select, buy: gi.buy });
  check('owned Viper exposes 3 upgrades at $600 each', gi.upgrades.length === 3 && gi.upgrades.every((u) => !u.locked && !u.btnDisabled && u.btnText === '$600' && u.btnType) && gi.upgrades.map((u) => u.btnType).join() === 'engine,brakes,handling' && gi.upgrades.every((u) => u.lvl === 'LV 0/5' && u.pips === 0), gi.upgrades);
  money = 6800;

  // First engine upgrade
  await page.click('#garage-upgrades [data-upgrade="engine"]');
  await page.waitForTimeout(190);
  gAfter = await readGame(page);
  toasts = (await getRec(page)).toasts;
  gi = await garageInfo(page);
  check('engine upgrade L1 costs $600', gAfter.save.money === 6200 && gAfter.ls.money === 6200 && gAfter.save.upgrades.viper400.engine === 1 && gAfter.save.upgrades.viper400.brakes === 0 && gAfter.save.upgrades.viper400.handling === 0, gAfter.save.upgrades.viper400);
  check('engine upgrade toast + LV 1 pip + next price $1,150', toasts.some((t) => t.text === 'Engine upgraded to level 1!') && gi.upgrades[0].lvl === 'LV 1/5' && gi.upgrades[0].pips === 1 && gi.upgrades[0].btnText === '$1,150' && gi.moneyChips.join() === '$6,200', { toasts: toasts.map((t) => t.text), engine: gi.upgrades[0] });
  check('stats panel reflects engine upgrade (+7 km/h, +0.6 accel)', gi.stats.speed.value === '187 km/h' && gi.stats.speed.boost === '+7' && gi.stats.speed.boosted === true && gi.stats.accel.value === '11.4' && gi.stats.accel.boost === '+0.6' && gi.stats.brake.boosted === false && gi.stats.handling.boosted === false, gi.stats);
  money = 6200;

  // Max the engine
  await page.evaluate((key) => { const g = window.__game; g.save.money = 50000; localStorage.setItem(key, JSON.stringify(g.save)); g.ui.refreshGarage(); }, SAVE_KEY);
  await page.waitForTimeout(110);
  const costsSeen = [];
  for (let i = 0; i < 4; i++) {
    costsSeen.push((await garageInfo(page)).upgrades[0].btnText);
    await page.click('#garage-upgrades [data-upgrade="engine"]');
    await page.waitForTimeout(180);
  }
  gAfter = await readGame(page);
  toasts = (await getRec(page)).toasts;
  gi = await garageInfo(page);
  check('engine price ladder $1,150 → $2,050 → $3,350 → $5,100', costsSeen.join() === '$1,150,$2,050,$3,350,$5,100', costsSeen);
  check('engine reaches level 5 (MAX) and wallet is $38,350', gAfter.save.upgrades.viper400.engine === 5 && gAfter.save.money === 38350 && gAfter.ls.money === 38350, { engine: gAfter.save.upgrades.viper400, money: gAfter.save.money });
  check('MAX state: disabled MAX button, 5 pips, no engine buy button', gi.upgrades[0].maxed === true && gi.upgrades[0].lvl === 'LV 5/5' && gi.upgrades[0].pips === 5 && gi.upgrades[0].btnText === 'MAX' && gi.upgrades[0].btnDisabled === true && gi.upgrades[0].btnType === null, gi.upgrades[0]);
  check('max engine stats: 216 km/h (+36), 14.0 accel (+3.2)', gi.stats.speed.value === '216 km/h' && gi.stats.speed.boost === '+36' && gi.stats.accel.value === '14.0' && gi.stats.accel.boost === '+3.2', gi.stats);
  check('level-5 toast shown', toasts.some((t) => t.text === 'Engine upgraded to level 5!'), toasts.map((t) => t.text));

  // Brakes + handling
  await page.click('#garage-upgrades [data-upgrade="brakes"]');
  await page.waitForTimeout(180);
  await page.click('#garage-upgrades [data-upgrade="handling"]');
  await page.waitForTimeout(180);
  gAfter = await readGame(page);
  gi = await garageInfo(page);
  check('brakes + handling upgrades cost $600 each', gAfter.save.upgrades.viper400.brakes === 1 && gAfter.save.upgrades.viper400.handling === 1 && gAfter.save.money === 37150 && gAfter.ls.money === 37150, { money: gAfter.save.money, ups: gAfter.save.upgrades.viper400 });
  check('brake/handling stats reflect upgrades', gi.stats.brake.value === '18.4' && gi.stats.brake.boost === '+1.4' && gi.stats.brake.boosted && gi.stats.handling.value === '9.5' && gi.stats.handling.boost === '+0.5' && gi.stats.handling.boosted && gi.upgrades[1].pips === 1 && gi.upgrades[2].pips === 1, gi.stats);
  money = 37150;
  await shot(page, 'desktop-08-garage-upgraded');

  // Upgraded bike is used by the next run
  await page.click('#screen-garage [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(380);
  const miG = await menuInfo(page);
  check('menu shows Viper 400 as current bike and updated wallet', miG.bikeName === 'Viper 400' && miG.money.join() === '$37,150', { bike: miG.bikeName, money: miG.money });
  await page.click('#menu-endless');
  await waitRun(page);
  await page.waitForTimeout(180);
  await isolateTraffic(page);
  const statCheck = await page.evaluate(() => {
    const g = window.__game;
    return { topSpeedKmh: g.runStats.topSpeedKmh, topSpeed: g.runStats.topSpeed, gaugeMax: g.runGaugeMax, bikeName: g.ui.runInfo.bikeName, accel: g.runStats.accel, brake: g.runStats.brake, handling: g.runStats.handling };
  });
  check('run uses upgraded Viper stats (216 km/h, 230 gauge, stronger brakes/handling)', statCheck.topSpeedKmh === 216 && near(statCheck.topSpeed, 60, 1e-9) && statCheck.gaugeMax === 230 && statCheck.bikeName === 'Viper 400' && near(statCheck.brake, 18.36, 1e-6) && near(statCheck.handling, 9.495, 1e-6), statCheck);
  await page.keyboard.down('KeyW');
  await page.evaluate(() => { window.__game.run.v = 61; });
  await page.waitForTimeout(260);
  const topV = await runSnap(page);
  const topHud = await hudState(page);
  await page.keyboard.up('KeyW');
  check('upgraded top speed caps at 60 m/s (216 km/h on HUD)', topV.v >= 59.999 && topV.v <= 60.0001 && topHud.speed === '216', { v: topV.v, hud: topHud.speed });
  await page.keyboard.press('Escape');
  await waitPaused(page);
  await page.waitForTimeout(340);
  await page.click('#screen-pause [data-action="quit"]');
  await waitMenu(page);
  await page.waitForTimeout(380);
  const gQ = await readGame(page);
  check('quitting the upgraded test run leaves wallet at $37,150 and 6 runs', gQ.save.money === money && gQ.save.stats.runs === 6, { money: gQ.save.money, runs: gQ.save.stats.runs });

  // Switch bike selection
  await page.click('#menu-garage');
  await waitScreen(page, 'garage');
  await page.waitForTimeout(720);
  gi = await garageInfo(page);
  check('garage reopens on selected Viper with maxed engine in UI', gi.name === 'Viper 400' && gi.upgrades[0].maxed === true && gi.upgrades[0].pips === 5 && gi.items.viper400.selected === true, { name: gi.name, engine: gi.upgrades[0] });
  await page.click('.bike-item[data-bike="corsa150"]');
  await page.waitForTimeout(220);
  gi = await garageInfo(page);
  check('viewing owned Corsa offers SELECT & RIDE, no BUY', gi.name === 'Suzuki GSX-R 600' && gi.select.visible && !gi.select.disabled && gi.select.text === 'SELECT & RIDE' && gi.buy.hidden && gi.items.corsa150.owned === true && gi.items.corsa150.selected === false, gi.select);
  await page.click('#garage-select-btn');
  await page.waitForTimeout(220);
  gAfter = await readGame(page);
  toasts = (await getRec(page)).toasts;
  gi = await garageInfo(page);
  check('SELECT & RIDE switches the active bike', gAfter.save.selectedBike === 'corsa150' && gAfter.ls.selectedBike === 'corsa150' && toasts.some((t) => t.text === 'Now riding the Suzuki GSX-R 600') && gi.select.disabled && gi.select.text === 'SELECTED' && gi.items.corsa150.selected === true && gi.items.viper400.selected === false && gi.items.viper400.sub === 'City Predator', { selected: gAfter.save.selectedBike, select: gi.select, viper: gi.items.viper400 });

  // Reload -> persistence
  await boot(page);
  const gR = await readGame(page);
  const miR = await menuInfo(page);
  check('reload persists wallet, bikes, selection and upgrades', gR.save.money === 37150 && JSON.stringify(gR.save.ownedBikes) === '["corsa150","viper400"]' && gR.save.selectedBike === 'corsa150' && JSON.stringify(gR.save.upgrades.viper400) === JSON.stringify({ engine: 5, brakes: 1, handling: 1 }) && gR.ls.money === 37150, { save: { money: gR.save.money, owned: gR.save.ownedBikes, sel: gR.save.selectedBike, ups: gR.save.upgrades } });
  check('reload restores menu state (bike, records, wallet, career)', miR.bikeName === 'Suzuki GSX-R 600' && miR.money.join() === '$37,150' && miR.careerSub === '7 / 12 completed · Next: Against the Clock' && miR.endlessSub.startsWith('Best ') && miR.trialSub.startsWith('Best ') && miR.trialSub.includes(fmtInt(gR.save.best.timetrial.score)), miR);
  check('reload persists missions, bests, stats and tutorial flag', JSON.stringify(gR.ls.missions.completed) === '[1,2,3,4,5,6,7]' && gR.ls.best.endless.score === gR.save.best.endless.score && gR.ls.best.timetrial.score === gR.save.best.timetrial.score && gR.ls.stats.runs === 6 && gR.ls.tutorialSeen === true, { ls: gR.ls.stats, best: gR.ls.best });
  check('boot quality + defaults resolved on reload (auto → high)', (await page.evaluate(() => window.__game.resolvedQuality === 'high' && window.__game.env.shadowsEnabled === true)));

  await page.click('#menu-garage');
  await waitScreen(page, 'garage');
  await page.waitForTimeout(720);
  await page.click('.bike-item[data-bike="viper400"]');
  await page.waitForTimeout(220);
  gi = await garageInfo(page);
  check('reload preserves Viper upgrades in garage UI', gi.name === 'Viper 400' && gi.upgrades[0].maxed === true && gi.upgrades[0].pips === 5 && gi.upgrades[1].pips === 1 && gi.upgrades[2].pips === 1 && gi.stats.speed.value === '216 km/h' && gi.stats.brake.value === '18.4' && gi.stats.handling.value === '9.5', { ups: gi.upgrades, stats: gi.stats });
  await page.click('#screen-garage [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(380);

  // ---------------------------------------------------------------- 9. Settings, persistence, reset
  section('Desktop 9 · Settings: sliders, quality, shake, touch mode, persistence, reset');
  await page.click('#menu-settings');
  await waitScreen(page, 'settings');
  await page.waitForTimeout(400);
  const profileDom = await page.evaluate(() => [...document.querySelectorAll('#profile-stats .profile-stat')].map((p) => ({ v: p.querySelector('strong').textContent, l: p.querySelector('span').textContent })));
  const stR = gR.save.stats;
  const expProfile = [fmtInt(stR.runs), fmtDistance(stR.totalDistance), fmtInt(stR.totalOvertakes), fmtInt(stR.crashes), '7 / 12', `x${Math.max(1, Math.floor(stR.bestCombo))}`];
  check('profile stats reflect lifetime progress', profileDom.length === 6 && profileDom.map((p) => p.v).join('|') === expProfile.join('|') && profileDom.map((p) => p.l).join('|') === 'Runs|Distance|Overtakes|Crashes|Missions|Best combo', { profileDom, expProfile });

  const setSlider = (id, value) =>
    page.evaluate(([i, v]) => {
      const el = document.getElementById(i);
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, [id, value]);
  await setSlider('set-master', 35);
  await page.waitForTimeout(90);
  let sState = await page.evaluate((key) => {
    const g = window.__game;
    return { out: document.getElementById('out-master').textContent, save: g.save.settings.master, audio: g.audio.settings.master, ls: JSON.parse(localStorage.getItem(key)).settings.master };
  }, SAVE_KEY);
  check('master slider updates output, save, audio and localStorage', sState.out === '35%' && sState.save === 0.35 && sState.audio === 0.35 && sState.ls === 0.35, sState);
  await setSlider('set-music', 0);
  await setSlider('set-sfx', 60);
  await page.waitForTimeout(110);
  sState = await page.evaluate(() => {
    const g = window.__game;
    return {
      om: document.getElementById('out-music').textContent, os: document.getElementById('out-sfx').textContent,
      m: g.save.settings.music, s: g.save.settings.sfx, am: g.audio.settings.music, as: g.audio.settings.sfx,
      v: [document.getElementById('set-master').value, document.getElementById('set-music').value, document.getElementById('set-sfx').value],
    };
  });
  check('music/sfx sliders update save and audio volumes', sState.om === '0%' && sState.os === '60%' && sState.m === 0 && sState.s === 0.6 && sState.am === 0 && sState.as === 0.6 && sState.v.join() === '35,0,60', sState);

  const readQuality = () =>
    page.evaluate(() => {
      const g = window.__game;
      return {
        resolved: g.resolvedQuality, preset: g.qualityPreset, shadows: g.env.shadowsEnabled, sunCast: g.env.sun.castShadow, mapSize: g.env.sun.shadow.mapSize.x,
        pixelRatio: g.renderer.getPixelRatio(), dpr: window.devicePixelRatio, drawCount: g.effects.speedLines.geometry.drawRange.count, lineCount: g.effects.lineData.length,
        active: [...document.querySelectorAll('#set-quality [data-quality].is-active')].map((b) => b.dataset.quality),
      };
    });
  const qBefore = await readQuality();
  check('desktop auto quality resolved to high preset', qBefore.resolved === 'high' && qBefore.shadows === true && qBefore.sunCast === true && qBefore.mapSize === 2048 && qBefore.preset.dpr === 2 && qBefore.drawCount === qBefore.lineCount * 2, qBefore);
  await page.click('#set-quality [data-quality="low"]');
  await page.waitForTimeout(240);
  const qLow = await readQuality();
  const tLow = (await getRec(page)).toasts.slice(-1)[0];
  check('quality LOW: no shadows, DPR 1, 32% speed lines, toast', qLow.resolved === 'low' && qLow.shadows === false && qLow.sunCast === false && qLow.preset.dpr === 1 && qLow.pixelRatio === Math.min(qLow.dpr, 1) && qLow.active.join() === 'low' && qLow.drawCount === Math.floor(qLow.lineCount * 0.32) * 2 && tLow.text === 'Graphics quality: low' && tLow.cls.includes('tone-info'), { qLow, tLow });
  check('quality=low saved to save + localStorage', await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.quality === 'low' && window.__game.save.settings.quality === 'low', SAVE_KEY));
  await page.click('#set-quality [data-quality="medium"]');
  await page.waitForTimeout(240);
  const qMed = await readQuality();
  check('quality MEDIUM: 1024 shadows, DPR 1.5, 66% lines', qMed.resolved === 'medium' && qMed.shadows === true && qMed.sunCast === true && qMed.mapSize === 1024 && qMed.preset.dpr === 1.5 && qMed.pixelRatio === Math.min(qMed.dpr, 1.5) && qMed.active.join() === 'medium' && qMed.drawCount === Math.floor(qMed.lineCount * 0.66) * 2, qMed);
  await page.click('#set-quality [data-quality="high"]');
  await page.waitForTimeout(240);
  const qHigh = await readQuality();
  check('quality HIGH: 2048 shadows, DPR 2, full speed lines', qHigh.resolved === 'high' && qHigh.shadows === true && qHigh.mapSize === 2048 && qHigh.preset.dpr === 2 && qHigh.pixelRatio === Math.min(qHigh.dpr, 2) && qHigh.active.join() === 'high' && qHigh.drawCount === qHigh.lineCount * 2, qHigh);
  await page.click('#set-quality [data-quality="low"]');
  await page.waitForTimeout(220); // leave low for persistence check

  const shake0 = await page.evaluate(() => ({ aria: document.getElementById('set-shake').getAttribute('aria-checked'), on: document.getElementById('set-shake').classList.contains('is-on'), save: window.__game.save.settings.shake }));
  await page.click('#set-shake');
  await page.waitForTimeout(100);
  const shake1 = await page.evaluate((key) => ({ aria: document.getElementById('set-shake').getAttribute('aria-checked'), on: document.getElementById('set-shake').classList.contains('is-on'), save: window.__game.save.settings.shake, ls: JSON.parse(localStorage.getItem(key)).settings.shake }), SAVE_KEY);
  check('camera shake toggle off + persisted', shake0.aria === 'true' && shake0.on === true && shake0.save === true && shake1.aria === 'false' && shake1.on === false && shake1.save === false && shake1.ls === false, { shake0, shake1 });

  await page.click('#set-touch [data-touchmode="always"]');
  await page.waitForTimeout(130);
  const touchSt = await page.evaluate((key) => ({
    on: document.body.classList.contains('touch-on'), save: window.__game.save.settings.touch, ls: JSON.parse(localStorage.getItem(key)).settings.touch,
    active: document.querySelector('#set-touch .is-active')?.dataset.touchmode,
    tcDisplay: getComputedStyle(document.getElementById('touch-controls')).display,
    hintTouch: getComputedStyle(document.querySelector('#hud-hint .hint-touch')).display,
    hintDesktop: getComputedStyle(document.querySelector('#hud-hint .hint-desktop')).display,
  }), SAVE_KEY);
  check('touch mode ALWAYS shows touch controls on desktop and persists', touchSt.on === true && touchSt.save === 'always' && touchSt.ls === 'always' && touchSt.active === 'always' && touchSt.tcDisplay === 'flex' && touchSt.hintTouch !== 'none' && touchSt.hintDesktop === 'none', touchSt);
  await page.click('#set-touch [data-touchmode="auto"]');
  await page.waitForTimeout(130);
  const touchAuto = await page.evaluate(() => ({ on: document.body.classList.contains('touch-on'), active: document.querySelector('#set-touch .is-active')?.dataset.touchmode, save: window.__game.save.settings.touch }));
  check('touch mode AUTO hides touch controls on desktop', touchAuto.on === false && touchAuto.save === 'auto' && touchAuto.active === 'auto', touchAuto);
  await page.click('#set-touch [data-touchmode="always"]');
  await page.waitForTimeout(140); // leave always for persistence check

  // Reload -> settings persisted
  await boot(page);
  const sAfterReload = await page.evaluate((key) => {
    const g = window.__game;
    return {
      settings: g.save.settings,
      audio: { master: g.audio.settings.master, music: g.audio.settings.music, sfx: g.audio.settings.sfx },
      resolved: g.resolvedQuality, shadows: g.env.shadowsEnabled, sunCast: g.env.sun.castShadow, dpr: g.qualityPreset.dpr,
      touchOn: document.body.classList.contains('touch-on'), money: g.save.money, bike: g.save.selectedBike,
      lsSettings: JSON.parse(localStorage.getItem(key)).settings,
    };
  }, SAVE_KEY);
  const sExp = { master: 0.35, music: 0, sfx: 0.6, quality: 'low', shake: false, touch: 'always' };
  check('settings persist across reload (audio 35/0/60, quality low, shake off, touch always)', JSON.stringify(sAfterReload.settings) === JSON.stringify(sExp) && JSON.stringify(sAfterReload.lsSettings) === JSON.stringify(sExp) && sAfterReload.audio.master === 0.35 && sAfterReload.audio.music === 0 && sAfterReload.audio.sfx === 0.6, sAfterReload);
  check('persisted quality applies at boot (low: no shadows, DPR 1)', sAfterReload.resolved === 'low' && sAfterReload.shadows === false && sAfterReload.sunCast === false && sAfterReload.dpr === 1, sAfterReload);
  check('persisted touch=always re-enables touch UI on desktop at boot; wallet intact', sAfterReload.touchOn === true && sAfterReload.money === 37150 && sAfterReload.bike === 'corsa150', sAfterReload);

  await page.click('#menu-settings');
  await waitScreen(page, 'settings');
  await page.waitForTimeout(400);
  const setR = await page.evaluate(() => ({
    master: document.getElementById('set-master').value, outMaster: document.getElementById('out-master').textContent,
    music: document.getElementById('set-music').value, outMusic: document.getElementById('out-music').textContent,
    sfx: document.getElementById('set-sfx').value, outSfx: document.getElementById('out-sfx').textContent,
    qualityActive: document.querySelector('#set-quality .is-active')?.dataset.quality,
    shake: document.getElementById('set-shake').getAttribute('aria-checked'),
    touchActive: document.querySelector('#set-touch .is-active')?.dataset.touchmode,
  }));
  check('settings screen renders persisted values after reload', setR.master === '35' && setR.outMaster === '35%' && setR.music === '0' && setR.outMusic === '0%' && setR.sfx === '60' && setR.outSfx === '60%' && setR.qualityActive === 'low' && setR.shake === 'false' && setR.touchActive === 'always', setR);

  // Reset: two-step confirmation
  await page.click('#set-reset');
  await page.waitForTimeout(150);
  const armed = await page.evaluate((key) => ({
    cls: document.getElementById('set-reset').className,
    noteCls: document.getElementById('set-reset-note').className,
    noteDisplay: getComputedStyle(document.getElementById('set-reset-note')).display,
    noteText: document.getElementById('set-reset-note').textContent,
    money: window.__game.save.money,
    lsMoney: JSON.parse(localStorage.getItem(key)).money,
    owned: window.__game.save.ownedBikes.length,
  }), SAVE_KEY);
  check('first RESET click only arms confirmation', armed.cls.includes('is-armed') && armed.noteCls.includes('is-visible') && armed.noteDisplay !== 'none' && /confirm/i.test(armed.noteText) && armed.money === 37150 && armed.lsMoney === 37150 && armed.owned === 2, armed);
  await page.click('#set-reset');
  await page.waitForTimeout(280);
  const gReset = await readGame(page);
  const toastsReset = (await getRec(page)).toasts;
  const resetDom = await page.evaluate(() => ({
    master: document.getElementById('out-master').textContent, masterVal: document.getElementById('set-master').value,
    qualityActive: document.querySelector('#set-quality .is-active')?.dataset.quality,
    shake: document.getElementById('set-shake').getAttribute('aria-checked'),
    touchActive: document.querySelector('#set-touch .is-active')?.dataset.touchmode,
    touchOn: document.body.classList.contains('touch-on'),
    resolved: window.__game.resolvedQuality, shadows: window.__game.env.shadowsEnabled,
    armed: document.getElementById('set-reset').classList.contains('is-armed'),
    noteVisible: document.getElementById('set-reset-note').classList.contains('is-visible'),
    profile: [...document.querySelectorAll('#profile-stats .profile-stat')].map((p) => p.querySelector('strong').textContent),
    audio: { master: window.__game.audio.settings.master, music: window.__game.audio.settings.music, sfx: window.__game.audio.settings.sfx },
    run: window.__game.run, mode: window.__game.mode, mission: window.__game.mission,
  }));
  check('second RESET click restores default save + localStorage', JSON.stringify(gReset.save) === JSON.stringify(DEFAULTS) && JSON.stringify(gReset.ls) === JSON.stringify(DEFAULTS), { save: gReset.save, lsMoney: gReset.ls?.money });
  check('reset toast shown', toastsReset.some((t) => t.text === 'All progress has been reset.' && t.cls.includes('tone-info')), toastsReset.map((t) => t.text));
  check('settings UI + runtime return to defaults after reset', resetDom.master === '80%' && resetDom.masterVal === '80' && resetDom.qualityActive === 'auto' && resetDom.resolved === 'high' && resetDom.shadows === true && resetDom.shake === 'true' && resetDom.touchActive === 'auto' && resetDom.touchOn === false && resetDom.armed === false && resetDom.noteVisible === false && resetDom.audio.master === 0.8 && resetDom.audio.music === 0.4 && resetDom.audio.sfx === 0.85 && resetDom.run === null && resetDom.mode === 'endless' && resetDom.mission === null, resetDom);
  check('profile stats cleared after reset', resetDom.profile.join('|') === '0|0 m|0|0|0 / 12|x1', resetDom.profile);

  await page.click('#screen-settings [data-action="back-to-menu"]');
  await waitMenu(page);
  await page.waitForTimeout(420);
  const miReset = await menuInfo(page);
  check('menu returns to fresh-save state after reset', miReset.money.join() === '$0' && miReset.bikeName === 'Suzuki GSX-R 600' && miReset.careerSub === '0 / 12 completed · Next: First Ride' && miReset.endlessSub === 'Free roam · no time limit' && miReset.trialSub === '60 seconds · chase the high score' && miReset.bestScore === '0' && miReset.bestDist === '0 m', miReset);

  reportErrors('desktop session', errs);
  await ctx.close();
}
