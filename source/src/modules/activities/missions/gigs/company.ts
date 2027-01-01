import type { XZ } from '../../../../core/data.ts';
import { planningAt } from '../../play-fix/deliver/openkitchens.ts';
import { Fold } from '../../nmission/fold.ts';
import type { GameEvents } from '../../../../core/types.ts';
import type { Actor, Ped } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import { dashFailure, NightDeck, linesFor, nightDashes } from '../../njobs/nightshift.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import type { Director } from '../../session.ts';
import type { LiveRun } from '../flow.ts';
import type { Contract } from '../gigs.ts';
import { haulFor } from '../../nstuck/catering.ts';
import { dashOf, jobOf } from '../jobs.ts';
import type { Meter } from '../meter.ts';
import type { People } from '../people.ts';
import { Arrivals } from '../../bugseat/prompt.ts';
import { Bags, Deck, Quiet } from './deck.ts';
import { FRAGILE } from './diners.ts';
import { dressAll, dressingOf, type Dressing } from './dress.ts';
import { accent, at, Extra, sendAway, walkOn, type ExtraHost } from './extras.ts';
import * as L from './lines.ts';
import { spoken } from '../../cabby-words/words.ts';
import { TEMPERS, type Temper } from './riders.ts';
import { CHASE, PANTING, WAITING } from './stories.ts';
import { Purse, TrickWatch, type Body } from './stunts.ts';
import { enlist, Rivals } from '../../play-world/gigs/rivals.ts';

type Run = LiveRun;

const body = (v: Vehicle): Body => ({ id: v.id, x: v.position.x, z: v.position.z, yaw: v.yaw, speed: v.speed, w: v.size.x, l: v.size.z, driven: v.driver === 'ai' });

export class Company {
  private d: Director;
  private people: People;
  private pop: (title: string, parts: (string | { good: string })[], secs: number) => void;
  private deck: Deck;
  private key = '';
  private quiet = new Quiet();
  private run?: Run;
  private dress?: Dressing;
  private meter?: Meter;
  private scale: (v: number) => number = (v) => v;
  private offs: (() => void)[] = [];
  private retried = false;
  private planned?: Plan;

  private step?: Step;
  private c?: Contract;
  private t = 0;
  private span = 0;
  private best = 0;
  private idle = 0;
  readonly arrivals = new Arrivals();
  private beats = new Set<string>();
  private last = new Map<string, number>();
  private prev: XZ = [0, 0];
  private extra?: Extra;
  private laying = false;
  private purse = new Purse(0);
  private watch = new TrickWatch();
  private traffic: Body[] = [];
  private scan = 0;
  private offRoad = false;
  private slowTick = 0;
  private buddy?: Actor;
  private rivals = new Rivals();
  private later: { t: number; who: string; text: string; keep: boolean }[] = [];
  won = 0;
  tricks = 0;

  constructor(d: Director, people: People, pop: (title: string, parts: (string | { good: string })[], secs: number) => void) {
    this.d = d; this.people = people; this.pop = pop;
    const rng = d.ctx.rng('activities.company'), bags = new Bags(rng), S = d.ctx.services;
    this.deck = new NightDeck(rng, () => this.planned);
    dressAll(d.list() as Parameters<typeof dressAll>[0], () => ({ level: d.reputation().level, extras: !!S.pedestrians?.spawnActor, ready: (a) => !!S.characters?.clipInfo?.(a), draw: (l) => bags.draw(l) }),
      (use) => (this.key ? bags.open(this.key, use) : use()));
    nightDashes(d.list() as Parameters<typeof dressAll>[0], () => S.env?.time ?? 12, () => this.key, () => d.active?.());
  }

  planning(key: string) { this.key = key; planningAt(key); }

  heard(line: [string, string] | undefined, cuts = true) { if (line) this.quiet.heard(line[1], cuts); }

