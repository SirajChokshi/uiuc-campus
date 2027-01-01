import { variantAllowed } from '../../peaceful-missions/jobs/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { distance, metric } from '../../controls/units.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { fmt, type Result } from '../../packs/garage/score.ts';
import type { Stunts, Trial } from '../../packs/garage/stunts.ts';
import { BAD, GOOD, Panel, WARN, type Bar } from '../../packs/jobs/panel.ts';
import { recalled, remember } from '../../play-world/garage/show.ts';
import { guideTo, leadOf, orElse, wonAlready } from '../../play-fix/garage/show.ts';
import { kit, type Step } from '../../plan.ts';
import { Act, LABEL } from './acts.ts';
import { CALLOUT, Crowd, type Bump } from './crowd.ts';
import { DEZ, RIVALS, type ActKind, type Brief, type Rival } from './briefs.ts';
import { Book, extraTime, GOLD, MAX_EXTRA, grade, isRival, pairFor, purse, SILVER, SKILL_NAME, spill, worth, type Forced } from './rules.ts';
import { findVenue, onward, road, type Venue } from './venues.ts';

const xz = (v: Vehicle): XZ => [v.position.x, v.position.z];
const OFFER = 40;
let lately: XZ[] = [];
let avoided: XZ[] = [];

export class Show {
  s: Session; st: Stunts; car: Vehicle; brief: Brief; rival: Rival; book: Book; panel: Panel; rng: () => number; step: Step;
  here: XZ; speed = 0; drifting = false; clock = 0;
  offers: Act[] = []; act: Act | null = null;
  round = 0; used: ActKind[] = []; done: { kind: ActKind; k: number }[] = [];
  hidden = true;
  trial: Trial; crowd: Crowd;
  private forced?: ActKind;
  private wait = 1.5; private age = 0; private focus = 0; private redraw = 0; private out = 0;
  private bankedAt = -9; private crashAt = -9; private talkAt = -9; private said = 0;
  private seen: XZ[] = [];
  private told = false; private passed = false; private over = false; private added = 0; private overtime = false;

  constructor(s: Session, st: Stunts, car: Vehicle, brief: Brief, goal: number, rng: () => number, forced: Forced | null) {
    this.s = s; this.st = st; this.car = car; this.brief = brief; this.rng = rng; this.step = s.plan.steps[0];
    this.rival = RIVALS[brief.rival]; this.forced = forced?.act;
    this.book = new Book(brief, goal); this.crowd = new Crowd(brief.rule, rng);
    this.here = xz(car);
    if (s.retried) lately = [...avoided]; else avoided = [...lately];
    this.panel = new Panel(s.ctx, brief.title, brief.color);
    st.stop();
    this.trial = { points: 0, done: (r) => this.chain(r) };
    st.trial = this.trial;
    s.cleanup(() => this.close());
    s.on('vehicle:crash', (e) => {
      if (s.car !== car || (e.vehicle !== car && e.other !== car)) return;
      const other = e.vehicle === car ? e.other : e.vehicle;
      if (e.force > (other ? 4 : 6)) this.crash();
    });
    s.on('ped:hit', (e) => { if (s.car === car && (e.byPlayer || e.vehicle === car) && e.cause !== 'punch') this.boo({ speed: e.speed ?? this.speed, seen: 0.7, head: !this.drifting }); });
    s.on('vehicle:horn', (e) => { if (e.vehicle === car) this.act?.honk(); });
    s.prompt({ label: () => this.label(), at: null, priority: 5, enabled: () => s.car === car && !this.over && !!this.label(), run: () => this.press() });
    this.show();
  }

