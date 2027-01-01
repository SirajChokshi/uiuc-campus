
import type * as THREE from 'three';
import { settled } from '../../drive-load/away.ts';
import { RIG } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import { refit } from '../../packed.ts';

const S = 19, CELL = 0.015;
export const SLACK = 0.4;
export const cableCode = (share: number) => RIG.steer + SLACK * (1 - share);
export const cableShare = (code: number) => (Math.abs(code - RIG.steer) <= 0.5 ? 1 - (code - RIG.steer) / SLACK : 0);

const key = (x: number, y: number, z: number) => (Math.round(x / CELL) + 512) * 1048576 + (Math.round(y / CELL) + 512) * 1024 + Math.round(z / CELL) + 512;
function near(h: Set<number>, x: number, y: number, z: number) {
  const k = key(x, y, z);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) if (h.has(k + i * 1048576 + j * 1024 + l)) return true;
  return false;
}
const bufOf = (p: Part) => { const d = (p.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined)?.data; return d && d.stride === S && d.array instanceof Float32Array ? d.array : null; };

function mark(h: Set<number>, b: Float32Array, i: number, j: number, k: number) {
  const len = (p: number, q: number) => Math.hypot(b[p] - b[q], b[p + 1] - b[q + 1], b[p + 2] - b[q + 2]);
  if (len(k, j) < len(i, j) && len(k, j) < len(i, k)) [i, j] = [j, i];
  else if (len(i, j) > len(i, k)) [j, k] = [k, j];
  const n = Math.max(1, Math.ceil(len(i, j) / CELL)), m = Math.max(1, Math.ceil(len(i, k) / CELL));
  for (let u = 0; u <= n; u++) for (let v = 0; v <= m * (1 - u / n) + 0.5; v++) {
    const s = u / n, t = Math.min(v / m, 1 - s);
    h.add(key(b[i] + (b[j] - b[i]) * s + (b[k] - b[i]) * t, b[i + 1] + (b[j + 1] - b[i + 1]) * s + (b[k + 1] - b[i + 1]) * t, b[i + 2] + (b[j + 2] - b[i + 2]) * s + (b[k + 2] - b[i + 2]) * t));
  }
}

interface Piece { part: number; verts: number[]; tris: number[]; area: number; len: number; lo: number[]; hi: number[] }

