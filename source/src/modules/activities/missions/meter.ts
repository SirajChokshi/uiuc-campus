import type { GameEvents } from '../../../core/types.ts';
import type { XZ } from '../../../core/data.ts';
import { errand } from '../../hud/nhome/errands.ts';
import { dist, type Path } from '../graph.ts';
import type { Director } from '../session.ts';
import type { Cards, MeterView } from './cards.ts';
import { grade } from './career.ts';
import type { Dash } from './jobs.ts';
import { crashLoss, dashPace, fresh, MOST_SHORTCUTS, pace, paceText, runScore, settle, stars, starText, streakBonus, type Contract, type Service, type Verdict } from './gigs.ts';

const JOG = 5.8;

export interface Tab { streak: number }

export class Meter {
  private d: Director;
  private cards: Cards;
  private color: string;
  private scale: (v: number) => number;
  private level: number;
  private tab: Tab;
  private c?: Contract;
  private s: Service = fresh();
  private offs: (() => void)[] = [];
  private unmark?: () => void;
  private said: Record<string, number> = {};
  private calm = 0;
  private note = '';
  private noteLeft = 0;
  private sway = 0;
  private span = 0;
  private slowFor = 0;
  private yaw?: number;
  private view?: MeterView;
  tips = 0;
  rated: number[] = [];
  private q?: number;
  solo = false;

  constructor(d: Director, cards: Cards, color: string, scale: (v: number) => number, level: number, tab: Tab) {
    this.d = d; this.cards = cards; this.color = color; this.scale = scale; this.level = level; this.tab = tab;
    const on = <K extends keyof GameEvents>(n: K, f: (e: GameEvents[K]) => void) => this.offs.push(d.ctx.events.on(n, (e) => { if (this.c) f(e); }));
    on('vehicle:crash', (e) => { const car = d.car(); if (car && (e.vehicle === car || e.other === car)) this.hurt(crashLoss(this.c!, e.force)); });
    on('player:damaged', (e) => { if (!d.car()) this.hurt(Math.min(0.5, 0.1 + e.amount / 50) * this.c!.tender); });
    on('vehicle:fall', (e) => { if (!e.up) this.hurt(0.3 * this.c!.tender); });
    on('player:land', (e) => { if (this.c!.tender > 1.5 && e.speed > 6) this.hurt(0.12); });
    on('ped:hit', (e) => { if (e.byPlayer) this.hurt((e.cause === 'vehicle' ? 0.3 : 0.15) * this.c!.tender); });
  }

  get fragile() { return !!this.c && !this.c.ride && this.c.tender > 1.5; }

  begin(c: Contract | undefined) {
    if (this.carrying && c && c === this.c) { this.carrying = false; return; }
    this.drop();
    if (!c) return;
    this.c = c; this.s = fresh(); this.said = {}; this.sway = 0; this.calm = 1; this.noteLeft = 0; this.yaw = undefined; this.span = dist(this.d.here(), this.goal); this.slowFor = 0;
    this.view = { eyebrow: c.ride ? `${c.who} · ${c.tag}` : c.who === 'Customer' ? c.tag : c.who, stars: '', color: this.color, tip: '', note: '',
      gauges: [{ name: c.gauge, value: 1 }, ...(c.careGauge && c.hurry < 0.95 ? [{ name: c.careGauge, value: 1 }] : [])] };
    if (c.favor) this.unmark = errand((m) => this.d.eco.hud.addMarker(m), { id: 'activities.favor', at: c.favor.at, kind: 'stop', label: 'Bonus stop', color: '#ffd38a', icon: 'star' });
  }

