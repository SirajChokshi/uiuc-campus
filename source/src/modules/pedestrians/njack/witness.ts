import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../api.ts';
import { ALARMED, startle } from '../entry-lock/startle.ts';
import type { Crowd } from '../reactions/crowd.ts';
import { pick } from '../util.ts';
import { coverTheftOff } from '../../vehicles/peaceful-cover/off.ts';

declare module '../../../core/types.ts' {
  interface GameEvents {
    'vehicle:breakin': { at: V3; seen: Ped[]; loud: boolean; call: boolean; caller: Ped | null };
  }
}

const CALLS = ['Hi, police? Someone\'s breaking into a car.', 'Yeah, I\'m watching someone steal a car.', 'Hey! I\'m calling the cops!', 'Hello? I need to report a car theft.'];
const REMARKS = ['Is that even your car?', 'Uh, what are you doing?', 'I don\'t think that\'s theirs.', 'I\'m staying out of this.'];

export function watchBreakIns(ctx: Ctx, c: Crowd) {
  ctx.events.on('vehicle:breakin', (e) => {
    if (coverTheftOff()) return;
    const { x, y, z } = e.at, seen = new Set(e.seen);
    const people = c.people(x, z, 40, y).filter((a) => seen.has(a)).sort((a, b) => e.seen.indexOf(a) - e.seen.indexOf(b));
    if (e.call) for (const a of people) {
      if (!c.free(a)) continue;
      const act = c.start(a, 'glance', 7, 'phone_call', { show: 'phone', x, z });
      if (!act) continue;
      e.caller = a;
      const d = Math.hypot(a.position.x - x, a.position.z - z);
      if (d < 7) c.retreat(a, act, x, z, 8 - d, 2.6);
      c.say(a, pick(c.rng, CALLS), 'annoyed', true);
      c.out.reacted?.(a, 'report');
      break;
    }
    let n = 0;
    for (const a of people) {
      if (a === e.caller) continue;
      c.gaze(a, { x, y, z }, 3);
      if (n >= (e.loud ? 4 : 2) || !c.free(a) || c.rng() > (e.loud ? 0.8 : 0.5)) continue;
      const act = c.start(a, 'glance', c.r(2.5, 4.5), 'idle', { x, z });
      if (!act) continue;
      if (!startle(c, a, act, x, z, e.loud)) c.flash(act, pick(c.rng, ['gasp', 'point', 'shake_head'] as const), 1.5);
      if (!n++ && !e.caller && c.every('breakInSay', 8)) c.say(a, pick(c.rng, e.loud ? ALARMED : REMARKS), 'annoyed');
    }
  });
}
