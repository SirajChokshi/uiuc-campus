
import { stepsFrom, type Doors } from '../world/terrainfix/trees/doors.ts';
import type { Footing } from '../world/terrainfix/trees/footing.ts';
import { SQUEEZE, SQUEEZE_CONE, leanSeed, squeezeOf, standIns, strainOf, type Model, type Wear } from '../world/terrainfix/trees/shape.ts';
import { Patch, type Built } from './built.ts';
import { FLOOR, GAP, Shaper, place, reachOf, type Fitted, type Hull, type Pose } from './canopy.ts';
import { FIT, reshape } from './fit.ts';
import type { Layout, Tree } from './layout.ts';
import { remap, scaleOf, stemOf, type Roads, type Worn } from './roadside.ts';
import { SPECIES, isConifer, speciesIndex } from './species.ts';

export type How = 'clear' | 'trimmed' | 'resized' | 'moved' | 'dropped';
export interface Outcome { how: How; worn: Worn; fit: Float32Array; x: number; y: number; z: number; depth: number; keep: number; scale: number; yaw?: number; sp?: number; seed?: number }

const SUNK = 0.05;
const LEAST = 0.5, LEAST_REAL = 0.45;
const LAST = 0.08;
const HOLD = 0.35, SLIM = 0.76;

export const recorded = (t: Tree) => !!t.known || !!t.taxon;

interface Try { x: number; y: number; z: number; k: number; wide: number; tall: number; lift: number; fit: Float32Array; f: Fitted; w: Wear; yaw: number; seed: number; strain: number; v: number }

type Home = { x: number; y: number; z: number; worn: Worn; fit: Float32Array; yaw: number; sp: number; seed: number };
const HIDES = 4;

export interface Extra { bySpecies?: readonly number[][]; worn?: Worn[]; pinned?: ReadonlySet<number>; footing?: Footing;   doors?: Doors }

export class Clearer {
  private shaper = new Shaper();
  private patch = new Patch();
  private L: Layout; private models: readonly Model[]; private built: Built; private roads: Roads;
  private ground: (x: number, z: number) => number;
  private extra: Extra;

  constructor(L: Layout, models: readonly Model[], built: Built, roads: Roads, ground: (x: number, z: number) => number, extra: Extra = {}) {
    this.L = L; this.models = models; this.built = built; this.roads = roads; this.extra = extra;
    this.ground = extra.footing ? (x, z) => extra.footing!.seat(x, z, ground(x, z)) : ground;
  }

  pose(t: Tree, h: Hull, x: number, y: number, z: number, wide: number, tall: number, lift: number): Pose {
    return { x, y: y - SUNK, z, yaw: t.yaw, wide, tall, seed: Math.fround(t.seed), bend: remap(h.form ?? { base: 0, span: h.top }, tall, lift) };
  }

  settle(i: number, worn: Worn, fits: Float32Array, mayMove = true): Outcome {
    const t = this.L.trees[i], { y, yaw, sp, seed } = t, list = this.extra.worn, was = list?.[i];
    if (this.extra.footing) t.y = this.extra.footing.seat(t.x, t.z, y, t.trunk);
    const x = t.x, z = t.z;
    try {
      const home = { x, y: t.y, z, worn, fit: fits.slice(i * FIT, (i + 1) * FIT), yaw, sp, seed };
      let o = this.solve(i, t, home, mayMove), from: Home = home;
      if (this.roads.mend && o.how !== 'dropped') {
        const at: Home = { x: o.x, y: o.y, z: o.z, worn: o.worn, fit: o.fit, yaw: o.yaw ?? yaw, sp: o.sp ?? sp, seed: o.seed ?? seed };
        t.yaw = at.yaw; t.sp = at.sp; t.seed = at.seed;
        const n = this.roads.mend(i, o, (w) => this.solve(i, t, { ...at, worn: w, fit: new Float32Array(FIT), sp: t.sp }, false));
        if (n && n.worn.model !== o.worn.model) {
          o = { ...n, sp: n.sp ?? t.sp, yaw: n.yaw ?? at.yaw, seed: n.seed ?? at.seed };
          from = { ...home, worn: o.worn, sp: o.sp! };
        } else if (n) o = n;
        t.yaw = yaw; t.sp = sp; t.seed = seed;
      }
      return this.extra.doors && mayMove && o.how !== 'dropped' ? this.offDoors(i, t, from, o, this.extra.doors) : o;
    } finally { t.x = x; t.z = z; t.y = y; t.yaw = yaw; t.sp = sp; t.seed = seed; if (list && was) list[i] = was; }
  }

