import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { edgeDist, inPoly, overlaps, rectOf } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { handover } from '../int-interiors/way-down.ts';
import { floorOf } from '../sc-fill/spec.ts';
import type { Around } from './beside-floor.ts';
import { beforeFit, fittedOf, markFitted } from './beside-plan.ts';
import { landingOf } from './walkstair-spec.ts';
import { standOf, type Well } from './walkstair-plan.ts';

const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));

export function dropCutOff(C: Around, f: InteriorFloor, specs: readonly HeroSpec[], wells: readonly Well[]) {
  const m = fittedOf(f);
  if (!m || m.starts.length < 2 || C.cores?.doors.length) return;
  const rooms = f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length), boxes = rooms.map((r) => rectOf(r.polygon[0]));
  const of = rooms.map((_, i) => i), find = (i: number): number => (of[i] === i ? i : (of[i] = find(of[i])));
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (find(i) === find(j) || !overlaps({ x0: a.x0 - 0.4, z0: a.z0 - 0.4, x1: a.x1 + 0.4, z1: a.z1 + 0.4 }, b)) continue;
    const hall = wells.find((w) => w.hall === rooms[i].id || w.hall === rooms[j].id);
    if (hall) {
      const other = hall.hall === rooms[i].id ? rooms[j] : rooms[i];
      if (touches([landingOf(hall)], other.polygon)) of[find(i)] = find(j);
    } else if (touches(rooms[i].polygon, rooms[j].polygon)) of[find(i)] = find(j);
  }
  const partOf = (at: XZ) => {
    let best = -1, d = 2;
    rooms.forEach((r, i) => { const e = off(r.polygon, at); if (e < d) { d = e; best = find(i); } });
    return best;
  };
  const ways = [...m.landings, ...m.exits, ...(m.arrivals ?? []).map((a) => a.to), ...wells.map(standOf), ...C.hops.map((h) => h.at), ...C.crossings];
  const served = new Set(ways.map(partOf)), hosts = specs.map((spec) => ({ spec, broken: false }));
  const i = C.L.floors.indexOf(f), near = [C.L.floors[i - 1], C.L.floors[i + 1]].filter((q) => !!q);
  const lost = new Set(m.starts.map(partOf).filter((n) => n >= 0 && !served.has(n)));
  for (const n of lost) {
    const part = rooms.filter((_, k) => find(k) === n);
    const spots = part.flatMap((r) => r.polygon[0]);
    if (near.some((q) => !specs.some((s) => s.levels.some((l) => floorOf(s, l.level) === q.level)) || spots.some((at) => !handover(hosts, C.L, f.level, q, { at, kind: 'stairs' })))) lost.delete(n);
  }
  if (!lost.size || !m.starts.some((s) => !lost.has(partOf(s)))) return;
  const gone = new Set(rooms.filter((_, k) => lost.has(find(k)))), ids = new Set([...gone].map((r) => r.id));
  const starts = m.starts.filter((s) => !lost.has(partOf(s)));
  beforeFit.cut?.(f, [...lost].map((n) => rooms.filter((_, k) => find(k) === n)));
  f.rooms = f.rooms.filter((r) => !gone.has(r));
  f.openings = f.openings.filter((o) => !o.between?.some((id) => ids.has(id)) && ![...gone].some((r) => off(r.polygon, o.at) < 0.2));
  if (f.links) f.links = f.links.filter((l) => ![...gone].some((r) => off(r.polygon, l.at) < 0.2));
  markFitted(f, { ...m, starts, held: [...m.held, ...[...gone].map((r) => r.polygon)] });
}

function touches(a: Polygon, b: Polygon) {
  for (const [p, q] of [[a, b], [b, a]]) for (const r of p) for (let i = 0; i < r.length; i++) {
    const u = r[i], v = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(v[0] - u[0], v[1] - u[1]) / 0.5));
    for (let k = 0; k < n; k++) if (off(q, [u[0] + ((v[0] - u[0]) * k) / n, u[1] + ((v[1] - u[1]) * k) / n]) < 0.4) return true;
  }
  return false;
}
