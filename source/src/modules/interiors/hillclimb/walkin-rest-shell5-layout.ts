import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening } from '../api.ts';
import { sendEntries } from '../fix/entries-exits.ts';
import { rectOf } from '../geom.ts';
import { groundFloor } from '../plan.ts';
import type { Layout } from './walkin-rest.ts';
import { sillAt, type Seat } from './walkin-rest-shell5-table.ts';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const joins = (o: InteriorOpening, id: string) => o.kind !== 'exit' && o.kind !== 'window' && !!o.between?.includes(id);

export function sendUp({ L, ents }: Pick<Layout, 'L' | 'ents'>, seat: Seat) {
  const g = groundFloor(L), up = L.floors[L.floors.indexOf(g) + 1];
  const exits = (up?.openings ?? []).filter((o) => o?.kind === 'exit' && o.at);
  if (!exits.length) return;
  const moves = ents.filter((e) => e?.at && sillAt(seat, e.at)?.up).flatMap((e) => {
    const o = exits.reduce((m, q) => (gap(q.at, e.at) < gap(m.at, e.at) ? q : m));
    return gap(o.at, e.at) < 4 ? [{ e, floor: up, at: o.at }] : [];
  });
  if (moves.length) sendEntries(L, g, moves);
}

export function clearEastPassage(L: InteriorLayout) {
  const g = groundFloor(L), room = (id: string) => g.rooms.find((r) => r.id === id);
  const stair = room('0.17'), office = room('0.22'), corner = room('0.29');
  if (!stair || !office || !corner) return;
  const S = rectOf(stair.polygon[0]), C = rectOf(corner.polygon[0]);
  if (Math.abs(S.x0 - 109.7) > 0.3 || Math.abs(C.x0 - 112.2) > 0.3) return;
  office.polygon = [office.polygon[0].map(([x, z]): XZ => [Math.abs(x - C.x0) < 0.05 ? C.x1 : x, z])];
  g.rooms = g.rooms.filter((r) => r !== corner);
  g.openings = g.openings.filter((o) => !joins(o, corner.id)).map((o) => (joins(o, stair.id) ? { ...o, at: [S.x0, S.z1 - 1] as XZ, yaw: -Math.PI / 2 } : o));
}

export function faceSidePortal(g: InteriorFloor) {
  g.openings = g.openings.map((o) => (o.kind === 'exit' && gap(o.at, [1573.8, -321.4]) < 0.5 ? { ...o, at: [1576.75, -322.7] as XZ, yaw: 0 } : o));
}
