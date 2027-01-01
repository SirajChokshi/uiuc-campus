
import type { Doorway } from './walkin-api.ts';
import { SILL } from './walkin-dh.ts';
import { floorUnder, type Rise } from './walkin-dh-open.ts';
import { stretch, treadAt } from './walkin-dh-open-foot.ts';
import { lapsedAt } from './walkin-dh-seat-state.ts';
import type { Fitted } from './walkin-portal-fit.ts';
import { HUNG, Picture, median, paint, type Soup } from './walkin-portal-scan.ts';
import { restNames } from './walkin-rest-authored.ts';

const GAP = 0.06, MOST = 0.55;
const OVER = 0.004;

export const cleanAt = (d: Pick<Doorway, 'spec' | 'exit'>) => !!d.spec && !!d.exit && restNames(d.spec.id, d.exit.id) && !lapsedAt(d.spec, d.exit.id);

const floorOf = (F: Fitted, R: Rise | null) => (R?.risers.length ? floorUnder(R, F.inner) : F.way.y0);

export function reachOut(F: Fitted, out: Soup, R: Rise | null): boolean {
  const D = F.door;
  if (!F.seen || !F.leaved || !out.n || D.front - D.back > 0.01 || F.foot !== undefined) return false;
  const y = floorOf(F, R), w = D.s1 - D.s0;
  const p = paint(new Picture(D.s0 + w * 0.2, D.s1 - w * 0.2, y + 0.5, y + 1.7, 0.05), out, 1, F.inner - 1.2, F.inner + 1, (k) => k !== HUNG);
  const seen = Array.from(p.d).filter((v) => v === v);
  if (seen.length < p.d.length * 0.5) return false;
  const face = median(seen), gap = face - D.back;
  if (gap < GAP || gap > MOST) return false;
  D.cut = Math.max(0.06, D.front + D.cut - face);
  D.front = face;
  if (!R?.risers.length) F.meet = F.way.y0;
  return true;
}

export function footOn(F: Fitted, out: Soup, R: Rise | null) {
  const D = F.door;
  if (!F.seen || !out.n || F.foot !== undefined) return;
  const y = floorOf(F, R), mid = (D.s0 + D.s1) / 2, q = (D.s1 - D.s0) * 0.3;
  const read = [-q, 0, q].map((o) => treadAt(out, D.front + Math.max(0.15, Math.min(D.cut, 0.45)), mid + o, y - SILL, y + SILL)).filter((v) => v === v);
  if (read.length < 2) return;
  const top = median(read), y0 = Math.max(y, top) + OVER;
  if (y0 <= D.y0 || y0 > D.y1 - 1.5) return;
  if (D.mask) D.mask = stretch(D.mask, D, y0);
  D.y0 = y0;
}
