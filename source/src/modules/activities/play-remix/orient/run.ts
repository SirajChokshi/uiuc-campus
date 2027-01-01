import type { XZ } from '../../../../core/data.ts';
import type { Markers } from '../../fx.ts';
import { judged, type Part } from '../../nplay/goals.ts';
import type { Gazetteer } from '../../packs/explore/gazetteer.ts';
import { Outing, type Goal, type Person } from '../../packs/explore/outing.ts';
import type { Prop } from '../../packs/explore/props.ts';
import { along, bearing, clamp, degText, gap, ORIENT, roundTo, turn, wrap360 } from '../../packs/explore/rules.ts';
import type { Session } from '../../packs.ts';
import { Afoot, homeSpot } from '../../play-fix/orient/care.ts';
import type { Offence } from '../../play-real/api.ts';
import { castFor } from '../../play-world/orient/cast.ts';
import { courseGrounds, postPiece } from '../../play-world/orient/course.ts';
import { explainIdle, flagPieces, type Grounds, type Idle } from '../../play-world/orient/grounds.ts';
import { clock } from '../../store.ts';
import type { Course, Flag, Leg } from './course.ts';
import { allows } from '../../../../core/peaceful.ts';
import { HOST, INTRO, MIKKO, pick, PIP, REACT, SVEN } from './lines.ts';
import { PipChoice, PIP_ASK } from './pip.ts';
import { INVITE_PIP, WAIT_PIP } from './pip-allow.ts';
import { goldTime, bestTour, copying, FORM, Tail, Drift, DRIFT, facing, forkPoints, homeTime, lateCost, legTime, rate, rivalPace, RIVAL, SCORE, SHADOW, shadowPoints, timedScore, valueAt } from './rules.ts';
import { Sheet, type Pin } from './sheet.ts';
import { Conduct, decoyBad, helpBad, Patience, severity, type Slip } from './temper.ts';
import { runners, runnerWearer } from './people.ts';

const BLUE = '#1f6fd1', AMBER = '#d98a00', GREEN = '#1f9d63';
const five = (d: number) => wrap360(roundTo(d, 5));
export const brief = (w: string) => w.replace(/^On the (\w+) side of /, (_m, d: string) => `${d[0].toUpperCase()}${d.slice(1)} of `).replace(/^Off the (\w+) corner of /, (_m, d: string) => `${d[0].toUpperCase()}${d.slice(1)} corner of `).replace(/ for the Performing Arts|Department of /, '');

interface Stand { f: Flag; off: () => void; live: boolean; label: string }

export type Style = 'best' | 'bold' | 'safe' | 'sloppy';

abstract class Run extends Outing {
  readonly c: Course; readonly G: Gazetteer; readonly rng: () => number; readonly host: Person;
  points = 0; strays = 0; helped = 0; over = false;
  conduct = new Conduct();
  private tempers = new Map<Person, Patience>(); private struck = new Map<object, number>(); private legLen = 0;
  style: Style = 'best';
  stands: Stand[] = [];
  grounds: Grounds; private explain: (dt: number) => void;
  sheet: Sheet; private afoot = new Afoot('punch the flag');
  offered = false; idle = 0; private redraw = 0;
  set clock(v: number) { this.idle = v; }

  constructor(s: Session, G: Gazetteer, c: Course, again: boolean, rng: () => number, grounds = courseGrounds(c)) {
    super(s); this.G = G; this.c = c; this.rng = rng;
    this.grounds = grounds.join(s);
    castFor(this, (...a) => super.person(...a));
    const cast = this.person;
    if (Object.hasOwn(this, 'person')) this.person = (...a) => { const p = cast(a[0], a[1], runnerWearer(a[0], a[2], this.ctx.services.characters), a[3]); this.own(p); return p; };
    this.grounds.judged((p) => (o) => !(this.stands.some((q) => gap(q.f.at, p.at) < 1) || this.inPlay(p.at)) || this.judge(o));
    const idle: Idle[] = c.legs.flatMap((l, i) => [l.flag, l.alt, l.decoy].filter((f): f is Flag => !!f).map((f) => ({ at: f.at, label: `Check control ${f.code}`, say: () => (this.stand(f) ? null : i < this.s.plan.steps.indexOf(this.s.step) ? `Control ${f.code} is behind you` : `Control ${f.code} belongs to a later leg`) })));
    if (!c.legs.length) for (const f of c.flags) idle.push({ at: f.at, label: 'Check flag', say: () => (this.stand(f) ? null : 'You already punched this flag') });
    this.explain = explainIdle(this, idle, ORIENT.reach + 1, () => !this.over);
    this.host = this.person(HOST, c.mode === 'score' ? homeSpot(s.sites, s.here, c.start, s.ctx.services.player.yaw) : s.sites.nearby(s.here, 2.5, 4, s.ctx.services.player.yaw + 0.8), runners.mikko(s.ctx));
    this.host.stand(s.here); this.host.gesture('wave');
    this.say(HOST, again ? INTRO[c.mode].again : INTRO[c.mode].hello);
    this.music(0.45, 'quest');
    this.sheet = new Sheet(G.sites, [c.start, ...c.flags.map((f) => f.at)]);
    this.use('Ask Mikko to mark the flag', null, 0, () => !this.over && this.offered, () => {
      const f = this.aim();
      if (!f) return;
      this.offered = false; this.helped++; this.target = f;
      const v = this.conduct.slip('help', helpBad(this.d(f), this.legLen), true);
      this.say(HOST, pick(REACT[HOST].help![v.tone], this.rng), true);
    }, false);
    this.own(this.host);
  }

