import type { Bounds, XZ } from '../core/data.ts';
import { Grid, PolyIndex, bbox, clamp, inRing, lerp, segDist } from '../modules/world/util.ts';
import type { BodyData, Fall, Patch } from './spray-data.ts';
import type { Slot, Trail } from './spray-parts.ts';

const ringOf = (f: number[]): XZ[] => { const r: XZ[] = []; for (let i = 0; i < f.length; i += 2) r.push([f[i], f[i + 1]]); return r; };
const within = (b: Bounds, x: number, z: number) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;

class Shape {
  readonly b: Bounds;
  private index: PolyIndex;
  constructor(poly: XZ[][]) { this.b = bbox(poly[0]); this.index = new PolyIndex(poly, this.b.minZ, this.b.maxZ); }
  has(x: number, z: number) { return within(this.b, x, z) && this.index.has(x, z); }
}

class Course {
  private p: XZ[] = []; private t: XZ[] = []; private s: number[] = [0]; private y: number[] = [];
  private falls: { f: Fall; line: XZ[] }[];

  constructor(c: number[], falls: Fall[] = []) {
    for (let i = 0; i < c.length; i += 3) { this.p.push([c[i], c[i + 1]]); this.y.push(c[i + 2]); }
    const p = this.p, n = p.length, d: XZ[] = [];
    for (let i = 0; i < n - 1; i++) {
      const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
      d.push([(p[i + 1][0] - p[i][0]) / l, (p[i + 1][1] - p[i][1]) / l]);
      this.s.push(this.s[i] + l);
    }
    for (let i = 0; i < n; i++) {
      const a = d[Math.max(0, i - 1)], b = d[Math.min(n - 2, i)], x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z);
      this.t.push([x / l, z / l]);
    }
    this.falls = falls.map((f) => ({ f, line: ringOf(f.line) }));
  }

  private band(k: number, x: number, z: number): number | null {
    const A = this.p[k], B = this.p[k + 1], ta = this.t[k], tb = this.t[k + 1];
    const qx = x - A[0], qz = z - A[1], c0 = qx * ta[0] + qz * ta[1], e = (x - B[0]) * tb[0] + (z - B[1]) * tb[1];
    if (c0 < 0) return k === 0 ? 0 : null;
    if (e > 0) return k === this.p.length - 2 ? 1 : null;
    const Dx = B[0] - A[0], Dz = B[1] - A[1], Ex = tb[0] - ta[0], Ez = tb[1] - ta[1];
    const c1 = qx * Ex + qz * Ez - (Dx * ta[0] + Dz * ta[1]), c2 = -(Dx * Ex + Dz * Ez);
    if (Math.abs(c2) < 1e-9) return clamp(-c0 / c1, 0, 1);
    const disc = Math.sqrt(Math.max(0, c1 * c1 - 4 * c2 * c0)), u = (2 * c0) / (-c1 + (c1 < 0 ? disc : -disc));
    return clamp(Number.isFinite(u) ? u : c0 / (c0 - e), 0, 1);
  }

  level(x: number, z: number) {
    const p = this.p, last = p.length - 2;
    let k = 0, best = Infinity;
    for (let i = 0; i <= last; i++) { const d = segDist(x, z, p[i], p[i + 1]); if (d < best) { best = d; k = i; } }
    let u = this.band(k, x, z);
    for (let j = 1; u === null && j <= 3; j++) for (const i of [k - j, k + j]) {
      if (u !== null || i < 0 || i > last) continue;
      u = this.band(i, x, z);
      if (u !== null) k = i;
    }
    if (u === null) u = (x - p[k][0]) * this.t[k][0] + (z - p[k][1]) * this.t[k][1] < 0 ? 0 : 1;
    let y = lerp(this.y[k], this.y[k + 1], u);
    if (!this.falls.length) return y;
    const s = lerp(this.s[k], this.s[k + 1], u);
    for (const { f, line } of this.falls) {
      let near = Infinity, past = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        const g = segDist(x, z, line[i], line[i + 1]);
        if (g < near) { near = g; past = (x - line[i][0]) * f.n[i * 2] + (z - line[i][1]) * f.n[i * 2 + 1] < 0 ? -g : g; }
      }
      const t = clamp(past / f.run, 0, 1), fell = f.kind === 'weir' ? t * t : f.kind === 'step' ? t * t * (3 - 2 * t) : t;
      y += f.d * (clamp((s - f.sA) / (f.sB - f.sA), 0, 1) - fell);
    }
    return y;
  }
}

function patchAt(g: Patch, x: number, z: number) {
  const fx = clamp((x - g.x0) / g.cell, 0, g.cols - 1.0001), fz = clamp((z - g.z0) / g.cell, 0, g.rows - 1.0001);
  const c = Math.floor(fx), r = Math.floor(fz), u = fx - c, w = fz - r, n = g.cols, i = r * n + c, h = g.cm;
  const v = u + w <= 1 ? h[i] + (h[i + 1] - h[i]) * u + (h[i + n] - h[i]) * w : h[i + n + 1] + (h[i + n] - h[i + n + 1]) * (1 - u) + (h[i + 1] - h[i + n + 1]) * (1 - w);
  return g.base + v / 100;
}

interface Body { shape: Shape; d: BodyData; course?: Course; gone?: XZ[][] }

export class Water {
  private grid = new Grid<Body>(64);
  private cleared = new Grid<Shape>(64);
  readonly count: number;

