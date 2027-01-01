
import type { Building, XZ } from '../../../core/data.ts';
import { CHAPEL, chapelShaped as ours } from '../../../core/chapel-shape.ts';
import { at, shade, SURF as S, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Door } from '../model.ts';
import { ROOM } from '../style.ts';
import { along, doorway, faceOn, groundAt, LAMP, near, paint, planned, stretches, type Doorway, type Face, type Glazed, type MassSite, type Pane, type Plan, type Side, type Site } from './sites-kit.ts';

export { CHAPEL };
const BASE = 0, TURRETS = [1, 2], NAVE = 3, CHANCEL = 4, PORCH = 5;

const BRICK = paint(0x9a5240, S.brick), CAP = paint(0xa9a59b, S.concrete), PAVING = paint(0xb3aa99, S.concrete), TREAD = paint(0xa6a299, S.concrete);
const TURF = paint(0x6c7a30, S.foliage), IRON = paint(0x1f2123, S.metal), LEAD = paint(0x26282b);
const GLASS: Pane = { frame: 0x2a2d31, trim: 0xc2bcad, glass: 0x262b33, cols: 1, rows: 1, room: ROOM.hall, lit: 0.6, recess: 0.4, deep: true, splay: 0.02, frameW: 0.04 };

const tone = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });


class Arch {
  readonly c: number; readonly hw: number; readonly h: number; readonly R: number;
  constructor(c: number, hw: number, h: number, rise: number) { this.c = c; this.hw = hw; this.h = h; this.R = (hw * hw + rise * rise) / (2 * hw); }
  get top() { return this.at(this.c); }
  at(t: number, d = 0) { const r = this.R + d, x = Math.abs(t - this.c) + this.R - this.hw; return this.h + Math.sqrt(Math.max(0, r * r - x * x)); }
  half(y: number) { const v = Math.max(0, y - this.h); return Math.max(0, Math.sqrt(Math.max(0, this.R * this.R - v * v)) - (this.R - this.hw)); }
  curve(n: number, d = 0): XZ[] {
    const r = this.R + d, off = this.R - this.hw, end = Math.acos(off / r), left: XZ[] = [];
    for (let i = 0; i <= n; i++) { const a = (end * i) / n; left.push([i === n ? this.c : this.c + off - r * Math.cos(a), this.h + r * Math.sin(a)]); }
    return [...left, ...left.slice(0, n).reverse().map(([t, y]): XZ => [2 * this.c - t, y])];
  }
  path(foot: number, n: number, d = 0): XZ[] { return [[this.c - this.hw - d, foot], ...this.curve(n, d), [this.c + this.hw + d, foot]]; }
}

function flatOn(b: MeshBuf, F: Face, pts: XZ[], o: number, v0 = 0) {
  const e = F.e, list = F.sgn < 0 ? [...pts].reverse() : pts, i0 = b.nv;
  for (const [t, h] of list) { const s = F.s(t); b.v(...at(e, s, F.y(h), o), e.nx, 0, e.nz, s, h - v0); }
  for (let i = 1; i < list.length - 1; i++) b.tri(i0, i0 + i, i0 + i + 1);
}

function sweep(b: MeshBuf, F: Face, A: [XZ[], number], B: [XZ[], number], lean: number) {
  const [p, o0] = A, [q, o1] = B, e = F.e, n = p.length;
  for (let i = 0; i + 1 < n; i++) {
    const dt = p[i + 1][0] - p[i][0], dh = p[i + 1][1] - p[i][1], L = Math.hypot(dt, dh) || 1;
    const thick = Math.hypot(q[i][0] - p[i][0], q[i][1] - p[i][1]), w = (Math.abs(o1 - o0) * lean) / Math.max(0.01, L);
    const nt = (dh * w * F.sgn), ny = -dt * w;
    b.faceTo([F.p(...p[i], o0), F.p(...p[i + 1], o0), F.p(...q[i + 1], o1), F.p(...q[i], o1)], e.tx * nt + e.nx * thick * 1.2, ny, e.tz * nt + e.nz * thick * 1.2);
  }
}
function moulding(b: MeshBuf, F: Face, A: Arch, foot: number, n: number, rows: [number, number][], look: Surf, dims: number[] = []) {
  const paths = rows.map(([d]) => A.path(foot, n, d));
  for (let r = 0; r + 1 < rows.length; r++) sweep(b.paint(dims[r] ? tone(look, dims[r]) : look), F, [paths[r], rows[r][1]], [paths[r + 1], rows[r + 1][1]], rows[r + 1][1] >= rows[r][1] ? 1 : -1);
}

