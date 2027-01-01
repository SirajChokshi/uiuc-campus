import type { XZ } from '../../../../core/data.ts';
import { tintBytes } from '../../mesh.ts';
import { Line, dist, edgeDist, hash2, inPoly, noise, smooth } from '../../util.ts';
import type { Kit } from '../kit.ts';
import type { Sink } from '../types.ts';
import { THINGS } from './catalog.ts';
import { BOARD, CHAIN, Mdl, SCREEN, matte, metal, paint, template, wood } from './model.ts';
import type { Canopy, Heap, Item, Run, Sign, Site } from './site.ts';
import * as Y from './yard.ts';

export const NET = 'construction.net', SIGN = 'construction.sign', RUT = 'construction.rut';
export const COLS = 2, ROWS = 8;

export const lodOf = (o: Sink) => (o.lod ? 2 : o.quality === 'low' ? 1 : 0);
export const mdl = (o: Sink, x: number, z: number, k: Kit = o.mid) => new Mdl(k, o.near ? o.fine(x, z) : null, lodOf(o));

export const dressed = (o: Sink, x: number, z: number) => { const m = mdl(o, x, z, o.big); if (!m.far) { m.net = o.own(NET); m.glow = o.own(RUT); } return m; };

const SMALL: Record<string, (m: Mdl) => void> = { jersey: Y.jersey, barrel: Y.barrel, cone: Y.cone };

export function thing(o: Sink, it: Item) {
  const T = THINGS[it.id], lod = lodOf(o);
  if (lod === 2 && (!T || it.id.startsWith('mess') || T.h < 1)) return;
  const t = template(o.mid.t, it.id, lod, T ? T.build : SMALL[it.id]);
  (T?.tall ? o.big : T && !T.h ? o.flat : o.mid).stamp(t.body, it.x, it.y, it.z, it.yaw, 1, it.k);
  if (t.glass) o.own(RUT).stamp(t.glass, it.x, it.y, it.z, it.yaw);
  if (t.fine && o.near) o.fine(it.x, it.z).stamp(t.fine, it.x, it.y, it.z, it.yaw, 1, it.k);
}

const code = (k: Kit, tint: number, b: number, a: number) => { const c = tintBytes(tint, b); k.c = c; k.layer = a >> 3; k.bias = a & 7; return k; };

