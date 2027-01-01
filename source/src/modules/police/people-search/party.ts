
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Runner } from '../footcops/steps.ts';
import { clamp, dist, Path } from '../nav.ts';
import { survey, type Spot, type Sweep } from '../npolice/sweep.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { nookAt } from './nooks.ts';
import { expected, Field, waysOut, type Way } from './ways.ts';

type Cop = Runner & { fresh?: boolean };
export type Role = 'lead' | 'flank' | 'check';

interface Job {
  role: Role; goal: XZ; look: XZ;
  via: XZ[] | null;
  spot: Spot | null;
  legs: number; here: boolean; t: number;   gone: boolean;
}

export const KEEN = {
  lost: { trust: 1.2, lead: 0.8, flank: 0.62 },
  minor: { trust: 1, lead: 0.6, flank: 0.55 },
  shaken: { trust: 0.6, lead: 0.7, flank: 0.6 },
};

export const runners = (crew: number) => (crew <= 2 ? crew : Math.min(5, crew - Math.max(1, Math.floor(crew / 4))));

const TURNS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.1, 0.25, -0.25];

export interface PartySource {
  shaken: boolean;
  sweep: Sweep;
  quit: { on: boolean };
  feet: { planned(c: Officer): void };
  track(dt: number): void;
  reset(): void;
  searchSpot(c: Officer, x: number, z: number, r: number): XZ | null;
}

const parties = new WeakMap<object, Party>();
export const partyOf = (source: object) => parties.get(source);

export class Party {
  field: Field | null = null;
  yields: () => boolean = () => false;
  ways: Way[] = [];
  readonly jobs = new Map<Officer, Job>();
  private spots: Spot[] | null = null;
  private seenAt: XZ[] = [];
  private ctx: Ctx;
  private h: Host;
  private T: PartySource;
  private centre: XZ = [0, 0];
  private dir: XZ = [0, 0];
  private keen = KEEN.lost;
  private trail: XZ[] = [];
  private none = false;
  private planned: (c: Officer) => void = () => {};
  private frame = 0;

  static attach(source: object, ctx: Ctx, h: Host) {
    const T = source as PartySource, P = new Party(ctx, h, T);
    parties.set(source, P);
    const track = T.track.bind(T), reset = T.reset.bind(T), spot = T.searchSpot.bind(T);
    T.track = (dt) => { track(dt); P.update(); };
    T.reset = () => { reset(); P.reset(); P.trail.length = 0; };
    T.searchSpot = (c, x, z, r) => P.next(c, x, z) ?? spot(c, x, z, r);
    const S = T.sweep, pace = S.pace.bind(S), arrive = S.arrive.bind(S), pose = S.pose.bind(S);
    S.pace = (c, left, usual) => P.pace(c as Officer, left) ?? pace(c, left, usual);
    S.arrive = (c, x, z) => (P.jobs.has(c as Officer) ? P.arrive(c as Officer, x, z) : arrive(c, x, z));
    S.pose = (c, x, z, dt) => (P.jobs.has(c as Officer) ? P.pose(c as Officer, x, z, dt) : pose(c, x, z, dt));
    P.planned = T.feet.planned.bind(T.feet);
    ctx.events.on('police:search', (e) => { P.reset(); if (e.searching) P.begin(); });
    return P;
  }

  constructor(ctx: Ctx, h: Host, T: PartySource) { this.ctx = ctx; this.h = h; this.T = T; }

  reset() { this.field = null; this.ways = []; this.jobs.clear(); this.spots = null; this.seenAt = []; this.none = false; }
  role(c: Officer) { return this.jobs.get(c)?.role ?? null; }

  private get on() {
    const w = this.h.wanted;
    return !this.yields() && w.level > 0 && w.searching && !w.gaveUp && !this.h.indoors && !this.T.quit.on && this.ctx.services.player.mode === 'foot';
  }

  update() {
    const h = this.h;
    if (h.seen) {
      const p = this.ctx.services.player.position, l = this.trail[this.trail.length - 1], d = l ? dist(l[0], l[1], p.x, p.z) : 99;
      if (d > 15) this.trail.length = 0;
      if (d > 1.5) { this.trail.push([p.x, p.z]); if (this.trail.length > 8) this.trail.shift(); }
      return;
    }
    if (!this.field || !this.on) return;
    this.frame = 2;
    for (const c of h.cops as Cop[]) {
      if (c.state !== 'search') continue;
      c.fresh = false;
      if (this.frame > 0 && !c.path && c.timer <= 0 && c.wait <= 0 && !this.jobs.get(c)?.gone && dist(c.position.x, c.position.z, this.field.at[0], this.field.at[1]) < 120) this.setOff(c);
    }
  }

