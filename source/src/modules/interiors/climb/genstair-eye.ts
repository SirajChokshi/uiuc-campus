
import type { ClearanceFilter, InteriorClearance, LocalSpace } from '../api.ts';
import type { Stair } from '../furnish.ts';
import { inRect, overlaps, type Rect } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { stairsOf, type End } from './genstair-build.ts';
import { openEdges, rimEdges } from './genstair-draw.ts';
import { lidHead } from './genstair-lid.ts';
import { runsOn } from './genstair-plan.ts';
import { legY, type Leg } from './genstair-shape.ts';
import { onCoreLanding } from './staircore-plan.ts';
import { beyondSide, type Beyond } from './walkstair-both.ts';
import { onWalk } from './walkstair-plan.ts';

type P3 = { x: number; y: number; z: number };
type Floor = { plan: Plan; y: number; stairs?: Stair[] };
type Own = InteriorClearance & { castWalls(from: P3, dir: P3, max: number, filter?: ClearanceFilter): number };
type Plane = [number, number, number];
interface Solid { r: Rect; top: Plane; low: Plane }

const THICK = 0.27, NOSE = 0.17, EYE = 1.5, STEP = 0.06, WIDE = 8, BESIDE = 1;
const at = (p: Plane, x: number, z: number) => p[0] * x + p[1] * z + p[2];
const flat = (r: Rect, y0: number, y1: number): Solid => ({ r, top: [0, 0, y1], low: [0, 0, y0] });
const plane = (l: Leg, add: number): Plane => {
  const { x0, z0, x1, z1 } = l.r, y = legY(l, x0, z0), a = (legY(l, x1, z0) - y) / (x1 - x0), b = (legY(l, x0, z1) - y) / (z1 - z0);
  return [a, b, y - a * x0 - b * z0 + add];
};
const baseOf = (e: End) => (e.run.up ? 0 : -e.run.s.rise);
const RING = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]];

function solidsOf(e: End, base: number, filled: boolean, high: End, P: Plan): Solid[] {
  const s = e.run.s, out: Solid[] = [];
  for (const l of s.legs) out.push({ r: l.r, top: plane(l, base + (l.y0 === l.y1 ? 0 : NOSE)), low: filled ? [0, 0, base - 0.2] : plane(l, base - THICK) });
  const top = base + s.rise, runs = runsOn(P), over = runs.filter((o) => o.up && o.room === high.run.room);
  for (const g of rimEdges(high.run.s, high.run.holes, P.rooms[high.run.room], over.flatMap((o) => o.solid), over.map((o) => o.s.foot))) {
    out.push(flat({ x0: Math.min(g.a[0], g.b[0]) - 0.03, z0: Math.min(g.a[1], g.b[1]) - 0.03, x1: Math.max(g.a[0], g.b[0]) + 0.03, z1: Math.max(g.a[1], g.b[1]) + 0.03 }, top, top + 1));
  }
  for (const g of openEdges(s)) {
    if (g.end || (g.ya < 0.2 && g.yb < 0.2)) continue;
    const l = s.legs[g.leg], r = { x0: Math.min(g.a[0], g.b[0]) - 0.03, z0: Math.min(g.a[1], g.b[1]) - 0.03, x1: Math.max(g.a[0], g.b[0]) + 0.03, z1: Math.max(g.a[1], g.b[1]) + 0.03 };
    out.push({ r, top: plane(l, base + 1), low: plane(l, base - 0.1) });
  }
  return out;
}

function enter(s: Solid, x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, r: number) {
  const b = s.r, up = at(s.top, x, z), low = at(s.low, x, z), gap = Math.max(b.x0 - x, x - b.x1, b.z0 - z, z - b.z1, y - up, low - y);
  if (gap < 0) return Infinity;
  const pad = gap < r ? Math.max(0, gap - 0.05) : r;
  let t0 = 0, t1 = max;
  const clip = (v: number, d: number) => {
    if (Math.abs(d) < 1e-9) return v <= 0;
    const t = -v / d;
    if (d > 0) { if (t < t1) t1 = t; } else if (t > t0) t0 = t;
    return t0 <= t1;
  };
  return clip(b.x0 - pad - x, -dx) && clip(x - b.x1 - pad, dx) && clip(b.z0 - pad - z, -dz) && clip(z - b.z1 - pad, dz)
    && clip(y - up - pad, dy - s.top[0] * dx - s.top[1] * dz) && clip(low - pad - y, s.low[0] * dx + s.low[1] * dz - dy) ? t0 : Infinity;
}

const filledOn = (e: End, P: Plan) => !runsOn(P).some((o) => o !== e.run && o.up !== e.run.up && o.room === e.run.room && overlaps(o.s.box, e.run.s.box));

interface Side { e: End; far: Floor | null; twin: End | null; top: number; under: number; roof: number; solids: Solid[]; beyond: Solid[]; onward: End[] }