function rib(b: MeshBuf, F: Face, pts: XZ[], w: number, o0: number, o1: number, sides: boolean) {
  const e = F.e, i0 = b.nv, k = w / 2, wind = F.sgn > 0;
  const quad = (a: number, c: number, d: number, f: number) => (wind ? b.q(a, c, d, f) : b.q(a, f, d, c));
  const N = pts.map((_, i): XZ => {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], dt = q[0] - p[0], dh = q[1] - p[1], L = Math.hypot(dt, dh) || 1;
    return [(dh / L) * k, (-dt / L) * k];
  });
  pts.forEach(([t, h], i) => {
    const [u, v] = N[i];
    b.v(...F.p(t - u, h - v, o1), e.nx, 0, e.nz, F.s(t), h);
    b.v(...F.p(t + u, h + v, o1), e.nx, 0, e.nz, F.s(t) + w, h);
    if (i) quad(i0 + 2 * i - 2, i0 + 2 * i - 1, i0 + 2 * i + 1, i0 + 2 * i);
  });
  if (!sides) return;
  for (const g of [-1, 1]) {
    const j0 = b.nv;
    pts.forEach(([t, h], i) => {
      const [u, v] = N[i], x = (g * u) / k, y = (g * v) / k, T = t + g * u, H = h + g * v;
      b.v(...F.p(T, H, o0), e.tx * x * F.sgn, y, e.tz * x * F.sgn, i * 0.2, 0);
      b.v(...F.p(T, H, o1), e.tx * x * F.sgn, y, e.tz * x * F.sgn, i * 0.2, o1 - o0);
      if (i) { if (g > 0) quad(j0 + 2 * i - 2, j0 + 2 * i, j0 + 2 * i + 1, j0 + 2 * i - 1); else quad(j0 + 2 * i - 2, j0 + 2 * i - 1, j0 + 2 * i + 1, j0 + 2 * i); }
    });
  }
}

function foil(b: MeshBuf, F: Face, t: number, h: number, r: number, back: number, o: number, look: Surf) {
  const ring = (k: number, spin = 0) => Array.from({ length: 12 }, (_, i): XZ => { const a = (i / 12) * Math.PI * 2 + spin, q = r * k * (i % 3 === 0 ? 1 : 0.72); return [t + q * Math.cos(a), h + q * Math.sin(a)]; });
  F.prism(b.paint(tone(look, 0.72)), ring(1.15), o, o);
  F.prism(b, ring(1), o + 0.005, o + 0.005);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4, x = t + Math.cos(a) * r * 0.42, y = h + Math.sin(a) * r * 0.42, q = r * 0.36;
    F.prism(b.paint(look), [[x - q, y], [x, y - q], [x + q, y], [x, y + q]], back, o + 0.045);
  }
}


interface Glow { c: number; w: number; sill: number; top: number; rise: number; lights: number; transom: number; grand?: boolean }

function glaze(f: Plan, F: Side, W: Glow) {
  const { c, w, sill, top, rise, lights } = W, hw = w / 2, A = new Arch(c, hw, top - rise, rise), each = w / lights;
  const wall = F.w.style.wall, look = F.d.style.trim;
  const g: Glazed | undefined = F.win(c, w, sill, top - sill, { ...GLASS, cols: lights, rows: 1 });
  if (!g) return;
  const x = (i: number) => c - hw + each * (i + 0.5), v0 = F.foot;

  f.on(F.i, (k) => {
    const b = k.m, lod = k.lod, fine = near(k), n = fine ? 8 : 5;
    const seat = b.facade?.seat(g.win) ?? 0, back = seat ? seat - 0.1 : 0, face = seat ? seat + 0.13 : 0.08, lip = seat ? 0.015 : 0.13;
    const bar = W.grand ? 0.17 : 0.15;

    b.paint(wall, 0, k.gr);
    const edge = A.curve(n);
    for (let i = 0; i < edge.length - 1; i++) {
      const [p, q] = [edge[i], edge[i + 1]], out = (t: number) => t + Math.sign(t - c) * (Math.abs(t - c) > hw - 0.01 ? 0.03 : 0);
      flatOn(b, F, [[out(p[0]), p[1] - 0.03], [out(q[0]), q[1] - 0.03], [out(q[0]), top + 0.03], [out(p[0]), top + 0.03]], lip, v0);
    }
    b.paint(look);
    if (lod > 1) {
      for (let i = 1; i < lights; i++) { const t = c - hw + i * each; F.quad(b, t - bar / 2, t + bar / 2, sill, A.at(t), back + (seat ? 0.14 : 0.05)); }
      F.quad(b, c - hw, c + hw, W.transom - 0.07, W.transom + 0.07, face - 0.02);
      return;
    }
    for (let i = 1; i < lights; i++) { const t = c - hw + i * each; rib(b, F, [[t, sill], [t, A.at(t) + 0.03]], bar, back, face, fine); }
    rib(b, F, [[c - hw, W.transom], [c + hw, W.transom]], bar * 1.15, back, face + 0.03, fine);
    const m = fine ? 3 : 2, thin = bar * 0.6, row = A.h - 0.1, stone = 0.66 * each;
    const head = (x0: number, hw: number, y: number, up: number, cap: number) => {
      const L = new Arch(x0, hw, y, up), pts = L.curve(m), o = face - 0.02;
      for (let q = 0; q + 1 < pts.length; q++) flatOn(b, F, [pts[q], pts[q + 1], [pts[q + 1][0], cap], [pts[q][0], cap]], o);
      if (fine) for (const s of [-1, 1]) {
        const t = x0 + s * hw * 0.55, h = L.at(t);
        flatOn(b, F, s < 0 ? [[t - hw * 0.2, h - hw * 0.1], [t + hw * 0.22, h - hw * 0.12], [t + hw * 0.02, h + 0.04]] : [[t - hw * 0.22, h - hw * 0.12], [t + hw * 0.2, h - hw * 0.1], [t - hw * 0.02, h + 0.04]], o);
      }
    };
    for (let i = 0; i < lights; i++) {
      const t = x(i), hw = each / 2 - bar / 2, up = hw * 1.5, crown = row + up;
      head(t, hw, row, up, crown + 0.05);
      head(t, hw, W.transom - bar * 0.5 - hw * 1.2, hw * 1.2, W.transom);
      if (A.at(t) > crown + 0.25) rib(b, F, [[t, crown], [t, A.at(t) + 0.03]], thin, back, face - 0.02, fine);
      for (let y = crown + stone; y < top; y += stone + 0.1) for (let q = -1; q <= 1; q += 2) {
        const mid = t + (q * each) / 4, w2 = each / 4 - thin / 2, outer = mid + Math.sign(mid - c) * w2;
        if (A.at(outer) > y + 0.04) head(mid, w2, y - w2 * 1.7, w2 * 1.7, y + 0.06);
      }
      if (fine) {
        b.paint(LEAD);
        const g0 = seat ? seat - 0.03 : 0.02;
        F.quad(b, t - 0.012, t + 0.012, sill, row + up * 0.8, g0);
        for (let y = sill + 0.5; y < row; y += 0.5) F.quad(b, t - each / 2, t + each / 2, y - 0.014, y + 0.014, g0 - 0.003);
        b.paint(look);
      }
    }

    const band = W.grand ? 0.5 : 0.3;
    if (fine) {
      moulding(b, F, A, sill, n, W.grand
        ? [[0, back], [0, lip - 0.1], [0.08, lip - 0.02], [0.12, lip + 0.1], [0.17, lip + 0.1], [0.2, lip + 0.04], [0.36, lip + 0.06], [0.39, lip + 0.18], [band, lip + 0.18], [band, -0.02]]
        : [[0, back], [0, lip - 0.08], [0.1, lip + 0.02], [0.16, lip + 0.02], [0.19, lip + 0.12], [band, lip + 0.12], [band, -0.02]], look, W.grand ? [0.8, 0.9, 1, 1.04, 0.85, 0.82, 1, 1.04, 0.9] : [0.8, 0.9, 1, 1, 1.04, 0.9]);
    } else moulding(b, F, A, sill, n, [[0, back], [0.05, lip + 0.1], [band, lip + 0.1], [band, -0.02]], look);
    if (W.grand && fine) {
      const mid = A.curve(6, 0.28);
      for (const [t, y] of mid) foil(b, F, t, y, 0.075, lip + 0.05, lip + 0.07, look);
    }
    F.box(b.paint(look), c - hw - band - 0.06, c + hw + band + 0.06, sill - 0.2, sill + 0.02, back, lip + 0.22);
    if (W.grand) F.box(b, c - hw - band, c + hw + band, sill - 0.5, sill - 0.2, 0, lip + 0.1);
  });
}

