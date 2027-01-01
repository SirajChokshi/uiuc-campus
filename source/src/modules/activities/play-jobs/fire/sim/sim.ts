import { lower } from '../hard-play-firesweep/words.ts';
import { Fuse, Surge } from '../../../njobs/firetwist.ts';
import { Blaze, clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import { MOST_LIT, type ChainSpec, type HazardSpec, type Recipe, type SimEvent, type SpotSpec, type StakesSpec, type SurgeSpec, type Threat, type ThreatKind, type VictimSpec } from '../api.ts';
import { settleVictims } from '../people.ts';
import { effortOf } from './effort.ts';
import { CAUGHT_HEAT, caughtTough, clocked, cooledFor, pressHazard } from './hard-fire-sim/balance.ts';
import { mechanicsOf, num, Wind, type FlareSpec, type Mechanics, type WebSpec } from './mechanics.ts';
import { Pilot } from './policy.ts';
import { creep, FREE_AT, LEAST_EVERY, leastFuse, leastHazard, OUT_AT, SLOW, SOAK, SURGE_WET } from './rules.ts';

export { callScore, FREE_AT, SOAK } from './rules.ts';
export { linksNear, withMechanics, type FlareSpec, type Link, type Mechanics, type WebSpec, type WindSpec } from './mechanics.ts';

export const slack = (level: number) => mix(1.25, 0.95, hardness(level));
export const grit = (level: number) => mix(1, 1.2, hardness(level));

const SURGE_SETBACKS = 2;
const NONE: readonly number[] = [];

const secs = (v: number, fallback: number, lo = 0) => (v === Infinity ? Infinity : num(v, fallback, lo));
const list = <T>(v: readonly T[] | undefined): readonly T[] => (Array.isArray(v) ? v : []);

function sound(s: SpotSpec, hazard = !!s.hazard): SpotSpec {
  const tough = Number.isFinite(s.tough) && s.tough > 0 ? s.tough : 4;
  const lit = s.lit === undefined ? undefined : hazard ? 0 : num(s.lit, 0, 0, 1);
  const wave = s.wave === undefined ? undefined : hazard ? 0 : num(s.wave, 0, 0);
  if (tough === s.tough && lit === s.lit && wave === s.wave && hazard === !!s.hazard) return s;
  const out: SpotSpec = { ...s, tough };
  if (lit !== undefined) out.lit = lit;
  if (wave !== undefined) out.wave = wave;
  if (hazard) out.hazard = true;
  return out;
}

export class Cell {
  readonly i: number; readonly spec: SpotSpec; readonly b: Blaze;
  warm = 0; soaked = 0; soak = 0;
  burned: boolean;
  pending: number;
  held = false;
  embers = false;
  tough: number;
  constructor(i: number, s: SpotSpec) {
    this.i = i; this.spec = sound(s); this.pending = this.spec.wave ?? 0;
    this.b = new Blaze(this.pending ? 0 : this.spec.lit ?? 0); this.burned = this.b.lit; this.tough = this.spec.tough;
  }
  get lit() { return this.b.lit; }
  get heat() { return this.b.heat; }
  get label() { return this.spec.label; }
}
export interface Chain extends ChainSpec { next: number; from: number; links?: Edge[] }
export interface Edge { from: number; to: number; pace: number }
export interface Hazard extends HazardSpec { clock: Fuse; state: 'live' | 'blown' | 'safe' }
export interface Victim extends VictimSpec { clock: Fuse; state: 'trapped' | 'freed' | 'fled' }
export interface Stakes extends StakesSpec { clock: Fuse; state: 'live' | 'saved' | 'lost' }
export interface Surging extends SurgeSpec { surge: Surge; wet: number }
export interface Flare { at: number; after: number; heat: number; left: number }
export type Cause = 'flare' | 'wind' | 'overflow';

interface Watch { warned: boolean; armed: boolean; bursts: number; aim: number; cooled?: boolean }

export class Sim {
  readonly cells: Cell[];
  readonly chains: Chain[] = [];
  readonly hazards: Hazard[] = [];
  readonly victims: Victim[] = [];
  readonly stakes: Stakes[] = [];
  readonly surges: Surging[] = [];
  readonly flares: Flare[] = [];
  readonly wind: Wind | null;
  readonly level: number;
  setbacks = 0; saves = 0; lit = 0; put = 0; water = 0; t = 0;
  flow = 1;
  private events: SimEvent[] = [];
  private causes = new WeakMap<SimEvent, Cause>();
  private watch = new Map<object, Watch>();
  private queue: number[] = [];
  private lastOut = -1;
  private flowed = false;
  private pilot = new Pilot(this);

  constructor(r: Recipe, level = 1) {
    this.level = num(level, 1);
    if (Array.isArray(r.victims) && r.victims.length) settleVictims(r.victims.filter((v) => v && typeof v.name === 'string'), undefined, undefined, undefined, r);
    const spots = list(r.spots), m = mechanicsOf(r);
    const named = new Set(list(r.hazards).filter((h) => h && spots[h.at] && !spots[h.at].lit && !spots[h.at].wave && h.at !== h.source).map((h) => h.at));
    this.cells = spots.map((s, i) => new Cell(i, named.has(i) && !s.hazard ? sound(s, true) : s));
    this.wind = m.wind && typeof m.wind === 'object' ? new Wind(m.wind) : null;
    let n = 0;
    for (const c of this.cells) if (c.lit && ++n > MOST_LIT) { c.b.heat = 0; c.burned = false; this.hold(c); }
    if (!this.burning) { const w = this.nextWave(); if (w) this.raise(w); }
    this.lit = this.burning;
    for (const v of list(r.victims)) this.victims.push(this.seen({ ...v, blockers: this.burnable(v.blockers), clock: new Fuse(secs(v.fuse, 10)), state: 'trapped' as const }));
    this.extend({ chains: r.chains, hazards: r.hazards, stakes: r.stakes, surges: r.surges, extra: r.extra });
    this.arm();
  }

  get burning() { let n = 0; for (const c of this.cells) if (c.lit) n++; return n; }
  get over() { return !this.burning && !this.queue.length && !this.cells.some((c) => c.pending); }
  take(): SimEvent[] { const e = this.events; this.events = []; return e; }
  cause(e: SimEvent): Cause | undefined { return this.causes.get(e); }

  add(s: SpotSpec): number {
    if (!s) return -1;
    const c = new Cell(this.cells.length, s);
    if (c.lit && this.burning >= MOST_LIT) return -1;
    this.cells.push(c); if (c.lit) this.lit++;
    if (c.pending && !this.burning && !this.queue.length && this.nextWave() === c.pending) { this.raise(c.pending); this.lit++; }
    this.fronts(); this.pilot.reset();
    return c.i;
  }

  extend(r: Omit<Partial<Recipe>, 'spots' | 'victims'>) {
    for (const k of list(r.chains)) {
      const row = list(k.row).map((i) => (this.canBurn(i) ? i : -1));
      this.chains.push(this.seen({ ...k, row, every: secs(k.every, 8, LEAST_EVERY), hold: secs(k.hold, 12, 2), next: -1, from: -1 }));
    }
    for (const h of list(r.hazards)) {
      const ok = !!this.cells[h.at]?.spec.hazard && this.canBurn(h.source);
      this.hazards.push(this.seen({ ...h, catches: this.canBurn(h.catches) ? h.catches : undefined, clock: new Fuse(secs(h.fuse, 8)), state: ok ? 'live' as const : 'safe' as const }));
    }
    for (const s of list(r.stakes)) {
      this.stakes.push(this.seen({ ...s, catches: this.canBurn(s.catches) ? s.catches : undefined, clock: new Fuse(secs(s.fuse, 10)), state: this.canBurn(s.at) ? 'live' as const : 'saved' as const }));
    }
    for (const s of list(r.surges)) {
      const surge = new Surge(this.level);
      surge.t = surge.every - 4.5;
      this.surges.push(this.seen({ ...s, catches: this.burnable(s.catches), surge, wet: 0 }));
    }
    this.more(mechanicsOf(r));
    this.arm(); this.fronts(); this.pilot.reset();
  }

  private more(m: Mechanics) {
    for (const w of list<WebSpec>(m.webs)) {
      const links: Edge[] = [], ids = new Set<number>();
      for (const l of list(w?.links)) {
        const e = Array.isArray(l) ? { from: l[0], to: l[1], oneWay: false, pace: 1 } : (l as Exclude<typeof l, readonly [number, number]>);
        if (!e || e.from === e.to || !this.canBurn(e.from) || !this.canBurn(e.to)) continue;
        const pace = num(e.pace, 1, 0.25, 3);
        links.push({ from: e.from, to: e.to, pace });
        if (!e.oneWay) links.push({ from: e.to, to: e.from, pace });
        ids.add(e.from); ids.add(e.to);
      }
      if (!links.length) continue;
      const every = num(w.every, 8, LEAST_EVERY), hold = num(w.hold, 12, 2);
      for (let f = Math.round(num(w.fronts, 1, 1, 3)); f > 0; f--) this.chains.push(this.seen({ row: [...ids], every, hold, next: -1, from: -1, links }));
    }
    for (const f of list<FlareSpec>(m.flares)) for (const at of this.burnable(f?.at)) {
      if (!this.flares.some((q) => q.at === at)) this.flares.push(this.seen({ at, after: num(f.after, 7, 4, 30), heat: num(f.heat, 0.5, 0.2, 1), left: Math.round(num(f.times, 1, 1, 3)) }));
    }
  }

  private seen<T extends object>(o: T): T { this.watch.set(o, { warned: false, armed: false, bursts: 0, aim: -1 }); return o; }
  private of(o: object): Watch { return this.watch.get(o) ?? this.watch.get(this.seen(o))!; }
  private canBurn(i: number | undefined): i is number { const c = i === undefined ? undefined : this.cells[i]; return !!c && !c.spec.hazard; }
  private burnable(ids: readonly number[] | undefined) { return [...new Set(list(ids))].filter((i) => this.canBurn(i)); }
  private hold(c: Cell) { c.held = true; c.pending = 0; this.queue.push(c.i); }
  private emit(e: SimEvent, why?: Cause) { if (why) this.causes.set(e, why); this.events.push(e); }

  private arm() {
    const C = this.cells;
    const fit = (o: { clock: Fuse }, least: number) => {
      const w = this.of(o);
      if (w.armed) return;
      w.armed = true;
      if (o.clock.full < least) { const used = o.clock.full - o.clock.left; o.clock.full = least; o.clock.left = Math.max(0.1, least - used); }
    };
    for (const v of this.victims) if (this.active(v)) fit(v, leastFuse(this.freeCost(v), SLOW.victim, Math.max(1, v.blockers.filter((b) => C[b].heat > FREE_AT).length)));
    for (const s of this.stakes) if (s.state === 'live' && C[s.at].lit) fit(s, leastFuse(this.cost(s.at), SLOW.stakes));
    for (const h of this.hazards) if (this.heating(h)) { if (!this.of(h).armed) pressHazard(this, h); fit(h, leastHazard(this.cost(h.source), C[h.source].tough)); }
  }

  targetable(i: number) {
    const c = this.cells[i];
    if (!c) return false;
    if (c.lit || c.embers) return true;
    if (c.spec.hazard) return this.hazards.some((h) => h.at === i && this.heating(h) && (c.soak > 0 || h.clock.share < 0.97 || (!this.of(h).cooled && Number.isFinite(h.clock.full))));
    return this.chains.some((k) => k.next === i);
  }
  gauge(i: number) { const c = this.cells[i]; return !c ? 0 : c.lit ? c.heat : 1 - c.soak; }
  cost(i: number) { const c = this.cells[i]; return !c ? 0 : c.lit ? Math.max(0, c.heat - OUT_AT) * c.tough : (1 - c.soak) * SOAK; }
  passCost(i: number) { const c = this.cells[i]; return Math.max(0, c.heat - FREE_AT) * c.tough; }
  private freeCost(v: Victim) { return v.blockers.reduce((t, b) => t + this.passCost(b), 0); }

  heating(h: Hazard) { return h.state === 'live' && !!this.cells[h.source]?.lit; }
  active(v: Victim) { return v.state === 'trapped' && !v.blockers.some((b) => this.cells[b]?.pending || this.cells[b]?.held); }

  pace(k: Chain, from: number, to: number) {
    let p = 1;
    if (k.links) p = k.links.find((e) => e.from === from && e.to === to)?.pace ?? 1;
    return this.wind ? p * this.wind.pace(this.cells[from].spec.at, this.cells[to].spec.at) : p;
  }
  spreadLeft(k: Chain) { return k.next < 0 ? Infinity : ((1 - this.cells[k.next].warm) * k.every) / (creep(this.cells[k.from].heat) * this.pace(k, k.from, k.next)); }
  feeders(k: Chain, to: number) {
    const C = this.cells, out = new Set<number>();
    if (k.links) { for (const e of k.links) if (e.to === to && C[e.from].lit) out.add(e.from); }
    else k.row.forEach((i, j) => { if (i === to) for (const n of [k.row[j - 1], k.row[j + 1]]) if (n >= 0 && C[n].lit) out.add(n); });
    return [...out];
  }

  blocker(v: Victim) {
    const w = this.of(v);
    let best = -1, top = -1;
    for (const b of v.blockers) { const c = this.passCost(b); if (c > top) { top = c; best = b; } }
    if (w.aim >= 0 && this.passCost(w.aim) > 0 && this.passCost(w.aim) > top - 1) return w.aim;
    return (w.aim = best);
  }

  threats(): Threat[] {
    const out: Threat[] = [], C = this.cells;
    this.victims.forEach((v, who) => {
      if (!this.active(v) || !v.blockers.length) return;
      out.push({ at: this.blocker(v), what: 'victim', label: `${v.name} trapped`, left: v.clock.left, share: v.clock.share, cost: this.freeCost(v), who });
    });
    for (const s of this.stakes) if (s.state === 'live' && C[s.at].lit) out.push({ at: s.at, what: 'stakes', label: s.what, left: s.clock.left, share: s.clock.share, cost: this.cost(s.at) });
    for (const h of this.hazards) if (this.heating(h)) out.push({ at: h.at, what: 'hazard', label: C[h.at].label, left: h.clock.left, share: h.clock.share, cost: this.cost(h.at) });
    for (const k of this.chains) if (k.next >= 0) {
      const w = C[k.next].warm, name = lower(C[k.next].label);
      const blown = this.wind && this.wind.pace(C[k.from].spec.at, C[k.next].spec.at) > 1.15;
      out.push({ at: k.next, what: 'spread', label: blown ? `Wind blows it to ${name}` : `Spreading to ${name}`, left: this.spreadLeft(k), share: 1 - w, cost: this.cost(k.next) });
    }
    for (const f of this.flares) if (C[f.at].embers) { const w = C[f.at].warm; out.push({ at: f.at, what: 'spread', label: `Embers in ${lower(C[f.at].label)}`, left: (1 - w) * f.after, share: 1 - w, cost: this.cost(f.at) }); }
    for (const g of this.surges) if (C[g.at]?.lit) out.push({ at: g.at, what: 'surge', label: 'Next surge', left: Math.max(0, g.surge.every - g.surge.t), share: clamp(1 - g.surge.t / g.surge.every), cost: 0.5 });
    return out.sort((a, b) => a.left - b.left);
  }

  wisest(keep = -1): number { return this.pilot.pick(keep); }

  light(i: number, from: number, heat = 0.75) {
    const c = this.cells[i];
    if (!c || c.lit || c.spec.hazard || this.burning >= MOST_LIT) return false;
    if (c.held) { c.held = false; this.queue = this.queue.filter((q) => q !== i); }
    c.b.heat = num(heat, 0.75, 0.1, 1); c.burned = true; c.warm = 0; c.soak = 0; c.soaked = 0; c.pending = 0; c.embers = false;
    this.lit++; this.events.push({ type: 'caught', at: i, from });
    return true;
  }
  private relight(i: number, from: number, heat: number, why: Cause) {
    if (!this.light(i, from, heat)) return false;
    this.causes.set(this.events[this.events.length - 1], why);
    return true;
  }

  private fronts() {
    const C = this.cells, full = this.burning >= MOST_LIT, taken = new Set<number>(), before = this.chains.map((k) => k.next);
    const open = (i: number) => { const c = C[i]; return !!c && !c.lit && !c.burned && !c.pending && !c.held && c.soaked <= 0 && !taken.has(i); };
    for (const k of this.chains) {
      let next = -1, from = -1;
      if (!full && (k.links || this.wind)) {
        const edges = k.links ?? this.rowEdges(k);
        if (k.next >= 0 && open(k.next) && C[k.from].lit) { next = k.next; from = k.from; }
        else {
          let top = 0;
          for (const e of edges) {
            if (!C[e.from].lit || !open(e.to)) continue;
            const p = e.pace * (this.wind ? this.wind.pace(C[e.from].spec.at, C[e.to].spec.at) : 1);
            if (p > top + 1e-9) { top = p; next = e.to; from = e.from; }
          }
        }
      } else if (!full) {
        for (let j = 0; j < k.row.length && next < 0; j++) {
          if (!C[k.row[j]]?.lit) continue;
          for (const n of [j + 1, j - 1]) if (open(k.row[n])) { next = k.row[n]; from = k.row[j]; break; }
        }
      }
      if (next >= 0) taken.add(next);
      if (next !== k.next) this.of(k).warned = false;
      k.next = next; k.from = from;
    }
    for (const i of before) if (i >= 0 && !taken.has(i) && !C[i].embers) { C[i].warm = 0; C[i].soak = 0; }
  }
  private rowEdges(k: Chain): Edge[] {
    const out: Edge[] = [];
    k.row.forEach((i, j) => { if (i >= 0) for (const n of [k.row[j + 1], k.row[j - 1]]) if (n >= 0 && n !== i) out.push({ from: i, to: n, pace: 1 }); });
    return out;
  }

  spray(i: number, dt: number, flow = 1, beside = false) {
    const c = this.cells[i];
    if (!c || !(flow > 0) || !(dt > 0)) return;
    if (!beside) { this.water += dt; this.flow = this.flowed ? this.flow + (flow - this.flow) * Math.min(1, dt * 2) : flow; this.flowed = true; }
    if (c.lit) {
      for (const g of this.surges) if (g.at === i) g.wet = SURGE_WET;
      if (c.b.douse(dt, flow, c.tough)) {
        this.put++; this.lastOut = i; this.events.push({ type: 'out', at: i });
        const f = this.flares.find((q) => q.at === i && q.left > 0);
        if (f && this.burning) { f.left--; c.embers = true; c.warm = 0; c.soak = 0; this.of(f).warned = false; }
        this.settle();
      }
      return;
    }
    if (!this.targetable(i)) return;
    c.soak += (dt * flow) / SOAK;
    if (c.soak < 1) return;
    c.soak = 0;
    if (c.spec.hazard) {
      for (const h of this.hazards) if (h.at === i && h.state === 'live') { h.clock.left = h.clock.full = this.heating(h) ? cooledFor(this, h) : h.clock.full; this.of(h).warned = false; this.of(h).cooled = true; }
      this.saves++; this.events.push({ type: 'cooled', at: i }); return;
    }
    if (c.embers) { c.embers = false; c.warm = 0; this.saves++; this.emit({ type: 'soaked', at: i }, 'flare'); return; }
    const k = this.chains.find((q) => q.next === i);
    if (k) { c.soaked = k.hold; c.warm = 0; this.saves++; this.events.push({ type: 'soaked', at: i }); this.fronts(); }
  }

  private nextWave() { let w = 0; for (const c of this.cells) if (c.pending && (!w || c.pending < w)) w = c.pending; return w; }
  private raise(wave: number) {
    let n = this.burning;
    for (const c of this.cells) {
      if (c.pending !== wave) continue;
      if (n >= MOST_LIT) { this.hold(c); continue; }
      c.pending = 0; c.b.heat = c.spec.lit || 1; c.burned = true; n++;
    }
    return n;
  }

  private settle() {
    const C = this.cells;
    while (this.queue.length && this.burning < MOST_LIT) {
      const i = this.queue[0];
      if (C[i].lit) { C[i].held = false; this.queue.shift(); continue; }
      this.relight(i, this.lastOut >= 0 ? this.lastOut : i, C[i].spec.lit || 1, 'overflow');
    }
    this.victims.forEach((v, who) => {
      if (!this.active(v) || !v.blockers.every((b) => C[b].heat <= FREE_AT)) return;
      v.state = 'freed';
      if (v.blockers.length) this.saves++;
      this.events.push({ type: 'freed', who });
    });
    for (const s of this.stakes) if (s.state === 'live' && C[s.at].burned && !C[s.at].lit) { s.state = 'saved'; this.saves++; this.events.push({ type: 'saved', at: s.at, what: s.what }); }
    for (const h of this.hazards) if (h.state === 'live' && C[h.source].burned && !C[h.source].lit) { h.state = 'safe'; if (!this.hazards.some((q) => q.at === h.at && this.heating(q))) C[h.at].soak = 0; }
    if (!this.burning) {
      for (const f of this.flares) { const c = C[f.at]; if (c.embers) { c.embers = false; c.warm = 0; c.soak = 0; } }
      const wave = this.nextWave();
      if (wave) { this.lit += this.raise(wave); this.events.push({ type: 'wave', wave }); }
    }
    this.fronts();
  }

  private warn(o: object, at: number, what: ThreatKind, left: number, full: number, cost: number, handled: boolean, why?: Cause) {
    const w = this.of(o);
    if (w.warned || handled) return;
    if (left > Math.min(clamp(cost * 0.6 + 2.5, 3, 5), Math.max(full * 0.5, Math.min(full, 2.2)))) return;
    w.warned = true; this.emit({ type: 'warn', at, what }, why);
  }

  tick(dt: number, on = -1, beside: readonly number[] = NONE) {
    if (!(dt > 0)) return;
    const wetOn = (i: number) => i === on || (beside.length > 0 && beside.includes(i));
    const C = this.cells, flow = Math.max(0.5, this.flow);
    this.t += dt;
    for (const c of C) { if (!wetOn(c.i)) c.b.grow(dt); if (c.soaked > 0) c.soaked = Math.max(0, c.soaked - dt); }
    this.settle();
    this.arm();
    if (this.wind?.tick(this.t, dt)) {
      const k = this.chains.find((q) => q.next >= 0);
      if (k) this.emit({ type: 'warn', at: k.next, what: 'spread' }, 'wind');
    }
    for (const k of this.chains) {
      if (k.next < 0) continue;
      const c = C[k.next];
      if (on !== k.next) c.warm += (dt / k.every) * creep(C[k.from].heat) * this.pace(k, k.from, k.next);
      if (c.warm >= 1) {
        const free = !clocked(this, c.i);
        const first = free && !C.some((q) => q.tough !== q.spec.tough);
        if (this.light(k.next, k.from, first ? CAUGHT_HEAT : 0.75)) { this.setbacks++; if (first) c.tough = caughtTough(c.spec.tough); }
        this.fronts(); continue;
      }
      const left = this.spreadLeft(k);
      this.warn(k, k.next, 'spread', left, k.every, SOAK, on === k.next || (on === k.from && this.cost(on) / flow < left));
    }
    for (const f of this.flares) {
      const c = C[f.at];
      if (!c.embers) continue;
      if (on !== f.at) c.warm = Math.min(1, c.warm + dt / f.after);
      if (c.warm >= 1) { if (this.relight(f.at, f.at, f.heat, 'flare')) this.setbacks++; continue; }
      this.warn(f, f.at, 'spread', (1 - c.warm) * f.after, f.after, SOAK, on === f.at, 'flare');
    }
    for (const h of this.hazards) {
      if (!this.heating(h)) continue;
      if (!h.clock.burn(on === h.at ? dt * SLOW.hazard : dt)) {
        this.warn(h, h.at, 'hazard', h.clock.left, h.clock.full, SOAK, on === h.at || (on === h.source && this.cost(on) / flow < h.clock.left));
        continue;
      }
      h.state = 'blown'; this.setbacks++; C[h.source].b.heat = 1;
      if (!this.hazards.some((q) => q.at === h.at && this.heating(q))) C[h.at].soak = 0;
      this.events.push({ type: 'blown', at: h.at, source: h.source });
      if (h.catches !== undefined) this.light(h.catches, h.at, 0.9);
    }
    this.victims.forEach((v, who) => {
      if (!this.active(v)) return;
      const wet = v.blockers.some(wetOn);
      if (v.clock.burn(wet ? dt * SLOW.victim : dt)) { v.state = 'fled'; this.setbacks++; this.events.push({ type: 'fled', who }); return; }
      const cost = this.freeCost(v);
      this.warn(v, this.blocker(v), 'victim', v.clock.left, v.clock.full, cost, wet && (cost / flow) * SLOW.victim < v.clock.left);
    });
    for (const s of this.stakes) {
      if (s.state !== 'live' || !C[s.at].lit) continue;
      if (!s.clock.burn(wetOn(s.at) ? dt * SLOW.stakes : dt)) {
        const cost = this.cost(s.at);
        this.warn(s, s.at, 'stakes', s.clock.left, s.clock.full, cost, wetOn(s.at) && (cost / flow) * SLOW.stakes < s.clock.left);
        continue;
      }
      s.state = 'lost'; this.setbacks++;
      this.events.push({ type: 'lost', at: s.at, what: s.what });
      if (s.catches === undefined || !this.light(s.catches, s.at, 0.9)) C[s.at].b.heat = 1;
    }
    for (const g of this.surges) {
      const c = C[g.at];
      if (!c?.lit) continue;
      g.wet -= dt;
      const r = g.surge.tick(dt, g.wet > 0);
      if (r === 'warn') this.events.push({ type: 'warn', at: g.at, what: 'surge' });
      else if (r === 'held') { this.saves++; this.events.push({ type: 'held', at: g.at }); }
      else if (r === 'burst') {
        if (++this.of(g).bursts <= SURGE_SETBACKS) this.setbacks++;
        c.b.heat = Math.min(1, c.heat + Math.min(0.3, (0.5 * g.surge.every) / c.spec.tough));
        this.events.push({ type: 'burst', at: g.at });
        const k = g.catches.find((i) => !C[i].burned && !C[i].held);
        if (k !== undefined) this.light(k, g.at);
      }
    }
    this.fronts();
  }

  static effort(r: Recipe) { return effortOf(r); }
}
