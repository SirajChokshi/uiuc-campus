import type { Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { ActivityInfo } from '../api.ts';
import type { Person, PersonOpts, Role, Thing, ThingKind, ThingOpts } from '../play-real/api.ts';
import { castName, shownLook } from './persona.ts';

type Loose<T> = { -readonly [K in keyof T]: T[K] };
interface Was { activity: ActivityInfo | null; role?: Role; kind?: ThingKind; judge?: PersonOpts['judge'] }

const actorOf = (it: any): Actor | null => (it && typeof it === 'object' ? (typeof it.walkTo === 'function' ? it : typeof it.a?.walkTo === 'function' ? it.a : null) : null);
const objectOf = (it: any): Object3D | null => (it?.isObject3D ? it : it?.object?.isObject3D && !('control' in it) ? it.object : it?.root?.isObject3D ? it.root : null);

export class Ties {
  private ctx: Ctx;
  private was = new WeakMap<object, Was>();
  constructor(ctx: Ctx) { this.ctx = ctx; }
  private get real() { return this.ctx.services?.real; }

  enrol(it: unknown, o: { real?: PersonOpts | ThingOpts | false; source: string; activity: ActivityInfo | null }) {
    const R = this.real;
    if (!R || o.real === false) return;
    const a = actorOf(it);
    if (a) { if (o.real || !R.find(a)) R.person(a, { source: o.source, ...(R.find(a) ? {} : { activity: o.activity }), ...(o.real as PersonOpts), ...this.look(a, o.real as PersonOpts | undefined) }); return; }
    const obj = objectOf(it);
    if (obj && o.real && !R.find(obj)) R.thing(obj, { source: o.source, activity: o.activity, ...(o.real as ThingOpts) });
  }

  of(a: Actor): PersonOpts | undefined {
    const p = this.real?.find(a) as Person | null | undefined;
    if (!p) return undefined;
    const w = this.was.get(p);
    const look = p.look || a.gender ? shownLook(a, p.look, { name: p.name, role: p.role }, this.ctx.services.characters) : p.look;
    return { ...p.opts, role: w?.role ?? p.role, name: p.name || undefined, source: p.source, look, judge: p.opts.judge ?? w?.judge };
  }
  retie(a: Actor, o: PersonOpts, activity: ActivityInfo | null) { this.real?.person(a, { ...o, ...this.look(a, o), activity }); }

  private look(a: Actor, o?: PersonOpts): PersonOpts {
    if (!o?.look && !a.gender) return {};
    const name = o?.name ?? a.name, look = shownLook(a, o?.look, { name, role: o?.role ?? 'extra' }, this.ctx.services.characters);
    return { look, ...(o?.name ? { name: castName(o.name, look) } : {}) };
  }

  private tied(it: unknown): (Person | Thing)[] {
    const R = this.real;
    if (!R) return [];
    const a = actorOf(it);
    if (a) { const p = R.find(a); return p ? [p] : []; }
    const obj = objectOf(it);
    if (!obj || (!R.things.length && !R.people.length)) return [];
    const out: (Person | Thing)[] = [];
    const under = (o: Object3D | undefined) => { for (let q: Object3D | null | undefined = o; q; q = q.parent) if (q === obj) return true; return false; };
    for (const t of R.things) if (under(t.object)) out.push(t);
    for (const p of R.people) if (p.body && under(p.body.object)) out.push(p);
    return out;
  }

  rest(it: unknown) {
    for (const s of this.tied(it)) {
      if (this.was.has(s)) continue;
      const w: Was = { activity: s.activity, judge: s.opts.judge };
      this.was.set(s, w);
      (s as Loose<Person | Thing>).activity = null;
      delete s.opts.judge;
      if ('role' in s) { w.role = s.role; if (s.role === 'foe' || s.role === 'ally' || s.role === 'client') s.role = 'extra'; }
      else { w.kind = s.kind; if (s.kind === 'gear') s.kind = 'scenery'; }
    }
  }

  rejoin(it: unknown, activity: ActivityInfo | null) {
    const R = this.real;
    if (!R) return true;
    const all = this.tied(it);
    if (all.some((s) => 'role' in s && (s.released || s.hurt || (s.seized && !s.yielding)))) return false;
    for (const s of all) {
      const w = this.was.get(s);
      this.was.delete(s);
      const to = activity ?? w?.activity ?? null;
      if ('role' in s) {
        if (s.seized) s.resume();
        if (w?.role) s.role = w.role;
        if (w?.judge && !s.opts.judge) s.opts.judge = w.judge;
        (s as Loose<Person>).activity = to;
        continue;
      }
      const kind = w?.kind ?? s.kind, opts: ThingOpts = { ...s.opts, kind, activity: to, judge: s.opts.judge ?? w?.judge };
      if (s.down) { s.remove(); R.thing(s.object, opts); continue; }
      s.kind = kind; s.opts.judge = opts.judge;
      (s as Loose<Thing>).activity = to;
    }
    return true;
  }

  forget(it: unknown) { for (const s of this.tied(it)) if (!('role' in s)) s.remove(); }
}
