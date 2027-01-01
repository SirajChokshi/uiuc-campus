import type * as THREE from 'three/webgpu';
import type { BuildingShell, ShellGlazing } from '../../buildings/api.ts';
import type { Box } from './walkin-portal-fit.ts';
import type { Soup } from './walkin-portal-scan.ts';

export interface Light extends Box { a: number; edge: number; skew?: number }

const PER_FACE = 64, MOST = 400;
const GAP = 0.12;

export type Coords = ((t: number, into: Float64Array) => ShellGlazing | null) & { has?(t: number): boolean };

export function shellCoords(soup: Soup, shells: readonly BuildingShell[]): Coords | null {
  const of = new Map<ArrayLike<number>, BuildingShell>();
  for (const s of shells) if (s.glazing) of.set(s.index, s);
  if (!of.size) return null;
  const by = soup.meshes.map((m) => {
    const g = (m as THREE.Mesh).geometry, F = g?.attributes?.aFace as THREE.InterleavedBufferAttribute | undefined, I = g?.index?.array;
    const s = F && I ? of.get(I) : undefined;
    return s ? { s, F: F!, I: I! } : null;
  });
  if (!by.some(Boolean)) return null;
  const read: Coords = (t, into) => {
    const q = by[soup.src[t]];
    if (!q) return null;
    const i = soup.at[t], v = q.I[i], G = q.s.glazing!(v);
    if (!G) return null;
    for (let k = 0; k < 3; k++) { const w = q.I[i + k]; into[k * 2] = q.F.getX(w); into[k * 2 + 1] = q.F.getY(w); }
    into[6] = q.F.getZ(v);
    return G;
  };
  read.has = (t) => !!by[soup.src[t]];
  return read;
}

