// End-to-end test suite for Apex Rider.
// Runs in real Chrome (Playwright + CDP) at desktop 1440x900 and mobile 390x844 (touch).
//
// Usage:
//   node tests/e2e.mjs                              (expects server at http://127.0.0.1:5173/)
//   APP_URL=http://127.0.0.1:4173/ node tests/e2e.mjs   (against a production preview build)
//
// Screenshots are written to tests/shots/e2e/. Exit code is non-zero on any failure.

import { chromium } from 'playwright-core';
import { URL, EXE } from './e2e/lib.mjs';
import * as lib from './e2e/lib.mjs';
import { runDesktop } from './e2e/desktop.mjs';
import { runMobile } from './e2e/mobile.mjs';

// Make the shared check/summary helpers available on the lib namespace object.
const { check, summary } = lib;

async function reachable(url) {
  try {
    const res = await fetch(url);
    return res.ok || res.status < 500;
  } catch {
    return false;
  }
}

console.log(`Apex Rider e2e — ${URL}`);
if (!(await reachable(URL))) {
  console.error(`\nCannot reach ${URL}. Start the dev server (npm run dev) or preview server (npm run preview) first.`);
  process.exit(2);
}
if (!(await import('node:fs')).existsSync(EXE)) {
  console.error(`\nNo Chrome/Edge executable found at ${EXE}.`);
  process.exit(2);
}

const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--disable-dev-shm-usage',
    '--mute-audio',
  ],
});

let crashed = null;
try {
  await runDesktop(browser);
  await runMobile(browser);
} catch (err) {
  crashed = err;
  console.error('\nUNEXPECTED TEST ERROR:', err && err.stack ? err.stack : err);
} finally {
  await browser.close();
}

if (crashed) {
  check('suite runs to completion without unexpected errors', false, String(crashed && crashed.message ? crashed.message : crashed));
}

const { passed, failed, failures } = summary();
console.log(failed === 0 ? '\nALL CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
