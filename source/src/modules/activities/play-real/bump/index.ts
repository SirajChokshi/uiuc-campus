import type { V3 } from '../../../../core/physics.ts';
import type { Install } from '../contract.ts';
import { claim } from '../cast/origin.ts';
import { Contact } from './contact.ts';
import { leaping } from './hard-play-story/footing.ts';

interface Walker {
  body?: { feet: V3; vel: V3; grounded: boolean; step(dt: number): unknown };
  active?: boolean; swing?: number;
}

export const install: Install = (ctx, real) => {
  const P = ctx.services.player as unknown as Walker, body = P?.body;
  if (!body?.step || !body.vel) return {};
  const c = new Contact(ctx, real);
  const safe = (f: () => void) => { try { f(); } catch (e) { console.warn('[real] bump', e); } };

  const step = body.step.bind(body);
  body.step = (dt) => {
    const me = ctx.services.player;
    if (P.active && (P.swing ?? -1) < 0 && (body.grounded || leaping(P)) && !me.boarding && !me.swimming && !me.cameraShotActive) {
      safe(() => c.step(body.feet, body.vel, dt));
    }
    return step(dt);
  };

  const I = ctx.interactions;
  if (I?.update) {
    const update = I.update.bind(I);
    I.update = (pos, input) => {
      if (input.pressed('interact') && I.active.some((a) => a.action === 'interact')) safe(() => c.interact());
      update(pos, input);
    };
  }
  const peds = ctx.services.pedestrians;
  if (peds?.alarm) {
    const alarm = peds.alarm.bind(peds);
    peds.alarm = (x, z, r) => { const staged = claim(); alarm(x, z, r); if (!staged) c.alarm(x, z, r); };
  }
  return { update: (dt) => c.update(dt) };
};
