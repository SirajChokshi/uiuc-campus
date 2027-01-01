import type { InteriorLayout } from '../api.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';

const HOMES = new Set(['osm:way/245487839', 'osm:relation/1860883', 'osm:relation/12324536']);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const flat = (r: PRoom | undefined) => !!r && r.kind === 'apartment' && !r.src.home && !r.src.tenant;
const strangers = (a: PRoom, b: PRoom) => flat(a) && flat(b) && !(a.src.unit && a.src.unit === b.src.unit);

function shut(p: Plan, d: Door) {
  const w = d.wall, t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz;
  w.cuts = w.cuts.filter((c) => Math.abs((c.t0 + c.t1) / 2 - t) > 0.01);
  p.doors = p.doors.filter((q) => q !== d);
  for (const i of [d.a, d.b]) p.rooms[i].doors = p.rooms[i].doors.filter((q) => q !== d);
}

function joined(p: Plan, from: number, but?: Door) {
  const seen = new Set([from]), q = [from];
  for (const i of q) for (const d of p.rooms[i].doors) if (d !== but && d.b >= 0 && !seen.has(across(d, i))) { seen.add(across(d, i)); q.push(across(d, i)); }
  return seen;
}

export function openWalkups(p: Plan, L: InteriorLayout, cut: (w: Wall, t: number, width: number, kind: 'door') => Door | null) {
  if (!/apartment|mixed/.test(p.host) || HOMES.has(L.buildingId) || L.floors.length < 2) return;
  if (p.rooms.some((r) => isCirculation(r.kind) && !r.src.unit)) return;
  const links = [...(L.floors[p.index + 1] ? p.floor.links ?? [] : []), ...(L.floors[p.index - 1]?.links ?? [])];
  const wells = new Set<number>();
  for (const l of links) if (l?.at && l.kind !== 'elevator' && l.kind !== 'ramp') {
    const i = p.roomAt(...p.frame.toLocal(l.at[0], l.at[1]));
    if (p.rooms[i]?.kind === 'stairs') wells.add(i);
  }
  for (const i of wells) {
    const s = p.rooms[i], best = new Map<number, Wall>();
    for (const w of p.walls) {
      if (w.left !== i && w.right !== i) continue;
      const o = w.left === i ? w.right : w.left;
      if (w.gap || w.len < 1.6 || !flat(p.rooms[o]) || s.doors.some((d) => d.b >= 0 && across(d, i) === o)) continue;
      if (w.len > (best.get(o)?.len ?? 0)) best.set(o, w);
    }
    for (const [o, w] of best) {
      if (!p.rooms[o].doors.some((d) => d.b >= 0 && strangers(p.rooms[o], p.rooms[across(d, o)]))) continue;
      for (const f of [0.5, 0.3, 0.7]) if (cut(w, w.len * f, 1.4, 'door')) break;
    }
  }
  if (!wells.size) return;
  for (const d of p.doors.slice()) {
    if (d.b < 0 || d.gap || !strangers(p.rooms[d.a], p.rooms[d.b])) continue;
    const A = joined(p, d.a, d);
    if (A.has(d.b) && [...A].some((i) => wells.has(i))) shut(p, d);
  }
}
