import { panesNear } from '../fixes/clearance.ts';
import { at, type MeshBuf, type P3 } from '../mesh.ts';
import type { Door, Model } from '../model.ts';
import type { Edge } from '../poly.ts';



interface Rect { s0: number; s1: number; y0: number; y1: number }

const SIDE = 0.6;
const UNDER = 0.2;
const LEAST = 0.5;

export function rodSeats(model: Model, o: Door, half: number, top: number, anchor: number, d: number): { half: number; y: number } | undefined {
  const panes = panesNear(model, o, { s0: o.s - half - SIDE, s1: o.s + half + SIDE, y0: top, y1: anchor });
  const blocks: Rect[] = panes.map((p) => ({ s0: p.s0 - SIDE, s1: p.s1 + SIDE, y0: p.y0 - p.lip - UNDER, y1: p.y1 + 0.3 }));
  for (const b of o.wall.fit?.balconies ?? []) blocks.push({ s0: b.s0 - 0.2, s1: b.s1 + 0.2, y0: b.y - b.thick - 0.1, y1: b.y + b.h });
  for (const b of o.wall.fit?.bows ?? []) blocks.push({ s0: b.s0 - 0.2, s1: b.s1 + 0.2, y0: b.y0 - 0.1, y1: b.y1 });
  const hits = (s: number, y: number) => blocks.some((b) => s > b.s0 && s < b.s1 && b.y0 < y && b.y1 > top);
  const free = (k: number, y: number) => !hits(o.s - k, y) && !hits(o.s + k, y);
  if (free(half, anchor)) return { half, y: anchor };

  let best: { half: number; y: number } | undefined, cost = Infinity;
  const offer = (k: number, y: number) => {
    if (k > half + 1e-6 || k < Math.max(0.45, half * 0.5) || y > anchor + 1e-6 || y - top < Math.max(LEAST, d * 0.3)) return;
    const price = (half - k) * 1.5 + (anchor - y);
    if (price < cost && free(k, y)) { best = { half: k, y }; cost = price; }
  };
  const halves = [half, ...blocks.map((b) => (b.s0 > o.s ? b.s0 - o.s : o.s - b.s1) - 0.01)];
  const heights = [anchor, ...blocks.map((b) => b.y0 - 0.01)];
  for (const k of halves) for (const y of heights) offer(k, y);
  return best;
}

export function holdRods(m: MeshBuf, model: Model, o: Door, e: Edge, d: number): () => void {
  const rods: [P3, P3, number][] = [], own = Object.prototype.hasOwnProperty.call(m, 'beam'), beam = m.beam;
  m.beam = (a, b, w) => { rods.push([a, b, w]); };
  return () => {
    if (own) m.beam = beam; else delete (m as Partial<MeshBuf>).beam;
    if (!rods.length) return;
    const [a, b, w] = rods[0], along = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;
    const half = Math.abs(along(a) - o.s), seat = rodSeats(model, o, half, a[1], b[1], d);
    if (!seat) return;
    if (seat.half === half && seat.y === b[1]) { for (const r of rods) m.beam(...r); return; }
    for (const s of [o.s - seat.half, o.s + seat.half]) m.beam(at(e, s, a[1], d - 0.2), at(e, s, seat.y, 0), w);
  };
}
