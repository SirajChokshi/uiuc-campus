import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { refuseBy } from '../../../core/peaceful-vehicles.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character, Gender } from '../../characters/api.ts';
import { settle } from './cast/gender.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import type { ActivityInfo } from '../api.ts';
import type { Offence, Person, PersonOpts, RealService, Role, RunAccess, Thing, ThingKind, ThingOpts } from './api.ts';
import { shieldActor } from '../peaceful-people/actor.ts';
import { refusedOffence, shieldPerson } from '../peaceful-people/registry.ts';
import { may, spares } from '../peaceful-people/rules.ts';
import { passes } from './hard-play-realsweep/rules.ts';
import { seen, Stray } from './stray.ts';

const tmp = new Vector3(), turn = new Quaternion();
const world = (o: Object3D, out: V3) => { o.getWorldPosition(tmp); out.x = tmp.x; out.y = tmp.y; out.z = tmp.z; return out; };
const shown = (o: Object3D) => { for (let p: Object3D | null = o; p; p = p.parent) { if (!p.visible) return false; if (!p.parent) return (p as { isScene?: boolean }).isScene === true; } return false; };
const rooted = (o: Object3D) => { let p = o; while (p.parent) p = p.parent; return (p as { isScene?: boolean }).isScene === true; };
const heading = (o: Object3D | null) => {
  if (!o || (o as { isScene?: boolean }).isScene) return 0;
  if (!o.parent || (o.parent as { isScene?: boolean }).isScene) return o.rotation.y;
  o.getWorldQuaternion(turn); tmp.set(0, 0, -1).applyQuaternion(turn);
  return Math.atan2(-tmp.x, -tmp.z);
};
const guard = <T>(f: () => T, or: T): T => { try { return f(); } catch (e) { console.warn('[real]', e); return or; } };

const FRESH = 6;
const LONGEST = 150;
const ADRIFT = 5;

export interface Keeper { open(): boolean; hurt(): boolean; keep(): boolean; drop(): void }

