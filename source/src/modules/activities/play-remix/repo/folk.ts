import { ownRide } from '../../../../core/peaceful-borrow/borrow.ts';
import { shield } from '../../peaceful-missions/jobs/people.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { type Anim, type Appearance, type CharactersService, roleGender } from '../../../characters/api.ts';
import type { Actor, DismissOptions } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { Person } from '../../play-real/api.ts';
import type { Folk, FolkOpts } from './contract.ts';
import { questWorld } from '../../play-world/index.ts';
import { sendOff } from '../../play-world/garage/keep.ts';
import { actorOf, bodyFits, type CastLook, castNameFor, keepLook, wore } from '../persona.ts';
import { folkLook } from './people.ts';

const xz = (p: { x: number; z: number }): XZ => [p.x, p.z];

export const fits = (a: Actor, look: CastLook, C?: CharactersService) => bodyFits(a, look, C) && (!roleGender(look.role) || !a.role || a.role === look.role);

export class Body implements Folk {
  readonly name: string;
  readonly actor: Actor;
  readonly look: CastLook;
  gone = false;
  private who: Person | null;
  private seat: Vehicle | null = null;
  private boarding = -1;
  private order = 0;
  private again: (() => void) | null = null;
  private out: (() => void) | null = null;
  private leaving = -1;
  private knocked = false;

  private ctx: Ctx;

  private constructor(ctx: Ctx, a: Actor, o: FolkOpts, look: CastLook) {
    this.ctx = ctx; this.actor = a; this.look = look; this.name = o.name ?? o.who?.name ?? '';
    this.who = ctx.services.real?.person(a, {
      role: o.role ?? 'client', name: this.name || undefined, look, ...(ctx.services.real.activity?.() ? { activity: ctx.services.real.activity() } : {}),
      touchable: () => !this.actor.vehicle && this.boarding < 0,
      resume: () => { if (!this.gone) this.again?.(); },
    }) ?? null;
    shield(this.who);
  }

  static look(ctx: Ctx, o: FolkOpts, fallback: Appearance) { return folkLook(o, fallback, ctx.services.characters); }
  static actor(ctx: Ctx, at: XZ, yaw: number, o: FolkOpts, plain: Appearance): Actor | null {
    const look = keepLook(plain, { role: o.who?.role || 'owner', name: o.name ?? o.who?.name, gender: o.who?.gender }, ctx.services.characters);
    try {
      const a = ctx.services.pedestrians?.spawnActor?.(at, yaw, { ...actorOf(look), gender: look.gender, role: look.role, anim: o.anim ?? 'idle', name: o.name ?? o.who?.name, indoor: false, greet: false, unseen: o.unseen ?? true }) ?? null;
      wore(a, look);
      return a;
    } catch (e) { console.warn('[activities] pickup person', e); return null; }
  }
  static make(ctx: Ctx, at: XZ, yaw: number, o: FolkOpts, fallback: Appearance, keep?: (make: () => Actor | null, look: CastLook) => Actor | null): Body | null {
    const look = Body.look(ctx, o, fallback);
    if (o.name) o = { ...o, name: castNameFor(look.gender, look.seed ?? 0, o.name) };
    const make = () => Body.actor(ctx, at, yaw, o, look);
    let a = keep ? keep(make, look) : make();
    if (a && !fits(a, look, ctx.services.characters)) { a.remove(); a = keep ? keep(make, look) : make(); }
    return a ? new Body(ctx, a, o, look) : null;
  }
  release() { this.gone = true; this.again = null; this.order++; }

  get at(): XZ { return xz(this.actor.position); }
  get hurt() { const s = this.actor.state; return !!this.who?.hurt || !!this.who?.seized || s === 'hurt' || s === 'down'; }
  get riding() { return !!this.seat && this.boarding < 0 && this.leaving < 0; }

  play(anim: Anim, seconds?: number) { if (!this.gone && !this.hurt && !this.actor.vehicle) this.actor.play(anim, seconds); }
  face(p: XZ) { if (!this.gone && !this.hurt && !this.actor.vehicle) this.actor.face(p); }
  bubble(text: string) { if (!this.gone && !this.hurt) this.actor.say(text); }

