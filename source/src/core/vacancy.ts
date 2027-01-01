
import type { Bounds, XZ } from './data.ts';
import type { RAPIER } from './physics.ts';

const STEP = 0.6;

export interface FreeVolume {
  polygon: XZ[]; bottom: number; top: number;
  open?: boolean;
}

interface Region extends FreeVolume { box: number[] }

const boxOf = (r: readonly XZ[], lo: number, hi: number) => {
  const b = [Infinity, lo, Infinity, -Infinity, hi, -Infinity];
  for (const [x, z] of r) { b[0] = Math.min(b[0], x); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], x); b[5] = Math.max(b[5], z); }
  return b;
};

function inRing(r: readonly XZ[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

function offRing(r: readonly XZ[], x: number, z: number) {
  if (inRing(r, x, z)) return 0;
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, az] = r[j], ex = r[i][0] - ax, ez = r[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

const covers = (q: Region, x: number, y0: number, y1: number, z: number, pad: number) => {
  const b = q.box;
  if (x < b[0] - pad || x > b[3] + pad || z < b[2] - pad || z > b[5] + pad || y0 > b[4] || y1 < b[1]) return false;
  return pad > 0 ? offRing(q.polygon, x, z) <= pad : inRing(q.polygon, x, z);
};

export type CutCorner = readonly [number, number, number, number, number];
export type Cutter = (pos: ArrayLike<number>, a: number, b: number, c: number) => (readonly CutCorner[])[] | null;

export class Free {
  readonly volumes: Region[];
  readonly box: number[];
  readonly bounds: Bounds;
  readonly cut: Cutter;
  core: Free | null = this;
  constructor(list: FreeVolume[], cut: Cutter = (P, a, b, c) => (this.has((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3) ? [] : null)) {
    this.cut = cut;
    this.volumes = list.map((v) => ({ ...v, box: boxOf(v.polygon, v.bottom, v.top) }));
    this.box = this.volumes.reduce((a, { box: b }) => a.map((n, i) => (i < 3 ? Math.min(n, b[i]) : Math.max(n, b[i]))), [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    this.bounds = { minX: this.box[0], minZ: this.box[2], maxX: this.box[3], maxZ: this.box[5] };
  }
  at(x: number, y: number, z: number, h = 0, pad = 0): Region | undefined {
    const b = this.box;
    if (x < b[0] - pad || x > b[3] + pad || z < b[2] - pad || z > b[5] + pad || y > b[4] || y + h < b[1]) return undefined;
    return this.volumes.find((q) => covers(q, x, y, y + h, z, pad));
  }
  has(x: number, y: number, z: number) { return !!this.at(x, y, z); }
  holds(x: number, y: number, z: number, h: number, pad = 0) { return !!this.at(x, y, z, h, pad); }
}

export class Vacancy {
  now: Free | null = null;
  private watchers = new Set<(v: Free | null) => void>();
  held: Free | null = null;
  join: ((held: Free | null) => Free | null) | null = null;

  hold(volumes: FreeVolume[], cut?: Cutter): () => void {
    if (!volumes.length) return () => {};
    const v = new Free(volumes, cut);
    this.held = v; this.tell();
    return () => { if (this.held === v) { this.held = null; this.tell(); } };
  }
  tell() {
    const to = (this.now = this.join ? this.join(this.held) : this.held);
    for (const w of [...this.watchers]) w(to);
  }
  private alone: Vacancy | null = null;
  get own(): Vacancy {
    if (this.alone) return this.alone;
    const o = (this.alone = new Vacancy());
    o.now = o.held = this.held;
    this.watch(() => { if (o.held !== this.held) { o.held = this.held; o.tell(); } });
    return o;
  }
  watch(w: (v: Free | null) => void) { this.watchers.add(w); return () => { this.watchers.delete(w); }; }
  holds(x: number, y: number, z: number, h = 1.5) { return !!this.now && this.now.holds(x, y, z, h); }
}

const known = new WeakMap<object, Vacancy>();
export function vacancyOf(ctx: object): Vacancy {
  let v = known.get(ctx);
  if (!v) known.set(ctx, (v = new Vacancy()));
  return v;
}

export const reaches = (v: Free, x: number, y: number, z: number, h: number) => v.holds(x, y, z, h);

function across(x: number, z: number, w: number, d: number, yaw: number, f: (x: number, z: number) => boolean) {
  const hw = Math.max(0, w / 2 - 0.15), hd = Math.max(0, d / 2 - 0.15), c = Math.cos(yaw), s = Math.sin(yaw);
  const n = Math.min(80, Math.ceil((hw * 2) / STEP)), m = Math.min(80, Math.ceil((hd * 2) / STEP));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const u = n ? -hw + (2 * hw * i) / n : 0, t = m ? -hd + (2 * hd * j) / m : 0;
    if (f(x + u * c + t * s, z - u * s + t * c)) return true;
  }
  return false;
}

export function intrudes(all: Free, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
  const v = all.core;
  if (!v) return false;
  const r = Math.hypot(w, d) / 2, b = v.box;
  if (x + r < b[0] || x - r > b[3] || z + r < b[2] || z - r > b[5] || y > b[4] || y + h < b[1]) return false;
  return across(x, z, w, d, yaw, (px, pz) => v.holds(px, y, pz, h));
}

export function shareIn(v: Free, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
  if (!intrudes(v, x, y, z, w, h, d, yaw)) return 0;
  let all = 0, inside = 0;
  across(x, z, w, d, yaw, (px, pz) => { all++; if (v.holds(px, y, pz, h)) inside++; return false; });
  return inside / all;
}

export function blocks(v: Free, c: RAPIER.Collider) {
  const S = c.shape as { halfExtents?: { x: number; y: number; z: number }; halfHeight?: number; radius?: number };
  if (!S.halfExtents && (S.radius === undefined || S.halfHeight === undefined)) return false;
  const p = c.translation();
  if (S.halfExtents) {
    const e = S.halfExtents, q = c.rotation();
    return intrudes(v, p.x, p.y - e.y, p.z, e.x * 2, e.y * 2, e.z * 2, 2 * Math.atan2(q.y, q.w));
  }
  const r = S.radius!, h = S.halfHeight!;
  return intrudes(v, p.x, p.y - h, p.z, r * 1.5, h * 2, r * 1.5);
}

export class Yielding {
  private off = new Set<RAPIER.Collider>();
  private goes: (c: RAPIER.Collider) => boolean;
  constructor(goes: (c: RAPIER.Collider) => boolean) { this.goes = goes; }
  take(list: Iterable<RAPIER.Collider>) {
    for (const c of list) if (this.goes(c) && c.isEnabled()) { c.setEnabled(false); this.off.add(c); }
  }
  give() { for (const c of this.off) if (c.isValid()) c.setEnabled(true); this.off.clear(); }
}
