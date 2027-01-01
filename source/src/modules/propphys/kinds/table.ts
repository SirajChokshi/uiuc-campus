import type { Anchor, Band, Debris, Stuff, Tendency, Water } from './types.ts';

export interface Moves {
  family: string;
  mass: number;
  stuff: Stuff;
  anchor: Exclude<Anchor, 'structural'>;
  bands: [Band['outcome'], number][];
  debris?: [Debris, number, number?];
  max?: [height: number, width: number];
  span?: number;
  hold?: number;
  water?: Water;
  lit?: boolean;
  glass?: boolean;
  sparks?: boolean;
  friction?: number;
  tendency?: Tendency;
}

export interface Holds { family: string; mass: number; stuff: Stuff; why: string }

const O = (outcome: Band['outcome'], speed: number): [Band['outcome'], number] => [outcome, speed];

const LAMP = { family: 'lamp', stuff: 'metal', anchor: 'bolted', lit: true, glass: true, sparks: true, debris: ['shards', 0.4] } satisfies Partial<Moves>;

export const MOVES = {
  cone: { family: 'cone', mass: 3.5, stuff: 'rubber', anchor: 'free', bands: [O('shove', 0.3), O('tip', 1.2)], max: [1.3, 0.8] },
  traffic_drum: { family: 'cone', mass: 15, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.6), O('tip', 2)], debris: ['plastic', 0.1, 0xe8762a], max: [1.5, 1.2] },
  wheelie_cart: { family: 'bin', mass: 22, stuff: 'plastic', anchor: 'wheeled', bands: [O('shove', 0.4), O('tip', 2)], debris: ['litter', 0.7], friction: 0.55, max: [1.7, 1.5] },
  bin_light: { family: 'bin', mass: 10, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.4), O('tip', 1.5)], debris: ['litter', 0.6], max: [1.6, 1.4] },
  bin_steel: { family: 'bin', mass: 25, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.5), O('tip', 2.2)], debris: ['litter', 0.5], max: [1.7, 1.2] },
  bin_wood: { family: 'bin', mass: 25, stuff: 'wood', anchor: 'free', bands: [O('shove', 0.8), O('tip', 2.5), O('shatter', 14)], debris: ['planks', 0.7], max: [1.7, 1.2] },
  trash_bags: { family: 'bags', mass: 15, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.4), O('tip', 10)], debris: ['litter', 0.3], max: [1.5, 2.5] },
  cardboard: { family: 'box', mass: 6, stuff: 'cardboard', anchor: 'free', bands: [O('shove', 0.3), O('tip', 2.5)], debris: ['cardboard', 0.6, 0xa8865c], max: [1.8, 2.2] },
  crates: { family: 'crate', mass: 10, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.4), O('tip', 1.5), O('shatter', 7)], debris: ['plastic', 0.8], max: [2, 2] },
  crate_wood: { family: 'crate', mass: 15, stuff: 'wood', anchor: 'free', bands: [O('shove', 0.6), O('tip', 3), O('shatter', 8)], debris: ['planks', 0.9], max: [1.8, 2] },
  pallets: { family: 'crate', mass: 80, stuff: 'wood', anchor: 'free', bands: [O('shove', 2), O('shatter', 13)], debris: ['planks', 1, 0x9a7c5a], max: [1.6, 2] },
  oil_drum: { family: 'crate', mass: 25, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.6), O('tip', 2.5)], max: [1.4, 1.2] },
  kegs: { family: 'crate', mass: 55, stuff: 'metal', anchor: 'free', bands: [O('shove', 1.2), O('tip', 4)], max: [1.2, 1.8] },
  cask: { family: 'crate', mass: 35, stuff: 'wood', anchor: 'free', bands: [O('shove', 0.8), O('tip', 2.5), O('shatter', 12)], debris: ['planks', 0.8], max: [1.4, 1.2] },
  bucket: { family: 'item', mass: 3, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.3), O('tip', 1)], max: [1, 1] },
  sack: { family: 'bags', mass: 15, stuff: 'cloth', anchor: 'free', bands: [O('shove', 0.5)], max: [1.4, 2] },
  trinket: { family: 'item', mass: 1, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.3), O('tip', 1)], max: [1.3, 1.3] },
  soft_item: { family: 'item', mass: 1, stuff: 'cloth', anchor: 'free', bands: [O('shove', 0.3)], max: [1.4, 1.6] },
  glass_item: { family: 'item', mass: 1.5, stuff: 'glass', anchor: 'free', bands: [O('shove', 0.3), O('shatter', 2)], debris: ['shards', 0.6], max: [1, 1] },

  chair: { family: 'chair', mass: 10, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.4), O('tip', 1.8)], friction: 0.6, max: [1.6, 1.6] },
  chair_metal: { family: 'chair', mass: 6, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.4), O('tip', 1.5)], max: [1.6, 1.6] },
  chair_wood: { family: 'chair', mass: 12, stuff: 'wood', anchor: 'free', bands: [O('shove', 0.4), O('tip', 1.8), O('shatter', 13)], debris: ['planks', 0.7], max: [1.6, 1.6] },
  cafe_set: { family: 'table', mass: 25, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.6), O('tip', 3)], max: [1.6, 2.5] },
  cafe_single: { family: 'table', mass: 12, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.5), O('tip', 2.2)], max: [1.6, 1.6] },
  cafe_umbrella: { family: 'table', mass: 35, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.8), O('tip', 3)], debris: ['cloth', 0.2], max: [3.2, 3.4] },
  parasol: { family: 'table', mass: 20, stuff: 'cloth', anchor: 'free', bands: [O('shove', 0.6), O('tip', 1.8)], debris: ['cloth', 0.2], max: [3.2, 3.2] },
  picnic_wood: { family: 'table', mass: 70, stuff: 'wood', anchor: 'free', bands: [O('shove', 1.5), O('tip', 6), O('shatter', 14)], debris: ['planks', 1, 0x8a6a4c], max: [1.4, 3] },
  patio_heater: { family: 'post', mass: 35, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.8), O('tip', 2)], lit: true, max: [2.8, 1.3] },
  aframe: { family: 'board', mass: 8, stuff: 'wood', anchor: 'free', bands: [O('shove', 0.4), O('tip', 1.5)], max: [1.7, 1.3] },
  aframe_metal: { family: 'board', mass: 8, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.4), O('tip', 1.5)], max: [1.7, 1.3] },
  display_stand: { family: 'rack', mass: 35, stuff: 'wood', anchor: 'free', bands: [O('shove', 0.8), O('tip', 3.5), O('shatter', 12)], debris: ['planks', 0.9], max: [2.2, 2.4] },
  display_rack: { family: 'rack', mass: 25, stuff: 'metal', anchor: 'wheeled', bands: [O('shove', 0.6), O('tip', 3)], friction: 0.55, max: [2.2, 2.4] },
  newsbox: { family: 'newsbox', mass: 60, stuff: 'metal', anchor: 'free', bands: [O('shove', 1.2), O('tip', 4)], debris: ['paper', 0.6], glass: true, span: 1.1, max: [1.8, 3] },
  barricade: { family: 'barrier', mass: 30, stuff: 'plastic', anchor: 'free', bands: [O('shove', 0.8), O('tip', 2.5), O('shatter', 11)], debris: ['plastic', 0.8, 0xe8762a], span: 2.4, max: [2.2, 3.6] },
  sawhorse: { family: 'barrier', mass: 15, stuff: 'wood', anchor: 'free', bands: [O('shove', 0.5), O('tip', 2), O('shatter', 10)], debris: ['planks', 0.7], max: [1.6, 3] },
  crowd_barrier: { family: 'barrier', mass: 18, stuff: 'metal', anchor: 'free', bands: [O('shove', 0.6), O('tip', 2)], max: [1.6, 3.2] },
  pot_clay: { family: 'planter', mass: 35, stuff: 'stone', anchor: 'free', bands: [O('shove', 1.2), O('shatter', 4)], debris: ['soil', 1, 0x8c4a32], max: [1.5, 1.2] },
  pot_resin: { family: 'planter', mass: 50, stuff: 'plastic', anchor: 'free', bands: [O('shove', 1.5), O('tip', 5)], debris: ['soil', 0.7], max: [1.7, 1.3] },
  parked_bike: { family: 'item', mass: 14, stuff: 'metal', anchor: 'free', bands: [O('tip', 0.5)], max: [1.5, 2.2] },

  flex_post: { family: 'post', mass: 2, stuff: 'plastic', anchor: 'flexible', bands: [O('bend', 1), O('snap', 16)], hold: 8, max: [1.5, 0.5] },
  cable_pedestal: { family: 'post', mass: 6, stuff: 'plastic', anchor: 'embedded', bands: [O('bend', 2.5), O('snap', 8)], debris: ['plastic', 0.3], hold: 15, max: [1.6, 0.7] },
  sign_post: { family: 'sign', mass: 12, stuff: 'metal', anchor: 'embedded', bands: [O('bend', 2.5), O('topple', 7), O('snap', 14)], hold: 25, max: [4.2, 2.2] },
  sign_post_small: { family: 'sign', mass: 8, stuff: 'metal', anchor: 'embedded', bands: [O('bend', 2.2), O('topple', 6.5), O('snap', 13)], hold: 18, max: [4.2, 2.2] },
  sign_panel: { family: 'sign', mass: 40, stuff: 'metal', anchor: 'embedded', bands: [O('bend', 3.5), O('topple', 7)], debris: ['metal', 0.2, 0x1b2c4c], hold: 40, max: [2.6, 2.8] },
  notice_board: { family: 'board', mass: 80, stuff: 'wood', anchor: 'embedded', bands: [O('topple', 4.5), O('shatter', 14)], debris: ['planks', 0.9, 0xd8d8d0], hold: 30, max: [3.2, 3.6] },
  parking_meter: { family: 'meter', mass: 15, stuff: 'metal', anchor: 'embedded', bands: [O('bend', 2.8), O('topple', 8), O('snap', 15)], glass: true, hold: 25, max: [2, 0.9] },
  pay_station: { family: 'meter', mass: 70, stuff: 'metal', anchor: 'bolted', bands: [O('bend', 5), O('snap', 12)], debris: ['shards', 0.3], glass: true, hold: 50, max: [2.5, 1] },

  bin_dual: { family: 'bin', mass: 110, stuff: 'metal', anchor: 'bolted', bands: [O('tip', 5)], debris: ['litter', 0.7], hold: 20, max: [1.9, 2.4] },
  bin_concrete: { family: 'bin', mass: 120, stuff: 'stone', anchor: 'bolted', bands: [O('shove', 4.5), O('tip', 9)], debris: ['chips', 0.6, 0xb8b2a6], max: [1.4, 1.1] },
  bench_steel: { family: 'bench', mass: 60, stuff: 'metal', anchor: 'bolted', bands: [O('shove', 3.2), O('tip', 7)], hold: 25, max: [1.5, 3.2] },
  bench_wood: { family: 'bench', mass: 50, stuff: 'wood', anchor: 'bolted', bands: [O('shove', 3.2), O('tip', 7), O('shatter', 15)], debris: ['planks', 0.8, 0x8a6444], hold: 25, max: [1.5, 3.2] },
  picnic_steel: { family: 'table', mass: 90, stuff: 'metal', anchor: 'bolted', bands: [O('shove', 4), O('tip', 9)], hold: 25, max: [1.4, 3] },
  mailbox: { family: 'mailbox', mass: 70, stuff: 'metal', anchor: 'bolted', bands: [O('shove', 4), O('tip', 6.5)], debris: ['paper', 0.3], hold: 30, max: [2, 1.3] },
  book_drop: { family: 'mailbox', mass: 90, stuff: 'metal', anchor: 'bolted', bands: [O('shove', 4.5), O('tip', 7.5)], debris: ['paper', 0.3], hold: 30, max: [2.2, 1.6] },
  little_library: { family: 'box', mass: 25, stuff: 'wood', anchor: 'embedded', bands: [O('topple', 3), O('shatter', 10)], debris: ['planks', 0.8], glass: true, hold: 20, max: [2.2, 1.2] },
  give_box: { family: 'box', mass: 50, stuff: 'wood', anchor: 'bolted', bands: [O('tip', 3.5), O('shatter', 11)], debris: ['planks', 1], glass: true, hold: 20, max: [2.4, 1.8] },
  grill: { family: 'grill', mass: 30, stuff: 'metal', anchor: 'embedded', bands: [O('bend', 4), O('snap', 14)], hold: 30, max: [1.5, 1.4] },
  repair_stand: { family: 'post', mass: 45, stuff: 'metal', anchor: 'bolted', bands: [O('bend', 4.5), O('snap', 13)], hold: 40, max: [2, 2.4] },
  hydrant: { family: 'hydrant', mass: 110, stuff: 'metal', anchor: 'plumbed', bands: [O('snap', 5.5)], debris: ['metal', 0.2, 0xb3261e], water: 'gush', hold: 40, max: [1.4, 1] },
  drinking_fountain: { family: 'fountain', mass: 60, stuff: 'metal', anchor: 'plumbed', bands: [O('bend', 4.5), O('snap', 11)], water: 'spurt', hold: 40, max: [1.6, 1.4] },

  lamp_low: { ...LAMP, mass: 8, bands: [O('bend', 2.5), O('topple', 6)], debris: ['shards', 0.2], hold: 15, max: [1.8, 1] },
  lamp_pedestrian: { ...LAMP, mass: 60, bands: [O('bend', 5), O('topple', 9)], hold: 50, max: [6, 2.4] },
  lamp_twin: { ...LAMP, mass: 100, bands: [O('bend', 6), O('topple', 11)], hold: 40, max: [6, 2.6] },
  lamp_concrete: { ...LAMP, stuff: 'stone', anchor: 'embedded', mass: 120, bands: [O('topple', 6.5)], debris: ['chips', 0.6, 0xa8a49c], max: [6, 2.4] },

  fence_wood: { family: 'fence', mass: 25, stuff: 'wood', anchor: 'embedded', bands: [O('topple', 3.5), O('shatter', 9)], debris: ['planks', 0.9, 0x8a7058], hold: 30 },
  fence_wood_low: { family: 'fence', mass: 15, stuff: 'wood', anchor: 'embedded', bands: [O('topple', 3), O('shatter', 9)], debris: ['planks', 0.6, 0x8a7058], hold: 20 },
  fence_chainlink: { family: 'fence', mass: 20, stuff: 'metal', anchor: 'embedded', bands: [O('topple', 3.8)], debris: ['metal', 0.15], hold: 45 },
  fence_wire: { family: 'fence', mass: 10, stuff: 'metal', anchor: 'embedded', bands: [O('topple', 3)], hold: 20 },
  fence_post_chain: { family: 'fence', mass: 15, stuff: 'metal', anchor: 'embedded', bands: [O('bend', 3), O('topple', 8)], hold: 30 },
} satisfies Record<string, Moves>;

