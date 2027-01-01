import type { XZ } from '../../../core/data.ts';
import type { Look } from '../fuel/look.ts';
import type { Station } from '../fuel/plan.ts';
import { clamp, cleanRing, dist, inRing, segDist } from '../util.ts';

export const LETTERING = {
  cap: 0.7, disc: 1.18,
  word: 4.75, gap: 0.26,
  margin: 0.32,
};
export const letteringWidth = (depth: number) => depth * (LETTERING.cap * LETTERING.word + LETTERING.gap + LETTERING.disc);

const SURVEYED: Record<string, { canopy: string; at: XZ[] }> = {
  'circle-k-2': { canopy: 'osm:way/234065277', at: [[-1001.4, -275], [-1005, -278.8]] },
  'circle-k-3': { canopy: 'osm:way/898176306', at: [[-1448.6, 613.5]] },
  'circle-k-5': { canopy: 'osm:way/620401497', at: [[690.2, -363.5], [695.5, -359.3]] },
};

const INSET = 0.7, STUB = 0.3, SMALLEST = 0.7;

type Sign = Station['signs'][number];
interface Side { a: XZ; b: XZ; len: number; t: XZ; n: XZ }

function sidesOf(roof: XZ[]): Side[] {
  const r = cleanRing(roof), keep = r.filter((p, i) => segDist(p[0], p[1], r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]) > 0.05);
  const ring = keep.length >= 3 ? keep : r;
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], len = dist(a, b) || 1e-9, t: XZ = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const s = inRing(ring, (a[0] + b[0]) / 2 - t[1] * 0.2, (a[1] + b[1]) / 2 + t[0] * 0.2) ? -1 : 1;
    return { a, b, len, t, n: [-t[1] * s, t[0] * s] as XZ };
  });
}

export const lettered = (s: Pick<Station, 'signs'>) => s.signs.some((q) => q.lettered);

export function letterSigns(signs: Sign[], o: { id: string; canopy?: string; look: Look; roof: XZ[]; depth: number; toward: XZ; shut: (p: XZ) => boolean }): Sign[] {
  if (!o.canopy || o.look.brand !== 'Circle K' || o.look.ring !== 'K') return signs;
  const sides = sidesOf(o.roof), full = letteringWidth(o.depth), margin = LETTERING.margin * o.depth;
  const sideAt = (p: XZ, reach: number) => {
    let best: Side | undefined, d = reach;
    for (const e of sides) { const g = segDist(p[0], p[1], e.a, e.b); if (g < d) { d = g; best = e; } }
    return best;
  };
  const chosen = new Set<Side>(), fixed = new Map<Side, XZ>(), known = SURVEYED[o.id];
  for (const q of signs) { const e = sideAt(q.at, 0.5); if (e) chosen.add(e); }
  if (known?.canopy === o.canopy) for (const p of known.at) { const e = sideAt(p, 2); if (e && chosen.has(e)) fixed.set(e, p); }
  const toward = [...fixed.values()][0] ?? o.toward;

  const out: Sign[] = [];
  for (const e of chosen) {
    const w = Math.min(full, e.len - 2 * INSET);
    if (w < full * SMALLEST) continue;
    const on = (u: number, off = 0): XZ => [e.a[0] + e.t[0] * u + e.n[0] * off, e.a[1] + e.t[1] * u + e.n[1] * off];
    const lo = INSET + w / 2, hi = e.len - lo, wish = fixed.get(e);
    const nearA = dist(e.a, toward) <= dist(e.b, toward), ends = nearA ? [lo, hi] : [hi, lo];
    const tries = wish ? [clamp((wish[0] - e.a[0]) * e.t[0] + (wish[1] - e.a[1]) * e.t[1], lo, hi)] : [...ends, e.len / 2];
    const u = tries.find((c) => wish || [-0.5, 0, 0.5].every((k) => !o.shut(on(c + k * w, 1))));
    if (u === undefined) continue;
    let g0 = u - w / 2 - margin, g1 = u + w / 2 + margin;
    if (g0 < STUB) g0 = 0;
    if (e.len - g1 < STUB) g1 = e.len;
    out.push({ at: on(u), w, lettered: { facing: e.n, bare: [on(g0), on(g1)] } });
  }
  return out.length ? out : signs;
}