  private begin() {
    const h = this.h, w = h.wanted;
    if (!this.on) return;
    const crew = (h.cops as Cop[]).filter((c) => c.state === 'chase' || c.state === 'search');
    if (!crew.length) return;
    this.centre = [h.known[0], h.known[1]];
    this.keen = this.T.shaken ? KEEN.shaken : w.level <= 2 ? KEEN.minor : KEEN.lost;
    const last = this.trail[this.trail.length - 1];
    const real = h.everSeen && !!last && dist(last[0], last[1], h.known[0], h.known[1]) < 45;
    const [ox, oz] = real ? last : h.known;
    const [x, z] = h.obs.free(ox, oz, 0.4, false) ? [ox, oz] : h.obs.nearestFree(ox, oz, 0.5, 8);
    let [vx, vz] = h.knownVel;
    const sp = Math.hypot(vx, vz);
    if (real && sp > 1.2 && this.trail.length > 3) {
      const a = this.trail[Math.max(0, this.trail.length - 5)], l = dist(a[0], a[1], last[0], last[1]) || 1;
      vx = (vx / sp) * 0.5 + ((last[0] - a[0]) / l) * 0.5; vz = (vz / sp) * 0.5 + ((last[1] - a[1]) / l) * 0.5;
    }
    const vl = Math.hypot(vx, vz), dir: XZ = sp > 1.2 && vl > 0.1 ? [vx / vl, vz / vl] : [0, 0];
    const len = expected(w.level, sp);
    const F = new Field(h.obs, x, z, Math.min(85, len * 1.45));
    let mx = 0, mz = 0;
    for (const c of crew) { mx += c.position.x / crew.length; mz += c.position.z / crew.length; }
    const n = runners(crew.length);
    const ways = waysOut(F, {
      dir, trust: this.keen.trust, len, from: dist(mx, mz, x, z) > 6 ? [mx, mz] : null,
      favour: (a, b) => (h.walks.snap(a, b, 4) ? 0.25 : h.roads.snap(a, b, 8) ? 0.1 : 0),
    }, n + 2);
    if (!ways.length) { this.none = true; return; }
    this.field = F; this.ways = ways; this.dir = dir;
    const free = crew.slice();
    const take = (to: XZ) => {
      let bi = 0, bd = Infinity;
      free.forEach((c, i) => { const d = dist(c.position.x, c.position.z, to[0], to[1]); if (d < bd) { bd = d; bi = i; } });
      return free.splice(bi, 1)[0];
    };
    for (let i = 0; i < n && i < ways.length && free.length; i++) {
      const way = ways[i], c = take(i ? way.mid : F.at);
      this.send(c, way, i ? 'flank' : 'lead');
    }
    for (const c of free) this.jobs.set(c, { role: 'check', goal: [c.position.x, c.position.z], look: F.at, via: null, spot: null, legs: 0, here: false, t: 0, gone: false });
  }

  private send(c: Officer, way: Way, role: Role) {
    way.taken = true;
    const r = way.route, e = r.at(r.len), { x, z } = c.position;
    let via: XZ[] | null = null;
    if (role === 'lead' && dist(x, z, r.pts[0][0], r.pts[0][1]) < 60) {
      const at = r.project(x, z, 0, r.len).s, q = r.at(at);
      const head = this.h.obs.findPath(x, z, q.x, q.z, 0.4, 2, 1500), end = head[head.length - 1];
      if (end && dist(end[0], end[1], q.x, q.z) < 3) via = [...head.slice(0, -1), [q.x, q.z], ...r.pts.filter((_, i) => r.cum[i] > at + 0.5)];
    }
    this.jobs.set(c, { role, goal: way.end, look: [e.x + e.dx * 10, e.z + e.dz * 10], via, spot: null, legs: 1, here: false, t: 0, gone: false });
  }

  private setOff(c: Cop) {
    this.frame--;
    const to = this.next(c, this.h.known[0], this.h.known[1]), j = this.jobs.get(c);
    if (!to || !j) return;
    const pts = (j.via ?? this.h.obs.findPath(c.position.x, c.position.z, to[0], to[1], 0.4, 2, 3000)).filter((p, i, a) => !i || dist(p[0], p[1], a[i - 1][0], a[i - 1][1]) > 0.3);
    j.via = null;
    const e = pts[pts.length - 1];
    c.goal = [to[0], to[1]]; c.s = 0; c.timer = 1;
    c.path = pts.length > 1 ? new Path(pts) : null;
    c.barred = !e || dist(e[0], e[1], to[0], to[1]) > 2.5;
    this.planned(c);
  }