  private say(who: string, text: string | undefined, urgent = false) {
    if (!text || (!urgent && !this.quiet.free(1))) return false;
    if (urgent) this.d.hush();
    this.d.say(spoken(this.dress?.kind, who, text));
    this.quiet.heard(text, urgent);
    return true;
  }
  private tell(who: string, text: string, delay = 0, keep = false) {
    if (delay > 0) { this.later.push({ t: delay, who, text, keep }); return; }
    this.d.say(spoken(this.dress?.kind, who, text)); this.quiet.heard(text, false);
  }
  private once(k: string) { if (this.beats.has(k)) return false; this.beats.add(k); return true; }
  private every(k: string, secs: number) {
    const now = this.d.ctx.time;
    if (now - (this.last.get(k) ?? -99) < secs) return false;
    this.last.set(k, now);
    return true;
  }
  private get temper(): Temper | undefined { const k = this.c?.soul?.rider; return k ? TEMPERS[k] : undefined; }
  private react(k: keyof Temper, secs = 12, urgent = false) {
    const t = this.temper, list = t?.[k];
    if (!list || !this.c || this.people.boarding || !this.d.car()) return false;
    if (!urgent && !this.quiet.free(1)) return false;
    if (!this.every(`rider.${k}`, secs) || !this.every('rider.any', urgent ? 3 : 6)) return false;
    return this.say(this.c.who, this.deck.draw(list), urgent);
  }

  begin(r: Run, meter: Meter | undefined, retried: boolean, scale: (v: number) => number) {
    this.end();
    const dress = dressingOf(r.plan);
    this.planned = r.plan;
    if (!dress) return;
    this.run = r; this.dress = dress; this.meter = meter; this.retried = retried; this.scale = scale;
    this.quiet.reset(); this.last.clear(); this.won = this.tricks = 0; this.later = []; this.after = undefined; this.parting = '';
    if (meter) { meter.voice = (k, c) => this.voice(k, c); meter.aside = () => this.aside(); }
    if (dress.kind !== 'taxi') this.rivals.begin(this.d, r.plan, dress.stunts, walkOn);
    const ev = this.d.ctx.events, on = <K extends keyof GameEvents>(n: K, f: (e: GameEvents[K]) => void) => this.offs.push(ev.on(n, (e) => { if (this.step) f(e); }));
    const mine = (v?: Vehicle) => !!v && v === this.d.car();
    if (dress.kind === 'taxi') {
      this.offs.push(() => this.arrivals.end());
      on('vehicle:crash', (e) => { if ((mine(e.vehicle) || mine(e.other)) && e.force >= 4) this.watch.knock(); });
      on('vehicle:land', (e) => { if (mine(e.vehicle) && e.airTime > 0.45) { if (!this.trick('air')) this.react('bump', 15); } });
      on('traffic:react', (e) => { const car = this.d.car(); if (e.kind === 'nearMiss' && car && car.speed > 10 && dist(at(e.vehicle), at(car)) < 20) this.trick('near'); });
      on('vehicle:horn', (e) => { if (mine(e.vehicle) && this.t > 3) this.react('horn', 20); });
      this.tell(L.DISPATCH, this.deck.draw(retried ? L.CAB_AGAIN : L.CAB_CALLS), 1.2, true);
    } else if (dress.kind === 'delivery' || dress.kind === 'dash') {
      on('player:traverse', () => { this.bystander(L.PASSERS.vault, 6, true); if (dress.dash) { if (this.once('vault') && this.quiet.free(1)) this.say(L.BUDDY, this.deck.draw(linesFor(r.plan, L.DASH_VAULT))); } else this.trick('vault'); });
      on('vehicle:hop', (e) => { if (mine(e.vehicle)) this.trick('hop'); });
      on('vehicle:weave', () => this.trick('weave'));
      if (dress.kind === 'delivery') this.tell(L.DISPATCH, this.deck.draw(retried ? L.AGAIN : L.CALLS), 0.8, true);
      else if (retried) this.tell(L.BUDDY, this.deck.draw(L.DASH_AGAIN));
    }
  }

  private voice(k: string, c: Contract) {
    if (!c.soul) return false;
    if (c.ride) {
      if (k === 'chat') return true;
      if (k === 'ouch') { if (c.soul.tale?.ouch && this.once('ouch1')) this.say(c.who, c.ouch, true); else this.react('ouch', 8, true); return true; }
      if (k === 'late') { this.react('late', 18); return true; }
      if (k === 'slow') { if (this.every('slow', 9)) this.say(c.who, this.once('slow1') ? c.slow : this.deck.draw(this.temper?.slow ?? [c.slow ?? '']), true); return true; }
      return false;
    }
    if (k === 'ouch') {
      if (this.meter?.fragile) this.meter.flash(this.deck.draw(FRAGILE[c.careGauge ?? ''] ?? FRAGILE.Soup));
      else this.meter?.flash(c.ouch ?? this.deck.draw(L.COURIER.knock));
      return true;
    }
    if (k === 'late') { this.say(L.DISPATCH, this.deck.draw(L.COURIER.late)); return true; }
    return false;
  }