  voice?: (key: string, c: Contract) => boolean;
  aside?: () => string;
  private remark(key: string, text: string | undefined, every = 12) {
    const c = this.c!, now = this.d.ctx.time;
    if (!text || now - (this.said[key] ?? -99) < every) return;
    this.said[key] = now;
    if (this.voice?.(key, c)) return;
    if (c.ride) this.d.say([c.who, text]); else this.flash(text);
  }
  flash(t: string) { this.note = t; this.noteLeft = 3; }
  bonus(v: number, thrilled = 0) { if (!this.c) return; this.s.extra = (this.s.extra ?? 0) + v; if (this.c.thrill) this.s.fast = Math.min(this.s.moving, this.s.fast + thrilled); }
  get deal() { return this.c; }
  ease(secs: number) { this.s.t = Math.max(0, this.s.t - secs); }
  private carrying = false;
  beginEarly(c: Contract) { this.begin(c); this.carrying = true; }
  get early() { return this.carrying && !!this.c; }

  haul?: (dt: number, s: Service) => void;

  private hurt(loss: number) {
    const c = this.c!;
    if (loss <= 0 || this.calm > 0) return;
    this.calm = 0.8;
    this.s.care = Math.max(0, this.s.care - loss);
    if (c.hurry >= 0.95) return;
    if (c.ride) this.flash('Rough ride'); else if (!c.ouch && !this.voice?.('ouch', c)) this.flash('That knocked the order about');
    this.remark('ouch', c.ouch, c.ride ? 7 : 3);
    this.cards.jolt();
  }

  tick(dt: number) {
    const c = this.c, s = this.s;
    if (!c || dt <= 0) return;
    s.t += dt; this.calm -= dt; this.noteLeft -= dt;
    const car = this.d.car(), v = Math.abs(car?.speed ?? 0);
    if (c.ride && car) {
      if (s.t > 4 && dist(this.d.here(), this.goal) > 60) { s.moving += dt; if (c.thrill && v > c.thrill) s.fast += dt; }
      if (c.cap && v > c.cap) { s.care = Math.max(0, s.care - dt * 0.05); if (v > c.cap + 2) this.remark('slow', c.slow, 10); this.flash('Ease off the gas'); }
      if (c.cap && this.yaw !== undefined) {
        const turn = Math.abs(Math.atan2(Math.sin(car.yaw - this.yaw), Math.cos(car.yaw - this.yaw))) / dt;
        const hard = (turn * v > 11 && turn < 4) || ((car.handling?.drift ?? 0) > 0.5 && v > 6);
        this.sway += ((hard ? 1 : 0) - this.sway) * Math.min(1, dt * 3);
        if (this.sway > 0.6) { s.care = Math.max(0, s.care - dt * 0.08); this.flash('Take corners more gently'); }
      }
      this.yaw = car.yaw;
      if (c.favor && !s.favored && dist(this.d.here(), c.favor.at) < 16 && (this.slowFor = v < 6 ? this.slowFor + dt : 0) > 0.5) {
        s.favored = true;
        this.unmark?.(); this.unmark = undefined;
        this.d.say([c.who, c.favor.thanks]);
        this.d.eco.cue('pickup');
        const g = this.d.ground(c.favor.at);
        this.burst?.(g.x, g.y, g.z);
      }
    } else if (!car && this.fragile) {
      const w = this.d.ctx.services.player.velocity, sp = Math.hypot(w.x, w.z);
      this.sway = Math.max(0, Math.min(1.5, this.sway + (sp > JOG ? dt * 0.45 : -dt * 0.6)));
      if (this.sway > 1) { s.care = Math.max(0, s.care - dt * 0.07); this.flash('Too fast! Jog to keep it steady'); }
    }
    if (c.chat && this.span > 200 && dist(this.d.here(), this.goal) < this.span * 0.55 && s.care > 0.8 && (!c.thrill || s.fast > 3)) this.remark('chat', c.chat, 999);
    if (car && c.thrill && s.t > 8 && s.fast / Math.max(1, s.moving) < 0.4) this.remark('late', c.late, 14);
    this.haul?.(dt, s);
    const p = pace(c, s);
    if (p < 0.5 && s.t > 10) this.remark('late', c.late, 999);
    const now = settle(c, s, this.tab.streak, this.level), view = this.view!;
    view.gauges[0].value = p;
    if (view.gauges[1]) view.gauges[1].value = s.care;
    view.stars = starText(now.stars);
    const tip = now.tip ? this.scale(now.tip) : 0, hot = streakBonus(this.tab.streak + 1, this.level);
    const line = `${tip ? `Tip so far $${tip}` : 'No tip'} · ${paceText(runScore([...this.rated, now.stars], this.solo ? now.q : undefined)!)}${hot ? ` · Streak +${Math.round(hot * 100)}%` : ''}`;
    view.tip = line;
    const open = c.favor && !s.favored ? c.favor : undefined;
    view.note = this.noteLeft > 0 ? this.note : open ? (dist(this.d.here(), open.at) < 30 ? 'Slow to a stop for the bonus' : `Optional: ${open.text} (+$${this.scale(open.extra)})`) : this.aside?.() || (s.t < 7 ? c.hint ?? '' : '');
  }
  goal: [number, number] = [0, 0];
  burst?: (x: number, y: number, z: number) => void;

