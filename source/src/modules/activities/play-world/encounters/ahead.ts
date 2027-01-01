import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import { returned, taken } from '../../entry-thief/rejoin.ts';
import { dist, type Path } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Env, Kind, Offer } from '../../packs/encounters/common.ts';
import { add, footSpot, line, reachable, yawAt } from '../../packs/encounters/layout.ts';
import type { Outcome, Pacer } from '../../packs/encounters/pacing.ts';
import { held } from '../../play-real/sweep/encounters.ts';
import { xz, type Person, type Rover, type Stage } from '../../packs/encounters/stage.ts';
import { kit } from '../../plan.ts';
import { coversAhead, visible, wayIn, type Cover } from './cover.ts';
import { hold as carry, Scene } from './scene.ts';
import { encounterAllowed } from '../../peaceful-encounters/rules.ts';

export interface InWorld<L> {
  spots(l: L): XZ[];
  walkIn?(e: Env): number;
  short?: number;
  route?(l: L): Path;
  suits?(l: L, hidden: (p: XZ) => boolean): boolean;
  lay?(e: Env, hidden: (p: XZ) => boolean): L | null;
}

const PATIENCE = 70;
const WIDE = 0.3;
const HEAD_START = 5, AGAIN = 3;
export function headStart(p: Pacer, how: Outcome) { p.wait = Math.max(0, p.wait - (how === 'unseen' ? HEAD_START * 2 : HEAD_START)); }
export function lookAgain(p: Pacer) { p.wait = Math.min(p.wait, AGAIN); }
const SOON = 9;

export interface Laid<L> { l: L; e: Env; entry: Path | null; hidden(p: XZ): boolean; short?: number }

const heading = (host: PackHost, e: Env) => {
  const v = host.ctx.services.player.velocity;
  return !host.car && Math.hypot(v.x, v.z) > 1.5 ? Math.atan2(-v.x, -v.z) : e.yaw;
};

export function layAhead<L>(kind: Kind<L>, host: PackHost, e: Env, misses = 0): Laid<L> | null {
  if (!encounterAllowed(kind)) return null;
  const w = kind.world!, bike = e.mode === 'bike';
  const hidden = (p: XZ) => !visible(host, p, 2.5, WIDE);
  if (w.lay || e.mode === 'car') {
    for (let i = 0; i < 3; i++) { const l = w.lay ? w.lay(e, hidden) : kind.layout(e); if (l && w.spots(l).every(hidden)) return { l, e, entry: null, hidden }; }
    return null;
  }
  const from: Env = { ...e, yaw: heading(host, e) };
  const more = Math.min(40, misses * 10);
  const reach = bike ? { min: 60, max: 170 + more, lead: 45, best: 90 } : { min: 28, max: 90 + more, lead: 25, best: 38 };
  const fits = (l: L, c: Cover) => {
    if (!w.spots(l).every(hidden)) return false;
    const r = w.route?.(l);
    if (!r) return true;
    for (let s = 15; s <= 35; s += 10) if (c.way.project(r.sample(s).at, 0, c.s).d < 7) return false;
    return true;
  };
  const go = bike ? 8 : 3.5, pace = w.walkIn?.(e) ?? 0, short = bike ? 0 : w.short ?? 0;
  let best: Laid<L> | null = null, soonest = Infinity;
  const covers: Cover[] = coversAhead(from, hidden, { ...reach, most: 3 });
  if (!pace && !covers.length) covers.push(...coversAhead(from, hidden, { ...reach, max: reach.max + 40, most: 3, wide: 0.2 }));
  for (const c of covers) {
    const t = (c.s + dist(c.from, c.at)) / go;
    if (t >= soonest) continue;
    const at: Env = { ...from, at: c.from, yaw: c.yaw, spot: c.at };
    const l = kind.layout(at);
    if (l && fits(l, c)) { best = { l, e: at, entry: null, hidden }; soonest = t; }
  }
  if (!pace || soonest < SOON) return best;
  const pick: { at: Env; entry: Path; t: number }[] = [];
  for (let i = 0; i < (bike ? 2 : 4); i++) {
    const spot = bike ? footSpot(from, 55, 80, 0.5 + i * 0.3) : footSpot(from, 20, 36, 0.5 + i * 0.25);
    if (!spot) continue;
    const entry = wayIn(from, spot, hidden, bike ? 110 : 80);
    if (!entry) continue;
    const t = Math.max(dist(from.at, spot) / go, (Math.max(0, entry.length - short) / Math.max(pace, 4.5)) + short / go * 0.6);
    if (t < soonest) pick.push({ at: { ...from, spot }, entry, t });
  }
  pick.sort((a, b) => a.t - b.t);
  let other: Laid<L> | null = null;
  for (const q of pick.slice(0, 3)) for (let i = 0; i < (w.suits ? 3 : 1); i++) {
    const l = kind.layout(q.at);
    if (!l) break;
    const laid = { l, e: q.at, entry: q.entry, hidden, short };
    if (!w.suits || w.suits(l, hidden)) return laid;
    other ??= laid;
  }
  return best ?? other;
}

