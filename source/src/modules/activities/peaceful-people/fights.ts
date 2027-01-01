import type { Ctx } from '../../../core/types.ts';
import type { Lendable, MeleeService } from '../../player/api.ts';
import type { Brawls, Ped } from '../../pedestrians/api.ts';
import type { RealService } from '../play-real/api.ts';
import { may, spares } from './rules.ts';

const guarded = new WeakSet<object>();
const safely = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };

type Handle = Parameters<RealService['find']>[0];

function known(real: RealService, who: unknown, depth = 0): boolean {
  if (!who || typeof who !== 'object' || depth > 3) return false;
  const hit = real.find(who as Handle);
  if (hit) return 'role' in hit;
  const o = who as Record<string, unknown>;
  if (o.object && known(real, o.object, depth + 1)) return true;
  for (const k of ['character', 'body', 'actor', 'ped', 'ch', 'key']) {
    const v = o[k], got = typeof v === 'function' ? safely(() => (v as () => unknown).call(o), null) : v;
    if (got && got !== who && known(real, got, depth + 1)) return true;
  }
  return false;
}

function later(real: RealService, who: Lendable): Lendable {
  if (guarded.has(who) || Object.isFrozen(who)) return who;
  guarded.add(who);
  const shut = () => !may('offer') && known(real, who);
  const { open, lend, runOver, react } = who;
  if (typeof open === 'function') who.open = () => !shut() && open.call(who);
  if (typeof lend === 'function') who.lend = () => (shut() && spares('lend') ? null : lend.call(who));
  who.runOver = (hit) => (shut() && spares('run-over')) || runOver?.call(who, hit);
  if (typeof react === 'function') who.react = (p) => (shut() && spares('engage') ? 'miss' : react.call(who, p));
  return who;
}

function guardMelee(real: RealService, M: MeleeService) {
  if (typeof M.engage === 'function') {
    const engage = M.engage.bind(M);
    M.engage = (who, opts) => (known(real, who) && spares('engage') ? null : engage(who, opts));
  }
  if (typeof M.adapt === 'function') {
    const adapt = M.adapt.bind(M);
    M.adapt = (src) => (known(real, src) && spares('offer') ? null : adapt(src));
  }
  if (typeof M.offer === 'function') {
    const offer = M.offer.bind(M);
    M.offer = (who, opts) => {
      if (known(real, who) && spares('offer')) return () => {};
      return offer(who && typeof who.lend === 'function' ? later(real, who) : who, opts);
    };
  }
}

function guardBrawls(real: RealService, B: Brawls) {
  const shut = (p: Ped) => !may('engage') && known(real, p);
  if (typeof B.canHit === 'function') { const f = B.canHit.bind(B); B.canHit = (p) => !shut(p) && f(p); }
  if (typeof B.take === 'function') { const f = B.take.bind(B); B.take = (p, s) => (shut(p) && spares('engage') ? null : f(p, s)); }
  if (typeof B.provoke === 'function') { const f = B.provoke.bind(B); B.provoke = (p) => (shut(p) && spares('engage') ? null : f(p)); }
  if (typeof B.knock === 'function') { const f = B.knock.bind(B); B.knock = (p, x, z) => { if (!(shut(p) && spares('topple'))) f(p, x, z); }; }
}

export function guardFights(ctx: Ctx, real: RealService) {
  if (may('engage')) return;
  const M = ctx.services?.player?.melee, B = ctx.services?.pedestrians?.brawls;
  if (M && !guarded.has(M)) { guarded.add(M); guardMelee(real, M); }
  if (B && !guarded.has(B)) { guarded.add(B); guardBrawls(real, B); }
  if (guarded.has(real) || !ctx.events?.on) return;
  guarded.add(real);
  ctx.events.on('melee:engage', ({ ped, fighter }) => {
    if (!fighter || !(known(real, ped) || known(real, fighter.actor) || known(real, fighter.body))) return;
    if (spares('engage')) fighter.release();
  });
}
