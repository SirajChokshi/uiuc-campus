import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { isTeamVenue } from '../../characters/api.ts';
import { RIDER, roleAt } from '../cabby-core/gender.ts';
import type { Hotspot, RideStop } from '../cabby-core/api.ts';
import type { TripAsk, TripPlan } from '../cabby-core/parts.ts';
import { dist } from '../graph.ts';
import { rngFrom, type Sites } from '../sites.ts';
import { Curbs, type Kerb, type Pull } from './curbs.ts';
import { clock, heading, isOpen, leaving, periodOf, roleIndex, ROLES, type Period } from './demand.ts';
import type { Hotspots } from './hotspots.ts';
import { Net, Reach, type Snap } from './net.ts';
import { stitch, type Paths } from './paths.ts';
import { Places, type Place } from './places.ts';
import { chunks, type Steps } from './slices.ts';

type Rng = () => number;
interface Band { lo: number; hi: number; ideal: number }
interface Cand { p: Place; w: number; g: number; key: number; far?: boolean; back?: boolean }
interface Leg { p: Place; k: Kerb; pull: Pull; way: number; len: number; line: XZ[]; stop: RideStop }

const HOME = roleIndex('home'), BAR = roleIndex('bar'), FUN = roleIndex('fun'), CAMPUS = roleIndex('campus'), STREET = roleIndex('street'), SHOP = roleIndex('shop');

const REACH_OUT = 380, REACH_CAMPUS = 420;
const STRICT = (crow: number) => crow * 1.75 + 50;
const LOOSE = (crow: number) => crow * 2.6 + 150;
const DETOUR = 45, DETOUR_MOST = 200;
const RECENT = 8;

const xz = (s: Snap): XZ => [s.x, s.z];
const copy = (p: XZ): XZ => [p[0], p[1]];

export class Planner {
  readonly net: Net;
  readonly curbs: Curbs;
  readonly places: Places;
  private out: Reach;
  private on: Reach;
  private into: Reach;
  private pool: Place[] = [];
  private counts = new Float64Array(ROLES.length);
  private sums = new Float64Array(ROLES.length);
  private bests = new Float64Array(ROLES.length);
  private k: number;
  private hot: Hotspots;
  private paths: Paths;
  private sites: Sites;
  private doors = new Map<string, XZ>();
  private recent: Place[] = [];

