import { calmLines } from '../peaceful-cabby/index.ts';
import type { LiveRide, RideOffer } from '../cabby-core/api.ts';
import type { DriveSample, Judge, JudgeCue, MakeJudge, Standing, Verdict } from '../cabby-core/parts.ts';
import { dist } from '../graph.ts';
import { runScore, stars as starsFor, streakBonus } from '../missions/gigs.ts';
import { Cues } from './cues.ts';
import { Feel } from './feel.ts';
import { clamp, clamp01, moodOf, num, tierOf, type Mood } from './moods.ts';
import { detourOf, pickupTime, tripTime } from './pricing.ts';
import { Track } from './route.ts';

export const crashLoss = (force: number, tender = 1) => (force < 4 ? 0 : Math.min(0.5, (0.07 + (force - 4) * 0.03) * tender));
export const tipFor = (q: number) => clamp01((q - 0.3) / 0.6) ** 1.2;
export const damageCut = (stars: number, crashed: number) => (stars <= 1 && crashed > 0 ? Math.min(0.25, 0.1 + crashed * 0.15) : 0);
const STREAK_SCALE = 0.85;

const MOST_ROUGH = 0.5, MOST_MANNERS = 0.3;
const RECOVER = 0.4, MOST_RECOVERED = 0.15, CALM_AFTER = 4, RECOVER_RATE = 0.012;
const IDLE_AFTER = 10, NEAR = 70;
const SETTLE = 7;

const dollars = (v: number) => Math.max(0, Math.round(num(v)));

class RideJudge implements Judge {
  private o: RideOffer;
  private s: Standing;
  private m: Mood;
  private tender: number;
  private cues = new Cues();
  private feel: Feel;
  private track: Track;
  private bars: LiveRide['gauges'];

  private road: number;
  private pickup: number;
  private par: number;
  private budget?: number;
  private extraRoad = 0;

  private waited = 0;
  private t = 0;
  private aboard = false;

  private lost = 0;
  private healed = 0;
  private roughLost = 0;
  private capLost = 0;
  private calm = 0;
  private quiet = 1;
  private sinceCrash = 9;
  private lastCrash = 0;
  private crashes = 0;
  private crashed = 0;

  private idleLost = 0;
  private lostLost = 0;
  private hornLost = 0;
  private idle = 0;
  private idled = 0;
  private honks = 0;
  private crawl = 0;
  private over = 0;
  private behind = 0;
  private strayed = false;

  private moving = 0;
  private fast = 0;
  private slide = 0;
  private slid = false;
  private air = 0;
  private tricks = 0;
  private trickPay = 0;
  private trickAt = -9;

  private favoredAt = -1;
  private beats: number[];
  private asked = false;
  private neared = false;

  constructor(o: RideOffer, s: Standing) {
    this.o = o; this.s = s;
    const m = (this.m = moodOf(o.rider.mood)), tier = tierOf(o.tier);
    const novice = num(s.rides) < 3;
    this.tender = m.tender * tier.tender * (s.owns?.('seats') ? 0.6 : 1) * (novice ? 0.8 : 1);
    this.feel = new Feel(clamp(0.6 + 0.4 * m.tender * tier.tender, 0.8, 1.3));
    const crow = num(dist(o.pickup.at, o.dropoff.at), 300);
    this.road = Math.max(20, num(o.tripMetres) || crow * 1.35);
    this.pickup = num(o.pickupSeconds) || pickupTime(num(o.pickupMetres));
    const quoted = clamp((num(o.tripSeconds) || tripTime(this.road)) / tripTime(this.road), 0.7, 1.5);
    this.par = (this.road / (m.par * (novice ? 0.9 : 1)) + SETTLE) * quoted;
    this.track = new Track(this.road, crow || this.road);
    if (o.via) {
      this.extraRoad = detourOf(o.pickup.at, o.via.stop.at, o.dropoff.at);
      this.track.slack = this.extraRoad + 80;
      this.track.turns = true;
    }
    if (m.quits && !novice) this.budget = Math.ceil((this.pickup + this.par + this.viaTime) * 2.5 + 60);
    this.bars = [{ name: m.gauge, value: 1 }, { name: m.care, value: 1 }];
    this.beats = this.par > 70 ? [0.12, 0.35, 0.58] : this.par > 22 ? [0.15, 0.45] : [0.25];
  }

  private get viaTime() { return this.o.via ? this.extraRoad / this.m.par + 8 : 0; }
  private get viaOpen() { return !!this.o.via && this.favoredAt < 0; }
  private get comfort() { return clamp01(1 - this.lost + this.healed); }

   
  get limit() { return this.budget === undefined ? undefined : Math.max(0, this.budget - this.waited - this.t); }
  get quality() { return this.rate(false); }
  get stars() { return starsFor(this.quality); }
  get gauges() {
    if (this.aboard) { this.bars[0].value = this.pace(false); this.bars[1].value = this.comfort; }
    else this.bars[0].value = 1 - this.waitLoss() / this.mostWait;
    return this.bars;
  }

