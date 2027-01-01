import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';
import type { Env } from '../../../packs/encounters/common.ts';
import { plans } from '../../../play-popin/pursuit/drive/plan.ts';
import { forkOn, onVia } from '../ambush.ts';
import { cutoffFrom, launchAhead, scale, type Chart, type Cutoff, type Launch } from '../routes.ts';
import { FALLBACK, type Loot } from './loot.ts';

const ODD = /jewish|christian|hillel|chabad|lutheran|methodist|baptist|presbyterian|wesley|islamic|muslim|ministr|parish|worship|faith|spiritual|press box|concession|connector|food service|FSI|newman|catholic|church|chapel|temple|school|child|hospital|clinic|medical|police|veteran|counsel|pavilion|annex|fire|facility$|storage/i;
const tidy = (n: string) => n.length < 40 && !ODD.test(n) && !UNSUITABLE.test(n) && !SOLEMN.test(n);
const fits = (v: Loot, n: string) => v.haunts.test(n) && tidy(n);

function near(e: Env, v: Loot, at: XZ, min: number, max: number): string | null {
  const known = e.sites.landmarks.filter((s) => { const d = dist(s.at, at); return s.known && d >= min && d < max && fits(v, s.name); }).sort((p, q) => dist(p.at, at) - dist(q.at, at))[0];
  if (known) return known.name;
  const own = e.sites.buildingsAround(at, min, max, v.kinds, 4, (b) => !!b.name && (v.kinds.source === '^academic' ? fits(v, b.name) : tidy(b.name)))[0];
  return own?.name ?? e.sites.buildingsAround(at, min, max, /./, 4, (b) => !!b.name && fits(v, b.name))[0]?.name ?? null;
}

export const suits = (e: Env, v: Loot) => !e.big || near(e, v, e.at, 200, 550) !== null;

export function haunt(e: Env, v: Loot, cut: Cutoff): string | null {
  if (fits(v, cut.goal.name)) return cut.goal.name;
  return near(e, v, cut.goal.at, 0, e.big ? 280 : 180);
}

export function planGetaway(e: Env, v: Loot): { from: Launch; cut: Cutoff } | null {
  const from = launchAhead(e, 70, 120, true);
  if (!from) return null;
  const [lo, hi] = v.span;
  let cut = cutoffFrom(e, from, lo, hi, v.kinds) ?? cutoffFrom(e, from);
  if (!cut) return null;
  let name = haunt(e, v, cut);
  if (!name && e.big) {
    const other = cutoffFrom(e, from, lo, hi), alt = other && haunt(e, v, other);
    if (other && alt) { cut = other; name = alt; }
  }
  return { from, cut: name ? { ...cut, goal: { ...cut.goal, name } } : cut };
}

export const forkOf = (cut: Cutoff) => forkOn(cut.mine, cut.theirs, cut.s * 0.5);

export const onShortcut = (cut: Cutoff, me: XZ, fork: number) => onVia(cut.mine, cut.theirs, cut.s * 0.5, fork, me);

export function moreRoad(c: Chart, e: Pick<Env, 'big'>, path: Path, s: number, from: XZ, rng: () => number, room = FALLBACK): Path | null {
  const need = room * scale(e), left = path.length - s;
  if (left >= need) return null;
  c.adopt(path);
  const sp = plans.get(path)?.spans;
  if (!sp) return null;
  const k = sp.findIndex((x) => s <= x.s1);
  if (k < 0) return null;
  const head = sp.slice(k).map((x) => x.leg), last = sp[sp.length - 1], l = c.net.legs[last.leg];
  const m = Math.min(l.len, last.from + last.s1 - last.s0), used = new Set(head.map((i) => c.net.legs[i].pair));
  const q = c.net.at(l, m);
  const f = c.plan.escape({ p: [q.x, q.z], yaw: Math.atan2(-q.dx, -q.dz), from, style: 'direct', len: need - left + 80, rng, start: { leg: l.id, s: m, d: 0, ...q }, recent: used });
  if (!f || f.legs[0] !== l.id) return null;
  const out = c.plan.path({ legs: [...head, ...f.legs.slice(1)], a: Math.min(c.net.legs[head[0]].len, sp[k].from + Math.max(0, s - sp[k].s0)), b: f.b, cost: 0 }, 'direct');
  return out.length > left + 60 ? out : null;
}

export function onTail(cut: Cutoff, me: XZ, gap: number) {
  if (gap > 300) return false;
  const theirs = cut.theirs.project(me);
  if (theirs.d > 12 || theirs.s < 50) return false;
  return cut.mine.project(me).d > 35;
}
