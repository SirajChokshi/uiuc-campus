import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { fillFaces, type Fill } from './walkin-bay-fill.ts';
import type { Attr } from './walkin-leaf-cut.ts';
import type { Hole } from './walkin-portal-fit.ts';
import { FLOOR, Lining, ROOF, WALL, donor, lends, wear, type Face } from './walkin-portal-line.ts';
import type { Axes } from './walkin-portal-scan.ts';
import { Depths, INNER, Soup, gather, placed, plain, reaches, toFrame, worldBox, type Region, type Src } from './walkin-sill-probe.ts';

export function* fillBay(inner: readonly THREE.Mesh[], f: Axes, D: Hole, fills: readonly Fill[], lined: Lining | null, skip: (m: THREE.Mesh) => boolean = () => false): Steps<Lining | null> {
  if (!fills.length) return lined;
  const s0 = Math.min(D.s0, ...fills.map((F) => F.s0)) - 1, s1 = Math.max(D.s1, ...fills.map((F) => F.s1)) + 1;
  const y0 = Math.min(...fills.map((F) => F.floor)), y1 = Math.max(...fills.map((F) => F.ceil));
  const at = Math.max(...fills.map((F) => F.back)), back = Math.min(...fills.map((F) => F.back));
  const R: Region = [s0, y0 - 0.3, Math.min(back, at - 6) - 1, s1, y1 + 0.3, at + 0.3], box = worldBox(f, R), list: Src[] = [];
  for (const m of inner) {
    if (skip(m) || !plain(m) || !lends(m)) continue;
    const M = placed(m);
    if (reaches(m, M, box)) list.push({ mesh: m, kind: INNER, M });
  }
  const S = new Soup();
  yield* gather(S, list, f, R);
  if (!S.n) return lined;
  const Q = fillFaces(fills, D, lined ? lined.foot : undefined);
  const parts: { mesh: THREE.Mesh; src: THREE.Mesh }[] = [];
  const lo = Math.min(...fills.map((F) => F.s0)), hi = Math.max(...fills.map((F) => F.s1));
  const under = new Depths(1, 0, 2, lo, hi, at - 4, at - 0.3, 0.25).paint(S, 1, y0 - 0.2, y0 + 0.1, undefined, 0.8), floor = donor(S, under, FLOOR);
  yield;
  const roof = donor(S, new Depths(1, 0, 2, lo, hi, at - 4, at - 0.3, 0.25).paint(S, -1, y1 - 0.3, y1 + 0.3, undefined, 0.8), ROOF);
  yield;
  let wall = -1;
  if (Q.walls.length) {
    wall = donor(S, new Depths(2, 0, 1, s0, s1, y0 + 0.5, y1 - 0.3, 0.25).paint(S, -1, R[2], at, undefined, 0.8), WALL);
    if (wall < 0) wall = donor(S, new Depths(0, 2, 1, R[2], at, y0 + 0.5, y1 - 0.3, 0.25).paint(S, 1, s0, s1, undefined, 0.8), WALL);
    yield;
  }
  const any = [wall, roof, floor].find((t) => t >= 0) ?? -1;
  if (any < 0) return lined;
  for (const [t, faces, name] of [[floor, Q.floor, 'bay-floor'], [roof, Q.roof, 'bay-roof'], [wall, Q.walls, 'bay-walls']] as const) {
    if (!faces.length || (name === 'bay-roof' && t < 0)) continue;
    const lit = name === 'bay-floor' && t >= 0;
    const p = wear(S, t >= 0 ? t : any, f, lit ? faces.flatMap(strips) : faces, name);
    if (p && lit) carry(S, t, under, p, f, at - INSET);
    if (p) parts.push(p);
  }
  if (!parts.length) return lined;
  const L = new Lining(parts, y0);
  return lined ? lined.join(L) : L;
}

const STRIP = 1, INSET = 1;

function strips(F: Face): Face[] {
  const [p, q, r, s] = F.p, n = Math.max(1, Math.round((q[0] - p[0]) / STRIP));
  const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
  return Array.from({ length: n }, (_, i) => ({ n: F.n, p: [mix(p, q, i / n), mix(p, q, (i + 1) / n), mix(s, r, (i + 1) / n), mix(s, r, i / n)] }));
}

function carry(S: Soup, t: number, under: Depths, part: { mesh: THREE.Mesh; src: THREE.Mesh }, f: Axes, a: number) {
  const { mesh, M } = S.srcs[S.src[t]], g = mesh.geometry, G = part.mesh.geometry, ix = g.index?.array;
  const names = ['uv1', 'uv2', 'color'].filter((k) => g.attributes[k] && G.attributes[k]);
  if (!names.length) return;
  const P = G.attributes.position as Attr, v = new THREE.Vector3(), T = S.t;
  for (let i = 0; i + 5 < P.count; i += 6) {
    let mid = 0;
    for (let k = 0; k < 6; k++) { v.fromBufferAttribute(P, i + k).applyMatrix4(M); mid += toFrame(f, v.x, v.y, v.z)[0] / 6; }
    let u = -1;
    for (const d of [0, -0.5, 0.4, -1]) { const c = under.tri[under.cell(mid, a + d)]; if (c >= 0 && S.src[c] === S.src[t]) { u = c; break; } }
    if (u < 0) continue;
    const o = u * 9, s = Math.max(Math.min(T[o], T[o + 3], T[o + 6]), Math.min(Math.max(T[o], T[o + 3], T[o + 6]), mid));
    const e1 = [T[o + 3] - T[o], T[o + 5] - T[o + 2]], e2 = [T[o + 6] - T[o], T[o + 8] - T[o + 2]], det = e1[0] * e2[1] - e2[0] * e1[1];
    if (Math.abs(det) < 1e-9) continue;
    const x = s - T[o], y = a - T[o + 2];
    let w1 = Math.max(0.05, Math.min(0.9, (x * e2[1] - e2[0] * y) / det)), w2 = Math.max(0.05, Math.min(0.9, (e1[0] * y - x * e1[1]) / det));
    if (w1 + w2 > 0.95) { const k = 0.95 / (w1 + w2); w1 *= k; w2 *= k; }
    const id = [0, 1, 2].map((k) => (ix ? ix[S.at[u] + k] : S.at[u] + k));
    for (const n of names) {
      const A = g.attributes[n] as Attr, B = G.attributes[n] as Attr;
      for (let c = 0; c < A.itemSize; c++) {
        const val = A.getComponent(id[0], c) * (1 - w1 - w2) + A.getComponent(id[1], c) * w1 + A.getComponent(id[2], c) * w2;
        for (let k = 0; k < 6; k++) B.setComponent(i + k, c, val);
      }
    }
  }
}
