import { keptBorrow } from '../peaceful-borrow-keep/keep.ts';
import { reach } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { Ctx } from '../../../core/types.ts';
import { throwFrom } from '../../characters/animseat/thrown.ts';
import type { Character } from '../../characters/api.ts';
import type { AfootAnswer, AfootRider } from '../../pedestrians/api.ts';
import { driverRole, personOf, seenPerson } from '../occupant.ts';
import { isDown, type DownedRider } from '../riders-shared/punch.ts';
import type { Car } from '../vehicle.ts';
import { beside, Frame, markTaken, shown, theftLine } from './frame.ts';
import { Witness } from './witness.ts';

type Phase = 'swap' | 'react' | 'back' | 'mount' | 'over';
export type Outcome = 'remount' | 'abandon';
export interface ReactRecord { frame: number; answer: AfootAnswer | 'none'; outcome: Outcome | null; ped: number; phase: Phase; stayed: number; held: number }

const AWAY = 9, AWAY_FIGHT = 12;
const SWAP = 0.6;
const SETTLE = 48, LAST = 58;

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

interface Run {
  d: DownedRider; w: AfootRider; f: Frame; phase: Phase; t: number; age: number;
  released: boolean; hid: boolean; closed: boolean; left: boolean; cut: boolean; protested: boolean; paid: boolean;
  held: boolean; trail: boolean; marked: boolean;
  away: number; start: number; goal: { x: number; z: number } | null; best: number; still: number; tries: number;
  old: Character; rec: ReactRecord;
}

