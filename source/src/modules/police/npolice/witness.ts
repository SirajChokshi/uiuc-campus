import type { XZ } from '../../../core/data.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type {} from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Callers, Crime, PhoneCall } from '../api.ts';
import { CastCall, drawnVictim, onStruck } from '../people-crimes/cast.ts';
import { suspectGender } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import { Deferral } from '../people-crimes/deferral.ts';

export const NOTICE: Partial<Record<Crime, number>> = { assault: 22, carjack: 30, hit_ped: 40, reckless: 35, vandalism: 30 };
export const FOLLOW = { foot: 30, drive: 50 };
const PATIENCE = 8;

const SAID: Partial<Record<Crime, [string[], string[]]>> = {
  assault: [['Hello, police? There is a fight here!', 'Yes, a {person} is attacking people. Hurry!'], ['Police? I was just attacked!', 'I am calling the cops on you!']],
  carjack: [['Police? I just watched a {person} steal a car!', 'Hello? Somebody is stealing a car right here!'], ['Police? A {person} just took my car!', 'I need the police! My car was stolen!']],
  hit_ped: [['Police! A car just hit someone!', 'Send help, somebody got run over!'], ['Hello? A car just hit me!', 'I need help, I was hit by a car!']],
  vandalism: [['A {person} is smashing up the street here!', 'Police? A driver is wrecking everything!'], ['I am calling the police!']],
  reckless: [['There is a reckless driver smashing into cars!', 'Police? Someone is ramming cars here!'], ['Police? This driver just rammed me!', 'I want to report a reckless driver!']],
};

export interface Desk {
  readonly level: number;
  readonly indoors: boolean;
  canReport(): boolean;
  witnessed(x: number, z: number): boolean;
  commit(crime: Crime, x: number, z: number): void;
  obs: { sees(ax: number, az: number, bx: number, bz: number): boolean };
  tac: { describeOnly(v: Vehicle | null): void };
}

interface Witness { ped: Ped | null; at: V3; victim: boolean }
interface Call {
  crimes: Crime[];
  who: Witness;
  others: Witness[];
  line: PhoneCall | null;
  t: number; len: number; waited: number; look: number;
  last: XZ; car: Vehicle | null; lost: number;
  inside: boolean;
  seek: number;
  off?: () => void;
}

export class Witnesses {
  private ctx: Ctx;
  private d: Desk;
  private rng: () => number;
  private crowd: Callers | null = null;
  private hit: { ped: Ped; t: number } | null = null;
  private took: { v: Vehicle; t: number } | null = null;
  private rammed: { v: Vehicle; t: number } | null = null;
  private shaken = new Map<number, number>();
  call: Call | null = null;
  private later: Deferral;

  constructor(ctx: Ctx, desk: Desk) {
    this.ctx = ctx; this.d = desk; this.rng = ctx.rng('police-witness');
    const ev = ctx.events;
    ev.on('ped:hit', (e) => { if (e.byPlayer) this.hit = { ped: e.ped, t: ctx.time }; });
    ev.on('vehicle:enter', (e) => { if (e.stolen) this.took = { v: e.vehicle, t: ctx.time }; });
    ev.on('traffic:handover', ({ vehicle: v, reason }) => {
      if (reason !== 'hit' || v.driver !== 'ai' || v.unoccupied) return;
      for (const [id, t] of this.shaken) if (ctx.time - t > 2) this.shaken.delete(id);
      this.shaken.set(v.id, ctx.time);
    });
    ev.on('vehicle:crash', (e) => {
      const me = ctx.services.player?.vehicle, o = e.vehicle === me ? e.other : e.other === me ? e.vehicle : undefined;
      if (me && o) this.rammed = { v: o, t: ctx.time };
    });
    onStruck(ctx, (e) => { this.hit = { ped: e.ped, t: ctx.time }; });
    this.later = new Deferral(ctx);
    ev.on('home:sleep', () => this.drop());
  }

  private get S() { return this.ctx.services; }
  private get P() { return this.ctx.services.player; }
  private get car() { return this.P.mode === 'drive' ? this.P.vehicle ?? null : null; }
  private fresh<T extends { t: number }>(e: T | null) { return e && e.t === this.ctx.time ? e : null; }