export function flexCables(parts: Part[], m: Model): number {
  const fw = m.wheels.find((w) => w.front);
  if (!fw) return 0;
  const pz = fw.z + m.forkShift, slope = Math.tan(m.rake), cos = Math.cos(m.rake);
  const reach = (x: number, y: number, z: number) => Math.hypot(x, (z - pz - (y - fw.y) * slope) * cos);
  const bars = new Set<number>(), frame = new Set<number>(), pieces: Piece[] = [];
  let pivot: number[] | null = null, top = -Infinity;
  parts.forEach((p, part) => {
    const b = bufOf(p), I = p.geo.index?.array;
    if (!b || !I) return;
    const n = b.length / S, weld = new Map<string, number>(), id = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const o = i * S;
      if (b[o + 18] === RIG.steer) { pivot ??= [b[o + 15], b[o + 16], b[o + 17]]; top = Math.max(top, b[o + 1]); continue; }
      if (b[o + 18] !== RIG.fixed) continue;
      const k = `${Math.round(b[o] * 2000)},${Math.round(b[o + 1] * 2000)},${Math.round(b[o + 2] * 2000)}`;
      let w = weld.get(k);
      if (w === undefined) weld.set(k, (w = weld.size));
      id[i] = w;
    }
    const up = Int32Array.from({ length: weld.size }, (_, i) => i);
    const find = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let t = 0; t < I.length; t += 3) {
      const a = id[I[t]], c = id[I[t + 1]], d = id[I[t + 2]];
      if (a < 0 || c < 0 || d < 0) continue;
      up[find(a)] = find(c); up[find(c)] = find(d);
    }
    const of = new Map<number, Piece>();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * S, c = I[t + 1] * S, d = I[t + 2] * S;
      if (b[a + 18] === RIG.steer) { mark(bars, b, a, c, d); continue; }
      if (id[I[t]] < 0 || id[I[t + 1]] < 0 || id[I[t + 2]] < 0) continue;
      const r = find(id[I[t]]);
      let q = of.get(r);
      if (!q) { of.set(r, (q = { part, verts: [], tris: [], area: 0, len: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] })); pieces.push(q); }
      const ux = b[c] - b[a], uy = b[c + 1] - b[a + 1], uz = b[c + 2] - b[a + 2], vx = b[d] - b[a], vy = b[d + 1] - b[a + 1], vz = b[d + 2] - b[a + 2];
      q.area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      q.tris.push(I[t], I[t + 1], I[t + 2]);
      for (const o of [a, c, d]) for (let k = 0; k < 3; k++) { q.lo[k] = Math.min(q.lo[k], b[o + k]); q.hi[k] = Math.max(q.hi[k], b[o + k]); }
    }
  });
  if (!pivot) return 0;
  const bufs = parts.map(bufOf), thin: Piece[] = [], bits: Piece[] = [];
  for (const q of pieces) {
    q.len = Math.hypot(q.hi[0] - q.lo[0], q.hi[1] - q.lo[1], q.hi[2] - q.lo[2]);
    if (q.len > 0.12 && q.area / q.len < 0.03) thin.push(q);
    else if (q.len < 0.05 && q.area < 0.0012) bits.push(q);
    else { const b = bufs[q.part]!; for (let t = 0; t < q.tris.length; t += 3) mark(frame, b, q.tris[t] * S, q.tris[t + 1] * S, q.tris[t + 2] * S); }
  }
  const ends: number[][] = [];
  let freed = 0;
  for (const q of thin) {
    const b = bufs[q.part]!, verts = [...new Set(q.tris)], at = new Map<string, number>(), node = new Map<number, number>(), pts: number[][] = [];
    for (const v of verts) {
      const k = `${Math.round(b[v * S] * 2000)},${Math.round(b[v * S + 1] * 2000)},${Math.round(b[v * S + 2] * 2000)}`;
      let i = at.get(k);
      if (i === undefined) { at.set(k, (i = pts.length)); pts.push([b[v * S], b[v * S + 1], b[v * S + 2]]); }
      node.set(v, i);
    }
    const links = pts.map(() => new Set<number>());
    for (let t = 0; t < q.tris.length; t += 3) for (let k = 0; k < 3; k++) {
      const i = node.get(q.tris[t + k])!, j = node.get(q.tris[t + ((k + 1) % 3)])!;
      if (i !== j) { links[i].add(j); links[j].add(i); }
    }
    const walk = (from: number) => {
      const d = new Float64Array(pts.length).fill(Infinity), todo = [from];
      d[from] = 0;
      while (todo.length) {
        const i = todo.pop()!;
        for (const j of links[i]) {
          const e = d[i] + Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]);
          if (e < d[j] - 1e-6) { d[j] = e; todo.push(j); }
        }
      }
      return d;
    };
    const farthest = (d: Float64Array) => { let k = 0; for (let i = 1; i < d.length; i++) if (d[i] < Infinity && d[i] > d[k]) k = i; return k; };
    const e0 = farthest(walk(0)), d0 = walk(e0), e1 = farthest(d0), length = d0[e1];
    if (q.area / length > 0.03) continue;
    const lever = (i: number) => { const [x, y, z] = pts[i]; return y > top - 0.3 && reach(x, y, z) > 0.07 && near(bars, x, y, z) && !near(frame, x, y, z); };
    const l0 = lever(e0), l1 = lever(e1);
    if (!l0 && !l1) continue;
    const start = l0 && l1 ? (reach(pts[e0][0], pts[e0][1], pts[e0][2]) > reach(pts[e1][0], pts[e1][1], pts[e1][2]) ? e0 : e1) : l0 ? e0 : e1;
    const d = start === e0 ? d0 : walk(e1);
    let clip = Infinity;
    for (let i = 0; i < pts.length; i++) if (d[i] > 0.06 && d[i] < clip && near(frame, pts[i][0], pts[i][1], pts[i][2])) clip = d[i];
    if (clip === Infinity) clip = length;
    for (const v of verts) {
      const t = Math.min(1, d[node.get(v)!] / clip);
      if (t >= 1) continue;
      const o = v * S;
      b[o + 15] = pivot[0]; b[o + 16] = pivot[1]; b[o + 17] = pivot[2];
      b[o + 18] = cableCode(Math.round((1 - t * t * (3 - 2 * t)) * 32) / 32);
    }
    ends.push(pts[start]);
    freed++;
  }
  for (const q of bits) {
    const c = [0, 1, 2].map((k) => (q.lo[k] + q.hi[k]) / 2);
    if (!ends.some((e) => Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) < 0.03)) continue;
    const b = bufs[q.part]!;
    for (const v of q.tris) { b[v * S + 15] = pivot[0]; b[v * S + 16] = pivot[1]; b[v * S + 17] = pivot[2]; b[v * S + 18] = RIG.steer; }
  }
  return freed;
}

const done = new WeakSet<Part[]>();

export function fitCables(m: Model) {
  const fit = (l: Part[]) => { if (done.has(l)) return; done.add(l); if (flexCables(l, m)) for (const p of l) if (bufOf(p)) refit(p.geo); };
  for (const l of m.lods.slice(0, 2)) fit(l);
  const st = m.stream;
  if (st) { const load = st.load; st.load = async () => { const p = await load(); if (p) { await settled(p); fit(p); } return p; }; }
}