function sheet(k: Kit, a: XZ, b: XZ, ya0: number, yb0: number, ya1: number, yb1: number, u0: number, v0: number, u1: number, v1: number) {
  const L = dist(a, b) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, i = k.n;
  k.v(a[0], ya0, a[1], nx, 0, nz, u0, v0); k.v(b[0], yb0, b[1], nx, 0, nz, u1, v0); k.v(b[0], yb1, b[1], nx, 0, nz, u1, v1); k.v(a[0], ya1, a[1], nx, 0, nz, u0, v1);
  k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

export function fence(o: Sink, S: Site, r: Run) {
  const t = o.mid.t, line = new Line(r.pts), lod = lodOf(o), mid = line.pt(line.len / 2);
  if (r.style === 'silt' && lod === 2) return;
  const m = mdl(o, mid[0], mid[1]);
  m.frame(0, 0, 0, 0);
  const galv = metal(0xb8bcbe, 0.15), H = r.style === 'board' ? 3.0 : 1.95;
  let u = 0;
  for (let e = 1; e < r.pts.length; e++) {
    const a = r.pts[e - 1], b = r.pts[e], L = dist(a, b), n = Math.max(1, Math.round(L / (lod === 2 ? 9 : 3.2)));
    for (let i = 0; i < n; i++) {
      const P: XZ = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], Q: XZ = [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n];
      const l = L / n, y0 = t.at(P[0], P[1]), y1 = t.at(Q[0], Q[1]), h = hash2(Math.round(P[0] * 3), Math.round(P[1] * 3));
      if (r.style === 'silt') {
        const top0 = y0 + 0.62 + (h - 0.5) * 0.08, top1 = y1 + 0.62 + (hash2(Math.round(Q[0] * 3), Math.round(Q[1] * 3)) - 0.5) * 0.08, nx = -(Q[1] - P[1]) / l, nz = (Q[0] - P[0]) / l;
        for (const s of [1, -1]) {
          const k = m.cur, j = k.n;
          const A = s > 0 ? [P, y0, top0] as const : [Q, y1, top1] as const, B = s > 0 ? [Q, y1, top1] as const : [P, y0, top0] as const;
          m.cur.paint('cloth', 0x8a7458, 0.9, 0.5);
          k.v(A[0][0], A[1] - 0.1, A[0][1], nx * s, 0, nz * s, 0, 0); k.v(B[0][0], B[1] - 0.1, B[0][1], nx * s, 0, nz * s, l, 0);
          k.v(B[0][0], B[1] + 0.12, B[0][1], nx * s, 0, nz * s, l, 0.2); k.v(A[0][0], A[1] + 0.12, A[0][1], nx * s, 0, nz * s, 0, 0.2);
          k.paint('cloth', 0x58585a, 1, 0.5);
          k.v(A[0][0], A[1] + 0.12, A[0][1], nx * s, 0, nz * s, 0, 0.2); k.v(B[0][0], B[1] + 0.12, B[0][1], nx * s, 0, nz * s, l, 0.2);
          k.v(B[0][0], B[2], B[0][1], nx * s, 0, nz * s, l, 0.7); k.v(A[0][0], A[2], A[0][1], nx * s, 0, nz * s, 0, 0.7);
          k.idx.push(j, j + 1, j + 2, j, j + 2, j + 3, j + 4, j + 5, j + 6, j + 4, j + 6, j + 7);
        }
        m.mat(wood(0xb09470, 0.5)).bar([P[0], y0 - 0.1, P[1]], [P[0], y0 + 0.9, P[1]], 0.045);
        m.bar([(P[0] + Q[0]) / 2, (y0 + y1) / 2 - 0.1, (P[1] + Q[1]) / 2], [(P[0] + Q[0]) / 2, (y0 + y1) / 2 + 0.9, (P[1] + Q[1]) / 2], 0.045);
        continue;
      }
      if (r.style === 'board') {
        const yaw = Math.atan2(-(Q[1] - P[1]), Q[0] - P[0]), yb = Math.max(y0, y1), body = S.fact.campus ? 0x24385a : 0x45484c, band = S.fact.campus ? 0xd0502c : 0xc4a060;
        m.frame((P[0] + Q[0]) / 2, yb, (P[1] + Q[1]) / 2, yaw);
        m.mat(['matte', body, 0.3], 0.8).box(0, -0.6, 0, l, H + 0.6, 0.14, 0, false);
        const k = o.own(NET), sheets = lod === 2 ? 1 : Math.max(1, Math.round(l / 1.22)), N = m.ax([0, 0, 1]);
        const face = (x0: number, x1: number, ya: number, yc: number, dd: number, tint: number, br: number, sd: number) => {
          code(k, tint, br, BOARD);
          const j = k.n, A = m.P(x0, ya, sd * dd), B = m.P(x1, yc, sd * dd), sh = u + l / 2;
          k.v(A[0], yb + ya, A[2], N[0] * sd, 0, N[2] * sd, sh + x0, ya); k.v(B[0], yb + ya, B[2], N[0] * sd, 0, N[2] * sd, sh + x1, ya);
          k.v(B[0], yb + yc, B[2], N[0] * sd, 0, N[2] * sd, sh + x1, yc); k.v(A[0], yb + yc, A[2], N[0] * sd, 0, N[2] * sd, sh + x0, yc);
          k.idx.push(j, j + 1, j + 2, j, j + 2, j + 3);
        };
        for (let s = 0; s < sheets; s++) {
          const x0 = -l / 2 + (l * s) / sheets + (lod === 2 ? 0 : 0.008), x1 = -l / 2 + (l * (s + 1)) / sheets - (lod === 2 ? 0 : 0.008), q = hash2(s, Math.round(P[0] * 5 + P[1] * 3)), br = 0.9 + q * 0.2;
          for (const sd of [1, -1]) { face(x0, x1, -0.6, 0.75, 0.085, body, br, sd); face(x0, x1, 0.75, 1.05, 0.085, band, br, sd); face(x0, x1, 1.05, H, 0.085, body, br, sd); }
        }
        u += l;
        m.mat(metal(0x8c9094, 0.2)).box(0, H, 0, l, 0.05, 0.24, 0.01);
        if (!lod) m.mat(['matte', 0x24262a, 0.4]).box(-l / 2, -0.3, 0, 0.1, H + 0.3, 0.22, 0.01, false);
        m.frame(0, 0, 0, 0);
        continue;
      }
      const k = o.own(NET), scr = r.style !== 'mesh';
      const lo = 0.08, split = 0.5;
      code(k, 0xffffff, 1, CHAIN);
      const i0 = k.n, nx = -(Q[1] - P[1]) / l, nz = (Q[0] - P[0]) / l, along = Math.atan2(-(Q[1] - P[1]), Q[0] - P[0]);
      const row = (hh: number, br: number) => {
        if (scr) code(k, S.screen, br * (0.95 + h * 0.12), SCREEN);
        const j = k.n; k.v(P[0], y0 + hh, P[1], nx, 0, nz, u, hh); k.v(Q[0], y1 + hh, Q[1], nx, 0, nz, u + l, hh); return j;
      };
      if (scr) {
        row(lo, 0.6); row(split, 1); row(H - 0.05, 1.05);
        for (const j of [i0, i0 + 2]) k.idx.push(j, j + 1, j + 3, j, j + 3, j + 2);
      } else sheet(k, P, Q, y0 + lo, y1 + lo, y0 + H - 0.05, y1 + H - 0.05, u, lo, u + l, H - 0.05);
      u += l;
      m.mat(galv);
      const postAt = (A: XZ, y: number) => {
        if (lod) m.bar([A[0], y, A[1]], [A[0], y + H, A[1]], 0.06); else {
          m.cur.tube([A[0], y - 0.1, A[1]], [A[0], y + H, A[1]], 0.03, 6);
          m.fine(() => { m.mat(matte(0x2a2a2a, 0.2)).rbox(A[0], y + 0.05, A[1], 0.6, 0.12, 0.25, 0, along - Math.PI / 2, 0); });
        }
      };
      postAt(P, y0);
      if (i === n - 1 && e === r.pts.length - 1) postAt(Q, y1);
      if (lod < 2) m.cur.tube([P[0], y0 + H - 0.03, P[1]], [Q[0], y1 + H - 0.03, Q[1]], 0.024, lod ? 3 : 5);
      if (lod === 0) m.cur.tube([P[0], y0 + 0.1, P[1]], [Q[0], y1 + 0.1, Q[1]], 0.02, 4);
      if (r.style === 'gate' && lod < 2) {
        m.bar([P[0], y0 + 0.12, P[1]], [Q[0], y1 + H - 0.1, Q[1]], 0.04);
        m.mat(matte(0x222222, 0)).turn([Q[0] - nx * 0.04, y1 + 0.1, Q[1] - nz * 0.04], [nx, 0, nz], [[0, 0], [0.1, 0], [0.1, 0.08], [0, 0.08]], 10);
      }
      if (lod === 0 && h > 0.72 && scr) m.fine(() => { m.mat(['cloth', 0xcfc6b0, 0.6]).rbox(P[0], y0 + 0.1, P[1], 0.55, 0.16, 0.32, 0, along + h, 0.06); });
    }
  }
}

