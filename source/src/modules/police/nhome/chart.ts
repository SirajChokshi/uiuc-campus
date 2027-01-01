
import type { Bounds } from '../../../core/data.ts';
import { inPolygon, type SpatialHash } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { ChaseMap, ChaseStatus, MapUnit } from '../api.ts';
import type { Cruiser, Host, Officer } from '../tactics/host.ts';
import type {} from '../evade/map/index.ts';

interface Wall { ax: number; az: number; bx: number; bz: number; owner: number; sight: boolean }
interface Solid { id: number; poly: Parameters<typeof inPolygon>[0]; b: Bounds; water: boolean }
interface Walls { walls: SpatialHash<Wall>; solids: SpatialHash<Solid> }

interface Eye extends Host { chopper?: { pos: V3; spot: V3; sees: boolean; leaving: boolean } | null; status: ChaseStatus }

const HALF = Math.acos(0.2);
const FRONT = 22, BACK = 12;
const CLOSE = 6;

const ANGLES: number[] = [];
for (let i = 0; i <= FRONT; i++) ANGLES.push(-HALF + 0.002 + ((2 * HALF - 0.004) * i) / FRONT);
for (let i = 0; i <= BACK; i++) ANGLES.push(HALF + 0.002 + ((2 * Math.PI - 2 * HALF - 0.004) * i) / BACK);
const COS = ANGLES.map(Math.cos), SIN = ANGLES.map(Math.sin);

function cast(x: number, z: number, dx: number, dz: number, max: number, walls: Wall[]) {
  let best = max;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i], sx = w.bx - w.ax, sz = w.bz - w.az, den = dx * sz - dz * sx;
    if (den > -1e-9 && den < 1e-9) continue;
    const ox = w.ax - x, oz = w.az - z, t = (ox * sz - oz * sx) / den;
    if (t < 0 || t >= best) continue;
    const u = (ox * dz - oz * dx) / den;
    if (u >= 0 && u <= 1) best = t;
  }
  return best;
}

export function outline(W: Walls, x: number, z: number, yaw: number, front: number, back: number, out: number[] = []) {
  out.length = 0;
  if (!(front > 0)) return out;
  let own = -2;
  for (const s of W.solids.query(x, z)) if (!s.water && x >= s.b.minX && x <= s.b.maxX && z >= s.b.minZ && z <= s.b.maxZ && inPolygon(s.poly, x, z)) { own = s.id; break; }
  const walls: Wall[] = [];
  if (front > CLOSE) for (const w of W.walls.query(x, z, front)) {
    if (!w.sight || w.owner === own) continue;
    if (Math.min(w.ax, w.bx) > x + front || Math.max(w.ax, w.bx) < x - front || Math.min(w.az, w.bz) > z + front || Math.max(w.az, w.bz) < z - front) continue;
    walls.push(w);
  }
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  for (let i = 0; i < ANGLES.length; i++) {
    const c = COS[i], n = SIN[i], dx = fx * c - fz * n, dz = fz * c + fx * n, r = i <= FRONT ? front : back;
    const d = r > CLOSE ? Math.max(CLOSE, cast(x, z, dx, dz, r, walls)) : r;
    out.push(x + dx * d, z + dz * d);
  }
  return out;
}

export function reach(range: number, cap: number, level: number, spent: boolean, k = 1): [number, number] {
  if (spent) return [Math.min(12, cap), Math.min(12, cap)];
  const r = range * k * (level <= 2 ? 0.8 : 1);
  return [Math.min(cap, r * 0.8), Math.min(cap, r * 0.35)];
}

interface Entry extends MapUnit { empty: boolean; at: V3; yaw: number; kind: MapUnit['kind']; sees: boolean; view: number[]; near: number; t: number; vx: number; vz: number; vyaw: number; vr: number; a: number; b: number; d: number; x: number; z: number }

const MOST = 8;

export class Chart {
  private f: Eye;
  private ctx: Ctx;
  private range = 0;
  private cap = Infinity;
  private kept = new Map<object, Entry>();
  private map: { units: Entry[]; air: ChaseMap['air']; finder: Entry | null } = { units: [], air: null, finder: null };
  private done = -1;

