import type { XZ } from '../../../core/data.ts';
import { addCompanion, type Company } from '../companions/api.ts';
import { CASEY_ID, showCasey, type CaseyLandmark, type CaseyLine } from '../companions/casey.ts';
import { dist, type Path } from '../graph.ts';
import type { Session } from '../packs.ts';
import { Escort } from '../packs/story/escort.ts';
import type { Person } from '../packs/story/person.ts';
import { friendlyLine } from '../peaceful-missions/intro-guard.ts';
import type { Step } from '../plan.ts';
import { holdReach, hookDirector, moved, type Lead } from './casey-director.ts';
import { caseyAhead, caseySpeed, caseyStop } from './casey-ahead.ts';
import { caseyDoing } from './casey-doing.ts';
import { directorLine, listen, nextLine } from './casey-heard.ts';
import { keepOnFoot, tendFeet } from './casey-feet.ts';
import { besideCar, hulls, inCar } from './casey-cars.ts';
import { offCars } from './casey-round.ts';
import { HEAR, Leash } from './casey-leash.ts';
import { placeName, waitSpot } from './casey-place.ts';
import { caseyPrompts, type CaseyAsk } from './casey-prompts.ts';
import { dropCasey, loadCasey, saveCasey } from './casey-save.ts';
import { CaseyMachine } from './casey-state.ts';
import * as L from './firstday-lines.ts';
import { theoFor, theoMidway, theoMapNote } from './casey-voice.ts';

const MEET = 5, GET_OUT = 8, CALLS = 20, SKIP = 70;
const BESIDE = 12;
const REGROUP = 12;

export interface CaseyLog { met: boolean; sentOff: number; waited: number; joined: number }
export interface CaseyHost {
  s: Session;
  steps: Step[];
  walks: number;
  first: number;
  post: XZ;
  fresh: boolean;
  where: string;
  what: string;
  log: CaseyLog;
  person(): Person | null;
  spawn(at: XZ, posted: boolean): Person;
  way(a: XZ, b: XZ): Path;
  greet(join: boolean): void;
  endHello(): void;
  joined(): void;
  parted(): void;
  say(lines: string | string[], now?: boolean): void;
  hush(): void;
  busy(): boolean;
  occupied(): boolean;
  give(): boolean;
  line(): { line: CaseyLine; n: number } | null;
  landmark(): CaseyLandmark | null;
  drink(): { holds: boolean; gave: number | null };
  offering(): boolean;
}

export class CaseyCompany {
  readonly m: CaseyMachine;
  private h: CaseyHost;
  private leash = new Leash();
  private hooks: ReturnType<typeof hookDirector>;
  private radius: number;
  private place = L.POST;
  private alone = false;
  private led: XZ | null = null;
  private prev: XZ;
  private drove = false;
  private passed = false;
  private freed = false;
  private armed = true;
  private called = false;
  private asked = 0;
  private quiet = 0;
  private chats = 0;
  private chatted = 0;
  private answers = 0;
  private rejoins = 0;
  private off?: () => void;
  private hide?: () => void;
  private atOnce: boolean;
  private i = -1;
  private regroup = 0;
  private parting = false;
  private wantJoin = false;
  private prevOut: XZ = [0, 0];
  private farewell = false;
  private bye = 0;
  private callN = 0;
  private callLeft = 0;
  private done: number;

  constructor(h: CaseyHost, at: XZ | null) {
    this.h = h;
    this.m = new CaseyMachine(h.post);
    this.radius = h.steps[0].radius;
    this.prev = [h.s.here[0], h.s.here[1]];
    this.done = h.s.completions('intro');
    const k = loadCasey(h.s), i = h.steps.indexOf(h.s.step);
    if (k && k.done === this.done && (i > 0 || dist(k.post, h.post) < 30)) {
      const spot = k.at && h.s.sites.within(k.at) ? k.at : null;
      if (spot && k.state !== 'unmet') this.m.restore(k.state, spot, k.met);
      else this.m.restore('unmet', k.post, k.met);
      this.alone = k.alone;
      if (k.state === 'sentOff' && spot) h.log.sentOff = 1;
    } else {
      if (k) dropCasey(h.s);
      if (at) this.m.restore('unmet', at, false);
    }
    if (at && this.m.state === 'unmet' && dist(at, this.m.at) > 1) this.m.restore('unmet', at, this.m.known);
    this.atOnce = (!!at && dist(at, this.m.at) < GET_OUT) || (this.onFoot && dist(h.s.here, this.m.at) < GET_OUT);
    if (i === 0) {
      h.steps[0].at = this.m.at;
      if (this.m.state === 'sentOff') this.freed = true;
    }
    this.place = placeName(h.s.sites, this.m.at, h.post);
    listen(h.s.ctx);
    this.hooks = hookDirector(h.s, { holds: () => this.holds(), lead: () => this.lead(), voice: (l) => this.voice(l) });
    caseyPrompts(h.s, () => h.person()?.at ?? null, () => this.ask(), (a) => {
      switch (a) {
        case 'talk': this.talkTo(); break;
        case 'wait': this.sendOff(); break;
        case 'walk': this.resume(); break;
        default: { const never: never = a; return never; }
      }
    });
  }