function lightOf(l: Floor) {
  const ref = new WeakRef(l), { plan, y } = l;
  return { plan, get y() { return ref.deref()?.y ?? y; } };
}

class StairEye implements InteriorClearance {
  private l: { plan: Plan; y: number };
  private mine: Own;
  private own: (f: Floor) => Own;
  private made = new Map<End['run'], { twin: WeakRef<End> | null; list: Solid[]; beyond: Solid[] }>();

  constructor(l: Floor, own: (f: Floor) => Own) { this.l = lightOf(l); this.mine = own(l); this.own = own; }

  private sides(): Side[] {
    const P = this.l.plan, b = beyondSide() as (Beyond & { also?: Floor }) | null, fars: Floor[] = b ? [b.live, ...(b.also ? [b.also] : [])] : [];
    return (stairsOf(P)?.ends ?? []).map((e) => {
      let far: Floor | null = null, twin: End | null = null;
      if (e.open) for (const f of fars) {
        if (f.plan === P) continue;
        const t = stairsOf(f.plan)?.ends.find((q) => q.run.j.id === e.run.j.id && q.run.up !== e.run.up);
        if (t) { far = f; twin = t; break; }
      }
      const up = e.run.up, low = up || !twin ? e : twin, high = up && twin ? twin : e, lp = up || !far ? P : far.plan, hp = up && far ? far.plan : P;
      let m = this.made.get(e.run);
      const base = baseOf(e), top = base + e.run.s.rise;
      if (!m || (m.twin ? m.twin.deref() : null) !== twin) {
        const shift = far ? far.y - this.l.y : 0;
        const beyond = far ? (stairsOf(far.plan)?.ends ?? []).filter((q) => q.run.up === up).flatMap((q) => solidsOf(q, shift + baseOf(q), up && filledOn(q, far!.plan), q, far!.plan)) : [];
        this.made.set(e.run, (m = { twin: twin && new WeakRef(twin), list: solidsOf(e, base, low.run.up && filledOn(low, lp), high, hp), beyond }));
      }
      const lid = low.run.up ? Math.min(e.run.j.lid, lp.rooms[low.run.room].h) : e.run.j.lid;
      const roof = high.run.up ? Math.min(2.6, e.run.j.top) : lidHead(hp, hp.rooms[high.run.room]);
      return { e, far, twin, top, under: base + lid, roof: top + roof, solids: m.list, beyond: m.beyond, onward: far ? (stairsOf(far.plan)?.ends ?? []).filter((q) => q.run.up === up) : [] };
    });
  }

  private blocked(x: number, y: number, z: number, r: number, sides: Side[]) {
    const P = this.l.plan;
    for (const s of sides) {
      if (y + r <= s.under || y - r >= s.top) continue;
      for (const [a, b] of RING) if (!sides.some((o) => o.e.run.up === s.e.run.up && o.e.run.holes.some((h) => inRect(h, x + a * r, z + b * r, 0.01)))) return true;
    }
    let s: Side | undefined;
    for (const q of sides) {
      if (q.e.run.up ? y + r <= q.under : y - r >= q.top) continue;
      if (!s || (inRect(q.e.run.s.box, x, z, 0.1) && !inRect(s.e.run.s.box, x, z, 0.1))) s = q;
    }
    if (s) {
      const up = s.e.run.up, on = s.onward.some((q) => RING.every(([a, b]) => q.run.holes.some((h) => inRect(h, x + a * r, z + b * r, 0.01))));
      if (up ? y + r > s.roof + (on ? 2 : 0) : y - r < baseOf(s.e) - (on ? 2 : 0)) return true;
      if (up ? y <= s.under : y >= s.top) return false;
      if (!s.far) return !inRect(s.e.run.s.box, x, z, 0.05 - r);
      const [u, v] = s.far.plan.frame.toLocal(...P.frame.toWorld(x, z));
      return s.far.plan.roomAt(u, v) < 0 && !inRect(s.e.run.s.box, x, z);
    }
    const room = P.rooms[P.roomAt(x, z)];
    return y - r < 0 || y + r > (room?.h ?? P.height);
  }

  private walls(from: P3, d: P3, y: number, max: number, filter: ClearanceFilter | undefined, sides: Side[]) {
    const own = this.mine, open = sides.filter((s) => s.far);
    if (!open.length) return own.castWalls(from, d, max, filter);
    const of = (h: number) => {
      const s = open.find((q) => (q.e.run.up ? h > q.top : h < q.top));
      return s ? this.own(s.far!) : own;
    };
    const cuts = open.map((s) => (Math.abs(d.y) > 1e-6 ? (s.top - y) / d.y : -1)).filter((t) => t > 0 && t < max).sort((a, b) => a - b);
    let t = 0;
    for (const end of [...cuts, max]) {
      const c = of(y + d.y * (t + end) / 2), got = c.castWalls({ x: from.x + d.x * t, y: from.y + d.y * t, z: from.z + d.z * t }, d, end - t, filter);
      if (got < end - t) return t + got;
      t = end;
    }
    return max;
  }

