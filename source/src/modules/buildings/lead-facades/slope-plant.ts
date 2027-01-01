import type { XZ } from '../../../core/data.ts';
import { shade, type MeshBuf, type P3 } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Model } from '../model.ts';
import { obbPoint } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';



type Free = (x: number, z: number, r: number) => boolean;
type Taken = [number, number, number][];

const LEVEL = 0.15;
const GENTLE = 0.25;

const corner = (R: RoofPlan, x: number, z: number, a: number, b: number): XZ => [x + R.box.ux * a - R.box.uz * b, z + R.box.uz * a + R.box.ux * b];

function under(R: RoofPlan, x: number, z: number, ha: number, hb: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const h = R.heightAt(...corner(R, x, z, i * ha, j * hb)); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  return [lo, hi];
}

const pitch = (R: RoofPlan, x: number, z: number) => {
  const h = R.heightAt(x, z), k = 0.5;
  const g = (a: number, b: number) => Math.max(Math.abs(R.heightAt(...corner(R, x, z, a, b)) - h), Math.abs(R.heightAt(...corner(R, x, z, -a, -b)) - h)) / k;
  return Math.hypot(g(k, 0), g(0, k));
};

function around(R: RoofPlan, x: number, z: number, reach = Infinity): XZ[] {
  const { hl, hw } = R.box, step = Math.max(0.75, hl / 24), all: [number, number, number][] = [];
  for (let a = -hl; a <= hl; a += step) for (let b = -hw; b <= hw; b += step) {
    const [u, v] = obbPoint(R.box, a, b), r = Math.hypot(u - x, v - z);
    if (r <= reach) all.push([u, v, r]);
  }
  return all.sort((p, q) => p[2] - q[2]).map(([u, v]) => [u, v]);
}

const open = (taken: Taken, [u, v]: XZ, r: number) => taken.every(([a, b, s]) => Math.hypot(a - u, b - v) > s + r + 0.3);

function seatUnit(m: MeshBuf, d: Detail, x: number, y: number, z: number, sx: number, sz: number, fixed: boolean, free: Free, taken: Taken): P3 | undefined {
  const R = d.roof, ha = sx / 2, hb = sz / 2;
  if (R.shape === 'flat' || R.skirt === 'all') return [x, y, z];
  const [lo, hi] = under(R, x, z, ha, hb);
  if (hi - lo <= LEVEL) return [x, y, z];
  if (fixed || pitch(R, x, z) <= GENTLE) {
    const top = Math.max(y, hi - 0.1);
    m.paint({ c: shade(d.style.deck.c, 0.8), s: d.style.deck.s }).box(x, lo - 0.1, z, sx - 0.16, top - lo + 0.2, sz - 0.16, R.box.ux, R.box.uz);
    return [x, top, z];
  }
  const r = Math.max(1.6, ha);
  for (const p of around(R, x, z)) {
    if (!free(p[0], p[1], r) || !open(taken, p, r)) continue;
    const [a, b] = under(R, p[0], p[1], ha, hb);
    if (b - a > LEVEL) continue;
    return [p[0], R.heightAt(p[0], p[1]), p[1]];
  }
  return undefined;
}

function lying(R: RoofPlan, x: number, z: number, ha: number, hb: number): P3[] | undefined {
  const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): P3 => { const [u, v] = corner(R, x, z, i * ha, j * hb); return [u, R.heightAt(u, v), v]; });
  for (const [i, j] of [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const s = (i + 1) / 2, t = (j + 1) / 2, plane = (q[0][1] * (1 - s) + q[1][1] * s) * (1 - t) + (q[3][1] * (1 - s) + q[2][1] * s) * t;
    if (Math.abs(R.heightAt(...corner(R, x, z, i * ha, j * hb)) - plane) > 0.12) return undefined;
  }
  if (Math.abs(q[0][1] + q[2][1] - q[1][1] - q[3][1]) > 0.15) return undefined;
  return q.map(([u, h, v]): P3 => [u, h + 0.1, v]);
}

function layPanel(d: Detail, x: number, z: number, free: Free, taken: Taken): P3[] | undefined {
  const R = d.roof, ha = 1.5, hb = 0.9;
  for (const p of [[x, z] as XZ, ...around(R, x, z, 10)]) {
    if (!free(p[0], p[1], 1.8) || !open(taken, p, 1.4)) continue;
    const q = lying(R, p[0], p[1], ha, hb);
    if (q) return q;
  }
  return undefined;
}

interface Gen { m: MeshBuf; model: Model }
const sites = new WeakMap<Gen, { q: Mass; d: Detail; free: Free; taken: Taken }>();

export function plantOn(c: Gen, q: Mass, d: Detail, free: Free) {
  if (d.roof.shape === 'flat' || d.roof.skirt === 'all') sites.delete(c);
  else sites.set(c, { q, d, free, taken: [] });
}

export function onSlope(c: Gen, x: number, y: number, z: number, sx: number, sz: number, draw: (x: number, y: number, z: number) => void) {
  const S = sites.get(c);
  if (!S || !inMass(S.q, x, z)) return draw(x, y, z);
  const fixed = !!S.d.elements?.some((e) => e.kind.toLowerCase() === 'hvac' && Array.isArray(e.at) && Math.hypot(e.at[0] - x, e.at[1] - z) < 0.01);
  const at = seatUnit(c.m, S.d, x, y, z, sx, sz, fixed, S.free, S.taken);
  if (!at) return;
  S.taken.push([at[0], at[2], Math.max(1.6, sx / 2)]);
  draw(at[0], at[1], at[2]);
}

export function spareOnSlope(c: Gen, n: number, where: XZ | undefined, draw: (q: P3[]) => void) {
  const S = sites.get(c);
  if (!S) return false;
  const R = S.d.roof, [x, z] = where ?? obbPoint(R.box, 0, 0);
  if (where) { const [lo, hi] = under(R, x, z, 1.5, 0.9); if (hi - lo <= 0.4) return false; }
  else if (R.flat.length) return false;
  for (let i = 0; i < n; i++) {
    const q = layPanel(S.d, x, z, S.free, S.taken);
    if (!q) break;
    const cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][2] + q[2][2]) / 2;
    S.taken.push([cx, cz, 1.6]);
    draw(q);
  }
  return true;
}
