import { area, clamp, lerp, noise, rng, smooth } from '../../util.ts';
import { itemsIn } from '../seams-creek3.ts';
import { across, heightOn, sections, stretchesOf } from '../course.ts';
import { RIM, SHORE, quad, surface, type Bridge, type Channel, type Creek, type Finish, type Kit, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';
import { lowest } from '../seams-spot.ts';
import { pinned } from '../water.ts';
import { segment as basin } from './ct-basin.ts';

type P = number[];
type C3 = [number, number, number];

const BASE: Record<string, number> = { concrete: 0xa39e94, precast: 0xb0aa9d, tinted: 0xd0d0d0, stone: 0xaca290, ballast: 0x707071, earth: 0x6a5a48, rockface: 0x8f8a80, creek_stone: 0xa99d8e, creek_ledge: 0xb0a48d, painted: 0xe0e0e0, matte: 0xe0e0e0, lamp: 0xe0e0e0, steel: 0xe0e0e0 };
const lin = (h: number) => [h >> 16, (h >> 8) & 255, h & 255].map((v) => Math.pow(v / 255, 2.2));
const MUL = new Map<string, P>();
const sc3 = (c: ArrayLike<number>, f: number): C3 => [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)];
function coat(k: Kit, layer: string, hex: number, s = 1, wear = 0.3) {
  k.paint(layer, 0xffffff, 1, wear);
  if (layer.startsWith('creek_') && k.layer === 2) { layer = layer === 'creek_stone' ? 'rockface' : 'stone'; k.paint(layer, 0xffffff, 1, wear); if (k.layer === 2) layer = 'tinted'; }
  tone(k, layer, hex, s);
  return layer;
}
function tone(k: Kit, layer: string, hex: number, s = 1) {
  const key = layer + hex;
  let m = MUL.get(key);
  if (!m) { const b = lin(BASE[layer] ?? 0xd0d0d0), c = lin(hex); MUL.set(key, (m = c.map((v, i) => Math.min(1.99, v / b[i]) * 128))); }
  k.c = sc3(m, s);
}
const ROCK = 'creek_stone', LEDGE = 'creek_ledge';
const UP: P = [0, 1, 0];

function qd(k: Kit, p: P[], t: P, s: number[] | number = 1, uv?: number[][]) {
  const [a, b, c, d] = p;
  let nx = (c[1] - a[1]) * (d[2] - b[2]) - (c[2] - a[2]) * (d[1] - b[1]), ny = (c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2]), nz = (c[0] - a[0]) * (d[1] - b[1]) - (c[1] - a[1]) * (d[0] - b[0]);
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * t[0] + ny * t[1] + nz * t[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  const flat = Math.abs(ny) > 0.8, hl = Math.hypot(nx, nz) || 1, i0 = k.n, C = k.c;
  for (let i = 0; i < 4; i++) {
    const q = p[i], f = typeof s === 'number' ? s : s[i];
    k.c = sc3(C, f);
    k.v(q[0], q[1], q[2], nx, ny, nz, uv ? uv[i][0] : flat ? q[0] : (q[0] * nz - q[2] * nx) / hl, uv ? uv[i][1] : flat ? -q[2] : q[1]);
  }
  k.c = C;
  if (flip) k.idx.push(i0, i0 + 3, i0 + 2, i0, i0 + 2, i0 + 1); else k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}

interface Rock { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; seed: number; hex?: number; k?: number; wet?: number; tilt?: number; rough?: number }
const BUFF = [0xb8a583, 0xae9c7e, 0xc0ab88, 0x9c917c, 0xb49c78, 0xa89b84, 0xbca07a];

function boulder(k: Kit, r: Rock, n: number) {
  const R = rng(r.seed), hx = r.w / 2, hy = r.h / 2, hz = r.d / 2, m = Math.min(hx, hy, hz);
  const rough = r.rough ?? 1;
  const J = Array.from({ length: 8 }, () => [(R() - 0.5) * 0.5 * rough, (R() - 0.5) * 0.35 * rough, (R() - 0.5) * 0.5 * rough]);
  const cuts: P[] = [];
  for (let i = 0; i < 6; i++) {
    const sx = i % 2 ? 1 : -1, sz = i % 4 < 2 ? 1 : -1;
    let a = sx * (0.5 + R()), b = i < 4 ? 0.2 + R() * 0.9 : 1, c = sz * (0.5 + R());
    if (i >= 4) { a *= 0.5; c *= 0.4; }
    const l = Math.hypot(a, b, c); a /= l; b /= l; c /= l;
    cuts.push([a, b, c, Math.abs(a) * hx + Math.abs(b) * hy + Math.abs(c) * hz - m * (0.25 + R() * 0.55) * rough]);
  }
  const cs = Math.cos(r.yaw), sn = Math.sin(r.yaw), tilt = (R() - 0.5) * 0.2, tl = r.tilt ?? tilt, ct = Math.cos(tl), st = Math.sin(tl);
  const o1 = R() * 100, o2 = R() * 100, base = BUFF[Math.floor(R() * BUFF.length)], K = (r.k ?? 1) * (0.88 + R() * 0.22);
  const q = 2.2 / Math.max(0.5, m * 1.6), amp = m * 0.28 * rough;
  const shape = (px: number, py: number, pz: number): P => {
    let x = px * hx, y = py * hy, z = pz * hz;
    for (const [a, b, c, d] of cuts) { const e = x * a + y * b + z * c - d; if (e > 0) { x -= a * e; y -= b * e; z -= c * e; } }
    const tx = (px + 1) / 2, ty = (py + 1) / 2, tz = (pz + 1) / 2;
    for (let i = 0; i < 8; i++) {
      const w = (i & 1 ? tx : 1 - tx) * (i & 2 ? ty : 1 - ty) * (i & 4 ? tz : 1 - tz) * m;
      x += J[i][0] * w; y += J[i][1] * w; z += J[i][2] * w;
    }
    if (n > 1) { x += (noise(y * q + o1, z * q, 3) - 0.5) * amp; y += (noise(x * q + o2, z * q, 5) - 0.5) * amp * 0.8; z += (noise(x * q, y * q + o1, 7) - 0.5) * amp; }
    return [x, y, z];
  };
  const world = (p: P): P => { const x = p[0] * ct - p[1] * st, y = p[0] * st + p[1] * ct; return [r.x + x * cs + p[2] * sn, r.y + hy + y, r.z - x * sn + p[2] * cs]; };
  const hex = r.hex ?? base, layer = coat(k, ROCK, hex, K, 0.3);
  const G = Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 2 - 1; return n > 2 ? Math.sign(t) * Math.pow(Math.abs(t), 0.8) : t; });
  const F: P[][] = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]]];
  const ext = (A: P) => Math.abs(A[0]) * hx + Math.abs(A[1]) * hy + Math.abs(A[2]) * hz;
  for (const [N, U, W] of F) {
    const pts: P[] = [], cols: C3[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const a = G[i], b = G[j], p = shape(N[0] + U[0] * a + W[0] * b, N[1] + U[1] * a + W[1] * b, N[2] + U[2] * a + W[2] * b), w = world(p);
      pts.push(w);
      const up = (p[1] / hy + 1) / 2;
      let s = K * (0.5 + 0.5 * Math.min(1, up * 1.4)), h = hex;
      if (r.wet !== undefined && w[1] < r.wet + 0.3) { const t = clamp((r.wet + 0.3 - w[1]) / 0.28, 0, 1); s *= 1 - 0.3 * t; if (t > 0.5) h = 0x7d705c; }
      tone(k, layer, h, s); cols.push(k.c);
    }
    const su = ext(U), sw = ext(W), S = n + 1;
    const fn = (i: number, j: number): P => {
      const A = pts[j * S + i], B = pts[j * S + i + 1], C = pts[(j + 1) * S + i + 1], D = pts[(j + 1) * S + i];
      const ux = C[0] - A[0], uy = C[1] - A[1], uz = C[2] - A[2], vx = D[0] - B[0], vy = D[1] - B[1], vz = D[2] - B[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
    const vert = (i: number, j: number, nn: P) => { const id = j * S + i, p = pts[id]; k.c = cols[id]; return k.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], G[i] * su + o1, G[j] * sw + o2); };
    if (n < 3) {
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const nn = fn(i, j), a = vert(i, j, nn); vert(i + 1, j, nn); vert(i + 1, j + 1, nn); vert(i, j + 1, nn); k.idx.push(a, a + 1, a + 2, a, a + 2, a + 3); }
      continue;
    }
    const NN: P[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) NN.push(fn(i, j));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const own = NN[j * n + i], i0 = k.n;
      for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        let x = 0, y = 0, z = 0;
        for (let b = j + dj - 1; b <= j + dj; b++) for (let a = i + di - 1; a <= i + di; a++) {
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          const o = NN[b * n + a];
          if (o[0] * own[0] + o[1] * own[1] + o[2] * own[2] > 0.8) { x += o[0]; y += o[1]; z += o[2]; }
        }
        const l = Math.hypot(x, y, z) || 1;
        vert(i + di, j + dj, [x / l, y / l, z / l]);
      }
      k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
  }
}

