import { depthOf, graded, underfoot } from '../climb/sidegrade-well.ts';
import type { ClearanceFilter, InteriorClearance, LocalSpace, OpenSpace, RoomInfo, RoomOpenness } from '../api.ts';
import { isFilled } from '../fix/cores-liftfront.ts';
import { isJointStair } from '../climb/genstair-plan.ts';
import { stairEye } from '../climb/genstair-eye.ts';
import type { Item, Stair } from '../furnish.ts';
import { inPoly, type Rect } from '../geom.ts';
import { floorsBeyond, spanIn, walkedCut, walkedNow } from '../climb/walkstair-sight.ts';
import { leafBoxes } from '../v2/doors-leaves.ts';
import { HALF, type Plan, type Wall } from '../plan.ts';

type P3 = { x: number; y: number; z: number };

const WALL = 1, DOOR = 2, FURNITURE = 4, LEAF = 8, WALKED = 16, SPACE = WALL | DOOR | WALKED;
const FAR = 24, EYE = 1.6, CELL = 4;

interface Box { x: number; z: number; ux: number; uz: number; hx: number; hz: number; y0: number; y1: number; kind: number; ex: number; ez: number; open?: () => boolean }

function rayBox(b: Box, x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, r: number) {
  const px = x - b.x, pz = z - b.z;
  const o0 = px * b.ux + pz * b.uz, o2 = pz * b.ux - px * b.uz;
  const d0 = dx * b.ux + dz * b.uz, d2 = dz * b.ux - dx * b.uz;
  const gap = Math.max(Math.abs(o0) - b.hx, Math.max(b.y0 - y, y - b.y1), Math.abs(o2) - b.hz);
  if (gap < 0) return Infinity;
  const pad = gap < r ? Math.max(0, gap - 0.05) : r, h0 = b.hx + pad, h2 = b.hz + pad, l1 = b.y0 - pad, u1 = b.y1 + pad;
  let t0 = 0, t1 = max, n: number, f: number, t: number;
  if (Math.abs(d0) < 1e-9) { if (Math.abs(o0) > h0) return Infinity; }
  else {
    n = (-h0 - o0) / d0; f = (h0 - o0) / d0;
    if (n > f) { t = n; n = f; f = t; }
    if (n > t0) t0 = n;
    if (f < t1) t1 = f;
    if (t0 > t1) return Infinity;
  }
  if (Math.abs(d2) < 1e-9) { if (Math.abs(o2) > h2) return Infinity; }
  else {
    n = (-h2 - o2) / d2; f = (h2 - o2) / d2;
    if (n > f) { t = n; n = f; f = t; }
    if (n > t0) t0 = n;
    if (f < t1) t1 = f;
    if (t0 > t1) return Infinity;
  }
  if (Math.abs(dy) < 1e-9) { if (y < l1 || y > u1) return Infinity; }
  else {
    n = (l1 - y) / dy; f = (u1 - y) / dy;
    if (n > f) { t = n; n = f; f = t; }
    if (n > t0) t0 = n;
    if (f < t1) t1 = f;
    if (t0 > t1) return Infinity;
  }
  return t0;
}

const stops = (b: Box, mask: number, above: number) => (b.kind & mask) !== 0 && (b.kind !== FURNITURE || b.y1 >= above) && !(b.open && !(mask & DOOR) && b.open());

