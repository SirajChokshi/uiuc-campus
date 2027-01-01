import type * as THREE from 'three';
import { layoutFor } from '../../dooranim/layout.ts';
import { MARK, SLOTS } from '../../dooranim/mark.ts';
import { pace, type Steps } from '../../dooranim/steps.ts';
import { RIG } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import { restoreAhead } from '../../packed.ts';
import type { MirrorBox } from './code.ts';
import { Flanks } from './drive-lids/flanks.ts';

export const S = 19;
export interface Mesh { b: Float32Array; I: ArrayLike<number>; part: Part }

export const readable = (p: Part) => {
  const a = p.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined;
  return !!a?.data && a.data.stride === S && !!p.geo.index;
};
export function* unpack(parts: Part[]) { for (const p of parts) yield* restoreAhead((p.geo.attributes.position as THREE.InterleavedBufferAttribute).data); }
export const meshOf = (part: Part): Mesh => ({ b: (part.geo.attributes.position as THREE.InterleavedBufferAttribute).data.array as Float32Array, I: part.geo.index!.array, part });
export const still = (b: Float32Array, o: number) => b[o + 18] === RIG.fixed && b[o + 16] < MARK;

export function doorAt(b: Float32Array, o: number) {
  const code = b[o + 18], y = b[o + 16];
  if (code === RIG.fixed) return y >= MARK && y < MARK + 4 ? y - MARK : -1;
  if (code !== RIG.door || Math.abs(y) < 0.2) return -1;
  return b[o + 15] > 0 ? 1 : 0;
}

export interface Leaf { z0: number; z1: number }
export interface Survey { doors: (Leaf | null)[]; mirror: MirrorBox | null;   sides: [boolean, boolean] }

interface Box { n: number; glazed: boolean; z0: number; z1: number; y0: number; y1: number; hz: number }

function measure(boxes: Box[], b: Float32Array, glass: boolean, from: number, to: number) {
  for (let o = from; o < to; o += S) {
    if (b[o + 16] > -0.2 && b[o + 16] < 0.2) continue;
    const i = doorAt(b, o);
    if (i < 0) continue;
    const q = boxes[i], y = b[o + 1], z = b[o + 2];
    q.n++; q.hz = b[o + 17];
    if (glass) q.glazed = true;
    if (z < q.z0) q.z0 = z; if (z > q.z1) q.z1 = z; if (y < q.y0) q.y0 = y; if (y > q.y1) q.y1 = y;
  }
}

function paneOver(meshes: Mesh[], q: Box, side: number) {
  const za = q.z0 + 0.4, zb = q.z1 - 0.15, ya = q.y1 + 0.03, yb = q.y1 + 0.3;
  let area = 0;
  for (const { b, I, part } of meshes) {
    if (!part.glass) continue;
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
      if (b[A] * side < 0.4 || !still(b, A)) continue;
      const y = (b[A + 1] + b[B + 1] + b[C + 1]) / 3, z = (b[A + 2] + b[B + 2] + b[C + 2]) / 3;
      if (y > ya && y < yb && z > za && z < zb) area += Math.abs((b[B + 2] - b[A + 2]) * (b[C + 1] - b[A + 1]) - (b[C + 2] - b[A + 2]) * (b[B + 1] - b[A + 1])) / 2;
    }
  }
  return area > (zb - za) * (yb - ya) * 0.3;
}

const C = 0.04;

class Reach {
  readonly nz: number; readonly ny: number; readonly d: Float32Array;
  readonly z0: number; readonly y0: number; readonly side: number;
  constructor(side: number, z0: number, z1: number, y0: number, y1: number) {
    this.side = side; this.z0 = z0; this.y0 = y0;
    this.nz = Math.ceil((z1 - z0) / C); this.ny = Math.ceil((y1 - y0) / C);
    this.d = new Float32Array(this.nz * this.ny);
  }
  row(j: number, i0: number, i1: number) {
    const out: number[] = [];
    for (let i = Math.max(0, i0); i <= Math.min(this.nz - 1, i1); i++) if (this.d[j * this.nz + i] > 0) out.push(this.d[j * this.nz + i]);
    if (!out.length) return 0;
    out.sort((a, b) => a - b);
    return out[out.length >> 1];
  }
}

