

import { refreshQueries } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import { shielded } from '../actors/cover.ts';
import type { Sight } from '../classchange/doorways.ts';
import { CH } from '../density.ts';
import type { Levels } from '../levels.ts';
import type { WEdge } from '../network.ts';
import type { Sim } from '../sim.ts';
import type { Spot } from '../spots.ts';
import { cellKey, clamp, range, type Rng, type Sample } from '../util.ts';
import type { Hurry } from './fill-hurry.ts';

export const BEHIND = { place: 120, dress: 12 };
export const LIVE = { place: 25, dress: 4 };
export const MARGIN = 4;
const PATIENCE = 1800;
const HOP = 60;
const SURVEY = 0.2;
const GATHER = 0.2;
const BANDS = [35, 70, 110, Infinity];
const MEND = 40;
const PER_TRY = 1.35, ROOM = 0.95;
const PRIOR = 12;
const TILE = 64;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export interface FillHost {
  rng: () => Rng;
  radius: number;
  levels: Levels;
  reap(): Generator<void>;
  restock(): void;
  scan(partial: boolean): void;
  rehash(): void;
  spots(): readonly Spot[];
  draw(): [WEdge, number] | null;
  reach(): number;
  walk(e: WEdge, s: number): void;
  occupy(s: Spot): void;
  ensure(e: WEdge): void;
}

export interface FillOptions {
  behind?: { place: number; dress: number };
  live?: { place: number; dress: number };
  loading?: () => boolean;
  hidden?: () => boolean;
  now?: () => number;
  hurry?: Pick<Hurry, 'arm' | 'reach' | 'release' | 'clear' | 'known' | 'paused'>;
}

interface Place { x: number; z: number; d: number; spot?: Spot; e?: WEdge; s?: number; seen?: boolean; n?: number }

function advance(job: Generator<void>, end: number, now: () => number) {
  while (!job.next().done) if (now() >= end) return false;
  return true;
}

function holds(s: Spot) {
  const n = s.slots.length;
  if (s.kind === 'seat') return 1 + 0.4 * (n - 1);
  if (s.custom) return s.kind === 'queue' ? n * 0.85 : n;
  return s.kind === 'bus' || s.kind === 'queue' ? (n + 1) / 2 : n;
}

export class Fill {
  readonly stats = { fills: 0, ms: 0, limit: 0, early: 0, late: 0, refused: 0, reached: 0 };
  opening = false;
  dress = 0;
  starting = false;
  private fresh = true;
  private wide = false;
  private waited = 0;
  private veiled = false;
  private builtX = Infinity; private builtZ = Infinity;
  private end = 0;
  private t0 = 0;
  private sim: Sim;
  private h: FillHost;
  private sight: Sight | null;
  private o: Required<Omit<FillOptions, 'hurry'>> & Pick<FillOptions, 'hurry'>;

  constructor(sim: Sim, host: FillHost, sight: Sight | null = null, o: FillOptions = {}) {
    this.sim = sim; this.h = host; this.sight = sight;
    this.o = { behind: BEHIND, live: LIVE, loading: () => false, hidden: () => false, now: () => performance.now(), ...o };
  }

  reset() { this.fresh = true; this.opening = false; this.waited = 0; this.veiled = false; }
  built(x: number, z: number) { this.builtX = x; this.builtZ = z; }

  private waits() {
    if (!this.o.loading() || this.waited >= PATIENCE) return false;
    const f = this.sim.focus, hidden = this.o.hidden();
    if (Math.hypot(f.x - this.builtX, f.z - this.builtZ) < HOP) return false;
    if (this.veiled && !hidden) return false;
    this.veiled = hidden; this.waited++;
    return true;
  }
  frame() { this.opening = false; }

  open(job: Generator<void>): boolean | null {
    if (!this.fresh) return null;
    if (this.waits()) return false;
    this.fresh = false; this.opening = true;
    const limit = this.starting || this.o.hidden() ? this.o.behind : this.o.live, t = this.o.now();
    this.t0 = t; this.end = t + limit.place; this.dress = limit.dress; this.wide = this.starting; this.starting = false;
    Object.assign(this.stats, { fills: this.stats.fills + 1, limit: limit.place, late: 0, refused: 0, reached: 0 });
    const done = !!job.next().done;
    this.stats.ms = this.o.now() - t; this.stats.early = this.sim.count;
    return done;
  }

  private get over() { return this.o.now() >= this.end; }