  private offDoors(i: number, t: Tree, home: Home, o: Outcome, doors: Doors): Outcome {
    const stem = Math.min(0.5, t.trunk), real = recorded(t), list = this.extra.worn;
    const reset = () => { t.yaw = home.yaw; t.sp = home.sp; t.seed = home.seed; if (list) list[i] = home.worn; };
    const hidden = (q: Outcome, spare = 0) => {
      const h = this.models[q.worn.model].hull!, near = doors.near(q.x, q.z, h.reach * q.worn.wide);
      if (!near.length) return { n: 0, door: null };
      t.yaw = q.yaw ?? home.yaw; t.seed = q.seed ?? home.seed;
      const r = doors.hides(near, h, this.pose(t, h, q.x, q.y, q.z, q.worn.wide, q.worn.tall, q.worn.lift), q.fit, spare);
      reset();
      return r;
    };
    reset();
    const shut = doors.blocks(o.x, o.z, stem), hid = shut ? { n: 0, door: shut } : hidden(o);
    if (!shut && hid.n < HIDES) return o;
    const door = hid.door!, site = this.L.site, least = Math.min(o.scale, 0.85) * 0.85, strain0 = strainOf(o.fit, this.models[o.worn.model].hull!, o.worn.tall);
    const zone = site.areaAt(o.x, o.z)?.item, soft = site.roots(o.x, o.z, 0.3), grate = site.inGrate(o.x, o.z);
    const gap = site.roadGap(o.x, o.z, false), drive = site.roadGap(o.x, o.z, false, true), wall = site.wallGap(o.x, o.z);
    const tryAt = (x: number, y: number, z: number, k = 1, as?: Wear): Outcome | null => {
      const { height, radius } = t, model = as?.model ?? home.worn.model, sp = as?.sp ?? home.sp;
      t.height = height * k; t.radius = radius * k;
      try {
        const [wide, tall] = scaleOf(t, this.models[model]), none = new Float32Array(FIT);
        reset(); t.sp = sp;
        const curb = shut && Math.abs(site.roadGap(x, z, false, true) - drive) < 0.3;
        if (curb) { t.x = x; t.z = z; }
        const worn: Worn = { model, wide, tall, lift: 0 };
        if (list) list[i] = worn;
        const lift = worn.lift = this.roads.lift(i, x, y, z, wide, tall, none);
        if (lift < 0) return null;
        if (lift) worn.shaped = true;
        t.x = x; t.y = y; t.z = z;
        const q = this.solve(i, t, { ...home, x, y, z, worn, fit: none, sp }, false);
        const strain = strainOf(q.fit, this.models[q.worn.model].hull!, q.worn.tall);
        if (strain > Math.max(SQUEEZE + LAST, shut ? strain0 + 0.1 : 0) || q.scale * k < (shut ? Math.min(least, 0.5) : least)) return null;
        return { ...q, how: x !== home.x || z !== home.z ? 'moved' : 'resized', scale: q.scale * k, depth: o.depth, sp: q.sp ?? sp, worn: { ...q.worn, shaped: true } };
      } finally { reset(); t.x = home.x; t.y = home.y; t.z = home.z; t.height = height; t.radius = radius; }
    };
    const roomy = (x: number, z: number) => {
      if (doors.blocks(x, z, stem, shut ? 0.35 : 0.5) || !site.inBounds(x, z, 1) || site.treeless(x, z) || site.onPrint(x, z, 0.6) || (!real && site.crowds(x, z))) return false;
      if (site.wallGap(x, z) < Math.min(1.2, wall)) return false;
      const g = site.areaAt(x, z);
      if (g && (g.item.kind === 'water' || ((g.ground === 'blocked' || g.ground === 'turf') && g.item !== zone))) return false;
      if (grate && !shut ? !site.inGrate(x, z) : soft ? !site.roots(x, z, 0.3) : !site.roots(x, z, 0.3) && site.surface(x, z) !== site.surface(o.x, o.z)) return false;
      if (!site.inGrate(x, z) && site.roadGap(x, z, false) < Math.min(stem + 0.2, Math.max(0, gap))) return false;
      if (site.roadGap(x, z, false, true) < Math.min(0.8, drive - 0.1) || site.blocked(x, z, 0.6)) return false;
      if (this.L.near(x, z, 5).some((n) => n !== t && Math.hypot(n.x - x, n.z - z) < Math.max(shut ? 2.2 : 2.5, Math.min(shut ? 3 : 4, (n.radius + t.radius) * 0.5)))) return false;
      const y = this.ground(x, z), P = this.built.patch(this.patch, x, y - SUNK, z, 3);
      return Math.abs(y - o.y) < 1.5 && P.nearest(x, z, shut ? 0.6 : 1, y + 1, y + (shut ? 2.2 : 3.2))[0] === Infinity && !this.extra.footing?.caught(x, z, y);
    };
    let best: Outcome | null = null, score = -Infinity;
    const consider = (q: Outcome | null, d: number) => {
      if (!q) return false;
      const left = hidden(q, 0.3).n;
      if (!shut && left >= HIDES / 2) return false;
      const v = q.scale - Math.min(left, 10) * 0.02 - d * 0.04 - strainOf(q.fit, this.models[q.worn.model].hull!, q.worn.tall) * 0.5;
      if (v > score) { score = v; best = q; }
      return v > 0.8;
    };
    if (!shut) for (const k of [0.85, 0.72]) if (consider(tryAt(o.x, o.y, o.z, k), 1)) break;
    const tried: [number, number][] = [];
    if (score < 0.8) for (const [x, z] of stepsFrom(door, o.x, o.z, real ? (shut ? 7 : 3.5) : 7, grate || !soft)) {
      if (tried.some(([a, b]) => Math.hypot(a - x, b - z) < 1.2) || !roomy(x, z)) continue;
      tried.push([x, z]);
      const y = this.ground(x, z), d = Math.hypot(x - o.x, z - o.z);
      if (consider(tryAt(x, y, z), d) || tried.length >= 8) break;
    }
    const by = this.extra.bySpecies;
    if (!best && !real && by && list && isConifer(SPECIES[home.sp].id) && !this.extra.pinned?.has(home.worn.model)) {
      const sp = speciesIndex('maple'), model = by[sp]?.reduce((a, b) => (Math.abs(Math.log(t.height / this.models[b].height)) < Math.abs(Math.log(t.height / this.models[a].height)) ? b : a), by[sp]?.[0]);
      if (model !== undefined && this.models[model].hull) {
        const as: Wear = { model, sp, wide: 1, tall: 1, cost: 0 };
        if (!shut) consider(tryAt(o.x, o.y, o.z, 1, as), 0);
        for (const [x, z] of tried.slice(0, 3)) if (score < 0.7) consider(tryAt(x, this.ground(x, z), z, 1, as), Math.hypot(x - o.x, z - o.z));
      }
    }
    if (best) return best;
    return !real && (shut || hid.n >= HIDES * 2) ? { ...o, how: 'dropped' } : o;
  }

