import type { XZ } from '../../../../core/data.ts';
import { hash2, noise } from '../../util.ts';
import type { Kit, V } from '../kit.ts';
import type { Sink } from '../types.ts';
import { C, TAU, fin, type Rig } from './rig.ts';

const tint = (k: Kit, base: number[], s: number, warm = 0) => { k.c = [Math.min(255, base[0] * s * (1 + warm)), Math.min(255, base[1] * s), Math.min(255, base[2] * s * (1 - warm))]; };

function quad(k: Kit, p: V[], n: V, shade?: (q: V) => void) {
  const i = k.n, [a, b, c] = p, U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], W = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  for (const q of p) { shade?.(q); k.v(q[0], q[1], q[2], n[0], n[1], n[2], q[0], q[2]); }
  if ((U[1] * W[2] - U[2] * W[1]) * n[0] + (U[2] * W[0] - U[0] * W[2]) * n[1] + (U[0] * W[1] - U[1] * W[0]) * n[2] < 0) k.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  else k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

const BROAD = (x: number, z: number) => noise(x * 0.045, z * 0.045, 41) * 0.6 + noise(x * 0.16, z * 0.16, 42) * 0.4;

export function pours(len: number, rnd: () => number) {
  const cuts = [0];
  while (len - cuts[cuts.length - 1] > 16) cuts.push(cuts[cuts.length - 1] + 7 + rnd() * 8);
  const left = len - cuts[cuts.length - 1];
  if (left > 11) cuts.push(cuts[cuts.length - 1] + left * (0.4 + rnd() * 0.2));
  cuts.push(len);
  return cuts;
}

export function wallSide(o: Sink, A: XZ, B: XZ, out: XZ, top: number, T: number, cuts: number[], seed: number) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / len, dz = (B[1] - A[1]) / len;
  const P = (t: number, y: number, s: number): V => [A[0] + dx * t + out[0] * s, y, A[1] + dz * t + out[1] * s];
  const k = o.big.frame(0, 0, 0, 0).paint('concrete', 0xdedad1, 1, 0.5);
  k.u0 = k.v0 = 0; k.chamfer = 0;
  const base = [...k.c], h = T / 2;
  for (let i = 0; i < cuts.length - 1; i++) {
    const t0 = cuts[i] - (i ? 0 : h), t1 = cuts[i + 1] + (i === cuts.length - 2 ? h : 0), pour = 0.96 + hash2(i, seed, 7) * 0.07;
    const n = o.lod ? 1 : Math.max(1, Math.round((t1 - t0) / 4.5));
    for (let j = 0; j < n; j++) {
      const a = t0 + ((t1 - t0) * j) / n, b = t0 + ((t1 - t0) * (j + 1)) / n;
      const col = (t: number) => { const q = P(t, 0, 0); return { t, g: o.big.t.at(q[0], q[2]), v: BROAD(q[0] * 1.6, q[2] * 1.6) }; };
      const c0 = col(a), c1 = col(b);
      const rows = (c: typeof c0) => (o.lod ? [[c.g - 0.8, 0.7], [top, 1]] : [[c.g - 0.8, 0.55], [c.g, 0.55], [c.g + Math.min(top - c.g - 0.3, 0.35 + c.v * 0.8), 0.93], [top, 1.04]]);
      const r0 = rows(c0), r1 = rows(c1);
      for (const s of [-1, 1]) {
        const N: V = [out[0] * s, 0, out[1] * s], i0 = k.n;
        for (let r = 0; r < r0.length; r++) for (const [c, R] of [[c0, r0], [c1, r1]] as const) {
          const [y, f] = R[r], q = P(c.t, y, s * h);
          tint(k, base, f * pour * (0.84 + c.v * 0.3) * (s < 0 ? 0.95 : 1), (1 - Math.min(1, f)) * 0.15);
          k.bias = Math.round(Math.min(7, 1.5 + c.v * 3.5 + (r < 2 ? 1.5 : 0)));
          k.v(q[0], y, q[2], N[0], 0, N[2], c.t + (s > 0 ? 0 : 11), y);
        }
        const flip = -dz * N[0] + dx * N[2] < 0;
        for (let r = 0; r < r0.length - 1; r++) { const e = i0 + r * 2; if (flip) k.idx.push(e, e + 3, e + 1, e, e + 2, e + 3); else k.idx.push(e, e + 1, e + 3, e, e + 3, e + 2); }
      }
      k.bias = 2;
      quad(k, [P(a, top, -h), P(b, top, -h), P(b, top, h), P(a, top, h)], [0, 1, 0], (q) => tint(k, base, pour * (0.9 + BROAD(q[0] * 1.6, q[2] * 1.6) * 0.25)));
    }
    if (o.lod) continue;
    const joint = i ? cuts[i] : 0, c = P(joint, 0, 0), g = k.t.at(c[0], c[2]), pickJ = hash2(i, seed, 9);
    if (pickJ < 0.3) {
      const m = o.mid.frame(c[0], 0, c[2], Math.atan2(out[0], out[1])).paint('concrete', 0xdedad1, 0.86 + pickJ * 0.3, 0.5);
      m.u0 = m.v0 = 0; m.chamfer = 0;
      m.box(0, g - 0.8, 0.12, i ? 0.45 : 0.7, top - g + 0.83, T + 0.24 + (i ? 0 : 0.1));
      m.frame(0, 0, 0, 0);
    } else if (i && o.near) {
      const f = o.fine(c[0], c[2]).frame(0, 0, 0, 0).paint('matte', 0x4a4640, 1, 0.3);
      f.u0 = f.v0 = 0;
      for (const s of [-1, 1]) quad(f, [P(joint - 0.015, g - 0.1, s * (h + 0.006)), P(joint + 0.015, g - 0.1, s * (h + 0.006)), P(joint + 0.015, top, s * (h + 0.006)), P(joint - 0.015, top, s * (h + 0.006))], [out[0] * s, 0, out[1] * s]);
    }
  }
}

