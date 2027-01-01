import type { Ctx } from '../../../core/types.ts';
import { policeMatters, ridersMayBeHurt } from './index.ts';
import { shieldPerson } from './safe.ts';
import { isRide } from './taxi.ts';

const kept = new WeakSet<object>();

export function keepRiding(ctx: Ctx, d: object, ride: () => { id: string; kind: string } | undefined) {
  const E = ctx.events, o = d as { end?(ok: boolean): void }, end = o.end;
  if (policeMatters() || kept.has(d) || !end || !E?.emit) return;
  kept.add(d);
  if (!ridersMayBeHurt()) E.on?.('real:enrolled', ({ person }) => { const a = person && ride(); if (a && isRide(a)) shieldPerson(person); });
  let busting = false;
  const emit = E.emit;
  E.emit = function (name, e) {
    if (name !== 'police:busted') { emit.call(this, name, e); return; }
    busting = true;
    try { emit.call(this, name, e); } finally { busting = false; }
  };
  o.end = function (ok) {
    const a = busting && !ok ? ride() : undefined;
    if (!a || !isRide(a)) end.call(this, ok);
  };
}
