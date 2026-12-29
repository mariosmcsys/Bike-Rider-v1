// Unified keyboard + touch input. Steering is -1 (left) .. +1 (right).

const KEY_LEFT = new Set(['KeyA', 'ArrowLeft']);
const KEY_RIGHT = new Set(['KeyD', 'ArrowRight']);
const KEY_UP = new Set(['KeyW', 'ArrowUp']);
const KEY_DOWN = new Set(['KeyS', 'ArrowDown']);
const KEY_PAUSE = new Set(['Escape', 'KeyP']);

const GAME_KEYS = new Set([
  'KeyA',
  'KeyD',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'ArrowUp',
  'KeyS',
  'ArrowDown',
  'Space',
]);

export class Input {
  constructor() {
    this.keys = { left: false, right: false, up: false, down: false };
    /** Touch pointers per action so multi-touch works reliably. */
    this.touch = {
      left: new Set(),
      right: new Set(),
      gas: new Set(),
      brake: new Set(),
    };
    /** When true, keys that control the bike also preventDefault (stops page scrolling). */
    this.capture = false;
    /** Called when Escape / P is pressed. */
    this.onPause = null;
    /** Called on every interaction gesture (used to unlock audio). */
    this.onGesture = null;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerdown', () => this.onGesture && this.onGesture(), { passive: true });
  }

  _onKeyDown(e) {
    if (e.repeat) {
      if (this.capture && GAME_KEYS.has(e.code)) e.preventDefault();
      return;
    }
    if (this.onGesture) this.onGesture();

    if (KEY_PAUSE.has(e.code)) {
      if (this.capture) {
        e.preventDefault();
        if (this.onPause) this.onPause();
      }
      return;
    }

    if (KEY_LEFT.has(e.code)) this.keys.left = true;
    else if (KEY_RIGHT.has(e.code)) this.keys.right = true;
    else if (KEY_UP.has(e.code)) this.keys.up = true;
    else if (KEY_DOWN.has(e.code)) this.keys.down = true;
    else if (e.code === 'Space') {
      /* reserved */
    }

    if (this.capture && GAME_KEYS.has(e.code)) e.preventDefault();
  }

  _onKeyUp(e) {
    if (KEY_LEFT.has(e.code)) this.keys.left = false;
    else if (KEY_RIGHT.has(e.code)) this.keys.right = false;
    else if (KEY_UP.has(e.code)) this.keys.up = false;
    else if (KEY_DOWN.has(e.code)) this.keys.down = false;
  }

  _onBlur() {
    this.reset();
  }

  /** Bind all `[data-touch]` buttons inside a root element. */
  bindTouchControls(root) {
    const buttons = root.querySelectorAll('[data-touch]');
    buttons.forEach((btn) => {
      const action = btn.dataset.touch;
      const pointers = this.touch[action];
      if (!pointers) return;

      const press = (e) => {
        e.preventDefault();
        if (this.onGesture) this.onGesture();
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        pointers.add(e.pointerId);
        btn.classList.add('is-pressed');
      };
      const release = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size === 0) btn.classList.remove('is-pressed');
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  /** Clear every held key and touch. */
  reset() {
    this.keys.left = this.keys.right = this.keys.up = this.keys.down = false;
    for (const set of Object.values(this.touch)) set.clear();
    document.querySelectorAll('.touch-btn.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
  }

  get steer() {
    const left = this.keys.left || this.touch.left.size > 0;
    const right = this.keys.right || this.touch.right.size > 0;
    return (right ? 1 : 0) - (left ? 1 : 0);
  }

  get throttle() {
    return this.keys.up || this.touch.gas.size > 0;
  }

  get brake() {
    return this.keys.down || this.touch.brake.size > 0;
  }
}
