import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { closed, owns, type Choice } from '../anchors.ts';
import type { Anchor, AnchorPlace } from '../api.ts';
import { dist } from '../grid.ts';
import type { Hall } from '../rooms.ts';

const opened = new WeakMap<Hall, Set<number>>();
function fromStreet(hall: Hall, doors: () => Entrance[]) {
  let parts = opened.get(hall);
  if (parts) return parts;
  opened.set(hall, (parts = new Set()));
  const exits = hall.survey.ways.filter((w) => w.kind === 'exit');
  if (exits.length < 2) return parts;
  for (const e of doors()) {
    if (!e?.at || /garage|loading|emergency|exit/.test(e.kind ?? '')) continue;
    const x = exits.reduce((m, w) => (dist(w.at, e.at) < dist(m.at, e.at) ? w : m));
    if (dist(x.at, e.at) < 8) parts.add(hall.W.partAt(x.land) || hall.W.partNear(x.land, 6));
  }
  return parts;
}

export function nextDoor(a: Anchor, list: Choice[], level: number, hall: Hall, part: number, b: Building, S: Ctx['services'], own = 150): AnchorPlace | null {
  if (a.type !== 'shop' || !part || !list.length || list[0].score >= own) return null;
  const W = hall.W, mine = list.filter((c) => c.score < own && owns(c.room, a.id, a.name) >= 2 && !closed(c.room, hall.survey.kindOf(c.room)));
  if (!mine.length || mine.some((c) => c.level !== level)) return null;
  const rooms = mine.map((c) => hall.index(c.room.id)).filter((i) => i >= 0 && hall.survey.reached(i));
  if (!rooms.length || rooms.some((i) => W.holds(i, part))) return null;
  const parts = fromStreet(hall, () => S.buildings?.entrances?.(b) ?? b.entrances ?? []);
  if (!parts.has(part)) return null;
  for (const k of parts) if (k && k !== part && rooms.some((i) => W.holds(i, k))) {
    const near: XZ = hall.places[rooms[0]].info.spot.at;
    return { level, floor: '', roomId: '', room: '', near, absent: true };
  }
  return null;
}