class Index {
  private cells: Box[][];
  private x0: number; private z0: number; private w: number; private h: number;
  constructor(b: Rect) {
    this.x0 = b.x0 - 2; this.z0 = b.z0 - 2;
    this.w = Math.ceil((b.x1 - b.x0 + 4) / CELL); this.h = Math.ceil((b.z1 - b.z0 + 4) / CELL);
    this.cells = Array.from({ length: this.w * this.h }, () => []);
  }
  private i(x: number) { return Math.min(this.w - 1, Math.max(0, Math.floor((x - this.x0) / CELL))); }
  private j(z: number) { return Math.min(this.h - 1, Math.max(0, Math.floor((z - this.z0) / CELL))); }
  add(x: number, z: number, ux: number, uz: number, hx: number, hz: number, y0: number, y1: number, kind: number, open?: () => boolean) {
    const ax = Math.abs(ux), az = Math.abs(uz);
    const b: Box = { x, z, ux, uz, hx, hz, y0, y1, kind, ex: ax * hx + az * hz, ez: az * hx + ax * hz, open };
    for (let j = this.j(z - b.ez); j <= this.j(z + b.ez); j++) for (let i = this.i(x - b.ex); i <= this.i(x + b.ex); i++) this.cells[j * this.w + i].push(b);
  }
  cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, mask: number, r = 0, above = 0) {
    let best = max;
    for (let s = 0; s < best; s += CELL) {
      const e = Math.min(best, s + CELL), ax = x + dx * s, az = z + dz * s, bx = x + dx * e, bz = z + dz * e;
      const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, z0 = Math.min(az, bz) - r, z1 = Math.max(az, bz) + r;
      for (let j = this.j(z0), jn = this.j(z1); j <= jn; j++) for (let i = this.i(x0), k = this.i(x1); i <= k; i++) {
        for (const b of this.cells[j * this.w + i]) {
          if (!stops(b, mask, above) || b.x + b.ex < x0 || b.x - b.ex > x1 || b.z + b.ez < z0 || b.z - b.ez > z1) continue;
          const t = rayBox(b, x, y, z, dx, dy, dz, best, r);
          if (t < best) best = t;
        }
      }
      if (best <= s + CELL) break;
    }
    return best;
  }
  each(x0: number, z0: number, x1: number, z1: number, mask: number, f: (b: Box) => void) {
    for (let j = this.j(z0); j <= this.j(z1); j++) for (let i = this.i(x0); i <= this.i(x1); i++) {
      for (const b of this.cells[j * this.w + i]) if (b.kind & mask && b.x + b.ex >= x0 && b.x - b.ex <= x1 && b.z + b.ez >= z0 && b.z - b.ez <= z1) f(b);
    }
  }
}

const span = [0, 0], polyA = new Float64Array(24), polyB = new Float64Array(24);
function clip(src: Float64Array, n: number, dst: Float64Array, ax: number, lim: number, sg: number) {
  let m = 0;
  for (let i = 0, k = n - 1; i < n; k = i++) {
    const p = (src[k * 2 + ax] - lim) * sg, q = (src[i * 2 + ax] - lim) * sg;
    if (p >= 0 !== q >= 0) { const t = p / (p - q); dst[m * 2] = src[k * 2] + (src[i * 2] - src[k * 2]) * t; dst[m * 2 + 1] = src[k * 2 + 1] + (src[i * 2 + 1] - src[k * 2 + 1]) * t; m++; }
    if (q >= 0) { dst[m * 2] = src[i * 2]; dst[m * 2 + 1] = src[i * 2 + 1]; m++; }
  }
  return m;
}
function extent(b: Box, a: number, lo: number, hi: number) {
  const c = a ? b.z : b.x, e = a ? b.ez : b.ex;
  if (Math.abs(b.ux) < 1e-3 || Math.abs(b.uz) < 1e-3) { span[0] = c - e; span[1] = c + e; return true; }
  for (let i = 0; i < 4; i++) {
    const u = i === 0 || i === 3 ? -b.hx : b.hx, v = i < 2 ? -b.hz : b.hz;
    polyA[i * 2] = b.x + b.ux * u - b.uz * v; polyA[i * 2 + 1] = b.z + b.uz * u + b.ux * v;
  }
  let n = clip(polyA, 4, polyB, 1 - a, lo, 1);
  if (n) n = clip(polyB, n, polyA, 1 - a, hi, -1);
  if (!n) return false;
  span[0] = Infinity; span[1] = -Infinity;
  for (let i = 0; i < n; i++) { const v = polyA[i * 2 + a]; if (v < span[0]) span[0] = v; if (v > span[1]) span[1] = v; }
  return true;
}

const maskOf = (f: ClearanceFilter | undefined, furniture: boolean) => WALL | WALKED | ((f?.furniture ?? furniture) ? FURNITURE : 0) | (f?.leaves ? LEAF : 0);