function pair(f: Plan, F: Side, c: number, sill = 1.6, w = 0.62, tall = 1.7) {
  const gap = 0.22, look = F.d.style.trim, cs = [c - (w + gap) / 2, c + (w + gap) / 2], out = w + gap / 2;
  const g = F.win(c, w, sill, tall, { ...GLASS, recess: 0.2, rows: 4, cols: 2, lit: 0.5 }, F.w.style.wall, 2, w + gap);
  if (!g) return;
  f.on(F.i, (k) => {
    if (k.lod > 1) return;
    const b = k.m, lod = k.lod > 0, seat = b.facade?.seat(g.win) ?? 0, o = seat ? seat + 0.1 : 0.05, head = sill + tall;
    b.paint(look);
    for (const x of cs) {
      const A = new Arch(x, w / 2, head - 0.42, 0.44), pts = A.curve(lod ? 2 : 3);
      for (let i = 0; i < pts.length - 1; i++) if (head - pts[i][1] > 0.01 || head - pts[i + 1][1] > 0.01) {
        b.paint(look);
        flatOn(b, F, [pts[i], pts[i + 1], [pts[i + 1][0], head + 0.03], [pts[i][0], head + 0.03]], o);
      }
      if (near(k)) { for (const s of [-1, 1]) F.prism(b, [[x + s * 0.2, head - 0.2], [x + s * 0.1, head - 0.08], [x + s * 0.07, head - 0.25]], o - 0.02, o - 0.02); }
    }
    F.bar(b, c - out - 0.12, c + out + 0.12, sill - 0.14, sill, 0.13, lod);
    F.bar(b, c - out - 0.2, c + out + 0.2, head + 0.06, head + 0.2, 0.1, lod);
    for (const s of [-1, 1]) F.bar(b, c + s * (out + 0.06), c + s * (out + 0.2), head - 0.6, head + 0.06, 0.1, lod);
  });
}


