import { area, clamp, lerp, noise, rng, smooth } from '../../util.ts';
import { across, heightOn, sections, stretchesOf } from '../course.ts';
import { RIM, SHORE, quad, surface, type Channel, type Creek, type Finish, type Kit, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';
import { WATER_DRAWS, pinned } from '../water.ts';
import { wayGapOf } from '../way-gap.ts';
import { segment as basin } from './ct-basin.ts';
import { Plant as Tuft, SCRUB, plant as tuft } from '../../infra/earthworks/shared.ts';
import { banks as bankKit } from '../kit/index.ts';

type P = number[];
type C3 = [number, number, number];

const BASE: Record<string, number> = { concrete: 0xa39e94, precast: 0xb0aa9d, tinted: 0xd0d0d0, stone: 0xaca290, ballast: 0x707071, earth: 0x6a5a48, rockface: 0x8f8a80, painted: 0xe0e0e0, matte: 0xe0e0e0, lamp: 0xe0e0e0, steel: 0xe0e0e0 };
const lin = (h: number) => [h >> 16, (h >> 8) & 255, h & 255].map((v) => Math.pow(v / 255, 2.2));
const MUL = new Map<string, Map<number, P>>();
const mulOf = (layer: string, hex: number) => {
  let L = MUL.get(layer);
  if (!L) MUL.set(layer, (L = new Map()));
  let m = L.get(hex);
  if (!m) { const b = lin(BASE[layer] ?? 0xd0d0d0), c = lin(hex); L.set(hex, (m = c.map((v, i) => Math.min(1.99, v / b[i]) * 128))); }
  return m;
};
const sc3 = (c: ArrayLike<number>, f: number): C3 => [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)];
function coat(k: Kit, layer: string, hex: number, s = 1, wear = 0.3) {
  k.paint(layer, 0xffffff, 1, wear);
  if (k.layer === 2) layer = 'tinted';
  tone(k, layer, hex, s);
  return layer;
}
function tone(k: Kit, layer: string, hex: number, s = 1) { k.c = sc3(mulOf(layer, hex), s); }
const ROCK = 'rockface', LEDGE = 'stone';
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
  const T: C3 = sc3(C, typeof s === 'number' ? s : 1);
  k.c = T;
  for (let i = 0; i < 4; i++) {
    const q = p[i];
    if (typeof s !== 'number') { const f = s[i]; T[0] = Math.min(255, C[0] * f); T[1] = Math.min(255, C[1] * f); T[2] = Math.min(255, C[2] * f); }
    k.v(q[0], q[1], q[2], nx, ny, nz, uv ? uv[i][0] : flat ? q[0] : (q[0] * nz - q[2] * nx) / hl, uv ? uv[i][1] : flat ? -q[2] : q[1]);
  }
  k.c = C;
  if (flip) k.idx.push(i0, i0 + 3, i0 + 2, i0, i0 + 2, i0 + 1); else k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}

interface Rock { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; seed: number; hex?: number; k?: number; wet?: number; tilt?: number; rough?: number; cells?: number }
const BUFF = [0xb8a583, 0xae9c7e, 0xbcae8e, 0x9c917c, 0xb49c78, 0xa8a090, 0xbca07a, 0xa39a8a];

const FACES: P[][] = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]]];
const GRIDS: number[][] = [];
const gridOf = (c: number) => (GRIDS[c] ??= Array.from({ length: c + 1 }, (_, i) => { const t = (i / c) * 2 - 1; return c > 2 ? Math.sign(t) * Math.pow(Math.abs(t), 0.8) : t; }));
const DI = [0, 1, 1, 0], DJ = [0, 0, 1, 1];
const J8 = new Float64Array(24), CUT = new Float64Array(24), PT = new Float64Array(75), CL = new Float64Array(75), NN = new Float64Array(48), SEEN = new Int32Array(25);

function boulder(k: Kit, r: Rock, n: number, k0 = 1, k1 = 1) {
  const R = rng(r.seed), hx = (r.w * k0) / 2, hy = (r.h * k1) / 2, hz = (r.d * k0) / 2, m = Math.min(hx, hy, hz);
  const rough = r.rough ?? 1;
  for (let i = 0; i < 24; i += 3) { J8[i] = (R() - 0.5) * 0.5 * rough; J8[i + 1] = (R() - 0.5) * 0.35 * rough; J8[i + 2] = (R() - 0.5) * 0.5 * rough; }
  for (let i = 0; i < 6; i++) {
    const sx = i % 2 ? 1 : -1, sz = i % 4 < 2 ? 1 : -1;
    let a = sx * (0.5 + R()), b = i < 4 ? 0.2 + R() * 0.9 : 1, c = sz * (0.5 + R());
    if (i >= 4) { a *= 0.5; c *= 0.4; }
    const l = Math.hypot(a, b, c); a /= l; b /= l; c /= l;
    CUT[i * 4] = a; CUT[i * 4 + 1] = b; CUT[i * 4 + 2] = c; CUT[i * 4 + 3] = Math.abs(a) * hx + Math.abs(b) * hy + Math.abs(c) * hz - m * (0.25 + R() * 0.55) * rough;
  }
  const cs = Math.cos(r.yaw), sn = Math.sin(r.yaw), tilt = (R() - 0.5) * 0.2, tl = r.tilt ?? tilt, ct = Math.cos(tl), st = Math.sin(tl);
  const o1 = R() * 100, o2 = R() * 100, base = BUFF[Math.floor(R() * BUFF.length)], K = (r.k ?? 1) * (0.88 + R() * 0.22);
  const q = 2.2 / Math.max(0.5, m * 1.6), amp = m * 0.28 * rough;
  const layer = coat(k, ROCK, r.hex ?? base, K, 0.3), dry = mulOf(layer, r.hex ?? base), damp = mulOf(layer, 0x7d705c);
  const most = Math.max(hx, hy, hz), grid = (e: number) => gridOf(n > 2 ? clamp(Math.round((n * e) / most + 0.4), 2, n) : n);
  const GX = grid(hx), GY = grid(hy), GZ = grid(hz), C: C3 = [0, 0, 0], idx = k.idx, wet = r.wet;
  k.c = C;
  for (let f = 0; f < 5; f++) {
    const F = FACES[f], N = F[0], U = F[1], W = F[2], GU = U[0] ? GX : U[1] ? GY : GZ, GW = W[0] ? GX : W[1] ? GY : GZ, S = GU.length, nu = S - 1, nw = GW.length - 1;
    const su = Math.abs(U[0]) * hx + Math.abs(U[1]) * hy + Math.abs(U[2]) * hz, sw = Math.abs(W[0]) * hx + Math.abs(W[1]) * hy + Math.abs(W[2]) * hz;
    for (let j = 0, e = 0; j <= nw; j++) for (let i = 0; i <= nu; i++, e += 3) {
      const a = GU[i], b = GW[j], px = N[0] + U[0] * a + W[0] * b, py = N[1] + U[1] * a + W[1] * b, pz = N[2] + U[2] * a + W[2] * b;
      let x = px * hx, y = py * hy, z = pz * hz;
      for (let c = 0; c < 24; c += 4) { const o = x * CUT[c] + y * CUT[c + 1] + z * CUT[c + 2] - CUT[c + 3]; if (o > 0) { x -= CUT[c] * o; y -= CUT[c + 1] * o; z -= CUT[c + 2] * o; } }
      const tx = (px + 1) / 2, ty = (py + 1) / 2, tz = (pz + 1) / 2;
      for (let c = 0; c < 8; c++) {
        const w = (c & 1 ? tx : 1 - tx) * (c & 2 ? ty : 1 - ty) * (c & 4 ? tz : 1 - tz) * m;
        x += J8[c * 3] * w; y += J8[c * 3 + 1] * w; z += J8[c * 3 + 2] * w;
      }
      if (n > 1) { x += (noise(y * q + o1, z * q, 3) - 0.5) * amp; y += (noise(x * q + o2, z * q, 5) - 0.5) * amp * 0.8; z += (noise(x * q, y * q + o1, 7) - 0.5) * amp; }
      const X = x * ct - y * st, wy = r.y + hy + (x * st + y * ct);
      PT[e] = r.x + X * cs + z * sn; PT[e + 1] = wy; PT[e + 2] = r.z - X * sn + z * cs;
      let s = K * (0.5 + 0.5 * Math.min(1, ((y / hy + 1) / 2) * 1.4)), M = dry;
      if (wet !== undefined && wy < wet + 0.3) { const t = clamp((wet + 0.3 - wy) / 0.28, 0, 1); s *= 1 - 0.3 * t; if (t > 0.5) M = damp; }
      CL[e] = Math.min(255, M[0] * s); CL[e + 1] = Math.min(255, M[1] * s); CL[e + 2] = Math.min(255, M[2] * s);
    }
    for (let j = 0, e = 0; j < nw; j++) for (let i = 0; i < nu; i++, e += 3) {
      const A = (j * S + i) * 3, B = A + 3, D = A + S * 3, E = D + 3;
      const ux = PT[E] - PT[A], uy = PT[E + 1] - PT[A + 1], uz = PT[E + 2] - PT[A + 2], vx = PT[D] - PT[B], vy = PT[D + 1] - PT[B + 1], vz = PT[D + 2] - PT[B + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      NN[e] = x / l; NN[e + 1] = y / l; NN[e + 2] = z / l;
    }
    if (n > 2) SEEN.fill(-1, 0, S * GW.length);
    for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) {
      const o = (j * nu + i) * 3, ox = NN[o], oy = NN[o + 1], oz = NN[o + 2];
      let v0 = 0, v1 = 0, v2 = 0;
      for (let c = 0; c < 4; c++) {
        const di = DI[c], dj = DJ[c], I = i + di, J = j + dj, id = J * S + I, e = id * 3;
        let nx = ox, ny = oy, nz = oz, share = false;
        if (n > 2) {
          let x = 0, y = 0, z = 0;
          share = true;
          for (let b = J - 1; b <= J; b++) for (let a = I - 1; a <= I; a++) {
            if (a < 0 || b < 0 || a >= nu || b >= nw) continue;
            const g = (b * nu + a) * 3;
            if (NN[g] * ox + NN[g + 1] * oy + NN[g + 2] * oz > 0.8) { x += NN[g]; y += NN[g + 1]; z += NN[g + 2]; } else share = false;
          }
          const l = Math.hypot(x, y, z) || 1;
          nx = x / l; ny = y / l; nz = z / l;
        }
        let v = share ? SEEN[id] : -1;
        if (v < 0) {
          C[0] = CL[e]; C[1] = CL[e + 1]; C[2] = CL[e + 2];
          v = k.v(PT[e], PT[e + 1], PT[e + 2], nx, ny, nz, GU[I] * su + o1, GW[J] * sw + o2);
          if (share) SEEN[id] = v;
        }
        if (c === 0) v0 = v; else if (c === 1) v1 = v; else if (c === 2) v2 = v; else idx.push(v0, v1, v2, v0, v2, v);
      }
    }
  }
}

