
import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Building, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { cast, type Role } from '../../indoorlife/casting.ts';
import { BUDGET } from '../../indoorlife/people.ts';
import { Hall, venueOf } from '../../indoorlife/rooms.ts';
import type { InteriorLayout, RoomDoor, RoomInfo } from '../api.ts';
import { inward, type Npc } from '../furnish.ts';
import { rCenter, rd, rw } from '../geom.ts';
import type { Door, Plan } from '../plan.ts';
import { surveyOf } from '../survey.ts';

export interface Person extends Npc { doing?: Role; busy?: boolean;   visitor?: boolean }

const SEED = 1;

export function castFloor(b: Building, L: InteriorLayout, plan: Plan, npcs: Npc[], assets?: ReadonlyMap<string, AssetEntry>, ways: XZ[] = []): Person[] {
  const fr = plan.frame, W = (p: XZ) => fr.toWorld(p[0], p[1]), key = `${b.id}/${plan.floor.level}`, { reach, perRoom } = BUDGET.high;
  const rooms = plan.rooms.map((r): RoomInfo => {
    const door = (d: Door): RoomDoor => {
      const n = inward(d, r.i);
      return { at: W(d.at), yaw: yawFromDir(n[0], n[1]) + fr.angle, width: d.w, height: d.h, kind: d.kind, to: plan.rooms[d.a === r.i ? d.b : d.a]?.src.id ?? null };
    };
    return {
      room: r.src, kind: r.kind, area: r.area, floorY: 0, height: r.h,
      box: { center: W(rCenter(r.inner)), yaw: fr.angle, width: rw(r.inner), depth: rd(r.inner) },
      spot: { at: W(r.spot), y: 0, yaw: fr.angle }, doors: r.doors.map(door), windows: [], walls: [], furniture: [], group: null as unknown as THREE.Group,
    };
  });
  const hall = new Hall(rooms, surveyOf(plan, L, npcs, ways, [], assets), venueOf(L.kind, b.kind, b.name ?? L.name));
  const out: Person[] = [], taken: XZ[] = [];
  for (const p of hall.places) {
    if (!p.use) continue;
    const id = `${key}:${p.info.room.id}`, luck = makeRng(SEED, `${id}:luck`)();
    const hour = p.use.hours === 'night' ? 22 : 12.5;
    for (const q of cast(hall, p, hour, luck, makeRng(SEED, `${id}:0`), { near: p.info.area > 700 ? p.info.spot.at : undefined, reach, cap: perRoom, taken })) {
      if (q.role !== 'seat') taken.push(q.at);
      const [x, z] = fr.toLocal(q.at[0], q.at[1]);
      const role = q.role === 'seat' ? 'sit' : q.role === 'desk' || q.role === 'teach' || q.role === 'work' ? 'staff' : 'guest';
      out.push({ x, z, yaw: q.yaw - fr.angle, role, room: p.i, doing: q.role, busy: !!q.station || q.acts.includes('receive'), visitor: role === 'guest' || (q.role === 'work' && !!p.use.crew) });
    }
  }
  return out;
}
