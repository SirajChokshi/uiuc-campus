import { peacefulNoOffer, peacefulStarts } from '../peaceful-start/start.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { Actor, Brawls, Ped } from '../../pedestrians/api.ts';
import type { Lendable, Offered, Offers } from '../brawl/lend.ts';
import type { EngageOptions, MeleeBody, MeleeOutcome, MeleeWho } from '../melee/api.ts';
import type { Foe } from '../melee/foe.ts';
import type { Ground } from '../melee/footing.ts';
import type { Move } from '../melee/rules.ts';
import { carrying } from '../voice/fighter.ts';
import { Adapter, type Surroundings } from './adapter.ts';
import { CastBody } from './cast.ts';
import { rise, type Riser } from './rise.ts';
import type { LentBody, LentSource, MeleeReply } from './api.ts';
import { actorIn, figureOf, holdWrapper, isActor } from './figure.ts';

export interface Lender {
  ctx: Ctx;
  ground: Ground;
  offers: Offers;
  me(): V3;
  foes(): readonly Foe[];
  street(): Brawls | undefined;
  start(o: Offered, b: MeleeBody, ped: Ped, actor: Actor | undefined, heavy: boolean): Foe;
  falling(b: object): boolean;
  stopFall(b: object): void;
}

export type Settled = { foe: Foe } | { reply: Exclude<MeleeOutcome, 'ko'>; ped?: Ped; crime: boolean } | null;

const guard = <T>(f: () => T, or: T): T => { try { return f(); } catch (e) { console.warn('[melee] offer', e); return or; } };
export const isBody = (w: unknown): w is MeleeBody => !!w && (w as MeleeBody).brawler === true;
const sound = (b: MeleeBody) => !!b.position && typeof b.move === 'function' && Number.isFinite(b.position.x + b.position.y + b.position.z);
const takeActor = (L: Lender, ped: Ped) => L.street()?.take(ped, true) ?? null;
const standIn = (b: MeleeBody, c?: Ctx['services']['characters']): Ped => carrying({ id: b.id, position: b.position, get yaw() { return b.yaw; }, get state() { return 'npc'; } }, () => b, c);

export class Lending {
  private L: Lender;
  private env: Surroundings;
  private made = new WeakMap<object, Adapter>();
  private cast = new WeakMap<object, CastBody>();
  private held: Adapter[] = [];
  private from = new WeakMap<Foe, Offered>();

  constructor(L: Lender) {
    this.L = L;
    const S = L.ctx.services;
    this.env = {
      ground: L.ground,
      guess: (x, z, y) => (S.interiors?.inside || S.homes?.current ? undefined : S.world?.groundY?.(x, z, y)),
      drop: (b) => { const f = this.holder(b); if (f) f.release(); else L.stopFall(b); if (b.held) b.back('released'); },
      withdraw: (b) => L.offers.remove(b),
    };
    L.offers.busy = (o) => !!this.foeOf(o);
  }

  adapt(src: LentSource | Character | object): LentBody | null {
    if (!src || typeof src !== 'object') return null;
    const s = src as LentSource, proto = Object.getPrototypeOf(src);
    if ('character' in s && (typeof s.character === 'function' || proto === Object.prototype || proto === null)) return new Adapter(s, this.env);
    const find = isActor(src) ? () => src : () => actorIn(src), a = find();
    if (!a) return this.figure(src);
    let c = this.cast.get(src);
    if (!c || c.spent) {
      c = new CastBody(a, find, (x) => (x.ped ? takeActor(this.L, x.ped) : null), (b) => this.L.offers.remove(b), (b) => this.drop(b));
      if (a !== src) c.hold = (x) => holdWrapper(src, x);
      this.cast.set(src, c);
    }
    return c;
  }
  private drop(b: MeleeBody) { const f = this.holder(b); if (f) f.release(); else this.L.stopFall(b); }

  private figure(o: object): Adapter | null {
    let a = this.made.get(o);
    if (a) return a;
    const f = figureOf(o);
    if (!f) return null;
    a = new Adapter(f.src, this.env); a.extra = f.extra;
    this.made.set(o, a);
    return a;
  }

  resolve<T>(who: T): T | MeleeWho {
    if (!who || typeof who !== 'object' || isBody(who)) return who;
    if (isActor(who) || (who as { alive?: unknown }).alive !== undefined && 'id' in who) return who;
    const actor = actorIn(who);
    if (actor) return actor;
    const known = this.made.get(who);
    if (known) return known;
    if (typeof (who as unknown as Lendable).lend === 'function' || typeof (who as unknown as Lendable).react === 'function') return who;
    return this.figure(who) ?? who;
  }

  lookup(who: object): Foe | undefined {
    const o = this.L.offers.all.size ? this.L.offers.find(who) : undefined;
    return o ? this.foeOf(o) : undefined;
  }