function rocks(o: Sink, list: Rock[], fine = 4) {
  for (const r of list) {
    const big = r.w * r.h;
    if (o.lod) { if (big > 2.2) boulder(o.mid, r, 1); continue; }
    if (big > 0.45) boulder(o.mid, { ...r, w: r.w * 0.92, h: r.h * 0.94, d: r.d * 0.92 }, 1);
    if (o.near) boulder(o.fine(r.x, r.z), r, big > 1.2 ? fine : big > 0.4 ? Math.max(2, fine - 1) : 2);
  }
}

 
interface Face { x: number; z: number; ux: number; uz: number; nx: number; nz: number }
const fp = (f: Face, u: number, y: number, w = 0): V3 => [f.x + f.ux * u + f.nx * w, y, f.z + f.uz * u + f.nz * w];
const xz = (p: P): XZ => [p[0], p[2]];
const dir = (f: Face, u: number, y: number, w: number): P => [f.ux * u + f.nx * w, y, f.uz * u + f.nz * w];
function fbox(k: Kit, f: Face, u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, r = 0, bottom = false) {
  k.block(fp(f, (u0 + u1) / 2, (y0 + y1) / 2, (w0 + w1) / 2), [f.ux, 0, f.uz], [0, 1, 0], [f.nx, 0, f.nz], Math.abs(u1 - u0) / 2, (y1 - y0) / 2, Math.abs(w1 - w0) / 2, r, bottom);
}
const turned = (f: Face, u: number, sd: number): Face => { const o = fp(f, u, 0); return { x: o[0], z: o[2], ux: f.nx, uz: f.nz, nx: f.ux * sd, nz: f.uz * sd }; };
const backed = (f: Face, w: number): Face => { const o = fp(f, 0, 0, w); return { ...f, x: o[0], z: o[2], nx: -f.nx, nz: -f.nz }; };

function stoneOn(k: Kit, f: Face, a: number, b: number, c: number, d: number, w0: number, dep: number, s: number, R: () => number, cheap = false) {
  const g = 0.006, e = Math.min(0.02, (d - c) * 0.18, (b - a) * 0.18);
  a += g; b -= g; c += g; d -= g;
  const o = [fp(f, a, c, w0), fp(f, b, c, w0), fp(f, b, d, w0), fp(f, a, d, w0)];
  const j = () => w0 + dep + (R() - 0.5) * dep * 0.5;
  const i = [fp(f, a + e, c + e, j()), fp(f, b - e, c + e, j()), fp(f, b - e, d - e, j()), fp(f, a + e, d - e, j())];
  k.u0 = R() * 7; k.v0 = R() * 7;
  const C = k.c, i0 = k.n, flip = f.ux * f.nz - f.uz * f.nx < 0;
  const V = (p: P, nu: number, ny: number, sh: number) => {
    const nx = f.nx + f.ux * nu, nz = f.nz + f.uz * nu, l = Math.hypot(nx, ny, nz);
    k.c = sc3(C, s * sh); k.v(p[0], p[1], p[2], nx / l, ny / l, nz / l, (p[0] * f.nz - p[2] * f.nx), p[1]);
  };
  V(i[0], -0.15, -0.1, 0.95); V(i[1], 0.15, -0.1, 0.95); V(i[2], 0.15, 0.15, 1.02); V(i[3], -0.15, 0.15, 1.02);
  V(o[0], -0.9, -0.5, 0.72); V(o[1], 0.9, -0.5, 0.72); V(o[2], 0.9, 0.9, 0.9); V(o[3], -0.9, 0.9, 0.9);
  k.c = C;
  const Q = (p: number, q: number, r: number, t: number) => { if (flip) k.idx.push(i0 + p, i0 + t, i0 + r, i0 + p, i0 + r, i0 + q); else k.idx.push(i0 + p, i0 + q, i0 + r, i0 + p, i0 + r, i0 + t); };
  Q(0, 1, 2, 3); Q(3, 2, 6, 7); Q(4, 0, 3, 7); Q(1, 5, 6, 2);
  if (!cheap) Q(4, 5, 1, 0);
  k.u0 = k.v0 = 0;
}

interface Lay { pal: number[]; R: () => number; w0?: number; scale?: number; damp?: number; keep?: (a: number, b: number, c: number, d: number) => boolean; cheap?: boolean; dep?: number; split?: number }
function ashlar(k: Kit, f: Face, u0: number, u1: number, lo: (u: number) => number, hi: (u: number) => number, L: Lay) {
  const { R } = L, sc = L.scale ?? 1, w0 = L.w0 ?? 0, damp = L.damp ?? -1e9;
  let y0 = 1e9, top = -1e9;
  const n = Math.max(1, Math.ceil((u1 - u0) / 0.5));
  for (let i = 0; i <= n; i++) { const u = lerp(u0, u1, i / n); y0 = Math.min(y0, lo(u)); top = Math.max(top, hi(u)); }
  const layer = coat(k, ROCK, L.pal[0], 1, 0.2);
  const one = (a: number, b: number, c: number, d: number) => {
    if (b - a < 0.07 || d - c < 0.06 || (L.keep && !L.keep(a, b, c, d))) return;
    tone(k, layer, L.pal[Math.floor(R() * L.pal.length)]);
    const s = (0.9 + R() * 0.2) * (1 - 0.38 * clamp(1 - ((c + d) / 2 - damp) / 0.8, 0, 1));
    stoneOn(k, f, a, b, c, d, w0, (L.dep ?? 0.03) * (0.7 + R() * 0.9), s, R, L.cheap);
  };
  for (let y = Math.floor(y0 / 0.3) * 0.3; y < top - 0.05;) {
    let ch = (0.16 + Math.floor(R() * 3) * 0.07) * sc;
    if (top - (y + ch) < 0.12) ch = top - y;
    for (let u = u0 - R() * 0.5 * sc; u < u1;) {
      let len = (0.3 + R() * 0.5) * sc;
      if (u1 - (u + len) < 0.2) len = u1 - u;
      const a = Math.max(u0, u), b = Math.min(u1, u + len); u += len;
      if (b - a < 0.07) continue;
      const c = Math.max(y, Math.min(lo(a), lo(b)) - 0.12), d = Math.min(y + ch, Math.min(hi(a), hi(b)));
      if (d - c < 0.06) continue;
      const r = R(), sp = L.split ?? 0.3;
      if (r < sp && d - c > 0.24) { const m = c + (d - c) * (0.4 + R() * 0.2); one(a, b, c, m); one(a, b, m, d); }
      else if (r < sp + 0.1 && b - a > 0.5) { const m = (a + b) / 2; one(a, m, c, d); one(m, b, c, d); }
      else one(a, b, c, d);
    }
    y += ch;
  }
}

 
function bar(k: Kit, a: P, b: P, w: number, h = w, skip = -1) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const l = Math.hypot(dx, dy, dz); if (l < 1e-6) return;
  dx /= l; dy /= l; dz /= l;
  let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz);
  if (sl < 1e-3) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
  const tx = -sz * dy, ty = sz * dx - sx * dz, tz = sx * dy;
  const S = [[sx, 0, sz], [tx, ty, tz], [-sx, 0, -sz], [-tx, -ty, -tz]], E = [w / 2, h / 2, w / 2, h / 2];
  for (let i = 0; i < 4; i++) {
    if (i === skip) continue;
    const n = S[i], m = S[(i + 1) % 4], e = E[i], g = E[(i + 1) % 4];
    const c = (p: P, s: number) => [p[0] + n[0] * e + m[0] * g * s, p[1] + n[1] * e + m[1] * g * s, p[2] + n[2] * e + m[2] * g * s];
    k.faceTo(c(a, -1), c(a, 1), c(b, 1), c(b, -1), n[0], n[1], n[2]);
  }
}
function picket(k: Kit, a: P, b: P, ux: number, uz: number, r: number) {
  const c = [0, 1, 2].map((i) => { const t = i * 2.0944 + 0.5, x = Math.cos(t) * r * 1.2, z = Math.sin(t) * r * 1.2; return [ux * x - uz * z, uz * x + ux * z]; });
  for (let i = 0; i < 3; i++) {
    const p = c[i], q = c[(i + 1) % 3];
    k.faceTo([a[0] + p[0], a[1], a[2] + p[1]], [a[0] + q[0], a[1], a[2] + q[1]], [b[0] + q[0], b[1], b[2] + q[1]], [b[0] + p[0], b[1], b[2] + p[1]], p[0] + q[0], 0, p[1] + q[1]);
  }
}
const iron = (k: Kit) => { coat(k, 'painted', 0x1e1e20, 1, 0.05); return k; };