  sees(x: number, z: number, margin = MARGIN) {
    if (this.sight) return this.sight(x, this.sim.classChange.doors.ground(x, z), z, margin);
    return this.ahead(x, z, margin) && !shielded(this.sim, this.sim.focus.x, this.sim.focus.z, x, z);
  }
  private ahead(x: number, z: number, margin: number) {
    const f = this.sim.focus, dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz) || 1;
    return d < 8 || (dx * f.fx + dz * f.fz + margin) / d > 0.4;
  }
  private wanted(p: Place) {
    return (p.seen ??= this.sees(p.x, p.z, 2) || (this.wide && this.ahead(p.x, p.z, 2) && !shielded(this.sim, this.sim.focus.x, this.sim.focus.z, p.x, p.z)));
  }

  *run(): Generator<void> {
    const { sim, h } = this, f = sim.focus, rng = h.rng(), now = this.o.now, R = h.radius, x0 = f.x, z0 = f.z;
    const far = (x: number, z: number) => Math.hypot(x - x0, z - z0);

    const reap = h.reap(), hurry = this.o.hurry;
    let reaped = false;
    const gather = (d: number) => {
      if (reaped) return;
      if (!hurry) { reaped = advance(reap, this.end, now); return; }
      const until = now() + (this.end - now()) * (d > BANDS[0] ? 0.5 : 0.7);
      hurry.reach(d, () => now() > until);
      while (!(reaped = !!reap.next().done) && !hurry.paused && !this.over);
      if (!reaped) h.restock();
    };
    const known = () => (reaped ? Infinity : hurry ? hurry.known : 0);
    hurry?.arm((ux, uz) => ux * f.fx + uz * f.fz < -0.3);
    advance(h.levels.surveying(x0, z0, 0), this.t0 + (this.end - this.t0) * SURVEY, now);
    const built = new Set<number>();
    const build = (i: number, j: number) => {
      const k = cellKey(i, j);
      if (built.has(k)) return true;
      const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
      if (!h.levels.settled(cx, cz)) return false;
      built.add(k);
      advance(sim.spots.prepare(cx, cz, 0), Infinity, now);
      return true;
    };
    const tiles: [number, number, number][] = [];
    for (let i = Math.floor((x0 - R) / TILE); i <= Math.floor((x0 + R) / TILE); i++) for (let j = Math.floor((z0 - R) / TILE); j <= Math.floor((z0 + R) / TILE); j++) {
      const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE, d = Math.hypot(Math.max(Math.abs(cx - x0) - TILE / 2, 0), Math.max(Math.abs(cz - z0) - TILE / 2, 0));
      if (d < R && (d < 20 || this.ahead(cx, cz, TILE * 0.7) || this.sees(cx, cz, TILE * 0.7))) tiles.push([i, j, d]);
    }
    tiles.sort((a, b) => a[2] - b[2]);

    const tried = new Set<Spot>(), later: Place[] = [];
    let cap = 0, seated = 0, lawn = 0, expect = 0, got = 0, due = 0;
    const room = () => (got + ROOM * PRIOR) / (expect + PRIOR);
    const choose = (out: Place[]) => {
      const rank = new Map<Spot, number>();
      for (const s of h.spots()) if (!tried.has(s)) rank.set(s, far(s.x, s.z) * range(rng, 0.5, 1.5) * (s.custom ? -1 : s.kind === 'lawn' || (s.anchor && s.anchor !== 'seat') ? 0.25 : s.kind === 'seat' ? 0.5 : s.ch === 'night' ? 0.3 : 1));
      for (const s of [...rank.keys()].sort((a, b) => rank.get(a)! - rank.get(b)!)) {
        if (seated > cap) break;
        tried.add(s);
        if (s.kind === 'lawn' && lawn > sim.target * 0.14) continue;
        const d = far(s.x, s.z);
        if (rng() < sim.spots.appeal(s) * Math.min(1.5, sim.density) && d > 2.5) {
          const n = holds(s) * room();
          seated += n; due += n; if (s.kind === 'lawn') lawn += n;
          out.push({ x: s.x, z: s.z, d, spot: s, n });
        }
      }
    };
    let tries = 0, came = 0, drawn = 0, owed = 0;
    const rate = () => (came + PER_TRY * PRIOR) / (tries + PRIOR);
    const draw = (): Place | null => {
      const c = h.draw();
      if (!c) return null;
      drawn++;
      const [e, s] = c;
      e.line.sample(s, q);
      const d = far(q.x, q.z);
      return d > h.reach() + 5 || d < 4 ? null : { x: q.x, z: q.z, d, e, s };
    };
    const batch = (held = 0) => {
      const out: Place[] = [];
      let n = Math.ceil((sim.target - sim.count - due - held) / rate() - owed);
      while (n > 0 && drawn < sim.target * 3) {
        const before = drawn, p = draw();
        if (drawn === before) break;
        if (p) { out.push(p); n--; owed++; }
      }
      return out;
    };
    let placed = 0;
    const put = (p: Place) => {
      const n0 = sim.count;
      if (p.spot) { due -= p.n!; h.occupy(p.spot); expect += holds(p.spot); got += sim.count - n0; }
      else { h.walk(p.e!, p.s!); tries++; owed--; came += sim.count - n0; }
      if (++placed % 8 === 0) h.rehash();
      return sim.count - n0;
    };
    const limit = () => { cap = sim.target * (sim.demand.now[CH.night] > 0.6 && sim.demand.now[CH.campus] < 0.2 ? 0.4 : 0.27); };

    let queue: Place[] = [], from = 0;
    h.rehash();
    for (const to of BANDS) {
      if (this.over) break;
      gather(to);
      if (known() <= from) break;
      const until = now() + (this.end - now()) * GATHER;
      for (const [i, j, d] of tiles) { if (d > to || now() > until) break; build(i, j); }
      h.scan(true); limit();
      choose(queue);
      if (from === 0) queue.push(...batch(Math.max(0, cap * 0.8 - seated)));
      const band = queue.filter((p) => p.d < to).sort((a, b) => a.d - b.d);
      queue = queue.filter((p) => p.d >= to);
      for (const p of band) {
        if (this.over || sim.count >= sim.target || far(p.x, p.z) > known() || !this.wanted(p) || !this.ground(p, build)) { later.push(p); continue; }
        if (p.e) { h.ensure(p.e); sim.footing.mendNow(p.e, p.d < MEND); }
        put(p);
        this.stats.reached = Math.round(p.d);
      }
      from = to;
    }
    later.push(...queue);
    hurry?.release();
    h.rehash();
    yield;

    if (!reaped) yield* reap;
    yield* h.levels.surveying(x0, z0, R + 40);
    yield* sim.spots.prepare(x0, z0, R);
    h.scan(false); h.rehash(); limit();
    choose(later);
    later.push(...batch(1));
    for (const p of later) {
      if (sim.count >= sim.target) return;
      if (p.seen || this.sees(p.x, p.z)) { this.stats.refused++; if (p.e) owed--; else due -= p.n!; continue; }
      this.stats.late += put(p);
      yield;
    }
    while (sim.count < sim.target && drawn < sim.target * 4) {
      const before = drawn, p = draw();
      if (drawn === before) return;
      if (!p) continue;
      if (this.sees(p.x, p.z)) { if (++this.stats.refused % 16 === 0) yield; continue; }
      owed++;
      this.stats.late += put(p);
      yield;
    }
  }

  private ground(p: Place, build: (i: number, j: number) => boolean) {
    if (!this.h.levels.settled(p.x, p.z) || (this.o.hurry && !this.o.hurry.clear(p.x, p.z))) return false;
    if (!p.e) return true;
    for (const o of [-20, 0, 20]) { p.e.line.sample(clamp(p.s! + o, 0, p.e.len), q); if (!build(Math.floor(q.x / TILE), Math.floor(q.z / TILE))) return false; }
    return true;
  }
}