  noticed(crime: Crime, x: number, z: number) {
    if (this.call || this.later.waiting) return true;
    return this.watchers(crime, x, z).list.length > 0;
  }

  private watchers(crime: Crime, x: number, z: number) {
    const d = this.d;
    if (!this.crowd) { const ask: { callers?: Callers } = {}; this.ctx.events.emit('police:callers', ask); this.crowd = ask.callers ?? null; }
    const y = this.P.position.y, inside = d.indoors, here = { x, y, z };
    let victim: Witness | null = null, seek = 0;
    if (crime === 'assault' || crime === 'hit_ped') {
      const ped = this.fresh(this.hit)?.ped ?? null;
      victim = { ped, at: ped?.position ?? here, victim: true };
    } else if (crime === 'carjack' || crime === 'reckless') {
      const v = this.fresh(crime === 'carjack' ? this.took : this.rammed)?.v;
      const driven = !!v && (v.driver === 'ai' || this.ctx.time - (this.shaken.get(v.id) ?? -9) < 1);
      if (v && !v.unoccupied && (crime === 'carjack' || driven)) {
        victim = { ped: null, at: crime === 'carjack' ? { ...here } : v.position, victim: true };
        seek = crime === 'carjack' ? 3 : v.driver === 'ai' ? 0 : 5;
      }
    }
    const reach = (NOTICE[crime] ?? 25) * (1 - 0.3 * (this.S.env?.night ?? 0));
    const seen: { w: Witness; cost: number }[] = [];
    for (const ped of this.S.pedestrians?.near(x, z, inside ? Math.min(reach, 15) : reach) ?? []) {
      const q = ped.position;
      if (ped === victim?.ped || Math.abs(q.y - y) > (inside ? 2 : 5) || (this.crowd && !this.crowd.present(ped))) continue;
      const cost = (this.crowd?.cost(ped) ?? 0) + Math.hypot(q.x - x, q.z - z);
      if (cost < Infinity && this.sees(q, here, inside)) seen.push({ w: { ped, at: q, victim: false }, cost });
    }
    seen.sort((a, b) => a.cost - b.cost);
    const list = seen.map((s) => s.w);
    if (victim) list.splice(seen.length && seen[0].cost < 50 ? 1 : 0, 0, victim);
    return { list, seek, inside };
  }

  report(crime: Crime, x: number, z: number) {
    const d = this.d;
    if (d.level || crime === 'hit_police' || d.witnessed(x, z)) { this.flush(); d.commit(crime, x, z); return; }
    if (this.later.waiting) { this.later.keep([crime]); return; }
    if (this.call) {
      if (this.call.crimes.length < 3) this.call.crimes.push(crime);
      this.mark(this.call);
      return;
    }
    const { list, seek, inside } = this.watchers(crime, x, z);
    if (!list.length) return;
    this.later.began();
    const call: Call = this.call = { crimes: [crime], who: list[0], others: list.slice(1, 6), line: null, t: 0, len: 4 + this.rng() * 2, waited: 0, look: 0, last: [x, z], car: this.car, lost: 0, inside, seek };
    this.dial(call);
    this.S.hud?.toast(call.who.victim ? 'They are calling the police! Get out of sight' : 'A witness is calling the police! Get out of sight', call.len);
  }

  private dial(c: Call) {
    c.line?.end(); c.line = null;
    c.off?.();
    const w = c.who, lines = SAID[c.crimes[0]]?.[w.victim ? 1 : 0] ?? ['I am calling the police!'];
    const drawn = drawnVictim(this.ctx, w.ped, !!w.ped && !!this.crowd?.present(w.ped));
    if (drawn) { const l = (c.line = new CastCall(this.ctx, drawn, w.ped!, c.len - c.t, pronouns(pronouns(lines[Math.floor(this.rng() * lines.length)], suspectGender(this.ctx.services)), suspectGender(this.ctx.services)))); w.at = l.at; }
    else if (w.ped && this.crowd) c.line = this.crowd.open(w.ped, c.len - c.t, lines[Math.floor(this.rng() * lines.length)]);
    c.off = this.S.hud?.addMarker({ id: 'police:caller', at: () => [c.who.at.x, c.who.at.z], kind: 'witness', icon: 'bell', color: '#e5484d', label: 'Calling the police' });
  }