  override person(...a: Parameters<Outing['person']>) { const p = super.person(a[0], a[1], runnerWearer(a[0], a[2], this.ctx.services.characters), a[3]); this.own(p); return p; }
  private own(p: Person) {
    const c = this.ctx.services.real?.find(p.actor ?? p.body);
    if (c) { c.opts.judge = (o) => this.judge(o, p); this.tempers.set(p, new Patience()); }
  }
  private saw(p: Person, at: XZ) { return !p.gone && gap(p.at, at) < 45 && (gap(p.at, at) < 8 || this.s.sites.clearLine(p.at, at)); }
  private witness(at: XZ) { return this.people.find((p) => p !== this.host && this.saw(p, at)); }

  judge(o: Offence, who?: Person): boolean {
    if (this.over || !this.s.live) return false;
    if (!o.byPlayer || (who && !allows('harm'))) return true;
    const key = (o.person ?? o.thing ?? o) as object, now = this.t;
    if (now - (this.struck.get(key) ?? -9) < 1.5) return true;
    this.struck.set(key, now);
    const at: XZ = [o.at.x, o.at.z], kind: Slip = who ? (o.cause === 'punch' || o.cause === 'vehicle' || o.cause === 'shove' ? o.cause : 'knock') : 'gear';
    const bad = severity(o), by = who && who !== this.host ? who : this.witness(at), seen = who === this.host || this.saw(this.host, at) || !!by;
    const v = this.conduct.slip(kind, bad, seen);
    if (v.quit) { this.over = true; this.say(HOST, MIKKO.quit, true); this.s.fail('Mikko called off the course'); return true; }
    const what = who ? `Rough on ${who.name}` : 'Knocked a flag';
    this.s.hud.toast(`${what} · −${Math.max(1, Math.round(v.cost * 100))}%${seen ? '' : ' (unseen)'}`, 2.5);
    if (by) { const tone = this.tempers.get(by)?.wear(bad) ?? v.tone; if (who) by.say(pick(REACT[by.name].rough![tone], this.rng)); }
    if (who === this.host || (this.saw(this.host, at) && v.tone !== 'mild') || (who && v.tone === 'fed')) this.say(HOST, pick(REACT[HOST][who ? 'rough' : 'gear']![v.tone], this.rng), true);
    else if (!who && seen) this.chat(HOST, pick(REACT[HOST].gear![v.tone], this.rng));
    return true;
  }

  protected stray(st: Stand, real: Flag, what: string) {
    st.live = false; this.strays++;
    const bad = decoyBad(gap(st.f.at, real.at)), by = this.witness(st.f.at), seen = !!by || this.saw(this.host, st.f.at);
    const v = this.conduct.slip('decoy', bad, seen), secs = Math.round(ORIENT.strayPenalty * bad * (seen ? 1 : 0.6));
    this.penalty(secs);
    this.groan(`${what} ${st.f.code}, not ${real.code} · −${secs}s`);
    const lines = by && REACT[by.name]?.decoy;
    if (by && lines) by.say(pick(lines[this.tempers.get(by)?.wear(bad * 0.5) ?? v.tone], this.rng));
    this.say(HOST, pick(REACT[HOST][seen ? 'decoy' : 'unseen']![v.tone], this.rng), true);
  }
  protected get slips(): Part[] { return this.conduct.lost > 0 ? [{ label: 'Slips and help', v: this.conduct.lost, best: 0, step: 0.02, show: (v) => `−${Math.max(v > 0 ? 1 : 0, Math.round(v * 100))}%` }] : []; }
  get secs() { return this.s.time ?? 0; }
  abstract open(i: number): void;
  protected abstract aim(): XZ | null;
  protected abstract step(dt: number): void;
  protected abstract pins(): Pin[];
  protected other(): { at: XZ; color: string } | undefined { return undefined; }
  protected home(): XZ | undefined { return undefined; }
  patience = 80;

  protected plant(f: Flag, label: string, run: () => void, perStep = true) {
    for (const p of flagPieces(f.at)) this.grounds.get(p);
    const off = (this.ctx.services.env?.night ?? 0) > 0.3 ? this.lamp(this.s.ground(f.at, 2), '#ff9a50', 1.5, 8) : () => {};
    const st: Stand = { f, off, live: true, label };
    this.stands.push(st);
    this.use(label, f.at, ORIENT.reach + 1, () => st.live && !this.over, run, perStep);
    if (perStep) this.s.cleanupStep(() => this.pull(st));
    return st;
  }
  protected pull(st: Stand) { if (!this.stands.includes(st)) return; st.off(); for (const p of flagPieces(st.f.at)) this.grounds.spare(p); st.live = false; this.stands = this.stands.filter((q) => q !== st); }
  protected inPlay(_at: XZ) { return false; }
  protected stand(f: Flag) { return this.stands.find((q) => q.f === f); }
  protected punched(at: XZ, text: string) {
    this.sound('fare_beep'); this.sound('checkpoint', 0.7); this.emote('interact', 0.6, true); this.burst(at); this.ctx.input.rumble?.(0.35, 160);
    this.s.hud.toast(text, 2.5);
    this.ctx.state.stamina = 100; this.target = null; this.offered = false; this.idle = 0;
  }
  protected groan(text: string) { this.sound('error'); this.ui.jolt(); this.ctx.input.rumble?.(0.45, 220); this.s.hud.toast(text, 3); }
  protected go(f: Flag): Goal { const st = this.stand(f); return st ? { at: f.at, use: st.label, gap: 1.8 } : { at: this.here, wait: true }; }
  protected fresh() { this.legLen = 0; this.target = null; this.offered = false; this.idle = 0; this.ctx.state.stamina = 100; }