export function sign(o: Sink, s: Sign) {
  if (o.lod) return;
  const m = mdl(o, s.x, s.z).frame(s.x, s.y, s.z, s.yaw), y0 = s.w > 4 ? 1.0 : s.w > 2 ? 0.5 : 1.15;
  m.mat(matte(0xdadad6, 0.3)).box(0, y0 - 0.03, 0.03, s.w + 0.06, s.h + 0.06, 0.06, 0, true);
  if (s.w < 4) for (const x of [-s.w * 0.4, s.w * 0.4]) m.mat(metal(0x8c9094)).bar([x, 0, 0.09], [x, y0 + s.h, 0.09], 0.06);
  const k = code(o.own(SIGN), 0xffffff, 1, 0), c = s.cell % COLS, r = Math.floor(s.cell / COLS);
  const A = m.P(s.w / 2, y0, -0.01), B = m.P(-s.w / 2, y0, -0.01);
  sheet(k, [A[0], A[2]], [B[0], B[2]], A[1], B[1], A[1] + s.h, B[1] + s.h, c / COLS, 1 - (r + 1) / ROWS, (c + 1) / COLS, 1 - r / ROWS);
}

export function heap(o: Sink, h: Heap) {
  const lod = lodOf(o), k = lod === 2 ? o.big : o.mid, t = k.t, NA = lod === 0 ? 36 : lod === 1 ? 14 : 8, NR = lod === 0 ? 10 : lod === 1 ? 4 : 2;
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  const [layer, tint] = ([['earth', 0xe0d0c0], ['ballast', 0xb8ac9c], ['earth', 0xc0a890]] as [string, number][])[h.kind];
  const H = (a: number, r: number) => {
    const wob = 1 + (noise(Math.cos(a) * 1.5 + 5, Math.sin(a) * 1.5 + 5, h.seed) - 0.5) * 0.45;
    const lx = Math.cos(a) * r * h.rx * wob, lz = Math.sin(a) * r * h.rz * wob;
    const lump = lod ? 0 : (noise(lx * 0.9 + 20, lz * 0.9 + 20, h.seed) - 0.5) * 0.35 * (1 - r);
    const prof = Math.max(0, Math.min(1, (1 - r) * 1.25)) ** 1.15;
    return [h.x + lx * c + lz * s, prof * h.h * (0.85 + 0.3 * noise(lx * 0.3 + 9, lz * 0.3 + 9, h.seed + 1)) + lump - (r >= 1 ? 0.12 : 0), h.z - lx * s + lz * c];
  };
  const P: number[][] = [];
  for (let j = 0; j <= NR; j++) for (let i = 0; i < NA; i++) { const q = H((i / NA) * Math.PI * 2, j / NR); P.push([q[0], t.at(q[0], q[2]) + q[1], q[2]]); }
  const i0 = k.n;
  k.paint(layer, tint, 1, 0);
  for (let j = 0; j <= NR; j++) for (let i = 0; i < NA; i++) {
    const q = P[j * NA + i], a = P[j * NA + ((i + 1) % NA)], b = P[j * NA + ((i + NA - 1) % NA)], d = P[Math.min(NR, j + 1) * NA + i], e = P[Math.max(0, j - 1) * NA + i];
    let n = [0, 1, 0];
    if (j) { const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [d[0] - e[0], d[1] - e[1], d[2] - e[2]]; n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = (Math.hypot(n[0], n[1], n[2]) || 1) * (n[1] < 0 ? -1 : 1); n = n.map((x) => x / l); }
    k.shade(tint, (h.kind === 1 ? 0.95 : 1) * (0.75 + 0.35 * (1 - j / NR)) * (0.9 + 0.2 * hash2(i, j, h.seed)));
    k.v(q[0], q[1], q[2], n[0], n[1], n[2], q[0] + q[1] * 0.3, q[2] + q[1] * 0.5);
  }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
    const a = i0 + j * NA + i, b = i0 + j * NA + ((i + 1) % NA), cc = b + NA, d = a + NA;
    if (j) k.up(a, b, cc);
    k.up(a, cc, d);
  }
  if (lod === 0 && o.near && h.kind === 1) {
    const m = new Mdl(o.fine(h.x, h.z), null, 0).frame(0, 0, 0, 0);
    for (let i = 0; i < 18; i++) {
      const q = H(hash2(i, 1, h.seed) * 6.28, 0.85 + hash2(i, 2, h.seed) * 0.2), r = 0.04 + hash2(i, 3, h.seed) * 0.07;
      m.mat([layer, tint, 0], 0.95).rbox(q[0], t.at(q[0], q[2]) + Math.max(0, q[1]), q[2], r * 2, r * 1.3, r * 1.6, i, i * 2.3, r * 0.4, i * 0.7);
    }
  }
}