interface Pose { p: Person; home: XZ; yaw: number; pose: Anim; face: Person['face']; path: Path | null; s: number; cruise: number; stopAt: number; then?: () => void }
interface Ride { r: Rover; path: Path; s: number; want: number; stopAt: number }

export class Prelude {
  awake = false;
  private st: Stage;
  private offer: Offer;
  private cast: Pose[] = [];
  private rides: Ride[] = [];
  private coming = new Set<Person | Rover>();
  private age = 0;
  private look = 0;
  private nearest = Infinity;
  private anchor: XZ;
  private pace: number;
  private early = false;
  private short = 0;
  private carriers = new Map<THREE.Object3D, { c: Pose; at: XZ; y: number }>();

  private constructor(st: Stage, offer: Offer, pace: number) {
    this.st = st; this.offer = offer; this.pace = pace; this.anchor = [...offer.at()];
    for (const p of st.people) {
      this.cast.push({ p, home: [p.pos[0], p.pos[1]], yaw: p.yaw, pose: p.pose, face: p.face, path: p.path, s: p.s, cruise: p.cruise, stopAt: p.stopAt, then: p.onArrive });
      p.stop(); p.face = null;
      if (p.pose === 'wave' || p.pose === 'cower') p.play('idle');
    }
    for (const r of st.rovers) { this.rides.push({ r, path: r.path, s: r.s, want: r.want, stopAt: r.stopAt }); r.want = 0; }
    this.cast.forEach((c, i) => {
      if (!this.cast.slice(0, i).some((o) => dist(o.home, c.home) < 0.8)) return;
      const q = c.path ? c.path.sample(c.s + 1.2).at : add(c.home, [1, 0], 1);
      c.p.place(q, kit.yawTo(q, c.home)); c.p.face = c.home;
    });
  }

  static hold(st: Stage, offer: Offer, laid: Laid<unknown>, pace: number): Prelude | null {
    const bodies = new Set<THREE.Object3D | undefined>(st.people.map((p) => p.ch?.object));
    const props = st.root.children.filter((o) => !bodies.has(o));
    const pre = new Prelude(st, offer, pace), { entry, hidden } = laid;
    pre.early = pace >= 4.5 && !st.rovers.length && !props.length;
    pre.short = laid.short ?? 0;
    const near = (p: XZ) => dist(p, pre.anchor) < 8;
    const driven = new Set(st.rovers.map((r) => r.v));
    if (st.cars.some((v) => !driven.has(v) && !hidden(xz(v)))) return null;
    if (!entry) {
      for (const c of pre.cast) if (!near(c.home) && !hidden(c.home) && !pre.shift(c, hidden)) return null;
      return [...st.people.map((p) => p.pos), ...st.cars.map(xz), ...props.map(xz)].every(hidden) ? pre : null;
    }

    const to = (home: XZ) => line([...entry.points.map((q) => q.at).slice(0, -1), home]);
    const group = pre.cast.filter((c) => near(c.home)).sort((a, b) => Number(!!b.path) - Number(!!a.path));
    for (const c of pre.cast) {
      if (near(c.home) || hidden(c.home) || pre.shift(c, hidden)) continue;
      const side = wayIn(laid.e, c.home, hidden, 70);
      if (!side) return null;
      pre.send(c, side, 0);
    }
    for (const r of pre.rides) {
      if (!near(xz(r.r.v))) { if (!hidden(xz(r.r.v))) return null; continue; }
      const way = to(r.path.sample(r.s).at);
      r.r.path = way; r.r.s = Math.min(5, way.length / 4); r.r.stopAt = way.length; r.r.want = Math.max(5, pace); r.r.speed = r.r.want; r.r.put();
      pre.coming.add(r.r);
    }
    const carriers = pre.carriers;
    for (const o of props) {
      const c = group.find((q) => dist(q.home, xz(o)) < 3);
      if (c) { carriers.set(o, { c, at: xz(o), y: o.position.y }); st.world?.fate(o, 'stay', undefined, 0); }
      else if (!hidden(xz(o)) && st.world?.sees(xz(o), 0.5)) return null;
    }
    group.forEach((c, i) => {
      pre.send(c, to(c.home), Math.min(5, (group.length - 1 - i) * 4));
    });
    if (carriers.size) st.every(() => {
      for (const [o, k] of carriers) {
        const p = k.c.p;
        if (!pre.coming.has(p)) { o.position.set(k.at[0], k.y, k.at[1]); carriers.delete(o); p.gesture('pick_up'); continue; }
        carry(o, p);
      }
    });
    for (const [o, k] of carriers) carry(o, k.c.p);
    return [...st.people.map((p) => p.pos), ...st.cars.map(xz)].every(hidden) ? pre : null;
  }

