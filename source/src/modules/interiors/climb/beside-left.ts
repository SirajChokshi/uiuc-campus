import { yawFromDir } from '../../../core/geo.ts';
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, polyArea, rCenter, rd, rectOf, rw } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';
import type { Around } from './beside-floor.ts';
import { fittedOf, markFitted } from './beside-plan.ts';
import { Sheet } from './beside-sheet.ts';
import { without } from './tall-plan.ts';
import { doorway } from './uptenants-cut.ts';

const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const rootOf = (id: string) => id.replace(/(?:~s?\d+|-(?:b|k|r)\d*)+$/, '');

function spot(p: Polygon, wide: number) {
  const S = new Sheet(p.flat(), [], 0.4), cells: number[] = [];
  S.fill(p, (k) => cells.push(k));
  if (!cells.length) return null;
  const r = S.inner(cells, wide);
  return { at: rCenter(r), wide: Math.min(rw(r), rd(r)) };
}

export function keepLeft(f: InteriorFloor, C: Around, held: Polygon[], open: Polygon[] = []): number {
  const host = String(C.L.kind ?? ''), kept: { r: InteriorRoom; at: XZ }[] = [], voids: InteriorRoom[] = [];
  const inside = (at: XZ) => held.some((p) => inPoly(p, at[0], at[1])) && !open.some((p) => inPoly(p, at[0], at[1]));
  for (const r of f.rooms) {
    if (!r?.polygon?.[0]?.length) continue;
    if (r.kind === 'void') { voids.push(r); continue; }
    const k = normKind(r.kind, host), hall = isCirculation(k);
    if ((C.twins.has(r.id) || C.twins.has(rootOf(r.id))) && k !== 'corridor') continue;
    const wide = hall ? 1.2 : 1.5, left = without(r.polygon, held, open).sort((a, b) => polyArea(b) - polyArea(a));
    let n = 0;
    for (const polygon of left) {
      const s = spot(polygon, wide);
      if (!s || (polygon !== r.polygon && (polyArea(polygon) < 5 || s.wide < wide))) continue;
      const id = n ? `${r.id}-k${n}` : r.id;
      n++;
      kept.push({ at: s.at, r: { ...r, id, polygon, ...(r.furniture && { furniture: r.furniture.filter((o) => inPoly(polygon, o.at[0], o.at[1])) }) } });
    }
  }
  const of = kept.map((_, i) => i), find = (i: number): number => (of[i] === i ? i : (of[i] = find(of[i])));
  const openings: InteriorOpening[] = f.openings.filter((o) => !inside(o.at) && kept.some(({ r }) => off(r.polygon, o.at) < 0.5)).map((o) => {
    if (!o.between) return o;
    const between = o.between.map((id) => kept.find(({ r }) => (r.id === id || r.id.startsWith(`${id}-k`)) && off(r.polygon, o.at) < 0.5)?.r.id);
    return between.every(Boolean) ? { ...o, between: between as [string, string] } : o;
  }).filter((o) => !o.between || o.between.every((id) => kept.some(({ r }) => r.id === id)));
  const index = new Map(kept.map(({ r }, i) => [r.id, i]));
  for (const o of openings) {
    if (o.between) { of[find(index.get(o.between[0])!)] = find(index.get(o.between[1])!); continue; }
    if (o.kind !== 'door' && o.kind !== 'open') continue;
    const at = kept.flatMap(({ r }, i) => (off(r.polygon, o.at) < 0.3 ? [i] : []));
    if (at.length === 2) of[find(at[0])] = find(at[1]);
  }
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
    if (find(i) === find(j)) continue;
    const a = kept[i].r, b = kept[j].r, d = doorway(a.polygon, b.polygon, 1.3);
    if (!d || inside(d.at)) continue;
    const n = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as XZ[]).find(([x, z]) => inPoly(a.polygon, d.at[0] + x * 0.4, d.at[1] + z * 0.4)) ?? [1, 0];
    openings.push({ at: d.at, yaw: yawFromDir(n[0], n[1]), width: d.w, kind: 'door', between: [a.id, b.id] });
    of[find(i)] = find(j);
  }
  const ways: XZ[] = [...C.hops.map((h) => h.at), ...C.crossings, ...C.gates.flatMap((g) => (g.at ? [g.at] : [])), ...open.map((p) => rCenter(rectOf(p[0])))];
  const nearest = (at: XZ) => kept.map((q, i) => ({ i, d: off(q.r.polygon, at) })).sort((m, n) => m.d - n.d)[0]?.i ?? -1;
  const served = new Set<number>();
  for (const at of ways) { const i = nearest(at); if (i >= 0) served.add(find(i)); }
  const below = C.L.floors[C.i - 1];
  const links = [...(f.links ?? []), ...(below?.links ?? [])].filter((l) => l?.at && !inside(l.at));
  for (const l of links) { const i = kept.findIndex(({ r }) => off(r.polygon, l.at) < 0.5); if (i >= 0) served.add(find(i)); }
  const live = kept.filter((_, i) => served.has(find(i))), ids = new Set(live.map(({ r }) => r.id));
  const stands = (at: XZ) => !inside(at) && live.some(({ r }) => off(r.polygon, at) < 0.5);
  f.rooms = [...voids, ...live.map(({ r }) => r)];
  f.openings = openings.filter((o) => stands(o.at) && (!o.between || o.between.every((id) => ids.has(id))));
  if (f.links) f.links = f.links.filter((l) => l?.at && stands(l.at));
  if (below?.links) below.links = below.links.filter((l) => l?.at && stands(l.at));
  const starts: XZ[] = [], seen = new Set<number>();
  kept.forEach((q, i) => { const g = find(i); if (served.has(g) && !seen.has(g)) { seen.add(g); starts.push(q.at); } });
  const arrivals = live.length ? C.hops.map((h) => {
    const q = live.slice().sort((m, n) => off(m.r.polygon, h.at) - off(n.r.polygon, h.at))[0];
    return { ...(h.id && { id: h.id }), from: h.at, to: q.at, named: true };
  }) : [];
  const was = fittedOf(f);
  markFitted(f, { ...was, held: [...(was?.held ?? []), ...held], starts, exits: f.openings.filter((o) => o.kind === 'exit').map((o) => o.at), landings: arrivals.map((a) => a.to), arrivals, shell: C.b.polygon, ...(C.outlines?.length ? { outlines: C.outlines } : {}) });
  return live.length;
}
