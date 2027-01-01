import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item, Npc } from '../furnish.ts';
import type { Brand } from '../gen/brands.ts';
import { inwardOf } from '../gen/spacing.ts';
import type { Wared } from '../gen/wares.ts';
import { inPoly, inRect, overlaps, rCenter, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Door, PRoom } from '../plan.ts';
import { B, Ground, Stock, dist, foot, group, square, type Bit, type Group, type Put } from './fill-floor.ts';
import type { Floor } from './pass.ts';

export type Size = [number, number, number];
export const r2 = (v: number) => Math.round(v * 20) / 20;
export const add = (p: XZ, f: XZ, k: number, s = 0): XZ => [p[0] + f[0] * k + f[1] * s, p[1] + f[1] * k - f[0] * s];
export const turn = (f: XZ): XZ => [f[1], -f[0]];
export const dot = (p: XZ, f: XZ) => p[0] * f[0] + p[1] * f[1];
export const pos = (i: { x: number; z: number }): XZ => [i.x, i.z];
export const facing = (f: XZ): XZ => (Math.max(Math.abs(f[0]), Math.abs(f[1])) > 0.995 ? square(f) : f);
export const faceOf = (i: Item) => facing(yawForward(i.yaw));
export const yawOf = (f: XZ) => yawFromDir(f[0], f[1]);
export const slab = (p: XZ, f: XZ, k: number, w: number, len: number) => { const c = add(p, f, k); return foot({ x: c[0], z: c[1], yaw: yawOf(f), w, d: len }); };
export const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);

export interface Spot { near?: XZ; score?: (p: XZ, f: XZ) => number; ok?: (p: XZ, f: XZ) => boolean; gap?: number; front?: number;   top?: number; }