interface RailO { h?: number; gap?: number; bay?: number; arch?: number; double?: boolean; foot?: number; every?: number }
function pickets(o: Sink, path: P[], r: RailO = {}) {
  const h = r.h ?? 1.07, gap = r.gap ?? 0.13, bay = r.bay ?? 2.4, k = iron(o.mid);
  for (let s = 0; s < path.length - 1; s++) {
    const A = path[s], B = path[s + 1], L = Math.hypot(B[0] - A[0], B[2] - A[2]);
    if (L < 0.2) continue;
    const nb = Math.max(1, Math.round(L / bay)), bl = L / nb;
    for (let i = 0; i < nb; i++) {
      const at = (t: number, y: number): P => { const q = (i + t) / nb; return [lerp(A[0], B[0], q), lerp(A[1], B[1], q) + y + (r.arch ? r.arch * Math.pow(Math.sin(Math.PI * t), 1.3) : 0), lerp(A[2], B[2], q)]; };
      const seg = r.arch ? (o.lod ? 4 : 8) : 1;
      const rail = (y: number, w: number, d: number) => { for (let j = 0; j < seg; j++) bar(k, at(j / seg, y), at((j + 1) / seg, y), w, d, 3); };
      rail(h, 0.055, 0.045);
      if (!o.lod) { rail(0.1, 0.04, 0.035); if (r.double) { const m = at(0.5, 0); if (o.near) { const f = iron(o.fine(m[0], m[2])); for (let j = 0; j < seg; j++) bar(f, at(j / seg, h - 0.14), at((j + 1) / seg, h - 0.14), 0.035, 0.03, 3); } } }
      const far = o.lod ? 0 : Math.max(1, Math.round(bl / (r.every ?? 1.2)));
      for (let j = 1; j < far; j++) picket(k, at(j / far, 0.1), at(j / far, h), (B[0] - A[0]) / L, (B[2] - A[2]) / L, 0.02);
      if (o.near) {
        const m = at(0.5, 0), f = iron(o.fine(m[0], m[2])), n = Math.max(2, Math.round(bl / gap));
        const px = (B[0] - A[0]) / L, pz = (B[2] - A[2]) / L;
        for (let j = 1; j < n; j++) picket(f, at(j / n, 0.1), at(j / n, h), px, pz, 0.013);
      }
      if (o.lod && i % 2) continue;
      for (const t of i === nb - 1 && s === path.length - 2 ? [0, 1] : [0]) {
        const p = at(t, 0), top = at(t, h + 0.05);
        bar(k, [p[0], p[1] - (r.foot ?? 0.03), p[2]], top, 0.075, 0.075, o.lod ? 0 : -1);
        if (o.near) { const f = iron(o.fine(p[0], p[2])); f.frame(top[0], top[1], top[2], Math.atan2(-(B[2] - A[2]), B[0] - A[0])); f.box(0, 0, 0, 0.1, 0.03, 0.1, true); f.box(0, 0.03, 0, 0.06, 0.025, 0.06); f.frame(0, 0, 0, 0); }
      }
    }
  }
}

const GRASS: Finish = { layer: 'turf', ground: 'grass' }, DIRT: Finish = { layer: 'earth', ground: 'dirt', k: 0.85 }, BED: Finish = { layer: 'ballast', k: 0.6, wear: 0.2 };

class Land {
  G: V3[][]; ring: XZ[]; pos: number[] = []; idx: number[] = [];
  constructor(rows: number, cols: number, at: (i: number, j: number) => XZ, y: (x: number, z: number, i: number, j: number) => number) {
    this.G = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j): V3 => { const [x, z] = at(i, j); return [x, y(x, z, i, j), z]; }));
    for (const r of this.G) for (const p of r) this.pos.push(...p);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; this.idx.push(a, b, b + 1, a, b + 1, a + 1); }
    const g = this.G;
    this.ring = [...g[0], ...g.slice(1).map((r) => r[cols]), ...g[rows].slice(0, cols).reverse(), ...g.slice(1, rows).map((r) => r[0]).reverse()].map(xz);
  }
  draw(o: Sink, fin: (x: number, z: number, y: number) => Finish, shade?: (x: number, z: number, y: number) => number) {
    const g = this.G, R = g.length - 1, C = g[0].length - 1, st = o.lod ? 4 : 1;
    const cut = (n: number) => { const l: number[] = []; for (let i = 0; i < n; i += st) l.push(i); l.push(n); return l; };
    const I = cut(R), J = cut(C);
    const nor = (i: number, j: number): P => {
      const a = g[Math.max(0, i - 1)][j], b = g[Math.min(R, i + 1)][j], c = g[i][Math.max(0, j - 1)], d = g[i][Math.min(C, j + 1)];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
      return [nx / l, ny / l, nz / l];
    };
    for (let a = 0; a + 1 < I.length; a++) for (let b = 0; b + 1 < J.length; b++) {
      const id = [[I[a], J[b]], [I[a + 1], J[b]], [I[a + 1], J[b + 1]], [I[a], J[b + 1]]], q = id.map(([i, j]) => g[i][j]);
      const x = (q[0][0] + q[2][0]) / 2, y = (q[0][1] + q[2][1]) / 2, z = (q[0][2] + q[2][2]) / 2, f = fin(x, z, y);
      const m = surface(o, f, x, z), c0 = m.c;
      quad(m, q, UP, q.map((p) => [p[0], p[2]]), id.map(([i, j]) => nor(i, j)), shade ? (i) => { m.c = sc3(c0, shade(q[i][0], q[i][2], q[i][1])); } : undefined);
      m.c = c0;
    }
  }
}

function keys(K: number[][], t: number) {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (t <= K[i][0]) return lerp(K[i - 1][1], K[i][1], smooth(K[i - 1][0], K[i][0], t));
  return K[K.length - 1][1];
}
const pick = <T>(l: readonly T[], R: () => number) => l[Math.floor(R() * l.length) % l.length];

function walkStrip(c: Creek, A: P[], B: P[]) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < A.length; i++) { pos.push(...A[i], ...B[i]); if (i) idx.push(2 * i - 2, 2 * i, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i - 1); }
  c.mesh(pos, idx);
}

function basinLive() {
  try { const b = pinned('ct-basin', basin); return !!b?.active && (b.mode ?? 'lowered') === 'lowered'; } catch { return true; }
}

const DOWN: P = [0, -1, 0];
function lamp(o: Sink, p: P, ax: number, az: number, arms = 2) {
  const k = iron(o.mid), [x, y, z] = p, H = 3.7;
  k.frame(x, y, z, 0);
  if (o.lod) { k.box(0, 0, 0, 0.12, H, 0.12); k.frame(0, 0, 0, 0); return; }
  k.lathe(0, 0, 0, [[0.16, 0], [0.1, 0.2], [0.07, 0.6], [0.055, H], [0, H + 0.15]], 6);
  for (const s of arms === 2 ? [-1, 1] : [1]) {
    const e = [x + ax * s * 0.62, y + H - 0.25, z + az * s * 0.62];
    bar(k, [x, e[1], z], e, 0.045, 0.045, 3);
    if (o.near) { const f = iron(o.fine(x, z)); f.pipe([[x, e[1] - 0.5, z], [x + ax * s * 0.12, e[1] - 0.25, z + az * s * 0.12], [x + ax * s * 0.3, e[1] - 0.08, z + az * s * 0.3], [x + ax * s * 0.5, e[1] - 0.01, z + az * s * 0.5]], 0.018, 4); }
    iron(k).frame(e[0], e[1], e[2], 0);
    k.lathe(0, -0.3, 0, [[0.17, 0], [0.03, 0.3]], 6);
    coat(k, 'lamp', 0xffe2b0, 1, 0);
    k.lathe(0, -0.62, 0, [[0, 0], [0.12, 0.12], [0.13, 0.32]], 6);
    iron(k);
  }
  k.frame(0, 0, 0, 0);
}

