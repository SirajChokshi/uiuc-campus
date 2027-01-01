import { ahead } from '../cast/gender.ts';
import { peacefulStarts } from '../../../player/peaceful-start/start.ts';
import type { V3 } from '../../../../core/physics.ts';
import { refuse } from '../../../../core/peaceful-vehicles.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { CastBrawls, CastClient, CastGrip, Ped } from '../../../pedestrians/api.ts';
import type { EngageOptions, Fighter, Lendable, MeleeBody, MeleeService, RunDown } from '../../../player/api.ts';
import type { Person, RealService } from '../api.ts';
import { may, spares } from '../../peaceful-people/rules.ts';
import { guessed } from '../cast/bodies.ts';
import { roadRole } from '../hard-play-realsweep/rules.ts';
import type { Install } from '../contract.ts';
import { sparring } from '../justice/rules.ts';
import type { Enrolled, Registry } from '../registry.ts';
import { Aftermath } from './aftermath.ts';
import { Double } from './double.ts';
import { Ground } from './ground.ts';
import { watchBouts } from './hard-real-melee/watch.ts';
import { roadForce, Watch } from './road.ts';

const LOOK = 0.2;
const LIES = 10;

interface Held { p: Person; g: CastGrip; run: Aftermath; body: MeleeBody | null; bowled?: boolean }
interface Offer { p: Person; d: Double; ped: Ped; opts: EngageOptions; off: () => void; road: Watch; hit: RunDown | null }

class Scuffles implements CastClient {
  private ctx: Ctx; private real: RealService; private M: MeleeService; private C: CastBrawls;
  private G: Ground; private rng: () => number;
  private all = new Map<Ped, Held>();
  private offers = new Map<Person, Offer>();
  private byPed = new Map<Ped, Offer>();
  private byId = new Map<number, Offer>();
  private scripted = new WeakMap<Person, number>();
  private now = 0; private look = 0;
  private telling = false;

  constructor(ctx: Ctx, real: RealService, M: MeleeService, C: CastBrawls) {
    this.ctx = ctx; this.real = real; this.M = M; this.C = C; this.G = new Ground(ctx); this.rng = ctx.rng('real-melee');
    C.serve(this);
    if (may('engage')) watchBouts(ctx, C);
    (real as Registry).part = (p) => { for (const h of this.all.values()) if (h.p === p) this.end(h); };
    const ev = ctx.events;
    ev.on('real:enrolled', (e) => { if (e.person) this.enrol(e.person); });
    ev.on('real:gone', (e) => { if (e.person) this.forget(e.person); });
    ev.on('real:offence', (o) => {
      if (o.cause === 'punch' || !o.person || this.telling || !this.all.size) return;
      for (const h of this.all.values()) if (h.p === o.person) this.end(h);
    });
    ev.on('melee:engage', (e) => this.engaged(e.fighter));
    ev.on('player:attack', (e) => { const o = e.target && this.byId.size ? this.byId.get(e.target.id) : undefined; if (o) this.real.link?.(o.p, e.target as Ped); });
    ev.on('melee:hit', (e) => {
      if (e.by !== 'player' || e.outcome === 'blocked' || !e.ped || e.fighter?.scripted) return;
      const ped = this.byId.get(e.ped.id)?.ped ?? e.ped;
      let p = this.all.get(ped)?.p ?? null;
      if (!p && !e.fighter && this.terms(ped) === 'open') p = this.find(ped);
      if (!p) return;
      const ko = e.outcome === 'ko';
      this.real.offend({ cause: 'punch', person: p, byPlayer: true, force: Math.max(0, Math.min(1, e.strength)), down: ko || e.outcome === 'knockdown', ko });
    });
    for (const p of real.people) this.enrol(p);
  }

  private find(ped: Ped): Person | null {
    const o = this.byPed.get(ped);
    if (o) return o.p;
    if (!this.real.people.length) return null;
    const q = this.real.find(ped);
    return q && 'role' in q ? q : null;
  }

