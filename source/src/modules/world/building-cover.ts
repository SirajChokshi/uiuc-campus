import type { Patch } from './grounds.ts';
import { APRON_WING, type LaidApron, type LaidCover } from '../../core/building-grounds.ts';
import { armS, hwAt, isShared, type Layout, type Street } from './layout.ts';
import { clamp, cleanRing } from './util.ts';

export function coverPatches(list: readonly LaidCover[] | undefined): Patch[] {
  return (list ?? []).map((c): Patch => {
    const lawn = c.surface === 'grass';
    return { id: c.id, polygon: [c.ring, ...c.holes].map(cleanRing), clear: !lawn, surface: c.surface || undefined, border: c.border, order: c.order, ...(c.finish ? { finish: c.finish } : {}) };
  });
}

export interface ApronMouth { st: Street; side: number; s: number;   back: number;   half: number; skew: number;   run: number }

export function cutAprons(L: Layout, list: readonly LaidApron[]): ApronMouth[] {
  const out: ApronMouth[] = [];
  for (const a of list) {
    const len = Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]), ux = (a.to[0] - a.from[0]) / len, uz = (a.to[1] - a.from[1]) / len;
    const hits = L.g.near(a.to[0], a.to[1], 6, (e) => e.cls === 'drive' && e.rank >= 3 && !e.hidden).filter((h) => Math.abs(h.dx * uz - h.dz * ux) > 0.6);
    if (!hits.length) continue;
    let st = L.streets[hits[0].e.i], { s, x, z, dx, dz } = hits[0];
    let side = (a.from[0] - x) * -dz + (a.from[1] - z) * dx > 0 ? 1 : 0, d = side ? 1 : -1;
    const square = Math.abs(dx * uz - dz * ux), hw = hwAt(st, s);
    const away = (a.from[0] - x) * -dz * d + (a.from[1] - z) * dx * d, run = away - hw;
    const cx = a.from[0] + (ux * run) / square, cz = a.from[1] + (uz * run) / square;
    s += (cx - x) * dx + (cz - z) * dz;
    const k = s < 0 ? 0 : s > st.e.line.len ? 1 : undefined;
    if (k !== undefined) {
      const next = st.end[k].next, over = k ? s - st.e.line.len : -s;
      if (next) { if (next.end === k) side = 1 - side; st = next.st; s = armS(next, over); }
      else s = clamp(s, 0, st.e.line.len);
      [x, z, dx, dz] = st.e.line.at(s); d = side ? 1 : -1;
    }
    if (!st.side[side].curb || st.prof || isShared(st, s, side) || run < 0.5) continue;
    const vn = Math.max(0.6, ux * dz * d - uz * dx * d), back = Math.min(7, a.half / vn), half = back + APRON_WING;
    const skew = clamp(-(ux * dx + uz * dz) / vn, -1.2, 1.2);
    const T = st.e.line.len;
    st.cuts.push({ s0: Math.max(0, s - half), s1: Math.min(T, s + half), side, depth: 1, apron: true });
    for (const e of [0, 1]) {
      const next = st.end[e].next, over = e ? s + half - T : half - s;
      if (!next || over <= 0) continue;
      const p = armS(next, 0), q = armS(next, Math.min(over, next.st.e.line.len)), sd = next.end === e ? 1 - side : side;
      next.st.cuts.push({ s0: Math.min(p, q), s1: Math.max(p, q), side: sd, depth: 1, apron: true });
    }
    out.push({ st, side, s, back, half, skew, run });
  }
  return out;
}
