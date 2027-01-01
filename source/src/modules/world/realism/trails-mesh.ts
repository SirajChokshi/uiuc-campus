import type { Bounds, XZ } from '../../../core/data.ts';
import type { Terrain } from '../terrain.ts';
import { bbox, clipHalf, clamp, dist, miters } from '../util.ts';

export const SURF = ['grass', 'turf', 'court', 'track', 'clay', 'sand', 'asphalt', 'concrete', 'trail', 'gravel', 'wood', 'grime', 'fabric'] as const;
export type SurfId = (typeof SURF)[number];
export const S = Object.fromEntries(SURF.map((s, i) => [s, i])) as Record<SurfId, number>;

export const F = { paint: 0, galv: 1, alu: 2, wood: 3, vinyl: 4, concrete: 5, plastic: 6, rubber: 7, cloth: 8 } as const;
export const W = { link: 0, net: 1, hex: 2, bars: 3, strand: 4 } as const;
export const K = { paint: 32, chalk: 33, soft: 34, worn: 35, grime: 36, tape: 37 } as const;

export interface Geo {
  pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; aux: Float32Array; idx: Uint32Array;
  tiles?: Float32Array;
}
export const TILE_STRIDE = 8;
const TILE = 48;
export type V3 = number[];

const byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
export const shade = (a: number, k: number) => (byte((a >> 16) * k) << 16) | (byte(((a >> 8) & 255) * k) << 8) | byte((a & 255) * k);

export type P2 = [number, number];

export class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; aux: number[] = []; idx: number[] = [];
  r = 128; g = 128; b = 128; kind = 0;
  a0 = 0; a1 = 0; a2 = 0; a3 = 0;
  floor = NaN;

  set(kind: number, hex: number, a0 = 0, a1 = 0, a2 = 0, a3 = 0) {
    this.kind = kind; this.tint(hex); this.a0 = a0; this.a1 = a1; this.a2 = a2; this.a3 = a3;
    return this;
  }
  tint(hex: number) { this.r = (hex >> 16) & 255; this.g = (hex >> 8) & 255; this.b = hex & 255; return this; }
  fin(kind: number, hex: number, weather = 0.4) { return this.set(kind, hex, 0, 1, weather, 0); }

  get n() { return this.pos.length / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127));
    this.uv.push(u, w);
    this.col.push(this.r, this.g, this.b, this.kind);
    this.aux.push(Number.isNaN(this.floor) ? this.a0 : y - this.floor, this.a1, this.a2, this.a3);
    return i;
  }
  tri(a: number, b: number, c: number) {
    const p = this.pos, ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az, vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az;
    const d = (uy * vz - uz * vy) * (this.nor[a * 3] + this.nor[b * 3] + this.nor[c * 3]) + (uz * vx - ux * vz) * (this.nor[a * 3 + 1] + this.nor[b * 3 + 1] + this.nor[c * 3 + 1]) + (ux * vy - uy * vx) * (this.nor[a * 3 + 2] + this.nor[b * 3 + 2] + this.nor[c * 3 + 2]);
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quadI(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  data(far?: Buf | null, size = TILE): Geo | null {
    if (!this.idx.length) return null;
    if (far) return this.pair(far, size);
    return { pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), uv: new Float32Array(this.uv), col: new Uint8Array(this.col), aux: new Float32Array(this.aux), idx: new Uint32Array(this.idx) };
  }
  private pair(far: Buf, size: number): Geo {
    const tiles = new Map<number, { hi: number[]; lo: number[]; b: number[] }>();
    const sort = (buf: Buf, base: number, key: 'hi' | 'lo') => {
      for (let i = 0; i < buf.idx.length; i += 3) {
        const a = buf.idx[i], x = buf.pos[a * 3], y = buf.pos[a * 3 + 1], z = buf.pos[a * 3 + 2], id = Math.floor(x / size) * 65536 + Math.floor(z / size);
        let t = tiles.get(id);
        if (!t) tiles.set(id, (t = { hi: [], lo: [], b: [x, y, z, x, y, z] }));
        for (let k = 0; k < 3; k++) {
          const v = buf.idx[i + k]; t[key].push(v + base);
          for (let c = 0; c < 3; c++) { const q = buf.pos[v * 3 + c]; if (q < t.b[c]) t.b[c] = q; if (q > t.b[c + 3]) t.b[c + 3] = q; }
        }
      }
    };
    sort(this, 0, 'hi'); sort(far, this.n, 'lo');
    const idx = new Uint32Array(this.idx.length + far.idx.length), tab = new Float32Array(tiles.size * TILE_STRIDE);
    let o = 0, r = 0;
    for (const t of tiles.values()) {
      const a = o; idx.set(t.hi, o); o += t.hi.length; idx.set(t.lo, o);
      tab.set([a, t.hi.length, o, t.lo.length, (t.b[0] + t.b[3]) / 2, (t.b[1] + t.b[4]) / 2, (t.b[2] + t.b[5]) / 2, Math.hypot(t.b[3] - t.b[0], t.b[4] - t.b[1], t.b[5] - t.b[2]) / 2], r);
      o += t.lo.length; r += TILE_STRIDE;
    }
    const cat = <A extends Float32Array | Int8Array | Uint8Array>(C: new (n: number) => A, k: 'pos' | 'nor' | 'uv' | 'col' | 'aux') => {
      const out = new C(this[k].length + far[k].length); (out as A).set(this[k]); (out as A).set(far[k], this[k].length); return out;
    };
    return { pos: cat(Float32Array, 'pos'), nor: cat(Int8Array, 'nor'), uv: cat(Float32Array, 'uv'), col: cat(Uint8Array, 'col'), aux: cat(Float32Array, 'aux'), idx, tiles: tab };
  }
  tag(from: number, t: number) { for (let i = from; i < this.n; i++) this.aux[i * 4 + 3] = t; }
  append(o: Buf) {
    const base = this.n;
    for (const k of ['pos', 'nor', 'uv', 'col', 'aux'] as const) { const s = o[k], d = this[k]; for (let i = 0; i < s.length; i++) d.push(s[i]); }
    for (let i = 0; i < o.idx.length; i++) this.idx.push(o.idx[i] + base);
  }
}

