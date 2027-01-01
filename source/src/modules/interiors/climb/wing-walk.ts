import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Cut } from '../hero-parts-plan.ts';
import type { HeroLevel } from '../hero-spec.ts';
import { climbed, offStair, type HeroStair } from '../hero-stairs.ts';
import type { OpenDoor } from './tall-keep.ts';
import { measure, measuredCost, type Measured } from './wing-cost.ts';
import { STAIR_NEED, alongCore, chooseWings, costOf, keeperOf, needBeside, needOf, partAt, type Owned, type WingPlan } from './wing-plan.ts';
import { MAIN, WING_LIMIT, fitsWings, sumCost, type WingCost } from './wing-spec.ts';

const STEP = 1.5;
const TAKEN = 0.12;
const ON = 1;

type Plan = ReturnType<typeof chooseWings>;
const same = (a: ReadonlySet<Cut>, b: ReadonlySet<Cut>) => a.size === b.size && [...a].every((c) => b.has(c));

export class WingWalk {
  readonly W: WingPlan;
  at: XZ;
  level: HeroLevel;
  private along: number | undefined;
  private heading: XZ | undefined;
  private was: Cut | undefined;
  private stairs: HeroStair[] = [];
  private must = new Set<Cut>();
  private plan: Plan | null = null;
  private measured = new Map<Cut, Measured>();
  private declared = new Map<Cut, WingCost | null>();
  private warned = new Set<string>();
  sitters: (() => readonly Owned[]) | null = null;

  constructor(W: WingPlan, l: HeroLevel, at: XZ) {
    this.W = W; this.level = l; this.at = [at[0], at[1]];
    for (const c of [W.cuts.main, ...W.cuts.parts]) this.declared.set(c, c.cost ?? null);
  }

  private levelOf(n: number) { return this.W.spec.levels.find((l) => l.level === n); }

  now(cap: number, held: ReadonlySet<Cut>): Plan {
    return (this.plan ??= chooseWings(this.W, this.level, cap, { at: this.at, along: this.along, heading: this.heading, was: this.was, held, stairs: this.stairs, must: [...this.must] }));
  }
  there(l: HeroLevel, at: XZ | undefined, cap: number, held: ReadonlySet<Cut>) {
    return chooseWings(this.W, l, cap, { at, held });
  }
  stale() { this.plan = null; }

  arrive(l: HeroLevel, at: XZ) {
    this.was = this.plan?.here;
    this.level = l; this.at = [at[0], at[1]];
    this.along = this.heading = undefined;
    this.stairs = []; this.must = new Set();
    this.stale();
  }

  follow(l: HeroLevel, p: { x: number; y: number; z: number }, cap: number, held: ReadonlySet<Cut>, stairs: readonly HeroStair[] = this.stairs): boolean {
    const at: XZ = [p.x, p.z], d = Math.hypot(at[0] - this.at[0], at[1] - this.at[1]), before = this.now(cap, held);
    const here = partAt(this.W, l, at);
    const along = this.alongAt(l, here, at, p.y, d > 0.3 && d < 8 ? [(at[0] - this.at[0]) / d, (at[1] - this.at[1]) / d] : this.heading);
    const moved = stairs.length !== this.stairs.length || stairs.some((k, i) => k !== this.stairs[i]);
    if (l === this.level && here === before.here && along === this.along && d < STEP && !moved) return false;
    if (d > 8) this.heading = undefined; else if (d > 0.3) this.heading = [(at[0] - this.at[0]) / d, (at[1] - this.at[1]) / d];
    if (here !== before.here) { this.was = before.here; this.must = new Set(); }
    this.level = l; this.at = at; this.along = along; this.stairs = [...stairs];
    this.stale();
    const after = this.now(cap, held);
    return !same(before.need, after.need) || !same(before.ahead, after.ahead) || before.levels.size !== after.levels.size || [...after.levels].some((n) => !before.levels.has(n));
  }

