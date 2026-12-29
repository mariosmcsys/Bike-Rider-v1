// localStorage persistence: money, bikes, upgrades, missions and settings.

const SAVE_KEY = 'apex_rider_save_v1';

export function defaultSave() {
  return {
    version: 1,
    money: 0,
    selectedBike: 'corsa150',
    ownedBikes: ['corsa150'],
    upgrades: {}, // bikeId -> { engine, brakes, handling }
    missions: { completed: [] },
    best: {
      endless: { score: 0, distance: 0 },
      timetrial: { score: 0, distance: 0 },
    },
    stats: { runs: 0, totalDistance: 0, totalOvertakes: 0, crashes: 0, bestCombo: 0 },
    settings: {
      master: 0.8,
      music: 0.4,
      sfx: 0.85,
      quality: 'auto',
      shake: true,
      touch: 'auto',
    },
    tutorialSeen: false,
  };
}

function num(v, fallback, min = -Infinity, max = Infinity) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

/** Deep-ish merge of a loaded save onto defaults, sanitising every field. */
export function normalizeSave(raw) {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;

  const save = defaultSave();
  save.money = Math.max(0, Math.floor(num(raw.money, 0)));
  save.selectedBike = typeof raw.selectedBike === 'string' ? raw.selectedBike : d.selectedBike;
  if (Array.isArray(raw.ownedBikes)) {
    const owned = new Set(raw.ownedBikes.filter((b) => typeof b === 'string'));
    owned.add('corsa150');
    save.ownedBikes = [...owned];
  }
  if (!save.ownedBikes.includes(save.selectedBike)) save.selectedBike = 'corsa150';

  if (raw.upgrades && typeof raw.upgrades === 'object') {
    for (const [bikeId, up] of Object.entries(raw.upgrades)) {
      if (!up || typeof up !== 'object') continue;
      save.upgrades[bikeId] = {
        engine: Math.floor(num(up.engine, 0, 0, 5)),
        brakes: Math.floor(num(up.brakes, 0, 0, 5)),
        handling: Math.floor(num(up.handling, 0, 0, 5)),
      };
    }
  }

  if (raw.missions && Array.isArray(raw.missions.completed)) {
    save.missions.completed = [...new Set(raw.missions.completed.filter((n) => Number.isInteger(n)))];
  }

  if (raw.best && typeof raw.best === 'object') {
    for (const mode of ['endless', 'timetrial']) {
      const b = raw.best[mode];
      if (b && typeof b === 'object') {
        save.best[mode] = {
          score: Math.max(0, Math.floor(num(b.score, 0))),
          distance: Math.max(0, num(b.distance, 0)),
        };
      }
    }
  }

  if (raw.stats && typeof raw.stats === 'object') {
    for (const k of Object.keys(save.stats)) {
      save.stats[k] = Math.max(0, num(raw.stats[k], 0));
    }
  }

  if (raw.settings && typeof raw.settings === 'object') {
    const s = raw.settings;
    save.settings.master = num(s.master, d.settings.master, 0, 1);
    save.settings.music = num(s.music, d.settings.music, 0, 1);
    save.settings.sfx = num(s.sfx, d.settings.sfx, 0, 1);
    save.settings.quality = ['auto', 'low', 'medium', 'high'].includes(s.quality) ? s.quality : 'auto';
    save.settings.shake = typeof s.shake === 'boolean' ? s.shake : true;
    save.settings.touch = ['auto', 'always', 'off'].includes(s.touch) ? s.touch : 'auto';
  }

  save.tutorialSeen = Boolean(raw.tutorialSeen);
  return save;
}

export function loadSave() {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (!text) return defaultSave();
    return normalizeSave(JSON.parse(text));
  } catch (err) {
    console.warn('[Storage] Could not read save, starting fresh.', err);
    return defaultSave();
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch (err) {
    console.warn('[Storage] Could not write save.', err);
    return false;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (err) {
    console.warn('[Storage] Could not clear save.', err);
  }
}

export { SAVE_KEY };