const clipTo = (p: number[][], b: Bounds) => {
  let inside = true;
  for (const q of p) if (q[0] < b.minX || q[0] > b.maxX || q[1] < b.minZ || q[1] > b.maxZ) { inside = false; break; }
  return inside ? p : clipHalf(clipHalf(clipHalf(clipHalf(p, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);
};

interface Fill { p: number[][]; b: Bounds; kind: number; col: number[]; level: number }

function cutOut(p: number[][], c: number[][]): number[][][] {
  let rest = p;
  const out: number[][][] = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, k = nx * a[0] + nz * a[1];
    const piece = clipHalf(rest, -nx, -nz, -k);
    if (piece.length >= 3 && Math.abs(ringArea(piece)) > 1e-5) out.push(piece);
    rest = clipHalf(rest, nx, nz, k);
    if (rest.length < 3 || Math.abs(ringArea(rest)) < 1e-4) return [p];
  }
  return out;
}
function ringArea(r: number[][]) {
  let a = 0;
  const [x, z] = r[0];
  for (let i = 1; i < r.length - 1; i++) a += (r[i][0] - x) * (r[i + 1][1] - z) - (r[i + 1][0] - x) * (r[i][1] - z);
  return a / 2;
}

export class Drape {
  buf: Buf; t: Terrain; clip: Bounds | null = null; lift = 0.02;
  coarse = 0;
  muted = false;
  private fills: Fill[] | null = null;
  private hard: Drape | null = null;
  private fillWear = 0;
  uvOf: (x: number, z: number) => [number, number] = (x, z) => [x, z];
  constructor(buf: Buf, t: Terrain) { this.buf = buf; this.t = t; }

  row(p: XZ, a0 = this.buf.a0, a1 = this.buf.a1, a2 = this.buf.a2, a3 = this.buf.a3) {
    const [u, v] = this.uvOf(p[0], p[1]);
    return [p[0], p[1], u, v, a0, a1, a2, a3];
  }
  collect(to: Drape | null, depth = 0, wear = 0) {
    this.fills = to && !this.muted ? [] : null; this.hard = to; this.fillWear = wear;
    if (to) to.depth = depth;
  }
  flush() {
    const F = this.fills, g = this.hard;
    this.fills = null;
    if (!F || !g) return;
    for (const f of F) {
      let parts: number[][][] = [f.p];
      for (const c of F) {
        if (c.level <= f.level || c.b.minX > f.b.maxX || c.b.maxX < f.b.minX || c.b.minZ > f.b.maxZ || c.b.maxZ < f.b.minZ) continue;
        parts = parts.flatMap((q) => cutOut(q, c.p));
        if (!parts.length) break;
      }
      const b = g.buf; b.kind = f.kind; [b.r, b.g, b.b] = f.col;
      const keep = g.clip; g.clip = null;
      for (const q of parts) g.poly(q.map((r) => [r[0], r[1], r[2], r[3], 0, 0, 0, this.fillWear]), this.lift - 0.003);
      g.clip = keep;
    }
  }
  poly(rows: number[][], lift = this.lift) {
    if (this.muted) return;
    const p = this.clip ? clipTo(rows, this.clip) : rows;
    if (p.length < 3) return;
    const v = this.buf;
    if (this.fills && v.kind < K.paint && p.every((r) => r[7] >= 0.999)) {
      const last = this.fills[this.fills.length - 1], same = last && last.kind === v.kind && last.col[0] === v.r && last.col[1] === v.g && last.col[2] === v.b;
      this.fills.push({ p: ringArea(p) < 0 ? [...p].reverse() : p, b: bbox(p as XZ[]), kind: v.kind, col: [v.r, v.g, v.b], level: !last ? 0 : last.level + (same ? 0 : 1) });
      return;
    }
    const t = this.t;
    if (t.flat) return this.fan(p, lift);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < z0) z0 = q[1]; if (q[1] > z1) z1 = q[1]; }
    const s = t.cell * Math.max(1, this.coarse);
    const i0 = Math.floor((x0 - t.x0) / s), i1 = Math.floor((x1 - t.x0 - 1e-6) / s), j0 = Math.floor((z0 - t.z0) / s), j1 = Math.floor((z1 - t.z0 - 1e-6) / s);
    if ((i1 - i0) * (j1 - j0) > 40000) return this.fan(p, lift);
    for (let i = i0; i <= i1; i++) {
      const cx = t.x0 + i * s;
      let col = p;
      if (i > i0) col = clipHalf(col, 1, 0, cx);
      if (i < i1) col = clipHalf(col, -1, 0, -(cx + s));
      if (col.length < 3) continue;
      for (let j = j0; j <= j1; j++) {
        const cz = t.z0 + j * s;
        let q = col;
        if (j > j0) q = clipHalf(q, 0, 1, cz);
        if (j < j1) q = clipHalf(q, 0, -1, -(cz + s));
        if (q.length < 3) continue;
        const d = cx + cz + s;
        let lo = false, hi = false;
        for (const v of q) { const e = v[0] + v[1] - d; if (e < -1e-6) lo = true; if (e > 1e-6) hi = true; }
        if (lo && hi) { this.fan(clipHalf(q, -1, -1, -d), lift, cx, cz); this.fan(clipHalf(q, 1, 1, d), lift, cx, cz, 1); } else this.fan(q, lift, cx, cz, hi ? 1 : 0);
      }
    }
  }
  height(x: number, z: number) {
    const t = this.t, s = t.cell * this.coarse;
    if (!s || t.flat) return t.at(x, z);
    const cx = t.x0 + Math.floor((x - t.x0) / s) * s, cz = t.z0 + Math.floor((z - t.z0) / s) * s;
    const x1 = Math.min(cx + s, t.x1), z1 = Math.min(cz + s, t.z1), u = (x - cx) / s, w = (z - cz) / s, h1 = t.at(x1, cz), h2 = t.at(cx, z1);
    if (u + w > 1) { const h0 = t.at(x1, z1); return h0 + (h2 - h0) * (1 - u) + (h1 - h0) * (1 - w); }
    const h0 = t.at(cx, cz);
    return h0 + (h1 - h0) * u + (h2 - h0) * w;
  }
  raised(p: XZ, up: number, n: V3, value: number) {
    const [u, v] = this.uvOf(p[0], p[1]), b = this.buf, i = b.v(p[0], this.height(p[0], p[1]) + up, p[1], n[0], n[1], n[2], u, v);
    b.aux.fill(0, i * 4, i * 4 + 3); b.aux[i * 4 + 3] = this.depth * 4 + 1 + value;
    return i;
  }
  strokeAbove(a: XZ, b: XZ, w: number, up: number) {
    const l = dist(a, b), hx = (-(b[1] - a[1]) / l) * (w / 2), hz = ((b[0] - a[0]) / l) * (w / 2);
    const v = (p: XZ, s: number) => {
      const i = this.raised([p[0] + hx * s, p[1] + hz * s], up, UP, 1), q = this.buf.aux;
      q[i * 4] = hx; q[i * 4 + 1] = hz; q[i * 4 + 2] = s;
      return i;
    };
    this.buf.quadI(v(a, -1), v(a, 1), v(b, 1), v(b, -1));
  }
  private fan(p: number[][], lift: number, cx = 0, cz = 0, hi = 0) {
    if (p.length < 3) return;
    const b = this.buf, i0 = b.n, t = this.t, code = this.depth * 4 + 1, s = t.cell * this.coarse;
    let h0 = 0, h1 = 0, h2 = 0;
    if (s) {
      const x1 = Math.min(cx + s, t.x1), z1 = Math.min(cz + s, t.z1);
      h0 = hi ? t.at(x1, z1) : t.at(cx, cz); h1 = t.at(x1, cz); h2 = t.at(cx, z1);
    }
    for (const q of p) {
      const n = t.flat ? UP : t.normal(q[0], q[1]);
      let y = t.at(q[0], q[1]);
      if (s) { const u = (q[0] - cx) / s, w = (q[1] - cz) / s; y = hi ? h0 + (h2 - h0) * (1 - u) + (h1 - h0) * (1 - w) : h0 + (h1 - h0) * u + (h2 - h0) * w; }
      const i = b.v(q[0], y + lift, q[1], n[0], n[1], n[2], q[2], q[3]);
      b.aux[i * 4] = q[4]; b.aux[i * 4 + 1] = q[5]; b.aux[i * 4 + 2] = q[6]; b.aux[i * 4 + 3] = code + q[7];
    }
    for (let i = 1; i < p.length - 1; i++) {
      const A = p[0], B = p[i], C = p[i + 1], cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(cr) < 1e-6) continue;
      if (cr < 0) b.idx.push(i0, i0 + i, i0 + i + 1); else b.idx.push(i0, i0 + i + 1, i0 + i);
    }
  }
  depth = 18;
}
const UP = [0, 1, 0];

