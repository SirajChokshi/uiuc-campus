import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Env } from '../../packs/encounters/common.ts';
import { destination, line, type Kerb } from '../../packs/encounters/layout.ts';
import type { Site } from '../../sites.ts';
import { onward } from '../stranded/onward.ts';
import { pullUp } from './fixes.ts';

const KINDS = /^(dorm|academic|university|library|stadium|arena|cultur|venue)/;

export function liftDrop(e: Env, k: Kerb): { to: Site; drop: XZ; out: XZ; len: number } | null {
  const g = e.sites.graph('legal'), [lo, hi] = e.big ? [280, 550] : [200, 450], cap = e.big ? 950 : 700;
  const out = onward(g, k.lane, k.yaw, cap + 100), tried = new Set<string>();
  let along: XZ[] | null = null;
  for (let i = 0; i < 12; i++) {
    if (i >= 3) along ??= (out?.between(lo, cap * 0.8) ?? []).map((q) => q.at).filter((q) => dist(q, k.lane) > lo * 0.8);
    if (along && !along.length) break;
    const to = along ? destination(e, along[Math.floor(e.rng() * along.length)], 1, 120, KINDS) : destination(e, k.walk, lo, hi, KINDS);
    if (!to) { if (i < 3) i = 2; continue; }
    if (tried.has(to.id)) continue;
    tried.add(to.id);
    const c = e.sites.curb(to.at, 120), far = c ? dist(k.lane, c.lane) : 0;
    if (!c || (along && far < lo * 0.7)) continue;
    const pts = e.route?.(k.lane, c.lane, 'drive');
    if (i < 2 && !pullUp(e.sites, pts ?? [], c.lane)) continue;
    const shown = pts && pts.length > 1 ? line(pts).length : 0, real = out ? out.length(c.lane) : shown || (g.route(k.lane, c.lane)?.length ?? Infinity);
    const len = Math.max(real, shown);
    if (len < (e.big && i < 2 ? 750 : cap) && len < far * 2.2 + 150) return { to, drop: c.lane, out: c.curb, len };
  }
  return null;
}
