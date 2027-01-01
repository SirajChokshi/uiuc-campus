import { Kit } from './kit.ts';
import type { Item, Rect } from './site.ts';

export interface Group { box: Rect; items: Item[] }
const boxOf = (l: Item[]): Rect => {
  const b: Rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (const i of l) { b[0] = Math.min(b[0], i.x); b[1] = Math.min(b[1], i.z); b[2] = Math.max(b[2], i.x); b[3] = Math.max(b[3], i.z); }
  return b;
};

export function group(items: Item[], span: number): Group[] {
  if (!items.length) return [];
  const box = boxOf(items), w = box[2] - box[0], d = box[3] - box[1];
  if (Math.max(w, d) <= span || items.length < 2) return [{ box, items }];
  const X = (i: Item) => (w > d ? i.x : i.z), l = [...items].sort((a, b) => X(a) - X(b)), lo = X(l[0]), len = Math.max(w, d);
  let at = 1, best = -Infinity;
  for (let i = 1; i < l.length; i++) {
    const gap = X(l[i]) - X(l[i - 1]), mid = Math.abs((X(l[i]) + X(l[i - 1])) / 2 - lo - len / 2) / len;
    const score = gap - mid * len * 0.5;
    if (score > best) { best = score; at = i; }
  }
  return [...group(l.slice(0, at), span), ...group(l.slice(at), span)];
}

export interface Cover { x: number; z: number; yaw: number; sx: number; sy: number; sz: number }

const PX = 0.5, TILE = 16, SIDE = TILE / PX, BODY = 1.4;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
const SPILL = 24;

interface Tile { mask: Uint8Array; rects: Cover[]; cleared: Cover[] }
const CLEARS = 2;

export class Footing {
  private items = new Map<number, Item[]>();
  private masks = new Map<number, Uint8Array>();
  private drawn = new Set<Item>();
  private tiles = new Map<number, Tile>();
  private height: (x: number, z: number) => number;
  constructor(height: (x: number, z: number) => number) { this.height = height; }

  add(items: Item[]) {
    for (const it of items) {
      if (it.footing === 'wall' || it.cover === false) continue;
      for (let i = Math.floor((it.x - SPILL) / TILE); i <= Math.floor((it.x + SPILL) / TILE); i++) for (let j = Math.floor((it.z - SPILL) / TILE); j <= Math.floor((it.z + SPILL) / TILE); j++) {
        const k = key(i, j), l = this.items.get(k);
        if (l) l.push(it); else this.items.set(k, [it]);
      }
    }
    this.tiles.clear();
  }

  near(x: number, z: number, r: number, cleared = false): Cover[] {
    const out: Cover[] = [];
    if (!this.items.size) return out;
    for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) {
      const t = this.tile(i, j);
      if (t) for (const c of cleared ? t.cleared : t.rects) if (Math.abs(c.x - x) < r + c.sx / 2 && Math.abs(c.z - z) < r + c.sz / 2) out.push(c);
    }
    return out;
  }
  has(x: number, z: number) {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), t = this.tile(i, j);
    return !!t && t.mask[Math.floor((z / TILE - j) * SIDE) * SIDE + Math.floor((x / TILE - i) * SIDE)] > 0;
  }

  private tile(i: number, j: number) {
    const k = key(i, j), list = this.items.get(k);
    if (!list) return undefined;
    let t = this.tiles.get(k);
    if (t) return t;
    for (const it of list) if (!this.drawn.has(it)) { this.drawn.add(it); this.measure(it); }
    const mask = this.masks.get(k) ?? new Uint8Array(SIDE * SIDE);
    t = { mask, rects: rects(mask, i, j, 1), cleared: rects(mask, i, j, CLEARS) };
    this.tiles.set(k, t);
    return t;
  }

  private mark(x: number, z: number) {
    const a = Math.floor(x / PX), b = Math.floor(z / PX), i = Math.floor(a / SIDE), j = Math.floor(b / SIDE), k = key(i, j);
    let m = this.masks.get(k);
    if (!m) this.masks.set(k, (m = new Uint8Array(SIDE * SIDE)));
    m[(b - j * SIDE) * SIDE + a - i * SIDE] |= this.bit;
  }

  private bit = 1;
  private measure(it: Item) {
    this.bit = it.cover ? 1 | CLEARS : 1;
    const k = new Kit(1), lift = it.y - this.height(it.x, it.z);
    if (lift > BODY) return;
    k.begin(it.x, it.y, it.z, it.yaw, it.id);
    try { it.draw(k); } catch { return; }
    const base = it.y - lift;
    for (const [name, b] of k.bufs) {
      if (name === '@decal') continue;
      const P = b.pos;
      for (let t = 0; t + 2 < b.idx.length; t += 3) {
        const A = b.idx[t] * 3, B = b.idx[t + 1] * 3, C = b.idx[t + 2] * 3;
        const lo = Math.min(P[A + 1], P[B + 1], P[C + 1]) - base, hi = Math.max(P[A + 1], P[B + 1], P[C + 1]) - base;
        if (lo > BODY + 4) continue;
        const ax = P[A], az = P[A + 2], ux = P[B] - ax, uz = P[B + 2] - az, vx = P[C] - ax, vz = P[C + 2] - az, den = ux * vz - uz * vx;
        const far = this.height(ax + (ux + vx) / 3, az + (uz + vz) / 3) - base;
        if (lo - far > BODY || hi - far < -1) continue;
        const x0 = Math.floor(Math.min(ax, ax + ux, ax + vx) / PX), x1 = Math.floor(Math.max(ax, ax + ux, ax + vx) / PX);
        const z0 = Math.floor(Math.min(az, az + uz, az + vz) / PX), z1 = Math.floor(Math.max(az, az + uz, az + vz) / PX);
        if ((x1 - x0 + 1) * (z1 - z0 + 1) > 40000) continue;
        if (Math.abs(den) > 1e-4) for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
          const dx = (i + 0.5) * PX - ax, dz = (j + 0.5) * PX - az, s = (dx * vz - dz * vx) / den, q = (ux * dz - uz * dx) / den;
          if (s >= 0 && q >= 0 && s + q <= 1) this.mark(ax + dx, az + dz);
        }
        if (hi - far > 0.3 && Math.abs(den) < 0.2) { const l1 = Math.hypot(ux, uz), l2 = Math.hypot(vx, vz), [ex, ez, L] = l1 > l2 ? [ux, uz, l1] : [vx, vz, l2]; for (let n = 0, N = Math.ceil(L / PX); n <= N; n++) this.mark(ax + (ex * n) / (N || 1), az + (ez * n) / (N || 1)); }
      }
    }
  }
}

function rects(mask: Uint8Array, i: number, j: number, bit: number): Cover[] {
  const out: Cover[] = [], used = new Uint8Array(mask.length), ok = (a: number, b: number) => { const o = b * SIDE + a; return !used[o] && (mask[o] & bit) > 0; };
  for (let b = 0; b < SIDE; b++) for (let a = 0; a < SIDE; a++) {
    if (!ok(a, b)) continue;
    let w = 1, d = 1;
    while (a + w < SIDE && ok(a + w, b)) w++;
    grow: for (; b + d < SIDE; d++) for (let q = 0; q < w; q++) if (!ok(a + q, b + d)) break grow;
    for (let q = 0; q < d; q++) used.fill(1, (b + q) * SIDE + a, (b + q) * SIDE + a + w);
    out.push({ x: i * TILE + (a + w / 2) * PX, z: j * TILE + (b + d / 2) * PX, yaw: 0, sx: w * PX, sy: 0, sz: d * PX });
  }
  return out;
}