  constructor(list: BodyData[], cleared: number[][] = []) {
    this.count = list.length;
    for (const d of list) {
      const poly = d.poly.map(ringOf), b: Body = { shape: new Shape(poly), d };
      let box = b.shape.b;
      if (d.reach) {
        b.course = new Course(d.reach.course, d.reach.falls);
        b.gone = d.reach.gone ? [ringOf(d.reach.gone), poly[0]] : [poly[0]];
        const g = bbox(b.gone[0]);
        box = { minX: Math.min(box.minX, g.minX), minZ: Math.min(box.minZ, g.minZ), maxX: Math.max(box.maxX, g.maxX), maxZ: Math.max(box.maxZ, g.maxZ) };
      }
      this.grid.addB(b, box);
    }
    for (const r of cleared) { const s = new Shape([ringOf(r)]); this.cleared.addB(s, s.b); }
  }

  near(x: number, z: number) { return this.grid.at(x, z).length > 0; }

  private at(x: number, z: number): Body | undefined {
    const here = this.grid.at(x, z);
    if (!here.length) return undefined;
    let gone = false;
    for (const s of this.cleared.at(x, z)) if (s.has(x, z)) { gone = true; break; }
    for (const b of here) {
      if (b.gone) {
        if (b.shape.has(x, z)) return b;
        if (!gone) for (const r of b.gone) if (inRing(r, x, z)) { gone = true; break; }
      } else {
        if (gone) return undefined;
        if (b.shape.has(x, z)) return b;
      }
    }
    return undefined;
  }

  private note(x: number, z: number) {
    const b = this.at(x, z);
    if (!b) return false;
    this.runs = !!b.d.runs; this.kind = b.d.kind ?? (this.runs ? 2 : 0);
    return true;
  }
  kind = 0; runs = false;

  find(x: number, z: number, r = 0) {
    const here = this.level(x, z);
    if (!Number.isNaN(here)) { this.note(x, z); return here; }
    if (r > 0) for (const k of [0.25, 0.5, 0.75, 1]) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, px = x + Math.cos(a) * r * k, pz = z + Math.sin(a) * r * k, y = this.level(px, pz);
      if (!Number.isNaN(y)) { this.note(px, pz); return y; }
    }
    return NaN;
  }

  level(x: number, z: number): number {
    const b = this.at(x, z);
    if (!b) return NaN;
    if (b.course) return b.course.level(x, z);
    const d = b.d;
    if (d.laid) for (const q of d.laid) {
      let on = true;
      for (let i = 0; i < q.length && on; i += 3) on = q[i] * x + q[i + 1] * z >= q[i + 2];
      if (on) return NaN;
    }
    if (!d.ground) return d.level!;
    const y = patchAt(d.ground, x, z) + d.lift!;
    return d.level === undefined ? y : Math.max(d.level, y);
  }
}

export const LIFE = 4, EVERY = 0.45, STRIDE_M = 0.5, WADE = 0.6;
export interface Ring { x: number; y: number; z: number; age: number; on: boolean; dx: number; dz: number; span: number; force: number }

class Held implements Slot {
  x = 0; y = 0; z = 99; w = 0; level = 0;
  set(x: number, y: number, z: number, w: number) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
}

export class Wake {
  readonly rings: Ring[];
  live = 0;
  made = 0;
  private water: Water;
  private clock = 0; private n = 0;
  private at = { x: 0, z: 0, t: 0 };
  private T: Trail | null;
  private slots: Held[] = [];
  private trail: InstanceType<Trail['WakeTrail']> | null = null;
  private level = 0;

  constructor(water: Water, most: number, trail: Trail | null = null) {
    this.water = water; this.T = trail;
    this.rings = Array.from({ length: most }, () => ({ x: 0, y: 0, z: 0, age: 99, on: false, dx: 0, dz: 0, span: 0, force: 1 }));
    if (trail && most) { this.slots = this.rings.map(() => new Held()); this.trail = new trail.WakeTrail(this.slots); }
  }

  private follow(dt: number, p: { x: number; y: number; z: number } | undefined) {
    const y = p ? this.water.level(p.x, p.z) : NaN, wet = !!p && Math.abs(p.y - y) < WADE;
    if (wet) this.level = y;
    this.live = this.trail!.step(dt, wet ? p! : null);
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i], r = this.rings[i], on = s.w !== 0;
      if (on && (!r.on || s.z < r.age)) { this.made++; s.level = this.level; }
      r.on = on; r.age = s.z;
      if (!on) continue;
      r.x = s.x; r.y = s.level; r.z = s.y;
      [r.dx, r.dz, r.span, r.force] = this.T!.unpackStretch(s.w);
    }
  }

  update(dt: number, p: { x: number; y: number; z: number } | undefined) {
    if (!this.rings.length) return;
    if (this.trail) { this.follow(dt, p); return; }
    this.clock += dt;
    let live = 0;
    if (this.live) for (const r of this.rings) { r.age += dt; if (r.on && r.age < LIFE) live++; else r.on = false; }
    const a = this.at;
    if (p && this.clock - a.t > EVERY && Math.hypot(p.x - a.x, p.z - a.z) > STRIDE_M) {
      const y = this.water.level(p.x, p.z);
      if (Math.abs(p.y - y) < WADE) {
        const r = this.rings[this.n++ % this.rings.length];
        if (!r.on) live++;
        r.x = p.x; r.y = y; r.z = p.z; r.age = 0; r.on = true;
        this.made++;
      }
      a.x = p.x; a.z = p.z; a.t = this.clock;
    }
    this.live = live;
  }
}
