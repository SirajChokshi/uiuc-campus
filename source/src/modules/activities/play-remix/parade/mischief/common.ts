import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import type { Vehicle, VehicleKind } from '../../../../vehicles/api.ts';
import { dist, Path } from '../../../graph.ts';
import { local, type Rng } from '../../../packs/jobs/roads.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import type { PilotHint } from '../../job.ts';
import { MARSHAL, RIVALS, type Host, type Place, type PlaceKind, type PlanCtx, type Rail, type Result } from '../api.ts';
import { placeAt } from '../places.ts';
import { jostle, severity } from '../temper.ts';
import { onRoute, sideStreet, smooth } from '../route.ts';
import { castLook } from '../../persona.ts';

export const PURPLE = RIVALS.shirt;
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const any = <T>(a: readonly T[], rng: Rng): T => a[Math.floor(rng() * a.length)];

export function order<V extends string>(p: PlanCtx, fits: Record<V, readonly PlaceKind[]>, here: PlaceKind): V[] {
  const all = Object.keys(fits) as V[];
  if (p.variant) return all.filter((v) => v === p.variant);
  return all.map((v) => ({ v, k: p.rng() + (fits[v].includes(here) ? 0.7 : 0) - (p.used.includes(v) ? 3 : 0) })).sort((a, b) => b.k - a.k).map((q) => q.v);
}

export function tries(p: PlanCtx, pad = 0): number[] {
  const span = Math.max(0, p.to - p.from - pad), k0 = p.rng();
  return [0, 0.4, 0.75, 0.2, 0.6].map((k) => p.from + ((k0 + k) % 1) * span);
}

export interface Turn { way: Path; s: number; place: Place }
export function turnOff(p: PlanCtx, length: number, kinds?: readonly PlaceKind[], at = length): Turn | null {
  for (const s of tries(p)) {
    const way = p.branch(s, length);
    if (!way || way.length < length * 0.7) continue;
    const j = p.path.project(way.points[0].at).s;
    if (j < p.from - 60 || j > p.to + 60 || j < 60) continue;
    const q = way.sample(Math.min(at, way.length)).at;
    if (p.taken.some((t) => dist(t, q) < 40)) continue;
    return { way, s: j, place: placeAt(p.roads.sites, q, kinds, 110) };
  }
  return null;
}

export const reversed = (w: Path) => new Path([...w.points].reverse());
export function join(...ws: Path[]): Path {
  const pts = ws.flatMap((w) => w.points).filter((q, i, a) => !i || dist(q.at, a[i - 1].at) > 1);
  return smooth(new Path(pts), 1);
}
export function onto(route: Path, s: number, way: Path): Path {
  const j = route.project(way.points[0].at).s;
  return s < j - 6 ? join(kit.trim(route, s, j), way) : way;
}

export const timed = (t: number, par: number, late: number, low = 0.5) => mix(1, low, clamp((t - par) / Math.max(1, late - par)));

export const tap = (h: Host, key: string, on: boolean) => (on && h.age % 0.7 < 0.12 ? [key] : []);
export const skip = (h: Host) => h.done({ score: 0, title: '', skip: true });

export const foiled = (score: number, title: string, note: string, say: string): Result => ({ score, title, note, say: [MARSHAL, say], tags: ['pranks-foiled'] });
export const landed = (title: string, note: string, say: string, score = 0.1): Result => ({ score, title, note, say: [MARSHAL, say], tags: ['pranks-landed'] });
export const saved = (score: number, title: string, note: string, say: [string, string]): Result => ({ score, title, note, say, tags: ['float-saved'] });

export function grudge(h: Host, plain: string) {
  if (h.tags.has('pranks-foiled')) return 'The Kazoo Collective is back for revenge!';
  if (h.tags.has('pranks-landed')) return 'The Kazoo Collective wants an encore!';
  return plain;
}

