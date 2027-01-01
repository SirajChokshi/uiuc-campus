import type { Kit } from '../infra/kit.ts';
import { SHARED } from '../infra/layers.ts';
import type { Sink } from '../infra/types.ts';
import type { Mesh } from '../mesh.ts';
import { L, type LayerId } from '../surfaces.ts';
import { clamp, hash2, lerp, noise } from '../util.ts';
import { RIM, SHORE, across, soft, type Fall, type Half, type Section } from './course.ts';
import { onHalf, point } from './field.ts';
import { packable } from './seams-creek2.ts';
import type { Finish, Mode } from './types.ts';

export const standIn = new Map<string, (k: Kit, f: Finish, k2: number) => Kit>();
export function paint(k: Kit, f: Finish, k2 = 1) {
  k.paint(f.layer, f.tint ?? 0xffffff, (f.k ?? 1) * k2, f.wear ?? 0.3);
  const alt = standIn.get(f.layer);
  return alt && k.layer === TINTED ? alt(k, f, k2) : k;
}
const TINTED = SHARED.findIndex((l) => l.id === 'tinted');
const tone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

export function surface(o: Sink, f: Finish, x: number, z: number, k = 1, shadow = false): Mesh {
  const g = f.ground !== undefined ? L[f.ground as LayerId] : undefined;
  if (g !== undefined) return o.world.g.use(g, f.tint ?? 0xffffff, (f.k ?? 1) * k * (g === L.grass ? tone(x, z) : 1), g === L.grass || g === L.dirt || g === L.mulch ? 1 : 2);
  return paint(shadow ? o.mid : o.flat, f, k);
}

type P3 = number[];
export function quad(m: Mesh, q: P3[], n: P3, uv: number[][], ns?: P3[], shade?: (i: number) => void) {
  const a = q[0], b = q[1], c = q[2], d = q[3], ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  const w = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  const i0 = m.n;
  for (let i = 0; i < 4; i++) { if (shade) shade(i); const N = packable(ns?.[i] ?? n), p = q[i], t = uv[i]; m.v(p[0], p[1], p[2], N[0], N[1], N[2], t[0], t[1]); }
  if (w >= 0) m.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else m.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
}

function facing(h: Half, j: number): [number, number] {
  const dO = h.o[j + 1] - h.o[j], dY = h.y[j + 1] - h.y[j], l = Math.hypot(dO, dY);
  return l < 1e-4 ? [0, 0] : [-dY / l, dO / l];
}
const world = (q: Section, k: number, f: [number, number]): P3 => { const g = k ? 1 : -1; return [q.st.nx * g * f[0], f[1], q.st.nz * g * f[0]]; };
function smoothN(q: Section, k: number, j: number, at: number): P3 {
  const h = q.halves[k], f = facing(h, j), other = at === j ? j - 1 : j + 1;
  if (other < 0) return world(q, k, f);
  const e = other >= RIM ? [0, 1] : facing(h, other);
  if (f[0] * e[0] + f[1] * e[1] < 0.6) return world(q, k, f);
  const a = f[0] + e[0], b = f[1] + e[1], l = Math.hypot(a, b) || 1;
  return world(q, k, [a / l, b / l]);
}

export interface LiningOpts { mode: Mode; ground(x: number, z: number): number; skip?(a: Section, b: Section, k: number): boolean }

export function drawn(i0: number, i1: number, o: Sink) {
  const step = o.lod ? 4 : o.quality === 'low' ? 2 : 1, out = [i0];
  for (let i = i0 + step; i < i1; i += step) out.push(i);
  out.push(i1);
  return out;
}