export function stroke(d: Drape, pts: XZ[], w: number, alpha = 1, closed = false, step = 12) {
  if (pts.length < 2 || d.muted) return;
  const c = d.clip;
  if (c) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    if (x1 < c.minX - 1 || x0 > c.maxX + 1 || z1 < c.minZ - 1 || z0 > c.maxZ + 1) return;
  }
  const path: XZ[] = [pts[0]], all = closed ? [...pts, pts[0]] : pts;
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i], l = dist(a, b);
    if (l < 1e-4) continue;
    const n = Math.ceil(l / step);
    for (let k = 1; k <= n; k++) path.push(k === n ? b : [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  if (path.length < 2) return;
  let m: XZ[];
  if (closed && path.length > 3) { m = miters([path[path.length - 2], ...path, path[1]], 2); m = m.slice(1, -1); } else m = miters(path, 2);
  const h = w / 2, keep = d.clip;
  d.clip = null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    if (keep) { const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if (mx < keep.minX || mx >= keep.maxX || mz < keep.minZ || mz >= keep.maxZ) continue; }
    const ma = m[i], mb = m[i + 1];
    const R = (p: XZ, q: XZ, s: number) => d.row([p[0] + q[0] * h * s, p[1] + q[1] * h * s], q[0] * h, q[1] * h, s, alpha);
    d.poly([R(a, ma, -1), R(a, ma, 1), R(b, mb, 1), R(b, mb, -1)]);
  }
  d.clip = keep;
}