const ASHLAR = [0xc9b48c, 0xc2ab84, 0xd2bf9a, 0xbba684, 0xc9ae86, 0xb8ad98, 0xcdb892, 0xc4b498, 0xb39c74, 0xd8c7a3];
const TRIM = 0xd0c6b0, RINGC = 0xa6a8a5, WALLC = 0xc4ae88;
const CX = -879.2, HALF = 4.6, POOL = -4.15, HEADW = -3.55;
const SPRING = POOL + 0.8, RISE = 2.0, RINGT = 0.4, CAP = 0.16;
const X0 = -905, X1 = -860.5, W0 = -916.6, W1 = -853.4;
const PIERS = [-916.15, -905.8, -895.2, -884.8, -873.6, -864, -853.85];

const NORTH = [[-811, -863.3, 2.5], [-807, -867.2, 2.1], [-802, -871.8, 2.0], [-797, -875.2, 2.1], [-792, -877.6, 2.4], [-787, -878.9, 3.0], [-782, CX, 4.0], [-778, CX, HALF]];
const JOIN = -718;
const SOUTH = [[-756, CX, HALF], [-753, -879, 5.0], [-749, -878.6, 7.4], [-745, -878.2, 9.6], [-740, -877.6, 10.4], [-734, -877.2, 9.8], [-726, -877.5, 8.6], [JOIN, -877.65, 7.6]];
const CUT: XZ[] = [[-893, -756], [-893, -744], [-890, -734], [-887.5, -724], [-885.25, JOIN], [-870.05, JOIN], [-868, -724], [-865, -731], [-862, -738], [-862, -756]];
const col = (K: number[][], i: number, z: number) => keys(K.map((k) => [k[0], k[i]]), z);
const midX = (z: number) => (z < -778 ? col(NORTH, 1, z) : z > -756 ? col(SOUTH, 1, z) : CX);
const halfW = (z: number) => (z < -778 ? col(NORTH, 2, z) : z > -756 ? col(SOUTH, 2, z) : HALF);
const LV = [[-820, HEADW], [-810, HEADW], [-799, -3.62], [-793, -3.66], [-787, -4.1], [-784, POOL], [-700, POOL]];
const level = (z: number) => { for (let i = 1; i < LV.length; i++) if (z <= LV[i][0]) return lerp(LV[i - 1][1], LV[i][1], clamp((z - LV[i - 1][0]) / (LV[i][0] - LV[i - 1][0]), 0, 1)); return POOL; };
const off = (x: number, z: number) => Math.abs(x - midX(z)) - halfW(z);

function channel(d: Channel): Partial<Channel> {
  const L: XZ[] = [], R: XZ[] = [];
  const S = stretchesOf('ct-white')[0], q0 = sections(S, { active: true }, 'lowered')[0];
  const e0 = across(q0.st, -q0.halves[0].o[SHORE]), w0 = across(q0.st, q0.halves[1].o[SHORE]);
  const back = (p: XZ): XZ => [p[0] - q0.st.nz * 0.5, p[1] + q0.st.nx * 0.5];
  R.push(back(w0)); L.push(back(e0));
  const zs: number[] = [];
  for (let z = -808; z < -778; z += 1.5) zs.push(z);
  const live = basinLive();
  zs.push(-778, live ? -757 : -756);
  if (!live) { for (let z = -755; z < JOIN; z += 1.5) zs.push(z); zs.push(JOIN); }
  for (const z of zs) { const m = midX(z), h = halfW(z); R.push([m - h, z]); L.push([m + h, z]); }
  if (live) {
    const q1 = sections(S, { active: true }, 'lowered').at(-1)!, on = (p: XZ): XZ => [p[0] + q1.st.nz * 0.5, p[1] - q1.st.nx * 0.5];
    R.push(on(across(q1.st, q1.halves[1].o[SHORE]))); L.push(on(across(q1.st, -q1.halves[0].o[SHORE])));
  }
  const ring = [...R, ...L.reverse()];
  const st = (z: number, depth: number, speed: number, rough: number) => ({ at: [-872, z] as XZ, level: level(z), depth, speed, rough });
  const first = d.course[0];
  return {
    kind: 'creek', edge: 'natural', extend: 0.35,
    outline: [area(ring) < 0 ? ring.reverse() : ring],
    replaces: [[-895, -809.5], [-865.8, -811.3], [-860.9, -809.8], [-858, -809], ...(live ? [[-858, -757], [-895, -757]] as XZ[] : [[-858, -756.5], ...CUT.slice().reverse(), [-895, -756.5]] as XZ[])],
    course: [
      { at: [-872, -813], level: HEADW, depth: first.depth ?? 0.5, speed: first.speed ?? 0.3, rough: 0.2 },
      st(-810, first.depth ?? 0.5, 0.35, 0.25), st(-799, 0.35, 0.4, 0.3), st(-793, 0.3, 0.5, 0.4), st(-791.5, 0.2, 1.1, 0.9), st(-788, 0.2, 1.1, 0.9),
      st(-787, 0.3, 0.6, 0.5), st(-784, 0.5, 0.3, 0.3), st(-778, 0.6, 0.25, 0.25), ...(live ? [st(-754.5, d.course[d.course.length - 1].depth ?? 0.6, 0.1, 0.2)] : [st(-756, 0.8, 0.2, 0.3), st(-748, 1.4, 0.1, 0.35), st(JOIN, 1.4, 0.05, 0.3)]),
    ],
    edges: [{ edge: 'concrete', line: [[CX - HALF, -778.5], [CX - HALF, -755.5]] }, { edge: 'concrete', line: [[CX + HALF, -778.5], [CX + HALF, -755.5]] }],
    steps: [{ kind: 'riffle', drop: 0.44, run: 6, line: [[midX(-793) - halfW(-793), -793], [midX(-793) + halfW(-793), -793]] }],
    covers: [{ outline: [[CX - 6, -778], [CX + 6, -778], [CX + 6, -756], [CX - 6, -756]], under: SPRING + RISE, top: 0.4 }],
  };
}

const EXP = 2.3;
function intrados(x: number, grow = 0) {
  const q = Math.abs(x) / (HALF + grow);
  return q >= 1 ? -Infinity : SPRING + (RISE + grow) * Math.pow(1 - Math.pow(q, EXP), 1 / EXP);
}
function archPt(m: number, t: number, grow = 0): [number, number] {
  const an = Math.PI * t, c = Math.cos(an), s = Math.max(0, Math.sin(an)), e = 2 / EXP;
  return [m - (HALF + grow) * Math.sign(c) * Math.pow(Math.abs(c), e), SPRING + (RISE + grow) * Math.pow(s, e)];
}

interface Head { f: Face; len: number; top: (u: number) => number; foot: (u: number) => number; mid: number; piers: number[]; back: number; seed: number }

