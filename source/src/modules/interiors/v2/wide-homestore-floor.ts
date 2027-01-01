
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { inwardOf, union } from '../gen/spacing.ts';
import { Ways } from '../gen/trades-ways.ts';
import { inPoly, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { sideOf, wayIn, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import type { Fitted } from './wide-homestore-gear.ts';

export function itemRect(i: { x: number; z: number; w: number; d: number; yaw: number }): Rect {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
}
const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
const hits = (l: Rect[], q: Rect) => l.some((t) => overlaps(t, q));
const stands = (it: Item) => it.y < 0.5 && (it.solid || !!it.seat || it.h > 0.3);
const foot = (it: Item) => inset(itemRect(it), it.solid ? 0 : 0.05);
const zone = (p: XZ, f: XZ, z: number, w: number, d: number): Rect => { const [x, zz] = ahead(p, f, z); return itemRect({ x, z: zz, w, d, yaw: yawFromDir(f[0], f[1]) }); };
export const dist = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);
export const ahead = (p: XZ, f: XZ, z: number, x = 0): XZ => [p[0] + f[0] * z + f[1] * x, p[1] + f[1] * z - f[0] * x];
export const pos = (it: Item): XZ => [it.x, it.z];
export const facing = (it: Item): XZ => yawForward(it.yaw);

export class Space {
  f: Floor; r: PRoom;
  items: Fitted[] = [];
  walls: Side[];
  inward: XZ; W: number; D: number;
  private o: XZ;
  private taken: Rect[] = [];
  private kept: Rect[] = [];
  private ways: Ways;
  private square: boolean;

  constructor(f: Floor, r: PRoom, had: Item[]) {
    const plan = f.plan;
    this.f = f; this.r = r;
    this.walls = r.walls.filter((w) => w.len > 0.9).map((w) => sideOf(r, w));
    this.square = r.poly.length === 1 && rArea(r.box) < r.area * 1.02;
    const door = wayIn(plan, r), n: XZ = door ? inwardOf(door, r.i) : rw(r.inner) > rd(r.inner) ? [1, 0] : [0, 1];
    this.inward = Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1])];
    this.W = this.inward[0] ? rd(r.inner) : rw(r.inner); this.D = this.inward[0] ? rw(r.inner) : rd(r.inner);
    this.o = ahead(rCenter(r.inner), this.inward, -this.D / 2);

    const pts: XZ[] = [];
    for (const d of r.doors) {
      const m = inwardOf(d, r.i), k = plan.nearest(d.at[0] + m[0] * 0.45, d.at[1] + m[1] * 0.45, 1.2, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q]);
      if (k >= 0) pts.push(plan.pt(k));
    }
    for (const e of plan.exits) if (e.door.a === r.i) pts.push(e.spot);
    for (const l of plan.links) if (l.room === r.i) pts.push(l.spot);
    for (const p of f.opts.keep ?? f.keep) if (plan.roomAt(p[0], p[1]) === r.i) pts.push(p);
    const small = Math.min(this.W, this.D) < 4.5;
    for (const p of pts) this.kept.push(around(p, 0.6));
    for (const d of r.doors) if (d.kind !== 'window') this.kept.push(approach(d, r.i, d.gap + (small ? 1.2 : 1.5), 0, 2.6));
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.kept.push(around(e.spot, 0.9));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.kept.push(around(e.land, 1.3));
    }
    this.ways = new Ways(plan, r, pts, 0.45);
    for (const it of had) if (stands(it)) this.taken.push(foot(it));
    this.ways.stand(had.filter((it) => it.solid).map(itemRect));
  }

  get far(): XZ { return ahead(this.o, this.inward, this.D); }

  model(id: string): Fitted | null {
    const m = this.f.exact(id, 'custom');
    if (!m) return null;
    const [w, h, d] = m.def.size;
    return { kind: 'custom', src: id, x: 0, z: 0, y: m.def.y ?? 0, yaw: 0, w, h, d, solid: true, seat: m.def.seat, tint: 0, room: this.r.i, model: m.key };
  }

  reserve(q: Rect) { this.kept.push(q); }
  keep(p: XZ, f: XZ, z: number, w: number, d: number) { this.kept.push(zone(p, f, z, w, d)); }
  inside(q: Rect) {
    const b = this.r.box;
    if (q.x0 < b.x0 - 0.02 || q.x1 > b.x1 + 0.02 || q.z0 < b.z0 - 0.02 || q.z1 > b.z1 + 0.02) return false;
    if (this.square) return true;
    const i = this.r.inner;
    if (q.x0 >= i.x0 && q.x1 <= i.x1 && q.z0 >= i.z0 && q.z1 <= i.z1) return true;
    const [cx, cz] = rCenter(q);
    for (const x of [q.x0 + 0.03, cx, q.x1 - 0.03]) for (const z of [q.z0 + 0.03, cz, q.z1 - 0.03]) if (!inPoly(this.r.poly, x, z)) return false;
    return true;
  }

  put(group: Fitted[], p: XZ, f: XZ, gap: number, room?: Rect): boolean {
    const got: Fitted[] = [], solid: Rect[] = [];
    let all: Rect | null = null;
    for (const g of group) {
      const it = { ...g, x: p[0], z: p[1], yaw: yawFromDir(f[0], f[1]) }, q = foot(it);
      if (!stands(it)) { if (this.inside(q)) got.push(it); continue; }
      if (!this.inside(q) || hits(this.taken, q) || hits(this.kept, it.solid ? q : inset(q, 0.1))) return false;
      got.push(it); all = all ? union(all, q) : q;
      if (it.solid) solid.push(q);
    }
    if (!all || hits(this.taken, inset(all, -gap)) || (room && (!this.inside(room) || hits(this.taken, room)))) return false;
    if (solid.length && !this.ways.allows(solid)) return false;
    for (const it of got) { this.items.push(it); if (stands(it)) this.taken.push(foot(it)); }
    if (solid.length) this.ways.stand(solid);
    return true;
  }

  near(group: Fitted[], goal: XZ, front: number, gap: number): boolean {
    const w = Math.max(...group.map((g) => g.w)), d = Math.max(...group.map((g) => g.d)), half = w / 2;
    const top = Math.max(...group.map((g) => g.y + g.h)), low = Math.min(top, 1.2) > 1.0 ? top : 0.3;
    const spots: { s: Side; t: number; k: number }[] = [];
    for (const s of this.walls) {
      if (s.len < (half + 0.05) * 2 || s.w.gap) continue;
      const step = Math.max(0.4, s.len / 60);
      for (let t = half + 0.05; t <= s.len - (half + 0.05) + 0.01; t += step) spots.push({ s, t, k: dist(s.at(t), goal) });
    }
    spots.sort((a, b) => a.k - b.k);
    let tries = 0;
    for (const { s, t } of spots) {
      const cut = (y: number) => s.w.cuts.some((c) => c.t0 < t + half && c.t1 > t - half && (c.kind !== 'window' || c.y0 < y));
      if (cut(-Infinity)) continue;
      if (!cut(low)) {
        const p = s.at(t, 0.03 + d / 2);
        if (this.put(group, p, s.n, gap, zone(p, s.n, d / 2 + front / 2 + 0.02, w * 0.8, front))) return true;
      }
      if (++tries > 160) return false;
    }
    return false;
  }

  spots(goal: XZ, step: number, reach: number): XZ[] {
    const b = this.r.box, out: XZ[] = [], s = Math.max(step, Math.sqrt(rArea(b) / 1500));
    for (let x = Math.max(b.x0 + 0.5, goal[0] - reach); x < Math.min(b.x1 - 0.4, goal[0] + reach); x += s)
      for (let z = Math.max(b.z0 + 0.5, goal[1] - reach); z < Math.min(b.z1 - 0.4, goal[1] + reach); z += s) if (inPoly(this.r.poly, x, z)) out.push([x, z]);
    return out.sort((p, q) => dist(p, goal) - dist(q, goal));
  }
}