  override tick(dt: number) {
    if (this.over) return;
    if (!this.legLen) { const a = this.aim(); if (a) this.legLen = Math.max(40, this.d(a)); }
    this.idle += dt; this.conduct.tick(dt); this.grounds.tick(dt); this.explain(dt);
    for (const t of this.tempers.values()) t.tick(dt);
    if (!this.target && !this.offered && (this.idle > this.patience || this.s.stepTime > 600) && this.aim()) { this.offered = true; this.sound('message', 0.6); this.say(HOST, MIKKO.lost); }
    this.step(dt);
    this.afoot.tick(dt, this, () => this.stands.filter((q) => q.live).map((q) => q.f.at));
    if (this.offered && !this.over) this.ui.set({ note: `Press ${this.ctx.input.usingPad ? 'X' : 'E'} to have Mikko mark the flag.` });
    if (this.over || (this.redraw -= dt) > 0) return;
    this.redraw = 0.15;
    const g = this.ui.map(true); g.canvas.parentElement!.style.width = 'min(18em,36vh)';
    this.sheet.draw(g, this.here, this.heading, this.pins(), this.home(), this.other());
  }
  override draw(fx: Markers) { if (this.target && !this.over) fx.beacon(this.target[0], this.target[1], 2.2, this.s.color, this.s.icon, false); }

  protected tag(fx: Markers, p: Person) { const d = this.d(p.at); if (!this.over && d > 4 && d < 150) fx.icon('dash', p.at[0], p.y + 2.5, p.at[1], clamp(d * 0.012, 0.25, 1)); }

  protected finish(score: number, note: string, parts: Part[], f: (v: number[]) => number) {
    this.over = true; this.target = null;
    const k = clamp(score);
    this.settle(k, note);
    judged(this.s, parts, f, k);
    this.s.plan.finale = [HOST, k >= 0.5 && this.triumphant ? INTRO[this.c.mode].won : INTRO[this.c.mode].meh];
    this.ui.compass(null);
    this.done = true;
  }
  protected get triumphant() { return true; }
  protected tally(note: string) {
    const { silver, gold, most } = this.c, f = ([p, h = 0]: number[]) => clamp(rate(p, silver, gold) - h);
    const parts: Part[] = [{ label: 'Points', v: this.points, best: Math.max(most, this.points), step: 5, show: (v) => String(Math.round(v)), aim: (v) => `${Math.round(v)}+` }];
    parts.push(...this.slips);
    this.finish(f([this.points, this.conduct.lost]), note, parts, f);
  }
  protected get scoreStat(): [string, string] { return ['Score/Gold', `${this.points}/${this.c.gold}`]; }
}