  private aside() {
    if (this.c?.soul?.jog && this.people.jog?.on) return 'Run them down!';
    return this.extra?.note ?? '';
  }

  enter(s: Step) {
    this.clear();
    const r = this.run, dr = this.dress;
    if (!r || !dr) return;
    this.step = s; this.t = 0; this.idle = 0; this.beats.clear(); this.prev = this.d.here();
    this.span = this.best = dist(this.prev, s.at);
    if (dr.kind === 'taxi' && this.meter && !dr.stunts.has(s)) this.arrivals.enter({ ...this.host(), meter: this.meter, scale: this.scale, guest: () => this.people.guest }, r.plan, s, jobOf(r.plan), () => r.guide, dr.n);
    this.heard(s.intro, false);
    this.c = jobOf(r.plan)?.deals.get(s);
    this.purse = new Purse(this.c?.tip ?? 20);
    this.watch = new TrickWatch(); this.offRoad = false; this.scan = 0; this.slowTick = 1.5;
    this.laying = dr.stunts.has(s) || (dr.kind === 'delivery' && r.i === 0 && this.span > 110 && !this.d.car());
    if (dr.kind === 'taxi' && !this.c && r.i > 0 && s.type === 'stop' && !this.arrivals.on) this.tell(L.DISPATCH, this.deck.draw(r.i === r.plan.steps.length - 2 ? L.CAB_LAST : L.CAB_NEXT), 5);
    if (dr.buddy) {
      const b = dr.buddy, spot = this.d.sites.open([b.at[0] + 3, b.at[1] + 3], 8, 1);
      if (!this.d.sites.blocked(spot, 0.6)) this.buddy = enlist(this.d, 'buddy', spot, kit.yawTo(spot, this.prev), 'wave', () => walkOn(this.d, spot, kit.yawTo(spot, this.prev), b.appearance, 'wave')) ?? undefined;
    }
  }
  before() { this.arriving = !!this.meter?.deal; this.parting = ''; this.after = undefined; this.fold.arrive(!!this.run && this.run.i >= this.run.plan.steps.length - 1, () => this.extra?.arrive()); this.arriving = false; }
  private fold = new Fold();
  private arriving = false;
  private after?: [string, string];
  private follow = '';
  parting = '';

  finished(s: Step, line: [string, string] | undefined, stars?: number, streak = 0): [string, string] | undefined {
    if (!this.run || this.step !== s) return line;
    if (this.retried && !this.c && line && this.dress?.kind === 'taxi') {
      const next = jobOf(this.run.plan)?.deals.get(this.run.plan.steps[this.run.i + 1])?.soul?.rider;
      this.retried = false;
      if (next) line = [line[0], `${this.deck.draw(TEMPERS[next].again)} ${line[1]}`];
    }
    this.heard(line);
    const r = this.run, after = this.after;
    if (after && r.i < r.plan.steps.length - 1) this.tell(after[0], after[1], 0.1, true);
    if (stars !== undefined && streak >= 3 && streak % 3 === 0 && this.run.i < this.run.plan.steps.length - 1) this.tell(L.DISPATCH, this.deck.draw(L.STREAKS), 4.5, true);
    if (this.dress?.dash && !line) {
      const k = dashOf(this.run.plan)!, e = this.run.elapsed, i = e <= k.par ? 0 : e <= k.slow ? 1 : 2;
      if (this.buddy) { this.buddy.face(this.d.here()); this.buddy.play('cheer'); }
      return [this.buddy ? 'Study buddy' : L.BUDDY, this.dress.dash.bye[i]];
    }
    return line;
  }

  score(rows: [string, string][]) {
    const r = this.run, dr = this.dress;
    if (!r || !dr) return;
    this.fold.rows(rows, this.tricks && dr.kind === 'taxi' ? 'Tricks and extras' : 'Extras', this.won);
    if (this.after) r.plan.finale ??= this.after;
  }

  failed(why: string) {
    const dr = this.dress;
    if (!dr) return dashFailure(this.planned, why);
    if (why === 'Out of time' && L.FAILS[dr.kind]) return this.deck.draw(L.FAILS[dr.kind]);
    if (dr.dash && /lecture started/.test(why)) return dr.dash.fail.replace(/[.!]$/, '');
    return why;
  }