function headwall(o: Sink, h: Head) {
  const f = h.f, N = dir(f, 0, 0, 1), R = rng(h.seed), far = o.lod > 0, big = o.big, mid = o.mid;
  const fine = (u: number) => { const p = fp(f, u, 0); return o.fine(p[0], p[2]); };
  const low = (u: number) => Math.min(lowest(h.foot, u, far ? 6 : 1.5), h.top(u)) - 0.7;
  const a0 = h.mid - HALF, a1 = h.mid + HALF, pw = 0.45;
  const backing = () => coat(big, LEDGE, WALLC, 0.92, 0.3);
  backing();
  const panel = (u0: number, u1: number, b0: number, b1: number) => {
    const t0 = h.top(u0) - CAP, t1 = h.top(u1) - CAP;
    qd(big, [fp(f, u0, b0), fp(f, u1, b1), fp(f, u1, t1), fp(f, u0, t0)], N, [0.8, 0.8, 1, 1]);
  };
  const run = (u0: number, u1: number) => { const n = Math.max(1, Math.ceil((u1 - u0) / (far ? 12 : 3))); for (let i = 0; i < n; i++) { const p = lerp(u0, u1, i / n), q = lerp(u0, u1, (i + 1) / n); panel(p, q, low(p), low(q)); } };
  run(0, a0); run(a1, h.len);
  const NA = far ? 6 : 18;
  for (let i = 0; i < NA; i++) { const p = archPt(h.mid, i / NA), q = archPt(h.mid, (i + 1) / NA); panel(p[0], q[0], p[1], q[1]); }
  for (const [u, sd] of [[0, -1], [h.len, 1]]) qd(big, [fp(f, u, low(u), 0), fp(f, u, low(u), -0.8), fp(f, u, h.top(u) - CAP, -0.8), fp(f, u, h.top(u) - CAP, 0)], dir(f, sd, 0, 0));

  coat(big, 'concrete', 0x6e6c68, 1, 0.6);
  const prof: [number, number][] = [[a0, POOL - 1], ...Array.from({ length: NA + 1 }, (_, i) => archPt(h.mid, i / NA)), [a1, POOL - 1]];
  const depths = far ? [0, h.back] : [0, 1.5, h.back], sh = (d: number) => 0.7 - 0.45 * clamp(d / 5, 0, 1);
  let acc = 0;
  for (let i = 0; i < prof.length - 1; i++) {
    const p = prof[i], q = prof[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const t = dir(f, h.mid - (p[0] + q[0]) / 2, SPRING - 1.5 - (p[1] + q[1]) / 2, 0);
    for (let j = 0; j < depths.length - 1; j++) {
      const d0 = depths[j], d1 = depths[j + 1];
      qd(big, [fp(f, p[0], p[1], -d0), fp(f, q[0], q[1], -d0), fp(f, q[0], q[1], -d1), fp(f, p[0], p[1], -d1)], t, [sh(d0), sh(d0), sh(d1), sh(d1)], [[acc, d0], [acc + l, d0], [acc + l, d1], [acc, d1]]);
    }
    acc += l;
  }
  const bw = -h.back, ct = POOL + 1.05, cells = [[-3, -0.5], [0.5, 3]];
  coat(big, 'concrete', 0x7c7a74, 0.45, 0.6);
  const bp = (u0: number, u1: number, y0: number, y1: number) => qd(big, [fp(f, h.mid + u0, y0, bw), fp(f, h.mid + u1, y0, bw), fp(f, h.mid + u1, y1, bw), fp(f, h.mid + u0, y1, bw)], N);
  bp(-HALF, HALF, ct, SPRING + RISE + 0.1);
  bp(-HALF, -3, POOL - 1, ct); bp(-0.5, 0.5, POOL - 1, ct); bp(3, HALF, POOL - 1, ct);
  if (!far) for (const [c0, c1] of cells) {
    const A = h.mid + c0, B = h.mid + c1, e = bw - 5;
    qd(big, [fp(f, A, POOL - 1, bw), fp(f, A, POOL - 1, e), fp(f, A, ct, e), fp(f, A, ct, bw)], dir(f, 1, 0, 0), [1, 0.5, 0.5, 1]);
    qd(big, [fp(f, B, POOL - 1, bw), fp(f, B, POOL - 1, e), fp(f, B, ct, e), fp(f, B, ct, bw)], dir(f, -1, 0, 0), [1, 0.5, 0.5, 1]);
    qd(big, [fp(f, A, ct, bw), fp(f, B, ct, bw), fp(f, B, ct, e), fp(f, A, ct, e)], DOWN, [0.8, 0.8, 0.4, 0.4]);
  }
  coat(big, 'matte', 0x2a2c2c, 0.6, 0);
  bp(-3.2, 3.2, POOL - 1, ct + 0.1);
  if (!far) for (let i = big.pos.length - 12; i < big.pos.length; i += 3) { big.pos[i] -= f.nx * 5; big.pos[i + 2] -= f.nz * 5; }

  const NV = far ? 8 : 27, rl = coat(mid, ROCK, RINGC, 1, 0.25), ap = fp(f, h.mid, 0), vk = o.near ? o.fine(ap[0], ap[2]) : mid;
  coat(vk, ROCK, RINGC, 1, 0.25);
  for (let i = 0; i < NV; i++) {
    const g = far ? 0 : 0.001, t0 = i / NV + g, t1 = (i + 1) / NV - g, key = !far && i === NV >> 1, gr = RINGT + (key ? 0.12 : 0);
    const A = archPt(h.mid, t0), B = archPt(h.mid, t1), C = archPt(h.mid, t1, gr), D = archPt(h.mid, t0, gr), w = key ? 0.13 : 0.09, s = 0.92 + R() * 0.16;
    const Q = (q: number[], ww: number) => fp(f, q[0], q[1], ww);
    mid.u0 = R() * 5;
    qd(mid, [Q(A, w), Q(B, w), Q(C, w), Q(D, w)], N, s);
    if (far) continue;
    const O = dir(f, (A[0] + B[0]) / 2 - h.mid, (A[1] + B[1]) / 2 - SPRING + 0.3, 0), T = dir(f, B[0] - A[0], B[1] - A[1], 0), neg = (v: P) => v.map((e) => -e);
    qd(vk, [Q(D, 0), Q(C, 0), Q(C, w), Q(D, w)], O, [s * 0.7, s * 0.7, s, s]);
    qd(mid, [Q(A, 0), Q(B, 0), Q(B, w), Q(A, w)], neg(O), [s * 0.6, s * 0.6, s * 0.8, s * 0.8]);
    qd(vk, [Q(B, 0), Q(C, 0), Q(C, w), Q(B, w)], T, 0.7);
  }
  mid.u0 = 0;
  for (const sd of [-1, 1]) {
    const e = h.mid + sd * HALF, n = far ? 1 : 4;
    for (let i = 0; i < n; i++) { const y1 = SPRING - (1.6 * i) / n, y0 = SPRING - (1.6 * (i + 1)) / n; tone(mid, rl, RINGC, 0.95 - i * 0.1); fbox(mid, f, e, e + sd * RINGT, y0 + 0.005, y1 - 0.005, -0.02, 0.09); }
  }
  const nc = Math.ceil(h.len / (far ? 16 : 3)), cl = coat(mid, 'tinted', TRIM, 1, 0.2);
  for (let i = 0; i < nc; i++) {
    const g = far ? 0 : 0.005, u0 = (h.len * i) / nc + g, u1 = (h.len * (i + 1)) / nc - g, t0 = h.top(u0) + 0.08, t1 = h.top(u1) + 0.08;
    tone(mid, cl, TRIM, 0.95 + R() * 0.1);
    const A = fp(f, u0, t0, 0.1), B = fp(f, u1, t1, 0.1), C = fp(f, u1, t1, -0.55), D = fp(f, u0, t0, -0.55), dn = (p: P) => [p[0], p[1] - CAP - 0.08, p[2]];
    qd(mid, [A, B, C, D], UP);
    qd(mid, [dn(A), dn(B), B, A], N, [0.85, 0.85, 1, 1]);
    qd(mid, [dn(D), dn(C), C, D], dir(f, 0, 0, -1), 0.9);
    if (i === 0) qd(mid, [dn(A), dn(D), D, A], dir(f, -1, 0, 0));
    if (i === nc - 1) qd(mid, [dn(B), dn(C), C, B], dir(f, 1, 0, 0));
  }
  const lay = (w0: number, damp = -1e9): Lay => ({ pal: ASHLAR, R, w0, damp, scale: 0.85, cheap: true, split: 0.15 });
  for (const u of h.piers) {
    const t = h.top(u), ft = Math.min(h.foot(u), t);
    backing();
    fbox(big, f, u - pw, u + pw, low(u), t + 1.12, -0.5, 0.16);
    coat(mid, 'tinted', TRIM, 1, 0.2);
    fbox(mid, f, u - pw - 0.08, u + pw + 0.08, t + 1.12, t + 1.27, -0.58, 0.24, 0, true);
    if (!far) fbox(mid, f, u - pw - 0.07, u + pw + 0.07, t - CAP, t + 0.1, -0.56, 0.23, 0, false);
    if (o.near) {
      const k = fine(u), hi = () => t + 1.12, lo = () => t + 0.22;
      ashlar(k, f, u - pw - 0.02, u + pw + 0.02, () => ft, () => t - CAP, lay(0.16, POOL));
      ashlar(k, f, u - pw - 0.02, u + pw + 0.02, lo, hi, lay(0.16));
      for (const sd of [-1, 1]) ashlar(k, turned(f, u + sd * pw, sd), -0.5, 0.16, lo, hi, lay(0));
      ashlar(k, backed(f, -0.5), u - pw, u + pw, lo, hi, lay(0));
    }
    lamp(o, fp(f, u, t + 1.27, -0.17), f.ux, f.uz);
  }
  if (o.near) {
    const keep = (a: number, b: number, c: number) => [a, (a + b) / 2, b].every((u) => c >= intrados(u - h.mid, RINGT * 0.5));
    const cuts = [0, ...h.piers.flatMap((u) => [u - pw, u + pw]).filter((u) => u > 0.05 && u < h.len - 0.05), h.len].sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const p = cuts[i], q = cuts[i + 1], m = (p + q) / 2;
      if (h.piers.some((u) => Math.abs(u - m) < pw)) continue;
      const near = Math.abs(m - h.mid) < 8, mid2 = Math.abs(m - h.mid) < 17;
      ashlar(fine(m), f, p, q, (u) => Math.min(h.foot(u), h.top(u)), (u) => h.top(u) - CAP, { pal: ASHLAR, R, damp: POOL, keep, scale: near ? 1.2 : mid2 ? 1.5 : 1.9, cheap: !near, split: near ? 0.15 : 0.05, dep: 0.025 });
    }
  }
  for (let i = 0; i < h.piers.length - 1; i++) {
    const p = h.piers[i] + pw, q = h.piers[i + 1] - pw;
    pickets(o, [fp(f, p, h.top(p) + 0.08, -0.22), fp(f, q, h.top(q) + 0.08, -0.22)], { h: 1.05, gap: 0.14, bay: 2.5, double: true, every: 2.5 });
  }
}