function band(b: MeshBuf, F: Face, a: number, z: number, lo: (t: number) => number, hi: (t: number) => number, o0: number, o1: number) {
  const e = F.e;
  flatOn(b, F, [[a, lo(a)], [z, lo(z)], [z, hi(z)], [a, hi(a)]], o1);
  b.faceTo([F.p(a, lo(a), o0), F.p(z, lo(z), o0), F.p(z, hi(z), o0), F.p(a, hi(a), o0)], -e.nx, 0, -e.nz);
  b.faceTo([F.p(a, hi(a), o0), F.p(z, hi(z), o0), F.p(z, hi(z), o1), F.p(a, hi(a), o1)], 0, 1, 0);
  b.faceTo([F.p(a, lo(a), o0), F.p(z, lo(z), o0), F.p(z, lo(z), o1), F.p(a, lo(a), o1)], 0, -1, 0);
}
const block = (b: MeshBuf, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, open = 1) => b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), 1, 0, open);
function spire(b: MeshBuf, x: number, z: number, r: number, y: number, tall: number) {
  const C: P3[] = [[x - r, y, z - r], [x + r, y, z - r], [x + r, y, z + r], [x - r, y, z + r]];
  C.forEach((p, i) => { const q = C[(i + 1) % 4]; b.faceTo([p, q, [x, y + tall, z]], (p[0] + q[0]) / 2 - x, 0.3, (p[2] + q[2]) / 2 - z); });
}
function cross(b: MeshBuf, F: Face, t: number, h: number, k: number, o: number, fine: boolean) {
  const w = 0.09 * k, arm = 0.36 * k, y = h + 0.95 * k;
  F.box(b, t - w * 2, t + w * 2, h - 0.1 * k, h + 0.3 * k, o - w * 1.6, o + w * 1.6, 1);
  F.box(b, t - w, t + w, h + 0.3 * k, h + 1.35 * k, o - w * 0.8, o + w * 0.8, 1);
  F.box(b, t - arm, t + arm, y - w, y + w, o - w * 0.9, o + w * 0.9);
  if (fine) for (const [dt, dh] of [[-arm, 0], [arm, 0], [0, 0.4 * k]]) { const q = w * 1.9; F.prism(b, [[t + dt - q, y + dh], [t + dt, y + dh - q], [t + dt + q, y + dh], [t + dt, y + dh + q]], o - w, o + w); }
}
function gablet(b: MeshBuf, F: Face, t: number, h: number, hw: number, rise: number, o: number, deep: number) {
  F.prism(b, [[t - hw, h], [t + hw, h], [t, h + rise]], -deep, o);
}
function panel(b: MeshBuf, F: Face, t: number, hw: number, h0: number, h1: number, look: Surf, fine: boolean, lod: number) {
  const A = new Arch(t, hw, h1 - hw * 1.6, hw * 1.6), n = fine ? 3 : 2;
  flatOn(b.paint(tone(look, 0.64)), F, A.path(h0, n), 0.02);
  b.paint(look);
  if (lod) return;
  moulding(b, F, A, h0, n, [[0, 0], [0.03, 0.09], [0.11, 0.09], [0.13, 0]], look, [0.8]);
  F.bar(b, t - hw - 0.13, t + hw + 0.13, h0 - 0.08, h0, 0.12);
  if (fine) foil(b, F, t, A.h - hw * 0.2, hw * 0.55, 0.02, 0.03, tone(look, 0.95));
}
function shield(b: MeshBuf, F: Face, t: number, h: number, r: number, o = 0) {
  F.prism(b, [[t - r, h + r], [t - r, h], [t - r * 0.6, h - r * 0.8], [t, h - r * 1.25], [t + r * 0.6, h - r * 0.8], [t + r, h], [t + r, h + r]], o, o + 0.06);
}

function turrets(f: Plan) {
  for (const p of TURRETS) for (const F of f.walls(p)) {
    const look = F.d.style.trim, wall = F.w.style.wall, c = (F.t0 + F.t1) / 2, { nx, nz } = F.e;
    const front = nx > 0.9, west = nx < -0.9;
    if (nz * (p === TURRETS[0] ? 1 : -1) > 0.9) continue;
    f.on(F.i, (k) => {
      if (k.lod > 1) return;
      const b = k.m, fine = near(k), lod = k.lod, top = k.top - F.base - 0.75;
      for (const s of [-1, 1]) panel(b, F, c + s * 0.27, 0.15, west ? 16.9 : 15.3, top - 0.3, look, fine, lod);
      if (west) return;
      b.paint(tone(look, 0.95));
      F.bar(b, F.t0, F.t1, 14.8, 15.0, 0.12, !!lod);
      F.bar(b, F.t0, F.t1, 12.2, 12.36, 0.1, !!lod);
      panel(b, F, c, 0.26, 12.7, 14.5, look, fine, lod);
      if (front) {
        b.paint(wall, 0, k.gr);
        F.bar(b, c - 0.62, c + 0.62, -1, 6.2, 0.42, false);
        F.bar(b, c - 0.5, c + 0.5, 6.3, 10.2, 0.22, false);
        band(b.paint(tone(look, 0.95)), F, c - 0.66, c + 0.66, () => 6.15, () => 6.35, 0, 0.48);
        gablet(b, F, c, 10.2, 0.56, 0.8, 0.28, -0.1);
        const G = faceOn('E', F.e.a[0] + 0.22, F.base, F.t0, F.t1);
        panel(b, G, c, 0.24, 7.0, 9.7, look, fine, lod);
        if (fine) { b.paint(look); for (const t of along(c - 0.4, c + 0.4, 4)) G.prism(b, [[t - 0.09, 9.85], [t + 0.09, 9.85], [t, 10.2]], 0, 0.16); }
      } else {
        panel(b, F, c, 0.26, 9.0, 11.8, look, fine, lod);
        panel(b, F, c, 0.26, 6.3, 8.5, look, fine, lod);
        F.bar(b.paint(look), F.t0, F.t1, 8.7, 8.85, 0.1, !!lod);
        if (fine) shield(b.paint(look), F, c, 13.4, 0.13, 0.02);
      }
    });
    if (front) f.solid(F.i, (col) => F.box(col, c - 0.62, c + 0.62, -1, 6.2, 0, 0.42, 1));
  }
}

