
import type { XZ } from '../../../core/data.ts';
import { triangulate } from '../areas.ts';
import { area, miters } from '../util.ts';
import type { Sink } from './trails-fields.ts';
import { bench } from './trails-kit.ts';
import { F, S, fill, type Drape, type Kit, type V3 } from './trails-mesh.ts';
import type { Diamond, FenceLook, Field } from './trails-plan.ts';

export interface Hub { at: XZ; canopy: number }

const STOP = 7.6, HOME = 15;
const HALF = 3.2, PAVED = 30, GATE = [21.5, 23.5];
const ROOF = { u0: 7.8, u1: 15.8, half: 2.8, eave: 2.8, ridge: 4.4 };
const STAND = { at: 5.7, len: 4.6, rows: 4, run: 0.5, rise: 0.2 };
const Q = Math.SQRT1_2, CORNER = STOP - HALF * Math.SQRT2, NECK = (STOP + CORNER) * Q;
const DARK = 0x2e3236, ALU = 0xb4b8ba, FLOOR = 0xb5ad9c;

export function hubSeat({ at }: Hub, dir: number): { home: XZ; dir: number } {
  const a = (dir * Math.PI) / 180;
  return { home: [at[0] + Math.cos(a) * HOME, at[1] + Math.sin(a) * HOME], dir };
}

type Map2 = (p: XZ) => XZ;
const frameOf = ({ home: [x, z], dx, dz }: Diamond): Map2 => ([a, s]) => [x + dx * (a - HOME) - dz * s, z + dz * (a - HOME) + dx * s];
const lane = (u: number, v: number, e = 1): XZ => [(u + v) * Q, e * (u - v) * Q];

const scale = (d: Diamond) => d.base / 18.29;
const centre = (d: Diamond) => HOME + 13.7 * scale(d);
const ROUND = 4, reach = (d: Diamond) => 18.3 * scale(d);
function edge(d: Diamond, fine = 1): XZ[] {
  const c = centre(d), r = reach(d), v = HALF + ROUND, mid = c * Q, u = mid + Math.sqrt((r - ROUND) ** 2 - (mid - v) ** 2);
  const [fa, fs] = lane(u, v), a0 = (3 * Math.PI) / 4, a1 = Math.atan2(fs, fa - c), out: XZ[] = [[STOP, CORNER]];
  const sweep = (ca: number, cs: number, R: number, t0: number, t1: number, n: number) => {
    n = Math.max(3, Math.round(n * fine));
    for (let i = 0; i < n; i++) { const t = t0 + ((t1 - t0) * i) / n; out.push([ca + Math.cos(t) * R, cs + Math.sin(t) * R]); }
  };
  sweep(fa, fs, ROUND, a0, a1, 6); sweep(c, 0, r, a1, 0, 20);
  return out;
}
function dirtAt(d: Diamond, fine = 1): XZ[] {
  const half = edge(d, fine);
  const ring: XZ[] = [...half, [centre(d) + reach(d), 0], ...half.reverse().map(([a, s]): XZ => [a, -s])];
  return ring.map(frameOf(d));
}
const floorOf = (d: Diamond) => ([[0, 0], lane(PAVED, 0, -1), lane(PAVED, HALF, -1), [STOP, -CORNER], [STOP, CORNER], lane(PAVED, HALF), lane(PAVED, 0)] as XZ[]).map(frameOf(d));

export const hubGround = (d: Diamond, fine = 1): XZ[][] => [dirtAt(d, fine), floorOf(d)];

export const hubPatches = (fields: readonly Field[]) => fields.flatMap((f) => (f.look.hub && f.diamond ? hubGround(f.diamond).map((r, i) => ({ id: `trails:${f.z.a.id}#hub${i}`, polygon: [r], clear: true })) : []));

export function hubFences(d: Diamond): { pts: XZ[]; look: FenceLook }[] {
  const at = frameOf(d), back: Omit<FenceLook, 'side'> = { style: 'backstop', color: DARK, h: 5 }, low: Omit<FenceLook, 'side'> = { style: 'link', color: DARK, h: 2.4 };
  const l = (e: number, u: number) => at(lane(u, HALF, e)), run = (look: Omit<FenceLook, 'side'>, ...pts: XZ[]) => ({ pts, look: { ...look, side: -1 } });
  return [run(back, l(-1, NECK), l(1, NECK)), run(low, l(1, NECK), l(1, GATE[0])), run(low, l(1, GATE[1]), l(1, PAVED)), run(low, l(-1, GATE[0]), l(-1, NECK)), run(low, l(-1, PAVED), l(-1, GATE[1]))];
}

function lay(g: Drape, ring: XZ[]) {
  const { pts, idx } = triangulate([ring]);
  for (let i = 0; i < idx.length; i += 3) fill(g, [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]]);
}

