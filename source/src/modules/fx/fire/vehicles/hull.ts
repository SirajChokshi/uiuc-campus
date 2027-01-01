import type { Vehicle } from '../../../vehicles/api.ts';
import type { Model, Part } from '../../../vehicles/model.ts';
import { shapeOfPane } from '../../../vehicles/broken-glass.ts';
import { authoredOf } from '../../../vehicles/wreck/authored/index.ts';
import { readAnchors } from '../../anchors.ts';
import { engineEnd } from './end.ts';

export interface Pane { x: number; y: number; z: number; width: number; height: number; slope: number; nx: number; nz: number; win: number }
export interface Wheel { x: number; y: number; z: number; r: number }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const NONE = -1e3, STRIP = 0.05;

export class Hull {
  readonly hw: number; readonly hl: number; readonly h: number;
  readonly nx: number; readonly ny: number; readonly nz: number;
  readonly top: Float32Array; readonly under: Float32Array;
  readonly left: Float32Array; readonly right: Float32Array;
  readonly front: Float32Array; readonly back: Float32Array;
  readonly glazed: Uint8Array;
  readonly ends = [[1e3, 1e3, 1e3, -1e3, -1e3, -1e3], [1e3, 1e3, 1e3, -1e3, -1e3, -1e3]];
  readonly strips = [new Float32Array(0), new Float32Array(0)];
  panes: Pane[] = [];
  wheels: Wheel[] = [];
  coarse = false;
  cowl = 0; brow = 0; tail = 0; deck = 0;
  belt = 0; roof = 0; sill = 0;
  nose = 0; stern = 0;
  hood: { half: number; lip: number; cowl: number } | null = null;

  constructor(w: number, h: number, l: number) {
    this.hw = w / 2 + 0.15; this.hl = l / 2 + 0.15; this.h = h + 0.4;
    this.nx = w < 1 ? 12 : 20; this.ny = 24; this.nz = Math.round(clamp(l * 10, 36, 90));
    this.top = new Float32Array(this.nx * this.nz).fill(NONE);
    this.under = new Float32Array(this.nx * this.nz).fill(-NONE);
    this.left = new Float32Array(this.ny * this.nz).fill(-NONE);
    this.right = new Float32Array(this.ny * this.nz).fill(NONE);
    this.front = new Float32Array(this.nx * this.ny).fill(-NONE);
    this.back = new Float32Array(this.nx * this.ny).fill(NONE);
    this.glazed = new Uint8Array(this.ny * this.nz);
    const n = Math.ceil((2 * this.hl) / STRIP);
    this.strips[0] = new Float32Array(n * 2); this.strips[1] = new Float32Array(n * 2);
    for (const s of this.strips) for (let i = 0; i < n; i++) { s[i * 2] = 1e3; s[i * 2 + 1] = -1e3; }
  }

  private ix(x: number) { return clamp(Math.floor(((x + this.hw) / (2 * this.hw)) * this.nx), 0, this.nx - 1); }
  private iy(y: number) { return clamp(Math.floor((y / this.h) * this.ny), 0, this.ny - 1); }
  private iz(z: number) { return clamp(Math.floor(((z + this.hl) / (2 * this.hl)) * this.nz), 0, this.nz - 1); }

  over(x: number, z: number) { return this.read(this.top, this.nx, this.nz, ((x + this.hw) / (2 * this.hw)) * this.nx, ((z + this.hl) / (2 * this.hl)) * this.nz, NONE); }
  below(x: number, z: number) { return this.read(this.under, this.nx, this.nz, ((x + this.hw) / (2 * this.hw)) * this.nx, ((z + this.hl) / (2 * this.hl)) * this.nz, -NONE); }
  side(s: number, y: number, z: number) {
    return this.read(s < 0 ? this.left : this.right, this.ny, this.nz, (y / this.h) * this.ny, ((z + this.hl) / (2 * this.hl)) * this.nz, s < 0 ? -NONE : NONE);
  }
  end(s: number, x: number, y: number) {
    return this.read(s < 0 ? this.front : this.back, this.nx, this.ny, ((x + this.hw) / (2 * this.hw)) * this.nx, (y / this.h) * this.ny, s < 0 ? -NONE : NONE);
  }