  private get mostWait() { return Math.min(0.25, 0.15 * this.m.wait); }
  private waitLoss() {
    const late = this.waited - (this.pickup * 1.4 + 12);
    return late <= 0 ? 0 : Math.min(this.mostWait, (late / 60) * 0.15 * this.m.wait);
  }
  private get manners() { return Math.min(MOST_MANNERS, this.idleLost + this.lostLost + this.hornLost); }

  private get allowed() { return this.par + (this.favoredAt >= 0 || (this.viaOpen && this.track.aside) ? this.viaTime : 0); }

  private speedScore(final: boolean) {
    const par = this.allowed, left = final ? 0 : 1 - this.track.gone;
    const eta = this.t + par * left - Math.min(3, this.t) * left;
    return clamp01(1 - (eta - par) / Math.max(12, par * this.m.fade));
  }
  private get thrill() {
    const grace = Math.max(0, 8 - this.moving);
    return clamp01((this.fast + grace * 0.6) / (this.moving + grace) / 0.6);
  }
  private pace(final: boolean) {
    const p = this.speedScore(final);
    return this.m.thrill ? 0.4 * p + 0.6 * this.thrill : p;
  }
  private rate(final: boolean) {
    const h = this.m.hurry;
    const c = this.comfort;
    let q = h * this.pace(final) + (1 - h) * c;
    q = Math.min(q, 0.1 + c * (1.5 - 0.6 * c) + (h > 0.7 ? 0.12 : 0));
    q -= this.manners + this.waitLoss();
    if (this.favoredAt >= 0) q += 0.05;
    return clamp01(q);
  }

  approach(dt: number) {
    if (!(dt > 0) || this.aboard) return;
    this.waited += Math.min(dt, 600);
  }

  crash(force: number) {
    force = num(force);
    if (!this.aboard || force < 4) return;
    let loss = crashLoss(force, this.tender);
    if (this.sinceCrash < 0.8) {
      if (loss <= this.lastCrash) return;
      const more = loss - this.lastCrash;
      this.lastCrash = loss; loss = more;
    } else { this.lastCrash = loss; this.crashes++; }
    this.sinceCrash = 0;
    this.crashed += loss;
    this.hurt(loss);
    this.quiet = 0.8;
    this.feel.settle();
    this.slide = 0; this.slid = true;
    this.cues.drop('stunt');
    if (this.lastCrash >= 0.06) this.cues.ask('ouch');
  }

  horn() {
    if (!this.aboard) return;
    this.honks += 1;
    if (this.honks < 2.4) return;
    if (this.m.horn > 0) this.hornLost = Math.min(0.12, this.hornLost + 0.03 * this.m.horn);
    this.cues.ask('horn');
  }

  favored() {
    if (this.favoredAt >= 0) return;
    this.favoredAt = this.t;
    this.cues.drop('favor');
    this.cues.drop('chat');
    this.cues.hush(4);
    this.track.extra = this.extraRoad;
    this.track.rebase();
    this.lostLost = 0; this.idleLost = 0; this.idle = 0; this.strayed = false;
    if (this.o.via) this.par += clamp(this.t - this.viaTime - this.par * 0.5, 0, 20);
  }

  cue(): JudgeCue | null { return this.aboard ? this.cues.next() : null; }

  private hurt(loss: number) {
    if (loss <= 0) return;
    this.lost = Math.min(1 + this.healed, this.lost + loss);
    this.calm = 0;
  }

  private trick() {
    this.cues.ask('stunt');
    if (!this.m.tricks || this.t - this.trickAt < 3) return;
    this.trickAt = this.t;
    this.tricks++;
    this.fast = Math.min(this.moving, this.fast + 3);
    const tip = num(this.o.tipUpTo), each = Math.max(2, Math.round(tip * 0.09)), most = Math.max(6, Math.round(tip * 0.37));
    this.trickPay = Math.min(most, this.trickPay + each);
  }

  drive(d: DriveSample) {
    const dt = Math.min(num(d.dt), 10);
    if (dt <= 0) return;
    const n = Math.ceil(dt / 0.25);
    for (let i = 0; i < n; i++) this.step(d, dt / n, i ? 0 : dt);
  }