export function lining(o: Sink, secs: Section[], i0: number, i1: number, opt: LiningOpts) {
  let idx = drawn(i0, i1, o);
  const grade = opt.mode === 'grade';
  if (idx.length < i1 - i0 + 1) for (let i = i0; i < i1; i++) if (secs[i].fall) idx = [...new Set([...idx, i, i + 1])].sort((a, b) => a - b);
  for (let n = 0; n + 1 < idx.length; n++) {
    const A = secs[idx[n]], B = secs[idx[n + 1]];
    for (const k of [0, 1]) {
      const a = A.halves[k], b = B.halves[k];
      if ((a.bare && b.bare) || opt.skip?.(A, B, k)) continue;
      let va = 0, vb = 0;
      for (let j = grade ? SHORE : 0; j < RIM; j++) {
        const la = Math.hypot(a.o[j + 1] - a.o[j], a.y[j + 1] - a.y[j]), lb = Math.hypot(b.o[j + 1] - b.o[j], b.y[j + 1] - b.y[j]);
        if (la < 1e-3 && lb < 1e-3) continue;
        const f = la >= lb ? facing(a, j) : facing(b, j), N = world(A, k, f);
        const q = [point(A, k, j), point(B, k, j), point(B, k, j + 1), point(A, k, j + 1)];
        const fin = a.fin[j], upright = Math.abs(f[1]) < 0.7, hard = !soft(a.edge) || a.riser[j];
        const m = surface(o, fin, q[0][0], q[0][2], fin.blocks && upright && o.near ? 0.78 : 1, hard && upright);
        const flatUV = fin.ground !== undefined || (!upright && j < SHORE);
        const uv = q.map((p, i) => (flatUV ? [p[0], p[2]] : [i === 1 || i === 2 ? B.st.s : A.st.s, upright ? p[1] : i === 0 ? va : i === 1 ? vb : i === 2 ? vb + lb : va + la]));
        va += la; vb += lb;
        const c = m.c, wet = (y: number) => (upright ? 0.62 + 0.38 * clamp((y - A.level) / 0.9, 0, 1) : 1);
        quad(m, q, N, uv, hard ? undefined : [smoothN(A, k, j, j), smoothN(B, k, j, j), smoothN(B, k, j, j + 1), smoothN(A, k, j, j + 1)], (i) => { const w = wet(q[i][1]); m.c = [c[0] * w, c[1] * w, c[2] * w]; });
        m.c = c;
        if (fin.blocks && upright && o.near && la > 0.1 && lb > 0.1) blocks(o.fine(q[0][0], q[0][2]), q, N, A.st.s, B.st.s, A.level, fin);
      }
      if (grade) continue;
      const lip = (q: Section, d: number, up: number) => { const h = q.halves[k], [x, z] = onHalf(q, k, h.o[RIM] + d); return [x, d ? opt.ground(x, z) + up : h.y[RIM], z]; };
      const w = soft(a.edge) ? 0.4 : 0.25;
      const p = [lip(A, 0, 0), lip(B, 0, 0), lip(B, w, 0.03), lip(A, w, 0.03)], r = [p[3], p[2], lip(B, w + 0.3, -0.06), lip(A, w + 0.3, -0.06)];
      const m = surface(o, a.fin[RIM - 1], p[0][0], p[0][2]);
      for (const q of [p, r]) quad(m, q, [0, 1, 0], q.map((v) => [v[0], v[2]]), q.map((v) => (o.world.g.t.flat ? [0, 1, 0] : Array.from(o.world.g.t.normal(v[0], v[2])))));
    }
  }
}

export function crest(o: Sink, q: Section, f: Fall) {
  if (f.kind === 'riffle' || f.crest === null) return;
  const fin: Finish = f.crest ?? (f.kind === 'weir' ? { layer: 'concrete', k: 0.8, wear: 0.6 } : { layer: 'rockface', k: 0.85, wear: 0.5 });
  const k = paint(o.mid, fin), top = f.upper - 0.04, low = f.lower - 0.8, back = f.kind === 'weir' ? 0.5 : 0.7;
  const at = (side: number, along: number, y: number) => { const [x, z] = across(q.st, side ? q.halves[1].o[SHORE] + 0.2 : -q.halves[0].o[SHORE] - 0.2); return [x + q.st.nz * along, y, z - q.st.nx * along]; };
  const face = (a: number, ya: number, b: number, yb: number, n: P3) => { const v = [at(0, a, ya), at(1, a, ya), at(1, b, yb), at(0, b, yb)]; quad(k, v, n, v.map((p) => [p[0] * q.st.nx + p[2] * q.st.nz, n[1] > 0.7 ? p[0] * q.st.nz - p[2] * q.st.nx : p[1]])); };
  const down = [q.st.nz, 0.3, -q.st.nx];
  face(-back, top, 0, top, [0, 1, 0]);
  face(-back - 0.4, low, -back, top, [-q.st.nz, 0.5, q.st.nx]);
  face(0, top, f.run * (f.kind === 'weir' ? 0.15 : 0.3), f.lower - 0.1, down);
  face(f.run * (f.kind === 'weir' ? 0.15 : 0.3), f.lower - 0.1, f.run * 0.4, low, down);
}