export class ScoreRun extends Run {
  got = new Set<Flag>();
  pickd: Flag | null = null;
  private warned = false; private late = false; private expired = false; private plan: Flag | null | undefined;
  constructor(s: Session, G: Gazetteer, c: Course, again: boolean, rng: () => number, grounds?: Grounds) { super(s, G, c, again, rng, grounds); this.patience = 60; }
  private graced = false; private since = 0; private skipped = new Set<Flag>();
  get spare() { return this.secs - (this.graced ? SCORE.grace : 0); }
  get rest() { return this.c.flags.filter((f) => !this.got.has(f)); }
  open() {
    this.fresh();
    this.ui.set({ eye: INTRO.score.name, body: INTRO.score.how });
    for (const f of this.c.flags) this.plant(f, `Punch ${f.points}-point flag`, () => this.punch(f), false);
    this.use('Hand in your card', this.c.start, 5, () => !this.over && this.got.size > 0, () => this.hand(), false);
    this.after(7, () => this.chat(HOST, MIKKO.flash));
  }
  protected aim() { return this.graced ? null : this.pickd?.at ?? null; }
  protected override home() { return this.c.start; }
  private punch(f: Flag) {
    const v = valueAt(f, this.s.elapsed);
    this.got.add(f); this.points += v; this.plan = undefined;
    const st = this.stand(f); if (st) this.pull(st);
    this.punched(f.at, `+${v} points · ${this.points} total`);
    if (v > f.points) this.say(HOST, 'Bonus flag! Snapped up in the nick of time.', true);
    else if (this.got.size % 2 === 0) this.chat(HOST, pick(MIKKO.good, this.rng));
    this.pickd = null;
  }
  private hand() {
    const cost = Math.min(this.points, lateCost(-this.spare));
    this.points -= cost;
    this.sound('checkpoint'); this.host.gesture('cheer');
    this.tally(`${this.points} points${cost ? ` (−${cost} late)` : ''}`);
  }
  protected step() {
    if (!this.graced && this.got.size && this.secs < 0.5) { this.graced = true; this.s.time = SCORE.grace; }
    const t = this.s.elapsed, rest = this.rest, spare = this.spare;
    if (this.graced && this.secs < 1.5) { this.hand(); return; }
    this.pickd = facing(this.here, this.heading, rest, this.pickd);
    const f = this.pickd, back = legTime(this.d(this.c.start));
    if (!this.warned && this.got.size && spare < back + 8) { this.warned = true; this.say(HOST, MIKKO.home, true); this.sound('notify'); }
    if (!this.late && this.graced) { this.late = true; this.target = null; this.offered = false; this.groan('Late! −1 point a second'); this.say(HOST, MIKKO.late, true); }
    const flash = rest.find((q) => q.until !== undefined);
    if (flash && !this.expired && t > flash.until!) { this.expired = true; this.s.hud.toast(MIKKO.flashGone, 2.5); }
    this.s.step.progress = this.graced ? `${this.points} pts · overtime` : `${this.points} pts`;
    if (this.graced) this.s.step.text = 'Overtime! Get back to Mikko';
    const homeward = this.got.size > 0 && (!f || (this.warned && Math.abs(turn(this.heading, bearing(this.here, this.c.start))) < 25) || this.graced);
    const to = homeward ? this.c.start : f?.at ?? this.c.start, deg = five(bearing(this.here, to));
    const v = f ? valueAt(f, t) : 0;
    this.ui.set({
      aside: this.graced ? 'Late!' : `${this.got.size}/${this.c.flags.length} flags`,
      title: homeward || !f ? 'Back to the finish' : `${v} pts · ${brief(f.where)}`,
      body: this.got.size || t > 14 ? '' : INTRO.score.how,
      extra: flash && !this.expired ? [`Bonus flag worth ${valueAt(flash, t)} for ${Math.ceil(flash.until! - t)}s more`] : [],
      stats: [this.scoreStat, ['Bearing', degText(deg)], ['Paces', String(roundTo(this.d(to), 5))]],
      note: this.graced ? `Late · −${lateCost(-spare)} point${lateCost(-spare) === 1 ? '' : 's'}. Hand in your card!` : this.warned ? `Head back · about ${Math.ceil(back)}s to the finish` : '',
    });
    this.ui.compass(this.heading, deg, homeward || !f ? 'Finish' : `${v} pts`);
  }
  protected pins(): Pin[] {
    const t = this.s.elapsed;
    return this.c.flags.map((f) => ({ at: f.at, text: String(valueAt(f, t)), on: f === this.pickd, done: this.got.has(f), color: valueAt(f, t) > f.points ? AMBER : undefined }));
  }
  override draw(fx: Markers) { super.draw(fx); if (this.got.size && !this.over) fx.beacon(this.c.start[0], this.c.start[1], 2.5, this.s.color, this.s.icon, false); }
  goal(): Goal {
    if (this.over) return { at: this.here, wait: true };
    if (this.plan && this.s.elapsed - this.since > 60) { this.skipped.add(this.plan); this.plan = undefined; }
    if (this.plan === undefined || (this.plan && this.got.has(this.plan))) {
      const rest = this.rest.filter((f) => !this.skipped.has(f));
      this.since = this.s.elapsed;
      if (this.graced) return { at: this.c.start, use: 'Hand in your card', gap: 3 };
      this.plan = this.style === 'sloppy' ? (this.got.size < 1 ? rest.sort((a, b) => this.d(a.at) - this.d(b.at))[0] ?? null : null)
        : this.style === 'safe' ? rest.filter((f) => f.points <= 20 && legTime(this.d(f.at)) + legTime(gap(f.at, this.c.start)) < this.spare).sort((a, b) => this.d(a.at) - this.d(b.at))[0] ?? null
        : bestTour(this.here, this.c.start, rest, this.s.elapsed, this.spare - 5, 0.95).tour[0] ?? null;
    }
    if (this.plan && this.style === 'best' && this.got.size && legTime(this.d(this.plan.at)) + homeTime(this.plan, this.c.start) > this.spare + 8) this.plan = null;
    return this.plan ? this.go(this.plan) : { at: this.c.start, use: 'Hand in your card', gap: 3 };
  }
}

class Runner {
  readonly p: Person; to: XZ | null = null; private sent = 0; private pace = 0; private mark: XZ; private stuck = 0; private check = 0;
  constructor(p: Person) { this.p = p; this.mark = [...p.at]; }
  get at() { return this.p.at; }
  run(to: XZ, pace: number) {
    if (this.to && gap(this.to, to) < 1 && Math.abs(pace - this.pace) < 0.6) return;
    if (this.to && gap(this.to, to) < 1 && this.sent < 3) return;
    this.to = to; this.pace = pace; this.sent = 0;
    this.p.walk(to, pace);
  }
  stop(face?: XZ) { this.to = null; this.stuck = 0; this.p.stand(face); }
  tick(dt: number, reach = 3) {
    if (!this.to) return false;
    this.sent += dt;
    if ((this.check += dt) > 2) {
      this.check = 0;
      if (gap(this.mark, this.at) < 1) { this.stuck += 2; this.p.walk(this.to, this.pace); } else this.stuck = 0;
      this.mark = [...this.at];
    }
    return gap(this.at, this.to) < reach || this.stuck >= 10;
  }
}