  private send(c: Pose, way: Path, from: number) {
    c.p.face = null; c.p.play('idle');
    c.p.place(way.sample(from).at, yawAt(way, from));
    c.p.follow(way, this.pace, from, Infinity, () => { this.coming.delete(c.p); c.p.face = c.face ?? (() => this.st.host.here); });
    c.p.speed = this.pace;
    this.coming.add(c.p);
  }

  private shift(c: Pose, hidden: (p: XZ) => boolean) {
    if (!c.path) return false;
    for (let k = 4; k <= 60; k += 4) for (const s of [c.s + k, c.s - k]) {
      if (s < 10 || s > c.path.length * 0.6) continue;
      const q = c.path.sample(s).at;
      if (!hidden(q)) continue;
      c.stopAt = Math.max(s + 4, Math.min(c.path.length * 0.65, c.stopAt + (s - c.s)));
      c.s = s; c.home = q; c.yaw = yawAt(c.path, s);
      c.p.place(q, c.yaw); c.p.s = s;
      return true;
    }
    return false;
  }

  tend(dt: number, here: XZ): 'wait' | 'wake' | 'gone' {
    this.age += dt;
    for (const r of this.rides) if (this.coming.has(r.r) && r.r.arrived) this.coming.delete(r.r);
    for (const c of this.cast) {
      if (held(c.p)) { this.wake(); return 'wake'; }
      if (this.coming.has(c.p)) {
        const d = dist(here, this.anchor), left = c.p.path ? c.p.path.length - c.p.s : 0;
        c.p.cruise = Math.min(5.5, Math.max(this.pace, left > 25 ? 4.5 : 0, (left / Math.max(2, (d - 12) / 4.5))));
        if (!c.p.moving) this.coming.delete(c.p);
      }
    }
    if ((this.look -= dt) > 0) return 'wait';
    this.look = 0.25;
    const at = this.offer.at(), d = dist(here, at), o = this.offer;
    this.nearest = Math.min(this.nearest, d);
    if (this.age > PATIENCE || d > this.nearest + (this.st.host.car ? 120 : 60)) return 'gone';
    if (this.coming.size) {
      const early = this.early && d < o.notice * 0.8 && this.cast.every((c) => !this.coming.has(c.p) || dist(c.p.pos, c.home) < 25) && this.st.host.sites.clearLine(here, at);
      if (!early && !this.halt(here, d)) return 'wait';
    }
    if (d < 14 || (d < o.notice * 0.8 && this.st.host.sites.clearLine(here, at))) { this.wake(); return 'wake'; }
    return 'wait';
  }

  private halt(here: XZ, d: number) {
    const sites = this.st.host.sites;
    if (!this.short || this.age < 1.5 || d > this.offer.notice * 0.75) return false;
    const c = this.cast.find((q) => this.coming.has(q.p) && dist(q.home, this.anchor) < 8);
    if (!c || c.path || dist(c.p.pos, c.home) > this.short) return false;
    const at: XZ = [c.p.pos[0], c.p.pos[1]];
    if (sites.onRoadway(at) || sites.blocked(at, 0.4) || !reachable(sites, here, at)) return false;
    for (const [o, k] of this.carriers) {
      if (k.c !== c) continue;
      const q: XZ = [at[0] + k.at[0] - c.home[0], at[1] + k.at[1] - c.home[1]];
      k.y += this.st.host.ground(q, 0).y - this.st.host.ground(k.at, 0).y; k.at = q;
      o.position.set(q[0], k.y, q[1]);
      this.carriers.delete(o);
    }
    c.home = at; c.p.stop(); this.coming.delete(c.p);
    return true;
  }

  wake() {
    if (this.awake) return;
    this.awake = true;
    for (const c of this.cast) {
      const p = c.p;
      p.play(c.pose).face = c.face;
      p.s = c.s;
      if (c.path) { const v = p.speed; if (!held(p) && dist(p.pos, c.path.sample(c.s).at) > 3) { taken(p, this.st.ctx, this.st.host.sites); returned(p); } p.follow(c.path, c.cruise, c.s, c.stopAt, c.then); p.speed = v; }
      else if (dist(p.pos, c.home) > 0.5) p.goTo(c.home, 3);
    }
    for (const q of this.rides) {
      const r = q.r;
      if (r.path !== q.path) { r.reroute(q.path); r.laneTo = 0; }
      r.stopAt = q.stopAt; r.want = q.want;
    }
    this.coming.clear();
  }
}

export const enlist = (st: Stage, kind: Kind<any>, at: XZ) => (kind.world && encounterAllowed(kind) ? new Scene(st, kind.id, at) : null);