  one<T>(l: readonly T[]): T { return l[this.said++ % l.length]; }
  mph(v: number) { return metric() ? `${Math.round(v * 3.6 / 5) * 5} km/h` : `${Math.round((v * 2.237) / 5) * 5} mph`; }
  sound(n: string, volume = 0.7, pitch?: number) { this.s.ctx.services.audio?.play(n, { volume, pitch }); }
  pop(p: XZ, c: string) { const g = this.s.ground(p); this.pops.push([g.x, g.y, g.z, c]); }
  private pops: [number, number, number, string][] = [];
  confetti(p: XZ) { this.s.ctx.services.fx?.burst('confetti', this.s.ground(p, 3), { count: 90, scale: 1.6 }); }
  private say(who: string, text: string, now = false) {
    if (!now && this.clock - this.talkAt < 5) return;
    if (now) this.s.hush();
    this.talkAt = this.clock; this.s.say(who, text);
  }

  get liveWorth() {
    const live = this.st.live;
    return live ? Math.round(worth(this.brief, live, [...this.st.combo.tricks, ...this.st.det.current()]) * this.book.next) : 0;
  }

  private chain(r: Result) {
    if (this.over) return;
    if (!r.banked) return;
    const before = this.book.held, v = this.book.add(r.total, r.tricks);
    this.act?.scored(v);
    this.relabel = `Pot ${fmt(this.book.pot)} · at risk`;
    if (!this.told) { this.told = true; this.say(DEZ, 'Nice! Bank that pot, or keep it riding for a bigger multiplier.', true); }
    else if (before >= 1) { this.panel.callout(`Stakes up!`, this.brief.color, `Pot ${fmt(this.book.pot)} · next chain ×${this.book.next}`, true); this.say(this.brief.host, this.one(this.brief.cheer)); }
  }
  private relabel = '';
  private crash(sure = false) {
    if (this.over || (!sure && this.clock - this.crashAt < 2.5) || this.clock < 1) return;
    this.crashAt = this.clock;
    const lost = this.book.crash();
    if (lost > 0) { this.panel.callout('Pot spilled!', BAD, `−${fmt(lost)} points`); this.panel.flash(BAD); this.sound('ooh', 0.7); }
    if (lost > 0 || this.rng() < 0.4) this.say(this.brief.host, this.one(this.brief.groan));
  }
  boo(b: Bump, fan?: { say(t: string): void }) {
    if (this.over || this.clock < 1) return;
    const f = this.crowd.bump(b, this.clock);
    if (!f) return;
    this.crashAt = this.clock;
    const lost = this.book.crash(f.share), loud = f.mood === 'cross' || f.mood === 'done';
    this.panel.callout(CALLOUT[f.mood], loud ? BAD : WARN, lost > 0 ? `−${fmt(lost)} points` : '');
    if (loud) { this.panel.flash(BAD); this.sound('ooh', 0.7); }
    const line = this.crowd.line(f.mood);
    if (fan) fan.say(line);
    if (!fan || loud) this.say(this.brief.host, loud ? this.one(this.brief.groan) : 'Whoa, easy on the bystanders!', loud);
  }

  private get canBank() { return this.book.pot > 0 || this.st.live > 0; }
  private get canBow() { return this.book.passed && !this.act && this.clock - this.bankedAt > 3; }
  private label() {
    if (this.s.elapsed <= 0) return '';
    if (this.canBank) return `Bank ${fmt(Math.round((this.book.pot + this.liveWorth) * (this.brief.rule === 'thrift' ? 1.2 : 1)))}`;
    return this.canBow ? 'Take a bow and end the show' : '';
  }
  private press() {
    if (this.canBank) this.bank();
    else if (this.canBow) this.finish();
  }
  bank() {
    if (this.st.live) this.st.bank();
    const v = this.book.bank();
    if (!v) return;
    this.bankedAt = this.clock; this.trial.points = this.book.banked; this.relabel = '';
    this.panel.callout(`+${fmt(v)} banked`, GOOD, `${fmt(this.book.banked)} on the board`, true);
    this.sound('coins', 0.6); this.s.ctx.input.rumble?.(0.2, 100);
  }