export class RivalRun extends Run {
  i = 0; sven: Runner; beaten = false; theirs = 0; wins = 0;
  private wait = 0; private astray = false; private live = false; private look: Flag | null = null; private choice: Flag | null = null;
  constructor(s: Session, G: Gazetteer, c: Course, again: boolean, rng: () => number, grounds?: Grounds) {
    super(s, G, c, again, rng, grounds);
    this.sven = new Runner(this.person(SVEN.name, s.sites.nearby(s.here, 3, 5, s.ctx.services.player.yaw - 0.8), runners.sven(s.ctx)));
    this.sven.p.stand(s.here); this.sven.p.gesture('stretch', 2);
    this.after(5, () => this.bark(SVEN.hello));
  }
  protected override get triumphant() { return this.points > this.theirs; }
  protected override tally(note: string) { super.tally(note); if (this.points === this.theirs) this.s.plan.finale = [HOST, SVEN.tie]; }
  get leg(): Leg { return this.c.legs[this.i]; }
  private bark(l: readonly string[]) { if (this.d(this.sven.at) < 60) this.sven.p.say(pick(l, this.rng)); }
  protected aim() { return this.live ? (this.look ?? this.leg.flag).at : null; }
  open(i: number) {
    this.i = i; this.fresh(); this.live = true; this.beaten = false; this.look = null; this.choice = null;
    const { flag, alt, decoy } = this.leg;
    this.patience = legTime(this.d(flag.at)) * 2.4 + 30;
    this.plant(flag, `Punch the ${RIVAL.rich}-point flag`, () => this.punch(true));
    this.plant(alt!, `Punch the ${RIVAL.safe}-point flag`, () => this.punch(false));
    if (decoy) {
      const st = this.plant(decoy, `Punch control ${decoy.code}`, () => this.stray(st, flag, 'Decoy'));
    }
    this.astray = !!decoy; this.wait = i ? 1 : 1.5;
    if (i) this.wait = clamp(0.5 + (gap(flag.at, this.here) - gap(flag.at, this.sven.at)) / 8, 0, 6);
    this.sven.stop(flag.at);
    this.ui.set({ eye: `Fork ${i + 1} of ${this.c.legs.length}`, body: i ? '' : INTRO.rival.how });
  }
  private punch(rich: boolean) {
    const f = rich ? this.leg.flag : this.leg.alt!, v = forkPoints(rich, this.beaten);
    this.live = false; this.points += v;
    if (rich && !this.beaten) { this.wins++; this.theirs += RIVAL.second; this.bark(SVEN.beaten); this.punched(f.at, `Beat Sven! +${v}`); this.chat(HOST, pick(MIKKO.good, this.rng)); }
    else if (rich) { this.punched(f.at, `Sven got here first · +${v}`); this.ui.jolt(); }
    else { if (!this.beaten) this.theirs += RIVAL.rich; this.bark(SVEN.safe); this.punched(f.at, `Safe flag · +${v}`); }
    this.sven.stop(this.here);
    if (this.i === this.c.legs.length - 1) this.tally(`${this.points}–${this.theirs} ${this.points > this.theirs ? 'over' : 'against'} Sven`);
    this.done = true;
  }
  protected step(dt: number) {
    if (!this.live) return;
    const { flag, alt, decoy } = this.leg, S = this.sven;
    if (!this.beaten && (this.wait -= dt) <= 0) {
      const to = this.astray ? decoy!.at : flag.at, mine = this.d(flag.at), his = gap(S.at, flag.at);
      const form = this.leg.form ?? 'steady';
      if (!S.to) this.bark(form === 'steady' || this.leg.blunder ? SVEN.go : SVEN[form]);
      S.run(to, rivalPace(mine - his, FORM[form].pace));
      if (S.tick(dt)) {
        if (this.astray) { this.astray = false; this.wait = RIVAL.blunder; S.stop(this.here); S.p.gesture('shrug', 2); this.bark(SVEN.blunder); this.s.hud.toast('Sven ran to a decoy!', 2.5); }
        else { this.beaten = true; this.theirs += RIVAL.rich; S.stop(this.here); S.p.gesture('cheer', 2); this.bark(SVEN.first); this.groan(`Sven took the ${RIVAL.rich} · now worth ${RIVAL.second}`); }
      }
    }
    this.look = facing(this.here, this.heading, [flag, alt!], this.look)!;
    const f = this.look, rich = f === flag, v = forkPoints(rich, this.beaten), deg = five(bearing(this.here, f.at));
    const his = Math.round(gap(S.at, flag.at));
    this.s.step.progress = `${this.points} pts`;
    this.ui.set({
      aside: `Sven ${this.theirs}`, title: brief(f.where), body: this.i || this.s.elapsed > 14 ? '' : INTRO.rival.how,
      extra: [`${rich ? '▶ ' : ''}Race: ${this.beaten ? `${RIVAL.second} pts (Sven took it)` : `${RIVAL.rich} · ${FORM[this.leg.form ?? 'steady'].word} (${roundTo(his, 5)})`}`, `${rich ? '' : '▶ '}Safe flag: ${RIVAL.safe} pts · ${degText(five(bearing(this.here, alt!.at)))}`],
      stats: [this.scoreStat, ['Bearing', degText(deg)], ['Paces', String(roundTo(this.d(f.at), 5))]],
      note: this.beaten && rich ? 'Sven beat you there. The safe flag pays more now.' : '',
    });
    this.ui.compass(this.heading, deg, `${v} pts`);
  }
  protected pins(): Pin[] {
    if (!this.live) return [];
    const { flag, alt } = this.leg;
    return [{ at: flag.at, text: String(forkPoints(true, this.beaten)), on: this.look === flag }, { at: alt!.at, text: String(RIVAL.safe), on: this.look === alt, color: GREEN }];
  }
  protected override other() { return { at: this.sven.at, color: BLUE }; }
  override draw(fx: Markers) { super.draw(fx); this.tag(fx, this.sven.p); }
  goal(): Goal {
    if (!this.live) return { at: this.here, wait: true };
    const { flag, alt } = this.leg;
    if (!this.choice || (this.choice === flag && this.beaten && this.style === 'best')) {
      const edge = gap(this.sven.at, flag.at) / FORM[this.leg.form ?? 'steady'].pace + (this.astray ? 12 : 0) - (this.d(flag.at) * 1.15) / 6;
      this.choice = this.style === 'bold' ? flag : this.style === 'safe' ? alt! : this.style === 'sloppy' ? flag : edge > -4 ? flag : alt!;
    }
    if (this.style === 'sloppy' && !this.beaten) return { at: this.here, wait: true };
    return this.go(this.choice);
  }
}