  private alongAt(l: HeroLevel, here: Cut, at: XZ, y: number, heading?: XZ) {
    if (!here.wing?.core) return undefined;
    let best: number | undefined, d = Infinity, next: number | undefined, e = Infinity, back = Infinity;
    const left = l !== this.level ? this.level.level : this.along;
    for (const f of this.W.flights) {
      if (f.a !== here && f.b !== here) continue;
      const [from, to] = f.k.at.level === l.level ? [f.k.at, f.k.to] : [f.k.to, f.k.at];
      if (from.level !== l.level) continue;
      const off = offStair(this.W.spec, f.k, at[0], at[1]), up = climbed(f.k, l.level, y), x = from.at[0] - at[0], z = from.at[1] - at[1], m = Math.hypot(x, z);
      if (up > TAKEN && off < ON && up < Math.abs(to.y - from.y) + 0.3) {
        const rank = off + m * 0.1;
        if (rank < d) { d = rank; best = to.level; }
      }
      if (to.level === left) { back = Math.min(back, m); continue; }
      if (heading && m < STAIR_NEED && (x * heading[0] + z * heading[1]) / (m || 1) > 0.6 && m < e) { e = m; next = to.level; }
    }
    if (best !== undefined) return best;
    if (next !== undefined && e < back - 1 && l === this.level) return next;
    return alongCore(this.W, here, l, at, left);
  }

  ask(l: HeroLevel, at: XZ) {
    const c = partAt(this.W, l, at);
    if (c === this.W.cuts.main || this.must.has(c)) return false;
    this.must.add(c);
    this.stale();
    return true;
  }

  needAt(l: HeroLevel, at: XZ, cap = Infinity) { return needOf(this.W, partAt(this.W, l, at), l, at, undefined, cap); }
  partAt(l: HeroLevel, at: XZ) { return partAt(this.W, l, at); }
  owner(q: Owned) { return keeperOf(this.W, q); }

  opening(levels: readonly number[], doors?: readonly OpenDoor[], cap = Infinity) {
    const out = new Set<Cut>();
    if (this.W.drum && doors?.length) {
      const d = doors.reduce((a, b) => (Math.hypot(b.at[0] - this.at[0], b.at[1] - this.at[1]) < Math.hypot(a.at[0] - this.at[0], a.at[1] - this.at[1]) ? b : a));
      const l = this.levelOf(d.level);
      if (l && d.drum) for (const c of this.needAt(l, d.at, cap)) out.add(c);
      else if (l) {
        for (const c of needBeside(this.W, partAt(this.W, l, d.at), l, d.at)) out.add(c);
        for (const n of d.keep) { const q = this.levelOf(n); if (q && n !== d.level) out.add(partAt(this.W, q, d.at)); }
      }
      out.delete(this.W.cuts.main);
      return out;
    }
    for (const k of this.W.spec.hops) {
      if (!k.leave || !levels.includes(k.at.level)) continue;
      const l = this.levelOf(k.at.level);
      if (l) for (const c of this.needAt(l, k.at.at, cap)) out.add(c);
    }
    return out;
  }

  built(c: Cut, roots: readonly THREE.Object3D[], pics: Iterable<THREE.Texture>) {
    const m = measure(roots, pics);
    this.measured.set(c, m);
    if (!this.declared.get(c)) { c.cost = measuredCost([m]); this.stale(); }
  }
  dropped(c: Cut) { this.measured.delete(c); }

  warn(P: Plan) {
    if (!P.over) return;
    const k = `${P.here.id}|${this.level.level}`;
    if (this.warned.has(k)) return;
    this.warned.add(k);
    console.warn(`[interiors] ${this.W.spec.id}: parts needed at ${P.here.id || MAIN} cost ${P.cost.draws} draws and ${P.cost.triangles} triangles, over ${WING_LIMIT.draws} draws, ${WING_LIMIT.triangles} triangles or the memory allowed`);
  }

  state(held: readonly Cut[], P: Plan) {
    const all = [this.W.cuts.main, ...held], s = this.W.spec, sitters = this.sitters?.() ?? (s.audience ?? []).flatMap((g) => g.seats);
    const own = (c: Cut) => {
      const n = (list: readonly Owned[]) => list.filter((q) => this.owner(q) === c).length, audience = n(sitters);
      return {
        furniture: n(s.furniture), people: n(s.people) + audience, audience,
        lights: n(s.lamps) + n(s.afterDark?.lamps ?? []), seats: n(s.seats), interactions: n(s.marks ?? []),
      };
    };
    const cost = sumCost(all.map(costOf));
    return {
      at: P.here.id || MAIN, wing: P.here.wing?.wing ?? '', along: this.along, need: [...P.need].map((c) => c.id), ahead: [...P.ahead].map((c) => c.id),
      cost, measured: measuredCost(all.flatMap((c) => this.measured.get(c) ?? [])), limit: WING_LIMIT, fits: fitsWings(cost), over: P.over,
      owns: Object.fromEntries(all.map((c) => [c.id || MAIN, own(c)])),
    };
  }
}