  private route = (a: XZ, b: XZ) => this.s.ctx.services.world?.route(a, b, 'drive');
  private shown = (to: XZ) => { let p: XZ[] | undefined; try { p = this.route(this.here, to); } catch { p = undefined; } let d = 0; for (let i = 1; p && i < p.length; i++) d += dist(p[i - 1], p[i]); return d; };

  private make(kind: ActKind, far: boolean, avoid: XZ[], not?: string): Act | null {
    if (!variantAllowed('garage-showoff', 'act', kind)) return null;
    const sites = this.s.sites, [min, max] = far ? [150, 280] : [90, 190];
    const was = this.round === 0 && this.s.retried ? recalled(this.here)[far ? 1 : 0] : undefined;
    if (was) return this.lay(kind, was, far);
    const v = findVenue(sites, this.here, { min, max, likes: this.brief.likes, avoid, straight: kind === 'pass', not, apart: not ? avoid.at(-1) : undefined, yaw: this.car.yaw, rng: this.rng, shown: this.shown });
    if (!v) return null;
    const act = this.lay(kind, v, far);
    if (act.kind !== kind && isRival(kind)) {
      const w = findVenue(sites, this.here, { min, max, avoid: [...avoid, v.at], not, apart: not ? avoid.at(-1) : undefined, yaw: this.car.yaw, rng: this.rng });
      const again = w && this.lay(kind, w, far);
      if (again?.kind === kind) { act.close(); return again; }
      again?.close();
    }
    return act;
  }

  private lay(kind: ActKind, v: Venue, far: boolean): Act {
    const sites = this.s.sites;
    let path: Path | null = null, end;
    if (kind === 'race') {
      end = findVenue(sites, v.at, { min: 200, max: 340, avoid: [this.here, v.at], yaw: kit.yawTo(this.here, v.at), rng: this.rng }) ?? undefined;
      path = end ? road(sites, v.at, end.at, this.route) : null;
      if (path && path.length > 560) path = sites.graph('car').route(v.at, end!.at);
      if (!path || path.length < 150 || path.length > 600) { path = null; end = undefined; kind = 'duel'; }
    } else if (kind === 'tail' || kind === 'slalom') {
      path = onward(sites, v, this.here, kind === 'tail' ? 420 : 220, this.rng);
      if (!path || path.length < 120) { path = null; kind = kind === 'tail' ? 'duel' : 'pass'; }
    }
    return new Act(this, kind, v, purse(this.brief, this.book.goal, kind, far), path, end);
  }

  private offer() {
    const [a, b] = pairFor(this.brief, this.round, this.used, this.rng, this.forced);
    const avoid = [...this.seen.slice(-3), ...lately];
    const first = this.make(a, false, avoid);
    if (first) { this.offers.push(first); avoid.push(first.v.at); } else if (lately.length) { lately.length = 0; }
    const second = this.make(b, true, avoid, first?.v.name);
    if (second) this.offers.push(second);
    if (!this.offers.length) { this.wait = 10; return; }
    if (this.round === 0) remember(this.here, first && second ? [first.v, second.v] : []);
    const lead = leadOf(this.offers, this.forced && this.round === 0 ? this.offers.find((o) => o.kind === this.forced) ?? this.offers[0] : this.offers[this.round % 2 ? 0 : this.offers.length - 1], (o) => dist(o.target, this.here));
    this.focus = this.offers.indexOf(lead);
    this.round++; this.age = 0;
    this.used.push(...this.offers.map((o) => o.kind));
    this.sound('message', 0.6);
    this.say(lead.speaker, lead.pitch, true);
    const other = this.offers.find((o) => o !== lead);
    if (other) this.s.say(DEZ, orElse(other.kind, LABEL[other.kind], other.v.name, fmt(other.pay)));
  }

  private take(a: Act) {
    for (const o of this.offers) if (o !== a) o.close();
    this.offers = []; this.act = a; this.seen.push(a.v.at);
    lately.push(a.v.at); if (lately.length > 4) lately.shift();
    a.begin();
  }