export function hubFloor(g: Drape, d: Diamond, clay: number, fine: number) {
  const at = frameOf(d), [dirt, floor] = hubGround(d, fine);
  g.buf.set(S.gravel, FLOOR); lay(g, floor);
  const row = (u: number, v: number, a: number) => g.row(at(lane(u, v)), 0, 0, 0, a);
  g.poly([row(PAVED, -HALF, 0.3), row(PAVED, 0, 0.9), row(PAVED + 6, 0, 0), row(PAVED + 3, -HALF - 0.5, 0)]);
  g.poly([row(PAVED, 0, 0.9), row(PAVED, HALF, 0.3), row(PAVED + 3, HALF + 0.5, 0), row(PAVED + 6, 0, 0)]);
  g.buf.set(S.clay, clay); lay(g, dirt);
  const n = dirt.length, sign = area(dirt) > 0 ? -1 : 1, out = miters(dirt);
  const off = (i: number): XZ => [dirt[i][0] + out[i][0] * sign * 1.1, dirt[i][1] + out[i][1] * sign * 1.1];
  for (let i = 1; i < n - 2; i++) g.poly([g.row(dirt[i], 0, 0, 0, 1), g.row(dirt[i + 1], 0, 0, 0, 1), g.row(off(i + 1), 0, 0, 0, 0), g.row(off(i), 0, 0, 0, 0)]);
}

export function buildHub(o: Sink, d: Diamond, h: Hub, draw: boolean) {
  const at = frameOf(d), k = o.kit;
  const stand = (p: XZ, to: XZ) => {
    const w = at(p), t = at([p[0] + to[0], p[1] + to[1]]);
    return o.at(w, Math.atan2(w[0] - t[0], w[1] - t[1]));
  };
  const solid = (x: number, z: number, r: number, ht: number) => { const p = k.P(x, 0, z); o.solids?.push({ x: p[0], y: p[1], z: p[2], r, h: ht }); };

  const L = (ROOF.u1 - ROOF.u0) / 2;
  if (stand(lane((ROOF.u0 + ROOF.u1) / 2, 0), [1, 1])) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) solid(x * (ROOF.half - 0.15), z * (L - 0.15), 0.1, ROOF.eave);
    if (draw) canopy(k, ROOF.half, L, h.canopy);
  }
  if (stand([STAND.at, 0], [1, 0])) {
    for (let i = -3; i <= 3; i++) solid(i * 0.6, 0, 0.8, 1.1);
    if (draw) bleacher(k);
  }
  if (draw) for (const e of [-1, 1]) if (stand(lane(27, HALF + 0.9, e), [1, -e])) bench(k, 4.5);
}

function canopy(k: Kit, w: number, l: number, color: number) {
  const { eave, ridge } = ROOF, r = l - w, px = w - 0.15, pz = l - 0.15;
  for (const x of [-px, px]) for (const z of [-pz, pz]) {
    k.footing(x, z, 0.24);
    k.fin(F.paint, DARK, 0.3); k.post(x, z, -0.1, eave, 0.07, k.near ? 10 : 6);
    if (k.near) { k.rod([x, eave - 0.6, z], [x * 0.78, eave, z], 0.03, 6); k.rod([x, eave - 0.6, z], [x, eave, z * 0.84], 0.03, 6); }
  }
  k.fin(F.paint, DARK, 0.3);
  const top: V3[] = [[-w, eave, -l], [w, eave, -l], [w, eave, l], [-w, eave, l]];
  k.loop(top, 0.05, 6);
  k.fin(F.cloth, color, 0.1);
  const n = k.near ? 6 : 2;
  top.forEach((A, i) => {
    const B = top[(i + 1) % 4], hip = (p: V3): V3 => [0, ridge, Math.sign(p[2]) * r];
    const P = hip(A), R = hip(B);
    const a0: V3 = P[2] === R[2] ? [-0.02 * Math.sign(B[0] - A[0]), ridge, P[2]] : P, a1: V3 = P[2] === R[2] ? [-a0[0], ridge, P[2]] : R;
    k.cloth(n, n, (u, v) => {
      const m = (j: number) => (A[j] + (B[j] - A[j]) * u) * (1 - v) + (a0[j] + (a1[j] - a0[j]) * u) * v;
      return [m(0), m(1) + 0.03 - 0.1 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), m(2)];
    }, 8, 4);
    k.cloth(1, 1, (u, v) => [A[0] + (B[0] - A[0]) * u, eave + 0.03 - v * 0.28, A[2] + (B[2] - A[2]) * u], 8, 0.3);
  });
}

function bleacher(k: Kit) {
  const { len, rows, run, rise } = STAND, z0 = (-rows * run) / 2;
  for (let i = 0; i < rows; i++) {
    const y = 0.44 + i * rise, z = z0 + (i + 0.5) * run;
    k.fin(F.alu, ALU, 0.35); k.box(0, y, z + 0.1, len, 0.05, 0.25, 0.008);
    k.box(0, y - 0.28, z - 0.15, len, 0.04, 0.24, 0.006);
  }
  k.fin(F.galv, 0x9da2a3, 0.4);
  const y1 = 0.44 + (rows - 1) * rise;
  for (const x of [-len / 2 + 0.2, 0, len / 2 - 0.2]) {
    k.beam([x, 0.3, z0], [x, y1 - 0.08, -z0 - 0.1], 0.05, 0.1);
    k.box(x, y1 / 2, -z0 - 0.15, 0.05, y1, 0.05); k.box(x, 0.16, z0 + 0.1, 0.05, 0.36, 0.05);
  }
  if (k.near) {
    for (const x of [-len / 2, len / 2]) k.post(x, -z0, y1 - 0.1, y1 + 0.75, 0.022, 6);
    k.rod([-len / 2, y1 + 0.75, -z0], [len / 2, y1 + 0.75, -z0], 0.022, 6);
  }
}
