import type { Baked } from '../anims.ts';
import { NB, mixRow, type Rig } from '../rig.ts';
import { CHEERS, WAVES } from './greets.ts';

const W = NB * 8;
const RATE = 20;

interface Own { start: number; frames: number; at: number; rows: number }
interface Kept { own: Own[]; data: Float32Array; lo: number; hi: number }
const kept = new WeakMap<Float32Array, Kept>();
const pair = new Float32Array(W * 2);

export function keepGreets(shared: Float32Array, clips: ReadonlyMap<string, Baked>, rig: Rig) {
  const list = [...WAVES, ...CHEERS].map((n) => clips.get(n)).filter((b): b is Baked => !!b);
  if (!list.length) { kept.delete(shared); return; }
  const own: Own[] = [];
  let total = 1;
  for (const b of list) { const rows = Math.round(b.clip.dur * RATE); own.push({ start: b.start, frames: b.frames, at: total - 1, rows }); total += rows + 1; }
  const data = new Float32Array(total * W);
  list.forEach((b, i) => {
    const o = own[i];
    for (let f = 0; f <= o.rows; f++) { rig.reset(); b.clip.pose(rig, f === o.rows ? 0 : f / o.rows); rig.fk(); rig.write(data, (o.at + f) * W); }
  });
  kept.set(shared, { own, data, lo: Math.min(...own.map((o) => o.start)), hi: Math.max(...own.map((o) => o.start + o.frames)) });
}

function find(K: Kept, row: number) {
  if (row < K.lo || row > K.hi) return undefined;
  for (const o of K.own) if (row >= o.start && row <= o.start + o.frames) return o;
  return undefined;
}

function fill(K: Kept, shared: Float32Array, row: number, i: number, exact: boolean) {
  const o = find(K, row);
  if (o) {
    const u = ((row - o.start) / o.frames) * o.rows, at = o.at + (exact ? u : Math.round(u));
    mixRow(K.data, at, at, 0, pair, i);
  } else {
    const at = exact ? row : Math.round(row);
    mixRow(shared, at, at, 0, pair, i);
  }
}

export function mixGreets(shared: Float32Array, a: number, b: number, k: number, out: Float32Array, row: number, exact = true) {
  const K = kept.get(shared);
  if (!K || (!find(K, a) && !find(K, b))) return false;
  if (!exact) { fill(K, shared, k > 0.5 ? b : a, 0, false); out.set(pair.subarray(0, W), row * W); return true; }
  fill(K, shared, a, 0, true);
  if (k > 0.001 && a !== b) { fill(K, shared, b, 1, true); mixRow(pair, 0, 1, k, out, row); }
  else out.set(pair.subarray(0, W), row * W);
  return true;
}
