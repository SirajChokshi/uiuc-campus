import type { XZ } from '../../core/data.ts';
import { union } from './carve.ts';
import { bowArc, edgeAB, pt2, type MeshBuf } from './mesh.ts';
import type { Detail, Mass, Run, Wall } from './model.ts';
import { segDist, type Edge } from './poly.ts';

export interface Arc {
  wall: Wall;
  facets: Wall[];
  s: number[];
  pts: XZ[];
  n: XZ[];
  k: number[];
  R: number;
}

const turn = (a: Edge, b: Edge) => Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz);
const GENTLE = (48 * Math.PI) / 180;

export function arcsOf(q: Mass, walls: Wall[], street: (x: number, z: number, nx: number, nz: number) => boolean, own = true): Arc[] {
  const out: Arc[] = [];
  q.poly.forEach((_, ri) => {
    const ws = walls.filter((w) => w.ring === ri), n = ws.length;
    if (n < 5) return;
    const lens = ws.map((w) => w.e.len);
    const tr = ws.map((w, i) => turn(w.e, ws[(i + 1) % n].e));
    const soft = tr.map((t, i) => {
      const j = (i + 1) % n, a = lens[i], b = lens[j];
      if (Math.abs(t) > GENTLE || (own && (ws[i].style !== ws[j].style || ws[i].taken.length > 0 || ws[j].taken.length > 0))) return false;
      return Math.max(a, b) < 14 && Math.max(a, b) < Math.min(a, b) * 4 + 1;
    });
    let start = soft.findIndex((s) => !s);
    const whole = start < 0;
    start = whole ? 0 : (start + 1) % n;
    let run = [ws[start]];
    const flush = (closed: boolean) => {
      const bends = closed ? tr : run.slice(0, -1).map((w) => tr[w.i]);
      if (!closed) {
        const mid = run.map((w) => w.e.len).sort((a, b) => a - b)[run.length >> 1];
        if (run.length > 3 && run[0].e.len < mid * 0.35) { run.shift(); bends.shift(); }
        if (run.length > 3 && run[run.length - 1].e.len < mid * 0.35) { run.pop(); bends.pop(); }
      }
      const total = bends.reduce((t, b) => t + Math.abs(b), 0);
      if (run.length >= 3 && total > 0.25) out.push(arcOf(run, closed, street, own));
      run = [];
    };
    for (let c = 1; c < n; c++) {
      const i = (start + c) % n;
      if (!soft[(i + n - 1) % n]) flush(false);
      run.push(ws[i]);
    }
    flush(whole);
  });
  return out;
}

function arcOf(facets: Wall[], closed: boolean, street: (x: number, z: number, nx: number, nz: number) => boolean, own: boolean): Arc {
  const s = [0], pts: XZ[] = [facets[0].e.a], N = facets.length;
  let R = Infinity;
  facets.forEach((w, i) => {
    s.push(s[i] + w.e.len); pts.push(w.e.b);
    if (i || closed) { const p = facets[(i + N - 1) % N].e, t = Math.abs(turn(p, w.e)); if (t > 0.01) R = Math.min(R, (p.len + w.e.len) / 2 / t); }
  });
  const n: XZ[] = [], k: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = i ? facets[i - 1].e : closed ? facets[N - 1].e : facets[0].e, b = i < N ? facets[i].e : closed ? facets[0].e : facets[N - 1].e;
    const x = a.nx + b.nx, z = a.nz + b.nz, l = Math.hypot(x, z) || 1;
    n.push([x / l, z / l]); k.push(1 / Math.max(0.8, (x / l) * a.nx + (z / l) * a.nz));
  }
  const runs: Run[] = [];
  facets.forEach((w, i) => {
    for (const r of w.runs) {
      const last = runs[runs.length - 1];
      if (last && (last.hide === r.hide || Math.abs(last.hide - r.hide) < 0.3)) { last.s1 = s[i] + r.s1; if (r.clear >= last.clear) { last.clear = r.clear; if (r.screen) last.screen = r.screen; } last.street ||= r.street; }
      else runs.push({ ...r, s0: s[i] + r.s0, s1: s[i] + r.s1 });
    }
  });
  const A: Arc = { wall: facets[0], facets, s, pts, n, k, R: Math.min(R, 1e3) };
  const L = s[N], wall: Wall = { ...facets[Math.floor(N / 2)], e: tangent(A, L / 2), i: facets[0].i, runs, taken: [], fit: undefined, bays: undefined, arc: A, front: facets.filter((w) => w.front).reduce((t, w) => t + w.e.len, 0) > L * 0.3 };
  if (!wall.ring) for (const r of runs) if (r.hide === -Infinity && r.s1 - r.s0 >= 3 && !r.street) for (const f of [0.25, 0.5, 0.75]) {
    const at = r.s0 + (r.s1 - r.s0) * f, [x, z] = onArc(A, at, 3), [nx, nz] = normalOn(A, at);
    if (street(x, z, nx, nz)) { r.street = true; break; }
  }
  A.wall = wall;
  if (own) for (const w of facets) w.arc = A;
  return A;
}