  private sees(a: V3, b: V3, inside: boolean) {
    if (!inside) return this.d.obs.sees(a.x, a.z, b.x, b.z);
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
    return l < 1.5 || !this.ctx.physics.raycast({ x: a.x, y: a.y + 1.6, z: a.z }, { x: dx / l, y: 0, z: dz / l }, l - 0.5, GROUP.static);
  }

  private mark(c: Call) {
    const p = this.P.position;
    c.last = [p.x, p.z]; c.car = this.car; c.lost = 0;
  }

  update(dt: number) {
    const c = this.call;
    if (!c) { if (this.later.waiting) this.deliver(dt); return; }
    if (this.d.level) { this.drop(); return; }
    const hold = this.later.check(dt);
    if (hold === 'wait') return;
    if (hold === 'held') { this.later.keep(c.crimes); this.close(c, 0); return; }
    if (!this.d.canReport()) {
      if (this.P.mode === 'locked' && !this.P.dead && (c.waited += dt) < PATIENCE) return;
      this.drop(); return;
    }
    if (c.seek > 0 && c.who.victim && !c.who.ped) {
      c.seek -= dt;
      const { x, z } = c.who.at;
      const ped = this.S.pedestrians?.near(x, z, 8).find((q) => q.state === 'npc' && this.crowd?.present(q) && !c.others.some((o) => o.ped === q));
      if (ped) { c.who = { ped, at: ped.position, victim: true }; this.dial(c); }
    }
    const s = c.line?.keep(dt) ?? 'on';
    if (s === 'gone') { c.line = null; c.who = { ped: null, at: { x: c.who.at.x, y: c.who.at.y, z: c.who.at.z }, victim: c.who.victim }; }
    if (s === 'wait' && c.waited < PATIENCE) {
      c.waited += dt;
      const next = c.waited > 0.6 ? c.others.findIndex((o) => o.ped && this.crowd!.cost(o.ped) < 30) : -1;
      if (next >= 0) { c.others.push(c.who); c.who = c.others.splice(next, 1)[0]; this.dial(c); }
    } else c.t += dt;
    c.lost += dt;
    if ((c.look -= dt) <= 0) {
      c.look = 0.25;
      const p = this.P.position, q = c.who.at;
      if (this.d.indoors === c.inside && Math.hypot(p.x - q.x, p.z - q.z) < (this.car ? FOLLOW.drive : FOLLOW.foot) && this.sees(q, p, c.inside)) this.mark(c);
    }
    if (c.t >= c.len) this.finish(c);
  }

  private finish(c: Call) {
    const d = this.d, p = this.P.position;
    const gone = c.lost > 0.75 && !d.witnessed(p.x, p.z);
    this.close(c, 2.5);
    const [x, z] = gone ? c.last : [p.x, p.z];
    for (const k of c.crimes) d.commit(k, x, z);
    if (!gone || !d.level) return;
    d.tac.describeOnly(c.car);
    this.S.hud?.toast('You slipped away. Police only have your description', 4);
  }

  private flush() {
    if (this.later.waiting) this.send(this.later.take());
    const c = this.call;
    if (!c) return;
    this.close(c, 0);
    for (const k of c.crimes) this.d.commit(k, c.last[0], c.last[1]);
  }

  private close(c: Call, linger: number) { this.call = null; c.line?.end(linger); c.off?.(); }
  drop() { this.later.take(); if (this.call) this.close(this.call, 0); }

  private deliver(dt: number) {
    if (this.d.level) { this.later.take(); return; }
    const k = this.later.due(dt, this.d.canReport());
    if (k) this.send(k);
  }
  private send(crimes: Crime[]) { const p = this.P.position; for (const k of crimes) this.d.commit(k, p.x, p.z); }
}