  private read(m: Float32Array, w: number, h: number, u: number, v: number, none: number) {
    const a = clamp(Math.floor(u), 0, w - 1), b = clamp(Math.floor(v), 0, h - 1), c = m[b * w + a];
    if (c === none) {
      let best = NaN, d = 9;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const x = a + i, y = b + j;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const k = m[y * w + x];
        if (k !== none && i * i + j * j < d) { d = i * i + j * j; best = k; }
      }
      return best;
    }
    const fu = u - 0.5, fv = v - 0.5, i0 = Math.floor(fu), j0 = Math.floor(fv);
    let sum = 0, wt = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const x = i0 + i, y = j0 + j;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = m[y * w + x];
      if (k === none || Math.abs(k - c) > 0.15) continue;
      const q = (1 - Math.abs(fu - x)) * (1 - Math.abs(fv - y)) + 1e-3;
      sum += k * q; wt += q;
    }
    return wt > 0 ? sum / wt : c;
  }

  put(x: number, y: number, z: number) {
    if (Math.abs(x) > this.hw || Math.abs(z) > this.hl || y < -0.05 || y > this.h) return;
    const i = this.ix(x), j = this.iy(y), k = this.iz(z), t = k * this.nx + i, s = k * this.ny + j, e = j * this.nx + i;
    if (y > this.top[t]) this.top[t] = y;
    if (y < this.under[t]) this.under[t] = y;
    if (x < this.left[s]) { if (this.left[s] - x > 0.08) this.glazed[s] &= 2; this.left[s] = x; }
    if (x > this.right[s]) { if (x - this.right[s] > 0.08) this.glazed[s] &= 1; this.right[s] = x; }
    if (z < this.front[e]) this.front[e] = z;
    if (z > this.back[e]) this.back[e] = z;
  }

  private only = false;

  tri(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, glass: boolean, only = false, ends = true) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx;
    const qx = Math.abs(mx), qy = Math.abs(my), qz = Math.abs(mz);
    const side = qx > qy * 0.8 && qx > qz;
    if (glass && !side) this.screen(ax, ay, az, bx, by, bz, cx, cy, cz);
    if (glass && side) this.strip(ax, ay, az, by, bz, cy, cz);
    if (only && !side) return;
    this.only = only;
    if (ends && !only) { this.put(ax, ay, az); this.put(bx, by, bz); this.put(cx, cy, cz); }
    const kx = this.nx / (2 * this.hw), ky = this.ny / this.h, kz = this.nz / (2 * this.hl);
    const glaze = glass && side;
    if (!ends && Math.abs(ux * kx) + Math.abs(uy * ky) + Math.abs(uz * kz) < 0.7 && Math.abs(vx * kx) + Math.abs(vy * ky) + Math.abs(vz * kz) < 0.7) { if (glaze) this.glaze(ax, ay, az); return; }
    if (!only && qy > 1e-7) this.scan(0, (ax + this.hw) * kx, (az + this.hl) * kz, ay, ux * kx, uz * kz, uy, vx * kx, vz * kz, vy, false);
    if (qx > 1e-7) this.scan(1, ay * ky, (az + this.hl) * kz, ax, uy * ky, uz * kz, ux, vy * ky, vz * kz, vx, glaze);
    if (!only && qz > 1e-7) this.scan(2, (ax + this.hw) * kx, ay * ky, az, ux * kx, uy * ky, uz, vx * kx, vy * ky, vz, false);
    if (glaze) { this.glaze(ax, ay, az); this.glaze(bx, by, bz); this.glaze(cx, cy, cz); }
  }

  private scan(view: number, a: number, b: number, d: number, ua: number, ub: number, ud: number, va: number, vb: number, vd: number, glaze: boolean) {
    const w = view === 1 ? this.ny : this.nx, h = view === 2 ? this.ny : this.nz;
    const i0 = Math.max(0, Math.ceil(a + Math.min(0, ua, va) - 0.5)), i1 = Math.min(w - 1, Math.floor(a + Math.max(0, ua, va) - 0.5));
    const j0 = Math.max(0, Math.ceil(b + Math.min(0, ub, vb) - 0.5)), j1 = Math.min(h - 1, Math.floor(b + Math.max(0, ub, vb) - 0.5));
    if (i0 > i1 || j0 > j1) return;
    const inv = 1 / (ua * vb - ub * va), only = this.only;
    for (let j = j0; j <= j1; j++) {
      const q = j + 0.5 - b;
      for (let i = i0; i <= i1; i++) {
        const p = i + 0.5 - a, s = (p * vb - q * va) * inv;
        if (s < 0) continue;
        const t = (q * ua - p * ub) * inv;
        if (t < 0 || s + t > 1) continue;
        const k = j * w + i, v = d + ud * s + vd * t;
        if (view === 0) {
          if (v > this.top[k]) this.top[k] = v;
          if (v < this.under[k]) this.under[k] = v;
        } else if (view === 1) {
          if (!only) {
            if (v < this.left[k]) { if (this.left[k] - v > 0.08) this.glazed[k] &= 2; this.left[k] = v; }
            if (v > this.right[k]) { if (v - this.right[k] > 0.08) this.glazed[k] &= 1; this.right[k] = v; }
          }
          if (glaze) {
            if (v < 0 && v - this.left[k] < 0.08) this.glazed[k] |= 1;
            else if (v > 0 && this.right[k] - v < 0.08) this.glazed[k] |= 2;
          }
        } else {
          if (v < this.front[k]) this.front[k] = v;
          if (v > this.back[k]) this.back[k] = v;
        }
      }
    }
  }

  private strip(ax: number, ay: number, az: number, by: number, bz: number, cy: number, cz: number) {
    const s = this.strips[ax < 0 ? 0 : 1], lo = Math.min(ay, by, cy), hi = Math.max(ay, by, cy);
    const i0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) + this.hl) / STRIP)), i1 = Math.min(s.length / 2 - 1, Math.floor((Math.max(az, bz, cz) + this.hl) / STRIP));
    for (let i = i0; i <= i1; i++) { if (lo < s[i * 2]) s[i * 2] = lo; if (hi > s[i * 2 + 1]) s[i * 2 + 1] = hi; }
  }

  windows(s: number): Pane[] {
    const S = this.strips[s < 0 ? 0 : 1], n = S.length / 2, out: Pane[] = [];
    const has = (i: number) => i < n && S[i * 2 + 1] - S[i * 2] > 0.3;
    for (let i = 0; i < n; i++) {
      if (!has(i)) continue;
      let j = i, lo = 1e3, hi = -1e3;
      for (; has(j); j++) { lo = Math.min(lo, S[j * 2]); hi = Math.max(hi, S[j * 2 + 1]); }
      const z0 = i * STRIP - this.hl, l = (j - i) * STRIP, m = Math.max(1, Math.round(l / 1.4));
      if (l > 0.4) for (let q = 0; q < m; q++) {
        const z = z0 + (l * (q + 0.5)) / m, y = (lo + hi) / 2, x = this.side(s, y, z);
        out.push({ x: Number.isFinite(x) ? x : s * (this.hw - 0.15), y, z, width: l / m, height: hi - lo, slope: 0, nx: s, nz: 0, win: s < 0 ? 4 : 5 });
      }
      i = j;
    }
    return out;
  }

  private screen(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
    const z = (az + bz + cz) / 3;
    if (Math.abs(z) < this.hl * 0.6) return;
    const e = this.ends[z < 0 ? 0 : 1];
    e[0] = Math.min(e[0], ax, bx, cx); e[1] = Math.min(e[1], ay, by, cy); e[2] = Math.min(e[2], az, bz, cz);
    e[3] = Math.max(e[3], ax, bx, cx); e[4] = Math.max(e[4], ay, by, cy); e[5] = Math.max(e[5], az, bz, cz);
  }

  private glaze(x: number, y: number, z: number) {
    if (Math.abs(z) > this.hl || y < 0 || y > this.h) return;
    const s = this.iz(z) * this.ny + this.iy(y);
    if (x < 0 && x - this.left[s] < 0.08) this.glazed[s] |= 1;
    else if (x > 0 && this.right[s] - x < 0.08) this.glazed[s] |= 2;
  }

  private keeps(b: ArrayLike<number>, o: number, a: number) {
    const rig = b[o + 18] % 8;
    return rig !== 1 && rig !== 2 && Math.abs(b[a]) <= this.hw - 0.1;
  }

  fill(parts: readonly Part[], only = false) {
    let n = 0;
    for (const p of parts) {
      if (only && !p.glass) continue;
      const a = p.geo?.attributes?.position as { array: ArrayLike<number>; data?: { stride: number }; offset?: number } | undefined, I = p.geo?.index?.array;
      if (!a || !I) continue;
      const b = a.array, st = a.data?.stride ?? 3, off = a.offset ?? 0;
      if (!b || !b.length) continue;
      if (!only) for (let A = off; A + 2 < b.length; A += st) if (st !== 19 || this.keeps(b, A - off, A)) this.put(b[A], b[A + 1], b[A + 2]);
      for (let i = 0; i + 2 < I.length; i += 3) {
        const A = I[i] * st + off, B = I[i + 1] * st + off, C = I[i + 2] * st + off;
        let glass = !!p.glass;
        if (st === 19) {
          if (!this.keeps(b, A - off, A)) continue;
          if (!glass && !p.skin) glass = b[A + 9] < 0.07 && b[A + 11] > 0.9 && b[A + 11] < 1.5 && b[A + 12] < 0.5 && b[A + 6] + b[A + 7] + b[A + 8] < 0.08;
        }
        this.tri(b[A], b[A + 1], b[A + 2], b[B], b[B + 1], b[B + 2], b[C], b[C + 1], b[C + 2], glass, only, false);
        n++;
      }
    }
    return n > 20;
  }

  bounds() {
    let z0 = 1e3, z1 = -1e3, roof = 0;
    const mids: number[] = [];
    for (let k = 0; k < this.nz; k++) {
      let most = NONE;
      for (let i = 0; i < this.nx; i++) most = Math.max(most, this.top[k * this.nx + i]);
      if (most === NONE) continue;
      const z = -this.hl + ((k + 0.5) / this.nz) * 2 * this.hl;
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      mids.push(most);
    }
    mids.sort((a, b) => a - b);
    roof = mids[Math.floor(mids.length * 0.85)] ?? 0;
    this.nose = z0; this.stern = z1; this.roof = roof;
  }

  sideGlass(s: number, z0: number, z1: number, win: number): Pane | null {
    const bit = s < 0 ? 1 : 2;
    let y0 = 1e3, y1 = -1e3, a = 1e3, b = -1e3, x = 0, n = 0;
    for (let k = this.iz(z0); k <= this.iz(z1); k++) for (let j = 0; j < this.ny; j++) {
      const i = k * this.ny + j;
      if (!(this.glazed[i] & bit)) continue;
      const y = ((j + 0.5) / this.ny) * this.h, z = -this.hl + ((k + 0.5) / this.nz) * 2 * this.hl;
      y0 = Math.min(y0, y); y1 = Math.max(y1, y); a = Math.min(a, z); b = Math.max(b, z);
      x += s < 0 ? this.left[i] : this.right[i]; n++;
    }
    if (n < 3) return null;
    return { x: x / n, y: (y0 + y1) / 2, z: (a + b) / 2, width: Math.max(0.2, b - a), height: Math.max(0.2, y1 - y0 + 0.05), slope: 0, nx: s, nz: 0, win };
  }
}