function rocks(o: Sink, list: Rock[], fine = 4, cast = 0.6, afar = 2.2) {
  for (const r of list) {
    const big = r.w * r.h;
    if (o.lod) { if (big > afar) boulder(o.mid, r, 1); continue; }
    if (big > cast || (!o.near && big > 0.6)) boulder(o.mid, r, 1, 0.92, 0.94);
    if (o.near) boulder(o.fine(r.x, r.z), r, r.cells ?? (big > 1.2 ? fine : big > 0.5 ? Math.max(2, fine - 1) : big > 0.16 ? 2 : 1));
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
  const g = 0.007, e = Math.min(0.02, (d - c) * 0.18, (b - a) * 0.18);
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
  const ru = (R() - 0.5) * 0.3, rv = (R() - 0.5) * 0.3;
  V(i[0], ru - 0.2, rv - 0.15, 0.93); V(i[1], ru + 0.2, rv - 0.15, 0.93); V(i[2], ru + 0.2, rv + 0.2, 1.03); V(i[3], ru - 0.2, rv + 0.2, 1.03);
  V(o[0], -0.9, -0.5, 0.72); V(o[1], 0.9, -0.5, 0.72); V(o[2], 0.9, 0.9, 0.9); V(o[3], -0.9, 0.9, 0.9);
  k.c = C;
  const Q = (p: number, q: number, r: number, t: number) => { if (flip) k.idx.push(i0 + p, i0 + t, i0 + r, i0 + p, i0 + r, i0 + q); else k.idx.push(i0 + p, i0 + q, i0 + r, i0 + p, i0 + r, i0 + t); };
  Q(0, 1, 2, 3); Q(3, 2, 6, 7);
  if (cheap) Q(1, 5, 6, 2); else { Q(4, 0, 3, 7); Q(1, 5, 6, 2); Q(4, 5, 1, 0); }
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
    let ch = (0.14 + Math.floor(R() * 4) * 0.055) * sc;
    if (top - (y + ch) < 0.12) ch = top - y;
    for (let u = u0 - R() * 0.5 * sc; u < u1;) {
      let len = (0.25 + R() * 0.6) * sc;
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
      const seg = r.arch ? (o.lod ? 3 : 8) : 1;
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

const GRASS: Finish = { layer: 'turf', ground: 'grass' }, DIRT: Finish = { layer: 'earth', ground: 'dirt', k: 0.85 }, BED: Finish = { layer: 'earth', tint: 0x8a8478, k: 0.55, wear: 0 };

function thin(l: ArrayLike<number>[], tol: number, a = 0, b = l.length - 1, out: number[] = [a]) {
  const A = l[a], B = l[b], dx = B[0] - A[0], dz = B[1] - A[1], L = dx * dx + dz * dz || 1;
  let far = tol, at = -1;
  for (let i = a + 1; i < b; i++) {
    const px = l[i][0] - A[0], pz = l[i][1] - A[1], t = clamp((px * dx + pz * dz) / L, 0, 1), d = Math.hypot(px - dx * t, pz - dz * t);
    if (d > far) { far = d; at = i; }
  }
  if (at < 0) out.push(b); else { thin(l, tol, a, at, out); thin(l, tol, at, b, out); }
  return out;
}

class Land {
  G: V3[][]; ring: XZ[] = []; pos: number[] = []; idx: number[] = [];
  constructor(rows: number, cols: number, at: (i: number, j: number) => XZ, y: (x: number, z: number) => number, tol: number) {
    const A: XZ[][] = [];
    for (let i = 0; i <= rows; i++) { const r: XZ[] = []; for (let j = 0; j <= cols; j++) r.push(at(i, j)); A.push(r); }
    const side = (l: [number, number][]) => {
      const p = l.map(([i, j]) => A[i][j]), K = thin(p, tol);
      for (let n = 1; n < K.length; n++) {
        const a = p[K[n - 1]], b = p[K[n]], dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1;
        this.ring.push(a);
        for (let e = K[n - 1] + 1; e < K[n]; e++) { const t = clamp(((p[e][0] - a[0]) * dx + (p[e][1] - a[1]) * dz) / L, 0, 1); A[l[e][0]][l[e][1]] = [a[0] + dx * t, a[1] + dz * t]; }
      }
    };
    const run = (n: number, f: (e: number) => [number, number]) => Array.from({ length: n + 1 }, (_, e) => f(e));
    side(run(cols, (e) => [0, e])); side(run(rows, (e) => [e, cols])); side(run(cols, (e) => [rows, cols - e])); side(run(rows, (e) => [rows - e, 0]));
    this.G = A.map((r) => r.map(([x, z]): V3 => { const h = y(x, z); this.pos.push(x, h, z); return [x, h, z]; }));
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; this.idx.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  draw(o: Sink, fin: (x: number, z: number, y: number) => Finish, lush: (x: number, z: number) => number) {
    const g = this.G, R = g.length - 1, C = g[0].length - 1, st = o.lod ? 4 : 1, S = C + 1;
    const cut = (n: number) => { const l: number[] = []; for (let i = 0; i < n; i += st) l.push(i); l.push(n); return l; };
    const I = cut(R), J = cut(C), N = new Float64Array(S * (R + 1) * 3), LU = new Float64Array(S * (R + 1) * 2);
    for (const i of I) for (const j of J) {
      const a = g[Math.max(0, i - 1)][j], b = g[Math.min(R, i + 1)][j], c = g[i][Math.max(0, j - 1)], d = g[i][Math.min(C, j + 1)];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1), e = i * S + j, p = g[i][j];
      N[e * 3] = nx / l; N[e * 3 + 1] = ny / l; N[e * 3 + 2] = nz / l;
      const u = lush(p[0], p[2]);
      LU[e * 2] = u; LU[e * 2 + 1] = u ? (noise(p[0] / 7, p[2] / 7, 63) - 0.5) * 0.5 * u : 0;
    }
    const T: C3 = [0, 0, 0], id = [0, 0, 0, 0];
    for (let a = 0; a + 1 < I.length; a++) for (let b = 0; b + 1 < J.length; b++) {
      const A = g[I[a]][J[b]], B = g[I[a + 1]][J[b]], E = g[I[a + 1]][J[b + 1]], D = g[I[a]][J[b + 1]];
      const x = (A[0] + E[0]) / 2, y = (A[1] + E[1]) / 2, z = (A[2] + E[2]) / 2, f = fin(x, z, y);
      const r = Math.abs(B[1] - D[1]) < Math.abs(A[1] - E[1]) - 0.05 ? 3 : 0;
      id[r] = I[a] * S + J[b]; id[(r + 1) & 3] = I[a + 1] * S + J[b]; id[(r + 2) & 3] = I[a + 1] * S + J[b + 1]; id[(r + 3) & 3] = I[a] * S + J[b + 1];
      const m = surface(o, f, x, z), c0 = m.c, i0 = m.n, P = this.pos;
      m.c = T;
      for (let e = 0; e < 4; e++) {
        const n = id[e], q = n * 3, l = f === GRASS ? LU[n * 2] : 0, v = f === GRASS ? LU[n * 2 + 1] : 0;
        T[0] = c0[0] * (1 - 0.26 * l + v); T[1] = c0[1] * (1 - 0.36 * l + v * 0.6); T[2] = c0[2] * (1 - 0.5 * l);
        m.v(P[q], P[q + 1], P[q + 2], N[q], N[q + 1], N[q + 2], P[q], P[q + 2]);
      }
      m.c = c0;
      const p0 = id[0] * 3, p1 = id[1] * 3, p2 = id[2] * 3, p3 = id[3] * 3;
      if ((P[p2 + 2] - P[p0 + 2]) * (P[p3] - P[p1]) - (P[p2] - P[p0]) * (P[p3 + 2] - P[p1 + 2]) >= 0) m.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
      else m.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
    }
  }
}

const wilds = (c: Creek) => bankKit.styleFor(c).ground === 'blend';

function sward(c: Creek, x0: number, x1: number, z0: number, z1: number, per: number, max: number, where: (x: number, z: number, a: number) => P | null) {
  const R = c.rng(`sward${z0}`), share = c.quality === 'medium' ? 0.6 : 1, n = Math.round((x1 - x0) * (z1 - z0) * per * share), T: number[] = [];
  for (let i = 0; i < n; i++) {
    if (T.length >= max * share * 8) break;
    const x = lerp(x0, x1, R()), z = lerp(z0, z1, R()), a = R(), b = R(), d = R(), q = where(x, z, a);
    if (!q) continue;
    const y = q[3];
    const drift = smooth(0.45, 0.7, noise(x / 5, z / 5, 61)) * q[2], e = (b * 91.7) % 1;
    const straw = q[2] > 0 ? smooth(0.55, 0.8, noise(x / 9, z / 9, 15)) * 0.3 : 0;
    const cell = b < drift * 0.35 ? Tuft.Goldenrod : b < drift * 0.8 + q[2] * 0.08 ? Tuft.Forb : e < 0.02 + straw ? Tuft.Dry : e < 0.2 + straw ? Tuft.Seeded : Tuft.Grass;
    const h = q[1] * (0.7 + d * d * 0.7) * (0.75 + 0.5 * noise(x / 6, z / 6, 62)) * (0.55 + 0.45 * Math.min(1, q[0]));
    T.push(x, y - 0.1, z, cell, b * 40, h, cell >= Tuft.Goldenrod ? 1.1 : 1.9 + e * 0.5, 0.8 + 0.35 * noise(x / 7, z / 7, 63) + 0.15 * ((b * 7.3) % 1));
  }
  if (T.length) c.draw((x0 + x1) / 2, (z0 + z1) / 2, (o) => {
    if (o.lod) return;
    const k = o.own(SCRUB);
    for (let i = 0; i < T.length; i += 8) tuft(k, T[i], T[i + 1], T[i + 2], T[i + 3], T[i + 4], T[i + 5], T[i + 6], T[i + 7]);
  });
}

function keys(K: number[][], t: number) {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (t <= K[i][0]) return lerp(K[i - 1][1], K[i][1], smooth(K[i - 1][0], K[i][0], t));
  return K[K.length - 1][1];
}
const pick = <T>(l: readonly T[], R: () => number) => l[Math.floor(R() * l.length) % l.length];

function walkStrips(c: Creek, list: [P[], P[]][]) {
  const pos: number[] = [], idx: number[] = [];
  for (const [A, B] of list) {
    const fits = (a: number, b: number) => {
      const E = A[a], F = A[b], dx = F[0] - E[0], dz = F[2] - E[2], L = dx * dx + dz * dz || 1;
      for (let i = a + 1; i < b; i++) for (const S of [A, B]) {
        const t = ((A[i][0] - E[0]) * dx + (A[i][2] - E[2]) * dz) / L, u = S[a], v = S[b], w = S[i];
        if (Math.hypot(lerp(u[0], v[0], t) - w[0], lerp(u[2], v[2], t) - w[2]) > 0.06 || Math.abs(lerp(u[1], v[1], t) - w[1]) > 0.015) return false;
      }
      return true;
    };
    let n = pos.length / 3;
    pos.push(...A[0], ...B[0]);
    for (let a = 0, b = 1; b < A.length; a = b, b++, n += 2) {
      while (b + 1 < A.length && fits(a, b + 1)) b++;
      pos.push(...A[b], ...B[b]); idx.push(n, n + 2, n + 3, n, n + 3, n + 1);
    }
  }
  c.mesh(pos, idx);
}

function basinSheet() {
  try { const b = pinned('ct-basin', basin); return !!b?.active && b.lining === false && !!b.water?.channel; } catch { return false; }
}

export const beside: { sheet?: boolean } = {};
const EDGE_Z = -617.5, EDGE_W = -884;
const EDGE = [-910.33, -899.98, -889.64, -879.29, -868.94, -868.04, -865.82, -862.86, -860.64, -859.74, -857.02, -854.3];
function edgeOf(ground: (x: number, z: number) => number) {
  const Y = EDGE.map((x) => {
    const out = Math.max(x - EDGE[8], EDGE[5] - x);
    return out <= 0 ? POOL - 0.02 : Math.max(ground(x, EDGE_Z), Math.min(POOL + 0.3, POOL + out * 0.25));
  });
  return (x: number) => {
    let i = 1;
    while (i < EDGE.length - 1 && x > EDGE[i]) i++;
    return lerp(Y[i - 1], Y[i], clamp((x - EDGE[i - 1]) / (EDGE[i] - EDGE[i - 1]), 0, 1));
  };
}
function hem(o: Sink, line: P[], to: number[], n: P) {
  const m = surface(o, GRASS, line[0][0], line[0][2]), up = [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], q = [a, b, [b[0], to[i + 1], b[2]], [a[0], to[i], a[2]]], uv = q.map((p) => [p[0] + p[2], p[1]]);
    quad(m, q, n, uv, up); quad(m, q, [-n[0], 0, -n[2]], uv, up);
  }
}

type Plant = Parameters<Creek['copies']>[0][number];
const LEAF = [0x3f5c26, 0x4c6c2a, 0x5c7a2e, 0x6e8232, 0x848a3a, 0x9a9244];
function sprig(list: Plant[], R: () => number, x: number, y: number, z: number, wet: boolean, lush = 1, bloom = 1, grass = 0) {
  const put = (kind: Plant['kind'], w: number, h: number, color?: number, dx = 0, dz = 0, sink = 0.06) => list.push({ kind, x: x + dx, y: y - sink, z: z + dz, sx: w, sy: h, sz: w, ...(color ? { color } : {}) });
  const v = (0.75 + R() * 0.55) * lush, tall = 0.7 + noise(x / 8, z / 8, 11) * 0.65, kind = noise(x / 6, z / 6, 14), zone = noise(x / 6, z / 6, 13), hue = noise(x / 14 + 3, z / 14, 12), r = R();
  const leaf = LEAF[clamp(Math.floor((noise(x / 9, z / 9, 15) * 1.8 - 0.4 + (R() - 0.5) * 0.5) * LEAF.length), 0, LEAF.length - 1)];
  if (!wet && zone > 0.6 && r < 0.7 * bloom) {
    const col = hue < 0.72 ? (r < 0.3 ? 0xc8a434 : 0xc4982e) : 0xbc84ae;
    put('drift_cone', v * (0.7 + R() * 0.25), v * (1.1 + R() * 0.25), col, 0, 0, 0.1);
    return;
  }
  const q = R() - grass - (wet ? 0.15 : 0);
  if (q < kind * 0.22) put('reed', v * 1.1, v * 0.75 * tall);
  else if (q < 0.72) put('drift_salvia', v * 1.15, v * 1.3 * tall, leaf, 0, 0, 0.14);
  else put('drift_shasta', v * 1.0, v * 1.3 * tall, leaf, 0, 0, 0.16);
}

const OLD = [0x8a7f72, 0x7f756a, 0x95897a, 0x766d62, 0x8c7e6e, 0x9a9084];
const NEW = [0xc9b48c, 0xc2ab84, 0xd2bf9a, 0xbba684, 0xc9ae86];
const TAN = [0xc8a468, 0xbf9a60, 0xccae78, 0xb89460, 0xc49c66, 0xbfa478];
const TRIM = 0xd0c6b0, DARK = 0x5a5248, WET = 0x6a5e4e;
const POOL = -4.15, TOPW = -2.5;
const CX = -857.9;
const WING = 3.3, HALF = 1.25, DEEP = 1.5, RISE = 1.05, RINGT = 0.36;

const FALLS = [[-604.2, -2.95], [-606.4, -3.38], [-608.7, -3.74], [-611, -3.99], [-613, POOL]];
const RUNF = WATER_DRAWS.steps ? 0.55 : 0.4;
const above = (i: number) => (i ? FALLS[i - 1][1] : TOPW);
function level(z: number) {
  let y = TOPW;
  for (let i = 0; i < FALLS.length; i++) { const fz = FALLS[i][0], l = FALLS[i][1]; if (z >= fz) return y; if (z > fz - RUNF) return lerp(y, l, (fz - z) / RUNF); y = l; }
  return y;
}
const W = [[-623, -869.5, 5.5], [-619, -867.5, 5.2], [-617, -865, 4.4], [-614.5, -862.8, 3.0], [-613, -861.8, 2.2], [-610.7, -860.5, 1.8], [-608.3, -859.3, 1.6], [-606, -858.4, 1.45], [-604, CX, 1.35], [-602.8, CX, 1.1], [-600.5, CX, 1.1]];
const HEAD = -600.5;
const UNDER = -599;
const MX = -858.6, MZ = -595;
const WX = W.map((k) => [k[0], k[1]]), WW = W.map((k) => [k[0], k[2]]);
const midX = (z: number) => keys(WX, z), halfW = (z: number) => keys(WW, z);
const JOIN = -623;
function off(x: number, z: number) {
  if (z > HEAD) return Math.hypot(Math.max(0, Math.abs(x - CX) - 1.1), z - HEAD);
  if (z <= W[0][0]) return Math.abs(x - W[0][1]) - W[0][2];
  let i = 1;
  while (z > W[i][0]) i++;
  const a = W[i - 1], b = W[i], t = smooth(a[0], b[0], z);
  return Math.abs(x - lerp(a[1], b[1], t)) - lerp(a[2], b[2], t);
}

interface Lip { x0: number; x1: number; dz: number; wet: boolean }
const PLAN: number[][][] = [
  [[0.08, 0, 0], [0.5, 0.1, 1], [0.08, 0, 0], [0.28, -0.15, 1], [0.06, 0, 0]],
  [[0.08, 0.1, 0], [0.3, 0.25, 1], [0.1, 0.05, 0], [0.46, -0.2, 1], [0.06, 0, 0]],
  [[0.06, 0, 0], [0.52, -0.2, 1], [0.08, 0.05, 0], [0.28, 0.2, 1], [0.06, 0, 0]],
  [[0.06, 0, 0], [0.36, 0.2, 1], [0.08, 0, 0], [0.44, -0.15, 1], [0.06, 0, 0]],
  [[0.08, 0, 0], [0.4, -0.15, 1], [0.09, 0.05, 0], [0.22, 0.2, 1], [0.06, 0.1, 0], [0.15, 0, 1]],
];

const CRESTS: XZ[][] = [[[-860.067, -604.072], [-858.674, -603.985], [-857.154, -604.415], [-855.761, -604.328]], [[-860.734, -606.396], [-858.913, -606.643], [-856.21, -605.847]], [[-861.804, -608.649], [-858.431, -608.646], [-856.974, -609.338]], [[-863.179, -611.476], [-861.408, -610.895], [-859.586, -611.069], [-857.942, -610.676]], [[-864.8, -612.559], [-861.3, -613.177], [-860.05, -612.95], [-858.8, -613.285]]];
const crest = (i: number, x: number) => {
  const K = CRESTS[i];
  let j = 1;
  while (j < K.length - 1 && x > K[j][0]) j++;
  return lerp(K[j - 1][1], K[j][1], (x - K[j - 1][0]) / (K[j][0] - K[j - 1][0]));
};
const LIPS: Lip[][] = FALLS.map(([z], i) => {
  const m = midX(z), h = halfW(z) + 0.1;
  let x = m - h;
  return PLAN[i].map(([s, dz, w]) => { const x1 = x + s * 2 * h, q = { x0: x, x1, dz: WATER_DRAWS.steps ? z - crest(i, (x + x1) / 2) : (dz + 0.2) * 0.6, wet: !!w }; x = x1; return q; });
});
const STONES = FALLS.slice(0, 4).flatMap(([z, l], i) => [[i % 2 ? -0.55 : 0.5, 1.35, 0.3], [i % 2 ? 0.75 : -0.7, 1.0, 0.22]].map(([s, d, r]) => ({ at: [midX(z - d) + s * halfW(z - d), z - d] as XZ, r, top: l + 0.12 })));

function channel(d: Channel, _: number, near: [boolean, boolean]): Partial<Channel> {
  const S = stretchesOf('ct-stone')[0], q0 = sections(S, { active: true }, 'lowered')[0];
  const e0 = across(q0.st, -q0.halves[0].o[SHORE]), w0 = across(q0.st, q0.halves[1].o[SHORE]);
  const back = (p: XZ): XZ => [p[0] - q0.st.nz * 0.5, p[1] + q0.st.nx * 0.5];
  const live = near[0], L: XZ[] = live ? [back(w0), w0] : [], R: XZ[] = live ? [back(e0), e0] : [];
  for (let z = live ? -614.5 : JOIN; z <= UNDER + 0.01; z += 0.5) { const m = midX(z), h = halfW(z); L.push([m - h, z]); R.push([m + h, z]); }
  const edge = (l: XZ[]) => { const k = live ? 1 : 0; return [...l.slice(0, k), ...thin(l, 0.06, k).map((i) => l[i])]; };
  const ring = [...edge(R), ...edge(L).reverse()];
  const st = (z: number, l: number, depth: number, speed: number, rough: number) => ({ at: [-860, z] as XZ, level: l, depth, speed, rough });
  const course = [st(UNDER + 0.5, TOPW, 0.25, 0.3, 0.3), st(-602.5, TOPW, 0.25, 0.5, 0.4)];
  FALLS.forEach(([z, l], i) => { course.push(st(z, above(i), 0.15, 1.2, 0.8), st(z - RUNF, l, 0.3, 0.9, 0.8)); if (i < FALLS.length - 1) course.push(st(z - 1.4, l, 0.3, 0.6, 0.6)); });
  course.push(st(-615, POOL, 0.6, 0.4, 0.6), st(live ? -620 : JOIN, POOL, d.course[0].depth ?? 1, 0.1, 0.25));
  return {
    kind: 'creek', edge: 'stone', extend: 0.3, edges: [],
    outline: [area(ring) < 0 ? ring.reverse() : ring], course,
    replaces: live ? [[-872, -613.8], w0, e0, [-852, -622], [-852, -587], [-872, -587]] : [[-875, JOIN], [-864, JOIN], [-861, -621], [-852, -622], [-852, -587], [-875, -587]],
    steps: FALLS.map(([, l], i) => {
      return { kind: 'step' as const, drop: +(above(i) - l).toFixed(2), run: RUNF, line: CRESTS[i] };
    }),
    covers: [{ outline: [[CX - 2, -602.8], [CX + 2, -602.8], [CX + 2, UNDER + 0.5], [CX - 2, UNDER + 0.5]], under: -1.0, top: -0.5 }],
  };
}

const FOAM = 0xd0d6d6;
function spill(o: Sink, x0: number, x1: number, z: number, ahead: number, up: number, l: number, Q: () => number) {
  const m = (x0 + x1) / 2, h = (x1 - x0) / 2 + 0.04, drop = up - l, ph = Q() * 40;
  const prof = [[-0.12 - ahead, 0.25, 0], [0.06, 0.02, 0.3], [0.2, 0.14, 0.65], [0.33, 0.4, 0.85], [0.42, 0.7, 1], [0.47, 1.12, 1.05]];
  const curtain = (k: Kit, n: number, rows: number[][], out: number) => {
    const L = coat(k, 'tinted', FOAM, 1, 0), i0 = k.n, S = n + 1;
    rows.forEach(([r, t, g], e) => {
      for (let j = 0; j <= n; j++) {
        const u = (j / n) * 2 - 1, x = m + u * h * (1 + 0.04 * t), rim = 1 - smooth(0.72, 1.02, Math.abs(u));
        const broad = noise(x * 3.2 + ph, 1.5, 6), fine = noise(x * 22 + ph, t * 1.5, 5), mid = noise(x * 9 + ph, t * 2.5 + 4, 7);
        const flow = 0.35 + 0.65 * smooth(0.28, 0.62, broad), st = smooth(0.3, 0.72, 0.6 * fine + 0.4 * mid + t * 0.12);
        const bulge = ((broad - 0.5) * 0.1 + (mid - 0.5) * 0.04) * clamp(t * 3, 0, 1) - (1 - rim) * 0.06;
        tone(k, L, FOAM, 0.06 + g * flow * (0.18 + 1.6 * st) * (0.3 + 0.7 * rim));
        k.v(x, up - t * drop - (1 - rim) * 0.03, z - r - bulge - out, 0, e > 1 ? 0.8 : 1, e > 1 ? -0.6 : 0, x * 0.5, (up - t * drop) * 0.2);
      }
    });
    for (let e = 0; e < rows.length - 1; e++) for (let j = 0; j < n; j++) { const a = i0 + e * S + j, b = a + S; k.idx.push(a, b + 1, b, a, a + 1, b + 1); }
  };
  curtain(o.flat, Math.max(4, Math.round(h * 10)), [prof[0], prof[1], prof[3], prof[5]], 0);
  if (!o.near) return;
  const f = o.fine(m, z);
  curtain(f, Math.max(10, Math.round(h * 48)), prof, 0.025);
  const L = coat(f, 'tinted', FOAM, 1, 0), foot = z - 0.44, N = Math.round(h * 22);
  for (let i = 0; i < N; i++) {
    const u = (((i + Q()) / N) * 2 - 1) * 0.95, x = m + u * h, flow = smooth(0.28, 0.62, noise(x * 3.2 + ph, 1.5, 6));
    const len = (0.15 + Q() * Q() * 0.6) * (0.5 + 0.5 * flow), w = 0.05 + Q() * 0.07, g = (0.5 + 0.5 * flow) * (0.7 + Q() * 0.4), drift = (Q() - 0.5) * 0.2, c = f.n;
    for (let e = 0; e < 4; e++) {
      const t = e / 3, zz = foot + 0.04 - t * len, cx = x + drift * t, ww = w * (1 - t * 0.5);
      for (const s of [-1, 0, 1]) {
        tone(f, L, FOAM, s ? 0.12 : 0.12 + g * (1 - t) * 0.9);
        f.v(cx + s * ww, l + (s || e === 3 ? -0.01 : 0.012 + 0.01 * (1 - t)), zz, 0, 1, 0, cx + s * ww, zz);
      }
    }
    for (let e = 0; e < 3; e++) for (let j = 0; j < 2; j++) { const a = c + e * 3 + j; f.up(a, a + 3, a + 4); f.up(a, a + 4, a + 1); }
  }
}

function build(c: Creek) {
  if (c.mode !== 'lowered') return;
  const r = c.run, b = c.bridge('osm:way/512991575');
  if (!b) throw new Error('Stone Arch deck missing');
  r.ownEnd(0, { collide: false }); r.ownEnd(1, { collide: false });
  const open = !r.ends[0].closed, sheet = open && (beside.sheet ?? basinSheet()), G = (x: number, z: number) => c.grade(x, z);
  b.claim({ guards: false });

  let A = b.at(0), B = b.at(b.len);
  const flip = B[0] < A[0];
  if (flip) [A, B] = [B, A];
  const dl = Math.hypot(B[0] - A[0], B[2] - A[2]), UX = (B[0] - A[0]) / dl, UZ = (B[2] - A[2]) / dl;
  const t0 = clamp((CX - A[0]) / UX, 0, dl);
  const F: Face = { x: A[0] + UX * t0, z: A[2] + UZ * t0, ux: UX, uz: UZ, nx: UZ, nz: -UX };
  const uOf = (x: number, z: number) => (x - F.x) * UX + (z - F.z) * UZ, wOf = (x: number, z: number) => (x - F.x) * F.nx + (z - F.z) * F.nz;
  const ua = -t0, ub = dl - t0, long = b.len > 4;
  const onDeck = (u: number) => { const t = clamp(u + t0, 0, dl); return b.deck(flip ? dl - t : t); };
  const yA = onDeck(ua), yB = onDeck(ub);

  const HW = b.half[0];
  const walkGap = wayGapOf(c.M, 12, (e) => !e.hidden && !e.bridge && !e.road.id.startsWith('link:'));
  const meet = (w: number): [number, number] => {
    const hit = (u: number) => { const p = fp(F, u, 0, w), st = c.M.ground(p[0], p[2]).st; return !!st && !st.prof && !st.e.road.id.startsWith('link:'); };
    let from = Math.max(ub, 2);
    while (from + 0.5 < ub + 12 && !hit(from + 0.5)) from += 0.5;
    for (let u = Math.max(ub, 2) + Math.floor((from - Math.max(ub, 2)) / 0.05 + 0.5) * 0.05; u < ub + 12; u += 0.05) {
      const p = fp(F, u, 0, w), st = c.M.ground(p[0], p[2]).st;
      if (st && !st.prof && !st.e.road.id.startsWith('link:')) {
        const q = fp(F, u + 1.1, 0, w); return [u + 1.1, c.M.ground(q[0], q[2]).y + 0.012]; }
    }
    const p = fp(F, ub + 1, 0, w); return [ub + 1, G(p[0], p[2]) + 0.03];
  };
  const [[uE0, yE0], [uE1, yE1]] = [meet(-HW), meet(HW)], uE = Math.max(uE0, uE1);
  const west = (w: number): [number, number] => {
    let u = ua - 3;
    for (let e = ua; e > ua - 12; e -= 0.1) { const p = fp(F, e, 0, w), st = c.M.ground(p[0], p[2]).st; if (st && !st.prof && !st.e.road.id.startsWith('link:')) { u = e - 0.5; break; } }
    const q = fp(F, u, 0, w); return [u, c.M.ground(q[0], q[2]).y - 0.01];
  };
  const [[uW0, yW0], [uW1, yW1]] = long ? [west(-HW), west(HW)] : [[0, 0], [0, 0]];
  const uW = long ? Math.min(uW0, uW1) : Math.min(ua - 1, -3.6);
  const gAt = (u: number) => { const p = fp(F, u, 0); return G(p[0], p[2]) + 0.03; };
  const TO: XZ = [-868.6, -601.2], yW = long ? (yW0 + yW1) / 2 : gAt(uW), yE = (yE0 + yE1) / 2;
  const deck = (u: number) => (u < ua ? lerp(yA, yW, clamp((ua - u) / (ua - uW), 0, 1)) : u > ub ? lerp(yB, yE, clamp((u - ub) / (uE - ub), 0, 1)) : onDeck(u));
  const crown = deck(0) + 0.25, spring = crown - RINGT - RISE;
  const cc = (HALF * HALF - RISE * RISE) / (2 * RISE), rad = RISE + cc, th = Math.asin(HALF / rad);
  const archAt = (t: number, g = 0): [number, number] => { const an = lerp(-th, th, t); return [(rad + g) * Math.sin(an), spring - cc + (rad + g) * Math.cos(an)]; };

  const q0 = r.secs[0];
  const seam = (x: number) => (sheet ? -617.55 : q0.st.z - ((x - q0.st.x) * q0.st.nz) / -q0.st.nx);
  const edgeY = sheet ? edgeOf((x, z) => c.ground(x, z)) : () => POOL;
  const onSeam = (x: number, z: number) => {
    if (sheet) return x > EDGE[5] + 0.01 && x < EDGE[8] - 0.01 ? POOL - 0.4 : edgeY(x);
    const o = (x - q0.st.x) * q0.st.nx + (z - q0.st.z) * q0.st.nz, h = q0.halves[o < 0 ? 0 : 1]; return Math.abs(o) <= h.o[RIM] ? heightOn(h, Math.abs(o)) : G(x, z); };
  const WALLX = sheet ? -854.3 : -853.9, WEST = sheet ? -884 : open ? -874 : -877, SOUTHZ = -586.8;
  const KW = [...(sheet ? [[-614, WEST], [-611, -874]] : [[-612, WEST]]), [-607, -872], [-603.5, -868.5], [-601.5, -865.5], [-597, -864.8], [-590, -864.8]];
  const KE = [[-603.5, WALLX], [-601, -852.8], [-597, -852], [-590, -851.5]];
  const westAt = (z: number) => keys(KW, z), eastAt = (z: number) => keys(KE, z);
  const gaps = new Float64Array(64 * 64).fill(NaN);
  const gap1 = (x: number, z: number) => {
    const i = x + 900, j = z + 640;
    if (i < 0 || j < 0 || i > 63 || j > 63) return walkGap(x, z, 5);
    const k = i * 64 + j; let v = gaps[k]; if (v !== v) gaps[k] = v = walkGap(x, z, 5); return v;
  };
  const gapAt = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), a = x - i, e = z - j; return lerp(lerp(gap1(i, j), gap1(i + 1, j), a), lerp(gap1(i, j + 1), gap1(i + 1, j + 1), a), e); };

  const northAt = (x: number) => Math.min(seam(x), lerp(JOIN - 1.5, seam(x), smooth(-862, -856, x)));
  const b0 = fp(F, uW, 0), b1 = fp(F, uW - 3.5, 0);
  const bendAt = (t: number) => [(1 - t) ** 2 * b0[0] + 2 * t * (1 - t) * b1[0] + t * t * TO[0], (1 - t) ** 2 * b0[2] + 2 * t * (1 - t) * b1[2] + t * t * TO[1]];
  const spine = Array.from({ length: 25 }, (_, i) => bendAt(i / 24));
  const bendY = (t: number, x: number, z: number) => lerp(yW, G(x, z) + 0.05, smooth(0, 0.3, t));
  const spineY = spine.map((p, i) => bendY(i / 24, p[0], p[1]));
  let bendH = 0;
  const sx0 = Math.min(...spine.map((p) => p[0])) - 3.3, sx1 = Math.max(...spine.map((p) => p[0])) + 3.3, sz0 = Math.min(...spine.map((p) => p[1])) - 3.3, sz1 = Math.max(...spine.map((p) => p[1])) + 3.3;
  const toBend = (x: number, z: number) => {
    if (x < sx0 || x > sx1 || z < sz0 || z > sz1) return 9;
    let m = 81, at = -1;
    for (let i = 0; i < 25; i++) { const dx = spine[i][0] - x, dz = spine[i][1] - z, q = dx * dx + dz * dz; if (q < m) { m = q; at = i; } }
    if (at >= 0) bendH = spineY[at];
    return Math.sqrt(m);
  };
  const groundY = (x: number, z: number) => {
    const g = G(x, z), d = off(x, z), w = wOf(x, z), u = uOf(x, z);
    const L = lerp(TOPW, POOL, clamp((-603 - z) / 11, 0, 1));
    const north = smooth(DEEP, DEEP + 2.5, w);
    let y: number;
    if (d < 0) y = Math.min(level(z), level(z - 0.9)) - 0.1 - clamp(-d * 0.3, 0, 0.3);
    else {
      const n = (noise(x / 3, z / 3, 4) - 0.5) * 0.3;
      const west = x < midX(z), Lw = Math.min(L, level(z - 0.6) + 0.1 + d * 0.15);
      const fall = Math.min(g, Lw + 0.12 * smooth(0, 1, d) + d * (west ? 0.42 : 0.4) + n * 0.4);
      const mound = 0.7 * (1 - smooth(0.5, 4.2, Math.hypot(x - MX, (z - MZ) * 0.9)));
      const south = Math.max(g, lerp(deck(u) - 0.2, g, smooth(DEEP, DEEP + 3, -w))) + mound;
      y = lerp(south, fall, north);
      const ab = (1 - smooth(DEEP - 0.2, DEEP + (u < -WING ? 3 : 1.5), Math.abs(w))) * (w < 0 ? 1 : smooth(HALF - 0.2, HALF + 0.3, Math.abs(u)));
      y = lerp(y, deck(u) - 0.15, ab);
    }
    const tb = d > 0 && !long && x < F.x ? toBend(x, z) : 9;
    if (tb < 3.2) y = lerp(bendH - 0.08, y, smooth(1.6, 3.2, tb));
    if (d > 0 && u > 0) y = lerp(deck(u) - 0.08, y, smooth(HW, HW + 2.5, Math.abs(w)));
    if (long && d > 0 && u < ua + 0.5) y = lerp(deck(u) + (yW1 - yW0) * 0.5 * clamp(w / HW, -1, 1) * clamp((ua - u) / (ua - uW), 0, 1) - 0.06, y, smooth(HW, HW + 2.5, Math.abs(w)));
    const e = Math.min(x - westAt(z), SOUTHZ - z, z < -603 ? 99 : eastAt(z) - x);
    const walled = x > midX(z) && z < -604 ? smooth(-604, -606, z) : 0;
    let hold = Math.min(smooth(0, 2.5, e), Math.max(walled, smooth(0.2, 2.5, gapAt(x, z))));
    if (d < 1.5) hold = Math.max(hold, (1 - smooth(0, 1.5, d)) * smooth(0, 1, SOUTHZ - z));
    if (long && u < 0 && u > uW - 1 && Math.abs(w) < HW + 2) hold = Math.max(hold, (1 - smooth(HW, HW + 2, Math.abs(w))) * smooth(0, 0.8, x - westAt(z)));
    if (tb < 3.2) hold = Math.max(hold, smooth(0, 1.2, x - westAt(z)));
    if (Math.abs(w) < DEEP + 1.5 && d > 0) hold = Math.max(hold, smooth(0, 1.5, Math.min(x - westAt(z), eastAt(z) - x)));
    y = lerp(g, y, hold);
    const s = z - seam(x);
    if (open) {
      if (s >= (sheet ? 4 : 3)) return y;
      y = lerp(onSeam(x, seam(x)), y, smooth(0, sheet ? 4 : 3, s));
      return sheet && x < EDGE_W + 4 ? lerp(lerp(edgeY(EDGE_W), G(EDGE_W, z), clamp((z - EDGE_Z) / 1.2, 0, 1)), y, smooth(EDGE_W, EDGE_W + 4, x)) : y;
    }
    if (d < 0) return lerp(g, y, smooth(JOIN - 1.5, JOIN + 1.5, z));
    const far = smooth(0, 2.5, Math.min(z - northAt(x), x - westAt(-616)));
    return lerp(g, Math.min(g, y), Math.max(far * smooth(-6, 4, s), (1 - smooth(0, 4, d)) * smooth(JOIN, JOIN + 5, z)));
  };
  const ROWS = open ? 34 : 38, COLS = sheet ? 30 : 27;
  const spread = (K: number[][], t: number) => { for (let i = 1; i < K.length; i++) if (t <= K[i][0]) return lerp(K[i - 1][1], K[i][1], (t - K[i - 1][0]) / (K[i][0] - K[i - 1][0])); return 1; };
  const SR = [[0, 0], [0.74, 0.6], [1, 1]], SC = [[0, 0], [0.2, 0.35], [1, 1]];
  const nudge = new Float64Array(COLS + 1);
  if (sheet) for (const e of EDGE.slice(4, -1)) {
    const at = (j: number) => lerp(WEST, WALLX, spread(SC, j / COLS));
    let j = 1;
    for (let n = 2; n < COLS; n++) if (Math.abs(at(n) - e) < Math.abs(at(j) - e)) j = n;
    nudge[j] = e - at(j);
  }
  const land = new Land(ROWS, COLS, (i, j) => {
    const t = spread(SR, i / ROWS), zr = lerp(-616, SOUTHZ, t), x = lerp(westAt(zr), eastAt(zr), spread(SC, j / COLS)) + (i < 4 ? nudge[j] * (1 - i / 4) : 0);
    return [x, lerp(open ? seam(x) : northAt(x), SOUTHZ, t)];
  }, groundY, 0.3);
  const bed = land.pos.slice();
  for (let i = 1; i < bed.length; i += 3) bed[i] = Math.max(bed[i], level(bed[i + 1] - 0.3) - 0.3);
  c.reshape({ ring: land.ring, pos: bed, idx: land.idx, finish: null, edge: null, fill: null, cutPaths: true, key: 'grass' });
  const Y = (x: number, z: number) => c.ground(x, z);
  const lush = (x: number, z: number) => smooth(0.4, 2.5, gapAt(x, z)) * (long ? 1 : smooth(1.3, 3, toBend(x, z))) * (sheet ? smooth(-882, -874, x) : 1);
  const wild = wilds(c);
  c.draw(-860, -602, (o) => land.draw(o, (x, z, y) => {
    if (z < HEAD && y < level(z) - 0.03 && (open || z > -616 || off(x, z) < 0)) return BED;
    if (!open && z < -616) return GRASS;
    return off(x, z) < 0.5 + noise(x / 4, z / 4, 9) * 0.6 ? DIRT : GRASS;
  }, lush));
  if (sheet) {

    const X = [EDGE[1], -895, EDGE[2], EDGE_W];
    const apron = new Land(2, 3, (i, j) => [X[j], EDGE_Z + [0, 1.2, 3][i]], (x, z) => lerp(edgeY(x), G(x, z), (x === EDGE_W || x === X[0]) && z > EDGE_Z ? 1 : (z - EDGE_Z) / 3), 0.01);
    c.reshape({ ring: apron.ring, pos: apron.pos, idx: apron.idx, finish: GRASS, edge: GRASS, key: 'grass' });
    c.later(() => {
      const west = land.G[0].filter((p) => p[0] < -868), east = land.G[0].filter((p) => p[0] > -860.7);
      const side = land.G.map((q) => q[0]).filter((p) => p[2] < EDGE_Z + 3.2);
      const reach = (l: P[], dx: number, dz: number) => l.map((p) => { const o = c.ground(p[0] + dx, p[2] + dz); return o > p[1] + 0.02 ? o + 0.01 : Math.min(o, p[1]) - 0.3; });
      const W2 = reach(west, 0, -0.1), E2 = reach(east, 0, -0.1), S2 = reach(side, -0.1, 0);
      const lap: P[][] = [], under: number[] = [];
      for (let i = side.length - 1; i + 1 < land.G.length && land.G[i][0][2] < -612; i++) {
        const a = land.G[i][0], b = land.G[i + 1][0], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.ceil(L / 0.8);
        const ox = -(b[2] - a[2]) / L, oz = (b[0] - a[0]) / L;
        for (let m = lap.length ? 1 : 0; m <= n; m++) {
          const x = lerp(a[0], b[0], m / n), y = lerp(a[1], b[1], m / n), z = lerp(a[2], b[2], m / n);
          const ix = x - ox * 0.35, iz = z - oz * 0.35, fx = x + ox * 0.4, fz = z + oz * 0.4, out = c.ground(x + ox * 0.1, z + oz * 0.1);
          lap.push([[ix, c.ground(ix, iz) - 0.04, iz], [x, Math.max(y, out) + 0.01, z], [fx, c.ground(fx, fz) - 0.05, fz]]);
          under.push(Math.min(y, out) - 0.3);
        }
      }
      const far: P[][] = [];
      if (Math.abs(c.ground(EDGE[1] - 2, EDGE_Z + 0.2) - G(EDGE[1] - 2, EDGE_Z + 0.2)) < 1e-4) for (let i = 0; i <= 6; i++) {
        const x = lerp(EDGE[0], EDGE[1], i / 6), y = Math.max(c.ground(x, EDGE_Z - 0.1), G(x, EDGE_Z)) + 0.015;
        far.push([[x, c.ground(x, EDGE_Z - 0.3) - 0.02, EDGE_Z - 0.3], [x, y, EDGE_Z], [x, G(x, EDGE_Z + 1.5) - 0.08, EDGE_Z + 1.5]]);
      }
      c.draw(-870, EDGE_Z, (o) => {
        hem(o, west, W2, [0, 0, 1]); hem(o, east, E2, [0, 0, 1]); hem(o, side, S2, [1, 0, 0]);
        if (!o.lod && lap.length > 1) {
          hem(o, lap.map((l) => l[1]), under, [1, 0, 0]);
          const m = surface(o, GRASS, lap[0][1][0], lap[0][1][2]);
          for (let i = 0; i + 1 < lap.length; i++) for (let j = 0; j < 2; j++) {
            const q = [lap[i][j], lap[i + 1][j], lap[i + 1][j + 1], lap[i][j + 1]];
            quad(m, q, UP, q.map((p) => [p[0], p[2]]), q.map((p) => c.M.t.normal(p[0], p[2])));
          }
        }
        for (let i = 0; i + 1 < far.length; i++) for (let j = 0; j < 2; j++) {
          const q = [far[i][j], far[i + 1][j], far[i + 1][j + 1], far[i][j + 1]];
          quad(surface(o, GRASS, q[0][0], q[0][2]), q, UP, q.map((p) => [p[0], p[2]]));
        }
      });
    });
  }
  c.clearTrees(sheet ? [[-875, -617.5], [WALLX, -617.5], [-851.5, SOUTHZ], [-864.4, SOUTHZ], [-864.6, -601.5], [-875, -608]] : land.ring);
  c.remove(...c.M.F.items.filter((i) => Math.abs(i.x + 858) < 3 && Math.abs(i.z + 595) < 3 && !i.fixed && i.kind === 'post_lamp' && Math.hypot(i.x + 858, i.z + 595) < 3 && c.owns(i.x, i.z, 10)));

  const floor = TOPW - 0.6;
  const wedge = (k: Kit, q: number[][], w0: number, w1: number, s: number, inner: number, sides: boolean, show = 0, ends = 3) => {
    const Q = (i: number, w: number) => fp(F, q[i][0], q[i][1], w);
    if (show >= 0 && show < 2) qd(k, [Q(0, w1), Q(1, w1), Q(2, w1), Q(3, w1)], dir(F, 0, 0, 1), s);
    if (show <= 0) qd(k, [Q(0, w0), Q(1, w0), Q(2, w0), Q(3, w0)], dir(F, 0, 0, -1), s);
    const cu = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    for (let i = 0; i < 4; i++) {
      if ((i % 2 && !(sides && ends & (i === 3 ? 1 : 2))) || (show && show < 2 && i === 3) || (show < 0 && i === 0)) continue;
      const j = (i + 1) % 4, t = dir(F, (q[i][0] + q[j][0]) / 2 - cu, (q[i][1] + q[j][1]) / 2 - cy, 0);
      const e = (w: number) => (i === 0 ? inner * (0.55 + 0.45 * Math.abs(w) / DEEP) : s * 0.9);
      qd(k, [Q(i, w0), Q(j, w0), Q(j, w1), Q(i, w1)], t, [e(w0), e(w0), e(w1), e(w1)]);
    }
  };
  const e0 = HALF + 0.6, RW = DEEP - 0.14;
  const railY = (u: number) => deck(u) + 0.1;
  const lift = Math.max(0.4, crown - (railY(-e0) + railY(e0)) / 2 + 0.25);
  const rails: { line: V3[]; arch?: number }[] = [];
  for (const s of [-1, 1]) {
    const at = (u: number) => fp(F, u, railY(u), s * RW);
    rails.push({ line: [at(-e0), at(e0)], arch: lift }, { line: [at(-WING), at(-e0)] }, { line: [at(e0), at(WING)] });
    const ra = deck(-WING), rb = deck(WING);
    c.wall([-WING, WING].map((u) => fp(F, u, Math.min(ra, rb) - 0.3, s * RW)), 1.5 + Math.abs(ra - rb), 0.2, 'railing');
    const p = fp(F, s * (HALF + WING) / 2, 0);
    c.box(p[0], floor, p[2], WING - HALF, Math.min(deck(s * HALF), deck(s * WING)) - floor - 0.2, DEEP * 2 - 0.1, Math.atan2(-UZ, UX));
  }
  const BACK = -0.4;
  { const p = fp(F, 0, 0, BACK - 0.5); c.box(p[0], floor, p[2], HALF * 2 + 0.2, deck(0) - floor - 0.2, 1.0, Math.atan2(-UZ, UX)); }

  const slab = (from: number, e0: number, e1: number, y0: number, y1: number) => {
    const n = Math.max(1, Math.ceil((Math.max(e0, e1) - from) / 0.8));
    const edge = (w: number, end: number, y: number) => Array.from({ length: n + 1 }, (_, i) => { const u = lerp(from, end, i / n); return fp(F, u, end > 0 ? lerp(deck(u), y, smooth(Math.max(from, end - 3), Math.max(from + 0.01, end - 1), u)) : deck(u), w); });
    const A2 = edge(-HW, e0, y0), B2 = edge(HW, e1, y1);
    return [A2, B2] as [P[], P[]];
  };
  const twist = () => {
    const n = 6, edge = (w: number, end: number, y: number) => Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, p = fp(F, lerp(end, ua, t), lerp(y, yA, t), w);
      if (i && i < n) p[1] = Math.max(p[1], Y(p[0], p[2]) + 0.02);
      return p;
    });
    return [edge(-HW, uW0, yW0), edge(HW, uW1, yW1)] as [P[], P[]];
  };
  const slabs = [long ? twist() : slab(uW, ua, ua, yA, yA), slab(ub, uE0, uE1, yE0, yE1)];
  const PAVE: Finish = { layer: 'concrete', ground: 'sidewalk' };
  const bend: [P, P][] = [];
  if (!long) {
    const N = 12, at = bendAt;
    for (let i = 0; i <= N; i++) {
      const t = i / N, [x, z] = at(t), a = at(Math.max(0, t - 0.05)), e = at(Math.min(1, t + 0.05)), l = Math.hypot(e[0] - a[0], e[1] - a[1]);
      const nx = (e[1] - a[1]) / l, nz = -(e[0] - a[0]) / l, y = bendY(t, x, z);
      const side = (s: number) => { const X = x + nx * s * HW, Z = z + nz * s * HW; return [X, t > 0.95 ? G(X, Z) - 0.02 : Math.max(y, G(X, Z) + 0.05 * smooth(0, 0.3, t), Y(X, Z) + 0.03), Z]; };
      bend.push([side(1), side(-1)]);
    }
    bend[0] = [fp(F, uW, yW, -HW), fp(F, uW, yW, HW)];
  }
  walkStrips(c, bend.length ? [...slabs, [bend.map((q) => q[1]), bend.map((q) => q[0])]] : slabs);
  const nearBend = (x: number, z: number) => !long && toBend(x, z) < 2.2;

  c.draw(F.x, F.z, (o) => {
    const far = !!o.lod, k = o.big, R = rng(1860), n = far ? 8 : 21, L = coat(k, ROCK, OLD[0], 1, 0.5);
    for (let i = 0; i < n; i++) {
      const g = far ? 0 : 0.003, a0 = i / n + g, a1 = (i + 1) / n - g, out = RINGT + (far ? 0 : (R() - 0.5) * 0.05), inn = far ? 0 : (R() - 0.5) * 0.03;
      const q = [archAt(a0, inn), archAt(a1, inn), archAt(a1, out), archAt(a0, out)];
      tone(k, L, pick(OLD, R)); k.u0 = R() * 4;
      if (far) { wedge(k, q, -DEEP, DEEP, 1, 0.5, false); continue; }
      const ends = (i ? 0 : 1) | (i < n - 1 ? 0 : 2);
      wedge(k, q, -DEEP - R() * 0.04, -HW + 0.05, 1 + R() * 0.25, 0.7, true, -1, ends); tone(k, L, pick(OLD, R));
      wedge(k, q, HW - 0.05, DEEP + R() * 0.04, 1 + R() * 0.25, 0.7, true, 1, ends);
    }
    k.u0 = 0;
    if (!far) { tone(k, L, OLD[3], 0.8); for (let i = 0; i < 12; i++) wedge(k, [archAt(i / 12, 0.04), archAt((i + 1) / 12, 0.04), archAt((i + 1) / 12, RINGT - 0.05), archAt(i / 12, RINGT - 0.05)], -DEEP + 0.04, DEEP - 0.04, 0.8, 0.6, false, 2); }
    tone(k, L, OLD[1], 0.75);
    qd(k, [fp(F, -HALF - 0.1, floor, BACK), fp(F, HALF + 0.1, floor, BACK), fp(F, HALF + 0.1, spring + RISE + 0.1, BACK), fp(F, -HALF - 0.1, spring + RISE + 0.1, BACK)], dir(F, 0, 0, 1), [0.6, 0.6, 0.8, 0.8]);
    if (o.near) {
      const f = o.fine(F.x, F.z), i0 = f.n;
      ashlar(f, F, -HALF - 0.05, HALF + 0.05, () => TOPW - 0.2, () => spring + RISE + 0.05, { pal: OLD, R, w0: BACK, scale: 1.0, damp: TOPW, dep: 0.04, split: 0.2, cheap: true, keep: (a, b, cc2) => cc2 < spring + RISE * Math.sqrt(Math.max(0, 1 - (Math.min(Math.abs(a), Math.abs(b)) / (HALF + 0.2)) ** 2)) + 0.1 });
      for (let i = i0 * 4; i < f.n * 4; i += 4) for (let e = 0; e < 3; e++) f.col[i + e] *= 0.7;
    }
    tone(k, L, OLD[3], 0.9);
    for (let i = 0; i < 10; i++) { const A2 = archAt(i / 10, RINGT - 0.08), B2 = archAt((i + 1) / 10, RINGT - 0.08), ya = deck(A2[0]) - 0.06, yb = deck(B2[0]) - 0.06; if (ya > A2[1] || yb > B2[1]) wedge(k, [[A2[0], Math.min(A2[1], ya - 0.01)], [B2[0], Math.min(B2[1], yb - 0.01)], [B2[0], yb], [A2[0], ya]], -DEEP + 0.06, DEEP - 0.06, 0.9, 0.6, false); }
    const bl = coat(k, LEDGE, OLD[2], 0.9, 0.5);
    for (const s of [-1, 1]) {
      const a = s * HALF, e = s * (WING + 0.1), ya = deck(a) - 0.06, ye = deck(e) - 0.06;
      tone(k, bl, OLD[2], 0.9);
      for (const w of [-1, 1]) qd(k, [fp(F, a, floor, w * DEEP), fp(F, e, floor, w * DEEP), fp(F, e, ye, w * DEEP), fp(F, a, ya, w * DEEP)], dir(F, 0, 0, w), [0.7, 0.7, 1, 1]);
      qd(k, [fp(F, a, floor, -DEEP), fp(F, a, floor, DEEP), fp(F, a, spring + 0.05, DEEP), fp(F, a, spring + 0.05, -DEEP)], dir(F, -s, 0, 0), 0.45);
      qd(k, [fp(F, e, floor, -DEEP), fp(F, e, floor, DEEP), fp(F, e, ye, DEEP), fp(F, e, ye, -DEEP)], dir(F, s, 0, 0), 0.8);
      qd(k, [fp(F, a, ya, -DEEP), fp(F, e, ye, -DEEP), fp(F, e, ye, DEEP), fp(F, a, ya, DEEP)], UP);
      if (o.near) {
        const f = o.fine(F.x, F.z), [p, q] = s > 0 ? [a, e] : [e, a], fr = fp(F, 0, 0, DEEP);
        for (const [face, sg] of [[{ ...F, x: fr[0], z: fr[2] }, 1], [backed(F, -DEEP), -1]] as [Face, number][])
          ashlar(f, face, p, q, (u) => { const v = fp(F, u, 0, sg * (DEEP + 0.4)); return Math.max(floor, Math.min(Y(v[0], v[2]), deck(u) - 0.5) - 0.1); }, (u) => deck(u) - 0.05, { pal: OLD, R, scale: 0.85, damp: TOPW, dep: 0.05, split: 0.2 });
      }
    }
    for (const [slabA, slabB] of slabs) for (let i = 0, NS = slabA.length - 1; i < NS; i += far ? 3 : 1) {
      const j = Math.min(NS, i + (far ? 3 : 1)), Q = [slabA[i], slabA[j], slabB[j], slabB[i]];
      quad(surface(o, PAVE, F.x, F.z), Q, UP, Q.map((v) => [v[0], v[2]]));
      if (!far) { coat(o.flat, 'concrete', 0x9a958b); for (const [a, e, s] of [[Q[0], Q[1], -1], [Q[3], Q[2], 1]] as [P, P, number][]) qd(o.flat, [[a[0], a[1] - 0.6, a[2]], [e[0], e[1] - 0.6, e[2]], e, a], dir(F, 0, 0, s)); }
    }
    for (let i = 0; i + 1 < bend.length; i++) {
      const Q = [bend[i][0], bend[i + 1][0], bend[i + 1][1], bend[i][1]];
      quad(surface(o, PAVE, F.x, F.z), Q, UP, Q.map((v) => [v[0], v[2]]));
      if (!far) { coat(o.flat, 'concrete', 0x8f8a80); for (const [a, e, f] of [[Q[0], Q[1], Q[3]], [Q[3], Q[2], Q[0]]]) qd(o.flat, [[a[0], a[1] - 0.6, a[2]], [e[0], e[1] - 0.6, e[2]], e, a], [a[0] - f[0], 0, a[2] - f[2]]); }
    }
    for (const rl of rails) pickets(o, rl.line, { h: 1.0, gap: 0.11, bay: 10, arch: rl.arch, double: true, every: 0.9 });
    if (!far) { coat(o.flat, 'concrete', 0xa8a49b); for (const s of [-1, 1]) for (const u of [-WING, -e0, e0, WING]) fbox(o.flat, F, u - 0.13, u + 0.13, deck(u) - 0.1, deck(u) + 0.12, s * RW - 0.13, s * RW + 0.13); }
  });

  const WF: Face = { x: WALLX, z: 0, ux: 0, uz: 1, nx: -1, nz: 0 };
  const end = rails[5].line[1], z0 = seam(WALLX) + (open ? 0 : 1.5), PZ = Math.min(end[2] - 0.6, -603.6), z1 = PZ + 0.4;
  const wtop = (z: number) => (sheet ? lerp(G(-852, z) + 0.15, G(WALLX + 0.6, z) + 0.12, smooth(z0, z0 + 6, z)) : G(WALLX + 0.6, z) + 0.12);
  const link: V3[] = [end, [WALLX - 0.25, wtop(PZ) + 0.05, PZ + 0.3]];
  c.wall([[WALLX + 0.2, wtop(z0) - 3.5, z0], [WALLX + 0.2, wtop(z1) - 3.5, z1]], 4.6, 0.4, 'wall');
  c.wall(link.map((p): V3 => [p[0], p[1] - 1.5, p[2]]), 2.6, 0.3, 'railing');
  c.draw(WALLX, (z0 + z1) / 2, (o) => {
    const far = !!o.lod, k = o.big, n = far ? 3 : 6, R = rng(77), lo = POOL - 0.6;
    coat(o.flat, 'concrete', 0xa9a79c, 1, 0.45);
    for (let i = 0; i < n; i++) {
      const a = lerp(z0, z1, i / n), e = lerp(z0, z1, (i + 1) / n);
      qd(o.flat, [fp(WF, a, lo), fp(WF, e, lo), fp(WF, e, wtop(e) - 0.25), fp(WF, a, wtop(a) - 0.25)], [-1, 0, 0], [0.7, 0.7, 1, 1]);
      if (!far && i) { coat(o.flat, 'concrete', 0x5a5852); qd(o.flat, [fp(WF, a - 0.012, lo, 0.008), fp(WF, a + 0.012, lo, 0.008), fp(WF, a + 0.012, wtop(a) - 0.25, 0.008), fp(WF, a - 0.012, wtop(a) - 0.25, 0.008)], [-1, 0, 0]); }
    }
    qd(o.flat, [fp(WF, z0, lo), fp(WF, z0, lo, -0.6), fp(WF, z0, wtop(z0), -0.6), fp(WF, z0, wtop(z0))], [0, 0, -1]);
    coat(o.mid, 'tinted', TRIM, 1, 0.25);
    for (let i = 0; i < n; i++) { const a = lerp(z0, z1, i / n), e = lerp(z0, z1, (i + 1) / n); o.mid.strut(fp(WF, a, wtop(a) - 0.12, -0.2), fp(WF, e, wtop(e) - 0.12, -0.2), 0.6, 0.28); }
    const t = wtop(PZ) + 0.02;
    coat(k, LEDGE, NEW[0], 0.95);
    fbox(k, WF, PZ - 0.5, PZ + 0.5, lo, t + 1.3, -0.75, 0.25);
    coat(o.mid, 'tinted', TRIM, 1, 0.25);
    fbox(o.mid, WF, PZ - 0.58, PZ + 0.58, t + 1.3, t + 1.46, -0.83, 0.33, far ? 0 : 0.03, true);
    fbox(o.mid, WF, PZ - 0.57, PZ + 0.57, t - 0.26, t + 0.05, -0.82, 0.32);
    fbox(o.mid, WF, PZ - 0.54, PZ + 0.54, t + 0.05, t + 0.5, -0.79, 0.29);
    if (o.near) {
      const f = o.fine(WALLX, PZ), lay = (w0: number): Lay => ({ pal: NEW, R, w0, scale: 0.9, split: 0.1 }), l2 = () => t + 0.62, hi = () => t + 1.3;
      ashlar(f, WF, PZ - 0.5, PZ + 0.5, l2, hi, lay(0.25)); ashlar(f, backed(WF, -0.75), PZ - 0.5, PZ + 0.5, l2, hi, lay(0));
      for (const s of [-1, 1]) ashlar(f, turned(WF, PZ + s * 0.5, s), -0.75, 0.25, l2, hi, lay(0));
    }
    const pts = [0, 0.33, 0.66, 1].map((q) => { const z = lerp(z0 + 0.1, PZ - 0.5, q); return fp(WF, z, wtop(z) + 0.02, -0.2); });
    pickets(o, pts, { h: 1.05, gap: 0.12, bay: 2.4, double: true, every: 1.3 });
    pickets(o, link, { h: 1.0, gap: 0.12, double: true, every: 1.2, foot: 0.4 });
    coat(k, LEDGE, OLD[2], 0.9, 0.5);
    k.strut([link[0][0], link[0][1] - 1.2, link[0][2]], [link[1][0], link[1][1] - 1.2, link[1][2]], 0.4, 2.2);
  });

  const R = c.rng('rocks'), list: Rock[] = [], solid: Rock[] = [];
  let seed = 500;
  const clear = (x: number, z: number, m = 0.6) => Math.abs(wOf(x, z)) > DEEP + m * 0.5 && !nearBend(x, z) && gapAt(x, z) > m && x < WALLX - m * 0.6 + (z > -600 ? 3 : 0);
  const lane = (x: number, z: number, w = 1.6) => x < midX(z) && z < -604 && Math.abs(z - (-609.5 + (midX(-609.5) - x) * 0.23)) < w;
  const put = (x: number, z: number, w: number, h: number, o: Partial<Rock> & { sink?: number; top?: number; hard?: boolean } = {}) => {
    if (o.top === undefined || o.hard) if (lane(x, z, 1.2)) { h *= 0.5; if (o.top !== undefined) o = { ...o, top: o.top - 0.35 }; }
    const y = o.top !== undefined ? o.top - h : Y(x, z) - h * (o.sink ?? 0.3);
    const q: Rock = { x, y, z, w, h, d: o.d ?? w * (0.65 + R() * 0.3), yaw: o.yaw ?? R() * 6.28, seed: seed++, wet: o.wet ?? level(z), hex: o.hex ?? pick(TAN, R), tilt: o.tilt, rough: o.rough, cells: o.cells };
    list.push(q);
    if (o.hard && w > 1.1 && !lane(x, z)) solid.push(q);
    return q;
  };
  FALLS.forEach(([z, l], i) => {
    const m = midX(z), h = halfW(z), up = above(i), drop = up - l;
    LIPS[i].forEach((q, j) => {
      const x = (q.x0 + q.x1) / 2, w = q.x1 - q.x0, lip = z - q.dz, turn = WATER_DRAWS.steps ? Math.atan((crest(i, x - 0.3) - crest(i, x + 0.3)) / 0.6) : 0;
      if (q.wet) put(x, lip + (WATER_DRAWS.steps ? 0.35 : 0.4), w + 0.3, drop + 0.7, { top: up - (WATER_DRAWS.steps ? 0.06 : 0.1), d: 0.85, yaw: turn, hex: DARK, tilt: 0, rough: 0.15, wet: up + 0.3, cells: 1 });
      else {
        const edge = !j || j === LIPS[i].length - 1;
        put(x, lip + 0.05, w + 0.25 + R() * 0.15, drop + 0.7, { top: up + 0.05 + R() * 0.12, d: 1.1 + R() * 0.4, yaw: (R() - 0.5) * 1.1, hex: R() < 0.5 ? 0x8a7a62 : 0x9c8868, wet: up + 0.02, tilt: (R() - 0.5) * 0.3, rough: 1.3 });
        if (!edge) put(x + (R() - 0.5) * 0.3, lip - 0.6, 0.4 + R() * 0.25, 0.7, { top: l + 0.06 + R() * 0.08, hex: WET, wet: l + 0.1, tilt: (R() - 0.5) * 0.4, rough: 1.3 });
      }
    });
    for (const s of [-1, 1]) {
      put(m + s * (h + 0.55), z + 0.2, 1.3 + R() * 0.6 - i * 0.12, 1.2, { top: up + 0.35 - i * 0.05 + R() * 0.2, yaw: (R() - 0.5) * 1.2, hard: true });
      put(m + s * (h + 0.25), z - 1.1, 0.9 + R() * 0.4 - i * 0.08, 0.9, { top: l + 0.25 + R() * 0.2, yaw: R() * 3 });
    }
  });
  for (const s of STONES) put(s.at[0], s.at[1], s.r * 2, 0.7, { top: s.top, hex: WET, wet: s.top - 0.05 });
  const yawB = Math.atan2(-UZ, UX);
  const rows = [[0.75, 0.55, 0.3, 1.6], [2.1, 0.7, 0.25, 1.9], [1.3, 1.6, 0.85, 1.8], [2.9, 1.9, 0.75, 1.7], [0.8, 2.7, 1.4, 1.4], [3.7, 0.9, 0.5, 1.5], [2.2, 2.9, 1.3, 1.5], [4.0, 2.4, 1.0, 1.4], [4.8, 1.3, 0.8, 1.2]];
  for (const s of [-1, 1]) for (const [du, dw, drop, size] of rows) {
    const u = s * (HALF + du), p = fp(F, u, 0, DEEP + dw + R() * 0.2);
    if (p[0] > WALLX - 0.6 || nearBend(p[0], p[2]) || gapAt(p[0], p[2]) < 0.5 || off(p[0], p[2]) < 0.2) continue;
    const top = Math.max(Y(p[0], p[2]) + 0.45, deck(u) - drop - R() * 0.15), h = Math.max(0.7, top - Y(p[0], p[2]) + 0.3);
    put(p[0], p[2], size * (0.85 + R() * 0.3), Math.min(h, 1.6), { top, yaw: yawB + (R() - 0.5) * 0.9, d: 1.1 + R() * 0.3, hard: true, tilt: (R() - 0.5) * 0.2 });
  }
  for (let n = 0, tries = 0; n < 12 && tries < 300; tries++) {
    const z = -606 - R() * 8.5, t = (-606 - z) / 8.5, d = 1.2 + R() * R() * (5 - t * 2.5), x = midX(z) - halfW(z) - d;
    const w = (1.8 - t * 0.9) * (0.7 + R() * 0.5);
    if (!clear(x, z, 1.0) || list.some((q) => Math.hypot(q.x - x, q.z - z) < (q.w + w) * 0.5)) continue;
    const lead = put(x, z, w, w * (0.4 + R() * 0.2), { sink: 0.3, hard: true }); n++;
    for (let k = 0; k < 2; k++) {
      const a = R() * 6.28, ww = w * (0.45 + R() * 0.35), X = x + Math.cos(a) * w * 0.6, Z = z + Math.sin(a) * w * 0.55;
      if (clear(X, Z, 0.8) && off(X, Z) > 0.3) put(X, Z, ww, ww * 0.5, { sink: 0.3 });
    }
    if (t < 0.5 && !lane(x, z)) put(x - 0.2, z + 0.2, w * 0.6, w * 0.3, { top: lead.y + lead.h + w * 0.2, wet: -9 });
  }
  for (let z = -605.5; z > -614.5; z -= 0.9 + R() * 0.6) for (let d = 0.9; d < 6; d += 1.3 + R() * 0.8) {
    const x = midX(z) + halfW(z) + d + R() * 0.5, w = (1.5 - d * 0.15) * (0.6 + R() * 0.6) * (1 - (-605.5 - z) / 20);
    if (x < WALLX - 0.7 && R() < 1.05 - d * 0.22) put(x, z + R() * 0.5, w, w * 0.55, { sink: 0.35, hard: true });
  }
  const crestY = Y(MX, MZ);
  for (let ring = 0; ring < 4; ring++) {
    const rr = ring * 1.3, n = [1, 5, 8, 10][ring], a0 = R() * 6;
    for (let k = 0; k < n; k++) {
      const a = a0 + (k / n) * 6.28 + (R() - 0.5) * 0.5, r2 = rr + (R() - 0.5) * 0.7, x = MX + Math.cos(a) * r2 * 1.1, z = MZ + Math.sin(a) * r2;
      const w = (2.1 - ring * 0.3) * (0.75 + R() * 0.5);
      if (gapAt(x, z) < w * 0.5 + 0.4 || Math.abs(wOf(x, z)) < DEEP + w * 0.4 || nearBend(x, z)) continue;
      const g = Y(x, z), top = Math.max(g + 0.35 + R() * 0.3, crestY + 1.0 - ring * 0.42 + (R() - 0.5) * 0.4);
      put(x, z, w, clamp(top - g + 0.3, 0.6, 1.7), { top, hard: true, wet: -9, tilt: (R() - 0.5) * 0.3 });
    }
  }
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { const p = fp(F, s * (1.2 + k * 1.5), 0, -DEEP - 0.7); if (gapAt(p[0], p[2]) > 0.6) put(p[0], p[2], 1.5, 0.7, { top: deck(s * 2) - 0.05 - k * 0.1, yaw: yawB + (R() - 0.5) * 0.6, d: 1.0, wet: -9 }); }
  if (!open) {
    for (let z = JOIN + 2; z < -614; z += 0.7 + R() * 1.1) for (const s of [-1, 1]) { const x = midX(z) + s * (halfW(z) + 0.1 + R() * 0.6), w = 0.7 + R() * 1.0, top = Math.max(POOL, Y(x, z)) + 0.1 + w * 0.2 * R() + 0.05; put(x, z, w, clamp(top - Y(x - s * 0.6, z) + 0.2, 0.5, 1.1), { top }); }
    for (let x = midX(JOIN) - 5; x < midX(JOIN) + 5; x += 0.7 + R() * 0.8) { const w = 0.5 + R() * 0.9; put(x, JOIN + 0.3 + (R() - 0.3) * 1.4, w, 0.9, { top: Math.max(POOL, G(x, JOIN)) + 0.08 + w * 0.15 * R() }); }
  }
  for (const q of list.slice()) if (q.w > 1.3 && TAN.includes(q.hex!) && q.z > -616 && q.z < -602) for (let k = 0; k < 1; k++) {
    const a = R() * 6.28, x = q.x + Math.cos(a) * q.w * 0.6, z = q.z + Math.sin(a) * q.w * 0.5, w = 0.3 + R() * 0.45;
    if (clear(x, z, 0.5) && off(x, z) > -0.3) put(x, z, w, w * 0.6, { sink: 0.3, wet: q.wet });
  }
  for (let i = 0; i < 30; i++) {
    const z = -604.5 - R() * 11.5, s = R() < 0.5 ? -1 : 1, x = midX(z) + s * (halfW(z) - 0.2 + R() * 0.9), w = 0.15 + R() * 0.25;
    if (gapAt(x, z) > 0.5) put(x, z, w, w * 0.6, { sink: 0.3, hex: pick([0x9a8c78, 0x8a8072, 0xa89880], R) });
  }
  c.draw(-860, -602, (o) => rocks(o, list, 4, 1.2, 4));
  const hard = solid.filter((q) => q.y + q.h * 0.85 - Y(q.x, q.z) > 0.35).sort((a, b) => b.w * b.d - a.w * a.d), kept: Rock[] = [];
  for (const q of hard) {
    if (kept.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < (o.w + q.w) * 0.3 && o.y + o.h * 0.85 > q.y + q.h * 0.85 - 0.2)) continue;
    kept.push(q);
    c.box(q.x, q.y, q.z, q.w * 0.7, q.h * 0.85, q.d * 0.7, q.yaw);
  }
  if (!WATER_DRAWS.steps) c.draw(-860, -608, (o) => {
    if (o.lod) return;
    const Q = rng(9);
    FALLS.forEach(([z, l], i) => { for (const q of LIPS[i]) if (q.wet) spill(o, q.x0, q.x1, z - q.dz, q.dz, above(i), l, Q); });
  });

  const plants: Plant[] = [], P2 = c.rng('plants');
  const step = (wild ? 1.35 : 0.9) / Math.sqrt(c.scale);
  const filed = new Map<number, Rock[]>();
  for (const q of list) if (q.w > 0.8) for (let i = Math.floor((q.x - q.w * 0.45) / 2); i <= Math.floor((q.x + q.w * 0.45) / 2); i++) for (let j = Math.floor((q.z - q.w * 0.45) / 2); j <= Math.floor((q.z + q.w * 0.45) / 2); j++) {
    const k = i * 4096 + j, l = filed.get(k); if (l) l.push(q); else filed.set(k, [q]);
  }
  const inRock = (x: number, z: number, f: number) => {
    const l = filed.get(Math.floor(x / 2) * 4096 + Math.floor(z / 2));
    if (l) for (const q of l) { const dx = q.x - x, dz = q.z - z, r = q.w * f; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  };
  for (let z = -618; z < SOUTHZ; z += step) for (let x = WEST; x < -851; x += step) {
    const px = x + P2() * step, pz = z + P2() * step;
    if (px < westAt(pz) + 0.5 || px > eastAt(pz) - 0.5 || pz < seam(px) + 0.8 || pz > SOUTHZ - 0.5) continue;
    const d = off(px, pz);
    if (d < 0.4 || nearBend(px, pz) || Math.abs(wOf(px, pz)) < DEEP + 0.4 || gapAt(px, pz) < 0.6) continue;
    const l = lush(px, pz);
    if (P2() > l * 1.1) continue;
    if (inRock(px, pz, 0.45)) continue;
    const near = 1 - smooth(4, 9, Math.hypot(px - F.x, pz - F.z));
    if (P2() < near * 0.6) continue;
    sprig(plants, P2, px, Y(px, pz), pz, d < 2.5, (0.55 + 0.25 * l) * (pz > -600 ? 0.6 : 1) * (1 - near * 0.4), 0, 0.05);
  }
  const grown: Plant[] = [];
  for (const p of plants) {
    const o = grown.find((q) => q.kind === p.kind && Math.abs(q.x - p.x) < 1.1 && Math.hypot(q.x - p.x, q.z - p.z) < 0.75 * (q.sx! + p.sx!) * 0.5 + 0.2);
    if (o) { o.sx = o.sz = o.sx! * 1.12; continue; }
    grown.push(p);
  }
  c.copies(grown);
  if (wild) sward(c, WEST, -851, -618, SOUTHZ, 4, 900, (px, pz, a) => {
    if (Math.abs(wOf(px, pz)) < DEEP + 0.3 || px < westAt(pz) + 0.3 || px > eastAt(pz) - 0.3 || pz < seam(px) + 0.5) return null;
    const w = smooth(0.2, 1.2, gapAt(px, pz));
    if (a > w || off(px, pz) < 0.15 || (!long && toBend(px, pz) < 1.8) || inRock(px, pz, 0.42)) return null;
    const y = Y(px, pz);
    if (y < level(pz) + 0.05) return null;
    return [w, lerp(0.35, 0.6, smooth(5, 11, Math.hypot(px - F.x, pz - F.z))) * (pz > -600 ? 0.7 : 1), 0, y];
  });
  c.tree(-870, -607, { species: 'locust', height: 9 });
  if (!sheet) c.tree(-876, -611, { species: 'oak', height: 10 });
  c.light({ x: -860, y: 0.5, z: -607, color: 0xffe2b8, power: 2.5, range: 12 });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  banks: [{ side: 'both', mode: 'lowered', profile: { edge: 'natural', run: 1.5, shift: -1.5 } }],
  water: { depth: 0.6, channel },
  build,
};