function cover(k: Kit, q: XZ[], lift: number, step = 4) {
  const nu = Math.max(1, Math.ceil(dist(q[0], q[1]) / step)), nv = Math.max(1, Math.ceil(dist(q[1], q[2]) / step));
  const at = (i: number, j: number): XZ => {
    const a = i / nu, b = j / nv, x0 = q[0][0] + (q[1][0] - q[0][0]) * a, z0 = q[0][1] + (q[1][1] - q[0][1]) * a, x1 = q[3][0] + (q[2][0] - q[3][0]) * a, z1 = q[3][1] + (q[2][1] - q[3][1]) * a;
    return [x0 + (x1 - x0) * b, z0 + (z1 - z0) * b];
  };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) k.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), lift);
}

export const RUTS = 0, GRAVEL = 1, CHURN = 2, SHADE = 3;

function decal(k: Kit, cell: number, x: number, z: number, lift: number, u: number, v: number, a: number, b = 1) {
  const c = Math.round(128 * Math.min(1.9, b));
  k.c = [c, cell * 64 + 32, 0];
  const alpha = Math.round(255 * Math.max(0, Math.min(1, a))); k.layer = alpha >> 3; k.bias = alpha & 7;
  const nr = k.t.flat ? [0, 1, 0] : k.t.normal(x, z);
  return k.v(x, k.t.at(x, z) + lift, z, nr[0], nr[1], nr[2], u, v);
}
function stitch(k: Kit, i0: number, w: number, h: number) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = i0 + j * (w + 1) + i; k.up(a, a + 1, a + w + 2); k.up(a, a + w + 2, a + w + 1); }
}