  apply(i: number, o: Outcome) {
    const t = this.L.trees[i];
    if (o.how === 'dropped') { this.roads.fell(i); return; }
    if (o.yaw !== undefined) t.yaw = o.yaw;
    if (o.sp !== undefined) t.sp = o.sp;
    if (o.seed !== undefined) t.seed = o.seed;
    t.y = o.y;
    if (t.x !== o.x || t.z !== o.z) { this.L.grid.remove(t, t.x, t.z); t.x = o.x; t.y = o.y; t.z = o.z; this.L.grid.add(t, t.x, t.z); }
  }

  private loose(i: number, t: Tree, same: Outcome, R: number): Outcome {
    const w = same.worn, f = same.fit;
    if (!f[7] || squeezeOf(f) <= SQUEEZE * 0.75) return same;
    if (!f[0] && !f[1] && !f[3] && w.shaped) return same;
    const none = new Float32Array(FIT), tall = Math.max(w.tall, scaleOf(t, this.models[w.model])[1]);
    for (const s of [tall, w.tall]) {
      const lift = this.roads.lift(i, t.x, t.y, t.z, w.wide, s, none);
      if (lift >= 0) return { ...same, fit: none, worn: { model: w.model, wide: w.wide, tall: s, lift, ...(lift ? { shaped: true } : {}) } };
    }
    return same;
  }

