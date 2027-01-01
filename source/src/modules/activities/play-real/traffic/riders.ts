import { voiceOf } from '../../../characters/api.ts';
import { shownGender } from '../../play-story/people.ts';
import { ridersMayBeRunOver } from '../../../vehicles/peaceful-riders/rules.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Character } from '../../../characters/api.ts';
import type {} from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { spares } from '../../peaceful-people/rules.ts';
import { isLight } from '../cast/road.ts';

const GRIPES = ['Hey! Watch it!', 'Whoa! I’m riding here!', 'Easy! That’s my bike!', 'Mind the handlebars!'];
const REST = 4;

export function watchRiders(ctx: Ctx) {
  const last = new WeakMap<Vehicle, number>();
  let n = 0;
  ctx.events.on('vehicle:crash', (e) => {
    const mine = ctx.services.player?.vehicle;
    if (!ridersMayBeRunOver() || !mine || e.force < 2) return;
    const v = e.vehicle === mine ? e.other : e.other === mine ? e.vehicle : undefined;
    if (!v || v.owner !== 'activities' || v.driver !== 'ai' || v.unoccupied || !isLight(v)) return;
    if (spares('rider-jolt')) return;
    const now = ctx.time ?? 0;
    if (now - (last.get(v) ?? -REST) < REST) return;
    last.set(v, now);
    const p = v.position, q = mine.position;
    (v as Vehicle & { rider?: Character | null }).rider?.impact?.({ x: q.x, y: q.y + 1, z: q.z }, Math.min(1, 0.5 + e.force / 10));
    const gender = shownGender({ look: (v as Vehicle & { rider?: Character | null }).rider?.appearance ?? { seed: v.id * 7919 } });
    ctx.events.emit('ped:say', { text: GRIPES[n++ % GRIPES.length], x: p.x, y: p.y + 2, z: p.z, kind: 'annoyed', gender, voice: voiceOf(gender, v.id * 7919) });
  });
}
