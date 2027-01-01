
import { RANGES, tuneOf, type Family, type Range, type Tune } from '../engineaudio/classes.ts';

interface Voice extends Partial<Omit<Tune, 'range' | 'shares'>> {
  revs?: number;
  heft?: number;
}

const KINDS: Record<string, Voice> = {
  sedan: {},
  taxi: { revs: 0.97, pitch: 0.96, heft: 1.5, open: 3200, sport: 0.2, cut: 0.38 },
  hatchback: { revs: 1.05, pitch: 1.07, heft: -3, open: 4800, sport: 0.6, cut: 0.24, gain: 0.76 },
  suv: { revs: 0.96, pitch: 0.92, heft: 3.5, open: 3200, sport: 0.2, cut: 0.38 },
  sports: {},
  police: { revs: 0.94, pitch: 0.95, heft: 2.5, open: 4200, sport: 0.6, cut: 0.24 },
  pickup: {},
  van: { heft: 1.5, open: 2800 },
  ambulance: { revs: 1.02, pitch: 1.05, heft: 0, open: 3600, sport: 0.4, cut: 0.3 },
  truck: {},
  firetruck: { revs: 1.04, pitch: 0.91, heft: 3, open: 5600, sport: 0.45, cut: 0.4 },
  bus: { revs: 0.93, pitch: 1.04, heft: 2.5, open: 2800, sport: 0.1, cut: 0.55, gain: 1.22 },
};

const small: Voice = { revs: 1.04, pitch: 1.06, heft: -3, open: 4600, sport: 0.45 };
const smooth: Voice = { revs: 0.96, pitch: 0.95, heft: 2.5, open: 3200, gain: 0.72, sport: 0.35, cut: 0.4 };
const big: Voice = { revs: 0.95, pitch: 0.93, heft: 3.5, open: 3200 };
const keen: Voice = { revs: 1.05, pitch: 1.02, heft: 1, open: 5000, gain: 0.88, effort: 1, sport: 0.8, cut: 0.2 };
const car: Voice = { family: 'road_sedan', revs: 1, pitch: 0.95, heft: 2, open: 3400, gain: 0.82, effort: 0.85, sport: 0.3, cut: 0.34 };
const work: Voice = { family: 'road_pickup', revs: 1, pitch: 0.97, heft: 2, open: 3400, gain: 0.9, effort: 0.9, sport: 0.3, cut: 0.34 };
const light: Voice = { family: 'road_van', revs: 1, pitch: 1, heft: 2, open: 3000, gain: 1, effort: 0.85, sport: 0.25, cut: 0.38 };
const heavy: Voice = { revs: 0.96, pitch: 0.94, heft: 3 };

const MODELS: [string, RegExp, Voice][] = [
  ['sedan', /economy|hybrid/, small],
  ['sedan', /luxury/, smooth],
  ['sedan', /performance/, { ...keen, pitch: 0.96, heft: 3 }],
  ['sedan', /fullsize/, big],
  ['sedan', /beater/, { revs: 1.03, pitch: 1.02, heft: -2, open: 5000, gain: 0.9, sport: 0.2, cut: 0.42 }],
  ['hatchback', /sidewalk_plow/, { ...light, revs: 0.95, pitch: 1.06, gain: 0.85 }],
  ['hatchback', /hot_hatch/, { ...keen, pitch: 1.05, heft: -1 }],
  ['hatchback', /wagon/, { revs: 1, pitch: 1, heft: 1, open: 3600, sport: 0.35, cut: 0.3 }],
  ['hatchback', /small/, { pitch: 1.1, heft: -2.5, open: 5000 }],
  ['suv', /subcompact|car_crossover$/, { revs: 1, pitch: 0.98, heft: 1.5, open: 3400, sport: 0.3, cut: 0.32 }],
  ['suv', /offroad/, work],
  ['suv', /luxury/, { ...smooth, revs: 0.93, pitch: 0.92, heft: 3.5, open: 3000, gain: 0.76 }],
  ['sports', /retro/, { revs: 0.95, pitch: 0.93, heft: 2, open: 5600, sport: 0.85, cut: 0.22 }],
  ['sports', /roadster/, { revs: 1.03, pitch: 1.07, heft: -2, open: 6500, gain: 1.12, sport: 1, cut: 0.14 }],
  ['sports', /grand_tourer/, { revs: 0.97, pitch: 0.97, heft: 2, open: 4800, gain: 1.1, cut: 0.2 }],
  ['pickup', /midsize/, { revs: 1.03, pitch: 1.06, heft: -1.5, sport: 0.45, cut: 0.28 }],
  ['van', /minivan/, car],
  ['van', /van_compact/, { ...car, revs: 1.04, pitch: 1.04, heft: -1, open: 4200 }],
  ['van', /usps/, { ...work, revs: 1.04, pitch: 1.06, heft: -2, open: 4200 }],
  ['bus', /cutaway/, work],
  ['bus', /school/, { revs: 1.03, pitch: 1.05, heft: 0, open: 4600, sport: 0.2, cut: 0.48 }],
  ['bus', /coach/, { revs: 0.96, pitch: 0.97, heft: 2, open: 3600, sport: 0.25, cut: 0.42 }],
  ['truck', /stepvan|food/, { revs: 1.04, pitch: 1.08, heft: -2, gain: 1.1, sport: 0.3, cut: 0.42 }],
  ['truck', /garbage|refuse|plow|salt/, heavy],
  ['firetruck', /ladder/, { ...heavy, revs: 1, pitch: 0.91, cut: 0.46 }],
];

function moved(f: Family, k: number): Range {
  const R: Range = RANGES[f];
  if (k === 1) return R;
  const hard = Math.min(R.top * 0.97, Math.max(R.roll * 1.45, R.hard * k));
  const easy = Math.min(hard * 0.95, Math.max(R.roll * 1.15, R.easy * k));
  return { ...R, easy, hard };
}

const made = new Map<string, Tune>();

export function voiced(kind: string, model?: string): Tune | null {
  const base = tuneOf(kind);
  if (!base) return null;
  const hit = model ? MODELS.findIndex(([k, re]) => k === kind && re.test(model)) : -1;
  const key = `${kind}:${hit}`;
  let t = made.get(key);
  if (t) return t;
  const own = KINDS[kind] ?? {}, fit = hit >= 0 ? MODELS[hit][2] : {};
  const { revs = 1, heft = 0, ...o } = { ...own, ...fit };
  const family = o.family ?? base.family, other = family !== base.family;
  t = !heft && revs === 1 && !Object.keys(o).length ? base : {
    ...base, ...o, family, heft, range: moved(family, revs),
    shares: other ? [base.family] : base.shares, knock: other ? 0 : base.knock,
  };
  made.set(key, t);
  return t;
}

export function bodyOf(ac: BaseAudioContext, t: Tune): BiquadFilterNode | null {
  if (!t.heft) return null;
  const b = ac.createBiquadFilter();
  b.type = 'lowshelf'; b.frequency.value = 180; b.gain.value = t.heft;
  return b;
}
export const trimOf = (t: Tune) => 10 ** (-(t.heft ?? 0) * 0.4 / 20);