function gable(f: Plan, F: Side, a: number, z: number) {
  const c = (F.t0 + F.t1) / 2, half = (F.t1 - F.t0) / 2, rise = F.d.roof.top - F.q.y1, wall = F.d.style.wall, look = F.d.style.trim;
  const R = (up: number) => (t: number) => F.top + rise * (1 - Math.abs(t - c) / half) + up;
  f.on(F.i, (k) => {
    const b = k.m, fine = near(k), o0 = -0.3, o1 = 0.1;
    for (const [p, q] of [[a, c], [c, z]]) {
      band(b.paint(wall), F, p, q, R(-0.35), R(0.25), o0, o1);
      if (k.lod > 1) { band(b.paint(look), F, p, q, R(0.25), R(1.05), o0 + 0.1, o1); continue; }
      band(b.paint(look), F, p, q, R(0.18), R(0.32), o0, o1 + 0.14);
      band(b, F, p, q, R(0.9), R(1.05), o0 - 0.03, o1 + 0.05);
      const n = 4, step = (q - p) / n;
      for (let i = 0; i <= n; i++) {
        const t = Math.min(q - 0.08, Math.max(p + 0.08, p + i * step));
        F.box(b, t - 0.1, t + 0.1, R(0.2)(t), R(i % 2 ? 1.35 : 1.2)(t), o0 + 0.06, o1 - 0.06, 1);
        const [x, y, zz] = F.p(t, R(i % 2 ? 1.35 : 1.2)(t), -0.1);
        if (fine) spire(b, x, zz, 0.11, y, 0.35);
        if (i === n) continue;
        const m = p + (i + 0.5) * step, L = step / 2 - 0.1;
        for (const s of [-1, 1]) {
          const u = m + s * L;
          F.prism(b, [[u, R(0.5)(u)], [m, R(0.95)(m)], [u, R(0.95)(u)]], o0 + 0.1, o1 - 0.1);
        }
        if (fine) { F.quad(b.paint(tone(look, 0.6)), m - 0.09, m + 0.09, R(-0.14)(m) - 0.08, R(-0.14)(m) + 0.08, o1 + 0.015); b.paint(look); }
      }
    }
    F.box(b.paint(wall), c - 0.2, c + 0.2, R(0)(c), R(1.15)(c), o0, o1, 1);
    cross(b.paint(look), F, c, R(1.2)(c), 1.5, -0.1, fine);
  });
}


