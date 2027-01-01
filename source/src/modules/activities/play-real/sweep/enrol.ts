import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance, Character } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { ActivityInfo } from '../../api.ts';
import { roleAmong } from '../../persona.ts';
import { ahead } from '../cast/gender.ts';
import type { Offence, Person, PersonOpts, RealService, Role, Thing, ThingOpts } from '../api.ts';

export interface Casting {
  source: string;
  role: Role;
  name?: string;
  look?: Appearance;
  activity?: ActivityInfo | null;
  touchable?: () => boolean;
  take?: () => void;
  follow?: (at: V3, yaw: number) => void;
  back?: (at: V3, yaw: number) => void;
  judge?: (o: Offence) => boolean | void;
}

export class Hold {
  person: Person | null = null;
  cast: Casting;
  gone = false;
  constructor(cast: Casting) { this.cast = cast; }

  get held() { return !this.gone && !!this.person?.seized; }
  get busy() { const p = this.person; return !this.gone && !!p && !p.yielding && (p.seized || !!p.hurt); }

  keep() { const p = this.person; if (p?.seized && !this.gone) this.cast.follow?.(p.position, p.yaw); }
  drop() { if (this.gone) return; this.gone = true; this.person?.remove(); }
}

export class Roster {
  real: RealService;
  ctx: Ctx;
  holds = new Set<Hold>();
  private clock = 0;
  private waits: { ok: () => boolean; f: () => void }[] = [];
  constructor(ctx: Ctx, real: RealService) { this.ctx = ctx; this.real = real; if (ctx.scene) scenes.set(ctx.scene, this); }
  when(ok: () => boolean, f: () => void) { this.waits.push({ ok, f }); }

  activity(id: string): ActivityInfo | null {
    const now = this.real.activity();
    if (now?.id === id) return now;
    const A = this.ctx.services.activities as { acts?: readonly ActivityInfo[]; list?: readonly ActivityInfo[] } | undefined;
    return A?.acts?.find((a) => a.id === id) ?? A?.list?.find((a) => a.id === id) ?? null;
  }

  enrol(who: Actor | Character | null | undefined, cast: Casting): Hold | null {
    if (!who) return null;
    const h = new Hold(cast), body = 'object' in who ? who as Character : null;
    const o: PersonOpts = { role: cast.role, source: cast.source };
    const look = body?.appearance ?? cast.look;
    if (look) o.look = ahead(look, cast.name, cast.role, undefined, cast.source === 'encounters');
    if (look && cast.look?.gender && cast.look.role) o.look = ahead({ ...look, gender: body?.gender ?? look.gender ?? cast.look.gender, role: roleAmong(cast.look.role, look.role) }, cast.name, cast.role, undefined, cast.source === 'encounters');
    if (cast.name) o.name = cast.name;
    if (cast.activity !== undefined) o.activity = cast.activity;
    if (cast.judge) o.judge = cast.judge;
    if (cast.touchable) o.touchable = cast.touchable;
    if (body) { o.seize = () => cast.take?.(); o.resume = (at, yaw) => { if (!h.gone) cast.back?.(at, yaw); }; }
    h.person = this.real.person(who, o);
    if (!h.person) return null;
    this.holds.add(h);
    return h;
  }

  thing(o: Object3D | null | undefined, opts: ThingOpts): Thing | null { return o ? this.real.thing(o, opts) : null; }
  forget(o: Object3D | null | undefined) { if (o) this.real.find(o)?.remove(); }

  update(dt: number) {
    if (this.waits.length) this.waits = this.waits.filter((w) => { if (!w.ok()) return true; w.f(); return false; });
    for (const h of this.holds) if (h.held) h.keep();
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.5;
    for (const h of this.holds) {
      const p = h.person!;
      if (p.body && !p.body.object.parent && !p.released) h.drop();
      if (h.gone || !p.alive) { h.gone = true; this.holds.delete(h); }
    }
  }
}

const top = (o: Object3D) => { let p = o; while (p.parent) p = p.parent; return p; };

const rosters = new WeakMap<RealService, Roster>();
const scenes = new WeakMap<Object3D, Roster>();
export const rosterOf = (o: Object3D) => scenes.get(top(o)) ?? null;
export function roster(ctx: Ctx | undefined | null): Roster | null {
  const real = ctx?.services?.real;
  if (!real) return null;
  let r = rosters.get(real);
  if (!r) rosters.set(real, (r = new Roster(ctx!, real)));
  return r;
}

export type Loose = any;

export function after(proto: Loose, name: string, then: (self: Loose, out: Loose, args: Loose[]) => void) {
  const f = proto?.[name];
  if (typeof f !== 'function') return;
  proto[name] = function (this: Loose, ...args: Loose[]) { const out = f.apply(this, args); then(this, out, args); return out; };
}
export function unless(proto: Loose, name: string, when: (self: Loose) => boolean, instead?: unknown) {
  const f = proto?.[name];
  if (typeof f !== 'function') return;
  proto[name] = function (this: Loose, ...args: Loose[]) { return when(this) ? instead : f.apply(this, args); };
}
export function before(proto: Loose, name: string, first: (self: Loose, args: Loose[]) => void) {
  const f = proto?.[name];
  if (typeof f !== 'function') return;
  proto[name] = function (this: Loose, ...args: Loose[]) { first(this, args); return f.apply(this, args); };
}
