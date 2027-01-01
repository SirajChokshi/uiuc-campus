import { angleDiff, segT } from '../util.ts';

export interface XZ { x: number; z: number }

export interface Ground {
  fits(x: number, z: number): boolean;
  open(x: number, z: number): boolean;
  road(x: number, z: number): boolean;
  taken(x: number, z: number): boolean;
}

export interface Scene {
  self: XZ; me: XZ & { fx: number; fz: number }; mid: XZ; foes: readonly XZ[]; eye?: (XZ & { fx: number; fz: number; wide: number }) | null;
  leash: XZ; reach: number;
  want: number;
  most: number;
  room(x: number, z: number): number;
}

const gap = (a: XZ, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

export function blocks(s: Scene, x: number, z: number) {
  const v = s.eye ?? s.me, ox = x - s.mid.x, oz = z - s.mid.z;
  return ox * v.fx + oz * v.fz < 0 && Math.abs(oz * v.fx - ox * v.fz) < 1.8;
}

export function aside(s: Scene, x: number, z: number) {
  const { me, eye } = s, v = eye ?? me, ex = eye?.x ?? me.x - me.fx * 4, ez = eye?.z ?? me.z - me.fz * 4, ox = x - ex, oz = z - ez;
  const ahead = ox * v.fx + oz * v.fz;
  return ahead < 1 ? Infinity : Math.abs(oz * v.fx - ox * v.fz) / ahead / (eye?.wide ?? 1);
}

export function passes(s: Scene, x: number, z: number) {
  const a = s.self, by = (p: XZ) => { const u = segT(p.x, p.z, a.x, a.z, x, z); return Math.hypot(a.x + (x - a.x) * u - p.x, a.z + (z - a.z) * u - p.z); };
  let d = by(s.me);
  for (const f of s.foes) d = Math.min(d, by(f));
  return d;
}

export function within(s: Scene, x: number, z: number) { return gap(s.me, x, z) <= s.most && gap(s.leash, x, z) <= s.reach; }

export function choose(s: Scene, g: Ground): XZ | null {
  const { self, me, mid, foes } = s;
  const base = Math.atan2(self.z - mid.z, self.x - mid.x);
  const axis = Math.atan2(mid.z - me.z, mid.x - me.x), hasAxis = gap(me, mid.x, mid.z) > 0.3;
  const here = s.room(self.x, self.z), paved = !g.road(me.x, me.z);
  const tries: { x: number; z: number; cost: number; i: number }[] = [];
  const N = 20;
  let wide = 0;
  if (foes.length > 1) for (const f of foes) wide = Math.max(wide, Math.min(2, gap(f, mid.x, mid.z) - 1));
  for (const r of [s.want + 0.6 + wide, s.want + 1.6 + wide, s.want - 0.4 + wide * 0.5]) for (let i = 0; i < N; i++) {
    const a = base + (i * Math.PI * 2) / N, x = mid.x + Math.cos(a) * r, z = mid.z + Math.sin(a) * r;
    if (!within(s, x, z)) continue;
    const room = s.room(x, z);
    if (room < Math.min(s.want, 3) - 0.6) continue;
    let cost = gap(self, x, z) * 0.8 + Math.max(0, s.want - room) * 5 + Math.max(0, gap(s.leash, x, z) - (s.reach - 2.5)) * 1.5;
    const off = aside(s, x, z);
    cost += off > 0.6 ? Math.min(12, 4 + (off - 0.6) * 16) : off < 0.25 ? 4 : 0;
    if (blocks(s, x, z)) cost += 8;
    if (hasAxis && foes.length) { const k = Math.abs(angleDiff(axis, a)); if (k < 0.5) cost += (0.5 - k) * 6; }
    const by = passes(s, x, z);
    if (by < Math.min(here, 3) - 0.3) cost += 6 + (3 - by) * 4;
    tries.push({ x, z, cost, i });
  }
  tries.sort((p, q) => p.cost - q.cost);
  let fallback: XZ | null = null, checked = 0;
  const shut = new Set<number>();
  for (const t of tries) {
    if (g.taken(t.x, t.z)) continue;
    const wet = paved && g.road(t.x, t.z);
    if (wet && fallback) continue;
    if (checked >= 6 && shut.has(t.i)) continue;
    if (++checked > 16) break;
    if (!g.fits(t.x, t.z) || !g.open(t.x, t.z)) { shut.add(t.i); continue; }
    if (!wet) return { x: t.x, z: t.z };
    fallback = { x: t.x, z: t.z };
  }
  return fallback;
}
