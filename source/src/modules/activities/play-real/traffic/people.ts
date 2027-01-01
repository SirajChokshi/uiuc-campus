import type { Ctx } from '../../../../core/types.ts';
import { mayHarm, refuse } from '../../../../core/peaceful-vehicles.ts';
import type { Bystander, Errand, Exposure, Meeting, Mover, Roadside } from '../../../pedestrians/real-traffic/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Person, RealService } from '../api.ts';
import { may, spares } from '../../peaceful-people/rules.ts';
import { calmBystander, calmExposure, calmMeeting, watchAll } from '../../peaceful-people/traffic.ts';
import { fairHit, familiar, GRACE, isLight, LEAST, LEAST_LIGHT, meantFrom, STEP_OUT, type Walker } from '../cast/road.ts';
import { sparring } from '../justice/rules.ts';
import { forceOf, MET, RARE_FROM, RARE_GAP, RARE_ODDS, rooted } from './rules.ts';

const REACH = 100;

interface Watched {
  p: Person; b: Bystander; e: Errand; how: Exposure; w: Walker;
  rode: number; met: number;
  drawn: Vehicle | null; unlucky: boolean;
}

export class Crowd {
  private ctx: Ctx; private real: RealService; private road: Roadside; private rng: () => number;
  private list = new Map<Person, Watched | null>();
  private time = 0; private rare = -RARE_GAP;

  constructor(ctx: Ctx, real: RealService, road: Roadside, rng: () => number) {
    this.ctx = ctx; this.real = real; this.road = road; this.rng = rng;
    ctx.events.on('real:gone', ({ person }) => {
      if (!person) return;
      this.list.get(person)?.b.release();
      this.list.delete(person);
    });
  }

  private enlist(p: Person): Watched | null {
    const raw = this.road.watch(p.actor!);
    if (!raw) return null;
    const b = calmBystander(raw);
    const w: Watched = { p, b, e: b.errand(), how: null!, w: { at: p.position, doing: 'idle', goal: null, sinceRide: 99 }, rode: -99, met: -1, drawn: null, unlucky: false };
    w.how = calmExposure({ hurts: (c, sp, side) => this.hurts(w, c, sp, side), leaps: (c) => this.leaps(w, c) }, () => w.e, p);
    return w;
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.time += dt;
    const people = this.real.people;
    if (!people.length) return;
    const S = this.ctx.services, me = S.player.position, mine = S.player.vehicle ?? null, any = this.road.movers.length > 0;
    for (let i = people.length - 1; i >= 0; i--) {
      const p = people[i];
      if (!p?.actor || !p.alive) continue;
      let w = this.list.get(p);
      if (w === undefined) {
        if (p.role === 'exempt' && !watchAll()) continue;
        this.list.set(p, (w = this.enlist(p)));
      }
      if (!w) continue;
      const off = p.role === 'exempt' && !p.released && !watchAll();
      w.b.own(off);
      if (off) w.b.exposed(false);
      if (off) continue;
      if (p.actor.vehicle || p.actor.state === 'board') { w.rode = this.time; continue; }
      const at = p.position;
      if (Math.abs(at.x - me.x) > REACH || Math.abs(at.z - me.z) > REACH) continue;
      if (!any && !mine) continue;
      const e = w.b.errand();
      if (e.kind === 'board') w.rode = this.time;
      this.read(w, mine);
      if (!any || !e.open || e.reeling || (e.lent && p.actor.state === 'down')) continue;
      if (mine && isLight(mine)) w.b.exposed(Math.abs(mine.speed) >= (familiar(w.w, mine) ? meantFrom(mine, w.w.ride) : LEAST_LIGHT) && w.w.sinceRide >= STEP_OUT && e.kind !== 'board' && p.touchable());
      const m = w.b.sense(dt, w.how);
      if (m) this.answer(w, m);
    }
  }

  private read(w: Watched, mine: Vehicle | null) {
    const { p, e } = w, k = w.w, free = !p.released;
    k.at = p.position; k.doing = free ? e.kind : 'go'; k.goal = free ? e.to : null;
    k.sinceRide = this.time - w.rode; k.vx = e.vx; k.vz = e.vz;
    k.foe = p.role === 'foe'; k.ride = this.ctx.services.vehicles?.ride ?? null;
    k.close = false;
    if (!free || !mine || k.foe) return;
    if (familiar(k, mine)) w.met = this.time + MET;
    k.close = p.role === 'ally' || this.time < w.met;
  }

  private hurts(w: Watched, c: Mover, sp: number, side: number) {
    if (!mayHarm()) return false;
    const { p, e } = w;
    if (!p.touchable() || !may('run-over')) return false;
    if (c.player) return !this.ctx.services.transit?.riding && fairHit(w.w, c.v, sp);
    if (p.ownFight) return false;
    if (c.v.driver !== 'ai') return sp >= LEAST && w.w.sinceRide > GRACE && e.kind !== 'board';
    if (c.small || sp < RARE_FROM || Math.abs(side) > c.hw * 0.6 || this.time - this.rare < RARE_GAP) return false;
    if (p.role === 'foe' || e.lent || w.w.sinceRide < GRACE || e.kind === 'board' || rooted(e.pose)) return false;
    if (w.drawn !== c.v) { w.drawn = c.v; w.unlucky = this.rng() < RARE_ODDS; }
    return w.unlucky;
  }

  private leaps(w: Watched, c: Mover) {
    if (rooted(w.e.pose) || w.e.kind === 'board' || w.p.ownFight) return false;
    if (c.player && w.p.role === 'foe') return false;
    return !(c.player && w.w.sinceRide < STEP_OUT);
  }

  private answer(w: Watched, m: Meeting) {
    const { p, b } = w, c = m.car;
    if (calmMeeting(b, w.how, m, p.position)) return;
    if (m.kind === 'brush') { b.shove(c); return; }
    if (m.kind === 'leap') { b.leap(m); return; }
    if (refuse('mission')) return;
    const q = p.position, at = { x: q.x, y: q.y, z: q.z }, crime = w.e.crime;
    const now = this.real.activity();
    if (c.player && p.ownFight && sparring(now) && (!p.activity || p.activity.id === now!.id)) {
      this.ctx.services.player.melee?.fighter(p.actor!)?.release();
      this.real.fail(`Disqualified for running over ${p.name || 'your opponent'}`);
    }
    if (spares('run-over')) return;
    const down = b.strike(m);
    if (c.v.driver === 'ai') { this.rare = this.time; w.drawn = null; }
    if (!crime && p.ped) {
      this.ctx.events.emit('ped:struck', { ped: p.ped, byPlayer: c.player, ...at, cause: 'vehicle', speed: m.speed, vehicle: c.v });
      if (c.player) this.ctx.input?.rumble?.(0.3, 175);
    }
    this.real.offend({ cause: 'vehicle', person: p, byPlayer: c.player, force: forceOf(m.speed, c.small), speed: m.speed, vehicle: c.v, down, at });
  }
}