export interface Bed { x0: number; z0: number; x1: number; z1: number; tanks: { x: number; z: number; r: number }[]; stains: XZ[]; sumps: XZ[]; lift: number }

export function gravelBed(o: Sink, b: Bed) {
  const k = o.flat.frame(0, 0, 0, 0).paint('ballast', 0xd8d4cc, 1.4, 0), base = [...k.c], t = k.t;
  k.u0 = k.v0 = 0;
  const step = o.lod ? 8 : 2.4, nx = Math.ceil((b.x1 - b.x0) / step), nz = Math.ceil((b.z1 - b.z0) / step), i0 = k.n;
  const shade = (x: number, z: number) => {
    const v = BROAD(x, z), patch = noise(x * 0.3 + 5, z * 0.3, 43);
    const edge = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
    let s = (1.05 + (v - 0.5) * 0.8 + (patch - 0.5) * 0.3) * (0.68 + 0.32 * Math.min(1, edge / 2.5)), warm = (noise(x * 0.07, z * 0.07, 44) - 0.5) * 0.2;
    for (const q of b.tanks) s *= 0.75 + 0.25 * Math.min(1, Math.max(0, (Math.hypot(x - q.x, z - q.z) - q.r) / 4.5));
    for (const q of b.sumps) { const d = Math.max(0, 1 - Math.hypot(x - q[0], z - q[1]) / 7); s *= 1 - d * 0.5; }
    for (const q of b.stains) { const d = Math.max(0, 1 - Math.hypot(x - q[0], z - q[1]) / 6); s *= 1 - d * 0.65; warm += d * 0.12; }
    return [s, warm] as const;
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = b.x0 + ((b.x1 - b.x0) * i) / nx, z = b.z0 + ((b.z1 - b.z0) * j) / nz, n = t.normal(x, z), [s, warm] = shade(x, z);
    tint(k, base, s, warm);
    k.v(x, t.at(x, z) + b.lift, z, n[0], n[1], n[2], x * 0.85, z * 0.85);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const cx = b.x0 + ((b.x1 - b.x0) * (i + 0.5)) / nx, cz = b.z0 + ((b.z1 - b.z0) * (j + 0.5)) / nz;
    if (b.tanks.some((q) => Math.hypot(cx - q.x, cz - q.z) < q.r - step)) continue;
    const a = i0 + j * (nx + 1) + i, c = a + nx + 2;
    k.up(a, a + 1, c); k.up(a, c, a + nx + 1);
  }
  if (o.lod) return;
  for (const q of b.tanks) {
    k.paint('concrete', 0xb4aea4, 1, 0.6);
    const cb = [...k.c], n = 48, j0 = k.n;
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      for (const [d, f] of [[0.2, 0.6], [1.7, 0.95]]) {
        const x = q.x + ca * (q.r + d), z = q.z + sa * (q.r + d), v = noise(x * 0.35, z * 0.35, 45);
        let soil = 0;
        for (const s of b.stains) soil = Math.max(soil, 1 - Math.hypot(x - s[0], z - s[1]) / 7);
        tint(k, cb, f * (0.7 + v * 0.4) * (1 - soil * 0.45), soil * 0.1);
        k.bias = soil > 0.2 || v > 0.65 ? 7 : 3;
        k.v(x, t.at(x, z) + b.lift + 0.035, z, 0, 1, 0, x, z);
      }
    }
    for (let i = 0; i < n; i++) { const a = j0 + i * 2; k.up(a, a + 1, a + 3); k.up(a, a + 3, a + 2); }
  }
}

const SLAB = fin('concrete', 0xcfcac0, 0.8);
export function sump(R: Rig) {
  R.box(R.flat(SLAB), 0, -0.4, 0, 2.6, 0.5, 2.6);
  const c = R.mid(SLAB, 0.85);
  for (const s of [-1, 1]) { R.box(c, 0, 0.05, s * 0.72, 1.7, 0.2, 0.26); R.box(c, s * 0.72, 0.05, 0, 0.26, 0.2, 1.18); }
  R.quad(R.flat(C.hole), [-0.6, 0.12, -0.6], [0.6, 0.12, -0.6], [0.6, 0.12, 0.6], [-0.6, 0.12, 0.6], [0, 1, 0]);
  const g = R.mid(C.grate);
  for (let i = -4; i <= 4; i++) R.box(g, i * 0.125, 0.19, 0, 0.04, 0.04, 1.2);
  R.box(g, 0, 0.18, 0, 1.2, 0.04, 0.06);
  R.pipe(R.mid(C.dark), [[1.05, 0, 1.05], [1.05, 0.7, 1.05], [0.4, 0.7, 1.05]], 0.07, 8, 0.12, true);
  R.valve([1.05, 0.42, 1.05], [0, 1, 0], 0.08, [1, 0, 0]);
}
