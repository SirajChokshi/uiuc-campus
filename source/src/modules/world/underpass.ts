import { other, outDir, type Edge } from './graph.ts';
import type { Layout, Street } from './layout.ts';
import { bbox, clipHalf, lerp } from './util.ts';

type Pass = { e: Edge; s: number; y: number };
type Laid = [number, number, number][];

const groundAt = (L: Layout, e: Edge, s: number) => { const [x, z] = e.line.at(s); return L.t.at(x, z); };
const remap = (L: Layout, st: Street, f: (s: number, y: number) => number) => {
  const len = st.e.line.len, N = Math.max(2, Math.ceil(len / 2) + 1), out = new Float32Array(N);
  for (let i = 0; i < N; i++) { const s = (len * i) / (N - 1); out[i] = Math.max(groundAt(L, st.e, s), f(s, L.deck(st, s))); }
  st.prof = out;
};
const hump = (L: Layout, st: Street) => Math.max(...st.prof!.map((y, i, a) => y - groundAt(L, st.e, (st.e.line.len * i) / (a.length - 1))));
const SOLID = 1.2;
const room = (e: Edge) => (e.cls === 'walk' ? 2.5 : 2.9);

export function openUnderpasses(L: Layout, pad: (st: Street, side: number) => number) {
  const decks = L.streets.filter((st) => st.e.bridge && st.prof && !st.e.hidden && st.e.cls !== 'rail');
  const over = (st: Street) => L.under(st.e).filter((c) => !c.e.bridge).map((c) => ({ e: c.e, s: c.s, y: L.t.at(c.x, c.z) }));
  const low = (st: Street, p: Pass) => p.e.cls === 'walk' && L.deck(st, p.s) - p.y < room(st.e) - 0.1;
  const flat: Street[] = [];
  for (const st of decks) {
    const all = over(st), pass = all.filter((p) => low(st, p));
    if (!pass.length || (st.e.cls === 'walk' && holdLevel(L, st, pass))) continue;
    if (all.every((p) => p.e.cls === 'walk')) flat.push(st);
  }
  for (let i = 0; i < flat.length; i++) for (const n of [flat[i].e.a, flat[i].e.b]) for (const e of n.edges) {
    const o = L.streets[e.i];
    if (decks.includes(o) && !flat.includes(o) && hump(L, o) < 1.2 && over(o).every((p) => p.e.cls === 'walk')) flat.push(o);
  }
  for (const st of flat) { st.e.bridge = false; st.prof = undefined; }
  for (const st of decks) {

    const e = st.e, tuck = e.bridge ? 0.15 : 0, wl = e.hw + pad(st, 0) + tuck, wr = e.hw + pad(st, 1) + tuck, w = Math.max(wl, wr), p = e.line.p;
    if (e.bridge && (e.cls !== 'drive' || hump(L, st) > SOLID)) continue;
    const b = bbox(p), wet = L.zones.grid.box(b.minX - w, b.minZ - w, b.maxX + w, b.maxZ + w).filter((q) => q.water);
    if (!wet.length) continue;
    for (let k = 1; k < p.length; k++) {
      const [x, z] = p[k - 1], l = e.line.s[k] - e.line.s[k - 1];
      if (l < 1e-3) continue;
      const dx = (p[k][0] - x) / l, dz = (p[k][1] - z) / l, u = x * dx + z * dz, v = -x * dz + z * dx;
      const r: Laid = [[dx, dz, u - w], [-dx, -dz, -(u + l + w)], [-dz, dx, v - wl], [dz, -dx, -(v + wr)]];
      for (const q of wet) (q.laid ??= []).push(r);
    }
  }
  for (const st of decks) {
    const e = st.e, len = e.line.len;
    if (!e.bridge || e.cls !== 'walk') continue;
    for (const k of [0, 1]) {
      const n = k ? e.b : e.a;
      if (n.edges.length < 3 || L.deck(st, k ? len : 0) - L.t.at(n.x, n.z) > 1) continue;
      const [dx, dz] = outDir(e, n, 3);
      for (const o of n.edges) {
        if (o === e || o.hidden || o.cls !== 'walk') continue;
        const [ox, oz] = outDir(o, n, 3), across = dx * oz - dz * ox, along = dx * ox + dz * oz;
        if (Math.abs(across) < 0.5) continue;
        const reach = Math.min(len, (o.hw + 0.5 + Math.max(0, along) * e.hw) / Math.abs(across)), d = Math.sign(across) * (k ? -1 : 1);
        (st.gaps ??= []).push(k ? [len - reach, len, d] : [0, reach, d]);
      }
    }
  }
}

export const onLaid = (laid: Laid[], x: number, z: number) => laid.some((q) => q.every(([nx, nz, c]) => nx * x + nz * z >= c));

export function clearOfLaid(laid: Laid[], ax: number, az: number, bx: number, bz: number) {
  let out: [number, number][] = [[0, 1]];
  for (const q of laid) {
    let t0 = 0, t1 = 1;
    for (const [nx, nz, c] of q) {
      const d = nx * ax + nz * az - c, r = nx * (bx - ax) + nz * (bz - az);
      if (Math.abs(r) < 1e-9) { if (d < 0) t1 = -1; } else if (r > 0) t0 = Math.max(t0, -d / r); else t1 = Math.min(t1, -d / r);
    }
    if (t1 > t0) out = out.flatMap(([a, b]): [number, number][] => ([[a, Math.min(b, t0)], [Math.max(a, t1), b]] as [number, number][]).filter(([m, n]) => n > m));
  }
  return out;
}

export function offLaid(laid: Laid[], poly: number[][]) {
  let out = [poly];
  for (const q of laid) out = out.flatMap((p) => {
    if (q.reduce((r, [nx, nz, c]) => clipHalf(r, nx, nz, c), p).length < 3) return [p];
    const parts: number[][][] = [];
    for (const [nx, nz, c] of q) {
      const rest = clipHalf(p, -nx, -nz, -c);
      if (rest.length >= 3) parts.push(rest);
      p = clipHalf(p, nx, nz, c);
      if (p.length < 3) break;
    }
    return parts;
  });
  return out;
}

function holdLevel(L: Layout, st: Street, pass: Pass[]) {
  const e = st.e, len = e.line.len;
  const ends = ([0, 1] as const).map((k) => {
    const y = L.deck(st, k ? len : 0), way: Street[] = [];
    let top = y, from = e, at = k ? e.b : e.a, d0 = 0;
    while (at.edges.length === 2) {
      const nx = at.edges.find((q) => q !== from)!, o = L.streets[nx.i];
      if (nx.bridge || nx.hidden || nx.cls !== 'walk' || nx.kind === 'steps' || o.prof || d0 + nx.line.len > 30 || L.under(nx).length) break;
      for (let d = 0; d <= Math.ceil(nx.line.len); d++) top = Math.max(top, groundAt(L, nx, d));
      way.push(o);
      d0 += nx.line.len; from = nx; at = other(nx, at);
    }
    return { y, top, way };
  });
  const [a, b] = ends;
  if (pass.some((p) => p.e.tags.footway === 'crossing' || lerp(a.top, b.top, p.s / len) < p.y + room(e))) return false;
  remap(L, st, (s, y) => Math.max(y, lerp(a.top, b.top, s / len)));
  for (const { y, top, way } of ends) if (top > y + 0.05) for (const o of way) {
    const q = o.e;
    remap(L, o, () => top);
    if (hump(L, o) < 0.3) { o.prof = undefined; break; }
    q.bridge = true; q.layer = e.layer; q.hw = e.hw;
  }
  return true;
}
