
import type { Door, Model, Run } from '../model.ts';
import type { Balcony } from '../place.ts';
import type { PorchFit } from '../fixes/porch-fit.ts';

type Span = [number, number];

const SLAB = 0.1;
const GAP = 0.5;
const SIDE = 0.6;
const STEP = 0.16;
const ONE_STOREY = 3.6;

const seats = new WeakMap<Door, Span>();
export const seatedSpan = (o: Door): Span | undefined => seats.get(o);

const over = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);

function postsUnder(at: number[], a: number, b: number, r: number, doors: Door[]) {
  const lo = a + r + 0.1, hi = b - r - 0.1, last = at.length - 1;
  const clear = (o: Door) => o.w / 2 + r + 0.2, hit = (s: number) => doors.find((o) => Math.abs(o.s - s) < clear(o) - 1e-6);
  const out: number[] = [];
  at.forEach((s0, i) => {
    let s = Math.min(hi, Math.max(lo, s0));
    if ((i === 0 && s - lo < 0.8) || (i === last && hi - s < 0.8)) s = i === 0 ? lo : hi;
    const o = i > 0 && i < last ? hit(s) : undefined;
    if (o) {
      const t = [o.s - clear(o), o.s + clear(o)].sort((p, q) => Math.abs(p - s) - Math.abs(q - s)).find((t) => t > lo + 1 && t < hi - 1 && !hit(t));
      if (t === undefined) return;
      s = t;
    }
    if (i === last && out.length > 1 && s - out[out.length - 1] < 1) out.pop();
    if (!out.length || i === last || s - out[out.length - 1] >= 1) out.push(s);
  });
  return out;
}

export function seatBalcony(m: Model, o: Door, spanOf: (o: Door, r: Run) => Span, fitOf: (m: Model, o: Door, a: number, b: number) => PorchFit): boolean {
  if (Array.isArray(m.b.balconies) && !m.terraces?.length) seat(m, o, spanOf, fitOf);
  return !!o.fit?.deck;
}

function seat(m: Model, o: Door, spanOf: (o: Door, r: Run) => Span, fitOf: (m: Model, o: Door, a: number, b: number) => PorchFit) {
  const fixed = !!m.b.provenance?.overridden?.includes('entrances');
  const all = o.wall.fit?.balconies, K = o.cols;
  if (o.kind !== 'porch' || !all?.length || o.wall.arc || o.seat || o.shade || o.ramp || K?.arc || K?.pediment || (K && K.h > ONE_STOREY)) return;
  const r = o.wall.runs.find((q) => o.s >= q.s0 && o.s <= q.s1);
  if (!r) return;
  const [a, b] = spanOf(o, r), f = fitOf(m, o, a, b), top = f.ceiling + f.beam + Math.max(f.pitch, f.gable);
  const y0 = o.ground + o.rise;
  const hits = all.filter((k) => k.kind === 'balcony' && !k.access && !k.curved && k.depth >= 1 && over(a, b, k.s0, k.s1) > 0.2 && k.y > y0 + 1.2 && k.y - SLAB < top);
  if (!hits.length) return;
  const low = Math.min(...hits.map((k) => k.y)), row = hits.filter((k) => k.y < low + 0.1);
  if (row.length > 1) return;
  const k: Balcony = row[0], ceiling = k.y - SLAB, cover = over(a, b, k.s0, k.s1), left = o.s - o.w / 2, right = o.s + o.w / 2;
  const beside = m.doors!.filter((q) => q.wall === o.wall);
  if (beside.some((q) => q !== o && (q.kind === 'porch' || q.kind === 'portico'))) return;

  if (cover < 0.6 * Math.min(b - a, k.s1 - k.s0)) {
    const span: Span = k.s0 > o.s ? [a, k.s0 - GAP] : [k.s1 + GAP, b];
    if (left - span[0] < SIDE || span[1] - right < SIDE) return;
    seats.set(o, span);
    if (K) { const n = Math.min(K.at.length, Math.ceil((span[1] - span[0]) / 2.4) + 1); K.at = postsUnder(Array.from({ length: n }, (_, i) => span[0] + ((span[1] - span[0]) * i) / Math.max(1, n - 1)), span[0], span[1], K.r, beside); }
    return;
  }

  if (o.s < k.s0 || o.s > k.s1) return;
  const span: Span = [Math.max(r.s0, Math.min(k.s0, left - SIDE)), Math.min(r.s1, Math.max(k.s1, right + SIDE))];
  const depth = Math.max(1.4, k.depth);
  if (span[1] - span[0] < o.w + 1) return;

  let rise = o.rise, h = o.h;
  const lack = () => o.ground + rise + h + 0.12 - ceiling;
  if (!fixed) {
    const floor = Math.max(0, m.base - o.ground);
    while (lack() > 0 && rise - STEP >= floor - 1e-6) rise = Math.max(0, rise - STEP);
    if (lack() > 0) h = Math.max(Math.min(h, 2.03), h - lack());
  }
  if (ceiling - o.ground - rise < 2.1 || lack() > 0.1) return;
  o.rise = rise; o.h = h;
  const y = o.ground + rise;

  for (const q of all) if (q.kind === 'balcony' && !q.access && !q.curved && q.y >= k.y && Math.abs(q.s0 - k.s0) < 0.05 && Math.abs(q.s1 - k.s1) < 0.05) { q.s0 = span[0]; q.s1 = span[1]; q.depth = depth; }
  const lid = o.wall.fit!.shades.find((q) => !!K && !q.curved && q.kind === 'canopy' && q.posts.length >= 2 && q.y > ceiling + 1.8 && q.y < ceiling + 5 && over(span[0], span[1], q.s0, q.s1) > 0.8 * (span[1] - span[0]) && Math.abs(q.depth - depth) < 0.6);
  seats.set(o, span);
  o.depth = depth; o.span = span[1] - span[0];
  o.fit = { ceiling, beam: 0, pitch: 0, gable: 0, deck: true };
  if (!K) return;
  K.y0 = y; K.h = ceiling - y;
  if (lid) {
    const t = lid.depth > 4 ? 0.22 : 0.12;
    K.at = [...lid.posts]; K.out = lid.depth - t - 0.15; K.r = Math.min(K.r, t * 0.8); K.order = 'square';
  } else { K.at = postsUnder(K.at, span[0], span[1], K.r, beside); K.out = depth - K.r - 0.1; }
}