function facetAt(A: Arc, s: number) {
  let i = 0, j = A.facets.length - 1;
  while (i < j) { const m = (i + j) >> 1; if (s > A.s[m + 1]) i = m + 1; else j = m; }
  return i;
}

export function normalOn(A: Arc, s: number): XZ {
  const i = facetAt(A, s), t = Math.min(1, Math.max(0, (s - A.s[i]) / (A.s[i + 1] - A.s[i])));
  const x = A.n[i][0] + (A.n[i + 1][0] - A.n[i][0]) * t, z = A.n[i][1] + (A.n[i + 1][1] - A.n[i][1]) * t, l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}

export function onArc(A: Arc, s: number, o = 0): XZ {
  const i = facetAt(A, s), t = (s - A.s[i]) / (A.s[i + 1] - A.s[i]);
  const P = (j: number): XZ => [A.pts[j][0] + A.n[j][0] * A.k[j] * o, A.pts[j][1] + A.n[j][1] * A.k[j] * o];
  const a = P(i), b = P(i + 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function tangent(A: Arc, s: number, o = 0): Edge {
  const [x, z] = onArc(A, s), [nx, nz] = normalOn(A, s), tx = nz, tz = -nx, L = A.s[A.s.length - 1];
  const a: XZ = [x + nx * o - tx * s, z + nz * o - tz * s];
  return edgeAB(a, [a[0] + tx * L, a[1] + tz * L]);
}

export function nearestOn(A: Arc, p: XZ) {
  let best = { d: Infinity, s: 0 };
  A.facets.forEach((w, i) => { const { d, t } = segDist(p[0], p[1], w.e.a, w.e.b); if (d < best.d) best = { d, s: A.s[i] + t * w.e.len }; });
  return best;
}

export function seatOn(A: Arc, s: number, w: number): Wall {
  const e = tangent(A, s);
  let o = 0;
  for (let u = -w / 2; u <= w / 2 + 1e-6; u += w / 8) { const [x, z] = onArc(A, s + u); o = Math.max(o, (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz); }
  return { ...A.wall, e: tangent(A, s, o), fit: undefined, taken: [] };
}

export function carryCuts(A: Arc) {
  const cuts = A.facets.flatMap((w, i) => (w.fit?.cuts ?? []).map((c) => ({ ...c, s0: A.s[i] + Math.max(0, c.s0), s1: A.s[i] + Math.min(w.e.len, c.s1) })));
  const portals = A.facets.flatMap((w, i) => (w.fit?.portals ?? []).map((c) => ({ ...c, s0: A.s[i] + c.s0, s1: A.s[i] + c.s1 })));
  if (!cuts.length && !portals.length) return;
  const merged = union(portals.map((p): [number, number] => [p.s0, p.s1]), 0.05).map(([s0, s1]) => ({ ...portals[0], s0, s1 }));
  A.wall.fit = { cuts, portals: merged, panels: [], balconies: [], shades: [], crests: [], dormers: [], bows: [], bands: [], crossings: [] };
}

export const drawn = (d: Detail): Wall[] => (d.arcs ? d.walls.flatMap((w) => (!w.arc ? [w] : w.arc.facets[0] === w ? [w.arc.wall] : [])) : d.walls);

export function bend(A: Arc, src: MeshBuf, dst: MeshBuf) {
  const e = A.wall.e, f = src.f, N = A.facets.length, keep = [dst.col, dst.surf, dst.bay, dst.style] as const;
  const S = (i: number) => (f[i * 10] - e.a[0]) * e.tx + (f[i * 10 + 2] - e.a[1]) * e.tz, O = (i: number) => (f[i * 10] - e.a[0]) * e.nx + (f[i * 10 + 2] - e.a[1]) * e.nz;
  const least = -A.R * 0.6;
  const read = (i: number) => { const j = i * 10; return [S(i), f[j + 1], O(i), f[j + 3] * e.tx + f[j + 5] * e.tz, f[j + 4], f[j + 3] * e.nx + f[j + 5] * e.nz, f[j + 6], f[j + 7]]; };
  const put = (v: number[]) => {
    const [x, z] = onArc(A, v[0], Math.max(least, v[2])), [nx, nz] = normalOn(A, v[0]);
    return dst.v(x, v[1], z, nz * v[3] + nx * v[5], v[4], -nx * v[3] + nz * v[5], v[6], v[7]);
  };
  const split = (p: number[][], at: number, side: number) => {
    const out: number[][] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], da = (a[0] - at) * side, db = (b[0] - at) * side;
      if (da >= 0) out.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) out.push(a.map((x, k) => (k ? x + ((b[k] - x) * da) / (da - db) : at)));
    }
    return out;
  };
  for (let t = 0; t < src.ni; t += 3) {
    const i0 = src.idx[t];
    dst.col = (src.c[i0 * 4] << 16) | (src.c[i0 * 4 + 1] << 8) | src.c[i0 * 4 + 2]; dst.surf = src.c[i0 * 4 + 3]; dst.bay = f[i0 * 10 + 8]; dst.style = f[i0 * 10 + 9];
    let poly = [read(i0), read(src.idx[t + 1]), read(src.idx[t + 2])];
    const lo = Math.min(poly[0][0], poly[1][0], poly[2][0]), hi = Math.max(poly[0][0], poly[1][0], poly[2][0]);
    const emit = (p: number[][]) => { if (p.length < 3) return; const b = dst.nv; for (const v of p) put(v); for (let i = 1; i < p.length - 1; i++) dst.tri(b, b + i, b + i + 1); };
    for (let i = facetAt(A, lo) + 1; i < N && A.s[i] < hi - 1e-3; i++) {
      if (A.s[i] <= lo + 1e-3) continue;
      emit(split(poly, A.s[i], -1));
      poly = split(poly, A.s[i], 1);
    }
    emit(poly);
  }
  [dst.col, dst.surf, dst.bay, dst.style] = keep;
}

