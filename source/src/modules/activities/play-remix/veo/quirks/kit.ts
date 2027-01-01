import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { FxAccent, FxKind } from '../../../../fx/api.ts';
import { footpaths } from '../../../footpath.ts';
import { dist, type Path } from '../../../graph.ts';
import { groundAt } from '../../../packs/encounters/stage.ts';
import type { BikeCtx } from '../api.ts';

export const GREEN = '#4cff9a', RED = '#ff5a5a', ICE = '#6fd3ff';
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const pick = <T>(l: readonly T[], rng: () => number) => l[Math.floor(rng() * l.length) % l.length];
export const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const mph = (v: number) => `${Math.round(v * 2.237)} mph`;
export const side = (p: XZ, dx: number, dz: number, r: number): XZ => [p[0] - dz * r, p[1] + dx * r];

export const grade = (k: number, full: number, none = 0, floor = 0.25) => floor + (1 - floor) * clamp((k - none) / (full - none));

export const live = (b: BikeCtx) => b.phase === 'ride' && b.riding && !b.ride?.fallen;
export const speed = (b: BikeCtx) => Math.max(0, b.bike.speed || 0);
const throttle = (b: BikeCtx) => { const I = b.s.ctx.input; return I.value ? I.value('forward') : I.held('forward') ? 1 : 0; };
export const gas = (b: BikeCtx) => throttle(b) > 0.1;
export const braking = (b: BikeCtx) => !!b.s.ctx.input.held('back');
export const boosting = (b: BikeCtx) => throttle(b) > 0.5 && !!b.s.ctx.input.held('sprint');
export const cruise = (b: BikeCtx) => b.ride?.cruise || 11.5;
export const left = (b: BikeCtx) => Math.max(0, b.route.length - b.along);
export const arriving = (b: BikeCtx, r = 25) => dist(b.at, b.goal.at) < r;

export const slow = (b: BikeCtx, top: number, dt: number, ease = 9) => b.limit(top, dt, ease);
export const kick = (b: BikeCtx, dt: number, over = 4) => b.push(cruise(b) + over, dt, 5);

export const up = (b: BikeCtx, at: XZ, h = 0) => ({ x: at[0], y: groundAt(b.s.ctx, at[0], at[1]) + h, z: at[1] });
export function puff(b: BikeCtx, kind: FxKind, count = 8, scale = 0.5, at: XZ = b.at, h = 0.6) {
  b.s.ctx.services.fx?.burst(kind, up(b, at, h), { count, scale });
}
export function glow(b: BikeCtx, kind: FxAccent, color: string, at: XZ = b.at, radius = 2) {
  b.s.ctx.services.fx?.accent?.(kind, up(b, at, kind === 'glint' ? 1.3 : 0), { strength: 0.9, color, radius });
}
export function buzz(b: BikeCtx, k = 0.3, ms = 120) { if (b.s.ctx.input.usingPad) b.s.ctx.input.rumble?.(k, ms); }

export function chatter(b: BikeCtx, gap = 8) {
  const said = new Set<string>();
  let last = -gap;
  return (text: string) => {
    if (said.has(text) || b.t - last < gap || b.t < 4) return;
    said.add(text); last = b.t; b.say(text);
  };
}

export function spread(b: BikeCtx, every: number, least: number, most: number, head = 50, tail = 35): number[] {
  const from = b.along + head, span = b.route.length - tail - from;
  if (span < 0 || most <= 0) return [];
  const n = Math.min(most, Math.max(least, Math.round(span / every) + 1), Math.floor(span / 35) + 1);
  return Array.from({ length: n }, (_, i) => straight(b.route, n === 1 ? from + span / 2 : from + (span * i) / (n - 1)));
}

function straight(r: Path, k: number) {
  const bend = (s: number) => { const a = r.sample(s - 10), c = r.sample(s + 10); return 1 - (a.dx * c.dx + a.dz * c.dz); };
  let best = k;
  for (const d of [6, -6, 12, -12]) if (bend(k + d) < bend(best) - 0.15) best = k + d;
  return best;
}

export function line(b: BikeCtx, k: number) {
  const q = b.route.sample(k), nav = b.nav;
  if (!nav || nav.path === b.route) return q;
  const guess = nav.s + (k - b.along), p = nav.path.project(q.at, Math.max(0, guess - 40), guess + 40);
  return p.d < 12 ? nav.path.sample(p.s) : q;
}
export const laneAt = (b: BikeCtx, q: { at: XZ; dx: number; dz: number }) => b.ground.net.lane(q.at, q.dx, q.dz);
export function arrows(b: BikeCtx, k: number): XZ { const q = line(b, k); return side(q.at, q.dx, q.dz, laneAt(b, q)); }

export function open(b: BikeCtx, a: XZ, p: XZ, r = 0.7) {
  const S = b.s.sites;
  if (S.solidAt(p[0], p[1]) || !S.clearLine(a, p) || S.fenced(a, p)) return false;
  const F = footpaths(b.s.ctx, S);
  if (!F.live || dist(p, b.s.here) > 110) return true;
  const y = groundAt(b.s.ctx, a[0], a[1]), py = groundAt(b.s.ctx, p[0], p[1], y);
  return Math.abs(py - y) < 0.4 && !F.touches(p[0], p[1], py, r) && F.sweep(a, p, y, py, 0.5) === Infinity;
}

