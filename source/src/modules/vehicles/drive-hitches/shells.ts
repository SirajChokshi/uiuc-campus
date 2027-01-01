
import type { InterleavedBufferAttribute } from 'three';
import { pace, type Steps } from '../dooranim/steps.ts';
import { FINISH, FINISH_STEP } from '../finish.ts';
import { RIG } from '../mesh.ts';
import type { Part } from '../model.ts';
import { restoreAhead } from '../packed.ts';
import { bufOf, idxOf, leafAt, S } from '../wreck/debris/cut.ts';
import type { Island } from '../wreck/heavy/islands.ts';

type Index = Uint16Array | Uint32Array;
const FIXED: number = RIG.fixed, DOOR: number = RIG.door, LAMP: number = FINISH.lamp;

function weld(b: Float32Array, up: Int32Array, table: Int32Array, key: Int32Array, from: number, to: number) {
  const mask = table.length - 1;
  for (let i = from; i < to; i++) {
    const o = i * S, x = Math.round(b[o] * 500), y = Math.round(b[o + 1] * 500), z = Math.round(b[o + 2] * 500);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791));
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const j = table[h] - 1;
      if (j < 0) { table[h] = i + 1; up[i] = i; key[i * 3] = x; key[i * 3 + 1] = y; key[i * 3 + 2] = z; break; }
      const k = j * 3;
      if (key[k] === x && key[k + 1] === y && key[k + 2] === z && b[j * S + 18] === b[o + 18]) { up[i] = j; break; }
      h = (h + 1) & mask;
    }
  }
}

function root(up: Int32Array, i: number) {
  while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; }
  return i;
}
function link(up: Int32Array, I: Index, from: number, to: number) {
  for (let t = from; t < to; t += 3) {
    const a = root(up, I[t]);
    up[root(up, I[t + 1])] = a; up[root(up, I[t + 2])] = a;
  }
}

interface Tally { n: number; box: Float32Array; first: Int32Array; lamp: Uint8Array }

function gather(b: Float32Array, I: Index, up: Int32Array, id: Int32Array, of: Int32Array, T: Tally, glass: boolean, from: number, to: number) {
  let box = T.box, first = T.first, lamp = T.lamp;
  for (let t = from; t < to; t += 3) {
    const i = I[t], A = i * S, code = b[A + 18];
    if (code !== FIXED && code !== DOOR) { of[t / 3] = -1; continue; }
    let r = i;
    while (up[r] !== r) r = up[r];
    up[i] = r;
    let k = id[r];
    if (k < 0) {
      k = id[r] = T.n++;
      if (k === first.length) {
        const nb = new Float32Array(box.length * 2), nf = new Int32Array(k * 2), nl = new Uint8Array(k * 2);
        nb.set(box); nf.set(first); nl.set(lamp);
        T.box = box = nb; T.first = first = nf; T.lamp = lamp = nl;
      }
      first[k] = A;
      const o = k * 6;
      box[o] = box[o + 3] = b[A]; box[o + 1] = box[o + 4] = b[A + 1]; box[o + 2] = box[o + 5] = b[A + 2];
    }
    of[t / 3] = k;
    if (!glass && lamp[k] === 0) {
      const w = b[A + 12];
      if (w !== 0) { const f = Math.floor((w + 0.5) / FINISH_STEP); if (f === LAMP || w - f * FINISH_STEP > 0.5) lamp[k] = 1; }
    }
    const o = k * 6;
    let x0 = box[o], y0 = box[o + 1], z0 = box[o + 2], x1 = box[o + 3], y1 = box[o + 4], z1 = box[o + 5];
    for (let v = 0; v < 3; v++) {
      const p = I[t + v] * S, x = b[p], y = b[p + 1], z = b[p + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    box[o] = x0; box[o + 1] = y0; box[o + 2] = z0; box[o + 3] = x1; box[o + 4] = y1; box[o + 5] = z1;
  }
}

function list(of: Int32Array, lists: number[][], from: number, to: number) {
  for (let q = from; q < to; q++) { const k = of[q]; if (k >= 0) lists[k].push(q * 3); }
}

export function* shellsOf(parts: Part[]): Steps<Island[]> {
  const out: Island[] = [];
  for (let k = 0; k < parts.length; k++) {
    const g = parts[k].geo, glass = !!parts[k].glass;
    yield* restoreAhead((g.attributes.position as InterleavedBufferAttribute).data);
    const b = bufOf(g), I = idxOf(g), n = b.length / S, tris = Math.ceil(I.length / 3);
    let cap = 64;
    while (cap < n * 2) cap *= 2;
    const up = new Int32Array(n), table = new Int32Array(cap), key = new Int32Array(n * 3);
    for (let i = 0, e; i < n; i = e) { e = Math.min(n, i + pace(4000)); weld(b, up, table, key, i, e); yield; }
    for (let t = 0, e; t < I.length; t = e) { e = Math.min(I.length, t + 3 * pace(8000)); link(up, I, t, e); yield; }
    const id = new Int32Array(n).fill(-1), of = new Int32Array(tris);
    const T: Tally = { n: 0, box: new Float32Array(6 * 128), first: new Int32Array(128), lamp: new Uint8Array(128) };
    for (let t = 0, e; t < I.length; t = e) { e = Math.min(I.length, t + 3 * pace(5000)); gather(b, I, up, id, of, T, glass, t, e); yield; }
    const { n: m, box, first, lamp } = T;
    const lists: number[][] = [];
    for (let s = 0; s < m; s++) {
      const o = s * 6, l: number[] = [];
      lists.push(l);
      out.push({ lo: [box[o], box[o + 1], box[o + 2]], hi: [box[o + 3], box[o + 4], box[o + 5]], part: k, tris: l, leaf: leafAt(b, first[s]), glass, lamp: lamp[s] === 1, taken: false });
    }
    for (let q = 0, e; q < tris; q = e) { e = Math.min(tris, q + pace(12000)); list(of, lists, q, e); yield; }
  }
  return out;
}

export function areaOf(parts: Part[], s: Island) {
  const g = parts[s.part].geo, b = bufOf(g), I = idxOf(g);
  let area = 0;
  for (let i = 0; i < s.tris.length; i++) {
    const t = s.tris[i], A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
    const ax = b[B] - b[A], ay = b[B + 1] - b[A + 1], az = b[B + 2] - b[A + 2], bx = b[C] - b[A], by = b[C + 1] - b[A + 1], bz = b[C + 2] - b[A + 2];
    area += 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  }
  return area;
}

export function standOut(parts: Part[], s: Island, d: { y0: number; y1: number; z0: number; z1: number }, x: number) {
  const g = parts[s.part].geo, b = bufOf(g), I = idxOf(g), T = s.tris;
  const y0 = d.y0 - 0.01, y1 = d.y1 + 0.01, z0 = d.z0 - 0.01, z1 = d.z1 + 0.01;
  for (let q = 0; q < T.length; q++) {
    const t = T[q];
    for (let v = 0; v < 3; v++) {
      const o = I[t + v] * S, out = Math.abs(b[o]) + 0.015;
      if (out <= x) continue;
      const y = b[o + 1], z = b[o + 2];
      if (y > y0 && y < y1 && z > z0 && z < z1) x = Math.max(x, out);
    }
  }
  return x;
}
