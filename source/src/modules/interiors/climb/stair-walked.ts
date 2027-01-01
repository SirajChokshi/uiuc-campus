import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { edgeDist, inPoly } from '../geom.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import type { PLink, Plan } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';
import { shapedOf } from '../sc-fill/shape.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { fillAhead, fillLanding } from '../sc-fill/travel.ts';
import { fitNow, fittedOf, sparedBeside } from './beside-plan.ts';
import { coredOf, coreStand } from './staircore-plan.ts';
import { coresOf, doorShut } from './staircore-spec.ts';
import { through } from './walkstair-doors.ts';
import { laidOn, meets, standOf, wellFor } from './walkstair-plan.ts';
import { walkOf, walksOf } from './walkstair-spec.ts';
import { refusal } from './walkstair-why.ts';

interface Hosted { spec: HeroSpec; broken: boolean }

export function walkedLevels(spec: HeroSpec, from: number): Set<number> {
  const edges: [number, number][] = spec.stairs.map((k) => [k.at.level, k.to.level]);
  for (const k of spec.hops) if (!k.leave && k.kind === 'door') edges.push([k.at.level, k.to.level]);
  for (const c of coresOf(spec)) for (let i = 1; i < c.levels.length; i++) edges.push([c.levels[i - 1], c.levels[i]]);
  const seen = new Set([from]), todo = [from];
  for (let i = 0; i < todo.length; i++) for (const [a, b] of edges) {
    const n = a === todo[i] ? b : b === todo[i] ? a : null;
    if (n !== null && !seen.has(n)) { seen.add(n); todo.push(n); }
  }
  return seen;
}

const usable = (spec: HeroSpec, k: HeroHop) => k.leave && !doorShut(k) && !refusal(spec.id, k.id) && (k.kind === 'door' || !!walkOf(k));

const onward = (spec: HeroSpec, from: number) => {
  const seen = walkedLevels(spec, from);
  return spec.hops.filter((k) => usable(spec, k) && seen.has(k.at.level));
};

const off = (r: InteriorFloor['rooms'][number], w: XZ) => (inPoly(r.polygon, w[0], w[1]) ? 0 : edgeDist(r.polygon, w[0], w[1]));

function entered(n: InteriorFloor, ways: HeroHop[], at: XZ) {
  fitNow(n);
  if (!ways.length || sparedBeside(n, at)) return false;
  const drawn = shapedOf(n)?.drawn, doors = drawn?.doors ?? n.openings ?? [];
  const rooms = n.rooms.filter((r) => r.polygon?.[0]?.length && r.kind !== 'void');
  if (!rooms.length) return true;
  const roomOf = (p: XZ) => rooms.reduce((m, r) => (off(r, p) < off(m, p) ? r : m)).id;
  const part = new Set([roomOf(at)]);
  for (let more = true; more;) {
    more = false;
    for (const d of doors) if (d.between?.some((q) => part.has(q))) for (const q of d.between) if (!part.has(q)) { part.add(q); more = true; }
  }
  const m = fittedOf(n);
  return ways.some((k) => part.has(roomOf(m?.arrivals?.find((a) => a.id === k.id)?.to ?? k.to.at)));
}

const parts = new WeakMap<Plan, { reach: Uint8Array; list: { k: HeroHop; spec: HeroSpec; part: Uint8Array }[] }>();

function waysOn(P: Plan, L: InteriorLayout, hosts: readonly Hosted[], inward: (k: HeroHop) => boolean) {
  const had = parts.get(P);
  if (had?.reach === P.reach) return had.list;
  const laid = laidOn(P), list: { k: HeroHop; spec: HeroSpec; part: Uint8Array }[] = [];
  for (const { spec } of hosts) for (const k of spec.hops) {
    if (!usable(spec, k) || inward(k) || fillAhead(L, k, nearestFloor(L, k.to.level)) !== P.floor) continue;
    const w = wellFor(P.floor, k);
    if (w && !meets(P, w)) continue;
    const s = w ? standOf(w) : coreStand(P, k) ?? fillLanding({ plan: P, y: 0, R: { L } }, k)?.at ?? fittedOf(P.floor)?.arrivals?.find((a) => a.id === k.id)?.to ?? k.to.at;
    const at = w || coreStand(P, k) ? s : P.frame.toLocal(s[0], s[1]);
    const r = P.roomAt(at[0], at[1]), c = P.nearest(at[0], at[1], 1.5, (q) => P.free(q) && !!P.reach[q] && P.cellRoom[q] === r);
    if (c >= 0) list.push({ k, spec, part: through(P, laid, c) });
  }
  parts.set(P, { reach: P.reach, list });
  return list;
}

export function stairRepeats(P: Plan, L: InteriorLayout, k: PLink, to: number, back: boolean, hosts: readonly Hosted[], inward: (k: HeroHop) => boolean = () => false): boolean {
  if (k.kind === 'elevator' || !hosts.length || hosts.some((h) => h.spec.id.startsWith('int_sc_'))) return false;
  if (!coresOf(hosts[0].spec).length && !hosts.some((h) => coresOf(h.spec).length || walksOf(h.spec).length)) return false;
  if (coredOf(P.floor)?.doors.some((d) => d.stair && P.roomAt(...P.frame.toLocal(d.stand[0], d.stand[1])) === k.room)) return false;
  const r = P.roomAt(k.spot[0], k.spot[1]), c = P.nearest(k.spot[0], k.spot[1], 1.5, (q) => P.free(q) && !!P.reach[q] && P.cellRoom[q] === r);
  if (c < 0) return false;
  const n = L.floors.find((f) => f.level === to), at = P.frame.toWorld(k.at[0], k.at[1]);
  return waysOn(P, L, hosts, inward).some(({ k: w, spec, part }) => {
    if (!part[c] || (!coresOf(spec).length && !walksOf(spec).length)) return false;
    if (back) return [...walkedLevels(spec, w.at.level)].some((l) => floorOf(spec, l) === to);
    return !!n && entered(n, onward(spec, w.at.level).filter((q) => !inward(q) && nearestFloor(L, q.to.level) === n), at);
  });
}