  holder(b: MeleeBody): Foe | undefined {
    const foes = this.L.foes();
    if (!foes.length) return undefined;
    let c: Character | null | undefined;
    for (const f of foes) {
      if (f.closed) continue;
      if (f.body === b || f.body.position === b.position) return f;
      if (c === undefined) c = b.character?.() ?? null;
      if (c && f.body.character?.() === c) return f;
    }
    return undefined;
  }

  private ofPed(ped: Ped) { return this.L.foes().find((f) => !f.closed && f.ped === ped); }

  foeOf(o: Offered): Foe | undefined {
    const foes = this.L.foes();
    if (!foes.length) return undefined;
    return guard(() => {
      const w = o.who, known = w.body?.() ?? (isBody(w) ? w : null), c = w.character?.(), p = w.position;
      for (const f of foes) {
        if (f.closed) continue;
        if (this.from.get(f) === o || f.body === o.lent || f.body === known || (known && f.ped === (known as Actor).ped)) return f;
        if (c && f.body.character?.() === c) return f;
        const q = f.position;
        if (q === p) return f;
        if (!known && !c && !f.actor && f.ped.id === f.body.id && !(f.ped as { alive?: boolean }).alive && Math.abs(q.x - p.x) < 0.02 && Math.abs(q.z - p.z) < 0.02 && Math.abs(q.y - p.y) < 0.5) return f;
      }
      return undefined;
    }, undefined);
  }

  claims(ped: Ped) {
    for (const o of this.L.offers.all) {
      const k = guard(() => o.who.body?.(), null);
      if ((k && (k as Actor).ped === ped) || (o.who.position === ped.position && this.L.offers.live(o))) return true;
    }
    return false;
  }

  fit(b: MeleeBody) { if (!peacefulStarts()) return false; return b instanceof Adapter ? b.ready() : b instanceof CastBody ? b.borrow() : sound(b); }
  actorOf(b: MeleeBody) { return b instanceof CastBody ? b.actor : undefined; }
  standIn(o: Offered): Ped { return (this.names.get(o) ?? this.names.set(o, carrying({ id: -2, get position() { return o.who.position; }, state: 'npc' }, () => o.lent ?? o.who, this.L.ctx.services?.characters)).get(o))!; }
  private names = new WeakMap<Offered, Ped>();

  joined(f: Foe) { if (f.body instanceof CastBody) f.body.bind(f); else this.grab(f.body, f); }
  grab(b: MeleeBody, f: Foe | null, by: { position: V3; size?: V3 } | null = null) {
    if (!(b instanceof Adapter) || !peacefulStarts()) return;
    b.take(f, by);
    if (b.held && !this.held.includes(b)) this.held.push(b);
  }
  frame(dt: number) {
    if (!this.held.length) return;
    this.held = this.held.filter((b) => b.held);
    for (const b of this.held) b.frame(dt);
  }

  offer(who: object, opts: EngageOptions = {}) {
    const O = this.L.offers;
    if (!peacefulStarts()) return peacefulNoOffer();
    if (!who || typeof who !== 'object') return () => {};
    const w = who as Lendable;
    if (typeof w.lend === 'function') return O.add(w, opts);
    if (typeof w.react === 'function') {
      const had = O.find(who);
      const t: Lendable = had?.of === who ? had.who : {
        get position() { return w.position; }, key: w.key,
        open: () => (typeof w.open === 'function' ? w.open() : true), lend: () => null, react: (p) => w.react!(p),
        runOver: (h) => w.runOver?.(h) ?? true,
        ...(w.body ? { body: () => w.body!() } : {}), ...(w.character ? { character: () => w.character!() } : {}),
        ...(w.ride ? { ride: w.ride } : {}),
      };
      return O.add(t, opts, who);
    }
    const r = this.resolve(who) as MeleeWho;
    if (r instanceof Adapter) return O.add(r, opts, who);
    if (isBody(r)) {
      const had = O.find(who);
      return O.add(had?.of === who ? had.who : { get position() { return r.position; }, open: () => r.alive?.() ?? true, lend: () => r, body: () => r, character: () => r.character?.() }, opts, who);
    }
    const actor = (r as Actor).ped ? (r as Actor) : this.L.street()?.actor(r as Ped);
    if (!actor?.ped) return () => {};
    const had = O.find(who), ped = actor.ped;
    return O.add(had?.of === who ? had.who : {
      position: actor.position, body: () => actor,
      open: () => actor.state !== 'removed' && actor.state !== 'ride' && actor.state !== 'board' && !actor.vehicle,
      lend: () => actor as unknown as MeleeBody,
    }, opts, who);
  }

  follows(o: Offered) { return peacefulStarts() && !!this.foeOf(o)?.up || this.L.offers.live(o); }

  open(o: Offered) { return peacefulStarts() && this.L.offers.live(o); }
  lend(o: Offered) { return !peacefulStarts() ? null : guard(() => this.borrow(o, o.who.lend()), null); }