  waiting?: () => MeterView | null;
  get showing() { return this.c ? this.view ?? null : this.waiting?.() ?? null; }
  get runScore() { return runScore(this.rated, this.solo ? this.q : undefined); }
  get favor() { return this.c?.favor && !this.s.favored ? this.c.favor.at : null; }

  finish(): (Verdict & { who: string; paid: number }) | undefined {
    const c = this.c;
    if (!c) return undefined;
    const v = settle(c, this.s, this.tab.streak, this.level), paid = v.tip ? this.scale(v.tip) : 0;
    this.tab.streak = v.streak;
    this.tips += paid; this.rated.push(v.stars); this.q = v.q;
    this.drop();
    return { ...v, who: c.who, paid };
  }
  get average() { return this.rated.length ? this.rated.reduce((a, b) => a + b, 0) / this.rated.length : stars(0); }

  private drop() { this.carrying = false; this.c = undefined; this.view = undefined; this.unmark?.(); this.unmark = undefined; }
  end() { this.drop(); this.offs.forEach((f) => f()); this.offs = []; }
}

export class DashMeter {
  private k: Dash;
  private to: XZ;
  private reach: number;
  private off: () => void;
  private wait = 0;
  private left: number;
  private rested = -9;
  private scale = 0;
  readonly view: MeterView;
  shortcuts = 0;

  aside?: () => string;

  constructor(d: Director, k: Dash, to: XZ, radius: number, color: string, won: () => void) {
    this.k = k; this.to = to; this.reach = k.ride ? radius + 10 : radius; this.left = this.full;
    this.view = { eyebrow: 'Beat the bell', stars: '', color, gauges: [{ name: 'Pace', value: 1 }], tip: paceText(1), note: '' };
    this.off = d.ctx.events.on('player:traverse', () => {
      if (this.shortcuts >= MOST_SHORTCUTS || d.ctx.time - this.rested < 3 || d.car() || dist(d.here(), to) < radius + 8) return;
      this.rested = d.ctx.time; this.shortcuts++;
      won();
    });
  }
  private get full() { return Math.max(20, this.k.length - this.reach); }
  judged(elapsed: number) { return elapsed - this.shortcuts; }

  tick(dt: number, t: number, p: XZ, way?: Path) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.2;
    const crow = dist(p, this.to);
    const guess = crow * Math.max(1, this.k.length / Math.max(1, dist(this.k.from, this.to)));
    let left = guess;
    if (way) {
      left = way.length - way.project(p).s;
      this.scale ||= Math.min(1.15, Math.max(0.85, guess / Math.max(1, left)));
      left *= this.scale;
    }
    this.left += (Math.max(0, left - this.reach) - this.left) * 0.5;
    const now = this.judged(t), { score, gauge } = dashPace(this.k, now, 1 - this.left / this.full);
    this.view.gauges[0].value = gauge;
    this.view.tip = paceText(Math.min(score, grade(now, this.k.slow, this.k.par)));
    this.view.note = [this.aside?.(), this.shortcuts ? `Shortcuts +${this.shortcuts} s` : ''].filter(Boolean).join(' · ');
  }
  end() { this.off(); }
}
