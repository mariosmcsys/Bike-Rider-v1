// Procedural WebAudio sound: engine, wind, UI + gameplay SFX and a lightweight synth music loop.

const MUSIC_BPM = 104;
const STEP_DUR = 60 / MUSIC_BPM / 4; // 16th note

// One bar per chord: Am - F - C - G
const CHORDS = [
  { bass: 110.0, notes: [220.0, 261.63, 329.63] }, // A2 | A3 C4 E4
  { bass: 87.31, notes: [174.61, 220.0, 261.63] }, // F2 | F3 A3 C4
  { bass: 130.81, notes: [196.0, 261.63, 329.63] }, // C3 | G3 C4 E4
  { bass: 98.0, notes: [196.0, 246.94, 293.66] }, // G2 | G3 B3 D4
];
// Arp note offsets (indices into an extended chord) per 16th step; -1 = rest.
const ARP_PATTERN = [0, -1, -1, 2, -1, -1, 1, -1, 0, -1, 2, -1, -1, 1, -1, -1];

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.settings = { master: 0.8, music: 0.4, sfx: 0.85 };
    this.engineOn = false;
    this.paused = false;

    this._musicTimer = null;
    this._musicStep = 0;
    this._nextNoteTime = 0;

    this._engine = null;
    this._wind = null;
  }

  /** Must be called from a user gesture at least once. Safe to call repeatedly. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._buildGraph();
      this.ready = true;
      this.setVolumes(this.settings);
      this._startMusic();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (err) {
      console.warn('[Audio] WebAudio unavailable:', err);
      this.ctx = null;
      this.ready = false;
    }
  }

  setVolumes({ master, music, sfx }) {
    if (master !== undefined) this.settings.master = master;
    if (music !== undefined) this.settings.music = music;
    if (sfx !== undefined) this.settings.sfx = sfx;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.master, t, 0.04);
    this.musicBus.gain.setTargetAtTime(this.settings.music * 0.55 * (this.paused ? 0.5 : 1), t, 0.08);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, 0.04);
  }

  setPaused(paused) {
    this.paused = paused;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.settings.music * 0.55 * (paused ? 0.45 : 1), t, 0.1);
    if (paused) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      this.windGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.settings.master;
    // Gentle limiter so stacked SFX never clip harshly.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.settings.music * 0.55;
    this.musicBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.settings.sfx;
    this.sfxBus.connect(this.master);

    // ---- Shared white noise buffer ----
    const len = ctx.sampleRate * 2;
    this._noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // ---- Engine ----
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 480;
    this.engineFilter.Q.value = 1.4;

    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 52;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 26;
    const g1 = ctx.createGain();
    g1.gain.value = 0.55;
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    this.engineOsc1.connect(g1);
    this.engineOsc2.connect(g2);
    g1.connect(this.engineFilter);
    g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxBus);
    this.engineOsc1.start();
    this.engineOsc2.start();

    // ---- Wind ----
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this._noiseBuffer;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 680;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxBus);
    windSrc.start();
  }

  // ------------------------------------------------------------------ Engine

  startEngine() {
    this.engineOn = true;
    if (this.ready) this.engineGain.gain.setTargetAtTime(0.06, this.ctx.currentTime, 0.1);
  }

  stopEngine() {
    this.engineOn = false;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.12);
    this.windGain.gain.setTargetAtTime(0, t, 0.12);
  }

  /** speedFrac 0..1, throttle 0/1, rpmFrac 0..1 (after fake gearbox). */
  updateEngine(speedFrac, throttle, rpmFrac) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const active = this.engineOn && !this.paused;
    const freq = 44 + rpmFrac * 122 + speedFrac * 14;
    const gain = active ? 0.05 + throttle * 0.055 + rpmFrac * 0.04 : 0;
    this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.035);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.035);
    this.engineFilter.frequency.setTargetAtTime(300 + rpmFrac * 2100 + throttle * 800, t, 0.05);
    this.engineGain.gain.setTargetAtTime(gain, t, 0.07);

    const windGain = active ? Math.pow(speedFrac, 1.7) * 0.22 : 0;
    this.windGain.gain.setTargetAtTime(windGain, t, 0.12);
    this.windFilter.frequency.setTargetAtTime(520 + speedFrac * 1300, t, 0.12);
  }

  // -------------------------------------------------------------------- SFX

  _tone(freq, dur, { type = 'sine', vol = 0.15, when = 0, slideTo = null, bus = null } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(bus || this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _noise(dur, { vol = 0.2, type = 'lowpass', f0 = 1200, f1 = null, q = 0.8, when = 0, bus = null } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(f0, t);
    if (f1) filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(bus || this.sfxBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.03);
  }

  uiClick() {
    this._tone(560, 0.06, { type: 'triangle', vol: 0.09 });
    this._tone(840, 0.08, { type: 'triangle', vol: 0.06, when: 0.035 });
  }

  uiBack() {
    this._tone(420, 0.08, { type: 'triangle', vol: 0.08, slideTo: 300 });
  }

  error() {
    this._tone(170, 0.16, { type: 'square', vol: 0.07 });
    this._tone(140, 0.18, { type: 'square', vol: 0.06, when: 0.09 });
  }

  overtake(combo = 0) {
    const base = Math.min(880, 520 * Math.pow(1.05, combo));
    this._tone(base, 0.11, { type: 'triangle', vol: 0.09 });
    this._tone(base * 1.5, 0.13, { type: 'triangle', vol: 0.075, when: 0.055 });
  }

  nearMiss(strong = false) {
    this._noise(strong ? 0.34 : 0.26, { type: 'bandpass', vol: strong ? 0.26 : 0.2, f0: 650, f1: 2800, q: 1.1 });
    const base = strong ? 760 : 660;
    this._tone(base, 0.12, { type: 'triangle', vol: 0.11, when: 0.03 });
    this._tone(base * 1.25, 0.14, { type: 'triangle', vol: 0.1, when: 0.1 });
    if (strong) this._tone(base * 1.5, 0.2, { type: 'triangle', vol: 0.11, when: 0.17 });
  }

  closeRide() {
    this._tone(880, 0.07, { type: 'sine', vol: 0.06 });
    this._tone(1174, 0.09, { type: 'sine', vol: 0.055, when: 0.06 });
  }

  comboUp(level) {
    const f = 440 * Math.pow(1.12, Math.min(level, 10));
    this._tone(f, 0.09, { type: 'square', vol: 0.035 });
    this._tone(f * 1.5, 0.12, { type: 'triangle', vol: 0.07, when: 0.05 });
  }

  crash() {
    this._noise(0.75, { type: 'lowpass', vol: 0.55, f0: 2400, f1: 180 });
    this._noise(0.32, { type: 'bandpass', vol: 0.3, f0: 2600, f1: 900, q: 2.5, when: 0.02 });
    this._tone(120, 0.65, { type: 'sine', vol: 0.42, slideTo: 34 });
    this._tone(310, 0.35, { type: 'sawtooth', vol: 0.1, slideTo: 70, when: 0.03 });
  }

  missionComplete() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone(f, 0.3, { type: 'triangle', vol: 0.13, when: i * 0.095 });
      this._tone(f * 2, 0.22, { type: 'sine', vol: 0.05, when: i * 0.095 });
    });
  }

  missionFail() {
    this._tone(392, 0.26, { type: 'triangle', vol: 0.12 });
    this._tone(311, 0.32, { type: 'triangle', vol: 0.12, when: 0.2 });
    this._tone(233, 0.5, { type: 'triangle', vol: 0.12, when: 0.42 });
  }

  purchase() {
    [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => {
      this._tone(f, 0.22, { type: 'triangle', vol: 0.11, when: i * 0.065 });
    });
    this._noise(0.35, { type: 'highpass', vol: 0.06, f0: 5200, when: 0.02 });
  }

  timeUp() {
    this._tone(880, 0.14, { type: 'square', vol: 0.07 });
    this._tone(660, 0.3, { type: 'square', vol: 0.07, when: 0.16 });
  }

  // ------------------------------------------------------------------ Music

  _startMusic() {
    if (!this.ready || this._musicTimer) return;
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.15;
    this._musicTimer = setInterval(() => this._musicTick(), 90);
  }

  _musicTick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ahead = 0.28;
    let guard = 0;
    while (this._nextNoteTime < this.ctx.currentTime + ahead && guard++ < 16) {
      this._scheduleStep(this._musicStep, this._nextNoteTime);
      this._nextNoteTime += STEP_DUR;
      this._musicStep = (this._musicStep + 1) % 64;
    }
  }

  _scheduleStep(step, t) {
    const ctx = this.ctx;
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const chord = CHORDS[bar % CHORDS.length];
    const bus = this.musicBus;

    // Pad chord at start of each bar
    if (s === 0) {
      chord.notes.forEach((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        const osc2 = ctx.createOscillator();
        osc2.type = 'sawtooth';
        osc2.frequency.value = f * 0.5;
        osc2.detune.value = 4 + i * 2;
        const g = ctx.createGain();
        const dur = STEP_DUR * 16;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.038, t + 0.35);
        g.gain.setValueAtTime(0.038, t + dur - 0.25);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.35);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 900;
        osc.connect(g);
        osc2.connect(g);
        g.connect(filt);
        filt.connect(bus);
        osc.start(t);
        osc.stop(t + dur + 0.4);
        osc2.start(t);
        osc2.stop(t + dur + 0.4);
      });
    }

    // Bass pulse on 8ths
    if (s % 2 === 0) {
      const octave = s === 6 || s === 14 ? 2 : 1;
      const f = chord.bass * octave;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(560, t);
      filt.frequency.exponentialRampToValueAtTime(160, t + STEP_DUR * 1.7);
      filt.Q.value = 2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.15, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + STEP_DUR * 1.8);
      osc.connect(filt);
      filt.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + STEP_DUR * 2);
    }

    // Arp pluck
    const arpIdx = ARP_PATTERN[s];
    if (arpIdx >= 0) {
      const ext = [...chord.notes, chord.notes[0] * 2, chord.notes[1] * 2];
      const f = ext[Math.min(arpIdx, ext.length - 1)] * 2;
      this._tone(f, 0.22, { type: 'triangle', vol: 0.036, when: Math.max(0, t - ctx.currentTime), bus });
    }

    // Soft kick on 1 and 3
    if (s === 0 || s === 8) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.24);
    }

    // Hats on offbeat 8ths
    if (s % 4 === 2) {
      this._noise(0.05, { type: 'highpass', vol: 0.035, f0: 6500, when: Math.max(0, t - ctx.currentTime), bus });
    }
  }
}
