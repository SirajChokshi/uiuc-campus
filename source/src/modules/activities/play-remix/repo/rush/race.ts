import type { Gender } from '../../../../characters/api.ts';
import { pickupKindAllows } from '../../../peaceful-missions/jobs/pickup.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { distance } from '../../../controls/units.ts';
import type { Markers } from '../../../fx.ts';
import { dist } from '../../../graph.ts';
import { BAD, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import type { Driver } from '../../../play-popin/pursuit/contract.ts';
import { driverFor } from '../../../play-popin/pursuit/drive/driver.ts';
import { chartOf } from '../chart.ts';
import type { Gig, Hint, Offer, Run } from '../contract.ts';
import { clamp, mix } from '../rules.ts';
import { RIVAL, Rivalry } from './rivalry.ts';
import { seatDriver } from '../../persona.ts';
import { driverOf } from '../people.ts';

export interface RaceData { rival: string; rivalGender?: Gender; par: number }
const TAUNTS = ['See you at the shop. Eventually.', 'Dez promised me that bay!', 'Nice paint. Shame about the driver.', 'Is that thing in gear?'];

export const rivalPace = (lead: number, hard: number) => mix(15, 18, hard) * mix(1.25, 0.7, clamp((lead + 150) / 300));

export class Race implements Gig {
  private r: Run; private d: RaceData; private v: Vehicle | null = null; private drv: Driver | null = null;
  private total = 1; private mine = 1; private lost = false; private t = 0; private bumps: Rivalry; private at = -9; private off: (() => void) | null = null;
  constructor(r: Run, o: Offer<RaceData>) { this.r = r; this.d = o.data; this.bumps = new Rivalry(r.rng); }

  haul() {
    const r = this.r, C = chartOf(r.sites), way = C.way(r.carAt, r.lot.at, 'direct', r.car!.yaw);
    this.full = this.mine = this.total = Math.max(1, way?.length ?? dist(r.carAt, r.lot.at));
    this.k = this.full / Math.max(1, dist(r.carAt, r.lot.at));
    r.later(2, () => this.launch());
  }
  private launch() {
    const r = this.r, C = chartOf(r.sites), who = this.d.rival;
    const plain = C.way(r.carAt, r.lot.at, 'direct')?.length ?? this.total;
    const D = dist(r.carAt, r.lot.at), base = Math.atan2(r.carAt[1] - r.lot.at[1], r.carAt[0] - r.lot.at[0]);
    for (const turn of [0.7, -0.7, 1.1, -1.1, 0.4, -0.4]) {
      const q: XZ = [r.lot.at[0] + Math.cos(base + turn) * D, r.lot.at[1] + Math.sin(base + turn) * D];
      if (!r.sites.inBounds(q, 60)) continue;
      const k = r.sites.curb(q, 150), way = k && C.way(k.center, r.lot.at, 'direct');
      if (!way || way.length < 200 || way.length > plain * 1.6 || way.length < plain * 0.6) continue;
      const spot = C.laneOn(way, 5);
      if (r.seen(spot.at)) continue;
      const end = way.sample(way.length - 45).at, cut = C.way(spot.at, end, 'direct', spot.yaw) ?? way;
      this.v = r.vehicle('sedan', spot.at, spot.yaw, { driver: 'ai', color: '#7b2cf0' });
      if (!this.v) return;
      seatDriver(r.ctx.services.characters, this.v, driverOf(who, 'rival driver', this.d.rivalGender));
      this.drv = driverFor(r.ctx, this.v, () => r.me);
      this.drv.skill = 0.8; this.drv.go(cut, { final: true });
      this.total = cut.length;
      this.off = r.mark(() => this.drv!.at, who, { rival: true, color: '#b48cff' });
      r.goal(`Beat ${who} to ${r.lot.name}`, r.lot.at);
      r.call('Double-booked!', `Beat ${who} to the last bay`);
      r.say('Dez (text)', `Small confession. I promised ${who} the same bay. First one there gets the bonus.`);
      r.also(who, TAUNTS[Math.floor(r.rng() * TAUNTS.length)]);
      r.music(0.65, pickupKindAllows('chase') ? 'chase' : 'drive');
      return;
    }
  }
  private get lead() { return this.drv ? (1 - this.drv.left / this.total - (1 - this.mine / this.full)) * this.full : 0; }
  private full = 1; private k = 1;
  drive(dt: number) {
    const r = this.r, drv = this.drv;
    this.t += dt;
    this.mine = Math.min(this.full, dist(r.carAt, r.lot.at) * this.k);
    if (!drv) return;
    drv.tick(dt);
    if (this.lost) return;
    drv.speed = rivalPace(this.lead, r.hard);
    if (Math.abs(this.lead) < 40 && this.t > 20) r.chat(this.d.rival, TAUNTS, 'taunt', 25);
    if (drv.arrived || dist(drv.at, r.lot.at) < 60) {
      this.lost = true; this.off?.();
      r.choose('race:lost');
      r.bad(`${this.d.rival} got there first`, 'No bonus, but the car still needs delivering');
      r.say(this.d.rival, 'The bay’s mine! Enjoy the curb!');
      r.goal(`Drive it to ${r.lot.name}`, r.lot.at);
      drv.speed = 10; drv.go(null, { calm: true }); r.drop(this.v);
      r.music(0.4, 'drive');
    }
  }
  crashed(force: number, other?: Vehicle) {
    if (!other || other !== this.v || force <= 3 || this.t - this.at <= 3) return;
    this.at = this.t;
    const me = this.r.car, dx = me ? other.position.x - me.position.x : 0, dz = me ? other.position.z - me.position.z : 0;
    const aimed = !me || (-Math.sin(me.yaw) * dx - Math.cos(me.yaw) * dz) / (Math.hypot(dx, dz) || 1) > -0.5;
    const f = this.bumps.hit(force, this.t, aimed);
    this.r.chat(this.d.rival, this.bumps.g.say(RIVAL, f.mood), 'bump', 8);
  }
  bars(): Bar[] {
    if (this.r.phase !== 'haul' || !this.drv || this.lost) return [];
    const lead = -this.lead;
    return [{ label: lead >= 0 ? `Ahead of ${this.d.rival}` : `Behind ${this.d.rival}`, value: clamp(0.5 + lead / 400), text: distance(Math.abs(lead)), color: lead >= 0 ? GOOD : lead > -120 ? WARN : BAD }];
  }
  hint() { return this.drv && !this.lost && this.t < 14 ? 'Win the race for a bonus. Bumping your rival costs you' : ''; }
  draw(fx: Markers) {
    if (this.v && !this.lost && this.r.phase === 'haul') fx.icon('street_race', this.v.position.x, this.v.position.y + this.v.size.y + 1.2, this.v.position.z, 0.9);
    return false;
  }
  pilot(bold: boolean): Hint | null { return this.r.phase === 'haul' && this.r.driving ? { to: this.r.lot.at, cruise: bold ? 11 : 24 } : null; }
  grade() {
    const raced = !!this.drv, won = raced && !this.lost;
    if (won) this.r.choose('race:won');
    const score = clamp((!raced ? (this.t <= this.d.par ? 1 : 0.6) : won ? 1 : 0.45) - this.bumps.dock);
    return {
      score, note: won ? `Beat ${this.d.rival}` : raced ? 'Second to the bay' : 'Delivered',
      rows: raced ? [['Race', won ? 'Won' : 'Lost'], ...(this.bumps.dock ? [['Racing', this.bumps.word]] : [])] as [string, string][] : [],
      finale: won ? `First in! I’ll tell ${this.d.rival} it was a scheduling error.` : raced ? 'Second place still gets paid. Just not bragged about.' : undefined,
    };
  }
}
