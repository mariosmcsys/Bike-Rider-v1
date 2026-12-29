// Highway layout + traffic vehicle catalog.
// `models` lists the GLB car models (public/models/cars/<id>.glb) used as visual variants of a
// traffic type; `palettes` are the procedural fallbacks (also used for truck/bus, which have no GLB).

export const LANE_WIDTH = 3.6;
/** Player carriageway lane centres (left -> right). Forward travel is -Z. */
export const LANES = [-5.4, -1.8, 1.8, 5.4];
/** Oncoming carriageway lane centres (further left, across the median). */
export const ONCOMING_LANES = [-13.6, -17.2, -20.8, -24.4];

export const OWN_ROAD_MIN_X = -7.2;
export const OWN_ROAD_MAX_X = 7.2;
export const OPP_ROAD_MIN_X = -26.2;
export const OPP_ROAD_MAX_X = -11.8;

export const PLAYER_X_MIN = -6.45;
export const PLAYER_X_MAX = 6.45;
export const PLAYER_START_X = 1.8; // second lane from the right

export const BIKE_HALF_WIDTH = 0.34;
export const BIKE_HALF_LENGTH = 1.02;

export const VEHICLE_SPECS = {
  sedan: {
    length: 4.6,
    width: 1.84,
    height: 1.46,
    speed: [68, 84],
    models: ['sedan', 'coupe', 'wagon'],
    palettes: [
      { body: 0xe9eaee, accent: 0x1a1c20 },
      { body: 0xb9bec7, accent: 0x1a1c20 },
      { body: 0x4a4f59, accent: 0x15171b },
      { body: 0x1c1e23, accent: 0x2c2f36 },
      { body: 0x23508f, accent: 0xdfe3ea },
      { body: 0xa8222c, accent: 0x15171b },
    ],
  },
  hatch: {
    length: 3.95,
    width: 1.78,
    height: 1.52,
    speed: [66, 82],
    models: ['compact'],
    palettes: [
      { body: 0xe6e7ea, accent: 0x1a1c20 },
      { body: 0x2c8f8a, accent: 0xe6e7ea },
      { body: 0xd96a1f, accent: 0x16181c },
      { body: 0x9aa0a9, accent: 0x16181c },
      { body: 0x2b3f6b, accent: 0xe6e7ea },
    ],
  },
  taxi: {
    length: 4.6,
    width: 1.84,
    height: 1.5,
    speed: [70, 86],
    models: ['hatchback'],
    palettes: [{ body: 0xf7c531, accent: 0x17181c }],
  },
  sport: {
    length: 3.91,
    width: 1.77,
    height: 1.04,
    speed: [76, 92],
    models: ['sport'],
    palettes: [
      { body: 0xb01e24, accent: 0x15171b },
      { body: 0xe4e6ea, accent: 0x15171b },
      { body: 0x1b1d22, accent: 0xd9b038 },
    ],
  },
  suv: {
    length: 4.95,
    width: 1.98,
    height: 1.84,
    speed: [66, 82],
    models: ['suv', 'offroad'],
    palettes: [
      { body: 0x1d1f24, accent: 0xc6c9cf },
      { body: 0xeceded, accent: 0x181a1e },
      { body: 0x2f4636, accent: 0xcfd3d8 },
      { body: 0x8a6a4a, accent: 0x1a1c20 },
      { body: 0x53616f, accent: 0xdfe2e7 },
    ],
  },
  pickup: {
    length: 5.25,
    width: 1.96,
    height: 1.78,
    speed: [64, 80],
    models: ['pickup'],
    palettes: [
      { body: 0xa1302b, accent: 0x1a1c20 },
      { body: 0xe9eaee, accent: 0x24262b },
      { body: 0x3a3f47, accent: 0xc9ccd2 },
      { body: 0x2a4d7a, accent: 0xdfe3ea },
    ],
  },
  van: {
    length: 5.4,
    width: 2.04,
    height: 2.3,
    speed: [60, 74],
    models: ['minivan'],
    palettes: [
      { body: 0xe8e9ec, accent: 0x2c5f9e },
      { body: 0xd2d5da, accent: 0x7a2f2f },
      { body: 0xcfc3a8, accent: 0x4a3b2a },
      { body: 0x2a3c5c, accent: 0xf0f1f3 },
    ],
  },
  truck: {
    length: 11.6,
    width: 2.5,
    height: 3.6,
    speed: [54, 66],
    palettes: [
      { cargo: 0xe8e9eb, cab: 0x1f4f9c, accent: 0x1a4fa0 },
      { cargo: 0xc9ccd2, cab: 0xb02a2f, accent: 0xb02a2f },
      { cargo: 0xdcdde0, cab: 0x2a2d33, accent: 0x3b3f47 },
      { cargo: 0x2b5fa8, cab: 0xe9eaee, accent: 0xe9eaee },
      { cargo: 0xb52d2d, cab: 0x25272c, accent: 0xf2f2f2 },
      { cargo: 0x2f6b4f, cab: 0xe9eaee, accent: 0xf2d36b },
    ],
  },
  bus: {
    length: 11.8,
    width: 2.5,
    height: 3.15,
    speed: [52, 64],
    palettes: [
      { body: 0xf0f1f4, accent: 0x2f6fd0, roof: 0xe4e6ea },
      { body: 0xf0f1f4, accent: 0xc9343a, roof: 0xe6e7eb },
      { body: 0xc8ccd2, accent: 0x2e8b57, roof: 0xbcc0c7 },
      { body: 0xf0b429, accent: 0x24262b, roof: 0xdba321 },
      { body: 0x1f8a8a, accent: 0xf3ead6, roof: 0x197373 },
    ],
  },
};

export const VEHICLE_TYPES = Object.keys(VEHICLE_SPECS);

/** Weighted type table per lane (index 0 = fast lane, 3 = slow lane). */
export const LANE_TYPE_WEIGHTS = [
  [
    ['sedan', 34],
    ['hatch', 18],
    ['taxi', 14],
    ['sport', 6],
    ['suv', 24],
    ['pickup', 4],
    ['van', 3],
    ['truck', 1],
    ['bus', 2],
  ],
  [
    ['sedan', 28],
    ['hatch', 18],
    ['taxi', 12],
    ['sport', 3],
    ['suv', 20],
    ['pickup', 8],
    ['van', 8],
    ['truck', 3],
    ['bus', 3],
  ],
  [
    ['sedan', 14],
    ['hatch', 10],
    ['taxi', 6],
    ['suv', 13],
    ['pickup', 11],
    ['van', 14],
    ['truck', 16],
    ['bus', 10],
  ],
  [
    ['sedan', 5],
    ['hatch', 5],
    ['taxi', 1],
    ['suv', 6],
    ['pickup', 12],
    ['van', 17],
    ['truck', 33],
    ['bus', 21],
  ],
];

/** km/h added to a vehicle's base speed depending on lane. */
export const LANE_SPEED_OFFSET = [8, 3, -2, -7];

export const MIN_TRAFFIC_SPEED = 44; // km/h