  private clear() {
    this.extra?.end(); this.extra = undefined;
    this.step = this.c = undefined; this.laying = false; this.follow = ''; this.later = this.later.filter((q) => q.keep);
  }
  end() {
    const b = this.buddy;
    if (b) { sendAway(b, 3); this.buddy = undefined; }
    this.rivals.end();
    this.clear();
    for (const f of this.offs.splice(0)) f();
    this.run = this.dress = this.meter = this.planned = undefined;
  }

  tick(dt: number) {
    if (!this.run || !this.step || dt <= 0) return;
    this.quiet.pass(dt);
    if (this.later.length) for (const q of this.later.splice(0)) { if ((q.t -= dt) <= 0) this.tell(q.who, q.text); else this.later.push(q); }
    if (this.people.resting && this.meter) return;
    const s = this.step, p = this.d.here(), prev = dist(p, this.prev) > 30 ? p : this.prev, left = dist(p, s.at), kind = this.dress!.kind;
    this.t += dt; this.prev = p;
    if (this.laying) this.lay();
    this.extra?.tick(dt, prev, p);
    this.rivals.tick(dt, this.run.i, this.t);
    if (kind === 'taxi') this.driving(dt, p, left);
    else if (kind === 'delivery') this.carrying(dt, p, left);
    else if (kind === 'dash') this.dashing(dt, p, left);
    this.best = Math.min(this.best, left);
  }

  private host(): ExtraHost {
    return { d: this.d, deck: this.deck, say: (w, t, u) => { if (u && this.arriving) { this.after = [w, t]; return true; } if (u) { this.tell(w, t); return true; } return this.say(w, t); }, pay: (v, pickup) => { if (pickup) this.meter?.ease(0.5); return this.pay(v); }, cheer: (a, v, tail) => this.cheer(a, v, tail) };
  }
  private pay(v: number) {
    if (v <= 0) return 0;
    if (this.meter?.deal) { this.meter.bonus(v); const got = this.scale(v); this.won += got; return got; }
    this.run!.bonus += v; const got = this.scale(v); this.won += got;
    return got;
  }
  private cheer(title: string, paid: number, tail?: string) { if (this.fold.take(title, paid)) return; if (this.arriving) { this.parting = ` · ${title}!`; return; } this.pop(title, paid ? [{ good: `+$${paid}` }, ...(tail ? [` · ${tail}`] : [])] : [tail ?? ''], 2.2); }

  private lay() {
    const r = this.run!, s = this.step!, dr = this.dress!, way = r.guide;
    if (!way || way.length < 40) { if (this.t > 3) this.laying = false; return; }
    this.laying = false;
    const kind = dr.stunts.get(s) ?? (dr.kind === 'delivery' && r.i === 0 ? 'wind' : undefined);
    if (!kind || kind === 'jog' || this.d.indoors()) return;
    const dash = dashOf(r.plan), prize = this.c ? Math.max(8, Math.round(this.c.tip * (kind === 'race' ? 0.6 : 0.45))) : Math.max(8, Math.round(r.plan.reward * 0.25));
    const pace = dash ? Math.min(6.2, way.length / (dash.par * 1.05)) : 5.1;
    this.extra = Extra.make(this.host(), kind, way, s.at, prize, { dash: !!dash, pace });
    if (!this.extra && kind === 'race') this.extra = Extra.make(this.host(), 'trail', way, s.at, prize, { dash: !!dash });
    if (!this.extra) return;
    if (kind === 'wind') this.tell(L.DISPATCH, this.deck.draw(L.SECOND_WIND), dr.n ? 5 : 6);
    else if (dash) this.tell(L.BUDDY, this.deck.draw(linesFor(this.planned, this.extra.kind === 'race' ? L.CHASE_BRIEF : L.NOTES_BRIEF)));
    else if (!dr.told?.has(s)) this.follow = L.STUNTS[this.extra.kind as L.StuntKind].brief;
  }