const kept = new WeakMap<object, Hull>();

function endPane(v: Vehicle, name: 'front' | 'rear', win: number): Pane | null {
  let p: ReturnType<NonNullable<Vehicle['glassPane']>> | undefined;
  try {
    const m = (v as Vehicle & { model?: Model }).model;
    p = v.glassPane ? v.glassPane(name) : m ? shapeOfPane({ model: m, spec: m.spec, health: 1 }, name) : null;
  } catch { p = null; }
  if (!p?.corners?.length) return null;
  let x0 = 1e3, x1 = -1e3, y0 = 1e3, y1 = -1e3, z0 = 1e3, z1 = -1e3;
  for (const c of p.corners) { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); z0 = Math.min(z0, c[2]); z1 = Math.max(z1, c[2]); }
  if (!Number.isFinite(x0 + y0 + z0) || y1 - y0 < 0.1) return null;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, width: x1 - x0, height: y1 - y0, slope: z1 - z0, nx: 0, nz: name === 'front' ? -1 : 1, win };
}

function doorPane(v: Vehicle, s: number, win: number): Pane | null {
  let p: ReturnType<NonNullable<Vehicle['glassPane']>> | undefined;
  try {
    const m = (v as Vehicle & { model?: Model }).model, name = s < 0 ? 'left' : 'right';
    p = v.glassPane ? v.glassPane(name) : m ? shapeOfPane({ model: m, spec: m.spec, health: 1 }, name) : null;
  } catch { p = null; }
  if (!p?.corners?.length) return null;
  let x = 0, y0 = 1e3, y1 = -1e3, z0 = 1e3, z1 = -1e3;
  for (const c of p.corners) { x += c[0] / p.corners.length; y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); z0 = Math.min(z0, c[2]); z1 = Math.max(z1, c[2]); }
  if (!Number.isFinite(x + y0 + z0) || y1 - y0 < 0.1) return null;
  return { x, y: (y0 + y1) / 2, z: (z0 + z1) / 2, width: z1 - z0, height: y1 - y0, slope: 0, nx: s, nz: 0, win };
}