class One implements Person {
  id: number; role: Role; name: string; source: string; look: PersonOpts['look']; activity: ActivityInfo | null;
  actor: Actor | null; body: Character | null; opts: PersonOpts; alive = true; seized = false; released = false; yielding = false; hits = 0; era = 0;
  keeper: Keeper | null = null;
  struckAt = -1e9;
  staged = false;
  bowled = false;
  private step: ((dt: number) => void) | null = null; private gate: ((dt: number) => void) | null = null; private undriven = false;
  private reg: Registry; private at: V3 = { x: 0, y: 0, z: 0 }; private turn = 0;
  private heldFor = 0; private idle = 0; private stray: Stray | null = null; private dispose: (() => void) | null = null;
  constructor(reg: Registry, who: Actor | Character, o: PersonOpts) {
    this.reg = reg; this.id = ++reg.seq; this.opts = o;
    this.body = 'object' in who ? who : null; this.actor = this.body ? null : (who as Actor);
    this.role = o.role ?? 'client'; this.name = o.name ?? this.actor?.ped?.name ?? ''; this.source = o.source ?? ''; this.look = o.look ?? this.body?.appearance;
    this.activity = o.activity !== undefined ? o.activity : reg.activity();
    const b = this.body;
    this.unlooked = !this.look;
    if (this.look) this.settle();
    if (b && reg.live && typeof b.dispose === 'function') {
      const dispose = (this.dispose = b.dispose.bind(b));
      b.dispose = () => {
        if (this.released) return;
        if (this.alive && this.retain()) return;
        this.dispose = null; b.dispose = dispose;
        this.end(); dispose();
      };
    }
  }
  unlooked = false;
  get gender(): Gender | undefined { return this.look?.gender; }
  settle() {
    const s = settle(this.body ?? this.actor!, this.look, this.name, this.role, this.id, this.reg.ctx?.services?.characters, this.source === 'encounters');
    this.look = s.look; this.name = s.name;
    if (this.opts.look) this.opts.look = s.look;
  }
  adoptLook(look: PersonOpts['look']) {
    if (!look || (this.look && !this.unlooked)) return;
    this.look = look; this.unlooked = false;
    this.settle();
  }
  get ped(): Ped | null { return this.actor?.ped ?? null; }
  get position(): V3 {
    if (this.actor) return this.actor.position;
    if (this.stray) return this.stray.at;
    return this.seized || (this.released && !this.body!.object.parent) ? this.at : world(this.body!.object, this.at);
  }
  get yaw() { return this.actor ? this.actor.yaw : this.stray ? this.stray.yaw : this.seized ? this.turn : heading(this.body!.object); }
  get hurt() { return this.alive && (this.keeper ? this.keeper.hurt() : this.actor ? this.actor.state === 'hurt' || this.actor.state === 'down' : this.seized); }
  banish() { if (this.alive) this.reg.banish(this); }
  get ownFight() { return may('engage') && !this.released && (this.opts.ownFight ?? this.staged); }
  get fresh() { return this.reg.now - this.struckAt < FRESH; }
  touchable() {
    if (!this.alive || this.role === 'exempt') return false;
    if (!this.released && this.opts.touchable && !guard(this.opts.touchable, false)) return false;
    if (this.actor) return !this.actor.vehicle && this.actor.state !== 'removed' && this.actor.state !== 'board' && (!this.keeper || this.keeper.open());
    return shown(this.body!.object);
  }
  seize() {
    if (spares('seize')) return false;
    if (this.seized) return true;
    if (!this.touchable() || (this.body && this.ownFight && !this.bowled)) return false;
    const at = this.position; this.at.x = at.x; this.at.y = at.y; this.at.z = at.z;
    this.turn = this.yaw; this.stray = null; this.seized = true; this.heldFor = 0;
    if (!this.released) guard(() => this.opts.seize?.(), undefined);
    if (this.seized) this.pace();
    return true;
  }
  private pace() {
    const b = this.body as (Character & { driven?: boolean }) | null;
    if (!b || !this.reg.live || typeof b.update !== 'function' || this.gate) return;
    const step = (this.step = b.update); this.undriven = b.driven === false;
    const gate = (b.update = this.gate = (dt: number) => { if (this.gate !== gate) step.call(b, dt); });
  }
  advance(dt: number) { if (this.step && dt > 0) guard(() => this.step!.call(this.body, dt), undefined); }
  private unpace() {
    const b = this.body as (Character & { driven?: boolean }) | null;
    if (!b || !this.step) return;
    if (b.update === this.gate) b.update = this.step;
    if (this.undriven) b.driven = false;
    this.step = this.gate = null;
  }
  place(at: V3, yaw: number) {
    if (!this.seized || !this.body || !Number.isFinite(at.x + at.y + at.z)) return;
    this.at.x = at.x; this.at.y = at.y; this.at.z = at.z; if (Number.isFinite(yaw)) this.turn = yaw; this.hold();
  }
  hold() {
    const o = this.body?.object; if (!o || !this.seized) return;
    if (this.released && !rooted(o)) this.reg.ctx.scene.add(o);
    tmp.set(this.at.x, this.at.y, this.at.z); if (o.parent) o.parent.worldToLocal(tmp);
    o.position.copy(tmp); o.rotation.set(0, this.turn - heading(o.parent), 0);
  }
  resume() {
    if (!this.seized) return;
    const q = this.position, at = { x: q.x, y: q.y, z: q.z }, yaw = this.yaw; this.seized = false; this.idle = 0; this.unpace();
    if (this.alive && !this.released) guard(() => this.opts.resume?.(at, yaw), undefined);
  }
  retain() {
    if (!may('retain')) return false;
    if (!this.reg.live || this.role === 'exempt' || passes(this) || !(this.seized || this.fresh || this.keeper?.hurt())) return false;
    if (this.keeper) { if (!this.keeper.keep()) return false; this.released = true; return true; }
    if (!this.body || !this.dispose) return false;
    const q = this.position; this.at.x = q.x; this.at.y = q.y; this.at.z = q.z;
    if (!this.seized && !seen(this.reg.ctx, this.at)) return false;
    if (!this.seized) this.turn = this.yaw;
    this.released = true; this.idle = 0;
    const o = this.body.object;
    this.reg.ctx.scene.add(o); o.position.set(this.at.x, this.at.y, this.at.z); o.rotation.set(0, this.turn, 0);
    return true;
  }
  tick(dt: number) {
    if (this.seized) { if ((this.heldFor += dt) > LONGEST) this.resume(); return; }
    if (!this.released || !this.body) return;
    if (!this.stray) {
      if ((this.idle += dt) < 0.5) return;
      this.stray = new Stray(this.reg.ctx, this.body, this.at, this.turn);
    }
    if (!this.stray.tick(dt)) this.end();
  }
  remove() { if (!this.alive || this.released) return; if (!this.retain()) this.end(); }
  end() {
    if (!this.alive) return;
    this.alive = false; this.seized = false; this.stray = null; this.unpace();
    this.reg.drop(this);
    if (this.released && this.body && this.dispose) { const d = this.dispose; this.dispose = null; this.body.dispose = d; this.body.object.removeFromParent(); d(); }
  }
}