  private trick(k: L.Trick) {
    const c = this.c;
    if (!c || !this.meter || this.t < 2 || this.people.resting) return false;
    if (!c.soul?.tricks) { if (c.ride && (k === 'drift' || k === 'near' || k === 'cut')) this.react('stunt', 14); return false; }
    const v = this.purse.take(k, this.d.ctx.time);
    if (!v) return false;
    this.meter.bonus(0, 3);
    this.tricks++;
    this.cheer(L.TRICKS[k], this.pay(v), c.ride ? `${c.who} approves` : undefined);
    accent(this.d, 'trick', 'checkpoint', { volume: 0.4, pitch: 1.1 + this.purse.count * 0.06 });
    if (c.ride) this.react('stunt', 9);
    else if (this.quiet.free(2) && this.every('courier.trick', 20)) this.text(this.deck.draw(L.COURIER.trick));
    return true;
  }

  private text(line: string, who = this.c?.who) {
    if (!who || !this.say(`${who} (text)`, line)) return false;
    this.d.ctx.services.audio?.play('message', { volume: 0.4 });
    return true;
  }
  private hail(line: string) {
    const g = this.people.guest;
    if (!g) return false;
    if (g.ped) g.say(spoken(this.dress?.kind, '', line)[1]); else this.say(this.c?.who ?? L.DISPATCH, line);
    return true;
  }
  private shout(ped: Ped, text: string) {
    const { x, y, z } = ped.position;
    this.d.ctx.events.emit('ped:say', { text, x, y: y + 1.95, z, ped, kind: 'greet', ...(ped.gender && { gender: ped.gender, voice: ped.voice }) });
  }
  private bystander(lines: readonly string[], secs: number, urgent = false) {
    const peds = this.d.ctx.services.pedestrians, [x, z] = this.d.here();
    if (!peds?.near || this.d.indoors() || this.d.ctx.time - (this.last.get('by') ?? -99) < (urgent ? secs : secs * 2)) return;
    const who = peds.near(x, z, 14).find((q) => /^(walk|wait|idle|chat|phone)$/.test(q.state) && !q.name);
    if (!who) return;
    this.last.set('by', this.d.ctx.time);
    this.shout(who, this.deck.draw(lines));
  }

  private carrying(dt: number, p: XZ, left: number) {
    const S = this.d.ctx.services, car = this.d.car(), v = car ? Math.abs(car.speed) : Math.hypot(S.player.velocity.x, S.player.velocity.z), c = this.c;
    if (!c) {
      const g = this.people.guest;
      if (g && this.run!.i === 0 && dist(at(g), p) < 15 && this.once('hail')) g.say(this.deck.draw(L.COUNTER));
      if (this.run!.i === 0 && this.span > 160 && this.t > 14 && left > 70 && !this.beats.has('wait') && this.quiet.free(2)) {
        const first = jobOf(this.run!.plan)?.deals.values().next().value;
        if (first?.soul?.diner && !this.dress!.linked) this.text(this.deck.draw(WAITING), first.who);
        this.beats.add('wait');
      }
      return;
    }
    const who = c.soul?.diner;
    if (!who) return;
    if (this.dress!.order === 'catering' && this.once('haul')) { this.laying = false; this.follow = ''; this.extra?.end(); this.extra = haulFor(this.host(), this.run!, this.step!, this.meter); }
    this.idle = v < 0.6 ? this.idle + dt : 0;
    if (this.follow && this.dress!.linked && !this.beats.has('text') && this.t > 0.5 && this.quiet.free(0)) { this.beats.add('text'); this.tell(`${c.who} (text)`, who.text); S.audio?.play('message', { volume: 0.4 }); }
    else if (this.follow && this.t > 1.5 && this.quiet.free(0.3)) { if (left > 70) this.tell(L.DISPATCH, this.follow); this.follow = ''; }
    else if (!this.follow && this.t > 2 && left > 22 && !this.beats.has('text') && this.quiet.free(0.3)) { this.beats.add('text'); this.tell(`${c.who} (text)`, who.text); S.audio?.play('message', { volume: 0.4 }); }
    const g = this.people.guest;
    if (g) {
      const gap = dist(at(g), p);
      const jog = c.soul?.jog ? this.people.jog : undefined;
      if (jog?.on && this.once('chase')) this.tell(`${c.who} (text)`, this.deck.draw(CHASE));
      if (jog?.spent) { if (this.beats.has('chase') && this.once('spent')) { g.say(this.deck.draw(PANTING)); this.beats.add('hail'); } }
      else if (!c.soul?.jog && gap < (g.ped ? 17 : 14) && !this.beats.has('hail') && this.hail(who.hail)) this.beats.add('hail');
    }
    if (this.idle > 7 && left > 15 && this.quiet.free(2) && this.once('idle')) this.say(L.DISPATCH, this.deck.draw(L.COURIER.idle));
    if ((this.slowTick -= dt) > 0) return;
    this.slowTick = 2;
    if (this.t > 10 && v > 6.5 && !car) this.bystander(L.PASSERS.zoom, 15);
    else if (this.t > 8 && !car) this.bystander(L.PASSERS.food, 18);
  }

