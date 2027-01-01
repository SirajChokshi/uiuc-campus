import { friendlyRole } from '../../peaceful-missions/jobs/people.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { Role, ThingKind, ThingOpts } from '../api.ts';
import type { Registry } from '../registry.ts';
import { leftAs, watchFireProps } from '../props/hard-real-props/fire.ts';
import { enrolled, enrol, held, roster, safe, xz } from './enrol.ts';
import { isPatrol, patrolCast, type Casting } from './patrol.ts';
import { crewCast, isCrew } from './rescue.ts';

type AnyShift = Shift<unknown>;
interface Named { name?: string; look?: Appearance; who?: { name?: string } }
interface Cast { calls?: Named[]; legs?: Named[]; list?: Named[] }
interface Inner { loose?: { o: Object3D; p: XZ } }

const ROLES: Record<string, Role> = { paramedic: 'client', furniture_delivery: 'client', pursuit: 'foe', firefighter: 'extra', parade_escort: 'extra' };
const RIDING = new Set<string>(['drive', 'ride', 'ride_stand', 'car_enter', 'car_exit']);

const boarding = new WeakSet<Figure>();
const cast = new WeakMap<Figure, { c: Casting; real: Registry }>();
const kindOf = (sh: AnyShift): string => sh.s.activity?.kind ?? '';

export function partOf(sh: AnyShift, look: Appearance, anim: string): { role: Role; name?: string } {
  const kind = kindOf(sh), plan = (sh.L ?? {}) as Cast;
  const same = (list?: Named[]) => list?.find((q) => q.look === look);
  switch (kind) {
    case 'paramedic': {
      const c = same(plan.calls);
      if (c || anim === 'sit_ground') return { role: 'client', name: c?.name };
      return { role: 'ally', name: 'Nurse' };
    }
    case 'furniture_delivery': return { role: 'client', name: same(plan.legs)?.name };
    case 'pursuit': { const n = same(plan.list)?.who?.name?.replace(/^the /, ''); return { role: 'foe', name: n && n[0].toUpperCase() + n.slice(1) }; }
    default: return { role: ROLES[kind] ?? 'extra' };
  }
}

export function openShift(sh: AnyShift) {
  if (!roster(sh.s.ctx)) return;
  watchFireProps(sh);
  const take = sh.takeIn.bind(sh);
  sh.takeIn = (f, goal, speed, done) => {
    enrolled(f.ch)?.resume();
    boarding.add(f);
    take(f, goal, speed, () => { boarding.delete(f); done(); });
  };
}

export function shiftPerson(sh: AnyShift, f: Figure, look: Appearance) {
  if (!roster(sh.s.ctx)) return;
  const c = safe(() => (isPatrol(sh) ? patrolCast(sh, f, look) : isCrew(sh) ? crewCast(sh, f) : (sh as { casting?(f: Figure, look: Appearance): Casting | undefined }).casting?.(f, look)));
  if (c) cast.set(f, { c, real: roster(sh.s.ctx)!.real as Registry });
  const { role: asked, name } = c ?? partOf(sh, look, f.anim), role = friendlyRole(asked);
  let home: XZ | undefined, back: (() => XZ) | undefined;
  const plain = () => {
    if (f.carried || f.each || f.lift > 0.05 || f.ch.object.parent !== sh.root || RIDING.has(f.anim)) return false;
    if (boarding.has(f)) { if (f.goal) return false; boarding.delete(f); }
    return true;
  };
  const p = enrol(sh.s.ctx, f.ch, {
    role, name, look: f.ch.appearance && !f.ch.appearance.gender && look.gender ? { ...f.ch.appearance, gender: look.gender, role: look.role } : f.ch.appearance ?? look, activity: sh.s.activity ?? null,
    touchable: c?.open ? () => c.open!(plain()) : plain,
    seize: () => { c?.seize?.(); home = f.goal ? (f.goal === back ? home : undefined) : [f.p[0], f.p[1]]; },
    resume: (at, yaw) => {
      f.handBack(xz(at), yaw);
      if (c?.resume?.()) return;
      const to = home;
      if (to && !f.goal && !f.carried && Math.hypot(f.p[0] - to[0], f.p[1] - to[1]) > 1.5 && sh.s.sites?.clearLine?.(f.p, to) !== false) f.walk((back = () => to), 1.6, undefined, f.anim);
    },
  });
  if (p && c?.bound) safe(() => c.bound!(p));
}

export function figureHeld(f: Figure) {
  if (!held(f.ch)) return false;
  const k = cast.get(f), plain = !f.carried && !f.each;
  if (k?.c.keeps ? k.c.keeps(plain) : plain) return true;
  const p = enrolled(f.ch);
  if (p) k?.real.part?.(p);
  p?.resume();
  return false;
}

const PROPS: Record<string, [ThingKind, string, string?]> = {
  box: ['gear', 'box', 'Dropped box'],
  dresser: ['gear', 'dresser'], bookshelf: ['gear', 'bookshelf'], fishtank: ['gear', 'fishtank'], cake: ['gear', 'cake'], dishes: ['gear', 'crate'], tv: ['gear', 'tv'],
  balloons: ['scenery', 'balloons'], tent: ['scenery', 'tent', 'Medic tent'],
  debris: ['gear', 'debris'], pallets: ['gear', 'pallets'], skip: ['gear', 'dumpster'], hydrant: ['gear', 'hydrant'],
};

function follow(sh: AnyShift, o: Object3D) {
  const r = roster(sh.s.ctx)!, inner = sh as unknown as Inner;
  r.during(() => {
    if (!o.parent || !sh.s.live) return false;
    const t = r.real.find(o);
    if (!t || !('object' in t)) return true;
    if (inner.loose?.o !== o) return false;
    const at = t.position;
    inner.loose.p[0] = at.x; inner.loose.p[1] = at.z;
    return true;
  });
}

export function shiftProp(sh: AnyShift, o: Object3D, name: string) {
  const r = roster(sh.s.ctx);
  if (!r) return;
  const fire = kindOf(sh) === 'firefighter';
  const [kind, what, label] = PROPS[name] ?? [fire ? 'gear' : 'scenery', name];
  const opts: ThingOpts = { kind, what, name: label, activity: sh.s.activity ?? null };
  if (kind === 'gear') {
    if (name !== 'box') opts.restore = 8;
    if (name === 'box' || (fire && name !== 'hydrant')) opts.judge = () => true;
    if (name === 'box') safe(() => follow(sh, o));
  }
  safe(() => r.prop(o, opts));
}

export function leftProp(sh: AnyShift, o: Object3D) {
  const r = roster(sh.s.ctx);
  if (!r || leftAs(o) === null) return;
  const name = (o.name || o.children[0]?.name || '').replace(/^jobs-/, '');
  safe(() => r.prop(o, { kind: 'scenery', what: leftAs(o) ?? PROPS[name]?.[1] ?? (name || 'crate'), activity: sh.s.activity ?? null, restore: undefined, judge: undefined }, 0.3));
}