export class Room {
  f: Floor; r: PRoom; S: Stock; c: number;
  private ground?: Ground; private tight: number;
  keep: Wared[]; out: Wared[] = []; people: Npc[] = [];
  door?: Door; entry: XZ; into: XZ; seed: number;
  sides: Side[];
  private n = 0;
  constructor(f: Floor, r: PRoom, keep: Wared[], c: number, door?: Door, tight = 1) {
    this.f = f; this.r = r; this.keep = keep; this.c = c; this.seed = hash(`${f.b.id}:${r.src.id}`);
    this.S = new Stock(f, [], 1e8);
    this.tight = tight;
    this.sides = r.walls.filter((w) => w.len > 0.9).map((w) => sideOf(r, w));
    this.door = door ?? wayIn(f.plan, r);
    this.entry = this.door?.at ?? rCenter(r.inner);
    this.into = this.door ? square(inwardOf(this.door, r.i)) : [0, 1];
  }
  get G(): Ground { return (this.ground ??= new Ground(this.f, this.r, this.S, this.keep, [], this.tight)); }
  own(w: string, [a, h, d]: Size, text = '', c = this.c, ghost = false): Wared {
    return { kind: 'custom', src: `rest:${w}:${c.toString(16)}:${text.replace(/:/g, ' ')}`, x: 0, z: 0, y: 0, yaw: 0, w: r2(a), h: r2(h), d: r2(d), solid: !ghost, tint: (this.seed + this.n++) % 12, room: this.r.i };
  }
  lib(kind: string, id: string): Wared | null { return this.S.exact(kind, `furn_${id}`, `furn_${id}`); }
  g(...bits: (Bit | Wared | null | false | undefined)[]): Group { return group(this.S, bits.map((b) => (b && 'kind' in b ? B(b) : b))); }
  get added(): Item[] { return this.ground?.added ?? []; }
  get all(): Wared[] { return [...this.keep, ...this.added, ...this.out]; }
  free(q: Rect, gap: number, wall = 0) { return this.G.sp.room(q, gap, wall); }
  at(it: Wared | Group, p: XZ, f: XZ, gap = 0.3, wall = 0): Put | null {
    const g = 'bits' in it ? it : this.g(it), q = foot({ x: p[0], z: p[1], yaw: yawOf(f), w: g.x1 - g.x0, d: g.z1 - g.z0 });
    return this.G.at(g, add(p, f, -(g.z0 + g.z1) / 2, -(g.x0 + g.x1) / 2), f, { gap, wall, free: true });
  }
  wall(it: Wared | Group | null, o: Spot = {}): Put | null {
    if (!it) return null;
    const g = 'bits' in it ? it : this.g(it), W = g.x1 - g.x0, D = g.z1 - g.z0, front = o.front ?? 0.8, gap = o.gap ?? 0.03;
    const spots: { p: XZ; f: XZ; s: number }[] = [];
    for (const s of this.sides) {
      const f = facing(s.n), lo = W / 2 + 0.12, hi = s.len - W / 2 - 0.12;
      if (hi < lo) continue;
      const n = Math.ceil((hi - lo) / 0.3);
      for (let i = 0; i <= n; i++) {
        const t = n ? lo + ((hi - lo) * i) / n : (lo + hi) / 2, p = s.at(t, D / 2 + 0.04);
        if (!clearAt(s.w, t, W / 2, 0, o.top ?? Math.max(g.top, 0.6) + 0.1) || (o.ok && !o.ok(p, f))) continue;
        spots.push({ p, f, s: (o.near ? dist(p, o.near) : 0) + (o.score?.(p, f) ?? 0) });
      }
    }
    spots.sort((m, n) => m.s - n.s);
    let tries = 0;
    for (const { p, f } of spots) {
      if (!this.free(foot({ x: p[0], z: p[1], yaw: yawOf(f), w: W, d: D }), gap)) continue;
      const ahead = slab(p, f, D / 2 + front / 2, Math.max(0.3, W - 0.3), front);
      if (!this.G.inside(ahead) || this.G.sp.groups.some((q) => overlaps(q.box, ahead))) continue;
      const put = this.at(g, p, f, gap);
      if (put) return put;
      if (++tries >= 6) break;
    }
    return null;
  }
  first(list: (Wared | Group | null)[], o: Spot = {}): Put | null {
    for (const it of list) { const put = this.wall(it, o); if (put) return put; }
    return null;
  }
  seek(it: Wared | Group, faces: XZ[], score: (p: XZ, f: XZ) => number, gap = 1.1, wall = 1.0, step = 0.5): Put | null {
    const g = 'bits' in it ? it : this.g(it), b = this.r.box, W = g.x1 - g.x0, D = g.z1 - g.z0, spots: { p: XZ; f: XZ; s: number }[] = [];
    for (let x = b.x0 + 0.5; x < b.x1; x += step) for (let z = b.z0 + 0.5; z < b.z1; z += step) for (const f of faces) {
      const s = score([x, z], f);
      if (s < Infinity) spots.push({ p: [x, z], f, s });
    }
    spots.sort((m, n) => m.s - n.s);
    let tries = 0;
    for (const s of spots) {
      if (!this.free(foot({ x: s.p[0], z: s.p[1], yaw: yawOf(s.f), w: W, d: D }), gap, wall)) continue;
      const put = this.at(g, s.p, s.f, gap, wall);
      if (put) return put;
      if (++tries >= 6) break;
    }
    return null;
  }
  put(it: Wared, p: XZ, f: XZ, y: number): Wared {
    const one = { ...it, x: p[0], z: p[1], y, yaw: yawOf(f), solid: false, room: this.r.i };
    this.out.push(one);
    return one;
  }
  blocked(q: Rect, y0: number, y1: number) {
    return this.all.some((i) => i.y < y1 && i.y + i.h > y0 && (i.y > 0.3 || i.h > y0) && overlaps(q, foot(i)));
  }
  behind(p: XZ, f: XZ, most = 8): { s: Side; t: number; k: number } | undefined {
    let best: { s: Side; t: number; k: number } | undefined;
    for (const s of this.sides) {
      if (dot(s.n, f) < 0.97) continue;
      const o = s.at(0), k = (p[0] - o[0]) * f[0] + (p[1] - o[1]) * f[1], t = (p[0] - o[0]) * s.w.dx + (p[1] - o[1]) * s.w.dz;
      if (k > -0.05 && k < most && t > 0 && t < s.len && (!best || k < best.k)) best = { s, t, k };
    }
    return best;
  }
  on(s: Side, t: number, it: Wared, y: number, reach = 1.5): Wared | null {
    if (y + it.h > this.r.h - 0.05) return null;
    const f = facing(s.n);
    for (let o = 0; o <= reach; o += 0.25) for (const sg of o ? [1, -1] : [1]) {
      const u = t + o * sg;
      if (!clearAt(s.w, u, it.w / 2 + 0.08, y - 0.05, y + it.h + 0.05)) continue;
      const p = s.at(u, it.d / 2 + 0.015);
      if (!this.blocked(slab(p, f, 0.1, it.w + 0.1, it.d + 0.2), y - 0.03, y + it.h + 0.03)) return this.put(it, p, f, y);
    }
    return null;
  }
  clear(p: XZ, pad = 0.3) {
    return inPoly(this.r.poly, p[0], p[1]) && !this.all.some((i) => (i.solid || i.seat) && i.y < 1 && inRect(foot(i), p[0], p[1], pad));
  }
  stand(p: XZ, f: XZ, role: Npc['role'] = 'staff') {
    if (!this.clear(p) || this.people.some((n) => dist(pos(n), p) < 0.8)) return false;
    this.people.push({ x: p[0], z: p[1], yaw: yawOf(f), role, room: this.r.i });
    return true;
  }
}