  private get s() { return this.h.s; }
  private get c() { return this.h.person(); }
  private get riding() { const P = this.s.ctx.services.player; return !!P.vehicle || !!this.s.car || !!this.s.ctx.services.transit?.riding || P.mode === 'drive' || P.mode === 'ride'; }
  private get onFoot() { return this.s.ctx.services.player.mode === 'foot' && !this.riding && !this.s.indoors; }
  private get gap() { const c = this.c; return c ? dist(c.at, this.s.here) : Infinity; }
  private get reach() { return this.drove ? GET_OUT : MEET; }

  get hears() { return !!this.c && !this.s.indoors && this.gap <= HEAR; }
  get canFollow() { return this.m.canFollow && this.s.live; }
  watchMap() { this.s.on('game:pause', ({ paused }) => { if (paused) this.mapNote(); }); }
  private mapNote() {
    if (this.i === this.h.walks && !this.guides && typeof document !== 'undefined') theoMapNote(document.querySelector?.('.gm-mapnote') ?? null);
  }
  get speaks() { return this.m.introduced && (this.hears || this.parting); }
  private get guides() { return this.speaks && this.m.state !== 'sentOff'; }

  get company(): Company | null {
    if (!this.c || this.m.state === 'gone') return null;
    if (this.m.with) return { text: L.WITH };
    const lead = this.lead();
    return lead ? { text: L.waitingAt(this.place), lead: lead.at } : { text: L.waitingAt(this.place) };
  }

  private holds() {
    if (this.i !== 0 || this.freed || !this.c) return false;
    return !this.onFoot || this.gap > this.reach;
  }
  private lead(): Lead | null {
    const c = this.c;
    if (!c || this.m.introduced && this.m.state !== 'left' || this.m.state === 'hello' || this.m.state === 'sentOff' || this.m.state === 'gone') return null;
    if (this.alone || this.i >= this.h.walks) return null;
    const at = this.m.at, car = this.s.car ?? this.s.ctx.services.player.vehicle;
    const down = this.riding && dist(at, this.s.here) < 25 ? L.getDown(car?.kind ?? 'car') : null;
    if (this.i === 0) return { at, text: down ?? this.s.step.text, meet: !!down };
    return { at, text: down ?? (this.m.state === 'unmet' ? L.GO_BACK : L.waitingAt(this.place)), meet: !!down || !this.m.introduced };
  }
  private voice(l: [string, string]): [string, string] | null {
    const [who, text] = l;
    if (who !== 'Casey') return who === 'Theo' && !this.m.known ? [who, theoMidway(text)] : l;
    if (text === L.CALL) {
      if (this.m.state !== 'unmet' || this.atOnce || this.gap > CALLS) return null;
      this.called = true;
      return l;
    }
    if (this.guides) return l;
    if (this.farewell && /^Go! /.test(text)) { this.farewell = false; return l; }
    return theoFor(text, this.h.where, this.h.what);
  }