export function fill(d: Drape, pts: XZ[], alpha = 1) { d.poly(pts.map((p) => d.row(p, d.buf.a0, d.buf.a1, d.buf.a2, alpha))); }



export function blob(d: Drape, at: (u: number, v: number) => XZ, cu: number, cv: number, ru: number, rv: number, alpha: number, core = 0.4, n = 16, wobble = 0) {
  const ring = (k: number, i: number): XZ => {
    const a = (i / n) * Math.PI * 2, w = 1 + wobble * (Math.sin(a * 3 + cu * 1.7) * 0.6 + Math.sin(a * 5 + cv) * 0.4);
    return at(cu + Math.cos(a) * ru * k * w, cv + Math.sin(a) * rv * k * w);
  };
  const I = Array.from({ length: n }, (_, i) => ring(core, i)), O = Array.from({ length: n }, (_, i) => ring(1, i));
  const c = at(cu, cv);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    d.poly([d.row(c, 0, 0, 0, alpha), d.row(I[i], 0, 0, 0, alpha), d.row(I[j], 0, 0, 0, alpha)]);
    d.poly([d.row(I[i], 0, 0, 0, alpha), d.row(O[i], 0, 0, 0, 0), d.row(O[j], 0, 0, 0, 0), d.row(I[j], 0, 0, 0, alpha)]);
  }
}