const H = (family: string, mass: number, stuff: Stuff, why: string): Holds => ({ family, mass, stuff, why });

export const HOLDS = {
  tree: H('tree', 3000, 'wood', 'living tree'),
  hedge: H('tree', 400, 'foliage', 'rooted hedge'),
  building: H('structure', 100000, 'stone', 'building'),
  structure: H('structure', 10000, 'stone', 'structure'),
  shelter: H('structure', 800, 'metal', 'roofed shelter'),
  gate: H('structure', 250, 'metal', 'gate'),
  big_sign: H('structure', 2000, 'stone', 'monument or pylon sign'),
  fixture: H('structure', 200, 'metal', 'fixed to a building'),
  court: H('structure', 300, 'metal', 'sports equipment'),
  scenery: H('structure', 2000, 'stone', 'built-in scenery'),
  mission: H('structure', 500, 'metal', 'belongs to an activity'),
  machine: H('vehicle', 5000, 'metal', 'heavy machine or vehicle'),
  lamp_street: H('pole', 400, 'metal', 'roadway or area light'),
  floodlight: H('pole', 1500, 'metal', 'floodlight mast'),
  utility_pole: H('pole', 700, 'wood', 'utility pole'),
  signal_pole: H('pole', 600, 'metal', 'traffic signal'),
  crossing: H('pole', 500, 'metal', 'crossing signal'),
  flagpole: H('pole', 300, 'metal', 'flagpole or mast'),
  bollard: H('bollard', 150, 'metal', 'bollard built to stop cars'),
  bike_rack: H('bollard', 150, 'metal', 'steel rack set in concrete'),
  dumpster: H('dumpster', 450, 'metal', 'heavy container'),
  cabinet: H('utility', 400, 'metal', 'utility cabinet'),
  charger: H('utility', 300, 'metal', 'charging station'),
  emergency_phone: H('utility', 250, 'metal', 'emergency call column'),
  kiosk: H('utility', 600, 'metal', 'kiosk'),
  wall_service: H('utility', 100, 'metal', 'piped or wired to a wall'),
  seat_stone: H('stone', 600, 'stone', 'stone seating'),
  planter_heavy: H('stone', 800, 'stone', 'heavy planter'),
  block: H('stone', 2000, 'stone', 'concrete or stone block'),
  masonry: H('stone', 800, 'stone', 'masonry'),
  artwork: H('artwork', 1500, 'metal', 'artwork or memorial'),
  fountain: H('artwork', 5000, 'stone', 'ornamental fountain'),
  one_off: H('structure', 1000, 'stone', 'one-off landmark piece'),
  ground: H('ground', 1000, 'metal', 'lies flat on the ground'),
  wall: H('structure', 5000, 'stone', 'wall'),
  guard_rail: H('structure', 2000, 'metal', 'guard rail'),
  fence_steel: H('structure', 500, 'metal', 'steel fencing'),
  fence_tall: H('structure', 800, 'metal', 'tall fence'),
  lit_post: H('pole', 300, 'metal', 'wired, lit fixture'),
  too_big: H('structure', 1000, 'metal', 'too large to give way'),
  too_heavy: H('structure', 600, 'metal', 'too heavy to give way'),
  kept: H('structure', 500, 'metal', 'kept solid by its author'),
  unknown: H('structure', 500, 'metal', 'not recognised'),
} satisfies Record<string, Holds>;