export class Clearance implements InteriorClearance {
  private plan: Plan;
  private y: number;
  private fixed: Index;
  private things: Index;
  private gates: Index;
  private items: Item[] | null = null;
  private varied: boolean;
  private rooms = new Map<string, RoomOpenness>();

  constructor(plan: Plan, y: number, stairs: Stair[] = []) {
    this.plan = plan; this.y = y;
    this.fixed = new Index(plan.bounds); this.things = new Index(plan.bounds); this.gates = new Index(plan.bounds);
    this.varied = plan.rooms.some((r) => r.h !== plan.height);
    for (const w of plan.walls) this.wall(w);
    for (const s of stairs) if (!isJointStair(s)) this.stair(s);
  }

  private wall(w: Wall) {
    const P = this.plan, hOf = (i: number) => (i < 0 ? 0 : P.rooms[i].h), H = Math.max(hOf(w.left), hOf(w.right));
    const ext = w.left < 0 || w.right < 0, slim = (i: number) => (P.rooms[i]?.kind === 'reserved' ? 0.06 : HALF);
    const z0 = ext ? (w.left < 0 ? 0 : -0.3) : -slim(w.right), z1 = ext ? (w.left < 0 ? 0.3 : 0) : slim(w.left);
    const deep = depthOf(P);
    const put = (ix: Index, a: number, b: number, y0: number, y1: number, kind: number, l = z0, u = z1, open?: () => boolean) => {
      const t = (a + b) / 2, o = (l + u) / 2;
      ix.add(w.a[0] + w.dx * t - w.dz * o, w.a[1] + w.dz * t + w.dx * o, w.dx, w.dz, (b - a) / 2, (u - l) / 2, y0 < 0 ? y0 - deep : y0, y1, kind, open);
    };
    const F = this.fixed, top = H + 0.05, lap = ext ? 0.02 : HALF * 0.5;
    let t = -lap;
    for (const c of w.cuts.slice().sort((p, q) => p.t0 - q.t0)) {
      const t0 = Math.max(c.t0, t), t1 = c.t1, cw = c.t1 - c.t0;
      if (t1 <= t0) continue;
      if (t0 > t) put(F, t, t0, -1, top, WALL);
      t = t1;
      const walked = ext && !isFilled(c) ? walkedCut(P, w, c) : null;
      if (walked) {
        put(F, t0, t1, -1, c.y1, WALKED, z0, z1, () => walkedNow(P, walked));
        if (c.y1 < top) put(F, t0, t1, c.y1, top, WALL);
        continue;
      }
      if (c.kind === 'window' || c.kind === 'exit' || c.y0 >= 0.1 || ext || isFilled(c)) { put(F, t0, t1, -1, top, WALL); continue; }
      const rim = c.kind === 'open' ? 0 : 0.06, head = c.y1 - rim;
      if (head < H - 0.01) put(F, t0, t1, head, top, WALL);
      if (head < H - 0.01 || c.kind !== 'open') put(this.gates, t0, t1, rim ? DOOR : 0, head, DOOR);
      if (c.kind === 'open') continue;
      put(F, t0, t0 + rim, -1, head, WALL); put(F, t1 - rim, t1, -1, head, WALL);
      put(F, t0, t1, -1, head, DOOR);
      const mid = (c.t0 + c.t1) / 2, d = P.rooms[w.left].doors.find((q) => q.wall === w && Math.abs((q.at[0] - w.a[0]) * w.dx + (q.at[1] - w.a[1]) * w.dz - mid) < 0.05);
      if (!d) continue;
      const hung = leafBoxes(P, d);
      if (hung) { for (const l of hung) put(F, l.t0, l.t1, 0, l.top, LEAF, l.z0, l.z1); continue; }
      const R = P.rooms[d.a], sg = R.i === w.left ? 1 : -1, n = cw > 1.9 ? 2 : 1, lw = Math.min((cw - 0.12) / n, 1.1), zf = sg > 0 ? z1 : z0, ze = zf + sg * lw;
      for (let i = 0; i < n; i++) {
        const x = i ? c.t1 - 0.04 : c.t0 + 0.04;
        if (inPoly(R.poly, w.a[0] + w.dx * x - w.dz * ze, w.a[1] + w.dz * x + w.dx * ze)) put(F, x - 0.025, x + 0.025, 0, c.y1 - 0.07, LEAF, Math.min(zf, ze), Math.max(zf, ze));
      }
    }
    if (w.len + lap > t) put(F, t, w.len + lap, -1, top, WALL);
  }