const OAK = paint(0xa86c34, S.wood), DEEP = 0.62, HW = 0.98;
function porch(f: Plan, D: Doorway, F: Side) {
  const { c, floor } = D, wall = F.d.style.wall, look = F.d.style.trim, head = floor + 2.5, half = (F.t1 - F.t0) / 2;
  const A = new Arch(c, HW, head + 0.12, 1.3), RING = 0.62, eave = 5.25, peak = 7.35, R = (t: number) => peak - ((peak - eave) * Math.abs(t - c)) / half;
  const roof = F.d.roof;
  F.d.roof = { ...roof, eaves: roof.eaves.filter((v) => !v.q.some((p) => p[0] > F.q.box.maxX + 0.02)) };
  const piers = [F.t0 + 0.3, F.t1 - 0.3], inner = HW + RING;
  const N = faceOn('N', F.t0, F.base, F.q.box.maxX, F.q.box.maxX + DEEP), So = faceOn('S', F.t1, F.base, F.q.box.maxX, F.q.box.maxX + DEEP);

  f.solid(F.i, (col) => { for (const s of [-1, 1]) F.box(col, c + s * (HW + 0.15), c + s * half, -1, 5, 0, DEEP, 1); });
  f.on(F.i, (k: MassSite) => {
    const b = k.m, fine = near(k), lod = k.lod, n = fine ? 8 : lod ? 4 : 3;
    b.paint(wall, 0, k.gr);
    for (const G of [F, N, So]) if (G !== F) flatOn(b, G, [[G.t0, -1], [G.t1, -1], [G.t1, eave], [G.t0, eave]], 0);
    for (const s of [-1, 1]) {
      const [p, q] = s < 0 ? [F.t0, c - inner + 0.04] : [c + inner - 0.04, F.t1];
      flatOn(b, F, [[p, -1], [q, -1], [q, R(q)], [p, R(p)]], DEEP);
    }
    const rim = A.curve(n, RING - 0.04);
    for (let i = 0; i + 1 < rim.length; i++) flatOn(b, F, [rim[i], rim[i + 1], [rim[i + 1][0], R(rim[i + 1][0])], [rim[i][0], R(rim[i][0])]], DEEP);
    for (const s of [-1, 1]) band(b.paint(look), F, s < 0 ? F.t0 - 0.05 : c, s < 0 ? c : F.t1 + 0.05, (t) => R(t) - 0.22, (t) => R(t) + 0.08, 0, DEEP + 0.1);
    b.faceTo([F.p(F.t0, eave, 0), F.p(c, peak, 0), F.p(F.t1, eave, 0)], -F.e.nx, 0, -F.e.nz);
    b.paint(look);
    cross(b, F, c, peak + 0.05, 0.75, DEEP - 0.2, fine);

    if (fine) moulding(b, F, A, floor, n, [[0, 0], [0, 0.2], [0.05, 0.26], [0.1, 0.27], [0.13, 0.34], [0.17, 0.35], [0.2, 0.41], [0.38, 0.44], [0.41, 0.53], [0.46, 0.55], [0.5, 0.62], [RING, DEEP + 0.09], [RING + 0.03, DEEP]], look, [0.75, 0.9, 1, 0.78, 1, 0.8, 0.86, 0.9, 1, 0.85, 1.05, 0.9]);
    else moulding(b, F, A, floor, n, [[0, 0], [0.05, 0.3], [0.42, 0.45], [RING, DEEP + 0.09]], look, [0.75, 0.9, 1.03]);

    const tym = A.path(head, n);
    flatOn(b.paint(tone(look, 0.97)), F, tym, 0.17);
    F.box(b.paint(look), c - HW - 0.02, c + HW + 0.02, head - 0.04, head + 0.1, 0, 0.24);

    F.quad(b.paint(OAK), c - HW, c + HW, floor, head, 0.08);
    if (lod < 2) {
      F.box(b.paint(tone(OAK, 1.08)), c - 0.05, c + 0.05, floor, head, 0.08, 0.16, 3);
      b.paint(tone(OAK, 0.8));
      for (const s of [-1, 1]) for (const t of along(c + s * 0.14, c + s * (HW - 0.1), 3)) {
        const w = 0.1;
        if (fine) { F.quad(b, t - w, t + w, floor + 0.25, head - 0.2, 0.09); }
        else F.quad(b, t - 0.04, t + 0.04, floor + 0.25, head - 0.2, 0.1);
      }
      b.paint(IRON);
      for (const s of [-1, 1]) F.box(b, c + s * 0.14 - 0.03, c + s * 0.14 + 0.03, floor + 0.85, floor + 1.3, 0.1, 0.17);
    }
    if (fine) {
      b.paint(tone(OAK, 1.1));
      for (const y of [floor, head - 0.24]) F.box(b, c - HW, c + HW, y, y + 0.24, 0.08, 0.12, 3);
      for (const s of [-1, 1]) {
        const cols = [c + s * 0.05, ...along(c + s * 0.14, c + s * (HW - 0.1), 3).flatMap((t) => [t - s * 0.1, t + s * 0.1]), c + s * HW];
        for (let i = 0; i < cols.length; i += 2) F.box(b, cols[i], cols[i + 1], floor + 0.24, head - 0.24, 0.08, 0.12, 3);
      }
      b.paint(look);
      for (const [dt, hw, h] of [[0, 0.3, 0.72], [-0.6, 0.22, 0.4], [0.6, 0.22, 0.4]]) {
        const L = new Arch(c + dt, hw, head + 0.14 + h, hw * 1.4);
        flatOn(b.paint(tone(look, 0.8)), F, L.path(head + 0.18, 3), 0.18);
        rib(b.paint(tone(look, 1.06)), F, L.path(head + 0.14, 3), 0.07, 0.17, 0.22, true);
        shield(b.paint(tone(look, 0.95)), F, c + dt, head + 0.2 + h * 0.6, hw * 0.45, 0.17);
        foil(b, F, c + dt, L.top - hw * 0.6, hw * 0.36, 0.18, 0.19, look);
      }
      const row = A.curve(5, 0.29);
      for (const [t, y] of row.slice(1, -1)) foil(b, F, t, y, 0.075, 0.42, 0.435, look);
      for (const s of [-1, 1]) {
        for (const [d, o] of [[0.075, 0.27], [0.435, 0.55]]) { const [x, y, z] = F.p(c + s * (HW + d), floor + 0.3, o); b.paint(look).cyl(x, y, z, 0.035, 0.035, head - floor - 0.2, 6, false); }
        const t = c + s * (HW + 0.3);
        flatOn(b.paint(tone(look, 0.74)), F, new Arch(t, 0.1, head - 0.6, 0.2).path(floor + 0.5, 2), 0.46);
        F.box(b.paint(look), t - 0.16, t + 0.16, head - 0.4, head - 0.05, 0.4, 0.6);
        F.box(b, t - 0.14, t + 0.14, floor + 0.4, floor + 0.5, 0.4, 0.58);
        for (const u of [-0.1, 0, 0.1]) F.prism(b, [[t + u - 0.05, head - 0.05], [t + u + 0.05, head - 0.05], [t + u, head + 0.12]], 0.45, 0.6);
        F.box(b, c + s * (HW + 0.02), c + s * inner, floor, floor + 0.32, 0.05, DEEP + 0.06, 1);
      }
    }
    b.paint(look);
    if (lod < 2) for (const s of [-1, 1]) for (const d of [0.75, 1.4]) {
      const t = c + s * d, y = R(t);
      F.box(b, t - 0.07, t + 0.07, y - 0.5, y + 0.25, DEEP - 0.05, DEEP + 0.16, 1);
      const [x, , z] = F.p(t, 0, DEEP + 0.055); spire(b, x, z, 0.08, F.y(y + 0.25), 0.4);
      if (fine) { F.quad(b.paint(tone(look, 0.62)), t - 0.035, t + 0.035, y - 0.45, y - 0.25, DEEP + 0.17); b.paint(look); }
    }
    for (const t of piers) {
      b.paint(wall, 0, k.gr);
      F.box(b, t - 0.32, t + 0.32, -1, 3.3, 0.2, DEEP + 0.4, 1);
      F.box(b, t - 0.26, t + 0.26, 3.3, eave + 0.75, DEEP - 0.45, DEEP + 0.18, 1);
      b.paint(look);
      const e = F.e, y = 3.3;
      b.faceTo([F.p(t - 0.34, y, DEEP + 0.42), F.p(t + 0.34, y, DEEP + 0.42), F.p(t + 0.34, y + 0.35, DEEP + 0.1), F.p(t - 0.34, y + 0.35, DEEP + 0.1)], e.nx, 1, e.nz);
      for (const s of [-1, 1]) b.faceTo([F.p(t + s * 0.33, y, DEEP), F.p(t + s * 0.33, y, DEEP + 0.4), F.p(t + s * 0.33, y + 0.35, DEEP + 0.1), F.p(t + s * 0.33, y + 0.35, DEEP)], e.tx * s * F.sgn, 0, e.tz * s * F.sgn);
      F.box(b, t - 0.31, t + 0.31, eave + 0.6, eave + 0.8, DEEP - 0.5, DEEP + 0.23);
      const [x, , z] = F.p(t, 0, DEEP - 0.135);
      spire(b, x, z, 0.25, F.y(eave + 0.8), 1.15);
      if (lod) continue;
      F.prism(b, [[t - 0.28, eave - 0.35], [t + 0.28, eave - 0.35], [t, eave + 0.15]], DEEP + 0.1, DEEP + 0.27);
      if (fine) shield(b.paint(tone(look, 1.08)), F, t, eave - 0.6, 0.1, DEEP + 0.18);
    }
    if (lod < 2) {
      const t = piers[0] + 0.02, y = 4.3, o = DEEP + 0.34;
      b.paint(IRON);
      F.box(b, t - 0.02, t + 0.02, y - 0.55, y - 0.2, DEEP + 0.18, o);
      F.box(b, t - 0.17, t + 0.17, y - 0.3, y + 0.3, o - 0.16, o + 0.16);
      const [x, , z] = F.p(t, 0, o); spire(b, x, z, 0.2, F.y(y + 0.3), 0.22);
      F.box(b.paint(LAMP), t - 0.18, t + 0.18, y - 0.22, y + 0.2, o - 0.1, o + 0.1, 3);
      F.box(b, t - 0.11, t + 0.11, y - 0.22, y + 0.2, o + 0.1, o + 0.175, 3);
    }
  });
}


