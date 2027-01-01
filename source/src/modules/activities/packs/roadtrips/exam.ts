import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import { fillPronouns } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, Path } from '../../graph.ts';
import { grade } from '../../missions/career.ts';
import type { PackActivity, PackWorld, Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import { Patience } from '../../play-patience/patience.ts';
import type { Paint } from './props.ts';
import { chooseRoutes, clamp, findControls, relative, Route, short, streets, verge, type Control, type Turn } from './routes.ts';
import { Approach, FAULTS, grace, MPH, Linger, PASS, Scorecard, turnSignal, type Fault, type Light } from './rules.ts';
import { dressed, Trip, tripPlan, variants, type Person } from './trip.ts';
import { BAD, GOOD, posted } from './ui.ts';
import { EXAMINER, OAK, QUIPS } from './voices.ts';

export const EXAM = 'roadtrips-exam';
const WHO = EXAMINER.name;
export function rateExam(r: Route) {
  const stops = r.controls.filter((c) => c.kind === 'stop').length, lights = r.controls.length - stops, t = r.turns.length;
  if (t < 1) return -Infinity;
  const lefts = r.turns.filter((q) => q.side === 'left').length, both = lefts > 0 && lefts < t;
  const gaps = r.turns.map((q, i) => q.s - (i ? r.turns[i - 1].s : 0));
  const drag = [...gaps, r.length - r.turns[t - 1].s].reduce((sum, d) => sum + Math.max(0, d - 220) / 50, 0);
  return -Math.abs(t - 3) * 2 + (both ? 2 : 0) + (stops ? 1.5 : 0) + Math.min(stops, 2) * 0.5 + (lights ? 2 : 0) - Math.max(0, lights - 1) * 2 - Math.max(0, stops - 2) * 1.5 - Math.max(0, stops - 3) * 1.5 - drag
    + (Math.min(...gaps) < 70 ? -3 : 0) + (r.controls[0] && r.controls[0].line < 45 ? -1 : 0);
}

const ruled = (w: PackWorld, r: Route) => { const world = w.ctx?.services.world; if (world?.control) r.controls = findControls(w.sites, r, world); return r; };

export function examTrip(w: PackWorld, avoid: XZ[]): PackActivity | null {
  const g = streets(w.sites, (r) => ({ residential: 1, tertiary: 1.05, secondary: 1.6, primary: 4 } as Record<string, number>)[r.kind] ?? 3);
  const rate = (r: Route) => rateExam(ruled(w, r)) - (avoid.some((a) => dist(a, r.inLane(0)) < 120) ? 3 : 0);
  const want = { from: w.sites.spawn, near: 350, far: w.big ? 1000 : 900, key: 'roadtrips.exam', count: 3, lead: 70, tail: 45 };
  let routes = chooseRoutes(w.sites, g, { ...want, near: w.big ? 550 : 350, tries: 10, wrapUp: 75 }, rate);
  if (!routes.length) routes = chooseRoutes(w.sites, g, { ...want, tries: 20 }, rate);
  if (!routes.length) return null;
  const variant = variants(), lanes = new Map<Route, Path>();
  const first = routes[0], home = verge(w.sites, first, 0) ?? first.inLane(0);
  const pay = (r: Route) => kit.wage(r.length / 8 + r.controls.reduce((t, c) => t + (c.kind === 'signal' ? 10 : 4), 0));
  return {
    id: EXAM, kind: 'driving_school', name: 'Driving test', meet: true, suggest: 6, at: home, reward: pay(first),
    description: `${fillPronouns('Impress a fussy examiner and {his} clipboard.', EXAMINER.look.gender)} Signal, stop and behave. ${PASS} points passes.`,
    plan(_f, n, rng) {
      const r = routes[n < 0 ? 0 : variant(n, rng) % routes.length], at = r.inLane(0);
      let lane = lanes.get(r);
      if (!lane) { const k = Math.ceil(r.length / 4); lanes.set(r, (lane = new Path(Array.from({ length: k + 1 }, (_q, i) => ({ at: r.inLane((r.length * i) / k), width: 3 }))))); }
      return tripPlan({ reward: pay(r), course: lane, text: `Pass with ${PASS} or more`, vehicle: { kind: 'sedan', at, yaw: r.yawAt(0), seat: true, color: '#e8edf2' },
        script: { traffic: 0.45, crowd: 0.5 }, make: (s, car) => new Exam(s, car, r) });
    },
  };
}

interface Watch { c: Control; a: Approach }

export class Exam extends Trip {
  readonly route: Route;
  readonly card = new Scorecard();
  along = 0;
  watches: Watch[];
  turn = 0;
  signal: { side: 'left' | 'right'; from: number; turn: Turn } | null = null;
  cruise = false;
  limit = 11;
  private good = 0;
  private speeding = new Linger(2.5); private wrong = new Linger(2.5); private curb = new Linger(1.5); private wild = new Linger(0.7);
  private lost = 0; private click = 0; private settle = 2; private lower = 0; private called = false; private beep = 0;
  private line: Paint;
  private examiner: Person | null;
  private finished = false;

  constructor(s: Session, car: Vehicle, route: Route) {
    super(s, car, 'Score sheet', ['Score'], WHO, [8, 13]);
    this.route = route; this.limit = route.at(0).limit;
    this.watches = route.controls.map((c) => ({ c, a: new Approach(c.kind) }));
    this.line = this.decal();
    this.examiner = this.person(dressed(s.ctx, EXAMINER.look, EXAMINER.look.gender, /professor/), this.door(), car.yaw, 'idle', WHO);
    this.examiner?.sit(car);
  }
  get nextTurn(): Turn | undefined { return this.route.turns[this.turn]; }
  get next(): Watch | undefined { return this.watches.find((w) => !w.a.done); }
  light(c: Control): Light { return c.kind === 'signal' ? this.S.world?.signal(c.node, c.road) ?? 'none' : 'none'; }
  gapTo(c: Control) { return c.line - this.along - this.car.size.z / 2; }
  get ceiling() { const l = posted(Math.max(this.limit, this.signed), this.ui.metric) / (this.ui.metric ? 3.6 : MPH); return l + grace(l); }
  private signed = 0; private signT = 0;

  start() {
    const { s, car, route } = this;
    this.mount(car, 'roofSign', 0, this.roof(car, 0.2) - 0.03, 0.2);
    for (let d = 0; d < 40; d += 10) this.sweep(route.inLane(d), 5);
    this.target = s.step.at;
    s.cleanup(() => { car.indicator = null; });
    this.action(() => { const t = this.signalable; return t ? `Signal ${t.side}` : this.cruise ? 'Cruise control off' : `Cruise at ${this.ui.speed(this.cruiseAt)}`; },
      () => !this.finished && (!!this.signalable || this.cruise || this.canCruise), () => this.press());
    s.on('vehicle:horn', (e) => {
      if (e.vehicle !== car || this.finished) return;
      if (this.check > 0) {
        this.check = 0; this.pardon = this.s.elapsed + 4;
        const back = Math.min(5, 100 - this.card.points);
        this.card.points += back; this.bonusDue = !back;
        this.feelGood('Horn works', back ? `+${back} points` : '+$5 bonus', GOOD, 'checkpoint', 0.6); this.talk.cut(OAK.twistOk); this.refresh();
      } else if (this.s.elapsed < this.pardon) return;
      else if (this.honks.note(Math.abs(car.speed) < 1 ? 30 : 55, this.s.elapsed).mood === 'done') this.fault('horn');
      else this.talk.react('horn', OAK.horn, 10, 2);
    });
    s.on('ped:hit', (e) => { if (e.byPlayer && this.driving && e.cause !== 'punch') this.fault('ped'); });
    this.onNearMiss(() => { if (!this.finished) this.talk.react('near', OAK.near, 25, 2); });
    this.talk.must(s.retried ? OAK.again : OAK.hello);
  }
  private honks = new Patience({ settle: 6, recover: 2 }); private pardon = 0;
  check = 0; private checked = false; private bonusDue = false;
  private lastPraise = -9; private idleT = 0; private redT = 0; private ending = false;

  get signalable(): Turn | undefined {
    const t = this.nextTurn;
    return t && this.signal?.turn !== t && t.s - this.along < 110 ? t : undefined;
  }
  get cruiseAt() { let l = this.limit; for (let d = 10; d <= 50; d += 10) l = Math.min(l, this.route.at(this.along + d).limit); return l - 0.6; }
  get canCruise() { return this.car.speed > 5 && !this.mustSlow(15); }
  private mustSlow(more = 0) {
    const t = this.nextTurn, w = this.next;
    return this.along > this.route.length - 35 - more || (!!t && t.s - this.along < 35 + more) || (!!w && this.gapTo(w.c) < 45 + more && (w.c.kind === 'stop' || this.light(w.c) !== 'green'));
  }

  override idlePress() {
    if (this.finished) return;
    const t = this.nextTurn;
    if (t && this.signal?.turn === t) this.refuse(`Already signaling ${t.side}`);
    else if (t && t.s - this.along < 125) this.hold();
    else this.refuse(this.car.speed <= 5 ? 'Get moving to use cruise control' : 'Too close to a stop for cruise control');
  }

  private press() {
    const t = this.signalable;
    if (t) {
      this.signal = { side: t.side, from: this.along, turn: t }; this.car.indicator = t.side; this.click = 0.15;
      this.sound('light_switch', 0.9);
    } else {
      this.cruise = !this.cruise;
      this.ui.shout(this.cruise ? 'Cruise on' : 'Cruise off', this.cruise ? `${this.ui.speed(this.cruiseAt)} · brake to cancel` : '', '#9fd0ff', 1.1);
      this.sound('toggle', 0.8, undefined, this.cruise ? 1.2 : 0.9);
      if (this.cruise) this.talk.react('cruise', OAK.cruise, 60, 1);
    }
    this.s.ctx.input.rumble?.(0.15, 50);
    this.refresh();
  }
  private clearSignal() { this.signal = null; this.car.indicator = null; }

  fault(f: Fault) {
    if (this.finished || this.s.elapsed < 1.5) return;
    const n = this.card.mark(f, this.s.elapsed), left = this.card.points;
    if (!n) return;
    this.sound('error', clamp(0.4 + n / 30, 0.5, 0.9));
    this.sound('paper', 0.6);
    this.s.ctx.input.rumble?.(clamp(n / 20, 0.25, 0.8), 120 + n * 10);
    const edge = left + n >= 80 && left < 80 && !this.card.failed;
    this.ui.shout(`−${n}`, edge ? `${FAULTS[f].label} · close to failing` : FAULTS[f].label, BAD);
    if (this.card.failed) this.talk.cut(OAK.fail);
    else if (edge) this.talk.cut(OAK.edge);
    else this.talk.insist(f, QUIPS[f]);
    if (n >= 8) this.S.player.cameraAccent?.({ nod: -0.02, push: -0.3, seconds: 0.5 });
    this.refresh();
    if (this.card.failed) { this.finished = true; this.s.fail(`${WHO} flunked you: ${FAULTS[f].label.toLowerCase()}`); }
  }
  private praise(what: string) {
    this.good++; this.refresh();
    const streak = this.good >= 3 && !this.card.log.length;
    this.feelGood(what, streak ? `${this.good} clean in a row` : '', GOOD, 'checkpoint', 0.3);
    if (this.s.elapsed - this.lastPraise < 5) return;
    if ((streak && this.good >= 4 && this.talk.react('streak', OAK.streak, 30, 2)) || (this.good % 2 === 1 && this.talk.react('nice', OAK.nice, 4, 6))) this.lastPraise = this.s.elapsed;
  }

  tick(dt: number) {
    if (this.advance || this.finished) return;
    const r = this.route, v = this.car, p = this.here, sp = v.speed, here = r.path.sample(this.along);
    const q = r.path.project(p, this.along - 25, this.along + 60);
    if (q.d < 18) this.along = q.s;
    this.settle -= dt;
    const right = (p[1] - here.at[1]) * here.dx - (p[0] - here.at[0]) * here.dz, st = r.at(this.along);

    const astray = q.d > 18 || (Math.abs(wrapAngle(v.yaw - r.yawAt(this.along))) > 2.3 && sp > 4);
    this.lost = astray ? this.lost + dt : 0;
    if (this.lost > 0.7 && this.talk.insist('lost', OAK.lost, 10)) { this.sound('notify', 0.7); this.s.ctx.input.rumble?.(0.3, 120); }
    if (this.lost > 6) {
      this.fault('route');
      if (this.finished) return;
      const back = clamp(this.along - 15, 0, r.length);
      this.relocate(r.inLane(back), r.yawAt(back), () => { this.along = back; this.lost = 0; this.settle = 2; this.cruise = false; });
      return;
    }

    if (st.limit < this.limit - 0.3) {
      if ((this.lower += dt) > 3) { this.limit = st.limit; this.lower = 0; this.ui.shout(`Limit ${this.ui.limit(this.limit)}`, '', '#fff', 1.2); this.sound('notify', 0.5); }
    } else { this.lower = 0; this.limit = st.limit; }
    if ((this.signT -= dt) <= 0) { this.signT = 0.5; const near = this.s.ctx.geo.nearestRoad(p[0], p[1], 14); this.signed = near && near.road.kind !== 'service' ? near.road.speedLimit || 0 : 0; }
    const steady = this.settle <= 0 && !astray, over = steady && sp > this.ceiling;
    const nearTurn = r.turns.some((t) => Math.abs(t.s - this.along) < 25);
    if (this.buffered(!!this.signalable)) this.press();
    if (over && this.speeding.t > 0.4 && (this.beep -= dt) <= 0) { this.beep = 0.7; this.sound('timer_tick', 0.5); this.s.ctx.input.rumble?.(0.1, 50); }
    if (this.speeding.feed(over, dt)) this.fault('speed');
    if (this.wrong.feed(steady && !st.oneway && st.width >= 7.5 && !nearTurn && right < -1.8 && sp > 4, dt)) this.fault('lane');
    if (this.curb.feed(steady && this.offroad && Math.abs(sp) > 2, dt)) this.fault('curb');
    if (this.wild.feed(steady && sp > 7 && ((v.handling?.drift ?? 0) > 0.6 || !!v.handling?.boosting), dt)) this.fault('drift');

    for (const w of this.watches) {
      if (w.a.done || astray) continue;
      const gap = this.gapTo(w.c);
      if (gap > 60) break;
      const turning = r.turns.some((t) => t.side === 'right' && t.s > w.c.line && t.s - w.c.line < 30);
      const o = w.a.feed(dt, gap, sp, this.light(w.c), turning);
      if (o === 'good') this.praise(w.c.kind === 'stop' ? 'Full stop' : 'Patient driver');
      else if (o && o !== 'pass') this.fault(o);
    }

    const t = this.nextTurn;
    if (this.signal) {
      if ((this.click -= dt) <= 0) { this.click = 0.667; this.sound('turn_signal', 0.8); }
      if (this.signal.turn !== t && this.along > this.signal.turn.s + 12) { this.clearSignal(); this.sound('light_switch', 0.6); }
    }
    if (t && this.along > t.s + 2) {
      const on = this.signal?.turn === t ? t.s - this.signal.from : null, prev = this.turn ? r.turns[this.turn - 1].s : 0;
      const o = turnSignal(on, t.s - prev);
      if (o === 'good') this.praise('Good signal'); else if (o && o !== 'pass') this.fault(o);
      this.turn++;
      this.called = false;
    } else if (t && !this.called && t.s - this.along < 130 && this.talk.quiet) {
      this.called = true;
      if (t.s - this.along > 30) this.talk.must(this.talk.fill(OAK.turn, '{TURN}', `${t.side}${t.onto && t.onto !== st.name ? ` onto ${t.onto.replace(/^(North|South|East|West) (?=\S+ \S)/, '')}` : ''}`));
    }
    this.banter(dt, sp, astray);

    this.drive(dt);
    if (this.finished) return;
    const end = r.inLane(r.length);
    if (this.along > r.length - 30 && this.parked(end, 18, dt, 2, 0.5)) this.pass();
    else if (this.along > r.length - 1 && (p[0] - end[0]) * here.dx + (p[1] - end[1]) * here.dz > 20) { this.fault('over'); if (!this.finished) this.pass(); }
  }

  private banter(dt: number, sp: number, astray: boolean) {
    const w = this.next, red = !!w && w.c.kind === 'signal' && this.gapTo(w.c) < 40 && Math.abs(sp) < 1.5 && this.light(w.c) === 'red';
    this.redT = red ? this.redT + dt : 0;
    this.idleT = !red && Math.abs(sp) < 0.8 ? this.idleT + dt : 0;
    if (this.redT > 3) this.talk.react('wait', OAK.wait, 40, 2);
    if (this.idleT > 10) this.talk.react('idle', OAK.idle, 40, 2);
    const left = this.route.length - this.along;
    if (!this.ending && left < 90 && this.talk.quiet) { this.ending = true; this.talk.must(OAK.finish); }
    if (this.check > 0) { if ((this.check -= dt) <= 0) { this.check = 0; this.talk.must(OAK.twistMiss); this.refresh(); } return; }
    if (!this.checked && this.along > this.route.length * 0.4 && left > 150 && sp > 5 && !this.mustSlow(40) && !this.signalable && !astray && this.talk.quiet) {
      this.checked = true; this.check = 8; this.talk.must(OAK.twist); this.sound('message', 0.7); this.s.ctx.input.rumble?.(0.2, 80); this.refresh();
      return;
    }
    if (this.lull && !astray && left > 120 && !this.signalable) this.talk.idle(OAK.chat);
  }

  private drive(dt: number) {
    if (!this.cruise) return;
    const v = this.car, b = v.body, inp = this.s.ctx.input;
    if (inp.held('back') || inp.held('jump') || v.speed < 2 || this.mustSlow()) {
      this.cruise = false; this.sound('toggle', 0.6, undefined, 0.9); this.s.ctx.input.rumble?.(0.15, 60); this.refresh(); return;
    }
    if (!b || !b.isValid() || !b.isDynamic()) return;
    const lv = b.linvel(), h = Math.hypot(lv.x, lv.z);
    if (h < 1) return;
    const k = (h + clamp(this.cruiseAt - h, -3 * dt, 2.2 * dt)) / h;
    b.setLinvel({ x: lv.x * k, y: lv.y, z: lv.z * k }, true);
  }

  override crashed(force: number, other?: Vehicle, mine = true) {
    if (force < 3 || this.settle > 0) return;
    this.cruise = false;
    if (other?.driver === 'ai' && (!mine || Math.abs(this.car.speed) < 1.5 || relative(this.here, this.car.yaw, [other.position.x, other.position.z])[0] < -1)) { this.talk.react('victim', OAK.victim, 20, 1); return; }
    this.fault(force > 8 ? 'crash' : 'bump');
  }

  private pass() {
    this.finished = true; this.clearSignal(); this.cruise = false;
    const n = this.card.points, key = 'roadtrips.exam.best';
    if (n > this.s.eco.num(key)) this.s.eco.set(key, n);
    this.finish(grade(n, 80, 90), `${n} / 100`, [WHO, this.talk.pick(n >= 95 ? OAK.great : n >= 82 ? OAK.fine : this.card.log[0] === 'speed' ? OAK.scrapeSpeed : OAK.scrape)]);
    this.check = 0;
    if (this.bonusDue) this.s.bonus += 5;
    this.sound('handbrake'); this.s.ctx.input.rumble?.(0.4, 200);
    this.advance = true;
  }

  show() {
    const n = this.card.points, r = this.route, v = this.car;
    this.ui.title('Score sheet', `${n} / 100`);
    this.ui.bar(0, (n - PASS + 4) / (104 - PASS));
    this.ui.rows(this.card.log.slice(-3).map((f) => ({ text: FAULTS[f].label, right: `−${FAULTS[f].points}`, state: 'bad' as const })));
    this.s.step.progress = `${n} pts`;
    const note = this.lost > 0.5 ? `Get back on route · ${Math.ceil(6 - this.lost)}s` : v.speed > this.ceiling ? `Slow down! Limit ${this.ui.limit(this.limit)}` : this.check > 0 ? `Horn check! {H} Honk · ${Math.ceil(this.check)}s` : '';
    this.ui.say(`Pass ${PASS} · Limit ${this.ui.limit(this.limit)}${this.canCruise && !this.signalable ? ' · {E} Cruise' : ''}`, note);
    const lit = (this.s.ctx.time * 1.5) % 1 < 0.6, tags: [string, '' | 'lit' | 'go'][] = [];
    if (this.signal) tags.push([this.signal.side === 'left' ? '◀ Left signal' : 'Right signal ▶', lit ? 'lit' : '']);
    if (this.cruise) tags.push(['Cruise', 'go']);
    this.ui.tags(tags);
    const t = this.nextTurn, w = this.next, gap = w ? this.gapTo(w.c) : Infinity;
    if (w && gap < 70) {
      const then = t && t.s - w.c.line < 35 ? t : undefined, cue = then && this.signalable ? ' · {E} Signal' : then ? ` · then ${then.side}` : '';
      if (w.c.kind === 'stop') { this.ui.navigate('stop', this.ui.far(Math.max(0, gap)), `Full stop${cue}`); return; }
      const l = this.light(w.c);
      if (l !== 'none' && !(l === 'green' && then)) {
        this.ui.navigate(l, l === 'green' ? 'Green light' : l === 'yellow' ? 'Yellow light' : 'Red light', (l === 'green' ? `${this.ui.far(Math.max(0, gap))} ahead` : l === 'yellow' ? 'Stop if you can' : 'Wait at the line') + cue);
        return;
      }
    }
    if (t && t.s - this.along < 220) {
      const on = this.signal?.turn === t;
      this.ui.navigate(t.side, this.ui.far(Math.max(0, t.s - this.along)), `${t.onto ? `${short(t.onto)} · ` : ''}${on ? 'Signaling' : this.signalable ? '{E} Signal' : `Turn ${t.side}`}`, on && lit);
      return;
    }
    const left = r.length - this.along, name = r.at(this.along).name;
    this.ui.navigate(left < 220 ? 'end' : 'up', this.ui.far(left), left < 220 ? 'Pull over and stop' : name ? short(name) : 'Keep going');
  }

  override paint(fx: Markers) {
    const r = this.route, w = this.next;
    if (w && this.gapTo(w.c) < 110) {
      const l = w.c.kind === 'stop' ? 'red' : this.light(w.c), c = l === 'green' ? GOOD : l === 'yellow' ? '#f7c04a' : '#ff4a40', s = w.c.line;
      const at = r.inLane(s), yaw = r.yawAt(s - 4);
      this.line.draw(`${s}${c}`, at, (m) => { m.rect(at, yaw, -0.3, 0.4, -1.7, 1.7, c, 0.95); m.rect(at, yaw, -7, -0.3, -1.7, 1.7, c, 0.16); });
      this.line.gain = 0.85 * clamp((110 - this.gapTo(w.c)) / 25);
    } else if (r.length - this.along < 120) {
      const end = r.inLane(r.length);
      this.line.draw('end', end, (m) => { m.box(end, r.yawAt(r.length), 3, 6.5, this.s.color, 0.2, 0.25); });
      this.line.gain = clamp((120 - (r.length - this.along)) / 25);
      fx.beacon(end[0], end[1], 4, this.s.color, this.s.icon);
    } else this.line.hide();
  }
  override close(won: boolean) { this.seeOff(this.examiner, won); }
}