function guess(H: Hull, v: Vehicle) {
  const { x: w, y: h, z: l } = v.size, seat = v.seat?.z ?? 0, hw = w / 2, hl = l / 2;
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, g = false) => {
    const q = (a: number[], b: number[], c: number[], d: number[]) => { H.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], g); H.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], g); };
    q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
    q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]);
    q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
    q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  };
  const long = v.kind === 'bus' || v.kind === 'van', cowl = long && (v.kind === 'van' || engineEnd(v) > 0) ? -hl + 0.3 : clamp(seat - 0.95, -hl + 0.2, 0), deck = long ? hl - 0.1 : clamp(seat + 1.3, cowl + 0.6, hl - 0.1);
  const belt = long ? Math.min(1.3, h * 0.45) : h * 0.64;
  box(-hw, hw, 0.2, belt, -hl, hl);
  box(-hw * 0.85, hw * 0.85, belt, h, cowl + 0.2, deck - 0.1, true);
  box(-hw * 0.8, hw * 0.8, h - 0.02, h, cowl + 0.3, deck - 0.2);
}

const guessed = new WeakMap<object, Hull>(), unread = new WeakSet<object>();

const levels = new WeakMap<Model, Part[]>();
function level(m: Model) {
  const mid = m.lods?.[1] ?? m.lods?.[0];
  if (!mid || m.lods[0] !== mid || !m.lods[2]) return mid;
  let l = levels.get(m);
  if (!l) {
    let n = 0;
    for (const p of mid) n += p.geo?.index?.count ?? 0;
    levels.set(m, (l = n > 60000 ? m.lods[2] : mid));
  }
  return l;
}