class Item implements Thing {
  id: number; kind: ThingKind; what: string; name: string; source: string; activity: ActivityInfo | null;
  object: Object3D; home: V3; alive = true; down = false; opts: ThingOpts; hits = 0; era = 0; stood = false; adrift = 0;
  private reg: Registry; private at: V3 = { x: 0, y: 0, z: 0 };
  constructor(reg: Registry, object: Object3D, o: ThingOpts) {
    this.reg = reg; this.id = ++reg.seq; this.object = object; this.opts = o;
    this.kind = o.kind ?? 'scenery'; this.what = o.what ?? (object.name || 'crate'); this.name = o.name ?? ''; this.source = o.source ?? '';
    this.activity = o.activity !== undefined ? o.activity : reg.activity();
    this.home = world(object, { x: 0, y: 0, z: 0 });
    this.stood = rooted(object);
  }
  get position(): V3 { return world(this.object, this.at); }
  remove() { if (!this.alive) return; this.alive = false; this.reg.drop(this); }
}

export class Registry implements RealService {
  seq = 0;
  now = 0;
  people: One[] = [];
  things: Item[] = [];
  readonly ctx: Ctx;
  readonly live: boolean;
  private run: RunAccess; private index = new Map<object, One | Item>();
  private links = new Map<One, object[]>();
  private era = 0; private dt = 0; private sweep = 0;
  adopt?: (p: One) => void;
  part?: (p: Person) => void;
  constructor(ctx: Ctx, run: RunAccess) {
    this.ctx = ctx; this.run = run;
    this.live = !!ctx.services?.player?.position && !!ctx.scene?.isScene && !!ctx.camera;
    ctx.events?.on?.('activity:start', ({ activity }) => {
      this.era++;
      for (const p of [...this.people]) if (p.released && (p.activity?.id === activity.id || !p.activity)) this.banish(p);
    });
    ctx.events?.on?.('activity:end', () => { this.era++; });
  }
  activity() { return this.run.activity(); }
  fail(why: string) { this.run.fail(why); }
  dock(share: number) { this.run.dock(share); }
  person(who: Actor | Character, o: PersonOpts = {}): Person | null {
    if (!who) return null;
    const had = this.index.get(who) as One | undefined;
    if (had) {
      Object.assign(had.opts, o);
      if (o.role) had.role = o.role; if (o.name) had.name = o.name; if (o.source) had.source = o.source;
      if (o.look) { had.look = o.look; had.unlooked = false; } if (o.activity !== undefined) had.activity = o.activity;
      had.settle();
      shieldPerson(this.ctx, this, had);
      return had;
    }
    if (!('object' in who) && who.state === 'removed') return null;
    const p = new One(this, who, { ...o });
    this.people.push(p); this.index.set(who, p);
    if (p.body) this.index.set(p.body.object, p);
    if (p.ped) this.index.set(p.ped, p);
    shieldPerson(this.ctx, this, p);
    if (p.actor) this.adopt?.(p);
    p.settle();
    shieldPerson(this.ctx, this, p);
    this.ctx.events.emit('real:enrolled', { person: p });
    return p;
  }
  link(person: Person, other: Actor | Ped | Character | Object3D) {
    const p = person as One;
    if (!other || !p.alive || this.index.has(other)) return () => {};
    this.index.set(other, p);
    if ('ped' in other && 'walkTo' in other) shieldActor(other as Actor);
    const l = this.links.get(p) ?? []; l.push(other); this.links.set(p, l);
    return () => { if (this.index.get(other) === p) this.index.delete(other); };
  }
  thing(object: Object3D, o: ThingOpts = {}): Thing | null {
    if (!object) return null;
    const had = this.index.get(object) as Item | undefined;
    if (had) return had;
    const t = new Item(this, object, { ...o });
    this.things.push(t); this.index.set(object, t);
    this.ctx.events.emit('real:enrolled', { thing: t });
    return t;
  }
  find(who: Actor | Ped | Character | Object3D | null | undefined): Person | Thing | null {
    if (!who) return null;
    const hit = this.index.get(who); if (hit) return hit;
    const id = (who as Ped).id;
    return typeof id === 'number' ? this.people.find((p) => p.ped === who || p.ped?.id === id) ?? null : null;
  }
  near(x: number, z: number, r: number): Person[] {
    const out: Person[] = [];
    for (const p of this.people) { const q = p.position; if ((q.x - x) ** 2 + (q.z - z) ** 2 <= r * r) out.push(p); }
    return out;
  }
  offend(o: Omit<Offence, 'count' | 'activity' | 'at'> & { at?: V3 }): Offence {
    if (o.person && refuseBy(o.cause, o.vehicle, 'mission')) return { ...o, count: 0, activity: this.activity(), at: o.at ?? o.person.position };
    const s = (o.person ?? o.thing) as One | Item | undefined;
    const no = refusedOffence(o, () => this.activity());
    if (no) return no;
    if (s && s.era !== this.era) { s.era = this.era; s.hits = 0; }
    if (o.person) (o.person as One).struckAt = this.now;
    const q = o.at ?? s?.position ?? { x: 0, y: 0, z: 0 };
    const e: Offence = { ...o, count: s ? ++s.hits : 1, activity: this.activity(), at: { x: q.x, y: q.y, z: q.z } };
    this.ctx.events.emit('real:offence', e);
    return e;
  }
  banish(p: One) { p.keeper?.drop(); p.end(); }
  drop(s: One | Item) {
    if (s instanceof One) {
      const i = this.people.indexOf(s); if (i >= 0) this.people.splice(i, 1);
      if (s.actor) this.index.delete(s.actor); if (s.ped) this.index.delete(s.ped);
      if (s.body) { this.index.delete(s.body); this.index.delete(s.body.object); }
      for (const l of this.links.get(s) ?? []) if (this.index.get(l) === s) this.index.delete(l);
      this.links.delete(s);
      this.ctx.events.emit('real:gone', { person: s });
    } else {
      const i = this.things.indexOf(s); if (i >= 0) this.things.splice(i, 1); this.index.delete(s.object);
      this.ctx.events.emit('real:gone', { thing: s });
    }
  }
  update(dt = 0) {
    this.now += dt;
    for (let i = this.people.length - 1; i >= 0; i--) {
      const p = this.people[i];
      if (!p) continue;
      if (p.actor?.state === 'removed') p.end();
      else if (p.seized || p.released) guard(() => p.tick(dt), undefined);
    }
    this.dt = dt;
    if (this.live && this.things.length && (this.sweep += dt) >= 1) { this.forget(this.sweep); this.sweep = 0; }
  }
  private forget(dt: number) {
    for (let i = this.things.length - 1; i >= 0; i--) {
      const t = this.things[i];
      if (!t) continue;
      if (rooted(t.object)) { t.stood = true; t.adrift = 0; continue; }
      if (!t.stood) continue;
      if ((t.adrift += dt) > ADRIFT && !(t.kind === 'exempt' && this.activity())) t.remove();
    }
  }
  lateUpdate(dt = this.dt) { for (const p of this.people) if (p.seized) { p.hold(); p.advance(dt); } this.dt = 0; }
}
export type { One as Enrolled };