  private summon() {
    if (this.c) return this.c;
    const at = offCars(this.s.ctx, this.m.at, this.s.sites);
    if (at !== this.m.at) this.m.move(at);
    const c = this.h.spawn(at, dist(at, this.h.post) < 1);
    keepOnFoot(c, () => this.canFollow, () => this.m.state === 'regroup');
    this.off = addCompanion(this, {
      name: 'Casey', role: 'orientation leader',
      at: () => { const p = this.c; return p ? { x: p.at[0], y: p.y, z: p.at[1] } : null; },
      with: () => this.m.with,
    });
    this.hide = showCasey(this, () => {
      const p = this.c, line = this.line(), speaking = line?.speaker === 'Casey';
      const doing = p && caseyDoing(this.m.state, speaking, this.called && this.gap <= CALLS);
      if (!p || !doing) return null;
      const drink = this.h.drink(), off = this.bye > 0 ? (p.mode === 'walk' ? 'walking' : 'goodbye') : this.m.state === 'ride' && /^Go! /.test(line?.text ?? '') ? 'goodbye' : null;
      return {
        id: CASEY_ID, doing, speaking, with: this.m.with, at: { x: p.at[0], y: p.y, z: p.at[1] }, ahead: caseyAhead(p), actor: p.walker ?? null,
        line, landmark: this.h.landmark(), holdsDrink: drink.holds, gaveDrink: drink.gave,
        leaving: !!off, speed: caseySpeed(p), stop: caseyStop(p), walkOff: off,
      };
    });
    return c;
  }

  private line(): CaseyLine | null {
    const own = this.h.line(), other = directorLine(this.s.ctx);
    const k = own && (!other || own.n > other.n) ? own : other;
    if (this.callLeft > 0 && (!k || this.callN > k.n)) return { speaker: 'Casey', text: friendlyLine(L.CALL), seconds: 5, left: this.callLeft };
    return k?.line ?? null;
  }

  come() {
    const c = this.c;
    if (!c || !this.canFollow) return false;
    if (this.m.state !== 'regroup' && !c.escort && this.gap > BESIDE) { this.stay('left', L.fellBehind); return false; }
    const goal = () => this.s.step.at;
    if (c.escort) c.escort.goal = goal;
    else c.accompany(new Escort(this.s.ctx, this.s.sites, (a, b) => this.h.way(a, b), 0, c.at, this.s.here, goal, true));
    return true;
  }

  private join(again: boolean) {
    if (!this.come()) return;
    this.h.log.joined++;
    this.bye = 0; this.alone = false; this.asked = 0; this.quiet = 0; this.chatted = 0;
    this.leash.along(this.h.way(this.s.here, this.s.step.at));
    this.save();
    if (again) this.h.say(L.REJOIN[this.rejoins++ % L.REJOIN.length], true);
    this.h.joined();
  }

  heard(who: string, line: string) {
    if (!this.m.heard(who, line)) return;
    this.h.log.met = true;
    this.save();
  }
  intro(join: boolean) {
    if (this.m.known) return [join ? L.BACK : L.BACK_WAITING];
    if (!join) return [L.BACK_WAITING];
    return this.h.fresh ? L.HELLO : L.AGAIN;
  }
  endHello() {
    if (this.m.state !== 'hello') return;
    const joins = this.m.joins;
    if (!this.m.endHello()) return;
    if (!joins) { this.stand(); this.save(); return; }
    if (this.riding) { this.stay('left', L.droveOff); return; }
    this.join(false);
  }
  private meet(join: boolean) {
    if (!this.m.hello(join)) return;
    if (this.c && dist(this.c.at, this.m.at) > 1.5) this.m.move(this.c.at);
    this.h.greet(join);
    if (this.m.state === 'hello' && !this.m.introduced) this.m.endHello();
  }

  talkTo() {
    if (!this.c || !this.onFoot || this.gap > GET_OUT) return;
    if (!this.m.introduced) { this.meet(this.m.state !== 'sentOff'); return; }
    if (this.m.state === 'together') {
      this.asked = 8; this.quiet = 0;
      this.h.say(L.ANSWERS[this.answers++ % L.ANSWERS.length], true);
    } else if (this.m.waiting) this.h.say(L.WAITING_ANSWER, true);
  }
  sendOff() {
    if (!this.c) return;
    if (this.m.state === 'hello') this.h.endHello();
    if (!this.m.introduced || !this.m.canFollow && this.m.state !== 'racing' && this.m.state !== 'door' && this.m.state !== 'ride' && this.m.state !== 'left') return;
    this.stay('sentOff', L.sentOff);
  }
  resume() {
    if (!this.c || !this.onFoot || this.gap > GET_OUT) return;
    if (!this.m.introduced) {
      if (this.i === 0 && this.hooks.real) { this.freed = this.wantJoin = true; this.hooks.advance(); return; }
      this.meet(true);
      return;
    }
    if ((this.m.state === 'sentOff' || this.m.state === 'left') && this.m.join()) this.join(true);
  }