export class ShadowRun extends Run {
  i = 0; pip: Person; fooled = 0; clean = 0; choice: PipChoice; private joined = false; private decoy: Stand | null = null; private start: XZ; private late = 0;
  private live = false; private bait: Flag | null = null; private lured = false; private tailing = false; private warned = false; private plan: 'bait' | 'go' | null = null;
  constructor(s: Session, G: Gazetteer, c: Course, again: boolean, rng: () => number, grounds?: Grounds) {
    super(s, G, c, again, rng, grounds);
    this.pip = this.person(PIP.name, s.sites.nearby(s.here, 3, 5, s.ctx.services.player.yaw - 0.8), runners.pip(s.ctx));
    this.pip.stand(s.here); this.pip.gesture('wave');
    this.choice = new PipChoice(this, this.pip, () => !this.over);
    this.start = s.sites.nearby(s.here, 3, 5, s.ctx.services.player.yaw - 0.8);
    this.say(HOST, again ? PIP_ASK.again : PIP_ASK.hello, true);
    this.after(2, () => { if (!this.joined) this.bark([PIP_ASK.ask]); });
    const free = () => this.choice.live && !this.offered && !this.stands.some((q) => q.live && this.d(q.f.at) < ORIENT.reach + 2);
    this.use(INVITE_PIP, () => this.pip.at, 12, () => !this.choice.along && free(), () => this.invite(), false);
    s.prompt({ label: WAIT_PIP, at: null, radius: 0, priority: 2, enabled: () => this.onFoot && this.choice.along && free(), run: () => this.part() });
  }
  invite() {
    if (this.choice.along || !this.choice.invite()) return;
    this.joined = true; this.chase = new Tail(); this.fooled = 0; this.plan = null;
    if (this.live) this.plantDecoy();
    if (!this.i) this.ui.set({ body: INTRO.shadow.how });
    this.bark(PIP.hello); this.tail();
  }
  private part() {
    this.choice.wait(); this.tailing = false; this.fooled = 0; this.chase = new Tail(); this.plan = null;
    if (this.decoy) this.decoy.live = false;
    this.bark([PIP_ASK.wait]);
  }
  override tick(dt: number) {
    this.choice.tend();
    super.tick(dt);
    if (!this.joined && this.choice.live && (this.late -= dt) <= 0 && (this.pip as unknown as { mode: string }).mode === 'stand' && gap(this.pip.at, this.start) > 3 && gap(this.pip.at, this.here) > 5) {
      this.late = 2;
      this.pip.walk(this.start, 4, () => this.pip.stand(this.here));
    }
    this.choice.tend();
  }
  get leg(): Leg { return this.c.legs[this.i]; }
  chase = new Tail(); private look = 0; private sees = true; private pace = 0;
  get busy() { return this.fooled > 0 || this.chase.searching > 0; }
  get copied() { return this.choice.along && copying(this.d(this.pip.at), this.busy); }
  private bark(l: readonly string[]) { if (this.d(this.pip.at) < 50) this.pip.say(pick(l, this.rng)); }
  private tail() { if (!this.choice.along) return; this.tailing = true; this.pace = this.chase.pace; this.pip.follow(() => this.here, 3, this.pace); }
  protected aim() { return this.live ? this.leg.flag.at : null; }
  open(i: number) {
    this.i = i; this.fresh(); this.live = true; this.bait = this.leg.decoy ?? null; this.lured = false; this.warned = false; this.plan = null;
    this.patience = legTime(this.d(this.leg.flag.at)) * 2.4 + 40;
    this.plant(this.leg.flag, `Punch control ${this.leg.flag.code}`, () => this.punch());
    this.decoy = null;
    if (this.choice.along) this.plantDecoy();
    this.ui.set({ eye: `Flag ${i + 1} of ${this.c.legs.length}`, aside: `Code ${this.leg.flag.code}`, title: brief(this.leg.flag.where), body: i ? '' : this.choice.along ? INTRO.shadow.how : PIP_ASK.how });
  }
  private plantDecoy() {
    if (this.decoy) { this.decoy.live = !this.lured; return; }
    const b = this.bait;
    if (b) this.decoy = this.plant(b, `Point Pip at decoy ${b.code}`, () => this.lure());
  }
  private lure() {
    const b = this.bait;
    if (!b || this.lured || !this.choice.along) return;
    this.lured = true;
    const st = this.stand(b); if (st) st.live = false;
    this.fooled = SHADOW.fooled; this.tailing = false; this.chase = new Tail();
    this.pip.walk(b.at, 5); this.emote('point', 1, true);
    this.bark(PIP.fooled); this.sound('select');
    this.s.hud.toast(`Pip fell for the decoy · go now!`, 3);
    this.after(3, () => { if (this.fooled > 0) this.pip.gesture('look_around', 3); });
  }
  private punch() {
    const copied = this.copied, v = shadowPoints(copied);
    this.live = false; this.points += v;
    if (copied) { this.bark(PIP.copied); this.pip.gesture('cheer'); this.punched(this.leg.flag.at, `Pip copied you · +${v}`); this.ui.jolt(); }
    else { this.clean++; if (this.choice.along) this.bark(PIP.lost); this.punched(this.leg.flag.at, `Clean punch! +${v}`); }
    if (this.i === this.c.legs.length - 1) {
      this.choice.end(); this.tailing = false;
      this.tally(this.joined ? `${this.clean} of ${this.c.legs.length} flags unshared` : `${this.c.legs.length} flags found`);
      if (!this.joined) this.s.plan.finale = [HOST, PIP_ASK.won];
    }
    this.done = true;
  }
  protected step(dt: number) {
    const d = this.d(this.pip.at), along = this.choice.along;
    if (!along) {
      if (!this.live) return;
      const f = this.leg.flag, deg = five(bearing(this.here, f.at)), left = this.d(f.at);
      this.s.step.progress = `${this.points} pts`;
      this.ui.set({
        body: this.i || this.s.elapsed > 14 ? '' : PIP_ASK.how, extra: [], stats: [this.scoreStat, ['Bearing', degText(deg)], ['Paces', String(roundTo(left, 5))]],
        note: `Pip is waiting · flag worth ${SHADOW.full}`,
      });
      this.ui.gauges([]);
      this.ui.compass(this.heading, deg, `${SHADOW.full} pts`);
      return;
    }
    if (this.fooled > 0 && (this.fooled -= dt) <= 0) { this.fooled = 0; this.bark(PIP.back); this.tail(); }
    if (this.fooled <= 0 && (this.tailing || this.chase.searching > 0)) {
      if ((this.look -= dt) <= 0) { this.look = 0.4; this.sees = d < 12 || this.s.sites.clearLine(this.pip.at, this.here); }
      const e = this.chase.tick(dt, d, this.sees, this.speed > 3);
      if (e === 'lost') { this.tailing = false; this.pip.stand(); this.pip.gesture('look_around', 3); if (d < 40) { this.bark(PIP.search); this.s.hud.toast('Pip lost sight of you!', 2.5); } }
      else if (e === 'found') { this.bark(PIP.back); this.tail(); }
      else if (e === 'winded') { this.bark(PIP.winded); this.s.hud.toast('Pip is out of breath. Go!', 2.5); }
      if (this.tailing && this.pace !== this.chase.pace) this.tail();
    }
    if (!this.live) return;
    const f = this.leg.flag, deg = five(bearing(this.here, f.at)), left = this.d(f.at), copied = this.copied;
    if (!this.warned && copied && left < 30) { this.warned = true; this.chat(HOST, 'Pip’s right on your heels! Open up a gap first.'); }
    this.s.step.progress = `${this.points} pts`;
    const bait = this.bait && !this.lured && !this.busy ? [`Decoy to shake Pip: ${degText(five(bearing(this.here, this.bait.at)))} · ${roundTo(this.d(this.bait.at), 5)} paces`] : [];
    this.ui.set({
      body: this.i || this.s.elapsed > 14 ? '' : INTRO.shadow.how, extra: bait, stats: [this.scoreStat, ['Bearing', degText(deg)], ['Paces', String(roundTo(left, 5))]],
      note: this.fooled > 0 ? `Pip is busy with the decoy · ${Math.ceil(this.fooled)}s` : this.chase.searching > 0 ? 'Pip lost sight of you' : this.chase.winded > 0 && !copied ? `Pip is winded · flag worth ${SHADOW.full}` : copied ? `Pip is on your tail · flag worth ${SHADOW.shared}` : `Pip shaken off · flag worth ${SHADOW.full}`,
    });
    this.ui.gauges([['Gap to Pip', d / (SHADOW.near * 1.6)]]);
    this.ui.compass(this.heading, deg, `${shadowPoints(copied)} pts`);
  }
  protected pins(): Pin[] {
    if (!this.live) return [];
    const out: Pin[] = [{ at: this.leg.flag.at, text: String(this.i + 1), on: true }];
    if (this.bait && !this.lured && this.choice.along) out.push({ at: this.bait.at, text: '?', color: AMBER });
    return out;
  }
  protected override other() { return { at: this.pip.at, color: BLUE }; }
  override draw(fx: Markers) { super.draw(fx); this.tag(fx, this.pip); }
  goal(): Goal {
    if (!this.live) return { at: this.here, wait: true };
    if (!this.choice.along) return { ...this.go(this.leg.flag), calm: this.style === 'sloppy' };
    this.plan ??= this.style === 'sloppy' ? 'go' : this.bait && (this.style === 'safe' || (this.style === 'best' && this.d(this.pip.at) < 35)) ? 'bait' : 'go';
    if (this.plan === 'bait' && this.bait && !this.lured) return this.go(this.bait);
    return { ...this.go(this.leg.flag), calm: this.style === 'sloppy' };
  }
}