export function headwall(o: Sink, q: Section, into: number, ground: (x: number, z: number) => number, fin?: Finish) {
  const edge = q.halves[0].edge, f: Finish = fin ?? (edge === 'stone' ? { layer: 'stone', tint: 0xf2e6cc, k: 1.1, wear: 0.4 } : { layer: 'concrete', wear: 0.45 });
  const dx = q.st.nz * into, dz = -q.st.nx * into, N = [dx, 0, dz];
  const row: [number, number][] = [];
  for (let j = RIM; j >= 0; j--) row.push([-q.halves[0].o[j], q.halves[0].y[j]]);
  for (let j = 1; j <= RIM; j++) row.push([q.halves[1].o[j], q.halves[1].y[j]]);
  const at = (d: number, back: number, y?: number) => { const x = q.st.x + q.st.nx * d - dx * back, z = q.st.z + q.st.nz * d - dz * back; return [x, y ?? Math.max(ground(x, z), q.level + 0.3) + 0.12, z]; };
  const k = paint(o.mid, f);
  for (let i = 0; i + 1 < row.length; i++) {
    const [d0, y0] = row[i], [d1, y1] = row[i + 1];
    if (d1 - d0 < 1e-3) continue;
    const t0 = at(d0, 0), t1 = at(d1, 0);
    quad(k, [at(d0, 0, y0 - 0.1), at(d1, 0, y1 - 0.1), t1, t0], N, [[d0, y0], [d1, y1], [d1, t1[1]], [d0, t0[1]]]);
    const b0 = at(d0, 0.45, t0[1]), b1 = at(d1, 0.45, t1[1]);
    quad(k, [t0, t1, b1, b0], [0, 1, 0], [t0, t1, b1, b0].map((v) => [v[0], v[2]]));
    quad(k, [b0, b1, at(d1, 0.45, ground(b1[0], b1[2]) - 0.2), at(d0, 0.45, ground(b0[0], b0[2]) - 0.2)], [-dx, 0, -dz], [[d0, 0], [d1, 0], [d1, 0.4], [d0, 0.4]]);
  }
  const top = Math.min(at(0, 0)[1] - 0.3, q.level + 1.1), hw = Math.min(1.6, q.halves[0].o[SHORE] * 0.6, q.halves[1].o[SHORE] * 0.6);
  if (top - q.level > 0.35 && hw > 0.4) {
    o.flat.paint('matte', 0x141414, 0.6, 0);
    quad(o.flat, [at(-hw, -0.02, q.level - 0.2), at(hw, -0.02, q.level - 0.2), at(hw, -0.02, top), at(-hw, -0.02, top)], N, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}

function blocks(k: Kit, q: P3[], N: P3, s0: number, s1: number, level: number, f: Finish) {
  const [len, high] = f.blocks!, lo = Math.max(level - 0.1, Math.min(q[0][1], q[1][1])), hi = Math.max(q[2][1], q[3][1]);
  const at = (s: number, y: number, out: number) => {
    const t = (s - s0) / (s1 - s0), y0 = lerp(q[0][1], q[1][1], t), y1 = lerp(q[3][1], q[2][1], t), v = clamp((y - y0) / (y1 - y0 || 1), 0, 1);
    return [lerp(lerp(q[0][0], q[1][0], t), lerp(q[3][0], q[2][0], t), v) + N[0] * out, lerp(y0, y1, v), lerp(lerp(q[0][2], q[1][2], t), lerp(q[3][2], q[2][2], t), v) + N[2] * out];
  };
  for (let r = Math.floor(lo / high); r * high < hi; r++) {
    const y0 = r * high + 0.008, y1 = (r + 1) * high - 0.008, off = (r & 1) * len / 2;
    for (let i = Math.floor((s0 - off) / len); i * len + off < s1; i++) {
      const a = Math.max(s0, i * len + off + 0.008), b = Math.min(s1, (i + 1) * len + off - 0.008);
      if (b - a < 0.03) continue;
      const h = hash2(i, r, 7), d = 0.015 + h * 0.02;
      paint(k, f, (0.95 + h * 0.2) * (0.62 + 0.38 * clamp((y0 - level) / 0.9, 0, 1)));
      quad(k, [at(a, y0, d), at(b, y0, d), at(b, y1, d), at(a, y1, d)], N, [[a, y0], [b, y0], [b, y1], [a, y1]]);
    }
  }
}