  private enrol(p: Person) {
    if (!p.body || this.offers.has(p) || !this.M.offer || !may('offer')) return;
    const d = new Double(p, this.G).sync();
    const ped = this.C.double(d, ahead(p.look ?? p.body.appearance ?? { seed: p.id * 7919 }, p.name, p.role), p.name);
    const opts: EngageOptions = { civilian: true };
    const who: Lendable = {
      get position() { return d.sync().position; },
      character: () => (p.ownFight ? p.body : null),
      open: () => may('offer') && (this.staged(p) ? !!this.ctx.services.player.vehicle && p.touchable() : this.C.open(ped)),
      lend: () => (spares('lend') ? null : o.hit || !this.staged(p) ? this.lend(o) : null),
      runOver: (hit) => spares('run-over') || this.runOver(o, hit),
    };
    const o: Offer = { p, d, ped, opts, off: this.M.offer(who, opts), road: new Watch(), hit: null };
    this.real.link?.(p, ped);
    this.offers.set(p, o); this.byPed.set(ped, o); this.byId.set(ped.id, o);
  }
  private forget(p: Person) {
    for (const h of this.all.values()) if (h.p === p) this.end(h);
    const o = this.offers.get(p);
    if (o) { o.off(); this.offers.delete(p); this.byPed.delete(o.ped); this.byId.delete(o.ped.id); }
  }

  private lend(o: Offer): MeleeBody | null {
    if (spares('lend')) return null;
    if (!peacefulStarts()) return null;
    const hit = o.hit, brave = !hit && this.C.brave(o.ped);
    o.hit = null;
    const e = o.p as Enrolled, bowled = !!hit && this.staged(e);
    e.bowled = bowled;
    let b: MeleeBody | null;
    try { b = this.C.lend(o.ped); } finally { e.bowled = false; }
    if (!b) return null;
    if (bowled) {
      const h = this.all.get(o.ped);
      if (h) h.bowled = true;
      const now = this.real.activity();
      if (sparring(now) && e.activity?.id === now!.id) this.real.fail(`Disqualified for running over ${e.name || 'your opponent'}`);
    }
    o.opts.crime = o.p.role !== 'foe' && (!hit || hit.knock);
    o.opts.nerve = brave ? 'fights' : 'reels';
    if (hit) {
      o.d.gait = 'thrown';
      if (may('run-over')) this.C.runDown(o.ped, hit.knock);
      this.telling = true;
      try { this.real.offend({ cause: 'vehicle', person: o.p, byPlayer: true, vehicle: hit.vehicle, speed: hit.speed, force: roadForce(hit.speed, hit.knock), down: hit.knock }); } finally { this.telling = false; }
    }
    return b;
  }

  private runOver(o: Offer, hit: RunDown) {
    o.hit = null;
    if (refuse('mission')) return true;
    if (this.ctx.services.transit?.riding) return true;
    const held = this.all.has(o.ped);
    if (spares('run-over')) return true;
    if (!held) this.watch(o, hit.vehicle);
    if (!o.road.fair(this.now, o.d.sync().position, roadRole(o.p), hit.vehicle, hit.speed, held || !!o.p.released || this.staged(o.p), this.ctx.services.vehicles?.ride ?? null)) return true;
    o.hit = hit;
    return false;
  }
  private watch(o: Offer, v: RunDown['vehicle']) { o.road.see(this.now, o.p.position, o.d.anim(), o.p.touchable(), o.p.body!.object, v); }

  private engaged(f: Fighter) {
    const o = this.byId.get(f.ped.id);
    if (!f.scripted) { this.all.get(o?.ped ?? f.ped)?.g.squared(f); return; }
    let p = this.find(f.ped);
    const c = p ? null : f.body?.character();
    if (c) { const q = this.real.find(c); if (q && 'role' in q) p = q; }
    if (!p) return;
    const who = p;
    this.scripted.set(who, Infinity);
    for (const h of this.all.values()) if (h.p === who) this.end(h);
    void f.done.then((why) => { this.scripted.set(who, this.now + (why === 'ko' ? LIES : 2)); });
  }

  private staged(p: Person) { return p.role !== 'exempt' && !p.released && (!!p.ownFight || (this.scripted.get(p) ?? -1) > this.now); }


