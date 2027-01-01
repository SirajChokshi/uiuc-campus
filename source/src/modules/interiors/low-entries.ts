import type { Entrance, XZ } from '../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorsEntrance } from './api.ts';
import { edgeDist, inPoly } from './geom.ts';
import type { Entry } from './plan.ts';

const span = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const REACH = 20;
const COURT = 40;
const drop = (list: Entry[], e: Entrance) => { for (const q of list) q.doors = q.doors.filter((d) => d !== e); };

export function lowEntries(L: InteriorLayout, ground: InteriorFloor, entrances: InteriorsEntrance[], list: Entry[]) {
  const far: [Entrance, InteriorFloor][] = [];
  for (const e of entrances) {
    const t = e.level;
    if (typeof t !== 'number' || !(t < 0)) continue;
    let f: InteriorFloor | undefined;
    for (const q of L.floors) if (q.level < 0 && (!f || Math.abs(q.level - t) < Math.abs(f.level - t))) f = q;
    if (!f || f === ground || list.some((q) => q.floor === f && q.doors.includes(e))) continue;
    if (!f.rooms.some((r) => r.polygon?.[0] && (inPoly(r.polygon, e.at[0], e.at[1]) || edgeDist(r.polygon, e.at[0], e.at[1]) < REACH))) { far.push([e, f]); continue; }
    drop(list, e);
    const o = (f.openings ?? []).filter((q) => q?.kind === 'exit' && q.at && span(q.at, e.at) < 8).sort((m, n) => span(m.at, e.at) - span(n.at, e.at))[0];
    const had = list.find((q) => q.floor === f && (o ? q.at === o.at : span(q.at, e.at) < 4));
    if (had) had.doors.push(e); else list.push({ floor: f, at: o?.at ?? e.at, doors: [e] });
  }
  for (const [e, f] of far) {
    const q = list.find((n) => n.floor === f && n.doors.some((d: InteriorsEntrance) => (d.level ?? 0) < 0 && span(d.at, e.at) < COURT));
    if (q) { drop(list, e); q.doors.push(e); }
  }
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].doors.length) list.splice(i, 1);
}
