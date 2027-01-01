import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../play-remix/repo/folk.ts';
import { after, before } from './hook.ts';
import { actorGone, actorHidden, claim, HEAD, join, joined, part } from './roster.ts';

const along = new WeakSet<Body>();
const ctxOf = (b: Body) => (b as unknown as { ctx: Ctx }).ctx;

function add(b: Body) {
  const ctx = ctxOf(b), me = ctx.services.player;
  along.add(b);
  if (joined(b)) return;
  join(ctx, b, {
    name: b.name || 'Owner', role: 'car owner',
    here: () => !b.gone && along.has(b) && !actorGone(b.actor),
    at: () => (actorHidden(b.actor) || (b.riding && b.actor.vehicle === me.vehicle) ? null : b.actor.position),
    lift: () => (b.riding ? (b.actor.vehicle?.size?.y ?? 1.5) + 0.3 : HEAD),
    with: () => true,
    body: () => b.actor,
  });
}
const drop = (b: Body) => { along.delete(b); part(b); };

export function watchPickups(body: object) {
  after(body, 'tick', (b: Body) => claim(b.actor));
  after(body, 'follow', add);
  after(body, 'board', (b: Body, _o: unknown, a: any[]) => { if (a[0] === ctxOf(b).services.player.vehicle) add(b); });
  for (const k of ['walk', 'alight', 'leave', 'release', 'remove']) before(body, k, drop);
}