  private step(d: DriveSample, dt: number, whole: number) {
    const m = this.m, signed = num(d.speed), v = Math.min(120, Math.abs(signed));
    const left = Math.max(0, num(d.metresLeft, this.track.raw));
    if (!this.aboard) this.board(left);
    this.t += dt;
    this.cues.pass(dt);
    this.sinceCrash += dt;
    this.quiet -= dt;
    this.honks = Math.max(0, this.honks - dt * 0.25);
    if (whole) this.track.step(left, v * whole, whole);
    const rem = this.track.remaining, gone = this.track.gone, ending = !this.track.aside && rem < 50;

    const accel = num(d.accel) * (signed < -0.5 ? -1 : 1), lateral = num(d.lateral);
    const drift = Math.abs(num(d.drift));

    if (d.airborne) this.air += dt;
    else if (this.air > 0) {
      const air = this.air;
      this.air = 0;
      if (air > 0.35) {
        this.trick();
        if (!m.tricks) this.hurt(Math.min(0.15, 0.04 + (air - 0.35) * 0.12) * this.tender);
        this.quiet = Math.max(this.quiet, 0.4);
        this.feel.settle();
      }
    }

    if (drift > 0.4 && v > 7) {
      this.slide += dt;
      if (!this.slid && this.slide > 0.35 && this.sinceCrash > 1.5) {
        this.slid = true;
        this.trick();
        if (!m.tricks) this.rough(0.04 * this.tender);
      }
      if (this.slid && m.thrill && this.sinceCrash > 1.5) this.fast = Math.min(this.moving, this.fast + dt);
    } else if (drift < 0.2) { this.slide = 0; this.slid = false; }

    if (this.quiet <= 0 && !d.airborne) {
      const over = this.feel.step(dt, v, accel, lateral);
      if (over > 0 && !m.thrill) {
        this.rough(over * 0.1 * this.tender);
        if (this.roughLost > 0.08 && m.tender >= 1) this.cues.ask('ouch');
      }
    }

    if (m.cap) {
      if (v > m.cap) {
        this.over += dt;
        if (this.over > 1) {
          const loss = Math.min(0.35 - this.capLost, dt * (0.02 + Math.min(0.03, (v - m.cap) * 0.006)) * this.tender * 0.8);
          if (loss > 0) { this.capLost += loss; this.hurt(loss); }
          if (this.over > 1.5) this.cues.ask('slow');
        }
      } else { this.over = Math.max(0, this.over - dt); if (v < m.cap - 2) this.cues.drop('slow'); }
    }

    if (this.feel.rough || (this.slide > 0 && !m.tricks) || d.airborne) this.calm = 0;
    else if (v > 4) {
      this.calm += dt;
      const room = Math.min(Math.min(MOST_RECOVERED, this.lost * RECOVER) - this.healed, 1 - this.comfort);
      if (this.calm > CALM_AFTER && room > 0) this.healed += Math.min(room, RECOVER_RATE * dt);
    }

    if (m.thrill && this.t > 3 && rem > 60) { this.moving += dt; if (v > m.thrill) this.fast = Math.min(this.moving, this.fast + dt); }

    const stopping = this.viaOpen && this.track.aside && left < 30;
    if (v < 1 && !ending && !stopping && this.t > 3 && !(this.favoredAt >= 0 && this.t - this.favoredAt < 8)) {
      this.idle += dt;
      const patience = IDLE_AFTER / clamp(m.idle, 0.6, 1.4) + (this.viaOpen ? 8 : 0);
      if (this.idle > patience) {
        this.idled += dt;
        this.idleLost = Math.min(0.15, this.idleLost + dt * 0.006 * m.idle);
        this.cues.ask('idle');
      }
    } else if (v > 2 || ending) { this.idle = 0; this.cues.drop('idle'); }

    if (!m.cap) {
      const floor = m.thrill ? m.thrill * 0.75 : m.par * 0.5;
      if (this.t > 6 && rem > 100 && v >= 1 && v < floor) this.crawl += dt;
      else if (v > floor + 1.5 || rem <= 100) { this.crawl = Math.max(0, this.crawl - dt * 2); if (this.crawl === 0) this.cues.drop('slow'); }
      if (this.crawl > (m.hurry > 0.7 ? 5 : 8)) this.cues.ask('slow');
    }

    const astray = this.track.astray > this.track.margin, excess = this.track.excess;
    if (astray || excess > 150) {
      this.strayed = true;
      this.lostLost = Math.max(this.lostLost, Math.min(0.2, ((this.track.away + excess * 0.5) / 1500) * m.lost + 0.03 * m.lost));
      if (this.t > 8 && !ending) this.cues.ask('lost');
    }

    const sp = this.speedScore(false);
    this.behind = sp < 0.6 && this.t > 12 ? this.behind + dt : 0;
    if (this.behind > 3 && !ending && (m.hurry >= 0.4 || sp < 0.3)) this.cues.ask('late');
    else if (this.limit !== undefined && this.limit < 25 && !ending) this.cues.ask('late');

    this.talk(gone, rem, left);
  }

