import type { XZ } from '../../../core/data.ts';
import { inWing, onWing, wingRoof, type LeanTo } from '../../world/storefronts/fuel-leanto.ts';
import type { Store } from '../../world/storefronts/fuel-store.ts';
import { SURF, edgeAB, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { Pen, paint, tone } from './store-pen.ts';

const concrete = paint(0xb4b1aa, SURF.concrete);
const FASCIA = 0.16, KERB = 0.4, BAY = 1.35;

function bar(f: Pen, c: Surf, s0: number, s1: number, lo0: number, lo1: number, hi0: number, hi1: number, d: number) {
  f.quad(c, [[s0, lo0, d], [s1, lo1, d], [s1, hi1, d], [s0, hi0, d]], [0, 0, 1]);
  f.quad(c, [[s0, hi0, 0], [s1, hi1, 0], [s1, hi1, d], [s0, hi0, d]], [0, 1, 0]);
  f.quad(c, [[s0, lo0, 0], [s1, lo1, 0], [s1, lo1, d], [s0, lo0, d]], [0, -1, 0]);
  f.side(c, s0, lo0, hi0, 0, d, -1); f.side(c, s1, lo1, hi1, 0, d, 1);
}

function across(pts: [number, number][], ax: 0 | 1, k: number): [number, number] {
  const o = ax ? 0 : 1, hits: number[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    if (p[ax] > k !== q[ax] > k) hits.push(p[o] + ((q[o] - p[o]) * (k - p[ax])) / (q[ax] - p[ax]));
  });
  return [Math.min(...hits), Math.max(...hits)];
}

export function drawWing(w: LeanTo, st: Store, wall: Surf, m: MeshBuf, lod: number, col: boolean) {
  const pts = w.ring.map((p) => inWing(w, p)), foot = Math.min(0, w.ground) - 1.2;
  const cx = w.ring.reduce((t, p) => t + p[0], 0) / w.ring.length, cz = w.ring.reduce((t, p) => t + p[1], 0) / w.ring.length;
  const P = (s: number, o: number, up = 0): P3 => { const [x, z] = onWing(w, s, o); return [x, st.base + wingRoof(w, o) + up, z]; };
  const roof = pts.map(([s, o]) => P(s, o));
  const edges = w.ring.slice(1).map((a, i) => {
    const b = w.ring[(i + 2) % w.ring.length];
    let e = edgeAB(a, b);
    if ((cx - a[0]) * e.nx + (cz - a[1]) * e.nz > 0) e = edgeAB(b, a);
    return e;
  });
  const top = (p: XZ) => wingRoof(w, inWing(w, p)[1]);
  if (col) {
    m.faceTo(roof, 0, 1, 0);
    for (const e of edges) m.wall(e, 0, e.len, st.base + foot, st.base + top(e.a), 0, 0, 0, st.base + top(e.b));
    return;
  }
  const framed = w.frame !== undefined, frame = paint(w.frame ?? st.trim), deck = paint(w.roof, framed ? SURF.panel : SURF.membrane);
  m.paint(deck).faceTo(roof, 0, 1, 0);
  const kerb = framed ? KERB : st.plinth.h;
  for (const e of edges) {
    const f = new Pen(m, e, st.base, lod, false, () => w.ground), L = e.len, y0 = top(e.a), y1 = top(e.b);
    const Y = (s: number) => y0 + ((y1 - y0) * s) / L;
    f.quad(wall, [[0, foot, 0], [L, foot, 0], [L, y1, 0], [0, y0, 0]], [0, 0, 1]);
    if (f.far) continue;
    bar(f, frame, -0.05, L + 0.05, y0 - FASCIA, y1 - FASCIA, y0 + 0.02, y1 + 0.02, 0.05);
    if (kerb > 0) bar(f, concrete, -0.04, L + 0.04, foot, foot, kerb, kerb, 0.04);
    if (!framed) continue;
    const n = Math.max(1, Math.round(L / BAY));
    for (let i = 0; i <= n; i++) {
      const s = Math.min(L - 0.01, Math.max(0.01, (L * i) / n));
      f.relief(frame, s - 0.04, s + 0.04, kerb, Y(s) - FASCIA, 0, 0.035);
    }
    if (f.near) {
      const mid = (kerb + w.low - FASCIA) / 2 + 0.2;
      f.relief(frame, 0, L, mid - 0.03, mid + 0.03, 0, 0.03);
    }
  }
  if (lod >= 2 || !framed) return;
  const rib = tone(frame, 0.85), s0 = Math.min(...pts.map((p) => p[0])), s1 = Math.max(...pts.map((p) => p[0]));
  const n = Math.max(1, Math.round((s1 - s0) / BAY)), k = Math.max(1, Math.round(w.depth / BAY));
  m.paint(rib);
  for (let i = 1; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, [a, b] = across(pts, 0, s);
    m.faceTo([P(s - 0.04, a, 0.015), P(s + 0.04, a, 0.015), P(s + 0.04, b, 0.015), P(s - 0.04, b, 0.015)], 0, 1, 0);
  }
  for (let i = 1; i < k; i++) {
    const o = (w.depth * i) / k, [a, b] = across(pts, 1, o);
    m.faceTo([P(a, o - 0.04, 0.02), P(b, o - 0.04, 0.02), P(b, o + 0.04, 0.02), P(a, o + 0.04, 0.02)], 0, 1, 0);
  }
}