  private dashing(dt: number, p: XZ, left: number) {
    const tale = this.dress!.dash, r = this.run!, vel = this.d.ctx.services.player.velocity;
    if (!tale) return;
    const v = Math.hypot(vel.x, vel.z);
    if (this.dress!.order === 'catering' && this.once('haul')) { this.laying = false; this.follow = ''; this.extra?.end(); this.extra = haulFor(this.host(), this.run!, this.step!, this.meter); }
    this.idle = v < 0.6 ? this.idle + dt : 0;
    if (this.t > 10 && left < this.span * 0.6 && left > 50 && !this.beats.has('mid') && this.say(L.BUDDY, tale.mid)) this.beats.add('mid');
    if (r.time !== undefined && r.time < 11 && left > 25 && this.once('push')) this.say(L.BUDDY, tale.push, true);
    if (this.idle > 5 && this.t > 6 && this.quiet.free(1) && this.once('idle')) this.say(L.BUDDY, this.deck.draw(L.DASH_IDLE));
    if (this.buddy && dist(at(this.buddy), p) < 17 && this.once('hail')) this.buddy.say('In here! Come on!');
    if ((this.slowTick -= dt) > 0) return;
    this.slowTick = 2.5;
    if (v > 6 && this.t > 5) this.bystander(left < 80 ? L.PASSERS.late : L.PASSERS.zoom, 8);
  }

  private driving(dt: number, p: XZ, left: number) {
    const car = this.d.car(), c = this.c, S = this.d.ctx.services;
    this.arrivals.tick(dt, p);
    if (!car) return;
    if (!c) {
      const g = this.people.guest, r = this.run!, next = jobOf(r.plan)?.deals.get(r.plan.steps[r.i + 1])?.soul?.rider;
      if (g?.ped && next && !this.arrivals.greeted && dist(at(g), p) < 18 && this.once('hail')) g.say(this.deck.draw(TEMPERS[next].hail));
      return;
    }
    const tale = c.soul?.tale, v = Math.abs(car.speed);
    if (!tale) return;
    this.idle = v < 0.8 ? this.idle + dt : 0;
    const gone = 1 - left / Math.max(1, this.span);
    if (this.t > 5 && gone > 0.15 && left > 70 && !this.beats.has('a') && this.quiet.free(1.5) && this.say(c.who, tale.chat[0])) this.beats.add('a');
    else if (this.beats.has('a') && gone > 0.4 && left > 60 && !this.beats.has('b') && this.quiet.free(3) && this.say(c.who, tale.chat[1])) this.beats.add('b');
    if (this.idle > 7 && left > 60) { if (this.react('idle', 25)) this.idle = 0; }
    if (left > this.best + 90 && this.t > 10 && this.react('lost', 30)) this.best = left;
    if (left < 55 && this.span > 200 && v < 25 && this.once('near') && this.quiet.free(4) && c.soul?.rider !== 'regular') this.react('near', 5);
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.1;
      this.traffic.length = 0;
      if (v > 11) for (const o of S.vehicles.near(car.position.x, car.position.z, 35)) if (o !== car) this.traffic.push(body(o));
      if (c.soul?.tricks) this.offRoad = v > 7 && /grass|dirt|soil|lawn/.test(S.world?.surfaceAt(p[0], p[1]) ?? '') && !this.d.sites.onRoadway(p);
    }
    const hs = car.handling, t = this.watch.step({ ...body(car), drift: hs?.driftTime ?? 0, boosting: !!hs?.boosting }, this.traffic, this.offRoad, dt);
    if (t) this.trick(t);
  }

  draw(fx: Markers) {
    this.arrivals.draw(fx);
    if (!this.run || !this.step) return;
    this.extra?.draw(fx, this.prev);
  }

  get note() { return this.extra?.note ?? ''; }

  get state() { return { active: !!this.run, extra: this.extra?.kind ?? null, spots: this.extra?.spots ?? [], rival: this.extra?.rivalAt ?? null, won: this.won, tricks: this.tricks, buddy: !!this.buddy, note: this.aside() }; }
}