export function toot(h: Host, p: XZ, volume = 0.8) {
  h.sfx?.('kazoo', volume, p);
}
export function puff(h: Host, p: XZ, color = PURPLE, count = 70) {
  h.sh.burst('confetti', h.sh.s.ground(p, 2.2), { count, scale: 1.4, color });
}

export const rival = (h: Host, p: XZ, face: XZ, anim: Anim = 'idle', hit?: (k: number) => void) => {
  const f = h.person(p, kit.yawTo(p, face), h.looks?.person('prankster', Math.floor(h.rng() * 1e6)) ?? castLook(kit.student(h.rng, { outfit: 'casual', shirt: RIVALS.shirt, backpack: false }), { role: 'prankster' }), 'idle',
    { role: 'foe', name: RIVALS.short, judge: (o) => { if (o.byPlayer) hit?.(severity(o)); return true; } });
  f?.play(anim, 'cheer');
  return f;
};
export const fan = (h: Host, p: XZ, face: XZ, i: number, hit?: (k: number) => void) =>
  h.person(p, kit.yawTo(p, face), castLook(kit.student(h.rng, { outfit: 'casual', shirt: ['#f26a1b', '#1c3f7a', '#f5c518', '#3fb37f'][i % 4], backpack: false }), { role: 'spectator' }), 'idle',
    { role: 'extra', judge: (o) => { if (!o.byPlayer) return false; const q = jostle(h, o, 0.03); if (q) hit?.(q.k); return true; } });

export const alive = (h: Host, fs: (Figure | null)[]) => fs.filter((f): f is Figure => !h.lost(f));

export function pavement(h: { roads: PlanCtx['roads'] }, path: Path, s: number, len: number, side: number, extra = 2.4): XZ[] | null {
  const S = h.roads.sites, out: XZ[] = [];
  for (let u = 0; u <= len; u += 5) {
    const q = onRoute(path, s + u), p = local(q.at, q.yaw, 0, side * (q.width / 2 + extra));
    if (S.blocked(p, 0.6) || S.onRoadway(p)) return null;
    const last = out[out.length - 1];
    if (last && (S.fenced(last, p) || !S.clearLine(last, p))) return null;
    out.push(p);
  }
  return out;
}

export function stroll(f: Figure, pts: XZ[], speed: number, done?: () => void, then: Anim = 'idle', i = 0) {
  if (i >= pts.length) { f.play(then, 'idle'); done?.(); return; }
  f.walk(() => pts[i], speed, () => stroll(f, pts, speed, done, then, i + 1), then);
}
export const halt = (f: Figure, anim: Anim) => { f.goal = undefined; f.arrive = undefined; f.play(anim, 'idle'); };

export function scurry(h: Host, f: Figure) {
  if (h.lost(f)) return;
  f.callOff(); f.watch(null);
  const S = h.roads.sites, away = S.nearby(f.p, 14, 24, kit.yawTo(h.here, f.p));
  f.act('startle');
  if (S.clearLine(f.p, away) && !S.onRoadway(away)) f.walk(() => away, 4.2, undefined, 'idle');
  else { f.goal = undefined; f.play('cower', 'idle'); }
}

export function ahead(h: Host, r: Rail) {
  const q = r.path.project(h.here, Math.max(0, r.s - 60), r.s + 80);
  return { gap: q.s - r.s, off: q.d };
}

export function follow(h: Host, r: Rail, keep = 12, cruise = 20, keys: string[] = []): PilotHint {
  const q = r.path.project(h.here, Math.max(0, r.s - 160), r.s + 30), d = dist(h.here, r.at);
  if (q.d > 10 || q.s > r.s) return h.drive(r.at, { keep, cruise, keys });
  const gap = r.s - q.s;
  if (gap < keep * 0.8 && r.speed < 2) return { goal: h.here, stop: true, keys };
  const pts: XZ[] = [];
  for (let u = q.s + 7; u < Math.min(r.path.length, q.s + 80); u += 5) pts.push(r.path.sample(u).at);
  if (pts.length < 2) return h.drive(r.at, { keep, cruise, keys });
  return { goal: pts[pts.length - 1], path: pts, cruise: clamp(r.speed + (gap - keep) * 0.7, 3, cruise), stop: false, keys };
}

