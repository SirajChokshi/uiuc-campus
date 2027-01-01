import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import type { ChainSpec, HazardSpec, Recipe, SpotSpec, StakesSpec, SurgeSpec } from '../api.ts';
import { grit } from '../sim/sim.ts';
import type { Wall } from './wall.ts';

export interface Pace {
  g: number;
  k: number;
  tier: 0 | 1 | 2;
}

export function paceOf(level: number, step: number): Pace {
  const s = clamp(step), k = clamp(hardness(level) * 0.75 + s * 0.25);
  return { g: grit(level) * mix(0.95, 1.06, s), k, tier: k < 0.3 ? 0 : k < 0.62 ? 1 : 2 };
}

const cost = (s: SpotSpec, heat = s.lit || 1) => (heat - 0.06) * s.tough;

class Plan {
  spots: SpotSpec[] = []; chains: ChainSpec[] = []; hazards: HazardSpec[] = []; stakes: StakesSpec[] = []; surges: SurgeSpec[] = [];
  readonly p: Pace;
  constructor(p: Pace) { this.p = p; }
  t(v: number) { return v * this.p.g; }
  add(s: SpotSpec) { this.spots.push(s); return this.spots.length - 1; }
  cost(i: number) { return cost(this.spots[i]); }
  private clock(need: number, room: number, most: number) { return Math.max(need + 1.6, Math.min(most, need + mix(room + 1.4, room, this.p.k))); }
  chain(row: number[], room = 3.4) {
    const every = this.clock(1.3, room, this.cost(row[0]) * 0.7);
    this.chains.push({ row, every, hold: 20 });
  }
  creep(row: number[], after: number) { this.chains.push({ row, every: after + mix(6.5, 5, this.p.k), hold: 20 }); }
  stake(at: number, what: string, catches: number) {
    this.stakes.push({ at, what, catches, fuse: this.clock(this.cost(at) * 0.5, 3.8, this.cost(0) * 0.75) });
  }
  done(): Recipe {
    const r: Recipe = { spots: this.spots };
    if (this.chains.length) r.chains = this.chains;
    if (this.hazards.length) r.hazards = this.hazards;
    if (this.stakes.length) r.stakes = this.stakes;
    if (this.surges.length) r.surges = this.surges;
    return r;
  }
}

const LIT = { lit: 1 };
const FLOORS = ['Ground floor', 'Upstairs window', 'Third floor', 'Fourth floor'];

function climb(w: Wall, r: Plan, t: number, from: number, n: number, tough: number, roof: string, high: string) {
  const row: number[] = [];
  const steps = Math.min(n - 1, w.top - from);
  for (let i = 1; i <= steps; i++) row.push(r.add(w.window(t + 0.12 * i, from + i, FLOORS[from + i] ?? 'Upper window', r.t(tough))));
  row.push(r.add(w.roof(t + 0.12 * (steps + 1), roof, r.t(tough + 1.5), {}, high)));
  return row;
}

export function kitchen(w: Wall, p: Pace): Recipe {
  const r = new Plan(p);
  r.add(w.window(0, 0, 'Kitchen blaze', r.t(9), LIT));
  const up = climb(w, r, 0, 0, p.tier ? 3 : 2, 3.6, 'Roof vent', 'Top-floor flat');
  r.chain([0, ...up], 5.2);
  const tight = w.shop && w.half < 4;
  const src = r.add(w.window(tight ? 1 : 0.72, 0, 'Pantry fire', r.t(2.4), LIT));
  const side = r.add(w.window(tight && !w.top ? 0.5 : 1, Math.min(1, w.top), w.top ? 'Flat above' : 'Stockroom', r.t(4)));
  const bin = w.ground('grease', 0.9, 1.3, 'Grease bin', 1, { hazard: true });
  if (bin) r.hazards.push({ at: r.add(bin), source: src, catches: side, fuse: r.cost(src) + mix(2.6, 2.2, p.k) });
  else r.stakes.push({ at: src, what: 'Save the stockroom', catches: side, fuse: r.cost(src) * 0.5 + mix(3, 2.6, p.k) });
  return r.done();
}