export function rehearseHull() {
  const H = new Hull(1.9, 1.5, 4.6);
  for (let i = 0; i < 400; i++) {
    const a = (i * 0.37) % 1, b = (i * 0.61) % 1, x = a * 1.6 - 0.8, y = b * 1.2, z = ((i * 0.13) % 1) * 4 - 2, d = 0.03 + (i % 7) * 0.04;
    H.put(x, y, z);
    H.tri(x, y, z, x + d, y + d * a, z, x + d * b, y + d, z + d, i % 5 === 0, false, false);
  }
  H.bounds();
  H.sideGlass(1, -1, 1, 3);
}

export function hullReady(v: Vehicle) {
  const m = (v as Vehicle & { model?: Model }).model, parts = m ? level(m) : undefined;
  return parts ? kept.has(parts) || unread.has(parts) : guessed.has(v);
}

export function hullOf(v: Vehicle): Hull {
  const m = (v as Vehicle & { model?: Model }).model;
  const parts = m ? level(m) : undefined;
  const had = parts && kept.get(parts);
  if (had && (had.coarse === false || !m?.lods[0]?.some((p) => p.glass))) return had;
  const old = guessed.get(v);
  if (old && (!parts || unread.has(parts))) return old;
  const H = new Hull(v.size.x, v.size.y, v.size.z);
  let ok = false;
  try {
    ok = !!parts && H.fill(parts);
    if (ok && !parts!.some((p) => p.glass) && m?.lods[0]) H.fill(m.lods[0], true);
  } catch { ok = false; }
  H.coarse = ok && !m?.lods[0]?.some((p) => p.glass);
  if (!ok) { guess(H, v); if (parts) unread.add(parts); }
  H.bounds();
  if (m?.wheels?.length) for (const w of m.wheels) H.wheels.push({ x: w.x, y: w.y, z: w.z, r: m.wheelR || w.y });
  else for (const [x, z] of readAnchors(v).wheels) H.wheels.push({ x, y: 0.33, z, r: 0.33 });
  H.wheels.sort((a, b) => a.z - b.z);
  cabin(H, v);
  if (ok && m) {
    const b = (authoredOf(parts!) ?? authoredOf(m.lods[0]))?.parts.hood?.bounds;
    if (b && b.max.z - b.min.z > 0.5 && b.max.z < H.brow + 0.3) H.hood = { half: (b.max.x - b.min.x) / 2, lip: b.min.z, cowl: b.max.z };
  }
  if (ok && parts) kept.set(parts, H); else guessed.set(v, H);
  return H;
}