function patch(o: Sink, S: Site, q: XZ[], cell: number, alpha: number, edge: number, scale: number, lift: number, weight: (x: number, z: number) => number = () => 1, step = 3) {
  const k = o.own(RUT), A = dist(q[0], q[1]), B = dist(q[0], q[3]);
  if (A < 0.5 || B < 0.5) return;
  const cuts = (L: number) => { const e = Math.min(edge, L / 2.2), n = Math.max(1, Math.ceil((L - 2 * e) / step)); return [0, ...Array.from({ length: n + 1 }, (_, i) => e + ((L - 2 * e) * i) / n), L]; };
  const us = cuts(A), vs = cuts(B), i0 = k.n, ea = us[1], eb = vs[1];
  for (const v of vs) for (const u of us) {
    const x = q[0][0] + ((q[1][0] - q[0][0]) * u) / A + ((q[3][0] - q[0][0]) * v) / B, z = q[0][1] + ((q[1][1] - q[0][1]) * u) / A + ((q[3][1] - q[0][1]) * v) / B;
    const rim = Math.min(1, Math.min(u, A - u) / ea, Math.min(v, B - v) / eb);
    decal(k, cell, x, z, S.lift + lift, u / scale + q[0][0] * 0.37, v / scale + q[0][1] * 0.37, rim * alpha * weight(x, z));
  }
  stitch(k, i0, us.length - 1, vs.length - 1);
}

export function worked(o: Sink, S: Site, q: XZ[]) {
  if (o.lod || o.quality === 'low') return;
  const clearOf = (x: number, z: number) => { let g = 1; for (const p of S.pads) g = inPoly([p], x, z) ? 0 : Math.min(g, smooth(2, 7, edgeDist([p], x, z))); return g; };
  patch(o, S, q, CHURN, 1, 5, 9, 0.06, (x, z) => clearOf(x, z) * (0.35 + 0.65 * smooth(0.2, 0.7, noise(x / 23 + 50, z / 23 + 50, 7))), 4);
}

export function contact(o: Sink, S: Site, it: Item) {
  const T = THINGS[it.id];
  if (o.lod || o.quality === 'low' || !T?.h) return;
  const [cz, d] = T.solid ?? [T.cz ?? 0, T.d], c = Math.cos(it.yaw), s = Math.sin(it.yaw), e = 0.7, hw = T.w / 2 + e * 0.6, hd = d / 2 + e * 0.6;
  const P = (x: number, z: number): XZ => [it.x + x * c + (z + cz) * s, it.z - x * s + (z + cz) * c];
  patch(o, S, [P(-hw, -hd), P(hw, -hd), P(hw, hd), P(-hw, hd)], SHADE, 1, e, 3, 0.07, () => 1, 6);
}