  private solve(i: number, t: Tree, home: Home, mayMove: boolean): Outcome {
    const w0 = home.worn, m = this.models[w0.model], h = m.hull!, [wide0, tall0] = scaleOf(t, m);
    const same: Outcome = { how: 'clear', worn: w0, fit: home.fit, x: home.x, y: home.y, z: home.z, depth: 0, keep: 1, scale: 1 };
    const R = Math.min(24, reachOf(h, wide0)) + GAP + 0.5;
    if (!this.built.any(home.x, home.z, R)) return this.loose(i, t, same, R);
    const real = recorded(t), roam = mayMove ? 5 : 0;
    const P = this.built.patch(this.patch, home.x, home.y - SUNK, home.z, R + roam);
    if (!P.count) return this.loose(i, t, same, R);
    const stem = Math.min(1, stemOf(t, m, wide0)), conifer = isConifer(SPECIES[t.sp].id);
    const cap = conifer ? SQUEEZE_CONE : SQUEEZE, least = real ? LEAST_REAL : LEAST;
    const own: Wear = { model: w0.model, sp: home.sp, wide: wide0, tall: tall0, cost: 0 };

    const free = (x: number, y: number, z: number, r: number) => P.nearest(x, z, r, y + FLOOR + 0.7, y + 3.2)[0] === Infinity;
    const wear = (w: Wear, yaw: number, seed: number) => {
      t.yaw = yaw; t.sp = w.sp; t.seed = seed;
      if (this.extra.worn) this.extra.worn[i] = w.model === w0.model ? w0 : { ...w0, model: w.model };
    };
    const attempt = (x: number, y: number, z: number, k: number, w: Wear = own, yaw = home.yaw, seed = home.seed, even = false): Try | null => {
      wear(w, yaw, seed);
      const M = this.models[w.model], H = M.hull!;
      const wide = w.wide * k, tall = even ? w.tall * k : Math.min(w.tall * (k + (1 - k) * HOLD), Math.max(w.tall * k, wide / Math.min(SLIM, w.wide / w.tall)));
      const core = Math.max(0.15, Math.min(0.6, stemOf(t, M, wide)));
      const fit = new Float32Array(FIT);
      let f = this.shaper.fit(H, this.pose(t, H, x, y, z, wide, tall, 0), P, core, fit);
      let lift = this.roads.lift(i, x, y, z, wide, tall, fit);
      if (lift < 0) return null;
      if (lift > 0) {
        f = this.shaper.fit(H, this.pose(t, H, x, y, z, wide, tall, lift), P, core, fit);
        if (!this.roads.holds(i, x, y, z, wide, tall, lift, fit)) {
          lift = this.roads.lift(i, x, y, z, wide, tall, fit);
          if (lift < 0) return null;
          f = this.shaper.fit(H, this.pose(t, H, x, y, z, wide, tall, lift), P, core, fit);
          if (!this.roads.holds(i, x, y, z, wide, tall, lift, fit)) return null;
        }
      }
      const strain = strainOf(fit, H, tall), size = (0.6 * M.height * tall) / t.height + 0.4 * Math.min(1, (H.reach * wide) / (h.reach * wide0));
      const v = size - w.cost - strain * 0.15 - Math.hypot(x - home.x, z - home.z) * (real ? 0.08 : 0.04);
      return { x, y, z, k, wide, tall, lift, fit, f, w, yaw, seed, strain, v };
    };
    let most = cap;
    const ok = (a: Try | null) => !!a && a.f.roof === Infinity && a.strain <= most;

    const caught = (x: number, y: number, z: number) => !real && mayMove && !!this.extra.footing?.caught(x, z, y);
    const stuck = caught(home.x, home.y, home.z), stands = !stuck && free(home.x, home.y, home.z, Math.max(0.1, Math.min(0.4, stem * 0.5)));
    const first = stands ? attempt(home.x, home.y, home.z, 1) : null;
    let depth = first?.f.depth ?? 0;
    if (first && !first.fit[7] && first.f.roof === Infinity) return this.loose(i, t, same, R);
    if (stands && !first) {
      const probe = this.shaper.fit(h, this.pose(t, h, home.x, home.y, home.z, w0.wide, w0.tall, w0.lift), P, 0.3, new Float32Array(FIT));
      if (probe.depth === 0 && probe.roof === Infinity) return same;
      depth = probe.depth;
    }
    if (!stands) depth = R;
    const finish = (a: Try): Outcome => {
      const moved = a.x !== home.x || a.z !== home.z;
      return { how: moved ? 'moved' : a.k < 1 || a.w !== own ? 'resized' : a.fit[7] ? 'trimmed' : 'clear', worn: { model: a.w.model, wide: a.wide, tall: a.tall, lift: a.lift, shaped: true }, fit: a.fit, x: a.x, y: a.y, z: a.z, depth, keep: a.f.keep, scale: a.k, yaw: a.yaw, sp: a.w.sp, seed: a.seed };
    };
    if (first && ok(first)) return finish(first);

    const got: { best: Try | null; tight: Try | null } = { best: null, tight: null };
    const reached = (v: number) => !!got.best && got.best.v >= v;
    const strainLeft = (a: Try) => a.strain + (1 - a.v) * 0.15;
    const take = (a: Try | null) => {
      if (!a || a.f.roof < Infinity) return a;
      if (ok(a)) { if (!got.best || a.v > got.best.v) got.best = a; }
      else if (!got.tight || strainLeft(a) < strainLeft(got.tight)) got.tight = a;
      return a;
    };
    const shrink = (x: number, y: number, z: number, low: number, w: Wear = own, yaw = home.yaw, seed = home.seed, from?: Try | null): Try | null => {
      let a = from === undefined ? take(attempt(x, y, z, 1, w, yaw, seed)) : from;
      if (ok(a)) return a;
      if (a && a.f.roof < Infinity) {
        const k = Math.floor(((a.f.roof - 0.4) / (this.models[w.model].hull!.top * w.tall)) * 20) / 20;
        const b = k >= low ? take(attempt(x, y, z, Math.min(k, a.k), w, yaw, seed, true)) : null;
        return ok(b) ? b : null;
      }
      let k = a ? a.k : 1.1;
      for (let n = 0; n < 6 && k > low + 1e-6; n++) {
        const guess = a ? a.k * Math.min(0.94, Math.max(0.75, (1 - a.strain) / (1 - most))) : k - 0.1;
        if (a && most === cap && a.fit[6] > this.models[w.model].hull!.top * a.tall && a.k * ((1 - a.strain) / (1 - most)) < low * 0.8) return null;
        k = Math.max(low, Math.round(guess * 50) / 50);
        a = take(attempt(x, y, z, k, w, yaw, seed));
        if (ok(a)) return a;
        if (a && a.f.roof < Infinity) return null;
      }
      return null;
    };
    let others: Wear[] | null = null;
    const fitAt = (x: number, y: number, z: number, low: number, enough: number, from?: Try | null) => {
      const a0 = from === undefined ? take(attempt(x, y, z, 1)) : from;
      const done = () => reached(enough);
      const floor = () => (got.best ? Math.max(low, got.best.k - 0.1) : low);
      shrink(x, y, z, floor(), own, home.yaw, home.seed, a0);
      if (done()) return;
      const seed = a0 && h.form?.vary && (a0.f.ax || a0.f.az) ? leanSeed(a0.f.ax, a0.f.az) : home.seed;
      if (seed !== home.seed) { shrink(x, y, z, floor(), own, home.yaw, seed); if (done()) return; }
      for (let q = 1; q <= 3; q++) {
        shrink(x, y, z, floor(), own, (home.yaw + q * Math.PI * 0.5) % (2 * Math.PI), seed);
        if (done()) return;
      }
      others ??= this.extra.bySpecies && this.extra.worn && !this.extra.pinned?.has(w0.model) ? standIns({ ...t, sp: home.sp }, w0.model, this.models, this.extra.bySpecies) : [];
      for (const w of others) { shrink(x, y, z, low, w, home.yaw, seed); if (done()) return; }
    };

    take(first);
    if (stands) {
      fitAt(home.x, home.y, home.z, 0.7, 0.84, first);
      if (reached(real ? 0.7 : 0.74)) return finish(got.best!);
    }

    const site = this.L.site, zone = site.areaAt(home.x, home.z)?.item, keep0 = site.keepGap(home.x, home.z), soft0 = site.roots(home.x, home.z, 0.3), gap0 = site.roadGap(home.x, home.z, false);
    const roomy = (x: number, z: number, lax: boolean) => {
      if (!site.inBounds(x, z, 1) || site.treeless(x, z) || site.onPrint(x, z, 0.6) || (!real && site.crowds(x, z)) || this.extra.doors?.blocks(x, z, stem)) return false;
      if (site.keepGap(x, z) < Math.min(0.3, keep0) || site.roadGap(x, z, false) < Math.min(stem + 0.1, real ? gap0 : Infinity)) return false;
      const g = site.areaAt(x, z);
      if (g && (g.item.kind === 'water' || ((g.ground === 'blocked' || g.ground === 'turf') && g.item !== zone))) return false;
      if (((soft0 && (stands || real)) || (!stands && !real && !lax)) && !site.roots(x, z, 0.3) && g?.item.kind !== 'parking' && g?.item.kind !== 'plaza') return false;
      if (site.blocked(x, z, 0.6) || caught(x, this.ground(x, z), z)) return false;
      if (stuck && this.extra.footing!.built(x, z, this.ground(x, z))) return false;
      return !this.L.near(x, z, 4).some((o) => o !== t && Math.hypot(o.x - x, o.z - z) < Math.max(2, stem + o.trunk + 1));
    };
    const tried: { x: number; z: number }[] = [];
    const roamTo = (far: number, low: number, count: number, lax: boolean, step = 1) => {
      const top = home.y + Math.min(12, h.top * tall0 * 0.8), want = Math.min(6, Math.max(1.5, h.reach * wide0 * 0.7));
      const room0 = stands ? Math.min(want, P.nearest(home.x, home.z, want, home.y + FLOOR + 0.7, top)[0]) : 0;
      const skirt = h.foot * tall0 < 2 ? h.reach * wide0 * 0.6 : 0, walk0 = skirt > 0 ? site.roadGap(home.x, home.z, true) : 0;
      const spots: { x: number; z: number; s: number }[] = [];
      for (let d = step; d <= far + 1e-6; d += step) for (let q = 0; q < 12; q++) {
        const x = home.x + Math.cos((q * Math.PI) / 6) * d, z = home.z + Math.sin((q * Math.PI) / 6) * d;
        const room = Math.min(want, P.nearest(x, z, want, home.y + FLOOR + 0.7, top)[0]);
        if (room < Math.max(0.9, stem + 0.5, room0 + 0.5 * step)) continue;
        const walk = skirt > 0 ? Math.max(0, Math.min(skirt, walk0 + 1) - site.roadGap(x, z, true)) : 0;
        spots.push({ x, z, s: Math.min(room, room0 + 2.2) - d * 0.5 - walk });
      }
      spots.sort((p, q) => q.s - p.s);
      let n = 0;
      for (const { x, z } of spots) {
        if (tried.some((u) => Math.hypot(u.x - x, u.z - z) < 1.2 * step) || !roomy(x, z, lax)) continue;
        tried.push({ x, z });
        fitAt(x, this.ground(x, z), z, low, 0.78);
        if (reached(0.78) || ++n >= count) break;
      }
    };
    if (mayMove && (!real || !stands)) roamTo(3, 0.7, 4, false);
    if (got.best) return finish(got.best);
    if (stands) fitAt(home.x, home.y, home.z, least, 0.6, first);
    if (real && stands && mayMove && !reached(0.6)) roamTo(2, least, 3, false, 0.5);
    if (got.best) return finish(got.best);
    if (mayMove && (!real || !stands)) {
      tried.length = 0;
      roamTo(roam, least, 8, true);
      if (got.best) return finish(got.best);
    }
    most = cap + LAST;
    const floorK = least - 0.1;
    if (got.tight && ok(got.tight)) return finish(got.tight);
    if (stands) fitAt(home.x, home.y, home.z, floorK, 0, first);
    if (!got.best && mayMove && (!real || !stands)) { tried.length = 0; roamTo(roam, floorK, 10, true); }
    if (got.best) return finish(got.best);

    if (real && mayMove && !stands) {
      const need = Math.max(0.6, stem + 0.3);
      for (let d = 0.5; d <= 5; d += 0.5) for (let q = 0; q < 16; q++) {
        const x = home.x + Math.cos((q * Math.PI) / 8) * d, z = home.z + Math.sin((q * Math.PI) / 8) * d, y = this.ground(x, z);
        if (!free(x, y, z, need) || !site.inBounds(x, z, 1) || site.treeless(x, z) || site.onPrint(x, z, 0.4) || site.blocked(x, z, 0.4)) continue;
        const g = site.areaAt(x, z);
        if (g && (g.item.kind === 'water' || (g.ground === 'blocked' && g.item !== zone))) continue;
        if (this.L.near(x, z, 3).some((o) => o !== t && Math.hypot(o.x - x, o.z - z) < 1.5)) continue;
        const a = attempt(x, y, z, 0.6);
        if (a && a.f.roof === Infinity && a.f.keep >= 0.12) return finish(a);
      }
    }
    if (real || !mayMove) {
      let last: Try | null = got.tight;
      const small = stands || !last ? attempt(home.x, home.y, home.z, 0.6) ?? attempt(home.x, home.y, home.z, 0.8) : null;
      if (small && (!last || (small.f.roof === Infinity && strainLeft(small) < strainLeft(last)))) last = small;
      last ??= first;
      if (last && last.f.roof < Infinity) last = attempt(last.x, last.y, last.z, Math.max(0.5, Math.min(last.k, (last.f.roof - 0.4) / (h.top * tall0))), own, home.yaw, home.seed, true) ?? last;
      if (!last) return same;
      const H = this.models[last.w.model].hull!;
      wear(last.w, last.yaw, last.seed);
      const now = this.inside(t, H, P, last.x, last.y, last.z, last, last.fit);
      wear(own, home.yaw, home.seed);
      return now <= this.inside(t, h, P, home.x, home.y, home.z, w0, home.fit) ? finish(last) : same;
    }
    return { ...same, how: 'dropped', depth };
  }

  private inside(t: Tree, h: Hull, P: Patch, x: number, y: number, z: number, w: { wide: number; tall: number; lift: number }, fit: Float32Array) {
    const p = this.pose(t, h, x, y, z, w.wide, w.tall, w.lift), o = [0, 0, 0, 0];
    let n = 0, hit = 0;
    for (let i = 0; i < h.pts.length; i += 3) {
      place(h, p, h.pts[i], h.pts[i + 1], h.pts[i + 2], o);
      if (o[1] < FLOOR + 0.7) continue;
      n++;
      const [a, b] = reshape(fit, 0, o[0], o[3], o[2]);
      if (P.hit(x + a, z + b, p.y + o[1], p.y + o[1])) hit++;
    }
    return n ? hit / n : 0;
  }
}

export function wantedBy(L: Layout) {
  return (x: number, z: number, half: number) => {
    let hit = false;
    L.grid.each(x, z, half + 32, (t) => {
      if (hit) return;
      const r = Math.min(24, t.radius * 1.6 + 1) + 6 + half;
      if (Math.abs(t.x - x) < r && Math.abs(t.z - z) < r) hit = true;
    });
    return hit;
  };
}