const STEP = 1 / 30;

export function installFill(ctx: Ctx, sim: Sim, view: { update(sim: Sim, dt: number): void }, sync: (ctx: Ctx) => void, hurry?: FillOptions['hurry']) {
  const fill = (sim.fill = new Fill(sim, sim.fillHost(), sim.classChange.doors.sight, { loading: () => !!ctx.chunks?.settling, hidden: covered, hurry }));
  ctx.events?.on('player:teleport', (p) => fill.built(p.x, p.z));
  let staged: number | null = null, over = false, first = true;
  return () => {
    if (over) return;
    if (first) { first = false; sync(ctx); fill.built(sim.focus.x, sim.focus.z); }
    if (staged !== null && !ctx.state.paused) { over = true; return; }
    sync(ctx);
    if (sim.focus.inside) { if (!ctx.state.paused) { over = true; fill.starting = true; } return; }
    if (staged === sim.density) return;
    if (staged !== null) sim.reset();
    staged = sim.density;
    refreshQueries(ctx.physics);
    const env = ctx.services.env;
    fill.starting = true;
    sim.update(STEP, env?.time ?? 12, env?.weather ?? 'clear', ctx.services.vehicles?.all ?? []);
    view.update(sim, STEP);
    fill.frame();
    if (!ctx.state.paused) over = true;
  };
}