  private ask(): CaseyAsk | null {
    if (!this.c || !this.onFoot || this.h.occupied() || this.m.state === 'hello') return null;
    const q = this.s.step, me = this.s.here;
    if (this.i > 0 && this.i < this.h.walks && q.type !== 'collect' && dist(q.at, me) < Math.max(7, q.radius + 3)) return null;
    if (this.i === this.h.first - 1 && dist(q.at, me) < 5) return null;
    switch (this.m.state) {
      case 'together': return this.asked > 0 ? 'wait' : 'talk';
      case 'left': case 'sentOff': return 'walk';
      case 'unmet': return this.i > 0 ? 'walk' : null;
      case 'racing': case 'regroup': case 'door': case 'ride': case 'gone': return null;
      default: { const never: never = this.m.state; return never; }
    }
  }

  private stand() {
    const c = this.c;
    if (!c) return;
    const spot = this.m.at;
    if (dist(c.at, spot) > 1.2) c.walk(spot, 2.5, () => c.stand('idle', this.s.here));
    else c.stand('idle', this.s.here);
  }
  private stay(to: 'left' | 'sentOff', line: (place: string) => string, name?: string) {
    const c = this.c;
    if (!c) return;
    const avoid = this.h.steps.slice(1, this.h.first).map((q) => q.at);
    const cars = hulls(this.s.ctx, c.at, 20, c.y), car = this.s.ctx.services.player.vehicle;
    const spot = car && cars.some((h) => h.v === car) && dist([car.position.x, car.position.z], c.at) < 8 ? besideCar(cars, car, c.at, this.s.sites)
      : waitSpot(this.s.sites, c.at, to === 'sentOff' ? avoid.filter((a) => dist(a, c.at) < 4) : avoid, cars);
    if (!this.m.wait(to, spot)) return;
    this.place = name ?? placeName(this.s.sites, spot, this.h.post);
    this.armed = this.gap > GET_OUT;
    this.bye = 2.5;
    this.asked = 0; this.alone = false;
    if (to === 'sentOff') this.h.log.sentOff++; else this.h.log.waited++;
    this.h.parted();
    this.stand();
    c.gesture('wave', 1.5);
    this.h.hush();
    this.hooks.hush();
    const said = line(this.place);
    if (this.hears) { this.parting = true; this.h.say(said, true); this.parting = false; }
    else this.s.eco.hud.toast(L.waitingAt(this.place), 3);
    this.h.give();
    this.mapNote();
    this.save();
  }

  race() { return this.m.race(); }
  raced(won: boolean, goal: XZ = this.s.step.at) {
    if (this.m.state !== 'racing') return;
    if (this.onFoot && this.gap <= (won ? BESIDE : 8) && this.m.join()) { this.come(); this.leash.along(this.h.way(this.s.here, goal)); return; }
    if (won && this.onFoot && this.gap < 60) {
      this.leash.along(this.h.way(this.c!.at, goal));
      if (this.leash.onWay(this.s.here, goal) && this.m.regroup()) { this.regroup = 0; this.come(); return; }
    }
    this.stay('left', L.waitAtFinish, won ? undefined : L.FINISH);
  }
  private tendRegroup(dt: number, jumped: number) {
    const c = this.c!, me = this.s.here, goal = this.s.step.at;
    this.regroup += dt;
    if (this.riding) { this.stay('left', L.droveOff); return; }
    if (jumped > 15 && this.gap > BESIDE) { this.stay('left', L.wandered); return; }
    if (this.gap < 8 && this.m.join()) { this.leash.along(this.h.way(me, goal)); this.come(); this.h.joined(); return; }
    if (this.s.indoors) { if (this.m.join()) { this.tendWalk(dt, jumped); } return; }
    if (this.regroup > REGROUP || !this.leash.onWay(me, goal)) { this.stay('left', L.wandered); return; }
    if (!c.escort) this.come();
  }

