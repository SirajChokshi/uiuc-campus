import { waterY, type Zone } from '../../areas.ts';
import { outDir, type Edge } from '../../graph.ts';
import { PROF } from '../../ground-index.ts';
import type { Layout, Street } from '../../layout.ts';
import { bbox, inPoly, miters } from '../../util.ts';
import { onBoneyard } from './scope.ts';

export const BOARD_CLEAR = 0.28;
const EASE = 0.1;
const FILL = 0.12;
const STEP = 1;

const wetAt = (zs: Zone[], x: number, z: number) => zs.find((q) => x >= q.b.minX && x <= q.b.maxX && z >= q.b.minZ && z <= q.b.maxZ && (q.index ? q.index.has(x, z) : inPoly(q.poly, x, z)));

export function raiseBoardwalks(L: Layout) {
  for (const st of L.streets) {
    const e = st.e, len = e.line.len, hw = e.hw;
    if (st.s.key !== 'wood' || e.cls !== 'walk' || e.bridge || e.hidden || st.prof || e.kind === 'steps' || len < 8) continue;
    const b = bbox(e.line.p), r = hw + 1.5;
    const wet = L.zones.grid.box(b.minX - r, b.minZ - r, b.maxX + r, b.maxZ + r).filter((q) => q.water && !q.bare && !q.basin);
    if (!wet.length) continue;
    const N = Math.ceil(len / STEP) + 1, ds = len / (N - 1), m = miters(e.line.p);
    const y = new Float64Array(N), g0 = new Float64Array(N);
    let shore = 0;
    for (let i = 0; i < N; i++) {
      const s = i * ds, [x, z, dx, dz] = e.line.at(s), k = e.line.seg(s), u = (s - e.line.s[k]) / (e.line.s[k + 1] - e.line.s[k] || 1);
      const mx = m[k][0] + (m[k + 1][0] - m[k][0]) * u, mz = m[k][1] + (m[k + 1][1] - m[k][1]) * u;
      g0[i] = L.t.at(x, z);
      let top = g0[i], near = false;
      for (const [ax, az] of [[-dz, dx], [mx, mz]]) for (const f of [-1, -0.5, 0.5, 1]) {
        const o = f * (hw + 0.1), px = x + ax * o, pz = z + az * o, q = wetAt(wet, px, pz);
        top = Math.max(top, L.t.at(px, pz) + 0.02);
        if (q) top = Math.max(top, waterY(q, L.t, px, pz) + BOARD_CLEAR);
      }
      for (const f of [-1, 0, 1]) if (wetAt(wet, x - dz * f * r, z + dx * f * r)) near = true;
      if (near) shore++;
      y[i] = top;
    }
    if (shore < N / 2 || onBoneyard(L.zones, ...e.line.pt(len / 2)) || L.under(e).length) continue;
    for (let i = 1; i < N; i++) y[i] = Math.max(y[i], y[i - 1] - FILL * ds);
    for (let i = N - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - FILL * ds);
    const need = y.slice(), W = 2;
    for (let i = 0; i < N; i++) { let t = -Infinity; for (let j = Math.max(0, i - W); j <= Math.min(N - 1, i + W); j++) t = Math.max(t, need[j]); y[i] = t; }
    const prof = new Float32Array(N), joinA = e.a.edges.some((q) => q !== e && !q.hidden), joinB = e.b.edges.some((q) => q !== e && !q.hidden);
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let j = -W; j <= W; j++) sum += y[Math.max(0, Math.min(N - 1, i + j))];
      let h = sum / (2 * W + 1);
      if (joinA) h = Math.min(h, g0[0] + EASE * i * ds);
      if (joinB) h = Math.min(h, g0[N - 1] + EASE * (N - 1 - i) * ds);
      prof[i] = Math.max(h, g0[i]);
    }
    st.prof = prof;
    st.boardwalk = true;
    if (L.flat) L.flat.bits[e.i] |= PROF;
  }
}

export function boardStops(st: Street): number[] {
  const n = st.prof!.length - 1, len = st.e.line.len;
  return Array.from({ length: n - 1 }, (_, i) => (len * (i + 1)) / n);
}

export function landing(e: Edge, k: number) {
  const n = k ? e.b : e.a, [ix, iz] = outDir(e, n, 3);
  let r = 0;
  for (const q of n.edges) {
    if (q === e || q.hidden) continue;
    const [ox, oz] = outDir(q, n, 3), c = -(ix * ox + iz * oz);
    if (c < 0.8) r = Math.max(r, Math.min(q.hw, e.hw));
  }
  return r;
}