  terms(ped: Ped): 'open' | 'shield' | null {
    const p = this.find(ped);
    if (p && !may('engage')) return 'shield';
    if (p && (p as Enrolled).bowled) return p.touchable() ? 'open' : 'shield';
    if (!p || p.role === 'exempt' || p.ownFight || (this.scripted.get(p) ?? -1) > this.now) return null;
    return !p.touchable() || (p.seized && !p.yielding && !this.all.has(ped)) ? 'shield' : 'open';
  }
  seize(ped: Ped) {
    if (spares('seize')) return false;
    const p = this.find(ped);
    if (!p || (p.seized && !p.yielding) || !p.seize()) return false;
    this.byPed.get(ped)?.d.take();
    return true;
  }
  held(g: CastGrip, body: MeleeBody | null) {
    if (spares('engage')) { g.release(); return; }
    const d = this.byPed.get(g.ped)?.d, had = this.all.get(g.ped);
    if (d) d.gait = 'fight';
    if (had) { had.run.hold(); had.body = body; return; }
    const p = this.find(g.ped)!;
    if (d) d.seat = g.seated && !p.released && p.opts.resume && guessed.has(p.opts.resume) ? g.home : null;
    const returns = g.errand === 'stand' && !(d?.walked && p.opts.resume && !guessed.has(p.opts.resume));
    this.all.set(g.ped, { p, g, run: new Aftermath(g, returns, this.rng), body });
  }
  after(g: CastGrip, how: 'flee' | 'leave' | 'fight') {
    const h = this.all.get(g.ped);
    if (!h || !may('engage')) { g.release(); return; }
    h.body = null;
    if (how === 'fight') { if (g.fight()) return; how = 'leave'; }
    const d = this.byPed.get(g.ped)?.d;
    if (d) d.gait = 'walk';
    g.play('idle', 0);
    h.run.gone = !!h.p.released;
    const chased = h.p.role === 'foe' && (g.errand === 'go' || !!d?.walked);
    if (chased || h.bowled || !h.run.begin(how, this.ctx.services.player.position)) this.end(h);
  }
  lost(g: CastGrip) {
    const h = this.all.get(g.ped);
    if (h) { this.end(h); return; }
    this.byPed.get(g.ped)?.d.give();
    this.find(g.ped)?.resume();
  }
  clear(a: V3, x: number, z: number) { return this.G.clear(a, x, z); }

  private end(h: Held) {
    if (!this.all.delete(h.g.ped)) return;
    h.g.release();
    this.M.release(h.body ?? h.g.ped);
    const o = this.byPed.get(h.g.ped);
    if (o) {
      if (h.g.seated && !h.p.released && h.p.opts.resume && guessed.has(h.p.opts.resume)) { Object.assign(o.d.position, h.g.home); o.d.yaw = h.g.homeYaw; }
      o.d.give(); o.road.skip();
    }
    h.p.resume();
  }

  update(dt: number) {
    this.now += dt;
    if (this.offers.size && (this.look -= dt) <= 0) {
      this.look = LOOK;
      const v = this.ctx.services.player.vehicle;
      if (v) for (const o of this.offers.values()) {
        if (this.all.has(o.ped)) continue;
        const q = o.p.position;
        if (Math.abs(q.x - v.position.x) < 40 && Math.abs(q.z - v.position.z) < 40) this.watch(o, v);
      }
    }
    if (!this.all.size) return;
    const me = this.ctx.services.player.position;
    for (const h of this.all.values()) {
      if (!h.p.seized || !h.p.touchable()) { this.end(h); continue; }
      h.run.gone = !!h.p.released;
      h.g.tick(dt);
      if (!h.g.live) continue;
      h.run.mark();
      if (h.run.phase !== 'held' && !h.run.update(dt, me)) this.end(h);
    }
  }
  draw(dt: number) {
    if (!this.all.size) return;
    for (const h of this.all.values()) this.offers.get(h.p)?.d.draw(dt);
  }
}

export const install: Install = (ctx, real) => {
  let s: Scuffles | null = null;
  const start = () => {
    const M = ctx.services.player?.melee, C = ctx.services.pedestrians?.brawls?.cast;
    if (!s && M && C) s = new Scuffles(ctx, real, M, C);
    return s;
  };
  start();
  return { update: (dt) => (s ?? start())?.update(dt), lateUpdate: (dt) => s?.draw(dt) };
};