  enter(i: number) {
    const was = this.i, { walks, first } = this.h;
    this.i = i;
    this.chatted = 0; this.quiet = 0;
    if (i > 0) holdReach(this.h.steps[0], this.radius, false);
    if (i >= first) { this.h.give(); this.farewell = this.guides; return; }
    this.summon();
    if (i === 0) {
      if (this.atOnce && this.m.state === 'sentOff' && this.hooks.real) this.freed = true;
      if (!this.hooks.real) holdReach(this.h.steps[0], this.radius, this.riding);
      if (this.atOnce && !this.hooks.real && this.onFoot) this.meet(this.wantJoin || this.m.state !== 'sentOff');
      this.save();
      return;
    }
    if (was > 0 && (this.m.state === 'unmet' || this.m.state === 'left')) this.alone = true;
    if (this.m.state === 'racing') this.raced(true);
    if (this.m.state === 'ride') this.m.join();
    if (this.m.state === 'regroup') { this.leash.along(this.h.way(this.c!.at, this.s.step.at)); this.come(); return; }
    if (this.m.state === 'unmet' || this.m.state === 'left' || this.m.state === 'sentOff') {
      if (!this.m.introduced && this.onFoot && this.gap <= (this.atOnce ? GET_OUT : this.reach)) this.meet(this.wantJoin || this.m.state !== 'sentOff');
      else if (this.alone || i >= walks || this.m.state !== 'unmet') this.h.give();
      this.atOnce = this.wantJoin = false;
      this.save();
      return;
    }
    if (this.m.state === 'together') {
      if (this.riding) { this.stay('left', L.droveOff); return; }
      this.leash.along(this.h.way(this.s.here, this.s.step.at));
      this.come();
    }
  }

  private call() {
    if (this.called || this.m.known) return;
    this.called = true;
    const t = friendlyLine(L.CALL);
    if (t) { this.s.hud.subtitle('Casey', t, 5); this.callLeft = 5; this.callN = nextLine(); }
  }

  tick(dt: number) {
    const c = this.c, me = this.s.here, jumped = dist(me, this.prev);
    if (!this.s.indoors) this.prevOut = me;
    this.prev = [me[0], me[1]];
    if (!c) return;
    tendFeet(c);
    if (this.riding) { if (this.gap < 20) this.drove = true; }
    else if (this.gap > 20) this.drove = false;
    this.asked = Math.max(0, this.asked - dt);
    this.bye = Math.max(0, this.bye - dt);
    this.callLeft = Math.max(0, this.callLeft - dt);
    if (this.i === 0) this.tendStart();
    else if (this.i > 0 && this.i < this.h.walks && !this.alone && this.m.waiting && this.m.state !== 'hello') {
      const q = this.s.step;
      if (dist(q.at, me) < 8 && this.gap > HEAR) { this.alone = true; this.h.give(); this.save(); }
    }
    switch (this.m.state) {
      case 'unmet': case 'left': case 'sentOff': this.tendWait(); break;
      case 'hello': break;
      case 'together': this.tendWalk(dt, jumped); break;
      case 'regroup': this.tendRegroup(dt, jumped); break;
      case 'door':
        if (!this.s.indoors) {
          if (this.gap <= BESIDE && this.onFoot && this.m.join()) { this.come(); this.leash.along(this.h.way(me, this.s.step.at)); }
          else if (this.gap > BESIDE || this.riding) this.stay('left', L.wandered);
        }
        break;
      case 'ride':
        if (this.riding) break;
        if (this.gap > 25) this.stay('left', L.wandered);
        break;
      case 'racing': case 'gone': break;
      default: { const never: never = this.m.state; return never; }
    }
    if (!this.hears) this.hooks.hush();
    this.mapNote();
    const led = this.lead()?.at ?? null;
    if (moved(led, this.led)) { this.led = led; this.hooks.reroute(); }
  }

  private tendStart() {
    const q = this.h.steps[0], me = this.s.here, next = this.h.steps[1];
    if (!this.called && !this.atOnce && this.m.state === 'unmet' && this.gap <= CALLS) this.call();
    if (this.riding && this.gap < 15) this.passed = true;
    if (!this.freed && this.m.state === 'unmet') {
      const found = next.type === 'collect' && !!this.s.eco.num(`found.${next.site?.id}`);
      const onward = dist(next.at, me) < 6 && this.gap > HEAR;
      if (found || onward || (this.passed && this.gap > SKIP)) { this.freed = true; this.alone = found || onward; if (this.alone) this.h.give(); }
    }
    if (!this.hooks.real) { holdReach(q, this.radius, !this.freed && this.riding); return; }
    if (this.freed || (this.onFoot && this.gap <= (this.atOnce ? GET_OUT : this.drove ? GET_OUT : Math.min(this.reach, this.radius + 1.5)))) {
      if (this.freed || this.drove || this.atOnce || this.m.state !== 'unmet' || dist(q.at, me) >= this.radius) this.hooks.advance();
    }
  }

