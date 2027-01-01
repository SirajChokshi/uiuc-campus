import { mayFollow, roaming, safely, wrap, type Loose } from './follow-rules.ts';

const TAILING = /^(follow|lead)$/;
const tailing = (o: Loose) => !!o && TAILING.test(o.kind ?? '');
const drop = (o: Loose) => { if (typeof o?.done === 'function') safely(() => o.done(false)); };

export function tails(a: Loose): boolean {
  if (!a) return false;
  const o = a.order;
  if (TAILING.test(a.state ?? '') || tailing(o) || tailing(a.ride?.after) || tailing(o?.back) || tailing(a.lent) || tailing(a.aside?.order)) return true;
  return !!a.goal && a.stays === true;
}

export const actorGone = (a: Loose) => !a || a.alive === false || a.state === 'removed';

export function stopActor(a: Loose): boolean {
  if (actorGone(a) || !tails(a)) return false;
  const rode = tailing(a.ride?.after), boarded = a.order?.kind === 'board' && tailing(a.order.back);
  if (rode) { drop(a.ride.after); a.ride.after = undefined; }
  if (boarded) { drop(a.order.back); a.order.back = undefined; }
  if (tailing(a.lent)) { drop(a.lent); a.lent = null; }
  if (tailing(a.aside?.order)) safely(() => a.aside.put(null));
  if (a.going) return true;
  if (rode && a.ride.auto && !a.ride.out) safely(() => (a.alight ? a.alight() : a.exit?.()));
  if (boarded && a.order.auto) safely(() => a.stop());
  if (TAILING.test(a.state ?? '') || tailing(a.order) || (a.goal && a.stays === true)) {
    if (a.loan && !a.lent && !a.aside && tailing(a.order) && a.cancel) safely(() => a.cancel());
    else safely(() => a.stop());
    if (tailing(a.order)) safely(() => a.cancel?.());
  }
  if (!a.vehicle && !a.loan) safely(() => a.play?.('idle'));
  return true;
}

export function guardActor(o: Loose) {
  if (!o) return;
  wrap(o, 'follow', (f) => function (this: Loose, ...a: Loose[]) {
    if (!mayFollow()) { stopActor(this); return; }
    const out = f().apply(this, a);
    return out;
  });
  wrap(o, 'lead', (f) => function (this: Loose, ...a: Loose[]) {
    if (!mayFollow()) { stopActor(this); return Promise.resolve(false); }
    const out = f().apply(this, a);
    return out;
  });
  wrap(o, 'begin', (f) => function (this: Loose, ...a: Loose[]) {
    const o1 = a[0];
    if (mayFollow()) return f().apply(this, a);
    if (tailing(o1)) { drop(o1); return; }
    if (o1?.kind === 'board' && tailing(o1.back)) {
      drop(o1.back); o1.back = undefined;
      if (o1.auto) { drop(o1); return; }
    }
    return f().apply(this, a);
  });
  wrap(o, 'board', (f) => function (this: Loose, ...a: Loose[]) {
    if (tailing(a[3]) && !mayFollow()) { drop(a[3]); a[3] = undefined; }
    return f().apply(this, a);
  });
  wrap(o, 'tick', (f) => function (this: Loose, ...a: Loose[]) {
    if (roaming() && !mayFollow()) stopActor(this);
    return f().apply(this, a);
  });
}

export function guardOne(a: Loose) {
  const proto = Object.getPrototypeOf(a);
  if (proto && proto !== Object.prototype) guardActor(proto);
  if (Object.hasOwn(a, 'follow') || Object.hasOwn(a, 'lead') || Object.hasOwn(a, 'tick') || !proto || proto === Object.prototype) {
    for (const k of ['follow', 'lead', 'tick']) if (Object.hasOwn(a, k)) guardKey(a, k);
  }
}

function guardKey(a: Loose, k: string) {
  if (k === 'follow') wrap(a, k, (f) => function (this: Loose, ...b: Loose[]) {
    if (!mayFollow()) { stopActor(a); return; }
    const out = f().apply(this, b);
    return out;
  });
  else if (k === 'lead') wrap(a, k, (f) => function (this: Loose, ...b: Loose[]) {
    if (!mayFollow()) { stopActor(a); return Promise.resolve(false); }
    const out = f().apply(this, b);
    return out;
  });
  else wrap(a, k, (f) => function (this: Loose, ...b: Loose[]) {
    if (roaming() && !mayFollow()) stopActor(a);
    return f().apply(this, b);
  });
}

export function actorsOf(S: Loose): Set<Loose> {
  const out = new Set<Loose>();
  const add = (a: Loose) => {
    if (!a || actorGone(a) || out.has(a)) return;
    out.add(a);
    const list = a.cast?.list;
    if (Array.isArray(list) && !lists.has(list)) { lists.add(list); for (const b of list) add(b); }
  };
  const lists = new Set<Loose>();
  const sim = S?.pedestrians?.brawls?.sim ?? S?.pedestrians?.brawls?.world;
  for (const b of sim?.npcs ?? []) add(b?.npc?.actor);
  for (const b of sim?.agents ?? []) add(b?.npc?.actor);
  for (const p of S?.real?.people ?? []) if (p?.alive !== false) add(p?.actor);
  return out;
}
