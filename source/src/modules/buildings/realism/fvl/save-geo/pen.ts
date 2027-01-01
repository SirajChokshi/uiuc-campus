import { MeshBuf } from '../../../mesh.ts';
import type { Edge } from '../../../poly.ts';

export interface PenState { m: MeshBuf; e: Edge; du: number; dv: number; grid: boolean; macro: ((s: number, y: number) => number) | null; reach: number }

export function len3(x: number, y: number, z: number) {
  if (x === 0) { if (y === 0) return Math.abs(z); if (z === 0) return Math.abs(y); } else if (y === 0 && z === 0) return Math.abs(x);
  return Math.hypot(x, y, z);
}

export function face4(P: PenState, s0: number, y0: number, o0: number, s1: number, y1: number, o1: number, s2: number, y2: number, o2: number, s3: number, y3: number, o3: number, ns: number, ny: number, no: number, a: number, b: number, flip: boolean) {
  const m = P.m, e = P.e, v = m.nv, n = m.ni;
  if ((v + 4) * 10 > m.f.length || n + 6 > m.idx.length) m.room(v + 4, n + 6);
  const f = m.f, c = m.c, I = m.idx;
  const ex = e.a[0], ez = e.a[1], tx = e.tx, tz = e.tz, nx = e.nx, nz = e.nz;
  const wx = tx * ns + nx * no, wz = tz * ns + nz * no;
  const reach = P.reach, macro = P.macro, bay = m.bay, style = m.style, col = m.col;
  const cr = (col >> 16) & 255, cg = (col >> 8) & 255, cb = col & 255, cs = m.surf;
  const an = Math.abs(ns), ay = Math.abs(ny), ao = Math.abs(no);
  const mode = P.grid ? 0 : ao >= an && ao >= ay ? 1 : an >= ay ? 2 : 3, du = P.du, dv = P.dv, back = mode === 2 ? ns > 0 : ny > 0;
  let ka = a < 0 ? 0 : a > 1 ? 1 : a, kb = b < 0 ? 0 : b > 1 ? 1 : b;
  ka = 0.5 + 0.5 * ka; kb = 0.5 + 0.5 * kb;
  for (let j = 0; j < 4; j++) {
    let s: number, y: number, o: number;
    if (j === 0) { s = s0; y = y0; o = o0; } else if (j === 1) { s = s1; y = y1; o = o1; } else if (j === 2) { s = s2; y = y2; o = o2; } else { s = s3; y = y3; o = o3; }
    let k = j < 2 ? ka : kb;
    if (macro && o > -0.1) { const t = (j < 2 ? a : b) * macro(s, y); k = 0.5 + 0.5 * (t < 0 ? 0 : t > 1 ? 1 : t); }
    if (o > reach) o = reach;
    const i = (v + j) * 10;
    f[i] = ex + tx * s + nx * o; f[i + 1] = y; f[i + 2] = ez + tz * s + nz * o;
    f[i + 3] = wx * k; f[i + 4] = ny * k; f[i + 5] = wz * k;
    if (mode === 0) { f[i + 6] = s + du; f[i + 7] = y + dv; }
    else if (mode === 1) { f[i + 6] = s; f[i + 7] = y; }
    else if (mode === 2) { f[i + 6] = s + (back ? -o : o); f[i + 7] = y; }
    else { f[i + 6] = s; f[i + 7] = y + (back ? -o : o); }
    f[i + 8] = bay; f[i + 9] = style;
    const q = (v + j) * 4;
    c[q] = cr; c[q + 1] = cg; c[q + 2] = cb; c[q + 3] = cs;
  }
  m.nv = v + 4;
  I[n] = v; I[n + 1] = flip ? v + 3 : v + 1; I[n + 2] = v + 2; I[n + 3] = v; I[n + 4] = v + 2; I[n + 5] = flip ? v + 1 : v + 3;
  m.ni = n + 6;
}

const V = MeshBuf.prototype.v, QD = MeshBuf.prototype.q, TRI = MeshBuf.prototype.tri;
export const plainBuf = (m: MeshBuf) => m.v === V && m.q === QD && m.tri === TRI;