export const TERRACE = { back: -155.6, edge: -152.5, north: 206.6, south: 210.0, rampW: -154.5, rampE: -152.8, rampEnd: 218.8 };

function landing(f: Plan, D: Doorway) {
  const { back, edge, north, south, rampW, rampE, rampEnd } = TERRACE, y = D.f.y(D.floor), low = f.m.base - 1, lip = 0.14, th = 0.28, capT = 0.11;
  const g = (x: number, z: number) => groundAt(f.m, x, z);
  const c = (north + south) / 2, foot = g(edge + 1.6, c), rise = y - foot, n = Math.ceil(rise / 0.17), run = 0.38, end = edge + (n - 1) * run;
  const start = south + 0.5, down = g((rampW + rampE) / 2, rampEnd) + 0.03, on = (z: number) => y + ((down - y) * Math.max(0, Math.min(1, (z - start) / (rampEnd - start))));
  const level = () => y, east = end + 0.12, bedEnd = 217.4, bedN = 205.2;
  type Fall = (z: number) => number;
  const slab = (b: MeshBuf, x0: number, x1: number, z0: number, z1: number, H: Fall, up = 0, under = 0, top = true) => {
    const P = (x: number, z: number, lo = false): P3 => [x, lo ? (under ? H(z) + up - under : low) : H(z) + up, z];
    if (top) b.faceTo([P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)], 0, 1, 0);
    for (const [x, s] of [[x0, -1], [x1, 1]]) b.faceTo([P(x, z0, true), P(x, z1, true), P(x, z1), P(x, z0)], s, 0, 0);
    for (const [z, s] of [[z0, -1], [z1, 1]]) b.faceTo([P(x0, z, true), P(x1, z, true), P(x1, z), P(x0, z)], 0, 0, s);
  };
  const beds: [number, number, number, number, Fall][] = [[back, east, bedN, north, level], [rampE, east, south, start, level], [rampE, east, start, bedEnd, on]];
  const rail = (b: MeshBuf, path: P3[], base: (p: P3) => number, posts: number) => {
    for (let i = 0; i + 1 < path.length; i++) {
      const p = path[i], q = path[i + 1], m = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / posts));
      b.beam(p, q, 0.05);
      for (let j = 0; j <= (i === path.length - 2 ? m : m - 1); j++) {
        const u = j / m, v: P3 = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u], y0 = base(v) - 0.2;
        b.box(v[0], y0, v[2], 0.045, v[1] - y0, 0.045, 1, 0, 3);
      }
    }
  };

  f.on(D.i, (k) => {
    const b = k.m, fine = near(k), r = rise / n;
    block(b.paint(PAVING), back, north, edge, start, low, y);
    if (k.lod > 1) b.paint(TREAD).faceTo([[edge, y, north], [edge, y, south], [end + run, foot, south], [end + run, foot, north]], 0, 1, 0);
    else for (let j = 1; j < n; j++) {
      block(b.paint(TREAD), edge + (j - 1) * run, north, edge + j * run, south, low, y - j * r);
      if (fine) block(b.paint(tone(TREAD, 1.05)), edge + j * run, north, edge + j * run + 0.03, south, y - j * r - 0.05, y - j * r - 0.005, 3);
    }
    slab(b.paint(PAVING), rampW, rampE, start, rampEnd, on);
    beds.forEach(([x0, x1, z0, z1, H], i) => {
      slab(b.paint(BRICK), x0, x1, z0, z1, H, k.lod > 1 ? lip : lip - capT, 0, k.lod > 1);
      if (k.lod > 1) return;
      const o = 0.04, X0 = x0 - o, X1 = x1 + o, Z0 = i === 2 ? z0 : z0 - o, Z1 = i === 1 ? z1 : z1 + o;
      const cap = (a: number, d: number, p: number, q: number) => { if (q - p > 0.01) slab(b.paint(CAP), a, d, p, q, H, lip, capT); };
      const p = i === 2 ? Z0 : Z0 + th + o, q = i === 1 ? Z1 : Z1 - th - o;
      cap(X0, X1, Z0, p); cap(X0, X1, q, Z1);
      cap(X0, x0 + th, p, q); cap(x1 - th, X1, p, q);
      b.paint(TURF).faceTo([[x0 + th, H(p) + lip - 0.05, p], [x1 - th, H(p) + lip - 0.05, p], [x1 - th, H(q) + lip - 0.05, q], [x0 + th, H(q) + lip - 0.05, q]], 0, 1, 0);
    });
    slab(b.paint(BRICK), back, rampW, start, start + th, level, lip - capT + 0.01);
    slab(b, rampW - th, rampW, start + th, rampEnd, on, lip - capT + 0.01);
    slab(b.paint(CAP), back, rampW + 0.03, start, start + th, level, lip - 0.01, capT);
    slab(b, rampW - th - 0.03, rampW + 0.03, start + th, rampEnd, on, lip - 0.01, capT);
    if (k.lod > 1) return;
    b.paint(IRON);
    for (const z of [c - 0.85, c + 0.85]) rail(b, [[edge - 0.3, y + 0.9, z], [edge, y + 0.9, z], [end + run, foot + r + 0.9, z]], (p) => (p[0] <= edge ? y : y - ((p[0] - edge) / (n * run)) * rise), 3);
    for (const x of [rampW + 0.08, rampE - 0.08]) {
      rail(b, [[x, y + 0.9, start + 0.4], [x, on(rampEnd - 0.4) + 0.9, rampEnd - 0.4]], (p) => on(p[2]), 2);
      if (fine) b.beam([x, on(start + 0.4) + 0.25, start + 0.4], [x, on(rampEnd - 0.4) + 0.25, rampEnd - 0.4], 0.035);
    }
  });
  f.solid(D.i, (col) => {
    block(col, back, north, edge, start, low, y);
    col.faceTo([[edge, y, north], [edge, y, south], [end + run, foot - 0.02, south], [end + run, foot - 0.02, north]], 0, 1, 0);
    col.faceTo([[rampW, y, start], [rampE, y, start], [rampE, down, rampEnd], [rampW, down, rampEnd]], 0, 1, 0);
    for (const [x0, x1, z0, z1, H] of beds) slab(col, x0, x1, z0, z1, H, lip);
    slab(col, rampW - th, rampW, start, rampEnd, on, lip);
  });
}