  constructor(sites: Sites, net: Net, hot: Hotspots, paths: Paths, curbs = new Curbs(sites, net), places = new Places(sites, net, curbs)) {
    this.sites = sites; this.net = net; this.paths = paths;
    this.curbs = curbs; this.places = places;
    this.hot = hot;
    this.out = new Reach(net); this.on = new Reach(net); this.into = new Reach(net);
    const b = sites.data.manifest.bounds, span = Math.min(Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ), net.total / 2);
    this.k = Math.min(1, Math.max(0.4, span / 1800));
  }

  *prepare(near: XZ): Steps {
    const P = this.places;
    while (!this.curbs.indexing.step()) yield;
    const start = this.net.snap(near);
    if (start) for (const far of [100, 250, 500]) { this.net.reach(this.out, start, far); yield; }
    const close = P.around(near, 900).filter((p) => !p.spare).sort((a, b) => dist(a.at, near) - dist(b.at, near)).slice(0, 240);
    yield;
    for (const p of close) if (p.snap === undefined) { P.snapOf(p); yield; }
    for (const p of close.slice(0, 80)) if (p.kerb === undefined) { yield* P.seek(p); yield; }
    const ready = close.filter((p) => p.kerb);
    for (let i = 0; i < 3 && ready.length > 20; i++) {
      const k = ready[Math.floor((ready.length * (i + 1)) / 6)].kerb!, from = xz(k.snap), hour = 9 + i * 6;
      const ctx: Ctx = { from, start: k.snap, rng: rngFrom(`rehearse${i}`), hour, period: periodOf(hour), avoid: [], novice: i === 0, dir: [1, 0], long: false, via: false, chase: null };
      this.net.reach(this.out, k.snap, 300); yield;
      const up = this.pickup(ctx, { lo: 80 * this.k, hi: 240 * this.k, ideal: 130 * this.k }, 0, new Set()); yield;
      if (!up) continue;
      this.net.reach(this.on, up.k.snap, 450 * this.k); yield;
      this.dropoff(ctx, up, { lo: 230 * this.k, hi: 400 * this.k, ideal: 300 * this.k }, 0, true); yield;
    }
    while (!P.sparing.step()) yield;
    yield* chunks(P.all.length, 12, (i0, i1) => { for (let i = i0; i < i1; i++) P.snapOf(P.all[i]); });
    for (const p of close.slice(80)) if (p.kerb === undefined) { yield* P.seek(p); yield; }
    for (const p of close) if (p.fame >= 1.5 && p.alt === undefined) { P.altOf(p); yield; }
  }

  trip(ask: TripAsk): TripPlan | null {
    const N = this.net;
    if (N.empty) return null;
    const from: XZ = ask.from && Number.isFinite(ask.from[0] + ask.from[1]) ? copy(ask.from) : copy(this.sites.spawn);
    const rng: Rng = ask.rng ?? rngFrom(`cabby${from}`), hour = clock(ask.hour), period = periodOf(hour);
    const avoid = (ask.avoid ?? []).filter((a) => a && Number.isFinite(a[0] + a[1]));
    const start = N.snap(from)!;
    const novice = !(ask.rides >= 3);
    const dir = ask.yaw !== undefined && Number.isFinite(ask.yaw) ? yawForward(ask.yaw) : null;
    const k = this.k, band = (lo: number, hi: number, ideal: number): Band => ({ lo: lo * k, hi: hi * k, ideal: ideal * k });
    const near = novice ? band(70, 250, 140) : band(80, 300, 130);
    const ride = ask.long ? band(novice ? 450 : 600, novice ? 800 : 1100, novice ? 600 : 850) : novice ? band(230, 420, 300) : band(250, 650, 380);
    const ctx: Ctx = { from, start, rng, hour, period, avoid, novice, dir, long: !!ask.long, via: !!ask.via, chase: null };
    const close = this.hot.at(hour).filter((h) => dist(h.at, from) - h.radius < 300 * k);
    if (close.length && rng() < 0.6) ctx.chase = close.reduce((m, n) => (dist(n.at, from) - n.radius < dist(m.at, from) - m.radius ? n : m));

    const tried = new Set<Place>();
    for (let tier = 0; tier < 4; tier++) {
      const pb = tier === 0 ? near : tier === 1 ? band(60, 480, 220) : tier === 2 ? band(50, 700, 250) : { lo: 30 * k, hi: Infinity, ideal: 200 };
      const rb = tier === 0 ? ride : tier === 1 ? { lo: ride.lo * 0.8, hi: ride.hi * 1.35, ideal: ride.ideal } : tier === 2 ? band(150, 1300, 450) : { lo: 40 * k, hi: Infinity, ideal: 400 };
      N.reach(this.out, start, Number.isFinite(pb.hi) ? Math.max(pb.hi, tier ? 0 : REACH_CAMPUS * k) + 120 : Infinity);
      let first: Leg | null = null;
      const tries = tier === 0 ? 3 : 1;
      for (let n = 0; n <= tries; n++) {
        let up: Leg | null, down: Leg | null = null;
        if (n < tries) {
          up = this.pickup(ctx, pb, tier, tried);
          if (up) {
            tried.add(up.p);
            first ??= up;
            N.reach(this.on, up.k.snap, Number.isFinite(rb.hi) ? this.stretch(rb, tier, ctx) + 150 : Infinity);
            down = this.dropoff(ctx, up, rb, tier, tier < 2);
          } else n = tries - 1;
          if (!down) continue;
        } else {
          if (!first || tier > 1) break;
          up = first;
          const wide = tier ? rb : { lo: ride.lo * 0.8, hi: ride.hi * 1.35, ideal: ride.ideal };
          N.reach(this.on, up.k.snap, wide.hi + 150);
          down = this.dropoff(ctx, up, wide, 1, true) ?? this.dropoff(ctx, up, wide, 1, false);
          if (!down) break;
        }
        if (!up) break;
        const a = stitch(from, up.line, up.stop.at), b = stitch(up.stop.at, down.line, down.stop.at);
        const wa = this.paths.remember(from, up.stop.at, a), wb = this.paths.remember(up.stop.at, down.stop.at, b);
        const plan: TripPlan = { pickup: up.stop, dropoff: down.stop, pickupMetres: wa.len, tripMetres: wb.len };
        if (ask.via) { const v = this.via(ctx, up, down); if (v) plan.via = v; }
        this.recent.unshift(up.p, down.p);
        if (this.recent.length > RECENT) this.recent.length = RECENT;
        return plan;
      }
    }
    return null;
  }

  private stretch(b: Band, tier: number, ctx: Ctx) {
    if (tier) return b.hi;
    const by = ctx.novice ? 1.25 : ctx.period === 'night' || ctx.period === 'late' ? 1.45 : 1.25;
    return Math.min(b.hi * by, Math.max(b.hi, 1150 * this.k));
  }

  private avoided(ctx: Ctx, p: XZ, r: number) {
    for (const a of ctx.avoid) if (Math.abs(a[0] - p[0]) < r && Math.abs(a[1] - p[1]) < r && dist(a, p) < r) return true;
    return false;
  }

  private lately(p: Place) { for (let i = 0; i < 4 && i < this.recent.length; i++) if (this.recent[i] === p) return true; return false; }

  private novelty(p: Place) {
    let f = 1;
    for (let i = 0; i < this.recent.length; i++) {
      const q = this.recent[i];
      if (q === p || q.name === p.name) f = Math.min(f, i < 4 ? 0.03 : 0.15);
      else if (i < 4 && Math.abs(q.at[0] - p.at[0]) < 40 && dist(q.at, p.at) < 40) f = Math.min(f, 0.3);
    }
    return f;
  }

  private fit(ctx: Ctx, p: Place, dest: boolean) {
    let w = p.pull * (1 + p.fame * (ctx.novice ? (dest ? 2 : 0.8) : 0.2));
    if (ctx.novice && dest && p.site && p.fame >= 1.5 && ctx.hour >= 8 && ctx.hour < 21) return w;
    if (p.open !== 0xffffff && !isOpen(p.open, ctx.hour)) {
      w *= !dest && (isOpen(p.open, ctx.hour - 1) || isOpen(p.open, ctx.hour - 2)) ? 0.8 : dest ? 0.02 : 0.08;
    }
    if (ctx.period === 'night' || ctx.period === 'late') {
      if (p.lively) w *= p.role === BAR ? 3 : 1.6;
      else if (p.role === BAR && this.places.quarters.length) w *= 0.3;
    }
    if (ctx.long && dest && (p.role === FUN || p.lively)) w *= 1.5;
    return w;
  }

  private draw(cands: Cand[], mix: Float64Array, rng: Rng, flat = 1) {
    const c = this.counts.fill(0), sum = this.sums.fill(0), best = this.bests.fill(0);
    for (const q of cands) { const r = q.p.role; c[r] += q.w; sum[r] += q.w * q.g; if (q.w > 0.2 && q.g > best[r]) best[r] = q.g; }
    for (const q of cands) {
      const r = q.p.role, total = sum[r];

      q.w = total > 1e-12 ? ((Math.pow(mix[r], 1.2 * flat) * q.w * q.g) / total) * Math.min(1, c[r] / 0.8) * Math.pow(Math.max(best[r], 0.05), 0.6) : 0;
      if (this.recent.length) q.w *= this.novelty(q.p);
      q.key = q.w > 1e-6 ? -Math.log(1 - rng() * 0.999999) / q.w : Infinity;
    }
    cands.sort((a, b) => a.key - b.key);
    return cands;
  }

  private shape(len: number, b: Band) {
    const d = (len - b.ideal) / Math.max(1, (Number.isFinite(b.hi) ? b.hi : b.ideal * 3) - b.lo);
    return 0.2 + Math.exp(-d * d * 6);
  }

  private pickup(ctx: Ctx, b: Band, tier: number, tried: Set<Place>): Leg | null {
    const { start, dir, rng } = ctx, o = xz(start), R = this.out;
    const chase = tier === 0 && !ctx.novice ? ctx.chase : null, mix = leaving(ctx.period), lead = leadOf(mix);
    const far = tier ? b.hi : Math.max(b.hi, (ctx.novice ? 340 : lead === CAMPUS ? REACH_CAMPUS : REACH_OUT) * this.k);
    const cands: Cand[] = [], outer: Cand[] = [];
    const [fx, fz] = this.net.dir(start.seg), facing = dir && start.off < 15 ? fx * dir[0] + fz * dir[1] : 0;
    const turns = (s: Snap) => Math.abs(facing) > 0.6 && R.leaving(s) * facing < 0;
    if (tier < 3) {
      const pool = this.places.around(o, far + 60, this.pool);
      let named = 0, leads = 0;
      for (const p of pool) if (!p.spare && dist(p.at, o) < b.hi) named++;
      const spares = tier > 0 || named < 6;
      if (spares && this.places.addSpares()) this.places.around(o, far + 60, pool);
      for (const p of pool) {
        if ((p.spare && !spares) || tried.has(p)) continue;
        const s = this.places.snapOf(p);
        if (!s) continue;
        const len = R.len(s), at = xz(s), crow = dist(o, at);
        if (!(len <= far + 5) || len < b.lo - 5 || crow < b.lo * 0.6) continue;
        if (len > (tier ? LOOSE : STRICT)(crow)) continue;
        if (this.avoided(ctx, at, (tier ? 30 : 60) * this.k)) continue;
        const inChase = !!chase && dist(chase.at, at) <= chase.radius;
        const beyond = len > b.hi + 5;
        if (beyond && p.spare) continue;
        const fit = this.fit(ctx, p, false), w = (fit < 0.15 ? fit : Math.sqrt(fit)) * (p.spare ? 0.5 : 1);
        let g = 0.15 + Math.exp(-(((len - b.ideal) / (120 * this.k)) ** 2));
        if (dir) {
          const ahead = ((at[0] - o[0]) * dir[0] + (at[1] - o[1]) * dir[1]) / (crow || 1);
          g *= 0.08 + 1.8 * Math.pow((ahead + 1) / 2, 2.5);
          if (turns(s)) g *= 0.15;
        }
        if (ctx.novice && tier === 0) {
          const [sx, sz] = this.net.dir(s.seg), way = R.heading(s);
          if (!this.places.stars.some((q) => { const ex = q.at[0] - at[0], ez = q.at[1] - at[1], d = Math.hypot(ex, ez); return d > 180 * this.k && d < 330 * this.k && (ex * sx + ez * sz) * way > -0.2 * d; })) g *= 0.3;
        }
        if (inChase) g *= beyond ? 8 : 14;
        else if (this.hot.surge(at, ctx.hour) > 1) g *= 2;
        if (p.role === lead && !beyond && w > 0.2) leads++;
        (beyond && !inChase ? outer : cands).push({ p, w, g: beyond ? g + 0.05 : g, key: 0, far: beyond });
      }
      const good = cands.filter((c) => c.w > 0.3 && c.g > 0.3);
      const thin = good.length < 2 || (good.some((c) => this.novelty(c.p) < 0.5) && good.filter((c) => this.novelty(c.p) > 0.5).length < 3);
      for (const c of outer) if (thin || (!ctx.novice && c.p.role === lead && leads < (lead === CAMPUS ? 2 : 1))) cands.push(c);
      if (tier === 0 && !ctx.novice && cands.length > 1) this.towardDemand(ctx, cands, far);
      this.draw(cands, mix, rng, cands.length < 10 ? 0.6 : 1);
    }
    const accept = (p: Place, k: Kerb, strict: boolean, wide = false): Leg | null => {
      const len = R.len(k.snap), at = xz(k.snap), crow = dist(o, at);
      if (!Number.isFinite(len) || len < b.lo || len > (wide ? far : b.hi)) return null;
      if (tier < 3 && (crow < b.lo * 0.6 || len > (tier ? LOOSE : STRICT)(crow))) return null;
      if (tier < 2 && this.avoided(ctx, at, (tier ? 30 : 60) * this.k)) return null;
      if (strict && (turns(k.snap) || (cands.length > 1 && this.lately(p)))) return null;
      const line = R.points(k.snap);
      if (strict && hairpin(line)) return null;
      return this.leg(p, k, R.heading(k.snap), len, line);
    };
    return this.settle(cands, R, b, tier, accept, rng, tried);
  }

  private towardDemand(ctx: Ctx, cands: Cand[], far: number) {
    const o = xz(ctx.start), reach = far + 520 * this.k, goals = new Map<number, XZ[]>();
    const goalsOf = (role: number) => {
      let g = goals.get(role);
      if (!g) {
        const all: XZ[] = [];
        for (const p of this.places.byRole[role]) if (Math.abs(p.at[0] - o[0]) < reach && Math.abs(p.at[1] - o[1]) < reach && isOpen(p.open, ctx.hour)) all.push(p.at);
        const step = Math.max(1, Math.floor(all.length / 40));
        goals.set(role, (g = step > 1 ? all.filter((_, i) => i % step === 0) : all));
      }
      return g;
    };
    for (const c of cands) {
      const role = leadOf(heading(ctx.period, c.p.role));
      if (role === HOME) continue;
      const s = this.places.snapOf(c.p)!, [sx, sz] = this.net.dir(s.seg), way = this.out.heading(s);
      let n = 0;
      for (const q of goalsOf(role)) {
        const ex = q[0] - s.x, ez = q[1] - s.z, d = Math.hypot(ex, ez);
        if (d > 180 * this.k && d < 520 * this.k && (ex * sx + ez * sz) * way > -0.3 * d && ++n > 1) break;
      }
      if (!n) { c.g *= 0.3; c.w *= 0.6; }
    }
  }

  private dropoff(ctx: Ctx, up: Leg, b: Band, tier: number, onwardOnly = false): Leg | null {
    const { rng, from } = ctx, o = xz(up.k.snap), R = this.on;
    const cands: Cand[] = [], outer: Cand[] = [];
    const [sx, sz] = this.net.dir(up.k.snap.seg), ux = sx * up.way, uz = sz * up.way;
    const gap = Math.min(b.lo, 400) * 0.55;
    const home = this.sites.spawn, roam = dist(o, home), mix = heading(ctx.period, up.p.role), lead = leadOf(mix);
    const far = this.stretch(b, tier, ctx);
    if (tier < 3) {
      const pool = this.places.around(o, far, this.pool);
      let named = 0, leads = 0, stars = 0, alts = 0;
      for (const p of pool) if (!p.spare && dist(p.at, o) < b.hi) named++;
      const spares = tier > 0 || named < 20;
      if (spares && this.places.addSpares()) this.places.around(o, far, pool);
      for (const p of pool) {
        if ((p.spare && !spares) || p === up.p || p.name === up.p.name) continue;
        const star = ctx.novice && p.fame >= 1.5;
        const d0 = dist(o, p.at);
        if (d0 < gap * 0.8 || (d0 > b.hi + 60 && p.role !== lead && !star)) continue;
        let s = this.places.snapOf(p);
        if (!s) continue;
        let len = R.len(s);
        if (star && d0 < b.hi && !(len <= b.hi && len >= b.lo) && alts++ < 6) {
          const alt = this.places.altOf(p), l2 = alt ? R.len(alt.snap) : Infinity;
          if (l2 < len) { s = alt!.snap; len = l2; }
        }
        if (!(len <= far + 10) || len < b.lo - 10) continue;
        const beyond = len > b.hi + 10;
        if (beyond && (p.spare || (p.role !== lead && !star))) continue;
        const at = xz(s), crow = dist(o, at);
        if (crow < gap || len > (tier ? LOOSE : STRICT)(crow)) continue;
        if (this.avoided(ctx, at, (tier ? 30 : 70) * this.k)) continue;
        const w = this.fit(ctx, p, true) * (p.spare ? 0.3 : 1);
        let g = this.shape(len, b);
        if (dist(from, at) < 150 * this.k) g *= 0.1;
        const onward = ((at[0] - o[0]) * ux + (at[1] - o[1]) * uz) / (crow || 1);
        const back = R.leaving(s) !== up.way;
        if (back && onwardOnly && !star) continue;
        g *= back ? 0.1 : 0.6 + 0.4 * (onward + 1) / 2;
        if (roam > 1100) g *= dist(at, home) < roam ? 1.6 : 0.6;
        if (!beyond && p.role === lead && w > 0.2) leads++;
        if (!beyond && star && !back && w > 0.3 && g > 0.2) stars++;
        (beyond ? outer : cands).push({ p, w, g: beyond ? g * 0.5 : g, key: 0, far: beyond, back });
      }
      for (const c of outer) if ((!leads && c.p.role === lead && !ctx.novice) || (ctx.novice && stars < 3 && c.p.fame >= 1.5)) cands.push(c);
      if (ctx.via && cands.length > 1) this.pastShops(ctx, up, cands, far);
      if (ctx.novice && tier < 2) { if (!this.famous(cands, mix, rng, onwardOnly && tier === 0)) return null; }
      else this.draw(cands, mix, rng);
    }
    const accept = (p: Place, k: Kerb, strict: boolean, wide = false): Leg | null => {
      const len = R.len(k.snap), at = xz(k.snap), crow = dist(o, at);
      if (!Number.isFinite(len) || len < b.lo || len > (wide ? far : b.hi)) return null;
      if (tier < 3 && (crow < gap || len > (tier ? LOOSE : STRICT)(crow))) return null;
      if (tier < 2 && this.avoided(ctx, at, (tier ? 30 : 70) * this.k)) return null;
      if (onwardOnly && R.leaving(k.snap) !== up.way) return null;
      const line = R.points(k.snap);
      if ((strict || onwardOnly) && hairpin(line)) return null;
      return this.leg(p, k, R.heading(k.snap), len, line);
    };
    return this.settle(cands, R, b, tier, accept, rng, new Set([up.p]), up.p.name);
  }

  private pastShops(ctx: Ctx, up: Leg, cands: Cand[], far: number) {
    const o = xz(up.k.snap), R = this.on, shops: [Place, XZ, number][] = [];
    for (const p of this.places.errands) {
      if (Math.abs(p.at[0] - o[0]) > far || Math.abs(p.at[1] - o[1]) > far || !isOpen(p.open, ctx.hour)) continue;
      const s = this.places.snapOf(p);
      if (!s) continue;
      const l1 = R.len(s);
      if (l1 >= 60 && l1 < far && R.leaving(s) === up.way) shops.push([p, xz(s), l1]);
    }
    if (!shops.length) return;
    for (const c of cands) {
      const s = this.places.snapOf(c.p)!, at = xz(s), direct = R.len(s);
      let ok = false;
      for (const [q, sat, l1] of shops) {
        if (q === c.p || l1 > direct) continue;
        const d2 = dist(sat, at);
        if (d2 < 60) continue;
        const more = l1 + d2 * 1.25 - direct;
        if (more > 20 && more < 220) { ok = true; break; }
      }
      if (!ok) { c.g *= 0.05; c.w *= 0.1; }
    }
  }

  private famous(cands: Cand[], mix: Float64Array, rng: Rng, onwardOnly: boolean) {
    const top = Math.max(...mix) || 1;
    const ok = (c: Cand) => c.w > 0.3 && c.p.role !== HOME && c.p.role !== SHOP;
    let known = cands.filter((c) => ok(c) && !c.back && (c.far ? c.p.fame >= 1.8 : c.p.fame >= 1.2));
    if (!known.length) known = cands.filter((c) => ok(c) && c.p.fame >= 1.5);
    if (!known.length && onwardOnly) return false;
    if (!known.length) { this.draw(cands, mix, rng); return true; }
    const set = new Set(known);
    for (const c of cands) {
      const suit = 0.2 + mix[c.p.role] / top;
      c.w = c.w * c.g * c.g * suit * this.novelty(c.p) * (set.has(c) ? c.p.fame ** 4 * (c.far ? 0.3 : 1) : 1e-4);
      c.key = c.w > 0 ? -Math.log(1 - rng() * 0.999999) / c.w : Infinity;
    }
    cands.sort((a, b) => a.key - b.key);
    return true;
  }

  private settle(cands: Cand[], R: Reach, b: Band, tier: number, accept: (p: Place, k: Kerb, strict: boolean, wide?: boolean) => Leg | null, rng: Rng, skip: Set<Place>, not?: string): Leg | null {
    let tries = 0, alts = 0;
    for (const c of cands) {
      if (c.key === Infinity || tries >= (tier ? 12 : 9)) break;
      tries++;
      const k = this.places.kerbOf(c.p);
      if (!k) continue;
      const leg = accept(c.p, k, tier === 0, c.far);
      if (leg) return leg;
      const alt = alts++ < 3 ? this.places.altOf(c.p) : null, other = alt && accept(c.p, alt, tier === 0, c.far);
      if (other) return other;
    }
    if (tier === 0) {
      for (const c of cands.slice(0, tries)) { const k = c.p.kerb; if (k) { const leg = accept(c.p, k, false, c.far); if (leg) return leg; } }
    }
    if (tier < 2) return null;
    const N = this.net, chains: number[] = [], seen = new Set<number>();
    const step = Math.max(1, Math.floor(R.count / 400));
    for (let i = Math.floor(rng() * step); i < R.count; i += step) {
      const n = R.seen[i], l = R.L[n];
      if (l < b.lo - 60 || l > b.hi + 60) continue;
      for (let e = N.first[n]; e < N.first[n + 1]; e++) {
        const s = N.eseg[e], c = N.schain[s];
        if ((N.sminor[s] && !this.curbs.onlyMinor()) || seen.has(c) || N.chainLen[c] < 30) continue;
        seen.add(c); chains.push(c);
      }
    }
    let best: Leg | null = null;
    if (tier === 3) {
      const far = new Map(chains.map((c) => [c, R.len(N.onChain(c, N.chainLen[c] / 2))]));
      chains.sort((m, n) => far.get(m)! - far.get(n)!);
      chains.length = Math.min(chains.length, 40);
    }
    for (let i = 0; i < 16 && chains.length; i++) {
      const c = chains.splice(Math.floor(rng() * (tier === 3 ? Math.min(4, chains.length) : chains.length)), 1)[0];
      const p = this.places.onStreet(c, tier === 3);
      if (!p || skip.has(p)) continue;
      const leg = accept(p, p.kerb!, false);
      if (!leg) continue;
      if (p.name !== not) return leg;
      best ??= leg;
    }
    return best || tier < 3 ? best : this.anywhere(R, b, skip);
  }

  private anywhere(R: Reach, b: Band, skip: Set<Place>): Leg | null {
    const N = this.net, seen = new Set<number>([N.schain[R.from.seg]]);
    const order = [...seen];
    for (let i = 0; i < R.count; i++) {
      const n = R.seen[i];
      for (let e = N.first[n]; e < N.first[n + 1]; e++) { const c = N.schain[N.eseg[e]]; if (!seen.has(c)) { seen.add(c); order.push(c); } }
    }
    for (const c of order) for (let slot = 0; slot < 4; slot++) {
      const p = this.places.onStreet(c, true, slot);
      if (!p || skip.has(p)) continue;
      const len = R.len(p.kerb!.snap);
      if (Number.isFinite(len) && len >= Math.min(b.lo, 20)) return this.leg(p, p.kerb!, R.heading(p.kerb!.snap), len, R.points(p.kerb!.snap));
    }
    return null;
  }

  private leg(p: Place, k: Kerb, way: number, len: number, line: XZ[]): Leg {
    let pull = k.pulls[0];
    if (k.pulls.length > 1) {
      if (k.pulls[0].heading !== k.pulls[1].heading) pull = k.pulls[0].heading === way ? k.pulls[0] : k.pulls[1];
      else if (p.role !== STREET && dist(k.pulls[1].curb, p.at) + 4 < dist(k.pulls[0].curb, p.at)) pull = k.pulls[1];
    }
    const id = `${p.id}:${k === p.kerb ? 0 : 1}:${k.pulls.indexOf(pull)}`;
    let door = this.doors.get(id);
    if (!door) this.doors.set(id, (door = this.places.doorOf(p, k, pull.curb)));
    const street = k.street ?? this.sites.streetAt(pull.at);
    const role = p.business ? (roleAt(p.name) ? RIDER : '') : roleAt(p.name, p.building?.kind) || (p.building?.name && p.building.name !== p.name && !isTeamVenue(p.name) ? roleAt(p.building.name, p.building.kind) : '');
    const stop: RideStop = { name: p.name, ...(street ? { street } : {}), at: copy(pull.at), curb: copy(pull.curb), yaw: pull.yaw, door: copy(door), ...(role ? { role } : {}) };
    return { p, k, pull, way, len, line, stop };
  }

  private via(ctx: Ctx, up: Leg, down: Leg): RideStop | undefined {
    const a = xz(up.k.snap), b = xz(down.k.snap), crow = dist(a, b), direct = down.len;
    const least = DETOUR * this.k, most = DETOUR_MOST, widest = 300, end = Math.min(60, direct * 0.18);
    this.net.reach(this.into, down.k.snap, direct + widest, true);
    if (this.on.limit < direct + widest) this.net.reach(this.on, up.k.snap, direct + widest + 50);
    const mid: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const cands: Cand[] = [];
    for (const p of this.places.around(mid, crow / 2 + widest, this.pool)) {
      if (p.spare || p.name === up.p.name || p.name === down.p.name) continue;
      const worth = p.errand || (p.role === HOME ? 0.005 : p.role === CAMPUS && p.building ? 0.008 : 0);
      if (!worth || !isOpen(p.open, ctx.hour)) continue;
      if (dist(a, p.at) + dist(b, p.at) > crow + widest + 40) continue;
      const s = this.places.snapOf(p);
      if (!s) continue;
      const l1 = this.on.len(s), l2 = this.into.len(s), more = l1 + l2 - direct;
      const cap = p.errand ? widest : most;
      if (!(more <= cap + 30) || l1 < end - 15 || l2 < end - 15) continue;
      const w = worth * (1 + p.fame * 0.3) * (more < least - 25 ? 0.0005 : more < least ? 0.3 : more > most ? 0.4 : 1.3 - Math.abs(more - 110 * this.k) / 150);
      cands.push({ p, w, g: 1, key: -Math.log(1 - ctx.rng() * 0.999999) / w, far: cap > most });
    }
    cands.sort((m, n) => m.key - n.key);
    let spare: [Place, Kerb] | null = null, spareMore = -1;
    for (const c of cands.slice(0, 16)) {
      const k = this.places.kerbOf(c.p);
      if (!k) continue;
      const l1 = this.on.len(k.snap), l2 = this.into.len(k.snap), more = l1 + l2 - direct;
      if (!(more <= (c.far ? widest : most)) || l1 < end || l2 < end) continue;
      if (dist(xz(k.snap), a) < 50 * this.k || dist(xz(k.snap), b) < 50 * this.k) continue;
      if (this.on.leaving(k.snap) !== up.way && this.on.leaving(down.k.snap) === up.way) continue;
      if (this.on.heading(k.snap) !== this.into.heading(k.snap) && more > (c.p.errand ? 250 : 150)) continue;
      if (more < least) { if (more > spareMore) { spare = [c.p, k]; spareMore = more; } continue; }
      return this.viaStop(up, down, c.p, k);
    }
    const N = this.net, aside: number[] = [];
    for (let i = 0; i < this.on.count; i++) {
      const n = this.on.seen[i], l1 = this.on.L[n], l2 = this.into.C[n] < Infinity ? this.into.L[n] : Infinity, more = l1 + l2 - direct;
      if (l1 < end || l2 < end || more < least || more > most) continue;
      if (N.first[n] === N.first[n + 1]) continue;
      const s = N.eseg[N.first[n]];
      if (N.sminor[s] && !this.curbs.onlyMinor()) continue;
      aside.push(N.schain[s]);
    }
    for (let i = 0; i < 14 && aside.length; i++) {
      const p = this.places.onStreet(aside.splice(Math.floor(ctx.rng() * aside.length), 1)[0]);
      if (!p || p.name === up.p.name || p.name === down.p.name) continue;
      const k = p.kerb!, l1 = this.on.len(k.snap), l2 = this.into.len(k.snap), more = l1 + l2 - direct;
      if (l1 < end || l2 < end || !(more >= least && more <= most)) continue;
      if (this.on.heading(k.snap) !== this.into.heading(k.snap) && more > 120) continue;
      if (this.on.leaving(k.snap) !== up.way && this.on.leaving(down.k.snap) === up.way) continue;
      return this.viaStop(up, down, p, k);
    }
    return spare ? this.viaStop(up, down, spare[0], spare[1]) : undefined;
  }

  private viaStop(up: Leg, down: Leg, p: Place, k: Kerb): RideStop {
    const leg = this.leg(p, k, this.on.heading(k.snap), this.on.len(k.snap), this.on.points(k.snap));
    this.paths.remember(up.stop.at, leg.stop.at, stitch(up.stop.at, leg.line, leg.stop.at));
    this.paths.remember(leg.stop.at, down.stop.at, stitch(leg.stop.at, this.into.points(k.snap), down.stop.at));
    return leg.stop;
  }
}

interface Ctx { from: XZ; start: Snap; rng: Rng; hour: number; period: Period; avoid: XZ[]; novice: boolean; dir: XZ | null; long: boolean; via: boolean; chase: Hotspot | null }

const leads = new Map<Float64Array, number>();
function leadOf(mix: Float64Array) {
  let l = leads.get(mix);
  if (l === undefined) { l = 0; for (let i = 1; i < mix.length; i++) if (mix[i] > mix[l]) l = i; leads.set(mix, l); }
  return l;
}

function hairpin(line: XZ[]) {
  if (line.length < 3) return false;
  let px = 0, pz = 0, ax = line[0][0], az = line[0][1], have = false;
  for (let i = 1; i < line.length; i++) {
    const dx = line[i][0] - ax, dz = line[i][1] - az, l = Math.hypot(dx, dz);
    if (l < 12) continue;
    const ux = dx / l, uz = dz / l;
    if (have && ux * px + uz * pz < -0.7) return true;
    px = ux; pz = uz; ax = line[i][0]; az = line[i][1]; have = true;
  }
  return false;
}