export class Heat {
  r: Rail; h: Host; value = 0; how: 'tail' | 'cut' | 'honk' | 'bump' = 'tail';
    need: number;
  top: number; on = false; private honked = -9; private boxed = 0; private bumped = -9; private ran = 0;
  constructor(h: Host, r: Rail, need: number, top: number) { this.h = h; this.r = r; this.need = need; this.top = top; }
  get d() { return dist(this.h.here, this.r.at); }
  get beaten() { return this.value >= 1; }
    least = 7;
  private add(v: number, how: Heat['how']) {
    if (this.beaten || !this.on) return;
    const most = Math.min(1, this.ran / this.least);
    if (this.value >= most) return;
    this.value = Math.min(most, this.value + v); this.how = how;
  }
  tick(dt: number) {
    const { h, r } = this, d = this.d;
    if (this.on) {
      this.ran += dt;
      r.cruise = this.top * (d > 80 ? 0.6 : d > 45 ? 0.85 : d < 14 && this.ran < this.least ? 1.2 : 1);
    }
    const q = ahead(h, r);
    if (this.ran > this.least * 0.6 && q.gap > 3 && q.gap < 22 && q.off < 4.5) {
      this.boxed += dt;
      if (this.boxed > 0.6) { this.value = 1; this.how = 'cut'; h.sh.sound('brake_squeal', 0.7, r.v.position); }
    } else this.boxed = Math.max(0, this.boxed - dt);
    if (d < 28) this.add((dt / this.need) * (d < 16 ? 1.3 : 0.8), 'tail');
    else this.value = Math.max(0, this.value - dt * 0.04);
  }
  honk() {
    if (this.d > 40 || this.h.age - this.honked < 0.6) return false;
    this.honked = this.h.age; this.add(0.1, 'honk'); toot(this.h, this.r.at, 0.6);
    return true;
  }
  crash(o?: Vehicle) {
    if (o !== this.r.v) return false;
    if (this.h.age - this.bumped > 1.5) { this.bumped = this.h.age; this.add(0.2, 'bump'); }
    return true;
  }
  get note() { return { tail: 'Tailed into giving up', cut: 'Cut them off!', honk: 'Honked into surrender', bump: 'Nudged off the road' }[this.how]; }
  pilot(honk = true) { return follow(this.h, this.r, 13, 20, tap(this.h, 'KeyH', honk && this.d < 36)); }
}

export const HOW = 'Tail them, cut them off or honk [H]';

export function purpleCar(h: Host, kind: VehicleKind, path: Path, cruise = 0) {
  const q = h.looks?.ride(kind === 'van' ? 'raiderVan' : 'raiderCar');
  return h.rail(kind, path, cruise, q && q.kind === kind ? q.o : { color: RIVALS.car });
}

export function flee(h: Host, r: Rail | null, speed = 14) {
  if (!r) return;
  r.yields = true;
  if (r.path.length - r.s < 80) {
    const q = onRoute(r.path, r.s), fwd = local(r.at, q.yaw, 30);
    const more = sideStreet(h.roads.sites, r.path, r.s + 20, 200, h.rng) ?? h.way(r.at, local(fwd, q.yaw, 150, 60));
    if (more && more.length > 40) {
      const a = more.sample(15).at, b = local(r.at, q.yaw, 15);
      if (dist(a, b) < 18) r.follow(more);
    }
  }
  r.cruise = speed;
}
export function giveUp(h: Host, r: Rail) { r.v.indicator = 'hazard'; flee(h, r, 15); r.speed = Math.max(r.speed, 8); }

export const overdue = (h: Host, secs = 40) => h.age > mix(secs, secs - 6, h.hard);