export class Reactions {
  private ctx: Ctx;
  private runs: Run[] = [];
  private all: readonly Car[] | null = null;
  private witness: Witness;
  private flags: object | null;
  private me = { x: NaN, z: NaN };
  private hooked = false;
  readonly log: ReactRecord[] = [];

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.flags = ctx.state?.flags ?? null;
    this.witness = new Witness(ctx);
    this.witness.listen();
    const ev = ctx.events;
    ev.on('vehicle:enter', (e) => markTaken(e.vehicle as Car, true));
    ev.on('player:board', (e) => { if (e.entering) markTaken(e.vehicle as Car, true); });
    ev.on('vehicle:exit', (e) => { if (!this.runs.some((r) => r.d.v === e.vehicle)) markTaken(e.vehicle as Car, false); });
    ev.on('player:teleport', () => { for (const r of this.runs) r.cut = true; });
    ev.on('player:respawn', () => { for (const r of this.runs) r.cut = true; });
    ev.on('police:busted', () => { for (const r of this.runs) r.left = true; });
    ev.on('player:died', () => { for (const r of this.runs) r.left = true; });
    ev.on('interior:enter', () => { for (const r of this.runs) r.left = true; });
    ev.on('melee:hit', (e) => { if (e.by === 'player') for (const r of this.runs) if (r.w.ped === e.ped) this.struck(r); });
  }

  private get afoot() { return this.ctx.services.pedestrians?.brawls?.afoot; }

  up(d: DownedRider) {
    const ctx = this.ctx, A = this.afoot;
    const had = this.runs.find((r) => r.d.v === d.v);
    if (had) { if (had.d === d) return; this.cut(had); }
    const alive = d.alive();
    if (alive && d.v.driver !== 'player') markTaken(d.v, false);
    const f = new Frame(d.v, !alive);
    f.check(ctx, null);
    if (!A) { if (alive && !keptBorrow(d.v)) d.remount(); else d.abandon(); return; }
    if (!this.hooked) { this.hooked = true; A.drawn(reach<object>(ctx, 'pedview') ?? null, () => this.drawn()); }
    const C = ctx.services.characters, kept = personOf(C, d.look, driverRole(d.v as Car), d.look, true);
    const look = seenPerson(C, d.who, kept.identity || !C?.resolve ? kept : personOf(C, C.resolve(kept), kept.role, kept, true), kept.role, true);
    let r: Run | null = null;
    const w = A.put(d.v, d.pos, d.yaw, look, d.punch, { body: d.who, owner: () => !r?.held });
    if (!w) {
      A.witness(d.v, d.pos, d.punch.heavy);
      A.forget(d.v);
      if (f.state === 'there') d.remount(); else d.abandon();
      return;
    }
    const rec: ReactRecord = { frame: d.v.id, answer: 'none', outcome: null, ped: w.ped.id, phase: 'swap', stayed: 0, held: 0 };
    this.log.push(rec);
    if (this.log.length > 20) this.log.shift();
    r = {
      d, w, f, phase: 'swap', t: 0, age: 0, released: false, hid: false, closed: false, left: false, cut: false, protested: false, paid: false,
      held: false, trail: false, marked: isDown(d.v),
      away: 0, start: gap(ctx.services.player.position, d.pos), goal: null, best: Infinity, still: 0, tries: 0, old: d.who, rec,
    };
    this.runs.push(r);
    if (this.gone(r)) r.left = true;
  }

  private gone(r: Run) {
    const S = this.ctx.services, P = S.player;
    return !!P.dead || !!P.vehicle || !!S.interiors?.inside || !!S.homes?.current || gap(P.position, r.w.ped.position) > AWAY;
  }

  private set(r: Run, p: Phase) { r.phase = r.rec.phase = p; r.t = 0; }

  private drawn() {
    for (const r of this.runs) {
      if (r.phase === 'swap') { this.swap(r, false); continue; }
      if (r.phase === 'over') continue;
      if (r.phase === 'mount') { this.mounted(r); continue; }
      this.sync(r);
      this.hold(r, r.w.fighting || !!r.d.mover);
      if (r.hid) r.old.object.visible = false;
    }
  }

  private swap(r: Run, late: boolean) {
    const b = r.w.body;
    if (!b && !(late && r.w.drawn)) return;
    if (!r.w.lent) {
      if (b) {
        if (shown(r.old)) { r.old.object.updateWorldMatrix(true, false); throwFrom(b.object, r.old.object); }
        b.object.visible = true;
      }
      r.old.object.visible = false;
      r.hid = true;
    }
    this.set(r, 'react');
    if (r.left) { this.goBack(r); return; }
    r.rec.answer = r.w.answer();
    this.hold(r, r.w.fighting || !!r.d.mover);
    this.pay(r);
  }

  private hold(r: Run, on: boolean) {
    if (on === r.held || !r.d.hold || !r.w.lent) return;
    r.held = on;
    if (on) r.rec.held++;
    r.d.hold(on);
  }

  private pay(r: Run) {
    if (r.paid) return;
    const f = this.ctx.services.player.melee?.fighter(r.w.ped) as { g?: { health: number; maxHealth: number } } | null;
    if (!f) return;
    r.paid = true;
    if (f.g && f.g.health === f.g.maxHealth) f.g.health = Math.max(f.g.maxHealth * 0.7, f.g.health - r.d.punch.damage);
  }

  private sync(r: Run) {
    const p = r.w.ped.position, d = r.d;
    d.pos.x = p.x; d.pos.y = p.y; d.pos.z = p.z;
    d.yaw = r.w.ped.yaw ?? d.yaw;
  }

  private show(r: Run) {
    if (!r.hid) return;
    r.hid = false;
    r.old.object.visible = true;
  }

  private goBack(r: Run) {
    r.w.settle();
    r.goal = null; r.best = Infinity; r.still = 0; r.tries = 0;
    if (r.w.now === 'calm' && r.f.state === 'there' && r.d.stay && r.w.lent) { this.remount(r, true); return; }
    this.set(r, 'back');
  }

  private abandon(r: Run, flee: boolean) {
    const { w, d } = r;
    if (w.now !== 'gone' && !r.trail) this.sync(r);
    this.hold(r, false);
    if (!r.closed) { r.closed = true; d.abandon(); }
    if (w.now !== 'gone') {
      this.show(r);
      const b = w.body, lent = w.lent;
      w.leave(flee);
      if (!lent && b) { r.old.object.updateWorldMatrix(true, false); throwFrom(b.object, r.old.object); }
      if (!r.released) { r.released = true; d.release(); }
    } else {
      this.show(r);
      w.drop();
    }
    r.rec.outcome = 'abandon';
    this.end(r);
  }

  private remount(r: Run, trail = false) {
    const { w, d } = r;
    this.sync(r);
    this.hold(r, false);
    if (!r.closed) {
      r.closed = true;
      if (trail) {
        r.trail = true;
        w.follow(d);
        d.remount();
      } else {
        if (w.lent) w.drop();
        else {
          const b = w.body;
          if (b) { b.object.updateWorldMatrix(true, false); throwFrom(r.old.object, b.object); }
          this.show(r);
          w.drop();
        }
        d.remount();
      }
    }
    r.rec.outcome = 'remount';
    this.set(r, 'mount');
    if (!trail) this.end(r);
  }

  private struck(r: Run) {
    if (r.phase === 'react' || r.phase === 'back') { this.hold(r, r.w.fighting || !!r.d.mover); return; }
    if (r.phase !== 'mount' || !r.trail) return;
    if (!r.d.stay?.()) {
      r.w.settle(true);
      r.w.drop();
      this.end(r);
      return;
    }
    r.trail = false; r.closed = false; r.left = false; r.away = 0; r.age = 0; r.paid = true;
    r.rec.stayed++; r.rec.outcome = null;
    r.start = gap(this.ctx.services.player.position, r.w.ped.position);
    r.w.follow(null);
    this.hold(r, r.w.fighting || !!r.d.mover);
    this.set(r, 'react');
  }

  private mounted(r: Run) {
    const { d, w } = r;
    if (w.now === 'gone') { w.drop(); this.end(r); return; }
    if (d.v.rider === d.who || !shown(d.who)) { w.drop(); this.end(r); return; }
    if (w.fighting || w.blows > 0) { this.struck(r); return; }
    if (!d.alive()) {
      if (r.f.check(this.ctx, this.all) === 'there') r.f.lose();
      r.trail = false;
      w.follow(null);
      this.set(r, 'react');
      return;
    }
    if (r.marked && !isDown(d.v)) {
      r.f.lose();
      r.trail = false;
      w.follow(null);
      this.abandon(r, false);
      return;
    }
    if (gap(w.ped.position, d.v.position) < 1.4 && Math.abs(d.v.roll) < 0.6 && r.t > 0.2) { w.drop(); this.end(r); }
  }

  private end(r: Run) {
    this.set(r, 'over');
    const i = this.runs.indexOf(r);
    if (i >= 0) this.runs.splice(i, 1);
    if (r.f.state !== 'stolen') markTaken(r.d.v, false);
  }

  private cut(r: Run) {
    if (r.phase === 'over') return;
    const { w, d } = r;
    if (r.phase === 'mount') { w.drop(); this.end(r); return; }
    if (!shown(d.who) && !r.hid && !d.alive()) { this.hold(r, false); w.drop(); this.end(r); return; }
    const frame = r.f.check(this.ctx, this.all);
    if (frame !== 'there' || (w.now === 'fled' && !r.left)) { this.abandon(r, w.now === 'fled'); return; }
    w.settle(true);
    if (w.now === 'gone') {
      const at = beside(d.v, d.pos, () => true);
      d.pos.x = at.x; d.pos.z = at.z;
      this.show(r);
      this.hold(r, false);
      r.closed = true; d.remount();
      r.rec.outcome = 'remount';
      w.drop();
      this.end(r);
      return;
    }
    this.remount(r);
  }

  tick(all: readonly Car[], dt: number) {
    this.all = all;
    this.witness.tick();
    const flags = this.ctx.state?.flags ?? null, me = this.ctx.services.player.position;
    const reset = flags !== this.flags, jumped = gap(me, this.me) > 30;
    this.flags = flags; this.me.x = me.x; this.me.z = me.z;
    if (!this.runs.length) return;
    if (reset || jumped) for (const r of this.runs) r.cut = true;
    for (let i = this.runs.length - 1; i >= 0; i--) if (this.runs[i]) this.step(this.runs[i], dt, reset);
  }

  private step(r: Run, dt: number, reset: boolean) {
    r.t += dt; r.age += dt;
    const { w, d } = r, dist = gap(this.ctx.services.player.position, w.ped.position);
    if (r.cut) {
      r.cut = false;
      if (reset || dist > 25 || w.now === 'gone') { this.cut(r); return; }
      if (dist > AWAY) r.left = true;
    }
    if (w.now === 'gone') { this.cut(r); return; }
    if (r.phase === 'mount') { this.mounted(r); return; }
    if (!d.who.object.parent) { this.hold(r, false); w.drop(); this.end(r); return; }
    if (!d.alive()) r.f.lose();
    this.sync(r);
    const frame = r.f.check(this.ctx, this.all);
    switch (r.phase) {
      case 'swap':
        this.swap(r, r.t > SWAP);
        if (r.phase === 'swap' && r.t > SWAP * 3) {
          if (frame === 'there') this.remount(r);
          else { r.closed = true; d.abandon(); r.rec.outcome = 'abandon'; w.drop(); this.end(r); }
        }
        return;
      case 'react':
      case 'back':
        if (r.age > SETTLE) r.left = true;
        if (r.age > LAST) {
          if (frame === 'there' && w.now !== 'fled') { w.settle(true); this.remount(r); }
          else { w.settle(true); this.abandon(r, w.now === 'fled'); }
          return;
        }
        this.hold(r, w.fighting || !!r.d.mover);
        if (r.phase === 'react') this.react(r, dist, dt); else this.back(r, dt);
        return;
      case 'over': return;
      default: { const never: never = r.phase; void never; }
    }
  }

  private react(r: Run, dist: number, dt: number) {
    const { w, f } = r;
    this.pay(r);
    if (w.now === 'fled') { this.abandon(r, true); return; }
    if (f.state !== 'there') { this.robbed(r); return; }
    const fighting = !!this.ctx.services.player.melee?.isFighting(w.ped);
    const off = fighting ? dist > Math.max(AWAY_FIGHT, r.start + 4) : dist > Math.max(AWAY, r.start + 3);
    r.away = off ? r.away + dt : 0;
    if (r.left || r.away > 0.8 || this.ctx.services.player.vehicle) {
      r.left = true;
      w.settle();
      if (w.now === 'calm') this.goBack(r);
      return;
    }
    if (w.now === 'calm') this.goBack(r);
  }

  private robbed(r: Run) {
    const { w, f } = r;
    if (f.state === 'stolen' && !r.protested) { r.protested = w.robbed(theftLine(r.d.v)); return; }
    if (w.now === 'busy') return;
    this.abandon(r, false);
  }

  private back(r: Run, dt: number) {
    const { w, f, d } = r, p = w.ped.position;
    if (w.now === 'fled') { this.abandon(r, true); return; }
    if (f.state !== 'there') { this.set(r, 'react'); this.robbed(r); return; }
    if (w.now === 'busy') { r.goal = null; r.best = Infinity; r.still = 0; return; }
    if (d.stay && w.lent) { this.remount(r, true); return; }
    r.goal ??= beside(d.v, p, (x, z) => w.open(x, z), r.tries);
    const k = gap(p, r.goal), v = gap(p, d.v.position);
    if (k < 0.6 || v < 1.6 || r.still > 1.5 || r.t > 15) { this.remount(r); return; }
    if (k < r.best - 0.2) { r.best = k; r.still = 0; } else r.still += dt;
    w.walk(r.goal.x, r.goal.z, k > 5 ? 2.6 : 1.8);
  }
}
