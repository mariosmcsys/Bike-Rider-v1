// Static HTML templates for every screen. Dynamic lists are rendered by UIManager.

import { icon } from './icons.js';

const GAUGE_LEN = 234.6;

export function buildUI() {
  return `
  <!-- ======================================================= GAMEPLAY HUD -->
  <div id="hud" class="hud is-hidden" aria-hidden="true">
    <div class="hud-top">
      <div class="speedo" id="speedo">
        <svg class="speedo-svg" viewBox="0 0 160 118" aria-hidden="true">
          <defs>
            <linearGradient id="speedGrad" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stop-color="#3ee0ff" />
              <stop offset="0.55" stop-color="#ffb347" />
              <stop offset="1" stop-color="#ff5a2a" />
            </linearGradient>
          </defs>
          <path class="speedo-track" d="M 18.2 100.6 A 64 64 0 1 1 141.8 100.6" />
          <path class="speedo-fill" id="speedo-arc" d="M 18.2 100.6 A 64 64 0 1 1 141.8 100.6" stroke="url(#speedGrad)" stroke-dasharray="${GAUGE_LEN}" stroke-dashoffset="${GAUGE_LEN}" />
        </svg>
        <div class="speedo-readout">
          <div class="speedo-num" id="hud-speed">0</div>
          <div class="speedo-unit">KM/H</div>
        </div>
        <div class="speedo-mode" id="hud-throttle">CRUISE</div>
      </div>

      <div class="hud-objective" id="hud-objective">
        <div class="objective-row">
          <span class="objective-label" id="hud-obj-label">ENDLESS RIDE</span>
          <span class="objective-value" id="hud-obj-value">0 m</span>
        </div>
        <div class="progress"><div class="progress-fill" id="hud-obj-fill"></div></div>
        <div class="objective-sub" id="hud-obj-sub"></div>
      </div>

      <div class="hud-right">
        <button class="hud-pause" id="btn-pause" aria-label="Pause game" title="Pause (Esc)">${icon('pause')}</button>
        <div class="hud-stats">
          <div class="hud-stat hud-stat-score">
            <span class="hud-stat-label">SCORE</span>
            <span class="hud-stat-value" id="hud-score">0</span>
          </div>
          <div class="hud-stat">
            <span class="hud-stat-label">DISTANCE</span>
            <span class="hud-stat-value" id="hud-distance">0 m</span>
          </div>
          <div class="hud-stat hud-stat-cash">
            <span class="hud-stat-label">RUN CASH</span>
            <span class="hud-stat-value" id="hud-cash">$0</span>
          </div>
        </div>
      </div>
    </div>

    <div class="hud-combo is-hidden" id="hud-combo">
      <span class="combo-x" id="hud-combo-x">x2</span>
      <span class="combo-label">COMBO</span>
    </div>

    <div class="hud-popups" id="hud-popups" aria-live="off"></div>

    <div class="hud-hint is-hidden" id="hud-hint">
      <span class="hint-desktop"><b>A</b><b>D</b> or <b>←</b><b>→</b> steer <i></i> <b>W</b> / <b>↑</b> throttle <i></i> <b>S</b> / <b>↓</b> brake <i></i> <b>Esc</b> pause</span>
      <span class="hint-touch">Use the controls below — hold <b>GAS</b> to go full throttle</span>
    </div>

    <div class="touch-controls" id="touch-controls">
      <div class="touch-steer">
        <button class="touch-btn touch-steer-btn" data-touch="left" aria-label="Steer left">${icon('arrowLeft')}</button>
        <button class="touch-btn touch-steer-btn" data-touch="right" aria-label="Steer right">${icon('arrowRight')}</button>
      </div>
      <div class="touch-pedals">
        <button class="touch-btn touch-brake-btn" data-touch="brake" aria-label="Brake">${icon('brake')}<span>BRAKE</span></button>
        <button class="touch-btn touch-gas-btn" data-touch="gas" aria-label="Accelerate">${icon('gas')}<span>GAS</span></button>
      </div>
    </div>
  </div>

  <!-- ======================================================= LOADING -->
  <section class="screen screen-loading is-active" id="screen-loading">
    <div class="loader">
      <div class="logo-kicker">HIGHWAY TRAFFIC RACING</div>
      <div class="loader-logo"><span>APEX</span><em>RIDER</em></div>
      <div class="loader-bar"><div class="loader-fill" id="loader-fill"></div></div>
      <div class="loader-text" id="loader-text">Warming up the highway…</div>
    </div>
  </section>

  <!-- ======================================================= MAIN MENU -->
  <section class="screen screen-menu" id="screen-menu">
    <div class="menu-left">
      <div class="menu-logo">
        <div class="logo-kicker">HIGHWAY TRAFFIC RACING</div>
        <h1 class="logo-title"><span>APEX</span><em>RIDER</em></h1>
      </div>
      <nav class="menu-nav" aria-label="Main menu">
        <button class="menu-btn menu-btn-primary" id="menu-career">
          <span class="menu-btn-icon">${icon('trophy')}</span>
          <span class="menu-btn-text">
            <span class="menu-btn-title">CAREER</span>
            <span class="menu-btn-sub" id="menu-career-sub">12 missions</span>
          </span>
          <span class="menu-btn-arrow">${icon('chevronRight')}</span>
        </button>
        <button class="menu-btn" id="menu-endless">
          <span class="menu-btn-icon">${icon('infinity')}</span>
          <span class="menu-btn-text">
            <span class="menu-btn-title">ENDLESS RIDE</span>
            <span class="menu-btn-sub" id="menu-endless-sub">Free roam · no time limit</span>
          </span>
          <span class="menu-btn-arrow">${icon('chevronRight')}</span>
        </button>
        <button class="menu-btn" id="menu-timetrial">
          <span class="menu-btn-icon">${icon('timer')}</span>
          <span class="menu-btn-text">
            <span class="menu-btn-title">TIME TRIAL</span>
            <span class="menu-btn-sub" id="menu-timetrial-sub">60 seconds · chase the high score</span>
          </span>
          <span class="menu-btn-arrow">${icon('chevronRight')}</span>
        </button>
        <div class="menu-row">
          <button class="menu-btn menu-btn-small" id="menu-garage">
            <span class="menu-btn-icon">${icon('garage')}</span>
            <span class="menu-btn-text"><span class="menu-btn-title">GARAGE</span></span>
          </button>
          <button class="menu-btn menu-btn-small" id="menu-settings">
            <span class="menu-btn-icon">${icon('settings')}</span>
            <span class="menu-btn-text"><span class="menu-btn-title">SETTINGS</span></span>
          </button>
        </div>
      </nav>
      <div class="menu-foot hint-desktop">
        <b>A</b><b>D</b> steer <i></i> <b>W</b> throttle <i></i> <b>S</b> brake <i></i> <b>Esc</b> pause
      </div>
      <div class="menu-foot hint-touch">Touch controls appear while riding</div>
    </div>

    <div class="menu-right">
      <div class="money-chip" title="Your cash">
        ${icon('coin')}<span data-bind="money">$0</span>
      </div>
      <button class="bike-chip" id="menu-bike-chip" aria-label="Open garage">
        <span class="bike-chip-info">
          <span class="bike-chip-label">CURRENT BIKE</span>
          <span class="bike-chip-name" id="menu-bike-name">Corsa 150</span>
        </span>
        <span class="bike-chip-go">${icon('garage')}</span>
      </button>
    </div>

    <div class="menu-record">
      <div class="record-item"><span>BEST SCORE</span><strong id="menu-best-score">0</strong></div>
      <div class="record-sep"></div>
      <div class="record-item"><span>BEST DISTANCE</span><strong id="menu-best-distance">0 m</strong></div>
    </div>
  </section>

  <!-- ======================================================= CAREER / MISSIONS -->
  <section class="screen screen-page" id="screen-missions">
    <header class="page-head">
      <button class="btn btn-ghost btn-back" data-action="back-to-menu">${icon('back')}<span>MENU</span></button>
      <div class="page-title">
        <span class="page-kicker">CAREER MODE</span>
        <h2>MISSIONS</h2>
      </div>
      <div class="money-chip">${icon('coin')}<span data-bind="money">$0</span></div>
    </header>
    <div class="missions-wrap">
      <div class="missions-summary panel">
        <div class="summary-copy">
          <strong id="missions-progress-text">0 / 12 completed</strong>
          <span>Complete each mission in a single run. Crashing fails the mission, but you keep your run cash.</span>
        </div>
        <div class="progress progress-lg"><div class="progress-fill" id="missions-progress-fill"></div></div>
      </div>
      <div class="missions-grid" id="missions-grid"></div>
    </div>
  </section>

  <!-- ======================================================= GARAGE -->
  <section class="screen screen-garage" id="screen-garage">
    <header class="page-head garage-head">
      <button class="btn btn-ghost btn-back" data-action="back-to-menu">${icon('back')}<span>MENU</span></button>
      <div class="page-title">
        <span class="page-kicker">COLLECTION · TUNING</span>
        <h2>GARAGE</h2>
      </div>
      <div class="money-chip">${icon('coin')}<span data-bind="money">$0</span></div>
    </header>

    <div class="garage-layout">
      <aside class="panel garage-bikes">
        <div class="panel-title">MOTORCYCLES</div>
        <div class="bike-list" id="garage-bike-list"></div>
      </aside>

      <section class="garage-stage" id="garage-stage" aria-label="3D motorcycle preview — drag to rotate">
        <div class="stage-drag" id="garage-drag">${icon('steering')}<span>DRAG TO ROTATE</span></div>
      </section>

      <section class="stage-card panel">
        <div class="stage-main">
          <div class="stage-title">
            <span class="stage-tag" id="garage-bike-tag">Street Starter</span>
            <h3 id="garage-bike-name">Corsa 150</h3>
          </div>
          <p class="stage-blurb" id="garage-bike-blurb"></p>
        </div>
        <div class="stage-actions">
          <button class="btn btn-primary" id="garage-select-btn">SELECTED</button>
          <button class="btn btn-buy" id="garage-buy-btn">BUY</button>
        </div>
        <div class="stage-stats" id="garage-stats"></div>
      </section>

      <aside class="panel garage-upgrades">
        <div class="panel-title">UPGRADES <span class="panel-title-note">for selected bike</span></div>
        <div class="upgrade-list" id="garage-upgrades"></div>
        <div class="garage-tip">${icon('info')}<span>Upgrades apply to the motorcycle you are viewing. Switch bikes to tune another machine.</span></div>
      </aside>
    </div>
  </section>

  <!-- ======================================================= SETTINGS -->
  <section class="screen screen-page" id="screen-settings">
    <header class="page-head">
      <button class="btn btn-ghost btn-back" data-action="back-to-menu">${icon('back')}<span>MENU</span></button>
      <div class="page-title">
        <span class="page-kicker">SYSTEM</span>
        <h2>SETTINGS</h2>
      </div>
      <div class="money-chip">${icon('coin')}<span data-bind="money">$0</span></div>
    </header>

    <div class="settings-wrap">
      <div class="settings-grid">
        <section class="panel settings-panel">
          <div class="panel-title">AUDIO</div>
          <label class="setting-slider">
            <div class="setting-head"><span>Master Volume</span><output id="out-master">80%</output></div>
            <input type="range" min="0" max="100" step="1" data-setting="master" id="set-master" />
          </label>
          <label class="setting-slider">
            <div class="setting-head"><span>Music</span><output id="out-music">40%</output></div>
            <input type="range" min="0" max="100" step="1" data-setting="music" id="set-music" />
          </label>
          <label class="setting-slider">
            <div class="setting-head"><span>Sound Effects &amp; Engine</span><output id="out-sfx">85%</output></div>
            <input type="range" min="0" max="100" step="1" data-setting="sfx" id="set-sfx" />
          </label>

          <div class="panel-title panel-title-gap">GRAPHICS</div>
          <div class="setting-row">
            <div class="setting-copy"><span>Graphics Quality</span><small>Resolution, shadows and effects</small></div>
            <div class="segmented" id="set-quality" role="group" aria-label="Graphics quality">
              <button data-quality="auto">Auto</button>
              <button data-quality="low">Low</button>
              <button data-quality="medium">Medium</button>
              <button data-quality="high">High</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-copy"><span>Camera Shake</span><small>High-speed rumble &amp; crash impact</small></div>
            <button class="toggle" id="set-shake" role="switch" aria-checked="true"><span></span></button>
          </div>

          <div class="panel-title panel-title-gap">CONTROLS</div>
          <div class="setting-row">
            <div class="setting-copy"><span>Touch Controls</span><small>On-screen steering &amp; pedals</small></div>
            <div class="segmented" id="set-touch" role="group" aria-label="Touch controls">
              <button data-touchmode="auto">Auto</button>
              <button data-touchmode="always">Always</button>
              <button data-touchmode="off">Off</button>
            </div>
          </div>
          <div class="controls-help">
            <div><b>Desktop</b><span><kbd>A</kbd><kbd>D</kbd> / <kbd>←</kbd><kbd>→</kbd> steer · <kbd>W</kbd> / <kbd>↑</kbd> throttle · <kbd>S</kbd> / <kbd>↓</kbd> brake · <kbd>Esc</kbd> pause</span></div>
            <div><b>Mobile</b><span>Hold the on-screen steering buttons and pedals. Multi-touch supported.</span></div>
          </div>
        </section>

        <section class="panel settings-panel">
          <div class="panel-title">RIDER PROFILE</div>
          <div class="profile-stats" id="profile-stats"></div>
          <div class="panel-title panel-title-gap">SAVE DATA</div>
          <p class="save-copy">Your cash, motorcycles, upgrades, mission progress and settings are saved automatically in this browser.</p>
          <button class="btn btn-danger btn-wide" id="set-reset">${icon('restart')}<span>RESET ALL PROGRESS</span></button>
          <div class="save-note" id="set-reset-note">Tap again to confirm — this cannot be undone.</div>
        </section>
      </div>
    </div>
  </section>

  <!-- ======================================================= PAUSE -->
  <section class="screen screen-modal" id="screen-pause">
    <div class="modal-card">
      <div class="modal-kicker">TAKE A BREATHER</div>
      <h2 class="modal-title">PAUSED</h2>
      <div class="pause-objective" id="pause-objective"></div>
      <div class="modal-actions">
        <button class="btn btn-primary btn-wide" data-action="resume">${icon('play')}<span>RESUME</span></button>
        <button class="btn btn-ghost btn-wide" data-action="restart">${icon('restart')}<span>RESTART RUN</span></button>
        <button class="btn btn-ghost btn-wide btn-danger-ghost" data-action="quit">${icon('home')}<span>QUIT TO MENU</span></button>
      </div>
      <div class="pause-controls hint-desktop"><kbd>A</kbd><kbd>D</kbd> steer · <kbd>W</kbd> throttle · <kbd>S</kbd> brake · <kbd>Esc</kbd> resume</div>
    </div>
  </section>

  <!-- ======================================================= GAME OVER -->
  <section class="screen screen-modal" id="screen-gameover">
    <div class="modal-card gameover-card">
      <div class="modal-kicker" id="gameover-kicker">RUN ENDED</div>
      <h2 class="modal-title" id="gameover-title">CRASHED</h2>
      <p class="gameover-sub" id="gameover-sub"></p>
      <div class="result-grid" id="gameover-stats"></div>
      <div class="reward-row" id="gameover-reward"></div>
      <div class="modal-actions gameover-actions">
        <button class="btn btn-primary" id="gameover-retry">${icon('restart')}<span>RETRY</span></button>
        <button class="btn btn-next is-hidden" id="gameover-next">${icon('flag')}<span>NEXT MISSION</span></button>
        <button class="btn btn-ghost" id="gameover-garage">${icon('garage')}<span>GARAGE</span></button>
        <button class="btn btn-ghost" id="gameover-menu">${icon('home')}<span>MENU</span></button>
      </div>
    </div>
  </section>
  `;
}
