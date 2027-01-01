import { SOUNDS, type SoundDef } from '../library.ts';

export type PackName = 'road' | 'moves' | 'crash' | 'extra';
export const CORE: PackName[] = ['road', 'crash', 'moves'];
export const PACKS: PackName[] = [...CORE, 'extra'];

export const COVERED: Record<PackName, readonly string[]> = {
  road: ['road_noise', 'road_concrete', 'road_pavers', 'road_rough', 'road_gravel', 'road_grass', 'road_wet', 'skid', 'drift_howl', 'tire_scrub', 'skid_dirt', 'skid_grass', 'speed_wind', 'air_rush', 'cabin_whistle', 'chassis_rattle', 'scrape_loop', 'grind_wall', 'fence_rake'],
  moves: ['tire_chirp', 'screech', 'drift_bite', 'drift_catch', 'tire_gravel_kick', 'handbrake', 'suspension_tap', 'bump_suspension', 'road_joint', 'bump_bike', 'springs_unload', 'chassis_slam', 'whoosh_car', 'whoosh_heavy', 'whoosh_post', 'pass_by'],
  crash: ['crash_light', 'crash', 'crash_heavy', 'crash_body', 'hit_mass', 'hit_cabin', 'hit_crumple', 'hit_plastic', 'hit_debris', 'hit_sideswipe', 'scrape', 'panel_snag', 'hit_pole', 'hit_hollow', 'hit_tree', 'hit_hedge', 'hit_masonry', 'hit_fence'],
  extra: ['road_sand', 'road_snow', 'skid_snow', 'road_planks', 'road_wade'],
};

const layer = (name: string, desc: string, dur: number, level: number, gap: number, loop = false, jitter = 0.03): SoundDef => ({
  name: `carfx_${name}`, group: 'Car effects', desc, dur, make: () => {}, level, bus: 'sfx', loop: loop ? 'exact' : undefined,
  vars: 1, jitter: loop ? 0 : jitter, range: loop ? 8 : 10, gap, rate: 24000,
});

type Row = [string, string, number, number, number, boolean?, number?];

export const LAYERS: Record<string, SoundDef> = Object.fromEntries(([
  ['roll_fast', 'Brighter tire roar that joins the road noise at speed', 6, 0.024, 0, true],
  ['turf_tear', 'Tires pushing through turf', 0.65, 0.038, 0.6],
  ['puddle_hit', 'Tires throwing up standing water', 1, 0.038, 1],
  ['body_settle', 'Suspension settling after a hard stop, landing or hit', 0.6, 0.028, 0.8],
  ['crash_window', 'Car glass breaking in a crash', 1.3, 0.09, 0.5],
  ['crash_settle', 'Loose pieces coming to rest after a hard crash', 1.1, 0.04, 1.5],

  ...([
    ['drift_howl', 'Broad howl of four tires in a long drift', 3, 0.05, 0, true],
    ['air_rush', 'Rush of air around a car in flight', 3, 0.045, 0, true],
    ['cabin_whistle', 'Wind past the door seals, heard inside the cabin', 3, 0.03, 0, true],
    ['drift_bite', 'Rear tires breaking loose into a drift', 0.7, 0.05, 1, false, 0.08],
    ['drift_catch', 'Tires biting again at the end of a drift', 0.45, 0.04, 0.8, false, 0.08],
    ['springs_unload', 'Suspension dropping as a car leaves the ground', 0.5, 0.045, 0.6, false, 0.08],
    ['chassis_slam', 'Car bottoming out after a jump', 1.1, 0.11, 0.4, false, 0.08],
    ['panel_snag', 'Bodywork catching while scraping', 0.4, 0.06, 0.15, false, 0.15],
  ] as Row[]).filter(([n]) => !SOUNDS.has(n)),
] as Row[]).map((l) => [l[0], layer(...l)]));

export const packOf = new Map<string, PackName>(PACKS.flatMap((p) => COVERED[p].map((n): [string, PackName] => [n, p])));

export const owns = (n: string) => packOf.has(n) && Object.hasOwn(LAYERS, n);
