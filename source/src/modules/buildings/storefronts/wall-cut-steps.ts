import type { Clipped, InsetCut } from '../../../core/insets.ts';
import { clipInPieces } from '../lead-facades/pieces.ts';
import { cutsFor, WallCut } from './wall-cut.ts';

type Spans = readonly (readonly [string, number, number])[];
const STEP = 24_000;

export function* clipSpanSteps(cuts: readonly InsetCut[], f: Float32Array, idx: Uint32Array, spans: Spans): Generator<void, { c: Clipped; idx: Uint32Array } | null> {
  if (!cuts.some((c) => c instanceof WallCut && spans.some(([id]) => c.building !== id))) return yield* clipInPieces(cuts, f, idx, spans.map(([, a, b]) => [a, b] as const));
  const base = Math.floor(f.length / 10), out: Clipped = { idx: [], base, adds: [], runs: [], ranges: [] }, parts: Uint32Array[] = [];
  let hit = false, n = 0, done = 0;
  for (const [id, a, b] of spans) {
    if (done >= STEP) { done = 0; yield; }
    done += b - a;
    const mine = cutsFor(cuts as InsetCut[], id);
    const r = mine.length ? yield* clipInPieces(mine, f, idx, [[a, b]]) : null;
    const part = r ? r.idx : idx.subarray(a, a + Math.max(0, Math.floor((b - a) / 3)) * 3);
    if (r) {
      hit = true;
      const shift = out.adds.length / 5;
      if (shift) for (let i = 0; i < part.length; i++) if (part[i] >= base) part[i] += shift;
      for (const v of r.c.adds) out.adds.push(v);
      for (const run of r.c.runs) out.runs.push({ cut: run.cut, start: n + run.start, end: n + run.end });
    }
    parts.push(part);
    out.ranges.push([n, n + part.length]);
    n += part.length;
  }
  if (!hit) return null;
  const all = new Uint32Array(n);
  parts.forEach((p, i) => all.set(p, out.ranges[i][0]));
  return { c: out, idx: all };
}