  settled(a: Act, k: number) {
    this.act = null; this.wait = 2.5;
    this.done.push({ kind: a.kind, k });
    const rival = isRival(a.kind);
    if (k > 0) {
      const v = this.book.award(a.pay * k), t = this.overtime ? 0 : Math.min(extraTime(this.brief), MAX_EXTRA - this.added);
      this.trial.points = this.book.banked;
      if (t && this.s.time !== undefined) { this.s.time += t; this.added += t; }
      this.panel.callout(k < 1 ? 'So close!' : rival ? `${this.rival.short} is beaten!` : 'Crowd goes wild!', GOOD, `+${fmt(v)} points${t ? ` · +${t} s` : ''}`);
      this.crowd.cheer(this.clock);
      this.sound('applause', 0.7); this.s.ctx.input.rumble?.(0.3, 160);
      if (k < 1 && rival) this.say(DEZ, 'Nearly had them. That still counts for something.', true);
      else this.say(rival ? this.rival.name : this.brief.host, this.one(rival ? this.rival.beaten : this.brief.cheer), true);
    } else {
      this.panel.callout(rival ? `${this.rival.short} takes it` : 'Missed your cue', BAD, 'Shake it off');
      this.sound('ooh', 0.6);
      this.say(rival ? this.rival.name : this.brief.host, this.one(rival ? this.rival.gloat : this.brief.groan), true);
    }
  }

  tick(dt: number): boolean {
    if (this.over) return true;
    const s = this.s, car = this.car, vs = s.ctx.services.vehicles;
    if (!vs.all.includes(car)) { s.fail('The car is gone'); return false; }
    this.panel.tick(dt);
    if (s.car !== car) {
      this.out += dt; this.hidden = false; this.step.at = xz(car);
      const won = wonAlready(this.book.banked, this.book.cash, this.book.goal);
      this.step.progress = `Get back in · ${Math.ceil(20 - this.out)}s`;
      if (won && (this.out > 20 || (s.time ?? 99) < 0.4)) { this.act?.timeUp(); this.bank(); return this.finish(); }
      if (this.out > 20) s.fail('You left the car behind');
      return false;
    }
    this.out = 0;
    if (!this.clock) this.panel.callout(this.brief.title, this.brief.color, this.brief.twist);
    if (car.health > 0 && car.health < 70) car.health = 70;
    if (this.relabel) { const m = (this.st as unknown as { after?: { v: { head: string; foot: string } } | null }).after; if (m) { m.v.head = 'Into the pot'; m.v.foot = this.relabel; } this.relabel = ''; }
    this.clock += dt; this.here = xz(car); this.speed = Math.abs(car.speed);
    this.drifting = (car.handling?.drift ?? 0) > 0.4 || this.st.det.current().some((t) => t.skill === 'drift');

    for (const o of this.offers) o.stage();
    if (this.act) this.act.tick(dt);
    else if (this.offers.length) {
      this.age += dt;
      const hit = this.offers.find((o) => o.reached());
      if (hit) this.take(hit);
      else if (this.age > OFFER) { for (const o of this.offers) o.close(); this.offers = []; this.wait = 3; }
      else if (this.offers.length > 1) {
        this.focus = guideTo(this.focus, dist(this.offers[0].target, this.here), dist(this.offers[1].target, this.here));
      }
    } else if ((this.wait -= dt) <= 0 && (s.time ?? 99) > 20) this.offer();

    const b = this.book, left = s.time ?? 99;
    if (b.banked + b.cash + this.liveWorth >= b.goal * GOLD && !b.golden) this.bank();
    if (b.golden) return this.finish();
    if (left < 1 && this.act && !this.overtime) { this.overtime = true; s.time = left + Math.min(10, this.act.left + 1); this.act.left = Math.min(this.act.left, 10); this.panel.callout('Overtime!', WARN, 'Finish this act'); return false; }
    if (this.overtime && !this.act && left > 1.5) s.time = 1.5;
    if (left < 0.4) { this.act?.timeUp(); this.bank(); if (b.passed) return this.finish(); }
    if (b.passed && !this.passed) {
      this.passed = true; this.bankedAt = this.clock;
      this.panel.callout('The crowd is yours!', this.brief.color, 'Keep going for gold, or take a bow');
      this.sound('cheer', 0.8); this.confetti(this.here);
    }
    if ((this.redraw -= dt) <= 0) { this.redraw = 0.15; this.show(); }
    return false;
  }

