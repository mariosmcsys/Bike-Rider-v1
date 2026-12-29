// Quick smoke test: boots the app, visits each screen and captures screenshots.
// Usage: node tests/smoke.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.env.APP_URL || 'http://127.0.0.1:5173/';
const EXE = fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const SHOTS = path.resolve('tests/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const logs = [];
const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
page.on('response', (r) => {
  if (r.status() >= 400) logs.push(`[http ${r.status()}] ${r.url()}`);
});
page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));

const shot = async (name) => {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  console.log('shot:', name);
};

const t0 = Date.now();
await page.goto(URL, { waitUntil: 'domcontentloaded' });
try {
  await page.waitForFunction(() => window.__game && window.__game.booted, null, { timeout: 15000 });
} catch (e) {
  console.log('BOOT TIMEOUT');
}
console.log('boot ms:', Date.now() - t0);
await page.waitForTimeout(1200);

const info = await page.evaluate(() => {
  const g = window.__game;
  return {
    hasGame: !!g,
    state: g?.state,
    screen: g?.screen,
    quality: g?.resolvedQuality,
    renderer: g?.renderer?.info?.render,
    ctxLost: g?.renderer?.getContext()?.isContextLost?.(),
  };
});
console.log('info:', JSON.stringify(info));

await shot('01-menu-desktop');

async function click(sel) {
  await page.click(sel);
  await page.waitForTimeout(700);
}

await click('#menu-career');
await shot('02-missions-desktop');
await click('#screen-missions [data-action="back-to-menu"]');
await click('#menu-garage');
await shot('03-garage-desktop');
await page.waitForTimeout(500);
await click('#screen-garage [data-action="back-to-menu"]');
await click('#menu-settings');
await shot('04-settings-desktop');
await click('#screen-settings [data-action="back-to-menu"]');

await click('#menu-endless');
await page.waitForTimeout(2500);
const runInfo = await page.evaluate(() => {
  const g = window.__game;
  const r = g.run;
  return r ? { state: g.state, screen: g.screen, v: r.v, x: r.x, distance: r.distance, traffic: g.traffic.active.length, own: g.traffic.ownCount, onc: g.traffic.oncomingCount } : { state: g.state, screen: g.screen };
});
console.log('run:', JSON.stringify(runInfo));
await shot('05-run-desktop');
await page.waitForTimeout(1500);
await shot('06-run-desktop-b');

console.log('--- logs ---');
console.log(logs.length ? logs.join('\n') : '(none)');
await browser.close();