const SEGS: Record<string, [number, number, number, number]> = {
  a: [0, 0.84, 1, 1], b: [0.76, 0.5, 1, 1], c: [0.76, 0, 1, 0.5], d: [0, 0, 1, 0.16], e: [0, 0, 0.24, 0.5], f: [0, 0.5, 0.24, 1], g: [0, 0.42, 1, 0.58], h: [0.38, 0, 0.62, 1],
};
const DIGITS = ['abcdef', 'h', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
export function numerals(d: Drape, text: string, w: number, h: number, at: (x: number, y: number) => XZ, alpha = 1) {
  const gap = w * 0.45, total = text.length * w + (text.length - 1) * gap;
  [...text].forEach((ch, i) => {
    const x = -total / 2 + i * (w + gap);
    for (const s of DIGITS[+ch] ?? '') {
      const [a, b, c, e] = SEGS[s];
      const a0 = text.length && s === 'g' && /[ef]/.test(DIGITS[+ch]) ? 0.24 : a, c0 = s === 'g' && /[bc]/.test(DIGITS[+ch]) ? 0.76 : c;
      const b0 = s !== 'a' && s !== 'd' && s !== 'g' && b === 0 && s !== 'h' && /d/.test(DIGITS[+ch]) ? 0.16 : b, e0 = s !== 'a' && s !== 'd' && s !== 'g' && e === 1 && s !== 'h' && /a/.test(DIGITS[+ch]) ? 0.84 : e;
      fill(d, [at(x + a0 * w, b0 * h), at(x + c0 * w, b0 * h), at(x + c0 * w, e0 * h), at(x + a0 * w, e0 * h)], alpha);
    }
  });
}

export function hideTagged(g: Pick<Geo, 'idx' | 'aux'>, out: Uint32Array, base: number, t: number) {
  for (let i = 0; i < g.idx.length; i += 3) {
    const off = t > 0 && g.aux[g.idx[i] * 4 + 3] === t;
    for (let k = 0; k < 3; k++) out[i + k] = g.idx[off ? i : i + k] + base;
  }
}


const sub = (a: V3, b: V3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: V3, d: V3, k: number) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
export const mix3 = (a: V3, b: V3, t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function bend(pts: V3[], r: number, n = 4): V3[] {
  if (pts.length < 3 || n < 1) return pts;
  const out: V3[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = sub(pts[i - 1], pts[i]), b = sub(pts[i + 1], pts[i]), k = Math.min(r, len(a) * 0.45, len(b) * 0.45);
    const p = along(pts[i], norm(a), k), q = along(pts[i], norm(b), k);
    for (let s = 0; s <= n; s++) { const t = s / n; out.push(mix3(mix3(p, pts[i], t), mix3(pts[i], q, t), t)); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export class Kit {
  s: Buf; w: Buf; lod: number;
  ox = 0; oy = 0; oz = 0; c = 1; sn = 0;
  seed = 0;
  constructor(s: Buf, w: Buf, lod: number) { this.s = s; this.w = w; this.lod = lod; }
  frame(x: number, y: number, z: number, yaw: number) { this.ox = x; this.oy = y; this.oz = z; this.c = Math.cos(yaw); this.sn = Math.sin(yaw); this.s.floor = y; this.seed = (x * 0.37 + z * 0.71) % 5; return this; }
  P(x: number, y: number, z: number): V3 { return [this.ox + x * this.c + z * this.sn, this.oy + y, this.oz - x * this.sn + z * this.c]; }
  D(x: number, y: number, z: number): V3 { return [x * this.c + z * this.sn, y, -x * this.sn + z * this.c]; }
  fin(kind: number, hex: number, weather = 0.4) { this.s.fin(kind, hex, weather); return this; }
  get near() { return this.lod === 0; }
  private seg(n: number) { return this.lod === 0 ? n : Math.max(3, Math.round(n / 2.5)); }
  private V(p: V3, n: V3, u: number, v: number, b = this.s) { const q = this.P(p[0], p[1], p[2]), m = this.D(n[0], n[1], n[2]); return b.v(q[0], q[1], q[2], m[0], m[1], m[2], u, v); }

  face(a: V3, b: V3, c: V3, d: V3, n?: V3, uv?: number[]) {
    let N = n ?? cross(sub(b, a), sub(c, a));
    const l = len(N); if (l < 1e-10) return;
    N = [N[0] / l, N[1] / l, N[2] / l];
    const W_ = len(sub(b, a)), H = len(sub(d, a)), q = uv ?? [this.seed, this.seed, this.seed + W_, this.seed + H];
    this.s.quadI(this.V(a, N, q[0], q[1]), this.V(b, N, q[2], q[1]), this.V(c, N, q[2], q[3]), this.V(d, N, q[0], q[3]));
  }

  tube(pts: V3[], r: number | ((i: number) => number), seg = 10, caps = true) {
    if (pts.length < 2) return;
    const n = this.seg(seg), R = typeof r === 'number' ? () => r * (this.lod && r < 0.05 ? 1.5 : 1) : r, s = this.s;
    if (this.lod > 0 && R(0) < 0.011) return;
    let T = norm(sub(pts[1], pts[0]));
    let U = norm(cross(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    let run = 0, prev = -1;
    for (let i = 0; i < pts.length; i++) {
      const a = i > 0 ? norm(sub(pts[i], pts[i - 1])) : T, b = i < pts.length - 1 ? norm(sub(pts[i + 1], pts[i])) : a;
      T = norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      U = norm(along(U, T, -dot(U, T)));
      const Vv = cross(T, U), rr = R(i), k = 1 / Math.max(0.5, dot(T, a));
      if (i) run += len(sub(pts[i], pts[i - 1]));
      const i0 = s.n;
      for (let j = 0; j <= n; j++) {
        const an = (j / n) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
        const N = [U[0] * ca + Vv[0] * sa, U[1] * ca + Vv[1] * sa, U[2] * ca + Vv[2] * sa];
        this.V(along(pts[i], N, rr * k), N, this.seed + (j / n) * rr * 6.28, run + this.seed);
      }
      if (prev >= 0) for (let j = 0; j < n; j++) s.quadI(prev + j, prev + j + 1, i0 + j + 1, i0 + j);
      if (caps && this.lod === 0 && (i === 0 || i === pts.length - 1)) {
        const N = i ? T : [-T[0], -T[1], -T[2]], c0 = s.n;
        for (let j = 0; j < n; j++) { const o = (i0 + j) * 3; s.v(s.pos[o], s.pos[o + 1], s.pos[o + 2], ...this.D(N[0], N[1], N[2]) as [number, number, number], j * 0.01, 0); }
        for (let j = 1; j < n - 1; j++) s.tri(c0, c0 + j, c0 + j + 1);
      }
      prev = i0;
    }
  }
  rod(a: V3, b: V3, r: number, seg = 10, r1 = r) { this.tube([a, b], r1 === r ? r : (i) => (i ? r1 : r), seg); }
  post(x: number, z: number, y0: number, y1: number, r: number, seg = 10, r1 = r) { this.rod([x, y0, z], [x, y1, z], r, seg, r1); }
  loop(pts: V3[], r: number, seg = 6) { this.tube([...pts, pts[0]], r, seg, false); }
  ring(x: number, y: number, z: number, R: number, r: number, n = 20, seg = 6) {
    const m = this.seg(n); this.loop(Array.from({ length: this.lod ? 8 : m }, (_, i) => { const a = (i / (this.lod ? 8 : m)) * Math.PI * 2; return [x + Math.cos(a) * R, y, z + Math.sin(a) * R]; }), r, seg);
  }

  lathe(x: number, y: number, z: number, prof: P2[], seg = 12) {
    const n = this.seg(seg), s = this.s;
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, h0] = prof[i], [r1, h1] = prof[i + 1], dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh);
      if (l < 1e-6) continue;
      const nr = dh / l, ny = -dr / l, i0 = s.n;
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), N = [ca * nr, ny, sa * nr];
        this.V([x + ca * r0, y + h0, z + sa * r0], N, (j / n) * r0 * 6.28, h0);
        this.V([x + ca * r1, y + h1, z + sa * r1], N, (j / n) * r0 * 6.28, h1);
      }
      for (let j = 0; j < n; j++) { const a = i0 + j * 2; s.quadI(a, a + 2, a + 3, a + 1); }
    }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, ch = 0.012) {
    this.obox([x, y, z], [1, 0, 0], [0, 1, 0], [0, 0, 1], w / 2, h / 2, d / 2, ch);
  }
  beam(a: V3, b: V3, w: number, h: number, ch = 0.008) {
    const ax = sub(b, a), l = len(ax); if (l < 1e-5) return;
    const Z = [ax[0] / l, ax[1] / l, ax[2] / l], X = norm(cross(Math.abs(Z[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], Z)), Y = cross(Z, X);
    this.obox(mix3(a, b, 0.5), X, Y, Z, w / 2, h / 2, l / 2, ch);
  }
  obox(C: V3, X: V3, Y: V3, Z: V3, hx: number, hy: number, hz: number, ch = 0.01) {
    const ax = [X, Y, Z], H = [hx, hy, hz], s = this.s;
    const c = this.lod || Math.min(hx, hy, hz) < 0.015 ? 0 : Math.min(ch, Math.min(hx, hy, hz) * 0.45);
    const at = (p: number[]) => [C[0] + X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2], C[1] + X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2], C[2] + X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]];
    const dir = (p: number[]) => norm([X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2], X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2], X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]]);
    const sign = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 3; i++) {
      let j = (i + 1) % 3, k = (i + 2) % 3;
      if (H[k] > H[j]) [j, k] = [k, j];
      for (const sg of [-1, 1]) {
        const N = [ax[i][0] * sg, ax[i][1] * sg, ax[i][2] * sg], i0 = s.n;
        for (const [u, v] of sign) { const p = [0, 0, 0]; p[i] = sg * H[i]; p[j] = u * (H[j] - c); p[k] = v * (H[k] - c); this.V(at(p), N, p[j] + this.seed, p[k] + this.seed); }
        s.quadI(i0, i0 + 1, i0 + 2, i0 + 3);
      }
    }
    if (c <= 0.0015) return;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, k = (i + 2) % 3;
      for (const [u, v] of sign) {
        const i0 = s.n;
        for (const [e, f] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
          const p = [0, 0, 0], n = [0, 0, 0];
          p[i] = e * (H[i] - c); p[j] = u * (H[j] - (f ? c : 0)); p[k] = v * (H[k] - (f ? 0 : c));
          n[j] = u * (f ? 0.3 : 1); n[k] = v * (f ? 1 : 0.3);
          this.V(at(p), dir(n), p[i] + this.seed, f * c + this.seed);
        }
        s.quadI(i0, i0 + 1, i0 + 2, i0 + 3);
      }
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const e of [-1, 1]) {
      const g = [a, b, e], i0 = s.n;
      for (let i = 0; i < 3; i++) {
        const p = g.map((q, m) => q * (H[m] - (m === i ? 0 : c))), n = g.map((q, m) => q * (m === i ? 1 : 0.4));
        this.V(at(p), dir(n), this.seed, this.seed);
      }
      s.tri(i0, i0 + 1, i0 + 2);
    }
  }

  sweep(path: V3[], prof: P2[], cap = true, smoothProf = false) {
    const s = this.s, n = prof.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const pr = area < 0 ? [...prof].reverse() : prof;
    const frames: { X: V3; Y: V3; k: number; run: number }[] = [];
    let run = 0;
    for (let i = 0; i < path.length; i++) {
      const a = norm(sub(path[Math.max(1, i)], path[Math.max(1, i) - 1])), b = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.min(path.length - 1, i + 1) - 1]));
      const T = norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      const X = norm(cross(T, Math.abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), Y = cross(X, T);
      if (i) run += len(sub(path[i], path[i - 1]));
      frames.push({ X, Y, k: 1 / Math.max(0.5, dot(T, a)), run });
    }
    const pt = (i: number, p: P2) => { const f = frames[i]; return along(along(path[i], f.X, p[0] * f.k), f.Y, p[1]); };
    const en = (e: number): P2 => { const a = pr[e], b = pr[(e + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
    const wn = (i: number, q: P2) => { const f = frames[i]; return norm([f.X[0] * q[0] + f.Y[0] * q[1], f.X[1] * q[0] + f.Y[1] * q[1], f.X[2] * q[0] + f.Y[2] * q[1]]); };
    let per = 0;
    for (let e = 0; e < n; e++) {
      const a = pr[e], b = pr[(e + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), q = en(e);
      const qa = smoothProf ? en((e + n - 1) % n) : q, qb = smoothProf ? en((e + 1) % n) : q;
      const na: P2 = [q[0] + qa[0], q[1] + qa[1]], nb: P2 = [q[0] + qb[0], q[1] + qb[1]];
      const i0 = s.n;
      for (let i = 0; i < path.length; i++) { this.V(pt(i, a), wn(i, na), frames[i].run + this.seed, per); this.V(pt(i, b), wn(i, nb), frames[i].run + this.seed, per + l); }
      for (let i = 0; i < path.length - 1; i++) { const o = i0 + i * 2; s.quadI(o, o + 1, o + 3, o + 2); }
      per += l;
    }
    if (cap) for (const i of [0, path.length - 1]) {
      const N = i ? norm(sub(path[i], path[i - 1])) : norm(sub(path[0], path[1])), i0 = s.n;
      for (const p of pr) this.V(pt(i, p), N, p[0], p[1]);
      for (let e = 1; e < n - 1; e++) s.tri(i0, i0 + e, i0 + e + 1);
    }
  }

  sheet(kind: number, hex: number, pitch: number, thick: number, nu: number, nv: number, at: (u: number, v: number) => V3, opacity = 1) {
    const w = this.w.set(kind, hex, pitch, thick, opacity, 0);
    if (this.lod) { nu = Math.min(nu, nu > 12 ? 6 : 2); nv = 1; }
    let su = 0, sv = 0;
    let p = at(0, 0.5); for (let i = 1; i <= 8; i++) { const q = at(i / 8, 0.5); su += len(sub(q, p)); p = q; }
    p = at(0.5, 0); for (let i = 1; i <= 8; i++) { const q = at(0.5, i / 8); sv += len(sub(q, p)); p = q; }
    const i0 = w.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, e = 0.02;
      const du = sub(at(Math.min(1, u + e), v), at(Math.max(0, u - e), v)), dv = sub(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e)));
      this.V(at(u, v), norm(cross(du, dv)), u * su, v * sv, w);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = i0 + j * (nu + 1) + i; w.idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
  }
  panel(kind: number, hex: number, pitch: number, thick: number, a: V3, b: V3, c: V3, d: V3, opacity = 1, nu = 1, nv = 1, bulge = 0) {
    const N = norm(cross(sub(b, a), sub(d, a)));
    this.sheet(kind, hex, pitch, thick, nu, nv, (u, v) => along(mix3(mix3(a, b, u), mix3(d, c, u), v), N, bulge * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)), opacity);
  }
  cloth(nu: number, nv: number, at: (u: number, v: number) => V3, su: number, sv: number) {
    for (const side of [1, -1]) {
      const i0 = this.s.n;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, e = 0.03;
        const N = norm(cross(sub(at(clamp(u + e, 0, 1), v), at(clamp(u - e, 0, 1), v)), sub(at(u, clamp(v + e, 0, 1)), at(u, clamp(v - e, 0, 1)))));
        this.V(at(u, v), [N[0] * side, N[1] * side, N[2] * side], u * su, v * sv);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = i0 + j * (nu + 1) + i; this.s.quadI(a, a + 1, a + nu + 2, a + nu + 1); }
    }
  }
  footing(x: number, z: number, r = 0.2) { if (this.near) { this.fin(F.concrete, 0x9c978c, 0.6); this.lathe(x, -0.1, z, [[r, 0.08], [r, 0.13], [r - 0.015, 0.145], [0, 0.15]], 8); } }
}