export function ground(o: Sink, S: Site, q: XZ[], paved: boolean) {
  const k = o.flat;
  if (!paved) {
    if (o.lod) return;
    const cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][1] + q[2][1]) / 2, g = q.map(([x, z]): XZ => [cx + (x - cx) * 1.15, cz + (z - cz) * 1.1]);
    const near = (x: number, z: number) => 1 - 0.45 * smooth(0.5, 1.2, Math.hypot(x - (q[0][0] + q[1][0]) / 2, z - (q[0][1] + q[1][1]) / 2) / dist(q[1], q[2]));
    patch(o, S, [g[0], g[1], g[2], g[3]], GRAVEL, 1, 2, 2.6, 0.08, near, 2);
    return;
  }
  if (o.lod) { k.paint('concrete', 0xffffff, 0.9, 0.4); cover(k, q, S.lift + 0.12, 30); return; }
  const A = dist(q[0], q[1]), B = dist(q[0], q[3]), na = Math.max(1, Math.round(A / 5)), nb = Math.max(1, Math.round(B / 5));
  const at = (i: number, j: number): XZ => [q[0][0] + ((q[1][0] - q[0][0]) * i) / na + ((q[3][0] - q[0][0]) * j) / nb, q[0][1] + ((q[1][1] - q[0][1]) * i) / na + ((q[3][1] - q[0][1]) * j) / nb];
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { k.paint('concrete', 0xe0dcd4, 0.72 + hash2(i, j, 3) * 0.08, 0.6); cover(k, [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], S.lift + 0.1, 2); }
  k.paint('concrete', 0xa89c8c, 0.8, 0.6);
  const mid = at(na / 2, nb / 2), V = (p: XZ, l: number) => [p[0], k.t.at(p[0], p[1]) + S.lift + l, p[1]];
  const rim: [XZ, XZ, number][] = [];
  for (let i = 0; i < na; i++) rim.push([at(i, 0), at(i + 1, 0), A / na], [at(i, nb), at(i + 1, nb), A / na]);
  for (let j = 0; j < nb; j++) rim.push([at(0, j), at(0, j + 1), B / nb], [at(na, j), at(na, j + 1), B / nb]);
  for (const [a, b, len] of rim) {
    const n = Math.max(1, Math.ceil(len / 2)), on = (s: number): XZ => [a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n];
    for (let s = 0; s < n; s++) { const p = on(s), r = on(s + 1); k.faceTo(V(p, -0.3), V(r, -0.3), V(r, 0.1), V(p, 0.1), a[0] - mid[0], 0, a[1] - mid[1]); }
  }
}

export function rut(o: Sink, S: Site, pts: XZ[], seed: number) {
  if (o.lod) return;
  const line = new Line(pts), k = o.own(RUT), hw = 1.9, n = Math.max(2, Math.round(line.len / 1.5)), i0 = k.n, shift = hash2(seed, 4) * 50;
  for (let i = 0; i <= n; i++) {
    const s = (line.len * i) / n, fade = smooth(0, 5, Math.min(s, line.len - s));
    for (const [f, a] of [[-1, 0], [-0.65, 1], [0.65, 1], [1, 0]]) { const [x, z] = line.pt(s, f * hw); decal(k, RUTS, x, z, S.lift + 0.09, (f + 1) / 2, s / (hw * 2) + shift, a * fade); }
  }
  stitch(k, i0, 3, n);
}

export function canopy(o: Sink, c: Canopy) {
  const L = dist(c.a, c.b), yaw = Math.atan2(-(c.b[1] - c.a[1]), c.b[0] - c.a[0]), t = o.mid.t, H = 3.1;
  const m = mdl(o, (c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2, o.big).frame(c.a[0], 0, c.a[1], yaw);
  const g = (x: number) => { const p = m.P(x, 0, 0); return t.at(p[0], p[2]); };
  for (let i = 0; i < c.n; i++) {
    const x0 = (L * i) / c.n, x1 = (L * (i + 1)) / c.n, y = g(x0), yb = g(x1), w = c.w;
    for (const s of [-w, w]) for (const [x, yy] of i === c.n - 1 ? [[x0, y], [x1, yb]] : [[x0, y]]) m.mat(metal(0x5a6068, 0.2)).bar([x, yy - 0.3, s], [x, yy + H, s], 0.12);
    for (const s of [-w, w]) m.mat(metal(0x5a6068, 0.2)).bar([x0, y + H - 0.1, s], [x1, yb + H - 0.1, s], 0.1, 0.22);
    m.bar([x0, y + H - 0.12, -w], [x0, y + H - 0.12, w], 0.08, 0.18);
    m.mat(wood(0xc8a878, 0.4));
    for (const [dy, up] of [[0.06, 1], [0, -1]]) m.quad([x0, y + H + dy, -w - 0.2], [x1, yb + H + dy, -w - 0.2], [x1, yb + H + dy, w + 0.2], [x0, y + H + dy, w + 0.2], [0, up, 0]);
    m.mat(paint(0x1d3358, 0.3));
    for (const s of [-w - 0.22, w + 0.22]) m.bar([x0, y + H + 0.3, s], [x1, yb + H + 0.3, s], 0.06, 0.9);
    if (i % 2 && !o.lod) m.mat(['lamp', 0xf4f0e8, 0]).box((x0 + x1) / 2, (y + yb) / 2 + H - 0.12, 0, 1.2, 0.06, 0.15, 0);
  }
}