  constructor(f: Eye, ctx: Ctx) { this.f = f; this.ctx = ctx; f.status.chart = () => this.read(); }

  looked(range: number, cap: number) {
    const f = this.f;
    this.range = range; this.cap = cap;
    if (f.wanted.searching) {
      const by = f.cars.find((c) => c.sees) ?? f.cops.find((c) => c.sees);
      this.map.finder = by ? this.entry(by) : null;
    }
  }

  private entry(u: Cruiser | Officer) {
    let e = this.kept.get(u);
    if (!e) this.kept.set(u, (e = { empty: false, at: 'v' in u ? u.v.position : u.position, yaw: 0, kind: 'v' in u ? 'car' : 'foot', sees: false, view: [], near: 0, t: -9, vx: 0, vz: 0, vyaw: 0, vr: 0, a: 0, b: 0, d: 0, x: 0, z: 0 }));
    return e;
  }

  read(): ChaseMap {
    const { f, ctx, map } = this, now = ctx.time, w = f.wanted, p = ctx.services.player;
    if (now === this.done) return map;
    this.done = now;
    const list = map.units;
    list.length = 0;
    const look = w.searching && !w.gaveUp && !f.indoors && (this.range > 0 || w.spent);
    const W = f.obs as unknown as Walls, px = p.position.x, pz = p.position.z;
    const live: Entry[] = [];
    const add = (u: Cruiser | Officer, x: number, z: number, yaw: number, k: number, kind: MapUnit['kind'], empty = false) => {
      const e = this.entry(u);
      e.empty = empty;
      e.yaw = yaw; e.sees = u.sees; e.kind = kind;
      list.push(e);
      if (look && !empty) { [e.a, e.b] = reach(this.range, this.cap, w.level, w.spent, k); if (e.a > 0) { e.x = x; e.z = z; e.d = Math.hypot(px - x, pz - z); live.push(e); return; } }
      e.view.length = 0; e.near = 0; e.t = -9;
    };
    for (const c of f.cars) if (c.mode !== 'leave' && c.mode !== 'patrol') add(c, c.d.x, c.d.z, c.d.yaw, 1, c.mode === 'block' ? 'block' : 'car', (c as { crew?: number }).crew! <= 0);
    const k = p.mode === 'foot' && w.chased >= 10 ? 0.8 : 1;
    for (const c of f.cops) if (c.state !== 'down') add(c, c.position.x, c.position.z, c.yaw, k, 'foot');
    if (this.kept.size > list.length + 8) for (const [u, e] of this.kept) if (!list.includes(e)) this.kept.delete(u);

    live.sort((m, n) => m.d - n.d);
    live.forEach((e, i) => {
      const { a, b, x, z, d } = e;
      if (i >= MOST || d > a + 160) { e.view.length = 0; e.near = 0; e.t = -9; return; }
      const age = now - e.t, moved = Math.hypot(x - e.vx, z - e.vz) > 0.4 || Math.abs(e.yaw - e.vyaw) > 0.03 || Math.abs(a - e.vr) > 0.5;
      if (age < 0 || age > 5 || (moved && age > 0.1)) {
        outline(W, x, z, e.yaw, a, b, e.view);
        e.t = now; e.vx = x; e.vz = z; e.vyaw = e.yaw; e.vr = a;
        const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw), r = ((px - x) * fx + (pz - z) * fz) / (d || 1) > 0.2 ? a : b, margin = Math.max(10, r * 0.4);
        e.near = d < r + margin && f.obs.sees(x, z, px, pz) ? Math.min(1, Math.max(0, 1 - (d - r) / margin)) : 0;
      }
    });
    const air = f.chopper;
    map.air = air && !air.leaving ? air : null;
    return map;
  }
}

const charts = new WeakMap<object, Chart>();
export function chart(f: object, ctx: Ctx, range: number, cap: number) {
  let c = charts.get(f);
  if (!c) charts.set(f, (c = new Chart(f as Eye, ctx)));
  c.looked(range, cap);
}