export const handDoors = new WeakSet<Door>();

export const isChapel = (b: Building) => b.id === CHAPEL && ours(b);

export const chapel: Site = {
  style(st, { mass }) {
    if (mass.part === NAVE || mass.part === PORCH) st.feat.delete('crenellation');
    if (mass.part === PORCH) { st.cornice = 0; st.overhang = 0; st.bands = false; }
    if (mass.part === 1 || mass.part === 2) st.bands = false;
  },
  ...planned(ours, (f) => {
    const D = doorway(f.m), P = f.wall(PORCH, 'E'), E = f.wall(NAVE, 'E');
    if (!D || !P || !E || D.o.wall !== P.w) return;
    handDoors.add(D.o);
    P.clear();
    porch(f, D, P);
    landing(f, D);

    E.clear();
    E.style((st) => { st.cornice = 0; });
    const mid = (E.t0 + E.t1) / 2;
    glaze(f, E, { c: mid, w: 4.1, sill: 7.5, top: 14.95, rise: 2.8, lights: 5, transom: 8.75, grand: true });
    gable(f, E, mid - 3.2, mid + 3.2);

    for (const dir of ['N', 'S'] as const) {
      const F = f.wall(NAVE, dir);
      if (F) {
        F.clear();
        for (const [a, z] of stretches(F)) if (z - a > 3) glaze(f, F, { c: (a + z) / 2, w: 2.6, sill: 6.6, top: 14.1, rise: 1.9, lights: 3, transom: 9.4 });
      }
      const G = f.wall(CHANCEL, dir);
      if (G) { G.clear(); glaze(f, G, { c: (G.t0 + G.t1) / 2 - 0.1, w: 2.1, sill: 6.6, top: 11.8, rise: 1.5, lights: 3, transom: 8.6 }); }
    }
    turrets(f);

    for (const F of [...f.walls(BASE), ...f.walls(PORCH)]) {
      if (F.w === P.w) continue;
      F.clear();
      for (const [a, z, low] of stretches(F)) {
        const len = z - a;
        if (len < 2 || low > 1) continue;
        if (F.q.part === PORCH) { pair(f, F, (a + z) / 2 - 0.1, 2.0, 0.55, 1.6); continue; }
        const count = Math.max(1, Math.round(len / 4.8));
        for (const c of along(a, z, count)) pair(f, F, c, 1.6, len < 3.2 ? 0.5 : 0.62);
      }
    }
  }),
};