function painted(H: Hull, i: number): Pane | null {
  const e = H.ends[i];
  if (e[4] - e[1] < 0.2) return null;
  return { x: (e[0] + e[3]) / 2, y: (e[1] + e[4]) / 2, z: (e[2] + e[5]) / 2, width: e[3] - e[0], height: e[4] - e[1], slope: e[5] - e[2], nx: 0, nz: i ? 1 : -1, win: i };
}

function cabin(H: Hull, v: Vehicle) {
  const seat = v.seat?.z ?? 0, long = v.kind === 'bus' || v.kind === 'van', hl = v.size.z / 2;
  const heavy = v.kind === 'truck' || v.kind === 'firetruck' || v.kind === 'ambulance';
  const f = endPane(v, 'front', 0) ?? (long || heavy ? painted(H, 0) : null), r = endPane(v, 'rear', 1) ?? (long ? painted(H, 1) : null);
  H.cowl = f ? f.z - f.slope / 2 : long && (v.kind === 'van' || engineEnd(v) > 0) ? H.nose + 0.1 : clamp(seat - 0.95, H.nose + 0.2, hl);
  H.brow = f ? f.z + f.slope / 2 : H.cowl + 0.4;
  H.deck = r ? r.z + r.slope / 2 : long || v.kind === 'truck' || v.kind === 'firetruck' || v.kind === 'ambulance' ? H.stern - 0.05 : clamp(seat + 1.4, H.brow + 0.5, H.stern - 0.05);
  H.tail = r ? r.z - r.slope / 2 : H.deck - 0.2;
  H.belt = f ? f.y - f.height / 2 : H.roof * (v.kind === 'bus' ? 0.42 : 0.64);
  if (f) H.panes.push(f);
  else {
    const head = Math.min(H.roof, H.belt + (v.kind === 'bus' ? 1.3 : 0.9)), y = (H.belt + head) / 2, z = (H.cowl + H.brow) / 2, face = H.end(-1, 0, y);
    H.panes.push({ x: 0, y, z: Number.isFinite(face) && Math.abs(face - z) < 0.8 ? face : z, width: v.size.x * 0.7, height: Math.max(0.25, head - H.belt), slope: 0.2, nx: 0, nz: -1, win: 0 });
  }
  if (r) H.panes.push(r);
  const split = clamp(seat + 0.4, H.brow + 0.3, Math.max(H.brow + 0.3, H.tail));
  const rows = v.kind === 'bus' ? Math.max(2, Math.round((H.tail - H.brow) / 2.2)) : 2;
  for (const s of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const a = rows === 2 ? (i ? split : H.cowl + 0.1) : H.brow + ((H.tail - H.brow) * i) / rows;
      const b = rows === 2 ? (i ? H.deck - 0.05 : split) : H.brow + ((H.tail - H.brow) * (i + 1)) / rows;
      const win = (i ? 4 : 2) + (s > 0 ? 1 : 0);
      const p = H.sideGlass(s, a, b, win) ?? (i === 0 ? doorPane(v, s, win) : null);
      if (p) { p.width = Math.min(p.width, 1.8); H.panes.push(p); }
      else if (i === 0 || v.kind === 'bus' || (v.kind !== 'van' && v.kind !== 'pickup' && b - a > 0.4 && v.size.z < 7)) {
        const bus = v.kind === 'bus', z = (a + b) / 2, y = H.belt + Math.min(0.6, (H.roof - H.belt) * 0.45), x = H.side(s, y, z);
        H.panes.push({ x: Number.isFinite(x) ? x : s * v.size.x * 0.42, y, z, width: Math.min(bus ? 1.6 : 0.9, b - a), height: bus ? 1 : 0.4, slope: 0, nx: s, nz: 0, win });
      }
    }
  }
  const u = H.below(v.size.x * 0.35, (H.wheels[0].z + H.wheels[H.wheels.length - 1].z) / 2);
  H.sill = Number.isFinite(u) ? clamp(u, 0.12, 0.8) : 0.2;
  if (v.kind === 'bus' || heavy) H.sill = Math.min(H.sill, 0.6);
}
