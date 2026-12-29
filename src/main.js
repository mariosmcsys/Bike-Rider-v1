// Entry point: bundles fonts + styles, creates the game and UI, and starts the loop.

import '@fontsource/orbitron/600.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';

import './styles/base.css';
import './styles/ui.css';
import './styles/hud.css';

import { Game } from './core/Game.js';
import { UIManager } from './ui/UIManager.js';

const canvas = document.getElementById('game-canvas');

function showFatalError(err) {
  console.error('[Apex Rider] Failed to start:', err);
  const loader = document.getElementById('screen-loading');
  if (loader) {
    loader.classList.add('is-active');
    loader.classList.remove('is-done');
    const text = document.getElementById('loader-text');
    if (text) {
      text.textContent = 'Could not start the 3D engine. Please enable WebGL / hardware acceleration and reload.';
      text.classList.add('is-error');
    }
  }
}

try {
  const game = new Game(canvas);
  const ui = new UIManager(game);
  game.attachUI(ui);

  // Debug / automated-test hooks
  window.__game = game;
  window.__ui = ui;

  game.boot();
} catch (err) {
  showFatalError(err);
}