type Plant = Parameters<Creek['copies']>[0][number];

function build(c: Creek) {
  if (c.mode !== 'lowered') return;
  const r = c.run, road = c.bridge('osm:way/138484248'), nb = c.bridge('osm:way/867820184'), sb = c.bridge('osm:way/867820183');
  if (!road || !nb || !sb) throw new Error('White Street decks missing');
  r.ownEnd(0, { collide: false }); r.ownEnd(1, { collide: false });
  const openN = !r.ends[0].closed, openS = !r.ends[1].closed;
  const G = (x: number, z: number) => c.grade(x, z);
  const tOf = (b: Bridge, x: number) => { const a = b.at(0)[0], e = b.at(b.len)[0]; return clamp(((x - a) / (e - a)) * b.len, 0, b.len); };
  const zOf = (b: Bridge, x: number, o = 0) => b.at(tOf(b, x), o)[2];
  const deck = (b: Bridge, x: number) => b.deck(tOf(b, x));
  for (const b of [road, nb, sb]) b.claim({ guards: false });
  const OUT = 0.55;
  const zN = (x: number) => zOf(nb, x, -nb.half[0] - OUT), zS = (x: number) => zOf(sb, x, sb.half[1] + OUT);
  const faceOf = (z: (x: number) => number, sd: number): Face => { const a = z(X0), b = z(X1), l = Math.hypot(X1 - X0, b - a), ux = (X1 - X0) / l, uz = (b - a) / l; return { x: W0, z: a + ((W0 - X0) / (X1 - X0)) * (b - a), ux, uz, nx: -uz * sd, nz: ux * sd }; };
  const FN = faceOf(zN, -1), FS = faceOf(zS, 1), LEN = W1 - W0;
  const zF = (f: Face, x: number) => f.z + ((x - f.x) / f.ux) * f.uz;

  c.remove(...itemsIn(c, W0 - 1, zN(W0) - 10, W1 + 1, zS(W0) + 10).filter((i) => i.x > W0 - 1 && i.x < W1 + 1 && i.z > zN(i.x) - 1.5 && i.z < zS(i.x) + 1.5 && (i.kind === 'post_lamp' || (i.x > X0 && i.x < X1)) && !(i.x < X0 - 1 && i.z > -776 && i.z < -758) && !(i.x > X1 && i.z > -776 && i.z < -758)));

  const ways = new Map<number, number>();
  const wayGap = (x: number, z: number) => {
    const k = Math.round(x) * 4096 + Math.round(z);
    let v = ways.get(k);
    if (v === undefined) {
      v = 14;
      for (const h of c.M.g.near(Math.round(x), Math.round(z), 14, (e) => !e.hidden && !e.bridge)) v = Math.min(v, h.d - h.e.hw);
      ways.set(k, v);
    }
    return v;
  };
  const gapAt = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j; return lerp(lerp(wayGap(i, j), wayGap(i + 1, j), a), lerp(wayGap(i, j + 1), wayGap(i + 1, j + 1), a), b); };

  const q0 = r.secs[0];
  const seamN = (x: number) => q0.st.z - ((x - q0.st.x) * q0.st.nz) / -q0.st.nx;
  const onSeam = (q: typeof q0, x: number, z: number) => { const o = (x - q.st.x) * q.st.nx + (z - q.st.z) * q.st.nz, h = q.halves[o < 0 ? 0 : 1]; return Math.abs(o) <= h.o[RIM] ? heightOn(h, Math.abs(o)) : G(x, z); };
  const NW = W0, NE = -853.4;
  const jog = (z: number) => (openN ? 0.8 * (1 - smooth(seamN(NE), seamN(NE) + 10, z)) : 0);
  const topN = (x: number) => (x < -870 ? Math.max(seamN(x), -812 + (-870 - x) * 0.6) : seamN(x));
  const bedY = (x: number, z: number, d: number) => level(z) - clamp(-d * 0.3, 0, 0.6);
  const northY = (x: number, z: number) => {
    const d = off(x, z), L = level(z), g = G(x, z), e = z - topN(x);
    if (d < 0) { const y = bedY(x, z, d); return openN ? lerp(onSeam(q0, x, seamN(x)), y, smooth(0, 4, e)) : lerp(g, y, smooth(0.5, 4, e)); }
    const wob = (noise(x / 7, z / 7, 11) - 0.5) * 0.5, fromWall = zF(FN, x) - z;
    const slope = x < midX(z) ? lerp(0.14, 0.3, smooth(0, 18, fromWall)) : lerp(0.1, 0.16, smooth(0, 18, fromWall));
    const y = Math.min(g, L + 0.25 * smooth(0, 1.2, d) + Math.max(0, d - 0.8) * slope + wob * smooth(1, 5, d));
    const hold = Math.min(x > NE - 3 ? 1 : smooth(0.8, 4.5, gapAt(x, z)), smooth(0, 8, x - NW));
    const keep = Math.max(hold, 1 - smooth(0.5, 3, d));
    if (openN) return lerp(onSeam(q0, x, topN(x)), lerp(g, y, keep), smooth(0, 8, e));
    return lerp(g, y, keep * smooth(0, x > -860 ? 5 : 7, e));
  };
  const north = new Land(18, 30, (i, j) => { const x = lerp(NW, NE, j / 30), z = lerp(topN(x), zF(FN, x), i / 18); return [x + jog(z) * smooth(NE - 12, NE, x), z]; }, northY);

  const SW = W0, SE = -854.2, SS = JOIN + 3, endS = (x: number) => SS - Math.max(0, Math.abs(x + 877.6) - 9) * 1.1;
  const southY = (x: number, z: number) => {
    const g = G(x, z), d = off(x, z);
    if (d < 0) return lerp(POOL - clamp(-d * 0.35, 0, 1.2), g, smooth(JOIN - 1.5, SS, z));
    const wob = (noise(x / 8, z / 8, 5) - 0.5) * 0.6, fromWall = z - zF(FS, x);
    const slope = lerp(0.14, 0.3, smooth(2, 24, fromWall));
    const y = Math.min(g, POOL + 0.3 * smooth(0, 1.2, d) + Math.max(0, d - 1) * slope + wob * smooth(1, 6, d));
    const hold = Math.min(smooth(0, 8, x - SW), smooth(0, 5, SE - x), smooth(0.5, 6, gapAt(x, z)));
    return lerp(g, y, Math.max(hold, 1 - smooth(0.5, 3, d)) * (1 - smooth(endS(x) - 14, endS(x), z)));
  };
  const south = openS ? null : new Land(20, 30, (i, j) => { const x = lerp(SW, SE, j / 30); return [x, lerp(zF(FS, x), endS(x), i / 20)]; }, southY);

  const q1 = r.secs[r.secs.length - 1];
  const seamS = (x: number) => q1.st.z - ((x - q1.st.x) * q1.st.nz) / -q1.st.nx;
  const footed = !!r.ends[1].wall?.foot(c, [[W0, zF(FS, W0)], [W1, zF(FS, W1)]], POOL - 0.3);
  const apron = openS && !footed ? new Land(3, 28, (i, j) => { const x = lerp(-893, -864.5, j / 28), a = zF(FS, x); return [x, lerp(a, Math.max(a + 0.3, seamS(x) + 0.05), i / 3)]; },
    (x, z) => Math.min(onSeam(q1, x, seamS(x)), off(x, z) < 0 ? POOL - 0.5 : POOL + 0.2 + off(x, z) * 0.5)) : null;

  const groundFin = (x: number, z: number, y: number): Finish => {
    const h = y - level(z), n = noise(x / 5, z / 5, 21);
    if (h < -0.05) return BED;
    if (z > JOIN - 3) return GRASS;
    if (h < 0.15 + n * 0.2) return DIRT;
    return GRASS;
  };
  const wallShade = (x: number, z: number) => 0.75 + 0.25 * smooth(0, 2.5, Math.min(Math.abs(z - zF(FN, x)), Math.abs(z - zF(FS, x)), z < -770 ? NE - x : 9));
  for (const L of [north, south, apron]) {
    if (!L) continue;
    c.reshape({ ring: L.ring, pos: L.pos, idx: L.idx, finish: null, edge: null, key: 'grass' });
    const m = L.G[L.G.length >> 1][L.G[0].length >> 1];
    c.draw(m[0], m[2], (o) => L.draw(o, groundFin, wallShade));
  }
  const Y = (x: number, z: number) => c.ground(x, z);

  const ef = (z: number, y: number, w = 0): V3 => [NE + jog(z) - w, y, z], ez0 = seamN(NE), ez1 = zF(FN, NE) - 0.2;
  const etop = (z: number) => G(NE + jog(z) + (openN ? 1.2 : 0.5), z) + 0.12;
  const ezs = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => lerp(ez0, ez1, t));
  c.wall(ezs.map((z) => ef(z, etop(z) - 3, -0.2)), 4.1, 0.4, 'wall');
  c.draw(NE, (ez0 + ez1) / 2, (o) => {
    const k = o.big, n = o.lod ? 3 : 9;
    coat(k, 'concrete', 0xa9a79c, 1, 0.45);
    for (let i = 0; i < n; i++) {
      const a = lerp(ez0, ez1, i / n), b = lerp(ez0, ez1, (i + 1) / n);
      qd(k, [ef(a, Y(NE - 0.3, a + 0.3) - 0.6), ef(b, Y(NE - 0.3, b) - 0.6), ef(b, etop(b) - 0.2), ef(a, etop(a) - 0.2)], [-1, 0, 0], [0.7, 0.7, 1, 1]);
      if (o.near && i) { const f = o.fine(NE, a), lo = Y(NE - 0.3, a) - 0.3, hi = etop(a) - 0.2; coat(f, 'concrete', 0x5a5852); qd(f, [ef(a - 0.012, lo, 0.008), ef(a + 0.012, lo, 0.008), ef(a + 0.012, hi, 0.008), ef(a - 0.012, hi, 0.008)], [-1, 0, 0]); }
    }
    coat(o.mid, 'tinted', TRIM, 1, 0.25);
    for (let i = 0; i < n; i++) {
      const a = lerp(ez0, ez1, i / n), b = lerp(ez0, ez1, (i + 1) / n);
      const A = ef(a, etop(a), 0.08), B = ef(b, etop(b), 0.08), C = ef(b, etop(b), -0.5), D = ef(a, etop(a), -0.5), dn = (p: P) => [p[0], p[1] - 0.24, p[2]];
      qd(o.mid, [A, B, C, D], UP); qd(o.mid, [dn(A), dn(B), B, A], [-1, 0, 0], 0.9); qd(o.mid, [dn(D), dn(C), C, D], [1, 0, 0], 0.9);
    }
    qd(k, [ef(ez0, etop(ez0) - 3), ef(ez0, etop(ez0) - 3, -0.5), ef(ez0, etop(ez0), -0.5), ef(ez0, etop(ez0))], [0, 0, -1]);
    const end = ez1 - 0.4;
    for (let i = 0; i < 3; i++) { const a = lerp(ez0 + 0.1, end, i / 3), b = lerp(ez0 + 0.1, end, (i + 1) / 3); pickets(o, [ef(a, etop(a), -0.2), ef(b, etop(b), -0.2)], { h: 1.05, gap: 0.16, bay: 3, every: 3 }); }
  });

  const under: XZ[] = [[X0, zF(FN, X0)], [X1, zF(FN, X1)], [X1, zF(FS, X1)], [X0, zF(FS, X0)]];
  c.reshape({ ring: under, y: POOL - 0.6, finish: null, edge: null, trees: false, key: 'water' });
  const strips: [Bridge, number, number, Bridge, number, number][] = [[nb, nb.half[1], 0, road, -road.half[0], road.kerb], [road, road.half[1], road.kerb, sb, -sb.half[0], 0]];
  for (const [A, oa, ka, B, ob, kb] of strips) {
    const za = (x: number) => zOf(A, x, oa), zb = (x: number) => zOf(B, x, ob);
    const ya = (x: number) => deck(A, x) + ka, yb = (x: number) => deck(B, x) + kb;
    const y = (x: number, z: number) => lerp(ya(x), yb(x), clamp((z - za(x)) / (zb(x) - za(x)), 0, 1));
    const xs = [0, 0.25, 0.5, 0.75, 1].map((t) => lerp(X0 - 0.1, X1 + 0.1, t));
    walkStrip(c, xs.map((x) => [x, ya(x) - 0.02, za(x) - 0.05]), xs.map((x) => [x, yb(x) - 0.02, zb(x) + 0.05]));
    c.draw(CX, (za(CX) + zb(CX)) / 2, (o) => {
      const n = o.lod ? 4 : 15;
      for (let i = 0; i < n; i++) {
        const p = lerp(X0 - 0.15, X1 + 0.15, i / n), q = lerp(X0 - 0.15, X1 + 0.15, (i + 1) / n);
        const Q = [[p, ya(p) - 0.02, za(p) - 0.05], [q, ya(q) - 0.02, za(q) - 0.05], [q, yb(q) - 0.02, zb(q) + 0.05], [p, yb(p) - 0.02, zb(p) + 0.05]];
        quad(surface(o, GRASS, p, Q[0][2]), Q, UP, Q.map((v) => [v[0], v[2]]));
      }
      coat(o.mid, 'concrete', 0x9a968e);
      for (const [x, s] of [[X0, -1], [X1, 1]]) qd(o.mid, [[x, ya(x) - 1.5, za(x)], [x, yb(x) - 1.5, zb(x)], [x, yb(x) - 0.02, zb(x)], [x, ya(x) - 0.02, za(x)]], [s, 0, 0]);
    });
    for (const x of [-900.5, -890, -868.8]) c.tree(x, (za(x) + zb(x)) / 2, { species: 'maple', height: 8, y: y(x, (za(x) + zb(x)) / 2) });
  }
  const zc = (zF(FN, CX) + zF(FS, CX)) / 2, D = zF(FS, CX) - zF(FN, CX);
  for (const [a, b] of [[X0, CX - HALF], [CX + HALF, X1]]) c.box((a + b) / 2, POOL - 1, zc, b - a, 1 + Math.min(deck(road, a), deck(road, b), deck(nb, b), deck(sb, b)) - POOL - 0.3, D - 0.5);
  c.box(CX, POOL - 1, zc, HALF * 2, 4.2, D - 13);

  const heads: Head[] = [[FN, nb, 7], [FS, sb, 19]].map(([f, b, seed]) => {
    const F = f as Face, B = b as Bridge;
    const foot = (u: number) => { const p = fp(F, clamp(u, 0.1, LEN - 0.6), 0, 0.6), q = fp(F, clamp(u, 0.1, LEN - 0.6), 0, 0.1); return Math.min(Y(p[0], p[2]), Y(q[0], q[2])); };
    const top = (u: number) => { const x = W0 + u; return x >= X0 && x <= X1 ? deck(B, x) : Math.max(deck(B, x), G(x, zOf(B, x)) + 0.02); };
    return { f: F, len: LEN, top, foot, mid: CX - W0, piers: PIERS.map((x) => x - W0), back: 6.5, seed: seed as number };
  });
  for (const h of heads) {
    const m = fp(h.f, LEN / 2, 0);
    c.draw(m[0], m[2], (o) => headwall(o, h));
    c.wall(h.piers.map((u) => fp(h.f, u, h.top(u) - 0.3, -0.25)), 1.5, 0.45, 'railing');
    for (const [a, b] of [[0, X0 - W0], [X1 - W0, LEN]]) c.wall([a, b].map((u) => fp(h.f, u, POOL - 1, -0.25)), h.top(a) - POOL + 1, 0.45);
    for (const u of h.piers.filter((_, i) => i % 2 === 0 || i === 3)) { const p = fp(h.f, u, h.top(u) + 4.4, -2.5); c.light({ x: p[0], y: p[1], z: p[2], color: 0xffe2b8, power: 3.5, range: 14 }); }
    const us = [0, 0.5, 1].map((t) => lerp(X0 - W0, X1 - W0, t));
    walkStrip(c, us.map((u) => fp(h.f, u, h.top(u), -0.6)), us.map((u) => fp(h.f, u, h.top(u), 0)));
  }

  const R = c.rng('rocks'), list: Rock[] = [];
  let seed = 100;
  const rock = (x: number, z: number, w: number, h: number, sink = 0.3, yaw = R() * 6.28) => {
    const y = Y(x, z);
    list.push({ x, y: y - h * sink, z, w, h, d: w * (0.65 + R() * 0.3), yaw, seed: seed++, wet: level(z) });
  };
  const zmin = openN ? -808 : -805;
  for (let z = zmin; z < zF(FN, CX) - 1.2; z += 1.1 + R() * 1.3) for (const s of [-1, 1]) {
    if (R() < 0.25) continue;
    const x = midX(z) + s * (halfW(z) + R() * 0.4), w = 0.8 + R() * 1.0;
    rock(x, z, w, w * (0.45 + R() * 0.2), 0.35, Math.PI / 2 - 0.6 + (R() - 0.5));
  }
  for (let i = 0; i < 16; i++) { const z = -793.5 + R() * 7, x = midX(z) + (R() * 2 - 1) * halfW(z) * 0.8, w = 0.45 + R() * 0.5; list.push({ x, z, y: level(z) - 0.45, w, h: 0.5 + R() * 0.25, d: w * 0.8, yaw: R() * 6, seed: seed++, wet: level(z), hex: 0x9a8e7a }); }
  for (const [F, s] of [[FN, -1], [FS, 1]] as [Face, number][]) for (const e of [-1, 1]) for (let i = 0; i < 4; i++) {
    if (s > 0 && openS) continue;
    const x = CX + e * (HALF + 0.9 + i * 1.5), z = zF(F, x) + s * (0.7 + R() * 0.4);
    rock(x, z, 1.8, 0.75, 0.35, (R() - 0.5) * 0.3);
  }
  if (!openN) for (let i = -3; i <= 3; i++) { const x = -864.5 + i * 1.1, z = seamN(x) + 3 + R(); rock(x, z, 1.5, 1.0, 0.3); }
  if (south) {
    for (let z = -754.5; z < JOIN - 1; z += 1.1 + R() * 0.9) for (const s of [-1, 1]) {
      if (R() < 0.25) continue;
      const w = 0.6 + R() * 0.9; rock(midX(z) + s * (halfW(z) + 0.15), z, w, w * 0.5, 0.35, Math.PI / 2 + (R() - 0.5));
    }
    for (let x = -885.6; x < -869.8; x += 1.0 + R() * 0.5) for (const o of [-0.3, 0.6]) { if (o > 0 && R() < 0.7) continue; const z = JOIN + o + (R() - 0.5) * 0.8 + Math.sin(x * 0.4) * 0.6, top = Math.max(POOL, G(x, z) + 0.1) + 0.1 + R() * 0.2, w = 0.9 + R() * 0.5; list.push({ x, z, y: top - 1.2, w, h: 1.2, d: w * 0.8, yaw: R() * 3, seed: seed++, wet: top - 0.3, hex: pick([0x9c917c, 0xa89b84, 0x948a78], R) }); }
  }
  for (const [part, z] of [[list.filter((q) => q.z < zc), -790], [list.filter((q) => q.z >= zc), -750]] as [Rock[], number][]) if (part.length) {
    c.draw(CX, z, (o) => rocks(o, part, 3));
    for (const q of part) if (q.w > 1.2 && q.z < JOIN - 2) c.box(q.x, q.y, q.z, q.w * 0.75, q.h * 0.9, q.d * 0.75, q.yaw);
  }

  const plants: Plant[] = [], P2 = c.rng('plants');
  const add = (kind: Plant['kind'], x: number, z: number, s: number, color?: number) => plants.push({ kind, x, z, y: Y(x, z) - 0.05, scale: s, ...(color ? { color } : {}) });
  const meadow = (x0: number, x1: number, z0: number, z1: number, step: number) => {
    for (let z = z0; z < z1; z += step) for (let x = x0; x < x1; x += step) {
      const px = x + P2() * step, pz = z + P2() * step, y = Y(px, pz), h = y - level(pz);
      if (h < 0.12 || (pz > -760 && pz > endS(px) - 2) || Math.hypot(px + 893, pz + 745) < 4 || Math.hypot(px + 912, pz + 749) < 5 || (pz < -747 && px < -895 && pz > -760 && Math.abs(pz - (-749 - (-912 - px) * 0.22)) < 3) || gapAt(px, pz) < 1.2 || (Math.abs(y - G(px, pz)) < 0.1 && h > 2)) continue;
      const n = noise(px / 9, pz / 9, 31), r2 = P2();
      if (h < 0.7) { if (r2 < 0.35) add('fountain', px, pz, 0.55 + P2() * 0.35); else if (r2 < 0.45) add('reed', px, pz, 0.5 + P2() * 0.3); continue; }
      if (n < 0.36) continue;
      if (r2 < 0.22) c.plant('grasses', px, pz, { w: 1.2, h: 0.6 + P2() * 0.3, use: 'native' });
      else if (r2 < 0.6) add('fountain', px, pz, 0.7 + P2() * 0.5);
      else if (r2 < 0.8) add(P2() < 0.3 ? 'drift_cone' : 'cone', px, pz, 0.9 + P2() * 0.4, noise(px / 6, pz / 6, 8) < 0.65 ? 0xc8a434 : 0xbc84ae);
      else if (r2 < 0.86) add('salvia', px, pz, 1.1, 0x6a6290);
    }
  };
  meadow(NW + 4, NE - 1, -807, zF(FN, CX) - 1.8, 1.7 / Math.sqrt(c.scale));
  if (south) meadow(SW + 4, SE - 1, zF(FS, CX) + 1, SS - 3, 1.9 / Math.sqrt(c.scale));
  c.copies(plants);
  c.clearTrees([[-895, -800], [NE, -806], [NE, -778], [-895, -778]]);
  if (south) c.clearTrees([[SW, zF(FS, CX)], [SE, zF(FS, CX)], [SE, SS], [SW, SS]]);
  c.tree(-866, -789, { species: 'cypress', height: 10 });
  c.tree(-898, -786, { species: 'maple', height: 9 });
  if (south) { c.tree(-861, -744, { species: 'cypress', height: 10 }); c.tree(-862.5, -735, { species: 'elm', height: 10 }); c.tree(-899, -733, { species: 'oak', height: 10 }); }
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  abutments: [{ end: 1, face: [[W0, -755.7], [W1, -755.7]], mouth: [[CX - HALF, -755.7], [CX + HALF, -755.7]] }],
  
  water: { depth: 0.6, channel },
  build,
};