export class DriftRun extends Run {
  i = 0; drift: Drift; from: XZ; deg = 0; len = 0;
  private zone: XZ = [0, 0]; private r = 26; private inside = false; private entered = false;
  private live = false; private post: XZ | null = null; private postProp: Prop | null = null; private told = false; private viaPost = false; private advised = false;
  constructor(s: Session, G: Gazetteer, c: Course, again: boolean, rng: () => number, grounds?: Grounds) { super(s, G, c, again, rng, grounds); this.drift = new Drift(rng() < 0.5 ? -1 : 1); this.from = s.here; }
  get leg(): Leg { return this.c.legs[this.i]; }
  protected aim() { return this.live ? this.leg.flag.at : null; }
  protected override inPlay(at: XZ) { return !!this.post && gap(this.post, at) < 1; }
  private sight() { this.from = [...this.here]; this.deg = five(bearing(this.from, this.zone)); this.len = this.d(this.zone); }
  private lead(done: number, t: number) {
    const g = goldTime(this.c.par, this.c.clock, this.conduct.lost), all = this.c.legs.reduce((s, l) => s + legTime(l.way), 0);
    return g ? (g * this.c.legs.slice(0, done).reduce((s, l) => s + legTime(l.way), 0)) / all - t : NaN;
  }
  open(i: number) {
    this.i = i; this.fresh(); this.live = true; this.viaPost = this.style === 'safe';
    const { flag, decoy, post } = this.leg;
    this.zone = decoy ? [(flag.at[0] + decoy.at[0]) / 2, (flag.at[1] + decoy.at[1]) / 2] : along(flag.at, flag.code * 37, 12);
    this.r = decoy ? gap(flag.at, decoy.at) / 2 + 10 : 26; this.inside = this.entered = false;
    this.drift.reset(this.drift.steady); this.sight();
    this.patience = legTime(this.len) * 2.6 + 35;
    this.plant(flag, `Punch control ${flag.code}`, () => this.punch());
    if (decoy) { const st = this.plant(decoy, `Punch control ${decoy.code}`, () => this.stray(st, flag, 'Wrong control')); }
    this.post = post ?? null;
    if (post) {
      const p = (this.postProp = this.grounds.get(postPiece(post)));
      if (p.lamp) p.lamp.emissiveIntensity = 2;
      this.s.cleanupStep(() => { if (p.lamp) p.lamp.emissiveIntensity = 0; this.grounds.spare(postPiece(post)); });
      this.use('Calibrate compass', post, 3.5, () => this.live && !!this.post, () => {
        this.post = null; if (this.postProp?.lamp) this.postProp.lamp.emissiveIntensity = 0;
        this.drift.reset(DRIFT.post); this.sight(); this.sound('checkpoint', 0.6); this.emote('interact', 0.8, true);
        this.s.hud.toast(`Compass calibrated · steady for ${DRIFT.post}s`, 3);
      });
    }
    this.ui.set({ eye: `Flag ${i + 1} of ${this.c.legs.length}`, aside: `Code ${flag.code}`, title: brief(flag.where), body: i === 0 ? INTRO.drift.how : post && !this.advised ? 'Or detour to a blue survey post for a long, steady fix.' : '' });
    if (i && post) this.advised = true;
  }
  private punch() {
    this.live = false;
    const ahead = this.lead(this.i + 1, this.s.elapsed);
    this.punched(this.leg.flag.at, `Control ${this.leg.flag.code} · ${Number.isNaN(ahead) ? `${Math.round(this.s.stepTime)}s` : `${Math.abs(Math.round(ahead))}s ${ahead >= 0 ? 'ahead of' : 'behind'} Mikko`}`);
    if (this.i === this.c.legs.length - 1) {
      const { par, clock: limit } = this.c, t = this.s.elapsed, f = ([a, b = 0]: number[]) => timedScore(a, par, limit, b);
      const parts: Part[] = [{ label: 'Time', v: t, best: Math.min(t, Math.floor(par / 5) * 5), step: 5, show: (v) => clock(Math.floor(v)), aim: (v) => `<${clock(v)}` }];
      parts.push(...this.slips);
      this.finish(f([t, this.conduct.lost]), this.conduct.lost > 0 ? `${this.c.legs.length} controls` : 'Clean card', parts, f);
    } else if (this.i % 2) this.chat(HOST, pick(MIKKO.good, this.rng));
    this.done = true;
  }
  protected step(dt: number) {
    if (!this.live) return;
    const D = this.drift;
    if (D.tick(dt, this.speed, this.gait.rushing)) { this.sight(); this.sound('select', 0.7); this.s.hud.toast('Needle steadied · fresh bearing', 2); }
    if (!this.told && D.share > 0.35) { this.told = true; this.say(HOST, 'Your needle’s wandering. Stop for a moment to steady it, or trust your eyes.'); }
    const left = this.d(this.zone), code = this.leg.flag.code;
    this.inside = left < this.r + (this.inside ? 6 : 0);
    if (this.inside && !this.entered) { this.entered = true; this.sound('checkpoint', 0.45, undefined, 0.8); this.ctx.input.rumble?.(0.15, 80); }
    this.deg = five(bearing(this.here, this.zone));
    const ahead = Math.min(this.lead(this.i, this.s.elapsed - this.s.stepTime), this.lead(this.i + 1, this.s.elapsed));
    const pace = Number.isNaN(ahead) ? 'Out of reach' : Math.abs(ahead) < 1 ? 'Level' : `${Math.abs(Math.round(ahead))}s ${ahead > 0 ? 'ahead' : 'behind'}`;
    this.s.step.progress = `${this.i}/${this.c.legs.length}`;
    this.ui.set({
      extra: this.post && !this.inside ? [`Survey post: ${degText(five(bearing(this.here, this.post)))} · ${roundTo(this.d(this.post), 5)} paces`] : [],
      stats: [this.inside ? ['Find', `#${code}`] : ['Bearing', degText(this.deg)], ['Mikko’s pace', pace]],
      note: this.inside ? `You’re in the circle. Look for flag ${code}.` : D.steady > 0 ? `Calibrated · steady for ${Math.ceil(D.steady)}s` : D.still > 0.2 ? 'Steadying the needle…' : D.share > 0.3 ? 'Needle drifting. Stand still to steady it.' : '',
    });
    this.ui.gauges(this.inside ? [] : [['True north', 1 - D.share]]);
    this.ui.compass(D.read(this.heading), this.inside ? undefined : Math.round(bearing(this.here, this.zone)), this.inside ? `Search for flag ${code}` : D.share > 0.3 ? 'drifting' : `${Math.max(5, roundTo(left - this.r, 5))} paces`);
  }
  protected pins(): Pin[] {
    if (!this.live) return [];
    const out: Pin[] = [{ at: this.zone, text: '', ring: this.r }];
    if (this.post) out.push({ at: this.post, text: 'C', color: BLUE });
    return out;
  }
  goal(): Goal {
    if (!this.live) return { at: this.here, wait: true };
    if (this.viaPost && this.post) return { at: this.post, use: 'Calibrate compass', gap: 2 };
    if (this.style === 'best' && (Math.abs(this.drift.off) > 25 || this.drift.still > 0) && !this.inside) return { at: this.here, wait: true };
    return this.go(this.leg.flag);
  }
}

export type AnyRun = ScoreRun | RivalRun | ShadowRun | DriftRun;