  private tendWait() {
    const c = this.c!, gap = this.gap;
    if (c.mode === 'stand' && gap < 25) c.face(this.s.here);
    if (c.mode === 'stand' && dist(c.at, this.m.at) > 0.5 && inCar(hulls(this.s.ctx, this.m.at, 8, c.y), this.m.at)) this.m.move(offCars(this.s.ctx, this.m.at, this.s.sites));
    if (gap > GET_OUT) this.armed = true;
    if (this.i <= 0 || !this.onFoot || gap > this.reach) return;
    if (!this.m.introduced) { this.meet(this.m.state !== 'sentOff'); return; }
    if (this.m.state === 'left' && this.armed && this.m.join()) this.join(true);
  }

  private tendWalk(dt: number, jumped: number) {
    const c = this.c!, me = this.s.here, P = this.s.ctx.services.player, q = this.s.step;
    if (this.s.indoors) {
      const spot = waitSpot(this.s.sites, c.at, [q.at], hulls(this.s.ctx, c.at, 20, c.y));
      if (this.m.wait('door', spot)) {
        this.place = placeName(this.s.sites, spot, this.h.post);
        this.h.hush();
        this.stand();
        if (dist(c.at, this.prevOut) <= HEAR) { this.parting = true; this.h.say(L.waitOutside(this.place), true); this.parting = false; }
        this.save();
      }
      return;
    }
    const v = Math.hypot(P.velocity.x, P.velocity.z);
    const seated = P.vehicle && P.vehicle.kind !== 'bike' && P.vehicle.kind !== 'scooter';
    const gone = seated ? 'drove' : this.leash.check(dt, me, c.at, q.at, this.riding, v, jumped);
    if (gone) {
      switch (gone) {
        case 'drove': this.stay('left', L.droveOff); break;
        case 'wandered': case 'jumped': this.stay('left', L.wandered); break;
        case 'lagged': this.stay('left', L.fellBehind); break;
        default: { const never: never = gone; return never; }
      }
      return;
    }
    if (this.i === this.h.first - 1 && dist(q.at, c.at) < 14) {
      const spot = offCars(this.s.ctx, this.s.sites.nearby(q.at, 2.5, 4, Math.atan2(q.at[0] - me[0], q.at[1] - me[1]) + 1.3), this.s.sites);
      if (this.m.wait('ride', spot)) { c.walk(spot, 3, () => c.stand('idle', this.s.here)); this.save(); }
      return;
    }
    if (this.h.offering()) { this.quiet = 0; return; }
    if (!c.escort) this.come();
    if (this.i >= this.h.walks || this.h.busy() || this.h.occupied()) { this.quiet = 0; return; }
    this.quiet += dt;
    if (this.quiet > 6 && this.chatted < 2 && this.chats < L.CHAT.length && dist(q.at, me) > 10) {
      this.quiet = 0; this.chatted++;
      this.h.say(L.CHAT[this.chats++]);
    }
  }

  private save() {
    const st = this.m.state;
    if (st === 'gone') return;
    const w = this.m.waiting;
    const state = st === 'door' ? 'left' : w ?? 'unmet';
    saveCasey(this.s, { state, at: state === 'unmet' ? null : this.m.at, post: this.h.post, met: this.m.known, alone: this.alone, done: this.done });
  }
  end(won: boolean) {
    const stays = !won && (this.m.waiting === 'sentOff' || this.m.waiting === 'left');
    if (won) dropCasey(this.s); else this.save();
    this.m.end();
    this.c?.stand('idle', this.s.here);
    holdReach(this.h.steps[0], this.radius, false);
    this.off?.(); this.off = undefined;
    this.hide?.(); this.hide = undefined;
    this.hooks.off();
    return stays;
  }
  leave() {
    this.off?.(); this.off = undefined;
    this.hide?.(); this.hide = undefined;
    this.m.end();
  }
  get leads() { return this.lead()?.at ?? null; }
}