  private stair(s: Stair) {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), H = this.plan.height, k = Math.max(1, Math.ceil(s.run / 0.5)), seg = s.run / k;
    const put = (x: number, fwd: number, w: number, d: number, y0: number, y1: number) =>
      this.fixed.add(s.o[0] + x * c - fwd * n, s.o[1] - x * n - fwd * c, c, -n, w / 2, d / 2, y0, y1, FURNITURE);
    for (let i = 0; i < k; i++) {
      const f = (i + 1) / k;
      put(0, (i + 0.5) * seg, s.w, seg, 0, s.rise * f);
      if (s.back) put(s.back, (i + 0.5) * seg, s.w, seg, Math.max(0, s.rise * (2 - f) - 0.15), Math.min(H, s.rise * (2 - i / k)));
    }
    if (s.half) put(s.back / 2, s.run + s.half / 2, s.w + s.back, s.half, 0, s.rise);
  }

  private furnish() {
    const items = this.plan.items;
    if (items === this.items) return;
    this.items = items;
    const I = (this.things = new Index(this.plan.bounds));
    for (const it of items) {
      if (!it.solid) continue;
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
      const put = (x: number, z: number, y: number, w: number, h: number, d: number) => I.add(it.x + x * c + z * s, it.z - x * s + z * c, c, -s, w / 2, d / 2, y, y + h, FURNITURE);
      if (it.kind === 'hoop') put(0, it.d / 2 - 0.5, 0, 1, 1.8, 1);
      else if (it.parts) for (const [x, z, w, h, d] of it.parts) put(x, z, it.y, w, h, d);
      else put(0, 0, it.y, it.w, it.h, it.d);
    }
  }

  private ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, mask: number, r = 0, above = 0) {
    const d = this.fixed.cast(x, y, z, dx, dy, dz, max, mask, r, above);
    if (!(mask & FURNITURE) || d <= 0) return d;
    this.furnish();
    return this.things.cast(x, y, z, dx, dy, dz, d, mask, r, above);
  }

  private flat(x: number, z: number, y: number, dx: number, dz: number, max = FAR) { return this.fixed.cast(x, y, z, dx, 0, dz, max, SPACE); }

  private cellRoom(x: number, z: number) { const k = this.plan.grid.idx(x, z); return k < 0 ? -1 : this.plan.cellRoom[k]; }
  private cellCeiling(x: number, z: number) { const i = this.cellRoom(x, z); return i < 0 ? Infinity : this.plan.rooms[i].h; }
  private roomUnder(x: number, z: number) { const i = this.cellRoom(x, z); return i >= 0 ? i : this.plan.roomAt(x, z); }

  private between(x: number, y: number, z: number, dx: number, dy: number, dz: number, d: number, r: number) {
    if (graded(this.plan)) d = underfoot(this.plan, x, y, z, dx, dy, dz, d, r);
    else if (dy < 0 && y >= 0) d = Math.min(d, Math.max(0, (r - y) / dy));
    const under = (h: number) => Math.max(0, (h - r - y) / dy);
    if (!this.varied) { const h = this.plan.height; return dy > 0 && y <= h ? Math.min(d, under(h)) : d; }
    const steps = Math.min(400, Math.max(1, Math.ceil((Math.hypot(dx, dz) * d) / 0.25)));
    for (let i = 0; i <= steps; i++) {
      const t = (d * i) / steps, h = this.cellCeiling(x + dx * t, z + dz * t);
      if (y + dy * t <= h - r || (i === 0 && (y > h || (dy <= 0)))) continue;
      const prev = i ? (d * (i - 1)) / steps : 0;
      return dy > 0 ? Math.min(t, Math.max(prev, under(h))) : prev;
    }
    return d;
  }

  cast(from: P3, dir: P3, max: number, filter?: ClearanceFilter) { return this.along(from, dir, max, filter, true); }

  castWalls(from: P3, dir: P3, max: number, filter?: ClearanceFilter) { return this.along(from, dir, max, filter, false); }

  private along(from: P3, dir: P3, max: number, filter: ClearanceFilter | undefined, slabs: boolean) {
    const l = Math.hypot(dir.x, dir.y, dir.z);
    if (!(l > 1e-9) || !(max > 0) || !Number.isFinite(l + from.x + from.y + from.z)) return 0;
    const F = this.plan.frame, ox = from.x - F.ox, oz = from.z - F.oz, r = Math.max(0, filter?.radius ?? 0);
    const x = ox * F.c - oz * F.s, z = ox * F.s + oz * F.c, y = from.y - this.y;
    const dx = (dir.x * F.c - dir.z * F.s) / l, dz = (dir.x * F.s + dir.z * F.c) / l, dy = dir.y / l;
    const mask = maskOf(filter, true), hit = this.ray(x, y, z, dx, dy, dz, max, mask, r, filter?.above ?? 0), end = slabs ? this.between(x, y, z, dx, dy, dz, hit, r) : hit;
    return slabs ? this.past(from, { x: dir.x / l, y: dir.y / l, z: dir.z / l }, end, mask, r, filter?.above ?? 0) : end;
  }

  private past(from: P3, d: P3, end: number, mask: number, r: number, above: number) {
    const far = floorsBeyond(this.plan);
    for (const f of far) {
      const top = f.y < this.y ? this.y : f.y + f.plan.height, s = spanIn(from, d, f.y, top, end);
      if (!s) continue;
      const c = own(f), F = f.plan.frame, ox = from.x + d.x * s[0] - F.ox, oz = from.z + d.z * s[0] - F.oz;
      const t = c.ray(ox * F.c - oz * F.s, Math.max(0, from.y + d.y * s[0] - f.y), ox * F.s + oz * F.c, d.x * F.c - d.z * F.s, d.y, d.x * F.s + d.z * F.c, s[1] - s[0], mask, r, above);
      if (t < s[1] - s[0]) end = s[0] + t;
    }
    return end;
  }

  crossesWall(a: P3, b: P3) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    return l > 1e-6 && this.cast(a, { x: dx, y: dy, z: dz }, l, WALLS) < l;
  }

  private gate(x: number, z: number) {
    let g: Box | undefined;
    this.gates.each(x - 0.2, z - 0.2, x + 0.2, z + 0.2, DOOR, (b) => {
      const px = x - b.x, pz = z - b.z;
      if (Math.abs(px * b.ux + pz * b.uz) <= b.hx + 0.1 && Math.abs(pz * b.ux - px * b.uz) <= b.hz + 0.1) g = b;
    });
    return g;
  }

  at(wx: number, wz: number): LocalSpace | null {
    const F = this.plan.frame;
    return this.here(...F.toLocal(wx, wz));
  }

  private here(x: number, z: number): LocalSpace | null {
    if (!Number.isFinite(x + z)) return null;
    const i = this.roomUnder(x, z);
    if (i < 0) return null;
    const R = this.plan.rooms[i], g = this.gate(x, z), ceiling = Math.min(R.h, g ? g.y1 : Infinity), y = Math.min(EYE, R.h - 0.6);
    if (g?.y0) {
      const [ox, oz] = [-g.uz, g.ux], off = (x - g.x) * ox + (z - g.z) * oz, sg = this.cellRoom(x + ox * (0.6 - off), z + oz * (0.6 - off)) === i ? 1 : -1, go = sg * 0.6 - off;
      if (this.cellRoom(x + ox * go, z + oz * go) === i) { x += ox * go; z += oz * go; }
    }
    let wall = FAR, ux = 1, uz = 0;
    const near = (b: Box) => {
      if (y < b.y0 || y > b.y1) return;
      const px = x - b.x, pz = z - b.z, d = Math.hypot(Math.max(0, Math.abs(px * b.ux + pz * b.uz) - b.hx), Math.max(0, Math.abs(pz * b.ux - px * b.uz) - b.hz));
      if (d < wall) { wall = d; const long = b.hx > 0.6; ux = long ? b.ux : 1; uz = long ? b.uz : 0; }
    };
    for (const reach of REACH) { this.fixed.each(x - reach, z - reach, x + reach, z + reach, SPACE, near); if (wall <= reach) break; }
    const chord = (px: number, pz: number, ax: number, az: number): [number, number] => [this.flat(px, pz, y, ax, az), this.flat(px, pz, y, -ax, -az)];
    const measure = (ax: number, az: number) => {
      const A = chord(x, z, ax, az), B = chord(x, z, -az, ax);
      return { ax, az, A, B, a: A[0] + A[1], b: B[0] + B[1] };
    };
    let m = measure(1, 0);
    if (Math.abs(ux) > 0.05 && Math.abs(uz) > 0.05) {
      const o = measure(ux, uz);
      if (o.a * o.b > m.a * m.b * 0.9 && Math.min(o.a, o.b) <= Math.min(m.a, m.b) + 0.3) m = o;
    }
    const turned = m.a > m.b, lx = turned ? m.ax : -m.az, lz = turned ? m.az : m.ax, L = turned ? m.A : m.B;
    const run = Math.max(m.a, m.b), own = Math.min(m.a, m.b), ws = [own];
    for (let s = 0; s < 2; s++) {
      const o = Math.min(own, 2.5, L[s] - 0.3) * (s ? -1 : 1);
      if (Math.abs(o) > 0.3) { const c = chord(x + lx * o, z + lz * o, -lz, lx); ws.push(c[0] + c[1]); }
    }
    ws.sort((p, q) => p - q);
    const width = ws[ws.length === 3 ? 1 : 0];
    return { roomId: R.src.id, kind: R.kind, width, run: Math.max(run, width), yaw: Math.atan2(-lx, -lz) + this.plan.frame.angle, floorY: this.y, ceiling, wall };
  }

  room(id: string): RoomOpenness | null {
    const had = this.rooms.get(id);
    if (had) return had;
    const R = this.plan.rooms.find((q) => q.src.id === id), b = R?.box;
    if (!R || !b) return null;
    const step = Math.max(this.plan.grid.cell, Math.sqrt(R.area / 400)), ws: number[] = [], rs: number[] = [];
    for (let x = b.x0 + Math.min(step, b.x1 - b.x0) / 2; x < b.x1; x += step) for (let z = b.z0 + Math.min(step, b.z1 - b.z0) / 2; z < b.z1; z += step) {
      if (this.cellRoom(x, z) !== R.i) continue;
      const q = this.here(x, z);
      if (q && q.wall > 0.1 && q.width > 0) { ws.push(q.width); rs.push(q.run); }
    }
    ws.sort((p, q) => p - q); rs.sort((p, q) => p - q);
    const pick = (l: number[], f: number) => l[Math.floor((l.length - 1) * f)];
    const w = R.inner.x1 - R.inner.x0, d = R.inner.z1 - R.inner.z0;
    const out = ws.length ? { width: pick(ws, 0.5), run: pick(rs, 0.5), widest: pick(ws, 0.95), ceiling: R.h } : { width: Math.min(w, d), run: Math.max(w, d), widest: Math.min(w, d), ceiling: R.h };
    this.rooms.set(id, out);
    return out;
  }

  private grow(R: number[], lim: number[], s: number, by: number, y: number, mask: number, above: number) {
    const a = s >> 1, sg = s & 1 ? 1 : -1, o = a ? 0 : 2, from = R[s], lo = R[o] + 0.01, hi = R[o + 1] - 0.01;
    by = Math.min(by, Math.abs(lim[s] - from));
    if (by <= 0) return;
    let to = from + sg * by;
    const f = (b: Box) => {
      if (!stops(b, mask, above) || b.y0 > y + 0.3 || b.y1 < y - 0.3 || !extent(b, a, lo, hi)) return;
      if (sg > 0 ? span[1] <= from + 1e-6 : span[0] >= from - 1e-6) return;
      if (span[0] < R[a * 2] + 1e-6 && span[1] > R[a * 2 + 1] - 1e-6) return;
      to = sg > 0 ? Math.min(to, Math.max(from, span[0])) : Math.max(to, Math.min(from, span[1]));
    };
    for (let run = 0; run < by; run += CELL) {
      const p = from + sg * run, q = from + sg * Math.min(by, run + CELL), e0 = Math.min(p, q), e1 = Math.max(p, q);
      const [x0, z0, x1, z1] = a ? [lo, e0, hi, e1] : [e0, lo, e1, hi];
      this.fixed.each(x0, z0, x1, z1, mask, f);
      if (mask & FURNITURE) this.things.each(x0, z0, x1, z1, mask, f);
      if (Math.abs(to - from) <= run + CELL) break;
    }
    R[s] = to;
  }

  around(wx: number, wz: number, opts: { yaw?: number; max?: number; height?: number; filter?: ClearanceFilter } = {}): OpenSpace | null {
    const F = this.plan.frame, [x, z] = F.toLocal(wx, wz), i = Number.isFinite(x + z) ? this.roomUnder(x, z) : -1;
    if (i < 0) return null;
    const yaw = (opts.yaw ?? 0) - F.angle, max = Math.min(FAR, Math.max(0.5, opts.max ?? 12));
    const y = Math.min(opts.height ?? EYE, this.plan.rooms[i].h - 0.4), mask = maskOf(opts.filter, false), r = opts.filter?.radius ?? 0, above = opts.filter?.above ?? 0;
    if (mask & FURNITURE) this.furnish();
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), side = (dx: number, dz: number) => this.ray(x, y, z, dx, 0, dz, max, mask, r, above);
    const lim = [x - max, x + max, z - max, z + max], seed = () => [x - 0.05, x + 0.05, z - 0.05, z + 0.05];
    const tries = [[0, 1, 2, 3], [2, 3, 0, 1]].map((order) => { const R = seed(); for (const s of order) this.grow(R, lim, s, max, y, mask, above); return R; });
    const even = seed();
    for (let done = 0; done < max; done += 1) for (let s = 0; s < 4; s++) this.grow(even, lim, s, 1, y, mask, above);
    tries.push(even);
    const R = tries.reduce((p, q) => (score(q) > score(p) ? q : p));
    let top = this.plan.rooms[i].h;
    if (this.varied) for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4; v++) top = Math.min(top, this.cellCeiling(R[0] + ((R[1] - R[0]) * u) / 4, R[2] + ((R[3] - R[2]) * v) / 4));
    return {
      left: side(fz, -fx), right: side(-fz, fx), ahead: side(fx, fz), behind: side(-fx, -fz),
      box: { center: F.toWorld((R[0] + R[1]) / 2, (R[2] + R[3]) / 2), yaw: F.angle, width: R[1] - R[0], depth: R[3] - R[2] },
      floorY: this.y, top: this.y + top,
    };
  }
}

const WALLS: ClearanceFilter = { furniture: false };
const REACH = [3, 9, FAR];
const score = (R: number[]) => { const w = R[1] - R[0], d = R[3] - R[2], s = Math.min(w, d); return s * Math.sqrt(Math.min(Math.max(w, d), 3 * s + 4)); };

const built = new WeakMap<object, Clearance>(), eyes = new WeakMap<object, InteriorClearance>();
type Floor = { plan: Plan; y: number; stairs?: Stair[] };
const own = (l: Floor) => {
  let c = built.get(l);
  if (!c) built.set(l, (c = new Clearance(l.plan, l.y, l.stairs ?? [])));
  return c;
};
export function clearanceOf(l: Floor | null): InteriorClearance | null {
  if (!l) return null;
  let c = eyes.get(l);
  if (!c) eyes.set(l, (c = stairEye(l, own)));
  return c;
}

export function withOpenness(l: Floor, info: RoomInfo): RoomInfo {
  return Object.defineProperty(info, 'openness', { get: () => clearanceOf(l)!.room(info.room.id) ?? undefined });
}