  private rough(loss: number) {
    const l = Math.min(loss, MOST_ROUGH - this.roughLost);
    if (l > 0) { this.roughLost += l; this.hurt(l); }
  }

  private board(left: number) {
    this.aboard = true;
    this.cues.hush(4);
    const via = this.o.via?.stop.at;
    this.track.start(left, via && this.favoredAt < 0 ? { to: dist(this.o.pickup.at, via), on: dist(via, this.o.dropoff.at) } : undefined);
  }

  private talk(gone: number, rem: number, left: number) {
    if (this.viaOpen && !this.asked && this.t > 3.5) { this.asked = true; this.cues.ask('favor'); }
    if (!this.neared && !this.track.aside && this.t > 5 && rem < NEAR && this.road > 150) {
      this.neared = true;
      this.cues.drop('chat');
      this.cues.ask('near');
    }
    const beat = this.cues.said('chat');
    if (this.favoredAt >= 0 && this.o.via) return;
    if (this.neared || beat >= this.beats.length || this.t < 6 || rem < 110 || this.cues.pending('chat')) return;
    if ((this.viaOpen && !this.asked) || this.honks > 1 || this.slide > 0 || this.air > 0) return;
    if (gone >= this.beats[beat] && this.cues.quiet > 7 && this.comfort > 0.4 && this.idle < 4) this.cues.ask('chat');
  }

  verdict(): Verdict {
    const q = this.rate(true), stars = starsFor(q), o = this.o, s = this.s;
    const quoted = dollars(o.fare), fare = quoted - Math.floor(quoted * damageCut(stars, this.crashed));
    const tip = dollars(num(o.tipUpTo) * tipFor(q));
    const streak = stars >= 4 ? tip * STREAK_SCALE * streakBonus(Math.max(0, num(s.streak)) + 1, num(s.level, 1)) : 0;
    const extra = this.favoredAt >= 0 && o.via ? Math.max(0, num(o.via.extra)) : 0;
    const earned = streak + extra + this.trickPay * tipFor(q);
    const perk = s.tipsPerk ? (fare + tip / 2) * 0.25 : 0;
    const rep = (fare + perk + tip + earned) * clamp(num(s.payBonus), 0, 1);
    const bonus = dollars(earned + perk + rep);
    return { quality: q, stars, fare, tip, bonus, total: fare + tip + bonus, badges: calmLines(this.badges(stars)), score: runScore([stars], q) ?? 0 };
  }

  private badges(stars: number): string[] {
    if (stars < 4 || !this.aboard) return [];
    const m = this.m, out: string[] = [];
    const quick = this.waited > 0 && this.waited <= this.pickup * 0.9 && num(this.o.pickupMetres) >= 60;
    const direct = !this.strayed && this.track.driven <= (this.road + (this.favoredAt >= 0 ? this.extraRoad : 0)) * 1.05 + 20;
    const early = this.t <= this.allowed * 0.8;
    const smooth = this.crashes === 0 && this.lost < 0.05 && this.feel.total < 1.5;
    const calm = m.hurry <= 0.5;
    if (m.thrill && this.tricks >= 2) out.push('Drift master');
    else if (m.tricks && this.tricks >= 1) out.push('Stunt driver');
    if (m.thrill && this.thrill >= 0.9) out.push('Need for speed');
    if (this.favoredAt >= 0) out.push('Above and beyond');
    const ride = smooth && !m.thrill ? (this.o.rider.mood === 'gentle' ? 'Smooth as silk' : 'Smooth driver') : '';
    const time = early ? (m.hurry > 0.7 ? 'Made great time' : 'Right on time') : '';
    for (const b of calm ? [ride, time] : [time, ride]) if (b) out.push(b);
    if (quick) out.push('Quick pickup');
    if (direct && !m.thrill) out.push('Great route');
    if (!m.tricks && this.crashes > 0 && this.healed > 0.05 && this.comfort > 0.75) out.splice(1, 0, 'Nice recovery');
    if (this.o.tier === 'premier' && stars === 5) out.splice(1, 0, 'First-class service');
    else if (num(this.o.rider.party) >= 2 && stars === 5 && smooth) out.splice(1, 0, 'Great for groups');
    if (this.cues.said('chat') >= 2 && stars === 5 && out.length < 2) out.push('Great conversation');
    return out.slice(0, stars === 5 ? 3 : 2);
  }
}

export const createJudge: MakeJudge = (offer, s) => new RideJudge(offer, s);