  next(c: Officer, x: number, z: number): XZ | null {
    if (!this.on) return null;
    if ((this.field || this.none) && dist(x, z, this.centre[0], this.centre[1]) > 20) this.reset();
    if (!this.field && !this.none) this.begin();
    if (!this.field) return null;
    let j = this.jobs.get(c);
    if (!j) {
      const way = this.ways.find((o) => !o.taken);
      if (way) this.send(c, way, 'flank');
      else this.jobs.set(c, { role: 'check', goal: [c.position.x, c.position.z], look: this.field.at, via: null, spot: null, legs: 0, here: false, t: 0, gone: false });
      j = this.jobs.get(c)!;
    }
    if (j.gone || !j.legs) this.onward(c, j);
    j.gone = true; j.here = false;
    return j.goal;
  }

  private cover() {
    const F = this.field!;
    const g = this.T.sweep.g, h = this.h;
    this.spots ??= survey({ ...g, hideout: (x, z) => g.hideout(x, z) ?? (nookAt(h.obs, h.roads, x, z, false) ? 'nook' : null) }, F.at[0], F.at[1], 30 + this.h.wanted.level * 5).filter((s) => s.kind !== 'exit' && F.near(s.at[0], s.at[1], 5) >= 0);
    return this.spots;
  }

  private crowded(c: Officer, x: number, z: number) {
    let k = 0;
    for (const [o, j] of this.jobs) if (o !== c && j.legs) { const d = dist(x, z, j.goal[0], j.goal[1]); if (d < 18) k += (18 - d) * 2; }
    for (const s of this.seenAt) { const d = dist(x, z, s[0], s[1]); if (d < 12) k += 12 - d; }
    return k;
  }

  private onward(c: Officer, j: Job) {
    const F = this.field!, { x, z } = c.position, g = this.h.obs;
    if (j.legs) { this.seenAt.push(j.goal); if (this.seenAt.length > 30) this.seenAt.shift(); }
    j.via = null; j.spot = null; j.legs++;
    const out = dist(x, z, F.at[0], F.at[1]) || 1, ux = (x - F.at[0]) / out, uz = (z - F.at[1]) / out;
    let best: XZ | null = null, look: XZ = F.at, spot: Spot | null = null, bc = Infinity;
    const check = j.role === 'check' || j.legs % 2 === 0;
    if (check) for (const s of this.cover()) {
      if (s.taken) continue;
      const d = dist(x, z, s.at[0], s.at[1]);
      if (d < 5 || (j.role !== 'check' && d > 35)) continue;
      const ahead = (s.at[0] - F.at[0]) * this.dir[0] + (s.at[1] - F.at[1]) * this.dir[1];
      const k = d + this.crowded(c, s.at[0], s.at[1]) + (s.kind === 'alley' || s.kind === 'nook' ? -8 : 0) - clamp(ahead, -30, 30) * 0.5 * this.keen.trust;
      if (k < bc) { bc = k; best = s.at; look = s.look; spot = s; }
    }
    if (!best) {
      const head = Math.atan2(uz, ux);
      for (let i = 0; i < TURNS.length; i++) {
        const a = head + TURNS[i], l = i > 9 ? 14 : 24;
        let px = x + Math.cos(a) * l, pz = z + Math.sin(a) * l;
        const cell = F.near(px, pz, 6);
        if (cell >= 0) { px = F.x(cell); pz = F.z(cell); }
        else if (j.role === 'check' || !g.free(px, pz, 0.8) || !g.clear(x, z, px, pz, 0.4)) continue;
        const k = Math.abs(TURNS[i]) * 6 + this.crowded(c, px, pz) + (this.h.walks.snap(px, pz, 5) ? -4 : 0);
        if (k < bc) { bc = k; best = [px, pz]; look = [px + Math.cos(a) * 10, pz + Math.sin(a) * 10]; }
      }
    }
    if (spot) { spot.taken = true; j.spot = spot; }
    j.goal = best ?? F.at; j.look = look;
  }

  private pace(c: Officer, left: number) {
    const j = this.jobs.get(c);
    if (!j || !this.on) return null;
    const top = this.h.sprint * (j.legs > 1 || j.role === 'check' ? 0.55 : j.role === 'lead' ? this.keen.lead : this.keen.flank);
    return clamp(2.2 + left * 0.6, 2.6, Math.max(3.4, top));
  }

  private arrive(c: Officer, x: number, z: number) {
    const j = this.jobs.get(c)!;
    j.here = true; j.t = 0;
    if (dist(x, z, j.goal[0], j.goal[1]) > 6) return 0.6;
    return j.spot ? 2.2 : 1.6 + (c.id % 3) * 0.3;
  }

  private pose(c: Officer, x: number, z: number, dt: number): { face: number; anim: Anim } | null {
    const j = this.jobs.get(c)!;
    if (!j.here) return null;
    j.t += dt;
    const base = yawFromDir(j.look[0] - x, j.look[1] - z);
    return { face: base + (j.t < 0.6 ? 0 : Math.sin((j.t - 0.6) * 2.6) * 1.1), anim: j.spot?.kind === 'car' && j.t < 1.2 ? 'interact' : 'look_around' };
  }
}