function mirrorIn(R: Reach, deep: boolean): (MirrorBox & { tip: number }) | null {
  const { nz, ny, d } = R;
  let best = -1, tip = 0;
  for (let k = 0; k < d.length; k++) if (d[k] > tip) { tip = d[k]; best = k; }
  if (best < 0) return null;
  const seen = new Uint8Array(d.length), stack = [best];
  let i0 = nz, i1 = -1, j0 = ny, j1 = -1, n = 0;
  seen[best] = 1;
  while (stack.length) {
    const k = stack.pop()!, i = k % nz, j = (k - i) / nz;
    n++; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    for (const [a, c] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      if (a < 0 || c < 0 || a >= nz || c >= ny) continue;
      const e = c * nz + a;
      if (!seen[e] && d[e] > tip - 0.07) { seen[e] = 1; stack.push(e); }
    }
  }
  if (n < 4 || (i1 - i0 + 1) * C > 0.4 || (j1 - j0 + 1) * C > 0.4) return null;
  const behind = (j: number) => Math.max(R.row(j, i1 + 5, i1 + 16), R.row(j, i0 - 12, i0 - 5));
  let flank = 0;
  for (let j = Math.max(0, j0 - 8); j <= j1; j++) flank = Math.max(flank, behind(j));
  let here = 0;
  for (let j = j0; j <= j1; j++) here = Math.max(here, behind(j));
  if (!flank || tip - flank < 0.05 || tip - here < 0.08) return null;
  const root = deep ? Math.max(here + 0.03, Math.min(flank, tip - 0.1)) : Math.max(flank + 0.015, here + 0.04);
  seen.fill(0); stack.push(best); seen[best] = 1;
  i0 = nz; i1 = -1; j0 = ny; j1 = -1;
  while (stack.length) {
    const k = stack.pop()!, i = k % nz, j = (k - i) / nz;
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    for (const [a, c] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      if (a < 0 || c < 0 || a >= nz || c >= ny) continue;
      const e = c * nz + a;
      if (!seen[e] && d[e] > root) { seen[e] = 1; stack.push(e); }
    }
  }
  if (i0 === 0 || j0 === 0 || i1 === nz - 1 || j1 === ny - 1) return null;
  const hz = ((i1 - i0 + 1) * C) / 2, hy = ((j1 - j0 + 1) * C) / 2;
  if (hz > 0.2 || hy > 0.2 || tip - root < 0.04) return null;
  return { root: Math.ceil(root * 100) / 100, y: R.y0 + (j0 * C) + hy, z: R.z0 + i0 * C + hz, hy: hy + 0.05, hz: hz + 0.05, tip };
}

function crowded(R: Reach, m: MirrorBox) {
  let stray = 0;
  for (let j = 0; j < R.ny; j++) for (let i = 0; i < R.nz; i++) {
    const z = R.z0 + (i + 0.5) * C - m.z, y = R.y0 + (j + 0.5) * C - m.y;
    if (R.d[j * R.nz + i] <= m.root) continue;
    const dz = Math.abs(z) - m.hz, dy = Math.abs(y) - m.hy;
    if (Math.max(dz, dy) > -0.02 && Math.max(dz, dy) < 0.06) stray++;
  }
  return stray > 0;
}

export function* survey(m: Model, parts: Part[], kind?: Parameters<typeof layoutFor>[1]): Steps<Survey> {
  const out: Survey = { doors: [null, null, null, null], mirror: null, sides: [false, false] };
  if (!parts.length || !parts.every(readable)) return out;
  yield* unpack(parts);
  const meshes = parts.map(meshOf), L = layoutFor(m, kind);
  if (L.own || L.bus) return out;

  const boxes: Box[] = SLOTS.map(() => ({ n: 0, glazed: false, z0: 9, z1: -9, y0: 9, y1: -9, hz: 0 }));
  for (const { b, part } of meshes) for (let o = 0, e; o < b.length; o = e) { e = Math.min(b.length, o + S * pace(20000)); measure(boxes, b, !!part.glass, o, e); yield; }
  for (const d of L.doors) {
    const i = SLOTS.indexOf(d.id), q = boxes[i];
    if (!q || d.slide || q.n < 12 || q.z1 - q.z0 < 0.5 || q.y1 - q.y0 < 0.4) continue;
    if (q.hz > (q.z0 + q.z1) / 2) continue;
    if (!q.glazed && !m.doorNotes?.whole && paneOver(meshes, q, d.side)) continue;
    out.doors[i] = { z0: q.z0, z1: q.z1 };
  }
  yield;

  const front = L.doors.find((d) => !d.row), s = m.spec, seat = m.seat;
  const zf = front ? front.z0 : seat[2] - 0.8;
  const found: ReturnType<typeof mirrorIn>[] = [], reaches: Reach[] = [];
  for (const side of [-1, 1]) reaches.push(new Reach(side, zf - 0.6, zf + 1.0, seat[1] + 0.1, Math.min(s.h, seat[1] + 1.2)));
  const [left, right] = reaches, F = new Flanks(left.nz, left.ny, C, left.z0, left.y0, s.w * 0.3, left.d, right.d);
  for (const q of meshes) for (let t = 0, e; t < q.I.length; t = e) { e = Math.min(q.I.length, t + 3 * pace(12000)); F.scan(q.b, q.I, !!q.part.glass, t, e); yield; }
  for (const R of reaches) found.push(mirrorIn(R, true) ?? mirrorIn(R, false));
  const [a, c] = found, one = a ?? c;
  if (one) {
    const both = !!a && !!c && Math.abs(a.z - c.z) < 0.1 && Math.abs(a.y - c.y) < 0.1;
    const box: MirrorBox = both
      ? { root: Math.max(a.root, c.root), y: (a.y + c.y) / 2, z: (a.z + c.z) / 2, hy: Math.max(a.hy, c.hy) + Math.abs(a.y - c.y) / 2, hz: Math.max(a.hz, c.hz) + Math.abs(a.z - c.z) / 2 }
      : { root: one.root, y: one.y, z: one.z, hy: one.hy, hz: one.hz };
    box.hy = Math.ceil(box.hy / 0.02) * 0.02; box.hz = Math.ceil(box.hz / 0.02) * 0.02;
    found.forEach((f, i) => { out.sides[i] = !!f && (both || f === one) && f.tip - box.root > 0.035 && !crowded(reaches[i], box); });
    if (out.sides[0] || out.sides[1]) out.mirror = box;
  }
  return out;
}
