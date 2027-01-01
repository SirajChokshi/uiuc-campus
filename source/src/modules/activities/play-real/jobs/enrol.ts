import { ahead } from '../cast/gender.ts';
import { shield, shielded } from '../../peaceful-missions/jobs/people.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Person, PersonOpts, RealService, Role, Thing, ThingOpts } from '../api.ts';

export const SOURCE = 'jobs';
export const xz = (p: { x: number; z: number }): XZ => [p.x, p.z];

export interface Spec extends PersonOpts { role: Role }

interface Watch { p: Person; a: Actor; back?: (at: V3, yaw: number) => void; busy: boolean; calm: number }
interface Prop { o: Object3D; root: Object3D | null; opts: ThingOpts; t?: Thing | null; wait: number; last: V3 }

const people = new WeakMap<object, Person>();
const busy = (p: Person) => {
  if (p.seized) return true;
  const a = p.actor;
  if (!a) return false;
  return p.hurt ?? (a.state === 'hurt' || a.state === 'down');
};

export class Roster {
  real: RealService;
  private watched: Watch[] = [];
  private props: Prop[] = [];
  private jobs: ((dt: number) => boolean)[] = [];
  private sweep = 0;
  constructor(real: RealService) { this.real = real; }

  enrol(who: Actor | Character, spec: Spec): Person | null {
    const had = people.get(who);
    if (had?.alive) return had;
    const prior = this.real.find(who) as Person | null;
    if (prior && (prior.role === 'exempt' || prior.released)) return prior;
    const was: PersonOpts = prior ? { ...prior.opts } : {};
    const opts: PersonOpts = { ...spec };
    if (!prior?.source) opts.source = SOURCE;
    if (!opts.name) delete opts.name;
    if ((prior?.look && !(prior as { unlooked?: boolean }).unlooked) || !opts.look) delete opts.look;
    if (was.touchable && spec.touchable) opts.touchable = () => was.touchable!() && spec.touchable!();
    if (was.seize && spec.seize) opts.seize = () => { was.seize!(); spec.seize!(); };
    const actor = !('object' in who);
    if (actor) delete opts.resume;
    else if (was.resume && spec.resume) opts.resume = (at, yaw) => { was.resume!(at, yaw); spec.resume!(at, yaw); };
    if (opts.look) opts.look = ahead(opts.look, opts.name, opts.role ?? 'client');
    const p = this.real.person(who, opts);
    if (!p) return null;
    if (shielded((p.activity ?? spec.activity ?? this.real.activity())?.id)) shield(p);
    people.set(who, p);
    if (p.body) people.set(p.body.object, p);
    if (p.actor && spec.resume) this.watched.push({ p, a: p.actor, back: spec.resume, busy: false, calm: 0 });
    return p;
  }

  prop(o: Object3D, opts: ThingOpts, wait = 0.1) {
    const known = this.props.find((q) => q.o === o);
    if (known) {
      Object.assign(known.opts, opts);
      if (known.t?.alive) { Object.assign(known.t.opts, opts); if (opts.kind) known.t.kind = opts.kind; }
      return;
    }
    this.props.push({ o, root: o.parent, opts: { ...opts, source: SOURCE }, wait, last: { x: o.position.x, y: o.position.y, z: o.position.z } });
  }
  now(o: Object3D, opts: ThingOpts): Thing | null {
    const t = this.real.thing(o, { ...opts, source: SOURCE });
    if (t) this.props.push({ o, root: o.parent, opts, t, wait: 0, last: { x: 0, y: 0, z: 0 } });
    return t;
  }

  during(f: (dt: number) => boolean) { this.jobs.push(f); }

  update(dt: number) {
    if (this.jobs.length) this.jobs = this.jobs.filter((f) => f(dt));
    for (let i = this.watched.length - 1; i >= 0; i--) {
      const w = this.watched[i];
      if (!w.p.alive || w.p.released) { this.watched.splice(i, 1); continue; }
      if (busy(w.p)) { w.busy = true; w.calm = 0; continue; }
      if (!w.busy || (w.calm += 1) < 2) continue;
      w.busy = false;
      const s = w.a.state, q = w.a.position;
      if (!w.a.vehicle && (s === undefined || s === 'idle' || s === 'walk' || s === 'follow')) safe(() => w.back?.({ x: q.x, y: q.y, z: q.z }, w.a.yaw));
    }
    if (!this.props.length) return;
    this.sweep -= dt;
    const all = this.sweep <= 0;
    if (all) this.sweep = 0.25;
    for (let i = this.props.length - 1; i >= 0; i--) {
      const q = this.props[i];
      if (q.t === undefined) {
        if (!inWorld(q.o)) { this.props.splice(i, 1); continue; }
        const at = q.o.position, moved = Math.abs(at.x - q.last.x) + Math.abs(at.y - q.last.y) + Math.abs(at.z - q.last.z) > 1e-4;
        if (moved) { q.last.x = at.x; q.last.y = at.y; q.last.z = at.z; q.wait = Math.max(q.wait, 0.1); continue; }
        if ((q.wait -= dt) > 0) continue;
        q.root = q.o.parent;
        q.t = this.real.thing(q.o, q.opts);
        if (!q.t) this.props.splice(i, 1);
      } else if (all && (!q.t?.alive || !inWorld(q.o) || (q.root && !inWorld(q.root)))) {
        q.t?.remove();
        this.props.splice(i, 1);
      }
    }
  }
}

function inWorld(o: Object3D | null) {
  while (o?.parent) o = o.parent;
  return (o as { isScene?: boolean } | null)?.isScene === true;
}

const rosters = new WeakMap<RealService, Roster>();
export function rosterOf(real: RealService): Roster {
  let r = rosters.get(real);
  if (!r) rosters.set(real, (r = new Roster(real)));
  return r;
}
export const roster = (ctx: Ctx | undefined): Roster | undefined => { const real = ctx?.services?.real; return real ? rosterOf(real) : undefined; };

export function safe<T>(f: () => T): T | undefined {
  try { return f(); } catch (e) { console.warn('[real] jobs', e); return undefined; }
}

export function enrol(ctx: Ctx, who: Actor | Character | null | undefined, spec: Spec): Person | null {
  const r = who && roster(ctx);
  return (r && safe(() => r.enrol(who!, spec))) || null;
}
export const enrolled = (who: object | null | undefined): Person | undefined => (who ? people.get(who) : undefined);
export const held = (who: object | null | undefined) => { const p = who && people.get(who); return !!p && p.alive && busy(p); };
export function letGo(ctx: Ctx | undefined, who: object | null | undefined) {
  const p = enrolled(who);
  if (!p?.alive || !busy(p)) return;
  if (p.ped) safe(() => ctx?.services.player?.melee?.release(p.ped!));
  p.resume();
}
export function forget(who: object | null | undefined) { if (who) { people.get(who)?.remove(); people.delete(who); } }

export function goHome(a: Actor, home: XZ, pose?: Anim, slack = 1) {
  if (a.state && a.state !== 'idle') return;
  const settle = () => { if (a.state !== 'removed' && !held(a) && pose) a.play(pose); };
  if (Math.hypot(a.position.x - home[0], a.position.z - home[1]) <= slack) { settle(); return; }
  void a.walkTo(home, { speed: 1.6 }).then((ok) => { if (ok) settle(); });
}