export interface Feet { feet: Edge[]; trace: XZ[] }

export function openStretch(A: Arc, y0: number, nx: number, nz: number): [number, number] | undefined {
  let best: [number, number] | undefined, from = -1;
  for (let i = 0; i <= A.facets.length; i++) {
    const w = A.facets[i], ok = w && w.e.nx * nx + w.e.nz * nz > 0.45 && w.runs.every((r) => r.hide < y0 + 0.5 && r.clear >= 0.5) && !w.fit?.portals.length;
    if (ok) { if (from < 0) from = i; continue; }
    if (from >= 0 && i - from >= 3 && (!best || A.s[i] - A.s[from] > best[1] - best[0])) best = [A.s[from], A.s[i]];
    from = -1;
  }
  return best;
}

const foot = (p: XZ, a: XZ, b: XZ): Edge => { const e = edgeAB(a, b); return { ...e, a: p, b: [p[0] + e.tx, p[1] + e.tz], len: 1 }; };

function spaced(line: XZ[], n: number): Edge[] {
  const acc = [0];
  for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const at = (d: number): XZ => {
    let i = 1;
    while (i < line.length - 1 && acc[i] < d) i++;
    const k = Math.min(1, Math.max(0, (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1)));
    return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * k, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * k];
  };
  const L = acc[acc.length - 1];
  return Array.from({ length: n }, (_, i) => { const d = (L * i) / (n - 1); return foot(at(d), at(d - 0.3), at(d + 0.3)); });
}
export function alongBow(e: Edge, s0: number, s1: number, d: number, n: number): Feet {
  const trace = bowArc(s0, s1, d * 0.8, 48).map(([s, o]) => pt2(e, s, o + d * 0.2));
  return { feet: spaced(trace, n), trace: trace.filter((_, i) => i % 3 === 0) };
}
export function alongArc(A: Arc, spots: number[], o: number): Feet {
  const a = spots[0], b = spots[spots.length - 1], trace: XZ[] = [onArc(A, a, o)];
  for (const s of A.s) if (s > a + 0.05 && s < b - 0.05) trace.push(onArc(A, s, o));
  trace.push(onArc(A, b, o));
  return { feet: spots.map((s) => foot(onArc(A, s, o), onArc(A, s - 0.3, o), onArc(A, s + 0.3, o))), trace };
}