export function dorm(w: Wall, p: Pace, rooms: readonly string[]): Recipe {
  const r = new Plan(p), n = p.tier ? 4 : 3, floor = w.top >= 2 && w.sill(1) < 5.5 ? 2 : Math.min(w.top, 1);
  const row = Array.from({ length: n }, (_, i) => r.add(w.window(i / (n - 1), floor, rooms[i], r.t(i ? 3.8 : 9.5), i ? {} : LIT)));
  r.chain(row, 4);
  if (p.tier >= 1) {
    r.chains[0].row = row.slice(0, 2);
    r.chains.push({ row: row.slice(1), every: r.chains[0].every * 0.75, hold: 20 });
  }
  if (p.tier === 2) {
    const other = floor > 1 || floor === w.top ? w.window(0.12, floor - 1, 'Room below', r.t(4)) : w.window(0.12, floor + 1, 'Room above', r.t(4));
    r.chains.push({ row: [0, r.add(other)], every: r.chains[0].every + 1.2, hold: 20 });
  }
  return r.done();
}

export function roof(w: Wall, p: Pace): Recipe {
  const r = new Plan(p);
  r.add(w.window(0, 1, 'Bedroom blaze', r.t(8.5), LIT));
  const src = r.add(w.window(1, 1, 'Window by the attic', r.t(3.8), LIT));
  const top = r.add(w.roof(0.8, 'Roof', r.t(5)));
  r.stake(src, 'Save the roof', top);
  if (p.tier >= 1) r.chains.push({ row: [top, r.add(w.roof(0.2, 'Far side of roof', r.t(4.5)))], every: 9, hold: 20 });
  if (p.tier === 2) r.creep([0, r.add(w.window(0.1, 0, 'Living room', r.t(4)))], r.cost(src) + 1.5);
  return r.done();
}

export function nextdoor(w: Wall, nb: Wall, p: Pace): Recipe {
  const r = new Plan(p);
  r.add(w.window(0, 1, 'Front bedroom', r.t(8.5), LIT));
  const src = r.add(w.window(1, 1, 'Side bedroom', r.t(3.8), LIT));
  const next = r.add(nb.window(0, 1, 'Neighbour’s window', r.t(5)));
  r.stake(src, 'Save the house next door', next);
  const den = nb.top ? nb.window(1, 0, 'Neighbour’s den', r.t(4.5)) : nb.roof(0.8, 'Neighbour’s roof', r.t(4.5), {}, 'Neighbour’s den');
  r.chains.push({ row: [next, r.add(den)], every: 9, hold: 20 });
  r.creep([0, r.add(w.roof(0.3, 'Roof', r.t(4.5)))], r.cost(src) + 1.5);
  if (p.tier === 2 && nb.top) r.chains[0].row.push(r.add(nb.roof(0.6, 'Neighbour’s roof', r.t(5))));
  return r.done();
}

export function lab(w: Wall, p: Pace, names: readonly [string, string, string, string]): Recipe {
  const r = new Plan(p), [decoy, core, a, b] = names;
  r.add(w.window(0.05, 1, decoy, r.t(8.5), LIT));
  const src = r.add(w.window(0.6, 1, core, r.t(5), LIT));
  const catches = [r.add(w.window(0.95, 1, a, r.t(4)))];
  if (p.tier >= 1) catches.push(r.add(w.window(0.85, w.top > 1 ? 2 : 0, b, r.t(4))));
  r.surges.push({ at: src, catches });
  const last = r.add(w.window(w.top > 1 ? 0.4 : 0.5, w.top > 1 ? 2 : 0, 'Records room', r.t(4)));
  r.stakes.push({ at: src, what: 'Contain the reaction', catches: last, fuse: Math.max(r.cost(src) * 0.5 + 3.2, Math.min(r.cost(0) * mix(0.8, 0.72, p.k), 8)) });
  if (p.tier === 2) r.creep([0, r.add(w.window(0.05, 0, 'Lecture hall', r.t(4)))], r.cost(src) + 1.5);
  return r.done();
}
