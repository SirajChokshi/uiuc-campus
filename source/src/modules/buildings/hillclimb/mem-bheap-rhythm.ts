import { ROOFINGS, rhythmOf, type Rhythm } from '../realism/roofwork-relief.ts';
import type { Texels } from '../texels.ts';

export type Rhythms = { s: number; mark: number[]; r: Rhythm | null }[];

function mix(mark: number[], px: Uint8Array, at: number, n: number, mask: number) {
  const w = new Uint32Array(px.buffer, px.byteOffset + at, n);
  let a = mark[0], b = mark[1];
  for (let i = 0; i < n; i++) {
    const v = w[i] & mask;
    a = Math.imul(a ^ v, 0x01000193);
    b = (Math.imul(b, 31) + v) | 0;
  }
  mark[0] = a; mark[1] = b;
}

function markOf(t: Texels, s: number) {
  const n = t.N * t.N, at = Math.round(t.table[s * 4 + 2]) * n * 4, mark = [0x811c9dc5 | 0, 7];
  mix(mark, t.alb, at, n, 0x0000ff00);
  mix(mark, t.det, at, n, 0x0000ffff);
  return [...mark, t.N, t.table[s * 4], t.table[s * 4 + 1]];
}

const roofings = (t: Texels) => ROOFINGS.filter((s) => s * 4 + 3 < t.table.length);

export function readRhythms(t: Texels): Rhythms | undefined {
  try { return roofings(t).map((s) => ({ s, mark: markOf(t, s), r: rhythmOf(t, s) ?? null })); } catch { return undefined; }
}

const early = new WeakMap<Texels, Rhythms>();
export const keepRhythms = (t: Texels, r: Rhythms | undefined) => { if (r) early.set(t, r); };

export function settleRhythms(t: Texels, into: Map<number, Rhythm | null>) {
  const had = early.get(t);
  early.delete(t);
  for (const s of roofings(t)) {
    if (into.has(s)) continue;
    const e = had?.find((x) => x.s === s);
    const same = e && markOf(t, s).every((v, i) => Object.is(v, e.mark[i]));
    into.set(s, same ? e.r : rhythmOf(t, s) ?? null);
  }
}