export function swing(b: BikeCtx, k: number, p: XZ) {
  const c = line(b, k).at;
  if ((b.s.sites.onRoadway(p) && !b.s.sites.onRoadway(c)) || b.s.sites.blocked(p, 1)) return false;
  if (b.ground.areas(p, 3, ['parking']).length || b.s.ctx.services.vehicles.near(p[0], p[1], 4).some((v) => v !== b.bike)) return false;
  return open(b, c, p) && open(b, line(b, k - 14).at, p) && open(b, p, line(b, k + 12).at);
}

export function aside(b: BikeCtx, m: Laid, off: number) {
  const k0 = m.k;
  for (const d of [0, 10, -8, 18]) {
    const k = k0 + d, q = line(b, k), lane = laneAt(b, q);
    m.k = k;
    if (lane) { m.at = side(q.at, q.dx, q.dz, off > 0 ? lane : Math.max(0, lane - 3)); return; }
    for (const o of [off, -off, off * 0.8, -off * 0.8]) {
      const p = side(q.at, q.dx, q.dz, o);
      if (swing(b, k, p)) { m.at = p; return; }
    }
  }
  m.k = k0; m.at = line(b, k0).at;
}

export function verge(b: BikeCtx, k: number, s: number): XZ | null {
  const q = line(b, k), S = b.s.sites, F = footpaths(b.s.ctx, S), y = groundAt(b.s.ctx, q.at[0], q.at[1]), nav = b.nav;
  for (const w of [s, -s]) for (let o = 4; o < 12; o += 0.8) {
    const p = side(q.at, q.dx, q.dz, o * w);
    if (!S.clearLine(q.at, p) || S.fenced(q.at, p)) break;
    if (S.onRoadway(p) || S.blocked(p, 0.6) || b.route.project(p, k - 40, k + 40).d < 3.5 || (nav && nav.path.project(p, nav.s - 20, nav.s + 160).d < 3.5) || b.s.ctx.services.vehicles.near(p[0], p[1], 2.5).length) continue;
    const py = groundAt(b.s.ctx, p[0], p[1], y);
    if (Math.abs(py - y) < 0.6 && (!F.live || !F.touches(p[0], p[1], py, 0.5))) return p;
  }
  return null;
}

export function scenery(b: BikeCtx, kind: string, p: XZ, make: () => THREE.Object3D, yaw = 0, spin = 0) {
  return b.scenery.put(kind, p, () => { const o = make(), g = up(b, p); o.position.set(g.x, g.y, g.z); o.rotation.y = yaw; return o; }, { spin });
}

export function standingNear(b: BikeCtx, kind: string, m: Laid): XZ | null {
  for (const d of [0, 10, -10, 20, -20]) {
    const q = b.scenery.near(kind, b.route.sample(m.k + d).at, 8);
    if (!q) continue;
    const k = b.route.project(q, m.k - 40, m.k + 40);
    if (k.d < 8) { m.k = k.s; return q; }
  }
  return null;
}

export class Props {
  private b: BikeCtx;
  private all = new Set<THREE.Object3D>();
  constructor(b: BikeCtx) { this.b = b; b.own(() => { for (const o of this.all) o.removeFromParent(); this.all.clear(); }); }
  put(o: THREE.Object3D, p: XZ, yaw = 0, h = 0) {
    const g = up(this.b, p, h);
    o.position.set(g.x, g.y, g.z); o.rotation.y = yaw;
    this.b.s.ctx.scene.add(o); this.all.add(o);
    return o;
  }
  drop(o: THREE.Object3D) { o.removeFromParent(); this.all.delete(o); }
}

export interface Laid { k: number; at: XZ; done: boolean; set?: boolean;   lead?: number }

export class Trail<T extends Laid> {
  items: T[] = [];
  private b: BikeCtx;
  private make: (k: number, i: number) => T;
  private settle: (t: T) => void;
  private drop?: (t: T) => void;
  private plan: [number, number, number, number];
  private n = 0;
  private solid: boolean;
  laid = false;
  constructor(b: BikeCtx, plan: [every: number, least: number, most: number, head: number], make: (k: number, i: number) => T, settle: (t: T) => void, drop?: (t: T) => void, solid = false) {
    this.b = b; this.plan = plan; this.make = make; this.settle = settle; this.drop = drop; this.solid = solid;
  }
  lay() {
    const [every, least, most, head] = this.plan, kept = this.items.filter((t) => t.done), stay: T[] = [];
    this.laid = true;
    for (const t of this.items) {
      if (t.done) continue;
      const q = this.solid && t.set ? this.b.route.project(t.at) : null;
      if (q && q.d < 8 && q.s > this.b.along + 15 && q.s < this.b.route.length - 20) { t.k = q.s + (t.lead ?? 0); stay.push(t); } else this.drop?.(t);
    }
    for (const t of kept) t.k = -1e9;
    this.items = kept;
    const fresh: T[] = [];
    for (const k of spread(this.b, every, Math.max(0, least - kept.length), most - kept.length, head)) {
      if (stay.some((t) => Math.abs(t.k - k) < Math.min(every, 60) * 0.7) || stay.length + fresh.length >= most - kept.length) continue;
      fresh.push(this.make(k, this.n++));
    }
    if (this.solid) for (const t of fresh) { t.set = true; this.settle(t); }
    this.items.push(...[...stay, ...fresh].sort((p, q) => p.k - q.k));
  }
  get next() { return this.items.find((t) => !t.done); }
  get gap() { const n = this.next; return n ? n.k - this.b.along : Infinity; }
  tick(past: number, miss: (t: T) => void = () => {}) {
    for (const t of this.items) {
      if (t.done) continue;
      if (this.b.along > t.k + past) { t.done = true; miss(t); continue; }
      if (!t.set && t.k - this.b.along < 95) { t.set = true; this.settle(t); break; }
    }
  }
}
