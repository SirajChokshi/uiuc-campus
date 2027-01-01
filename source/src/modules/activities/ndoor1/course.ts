import type { Building, XZ } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import { GOLD } from '../missions/career.ts';
import { describeSpot, tidy, type Gazetteer } from '../packs/explore/gazetteer.ts';
import { along, bearing, gap, nearestOnRing, orientScore, turn } from '../packs/explore/rules.ts';

export interface Leg {
  at: XZ; from: XZ; len: number; where: string; code: number;
  zone: XZ; r: number;
  mark?: Building;
  decoy?: { at: XZ; code: number };
}

const SLACK = 6;

function markOf(G: Gazetteer, p: XZ, where: string) {
  let best: Building | undefined, d = 45;
  for (const b of G.sites.geo.buildingsNear(p[0], p[1], 45)) {
    if (!b.name || !where.endsWith(tidy(b.name))) continue;
    const e = nearestOnRing(b.polygon[0], p).d;
    if (e < d) { d = e; best = b; }
  }
  return best;
}

const placeOf = (where: string) => where.replace(/^.*? of /, '');

export function layLegs(G: Gazetteer, start: XZ, rng: () => number): Leg[] {
  const S = G.sites, reach = S.graph('walk').reachFrom(start, 800);
  const stages = S.buildings.filter((b) => b.landmark).map((b) => boundsOf(b.polygon[0]));
  const staged = ([x, z]: XZ) => stages.some((b) => x > b.minX - 8 && x < b.maxX + 8 && z > b.minZ - 8 && z < b.maxZ + 8);
  const open = (p: XZ) => G.free(p, 2.5) && !G.awkward(p) && !staged(p) && G.reachable(p) && reach(p) < 750;
  const fair = (p: XZ) => !S.blocked(p, 4) && S.fenceNear(p, 6) >= 6 && !S.geo.roadsNear(p[0], p[1], 15, (q) => !!q.layer || !!q.bridge).length;
  const codes = new Set<number>(), code = () => { let c: number; do c = 31 + Math.floor(rng() * 160); while (codes.has(c)); codes.add(c); return c; };
  const out: Leg[] = [];
  let cur = start, heading = rng() * 360;
  const want = 5;
  for (let i = 0; i < want; i++) {
    let best: { at: XZ; where: string; s: number } | undefined;
    for (let k = 0; k < 90; k++) {
      if (k > 30 && best) break;
      const len = i === 0 ? 65 + rng() * 30 : 80 + rng() * 45;
      const aim = i === 0 || k > 30 ? rng() * 360 : i >= 3 ? bearing(cur, start) + (rng() - 0.5) * 120 : heading + 60 + (rng() - 0.5) * 140;
      const at = along(cur, aim, len);
      if (out.some((o) => gap(o.at, at) < 60) || (i < 4 && gap(at, start) < 55) || gap(at, start) > 260) continue;
      const swing = i ? Math.abs(turn(heading, bearing(cur, at))) : 60;
      if ((k <= 30 && (swing < 30 || swing > 140)) || !open(at) || (k < 60 && !fair(at))) continue;
      const where = describeSpot(S, at);
      if (!where || out.some((o) => o.where === where)) continue;
      const clear = G.walkable(cur, at), place = placeOf(where);
      const s = (clear ? (i === 0 ? 3 : 0.6) : 0) + (/ side of| corner of/.test(where) ? 1 : 0) - (out.some((o) => placeOf(o.where) === place) ? 3 : 0) + rng();
      if (!best || s > best.s) best = { at, where, s };
    }
    if (!best) break;
    const { at, where } = best, r = i === 0 ? 16 : 22;
    let zone = at, decoy: Leg['decoy'];
    if (i > 0) for (let k = 0; k < 24 && !decoy; k++) {
      const q = along(at, rng() * 360, 14 + rng() * 10);
      if (open(q) && G.walkable(at, q) && out.every((o) => gap(o.at, q) > 30) && gap(q, cur) > 40) decoy = { at: q, code: code() };
    }
    if (decoy) zone = along([(at[0] + decoy.at[0]) / 2, (at[1] + decoy.at[1]) / 2], rng() * 360, rng() * 4);
    else for (let k = 0; k < 8; k++) { const q = along(at, rng() * 360, r * (0.25 + rng() * 0.25)); if (G.walkable(at, q) && !S.blocked(q)) { zone = q; break; } }
    out.push({ at, from: cur, len: gap(cur, at), where, code: code(), zone, r, mark: markOf(G, at, where), decoy });
    heading = bearing(cur, at); cur = at;
  }
  return out;
}

export function guide(leg: Pick<Leg, 'zone' | 'r'>, me: XZ, wasIn: boolean): { inside: boolean; deg?: number; left: number } {
  const d = gap(me, leg.zone), inside = d < leg.r + (wasIn ? SLACK : 0);
  return inside ? { inside, left: 0 } : { inside, deg: bearing(me, leg.zone), left: Math.max(0, d - leg.r) };
}

export const legPar = (len: number) => (len * 1.25) / 6 + 6;
export function timing(legs: readonly Pick<Leg, 'len'>[]) {
  const par = legs.reduce((t, l) => t + legPar(l.len), 0), limit = Math.ceil(par * 2.6 + 20);
  return { par, limit };
}
export function goldTime(par: number, limit: number, strays = 0, helped = 0) {
  if (orientScore(0, par, limit, strays, helped) < GOLD) return 0;
  let lo = par, hi = limit;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (orientScore(m, par, limit, strays, helped) >= GOLD) lo = m; else hi = m; }
  return lo;
}
export const lead = (share: number, elapsed: number, gold: number) => share * gold - elapsed;