export function shellLights(soup: Soup, coords: Coords, R: Box): Light[] {
  const T = soup.t, C = new Float64Array(7), out: Light[] = [], seen = new Map<string, Light>();
  let skew = 0;
  const put = (a: number, s0: number, s1: number, y0: number, y1: number, edge: number) => {
    if (s1 - s0 < 0.05 || y1 - y0 < 0.05 || out.length >= MOST) return;
    const k = `${Math.round(a * 50)},${Math.round(s0 * 50)},${Math.round(s1 * 50)},${Math.round(y0 * 50)},${Math.round(y1 * 50)}`;
    if (seen.has(k)) return;
    const l: Light = skew > 0.005 ? { a, s0, s1, y0, y1, edge, skew } : { a, s0, s1, y0, y1, edge };
    seen.set(k, l); out.push(l);
  };
  for (let t = 0; t < soup.n && out.length < MOST; t++) {
    if (soup.face[t] === -1 || (coords.has && !coords.has(t))) continue;
    const o = t * 9, a0 = Math.min(T[o], T[o + 3], T[o + 6]), a1 = Math.max(T[o], T[o + 3], T[o + 6]);
    const sa = T[o + 1], ya = T[o + 2], sb = T[o + 4] - sa, yb = T[o + 5] - ya, sc = T[o + 7] - sa, yc = T[o + 8] - ya;
    const f0 = sa + Math.min(0, sb, sc), f1 = sa + Math.max(0, sb, sc), g0 = ya + Math.min(0, yb, yc), g1 = ya + Math.max(0, yb, yc);
    if (a1 - a0 > 0.06 + 0.04 * (f1 - f0) || f1 < R.s0 || f0 > R.s1 || g1 < R.y0 || g0 > R.y1) continue;
    const area = Math.abs(sb * yc - sc * yb) / 2;
    if (area < 0.01) continue;
    const G = coords(t, C);
    if (!G) continue;
    const mid = (Math.max(f0, R.s0) + Math.min(f1, R.s1)) / 2, far = Math.abs(sb) > Math.abs(sc) ? 3 : 6;
    const a = a1 - a0 > 0.06 ? T[o] + ((T[o + far] - T[o]) * (mid - sa)) / (T[o + far + 1] - sa) : (a0 + a1) / 2, ua = C[0], va = C[1], ub = C[2] - ua, vb = C[3] - va, uc = C[4] - ua, vc = C[5] - va, bay = C[6];
    skew = a1 - a;
    const det = ub * vc - uc * vb;
    if (Math.abs(det) < 1e-7) continue;
    const su = (sb * vc - sc * vb) / det, sv = (ub * sc - uc * sb) / det, yu = (yb * vc - yc * vb) / det, yv = (ub * yc - uc * yb) / det;
    if (Math.abs(sv) > 0.05 || Math.abs(yu) > 0.05) continue;
    const u0 = Math.min(0, ub, uc), u1 = Math.max(0, ub, uc), v0 = Math.min(0, vb, vc), v1 = Math.max(0, vb, vc);
    const square = Math.abs(area * 2 - (f1 - f0) * (g1 - g0)) < 0.02 * area + 2e-3;
    const inside = (u: number, v: number) => { const i = (u * vc - uc * v) / det, j = (ub * v - u * vb) / det; return i >= -1e-4 && j >= -1e-4 && i + j <= 1 + 1e-4; };
    const lay = (p: number, q: number, lo: number, hi: number, edge: number) => {
      const x0 = sa + su * p + sv * lo, x1 = sa + su * q + sv * hi, z0 = ya + yu * p + yv * lo, z1 = ya + yu * q + yv * hi;
      const s0 = Math.min(x0, x1), s1 = Math.max(x0, x1), y0 = Math.min(z0, z1), y1 = Math.max(z0, z1);
      if (s1 > R.s0 && s0 < R.s1 && y1 > R.y0 && y0 < R.y1) put(a, s0, s1, y0, y1, edge);
    };
    const split = (p: number, q: number, lo: number, hi: number, edge: number, clip: boolean) => {
      const n = Math.min(8, G.cols), m = Math.min(8, G.rows), e = G.bar > 0 ? Math.min(0.08, Math.max(edge, G.bar * 0.6)) : edge;
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        let A = p + ((q - p) * i) / n, B = p + ((q - p) * (i + 1)) / n, L = lo + ((hi - lo) * j) / m, H = lo + ((hi - lo) * (j + 1)) / m;
        if (clip) {
          A = Math.max(A, u0); B = Math.min(B, u1); L = Math.max(L, v0); H = Math.min(H, v1);
          if (B - A < 0.02 || H - L < 0.02) continue;
          if (!square && !inside((A + B) / 2, (L + H) / 2)) continue;
        }
        lay(A, B, L, H, e);
      }
    };
    if (G.whole && !(bay > 0.05 && G.bar > 0)) {
      if (square) put(a, f0, f1, g0, g1, 0);
      continue;
    }
    if (!(bay > 0.05)) continue;
    const edge = Math.min(G.frame, 0.12), fh = G.floorH;
    const cu = (s: number) => (s - sa) / su, cv = (y: number) => (y - ya) / yv;
    const p0 = Math.max(u0, Math.min(cu(R.s0), cu(R.s1))), p1 = Math.min(u1, Math.max(cu(R.s0), cu(R.s1)));
    const q0 = Math.max(v0, Math.min(cv(R.y0), cv(R.y1))), q1 = Math.min(v1, Math.max(cv(R.y0), cv(R.y1)));
    if (p1 <= p0 || q1 <= q0) continue;
    const k0 = Math.floor((ua + p0) / bay + 1e-3), r0 = Math.floor((va + q0) / fh + 1e-3);
    let n = 0;
    for (let k = k0; k * bay < ua + p1 - 1e-3 && n < PER_FACE; k++) for (let r = r0; r * fh < va + q1 - 1e-3 && n < PER_FACE; r++, n++) {
      const left = k * bay - ua, lo = r * fh + G.sill - va, hi = lo + G.height;
      if (G.whole) { split(left, left + bay, r * fh - va, (r + 1) * fh - va, edge, true); continue; }
      if (G.continuous) { split(left, left + bay, lo, hi, edge, true); continue; }
      const w = Math.min(G.width, bay), gw = w / G.group, gap = G.group > 1 ? GAP : 0;
      for (let g = 0; g < G.group; g++) {
        const A = left + (bay - w) / 2 + g * gw + gap, B = A + gw - 2 * gap;
        if (square || (A >= u0 - 0.01 && B <= u1 + 0.01 && lo >= v0 - 0.01 && hi <= v1 + 0.01)) split(A, B, lo, hi, edge, true);
        else if (inside((A + B) / 2, (lo + hi) / 2)) split(A, B, lo, hi, edge, false);
      }
    }
  }
  return out;
}