  walk(to: XZ, o: { run?: boolean; then?: () => void; anim?: Anim } = {}) {
    if (this.gone) return;
    const n = ++this.order;
    this.again = () => this.walk(to, o);
    if (this.hurt) return;
    void this.actor.walkTo(to, { run: o.run, within: 0.8 }).then((ok) => {
      if (this.gone || n !== this.order) return;
      if (!ok && this.hurt) return;
      this.again = null;
      if (o.anim) this.play(o.anim);
      o.then?.();
    });
  }

  follow() {
    if (this.gone) return;
    this.order++;
    this.again = () => this.follow();
    if (!this.hurt) this.actor.follow(() => this.playerAt(), { gap: 2.2 });
  }
  playerAt: () => XZ = () => this.at;

  board(v: Vehicle) {
    if (this.gone || this.seat === v) return;
    this.order++; this.seat = v; this.boarding = 0; this.leaving = -1;
    this.again = () => { if (this.seat === v && this.boarding >= 0) this.climb(v); };
    if (!this.hurt) this.climb(v);
  }
  private climb(v: Vehicle) {
    const a = this.actor;
    if (!a.enter) { this.boarding = 99; return; }
    a.play('idle');
    void ownRide(a, v).enter!(v, { seat: 'passenger', role: 'companion', run: dist(this.at, xz(v.position)) > 5 }).then((ok) => {
      if (!ok && this.seat === v && this.boarding >= 0 && !this.gone && !this.hurt) this.boarding = Math.max(this.boarding, 6);
    });
  }

  alight(then?: () => void) {
    if (this.gone) return;
    const v = this.seat;
    this.again = null; this.order++;
    if (!v || !this.actor.vehicle || !this.actor.exit) { this.seat = null; this.boarding = -1; this.actor.stop(); then?.(); return; }
    this.boarding = -1; this.leaving = 0; this.out = then ?? null;
    void this.actor.exit().then(() => this.stood());
  }
  private stood() {
    if (this.leaving < 0) return;
    this.leaving = -1; this.seat = null;
    const f = this.out; this.out = null;
    if (!this.gone) f?.();
  }

  tick(dt: number) {
    if (this.gone) return;
    const a = this.actor, v = this.seat;
    if (a.state === 'removed') { this.gone = true; return; }
    if (!this.who) { const hurt = this.hurt; if (this.knocked && !hurt) this.again?.(); this.knocked = hurt; }
    if (v && this.boarding >= 0) {
      if (a.vehicle === v && a.state === 'ride') { this.boarding = -1; this.again = null; return; }
      if (this.hurt) return;
      this.boarding += dt;
      if (this.boarding > (a.vehicle === v ? 9 : 7) || (this.boarding > 2.5 && !a.vehicle && Math.abs(v.speed) > 4)) {
        this.boarding = -1; this.again = null;
        if (a.enter) { a.stop(); void ownRide(a, v).enter!(v, { seat: 'passenger', role: 'companion', instant: true }); }
      }
    } else if (this.leaving >= 0 && (this.leaving += dt) > 6) {
      if (a.vehicle) void a.exit?.({ instant: true });
      this.stood();
    }
  }

  leave(o: DismissOptions & { bye?: Anim } = {}) {
    if (this.gone) return;
    const a = this.actor;
    if (o.bye) this.play(o.bye);
    this.gone = true; this.again = null; this.order++;
    const bye = { delay: o.delay ?? (o.bye ? 2 : 0), run: o.run, speed: o.speed, to: o.to };
    if (sendOff(a, bye)) return;
    if (a.dismiss) void a.dismiss(bye); else questWorld(this.ctx).letGo(a);
  }
  remove() {
    if (this.gone) return;
    this.gone = true; this.again = null;
    const w = questWorld(this.ctx);
    if (!w.seen(this.at, 1)) this.actor.remove();
    else if (!sendOff(this.actor)) w.letGo(this.actor);
  }
}
