// Motorcycle catalog + upgrade rules.

export const MAX_UPGRADE_LEVEL = 5;
export const UPGRADE_TYPES = ['engine', 'brakes', 'handling'];

export const UPGRADE_INFO = {
  engine: {
    name: 'Engine',
    icon: 'engine',
    desc: 'Top speed +4% · Acceleration +6% per level',
  },
  brakes: {
    name: 'Brakes',
    icon: 'brake',
    desc: 'Braking force +8% per level',
  },
  handling: {
    name: 'Handling',
    icon: 'handling',
    desc: 'Steering response +5.5% per level',
  },
};

const UPGRADE_BASE_COST = [450, 900, 1600, 2600, 4000];

export const BIKES = [
  {
    id: 'corsa150',
    name: 'Suzuki GSX-R 600',
    tag: 'Supersport Icon',
    price: 0,
    stats: { topSpeedKmh: 158, accel: 9.2, brake: 15.0, handling: 8.2 },
    blurb: 'The 2017 GSX-R 600 — light, flickable and forgiving. A perfect first ride for carving through highway traffic.',
    look: {
      style: 'sport',
      primary: 0x1f5fff,
      secondary: 0x101216,
      accent: 0xf4d21f,
      metal: 0xa7afb8,
      exhaust: 0x8a9199,
    },
  },
  {
    id: 'viper400',
    name: 'Viper 400',
    tag: 'City Predator',
    price: 3200,
    stats: { topSpeedKmh: 180, accel: 10.8, brake: 17.0, handling: 9.0 },
    blurb: 'Naked streetfighter with a punchy mid-range and razor-sharp turn-in.',
    look: {
      style: 'street',
      primary: 0x1f6bff,
      secondary: 0x101216,
      accent: 0xf5f7fb,
      metal: 0xb2b9c4,
      exhaust: 0x8b929c,
    },
  },
  {
    id: 'falcon600',
    name: 'Falcon 600',
    tag: 'Track Weapon',
    price: 8500,
    stats: { topSpeedKmh: 200, accel: 12.2, brake: 19.0, handling: 9.8 },
    blurb: 'A screaming supersport built for redline overtakes and late braking.',
    look: {
      style: 'sport',
      primary: 0xffc400,
      secondary: 0x141518,
      accent: 0x15161a,
      metal: 0x8f96a0,
      exhaust: 0x6c727c,
    },
  },
  {
    id: 'blade900',
    name: 'Blade 900RR',
    tag: 'Superbike',
    price: 20000,
    stats: { topSpeedKmh: 222, accel: 13.8, brake: 21.0, handling: 10.6 },
    blurb: 'Race-bred aerodynamics and brutal acceleration wrapped in acid-green bodywork.',
    look: {
      style: 'super',
      primary: 0x57d11f,
      secondary: 0x0f1114,
      accent: 0x101215,
      metal: 0xa7aeb8,
      exhaust: 0x4d525a,
    },
  },
  {
    id: 'phantomS1',
    name: 'Phantom S1',
    tag: 'Hyper Naked',
    price: 42000,
    stats: { topSpeedKmh: 243, accel: 15.4, brake: 23.0, handling: 11.4 },
    blurb: 'Carbon-clad torque monster with neon accents that devours straight lines.',
    look: {
      style: 'street',
      primary: 0x8a3dff,
      secondary: 0x0b0c10,
      accent: 0x36e6ff,
      metal: 0xbfc6d2,
      exhaust: 0x3c4048,
    },
  },
  {
    id: 'legendV4',
    name: 'Legend V4',
    tag: 'MotoGP Replica',
    price: 85000,
    stats: { topSpeedKmh: 266, accel: 17.0, brake: 25.5, handling: 12.2 },
    blurb: 'A prototype racer with a V4 heart. The undisputed king of the highway.',
    look: {
      style: 'super',
      primary: 0xe9ecf1,
      secondary: 0xc41e2f,
      accent: 0xc41e2f,
      metal: 0xc9ced6,
      exhaust: 0x8e949c,
    },
  },
];

export const BIKE_BY_ID = Object.fromEntries(BIKES.map((b) => [b.id, b]));

export function getBike(id) {
  return BIKE_BY_ID[id] || BIKES[0];
}

export function bikeTier(id) {
  return Math.max(0, BIKES.findIndex((b) => b.id === id));
}

/** Upgrade cost for the next level of a given bike + category. */
export function upgradeCost(bikeId, type, currentLevel) {
  if (currentLevel >= MAX_UPGRADE_LEVEL) return null;
  const tier = bikeTier(bikeId);
  const base = UPGRADE_BASE_COST[currentLevel] ?? 0;
  const cost = base * (1 + tier * 0.28);
  return Math.round(cost / 50) * 50;
}

/** Effective performance numbers after upgrades. Units: km/h, m/s^2, m/s lateral. */
export function getEffectiveStats(bike, upgrades = {}) {
  const engine = upgrades.engine || 0;
  const brakes = upgrades.brakes || 0;
  const handling = upgrades.handling || 0;
  const topSpeedKmh = bike.stats.topSpeedKmh * (1 + 0.04 * engine);
  return {
    topSpeedKmh,
    topSpeed: topSpeedKmh / 3.6,
    accel: bike.stats.accel * (1 + 0.06 * engine),
    brake: bike.stats.brake * (1 + 0.08 * brakes),
    handling: bike.stats.handling * (1 + 0.055 * handling),
  };
}

/** Normalised 0..1 stat bars for UI display. */
export function getStatBars(bike, upgrades = {}) {
  const s = getEffectiveStats(bike, upgrades);
  return {
    speed: Math.min(1, (s.topSpeedKmh - 120) / (330 - 120)),
    accel: Math.min(1, s.accel / 23),
    brake: Math.min(1, s.brake / 34),
    handling: Math.min(1, s.handling / 16),
  };
}