  private near(x: number, z: number, dx: number, dz: number, max: number) {
    const P = this.l.plan, ends = stairsOf(P)?.ends;
    if (!ends?.length || onCoreLanding(P, x, z, 0.5) || onWalk(P, x, z, 0.5)) return false;
    const reach = { x0: Math.min(x, x + dx * max), z0: Math.min(z, z + dz * max), x1: Math.max(x, x + dx * max), z1: Math.max(z, z + dz * max) };
    return ends.some((e) => { const b = e.run.s.box; return overlaps(reach, { x0: b.x0 - BESIDE, z0: b.z0 - BESIDE, x1: b.x1 + BESIDE, z1: b.z1 + BESIDE }); });
  }

  cast(from: P3, dir: P3, max: number, filter?: ClearanceFilter) {
    const l = Math.hypot(dir.x, dir.y, dir.z), own = this.mine;
    if (!(l > 1e-9) || !(max > 0) || !Number.isFinite(l + from.x + from.y + from.z)) return 0;
    const F = this.l.plan.frame, [x, z] = F.toLocal(from.x, from.z), y = from.y - this.l.y;
    const n = { x: dir.x / l, y: dir.y / l, z: dir.z / l }, dx = n.x * F.c - n.z * F.s, dz = n.x * F.s + n.z * F.c;
    if (!this.near(x, z, dx, dz, max)) return own.cast(from, dir, max, filter);
    const r = Math.max(0, filter?.radius ?? 0), sides = this.sides();
    const pad = this.blocked(x, y, z, r, sides) ? 0 : r;
    if (this.blocked(x, y, z, pad, sides) && !sides.some((s) => inRect(s.e.run.s.box, x, z, 0.3))) return own.cast(from, dir, max, filter);
    let d = this.walls(from, n, y, max, filter, sides);
    const seen = new Set<Floor>();
    for (const s of sides) {
      for (const q of s.solids) d = Math.min(d, enter(q, x, y, z, dx, n.y, dz, d, r));
      if (!s.far || seen.has(s.far)) continue;
      seen.add(s.far);
      for (const q of s.beyond) d = Math.min(d, enter(q, x, y, z, dx, n.y, dz, d, r));
    }
    if (this.blocked(x, y, z, pad, sides)) return d;
    for (let t = STEP; t < d + STEP; t += STEP) {
      const s = Math.min(t, d);
      if (this.blocked(x + dx * s, y + n.y * s, z + dz * s, pad, sides)) return Math.max(0, s - STEP);
      if (s === d) break;
    }
    return d;
  }

  onStair(wx: number, wy: number, wz: number): LocalSpace | null {
    const P = this.l.plan, [x, z] = P.frame.toLocal(wx, wz), feet = wy - this.l.y;
    const e = stairsOf(P)?.ends.find((q) => inRect(q.run.s.box, x, z, 0.1) && q.run.s.legs.some((l) => inRect(l.r, x, z, 0.1) && Math.abs(baseOf(q) + legY(l, x, z) - feet) < 0.5));
    if (!e || onCoreLanding(P, x, z, 0.5) || onWalk(P, x, z, 0.5)) return null;
    const o = { x: wx, y: wy + EYE, z: wz }, F = P.frame, walls = { furniture: false };
    const ray = (a: number, b: number) => this.cast(o, { x: F.c * a + F.s * b, y: 0, z: -F.s * a + F.c * b }, WIDE, walls);
    const w0 = ray(1, 0), w1 = ray(-1, 0), d0 = ray(0, 1), d1 = ray(0, -1), w = w0 + w1, d = d0 + d1, room = P.rooms[e.run.room];
    return {
      roomId: room.src.id, kind: room.kind, width: Math.min(w, d), run: Math.max(w, d), yaw: F.angle + (w > d ? Math.PI / 2 : 0),
      floorY: wy, ceiling: EYE + this.cast(o, { x: 0, y: 1, z: 0 }, 6, walls), wall: Math.min(w0, w1, d0, d1),
    };
  }

  at(x: number, z: number) { return this.mine.at(x, z); }
  room(id: string) { return this.mine.room(id); }
  around(x: number, z: number, opts?: Parameters<InteriorClearance['around']>[2]) { return this.mine.around(x, z, opts); }
  crossesWall(a: P3, b: P3) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    return l > 1e-6 && this.cast(a, { x: dx, y: dy, z: dz }, l, { furniture: false }) < l;
  }
}

export const stairEye = (l: Floor, own: (f: Floor) => Own): InteriorClearance => new StairEye(l, own);