  spare(f: Foe, o: EngageOptions) { if (o.vehicles === false) this.spared.add(f); }
  private spared = new WeakSet<Foe>();
  private unoffered = new WeakMap<object, Offered>();
  exposed(): Iterable<Offered> {
    if (!peacefulStarts()) return [];
    const all = this.L.offers.all, foes = this.L.foes();
    if (!foes.length) return all;
    let more: Offered[] | null = null;
    for (const f of foes) {
      const b = f.body;
      if (f.closed || !(b instanceof Adapter || b instanceof CastBody) || this.spared.has(f)) continue;
      let known = false;
      for (const o of all) if (o.who === b || this.foeOf(o) === f) { known = true; break; }
      if (known) continue;
      let o = this.unoffered.get(b);
      if (!o) this.unoffered.set(b, (o = { who: b, opts: {} }));
      o.opts = { civilian: false, crime: f.crime };
      (more ??= [...all]).push(o);
    }
    return more ?? all;
  }
  struckFoe(o: Offered): Foe | undefined {
    const f = this.foeOf(o);
    return f && f.up && !f.body.officer && !this.spared.has(f) ? f : undefined;
  }
  unseat(o: Offered, f: Foe, by: { position: V3; size?: V3 }): MeleeBody | null {
    if (!peacefulStarts()) return null;
    const b = f.body;
    if (b instanceof Adapter || b instanceof CastBody) {
      if (b instanceof Adapter) b.passing = by; else b.passing = true;
      f.release();
      if (b instanceof Adapter) b.passing = null; else b.passing = false;
      return b.held ? b : null;
    }
    f.release();
    const got = this.lend(o);
    return got && 'b' in got ? got.b : null;
  }

  borrow(o: Offered, got: unknown): { b: MeleeBody; ped: Ped; actor?: Actor } | { foe: Foe } | null {
    if (!got || typeof got !== 'object' || !peacefulStarts()) return null;
    const w = this.resolve(got) as MeleeWho;
    if (isBody(w)) {
      const f = this.holder(w);
      if (f) return { foe: f };
      if (this.L.falling(w) || !this.fit(w)) return null;
      if ((w as Riser).person) return { b: w, ped: (w as Riser).person!, actor: (w as Riser).walker };
      return w instanceof CastBody ? { b: w, ped: w.actor.ped!, actor: w.actor } : { b: w, ped: standIn(w, this.L.ctx.services?.characters) };
    }
    const S = this.L.street(), ped = (w as Actor).ped ?? (w as Ped);
    if (!S || !ped?.position) return null;
    const f = this.ofPed(ped);
    if (f) return { foe: f };
    const b = S.take(ped, o.opts.suspend ?? true);
    return b ? { b, ped, actor: (w as Actor).ped ? (w as Actor) : S.actor(ped) } : null;
  }

  land(o: Offered, m: Move, combo: number, at: V3, dx: number, dz: number): Settled {
    if (!peacefulStarts()) return null;
    return guard(() => {
      const had = this.foeOf(o);
      if (had) return had.up ? { foe: had } : null;
      const w = o.who;
      if (w.react) {
        const me = this.L.me(), before = this.L.foes().length;
        const riding = w.ride ? w.body?.() ?? null : null;
        const reply: MeleeReply = w.react({ move: m.name, heavy: !!m.heavy, combo, damage: m.damage, zone: m.zone, x: at.x, y: at.y, z: at.z, dirX: dx, dirZ: dz, from: { x: me.x, y: me.y, z: me.z } }) || 'stagger';
        const now = this.foeOf(o) ?? this.L.foes().slice(before).find((f) => !f.closed && Math.hypot(f.position.x - w.position.x, f.position.z - w.position.z) < 1.5);
        if (now) { this.from.set(now, o); return now.up ? { foe: now } : null; }
        if (reply === 'miss') return null;
        if (reply !== 'fight' && w.ride) {
          const actor = riding && !isBody(riding) ? riding : null;
          return { reply: reply === 'blocked' || reply === 'knockdown' ? reply : 'stagger', ped: actor?.ped, crime: o.opts.crime === true };
        }
        if (reply !== 'fight') {
          const k = w.body?.() ?? null, actor = k && !isBody(k) ? k : null;
          const c = w.character?.() ?? (k && isBody(k) ? k.character() : null);
          if (c && reply !== 'blocked') {
            c.impact?.({ x: at.x - dx, y: at.y, z: at.z - dz }, Math.min(1, 0.5 + m.force * 0.5));
            c.oneShot?.(m.heavy || reply === 'knockdown' ? 'stagger' : 'flinch', { seconds: 0.6 });
          } else if (actor && reply !== 'blocked') actor.play('flinch', 0.6);
          return { reply: reply === 'blocked' || reply === 'knockdown' ? reply : 'stagger', ped: actor?.ped, crime: o.opts.crime === true };
        }
      }
      const got = this.borrow(o, w.lend());
      if (!got) return null;
      if ('foe' in got) { o.lent = got.foe.body; return got.foe.up ? got : null; }
      o.lent = got.b;
      const f = this.L.start(o, got.b, got.ped, got.actor, !!m.heavy);
      this.from.set(f, o);
      if ((got.b as Riser).riseTo) rise(f, this.L.ground);
      return { foe: f };
    }, null);
  }
}