  private finish() {
    if (this.over) return true;
    this.over = true;
    const b = this.book, s = this.s, g = grade(b.banked, b.goal), won = this.done.filter((d) => d.k > 0).length;
    s.score = g;
    s.bonus = kit.five(s.plan.reward * 0.6 * Math.max(0, (b.banked / b.goal - 1)));
    s.note = `${fmt(b.banked)} points${won ? ` · ${won} act${won > 1 ? 's' : ''} nailed` : ''}`;
    s.plan.finale = [this.brief.host, g >= 0.8 ? this.brief.won : this.brief.fine];
    this.sound('applause', 1); this.confetti(this.here);
    return true;
  }

  private show() {
    const b = this.book, a = this.act, f = a ?? this.offers[this.focus];
    const goal = b.passed ? Math.round(b.goal * GOLD) : b.goal;
    const bars: Bar[] = [{ label: b.passed ? (b.banked >= b.goal * SILVER ? 'Silver · go for gold' : 'Encore') : 'Show score', value: b.banked / goal, text: `${fmt(b.banked)} / ${fmt(goal)}`, color: b.passed ? WARN : this.brief.color }];
    if (b.pot > 0) bars.push({ label: `Pot at risk · next ×${b.next}`, value: b.held / 4, text: fmt(b.pot), color: '#ff8a3c', urgent: b.held >= 3 });
    if (a) bars.push(a.bar());
    else for (const o of this.offers) bars.push({ label: `${LABEL[o.kind]} · ${o.v.name}`, value: o.pay / (b.goal * 0.9), text: `+${fmt(o.pay)} · ${distance(dist(o.target, this.here))}`, color: o.color });
    this.panel.bars(bars);
    const text = a ? a.goal() : f ? f.title : `Impress ${this.brief.crowd}`;
    if (this.step.text !== text) this.step.text = text;
    this.step.progress = undefined;
    this.hidden = !f || (a?.kind === 'duel') || (!!a && !a.moving && a.kind !== 'race' && a.kind !== 'slalom');
    if (f) {
      const t = f.target;
      if (dist(t, this.step.at) > (f.moving ? 25 : 1)) this.step.at = t;
    }
    let hint: string;
    if (a) hint = a.hint();
    else if (this.offers.length) hint = this.offers.length > 1 ? 'Drive to the act you want' : 'Drive over to start the act';
    else hint = `${this.brief.twist}. They love ${SKILL_NAME[this.brief.loves]}`;
    if (b.pot > 0 && !a) hint = `[E] Bank now, or ride on for ×${b.next}. A crash spills ${spill(this.brief.rule) >= 1 ? 'it all' : 'most of it'}`;
    else if (!a && this.canBow && !this.offers.length) hint = '[E] Take a bow, or keep performing for gold';
    this.panel.say(hint);
  }

  draw(fx: Markers) {
    for (const [x, y, z, c] of this.pops) fx.burst(x, y, z, c);
    this.pops.length = 0;
    if (this.act) this.act.paint(fx);
    for (const o of this.offers) o.paint(fx);
  }

  private close() {
    this.over = true;
    for (const o of this.offers) o.close();
    this.act?.close();
    this.offers = []; this.act = null;
    this.st.leave();
    this.panel.remove();
  }
}
