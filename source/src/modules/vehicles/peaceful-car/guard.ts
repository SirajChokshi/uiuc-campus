import type { Ctx } from '../../../core/types.ts';
import { peace } from '../peaceful-own/seam.ts';
import type { Car } from '../vehicle.ts';
import { crossesQuad, onQuad, quadKerb } from './quad.ts';

type Any = any;
export const OWNER = 'own';
export const refused = { remove: 0, ai: 0 };

export function onMission(ctx: Ctx) {
  const A: Any = ctx.services.activities, a = A?.active;
  return !!a && (typeof A.allowed !== 'function' || A.allowed(a) !== false);
}

export const missionHolds = (F: Any, v: Car) => { const l = F.life.lives?.get?.(v); return !!(l?.hold || l?.lock); };

export const lends = (ctx: Ctx, F: Any, v: Car) => onMission(ctx) || ctx.services.player?.vehicle === v || missionHolds(F, v);

export function lock(v: Car, mission: () => boolean = () => false) {
  let driver = v.driver === 'player' ? 'player' : 'none';
  Object.defineProperty(v, 'driver', {
    configurable: true, enumerable: true, get: () => driver,
    set: (d: string) => { if (d === 'ai' && !mission()) { refused.ai++; return; } driver = d; },
  });
  Object.defineProperty(v, 'owner', { configurable: true, enumerable: true, get: () => OWNER, set: () => {} });
  const kin = v.setKinematic.bind(v);
  v.setKinematic = (on: boolean) => { if (on && !mission()) { refused.ai++; return; } kin(on); };
  v.used = true; v.leftAt = Infinity; (v as Any).enterable = true;
  let enterable = true;
  Object.defineProperty(v, 'enterable', {
    configurable: true, enumerable: true, get: () => enterable || !mission(),
    set: (e: boolean) => { enterable = e || !mission(); },
  });
  v.object.userData.own = true;
}

export function guardOwn(ctx: Ctx, F: Any, bought: () => Car | null = () => null) {
  const is = (v: Car) => !!v && !!peace.own?.is(v);
  const mission = () => onMission(ctx);
  const lent = (v: Car) => lends(ctx, F, v);
  const free = (v: Car) => {
    ctx.services.traffic?.release?.(v);
    F.ai?.release?.(v, false);
    if (v.driver === 'ai') v.driver = 'none';
    if (v.kinematic) v.setKinematic(false);
    v.unoccupied = false;
  };
  const remove = F.remove, kept = F.life.kept, enter = F.enter, taking = F.life.taking, entered = F.life.entered;
  F.remove = function (v: Car) { if (is(v)) { refused.remove++; return; } return remove.call(this, v); };
  F.life.kept = function (v: Car) { return is(v) || kept.call(this, v); };
  F.enter = function (v: Car) {
    if (is(v)) {
      if (v.driver === 'ai' || v.kinematic) free(v);
      (v as Any).enterable = true;
      if (!mission()) F.setLocked?.(v, false);
    }
    return enter.call(this, v);
  };
  F.life.taking = function (v: Car) {
    if (is(v)) { const l = this.lives?.get?.(v); if (l) l.leaving = l.struck = 0; }
    taking.call(this, v);
    if (is(v)) this.ousted = false;
  };
  F.life.entered = function (v: Car, stolen: boolean) { return entered.call(this, v, !is(v) && stolen); };
  if (F.life.eject) {
    const eject = F.life.eject;
    F.life.eject = function (v: Car) { return is(v) || eject.call(this, v); };
  }
  const hooked = new WeakSet<object>();
  const mine = (v: Car) => is(v) || (!!v && v === bought());
  const kerb = (x: number, z: number) => (onQuad(ctx, x, z) ? quadKerb(ctx, x, z) : [x, z]);
  const offQuad = () => {
    const t: Any = ctx.services.traffic;
    if (t && !kerbed.has(t)) {
      kerbed.add(t);
      const { driveTo, lead, race } = t;
      if (typeof driveTo === 'function') t.driveTo = function (v: Car, x: number, z: number, ...a: Any[]) { return driveTo.call(this, v, ...(mine(v) ? kerb(x, z) : [x, z]), ...a); };
      if (typeof lead === 'function') t.lead = function (v: Car, to: [number, number], ...a: Any[]) { return lead.call(this, v, mine(v) ? kerb(to[0], to[1]) : to, ...a); };
      if (typeof race === 'function') t.race = function (v: Car, pts: [number, number][], ...a: Any[]) {
        return race.call(this, v, mine(v) && pts ? pts.map(([x, z]) => kerb(x, z)) : pts, ...a);
      };
    }
    const c = t?.chauffeur;
    if (c && !kerbed.has(c) && typeof c.drive === 'function') {
      kerbed.add(c);
      const drive = c.drive;
      c.drive = function (v: Car, ask: Any) {
        if (!mine(v) || !ask?.to) return drive.call(this, v, ask);
        const to = kerb(ask.to[0], ask.to[1]), d = drive.call(this, v, { ...ask, to });
        if (d?.plan?.path && crossesQuad(ctx, d.plan.path)) { t.release?.(v); return null; }
        return d;
      };
    }
  };
  const kerbed = new WeakSet<object>();
  const heads = (v: Car) => {
    const { x, z } = v.position, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), k = v.speed < 0 ? -1 : 1;
    if (onQuad(ctx, x, z, 0)) return false;
    for (let d = 2, far = 6 + Math.abs(v.speed) * 0.5; d <= far; d += 2) if (onQuad(ctx, x + fx * d * k, z + fz * d * k, 0)) return true;
    return false;
  };
  const hook = (o: Any, k: string, no: unknown) => {
    if (!o || typeof o[k] !== 'function') return;
    const f = o[k];
    o[k] = function (v: Car, ...a: Any[]) { if (is(v) && !lent(v)) { refused.ai++; return no; } return f.call(this, v, ...a); };
  };
  const never = (o: Any, k: string, no: unknown) => {
    if (!o || typeof o[k] !== 'function') return;
    const f = o[k];
    o[k] = function (v: Car, ...a: Any[]) { if (is(v)) { refused.ai++; return no; } return f.call(this, v, ...a); };
  };
  const people = F.life.people;
  never(people, 'fetch', false);
  never(people, 'adopt', () => {});
  never(people?.departures, 'go', false);
  let ran = false;
  return () => {
    const v = peace.own?.car as Car | null | undefined;
    const on = mission();
    if (v) {
      v.used = true; v.leftAt = Infinity;
      if (ran && !on && missionHolds(F, v)) { F.setLocked?.(v, false); F.holdDriver?.(v, null); }
    }
    ran = on;
    if (v && !lent(v) && (v.driver === 'ai' || v.kinematic)) free(v);
    const t: Any = ctx.services.traffic;
    if (t && !hooked.has(t)) { hooked.add(t); for (const k of ['driveTo', 'race', 'lead']) hook(t, k, Promise.resolve(false));
      for (const k of ['adopt', 'cruise']) hook(t, k, false);
      for (const k of ['pursue', 'flee']) never(t, k, undefined);
    }
    if (t?.chauffeur && !hooked.has(t.chauffeur)) { hooked.add(t.chauffeur); for (const k of ['drive', 'pullOver']) hook(t.chauffeur, k, null); }
    if (F.ai && !hooked.has(F.ai)) { hooked.add(F.ai); hook(F.ai, 'drive', null); }
    offQuad();
    for (const c of [v, bought()]) if (c && (c.driver === 'ai' || c.kinematic) && heads(c)) free(c);
  };
}
