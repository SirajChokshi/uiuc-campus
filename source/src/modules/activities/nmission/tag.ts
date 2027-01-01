import { personLook, roleAmong } from '../persona.ts';
import { missionAllowed } from '../peaceful-missions/index.ts';
import { variantAllowed } from '../peaceful-friendly/variants.ts';
import type { XZ } from '../../../core/data.ts';
import { fillPronouns, type Anim, type CharactersService, type Gender } from '../../characters/api.ts';
import { handRoles, issue, keepLook, type Casters } from '../play-uniforms/gender.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Objective } from '../api.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import type { Bridge, LiveRun, Result } from '../missions/flow.ts';
import type { Contract, Service } from '../missions/gigs.ts';
import { dress, dressingOf } from '../missions/gigs/dress.ts';
import { accent, at } from '../missions/gigs/extras.ts';
import { DISPATCH, STUNTS } from '../missions/gigs/lines.ts';
import type { Jog } from '../missions/gigs/moves.ts';
import { segDist } from '../missions/gigs/stunts.ts';
import { jobOf } from '../missions/jobs.ts';
import type { Meter } from '../missions/meter.ts';
import { definePack, type Pack } from '../packs.ts';
import { kit, type Activity, type Plan, type Step } from '../plan.ts';
import type { Director } from '../session.ts';
import { canPlay, catchUp, Comeback, waitingSpot } from '../play-fix/deliver/tagfix.ts';
import { rngFrom, type Sites } from '../sites.ts';
import { beat, briefFor, cueFor, tagLook, GIVE_UP, hushed, hustle, LEAD, livelyDrop, personaOf, START, chaseClock, chaseCourse, chasePace, canTag, FETCH, TAGS, type Beat, type Persona } from './tagrules.ts';

const GOLD = '#ffc94a';
interface Course { way: Path; who: Persona; gender: Gender }
const COURSES = new WeakMap<Contract, Course>();
let live: Chase | undefined;

export function leadTag(w: Body, deal: Contract | undefined, p: XZ, dt: number) {
  return !!live && live.c === deal && live.drive(w, p, dt);
}

export const playingTag = (deal: Contract | undefined) => !!live?.jog.on && live.c === deal;

export function stageTag(sites: Sites, a: Activity, plan: Plan, seed: string, o: { level: number; liner?: boolean; way?: (a: XZ, b: XZ) => XZ[] | null | undefined; ready?: (a: Anim) => boolean; characters?: Casters }) {
  if (!missionAllowed(a) || !missionAllowed('tag')) return false;
  let dr = dressingOf(plan);
  const job = jobOf(plan);
  if (dr?.order !== 'meetup' || !job || plan.steps.length !== 2) return false;
  const [start, s] = plan.steps, c = job.deals.get(s), who = job.people.get(s);
  if (!c?.roam || !who || !s.site || job.keeps.has(s)) return false;
  if (!variantAllowed('tag', personaOf(c.who).style)) return false;
  const rng = rngFrom(`tag:${seed}`), kitchen = start.at;
  if (!c.soul?.jog || hushed(s.site.name)) {
    const drop = livelyDrop(sites, kitchen, rng);
    if (!drop) return false;
    Object.assign(s, { at: drop.at, site: { ...drop, buildingId: undefined }, text: `Catch up with your customer near ${drop.name}` });
    c.roam = drop.at; c.tag = 'On the move'; c.soul = undefined;
    dr = dress(a, plan, dr.n, { level: o.level, ready: o.ready, draw: <T>(l: readonly T[]) => l[Math.floor(rng() * l.length)] })!;
    if (!dr.stunts.has(s)) return false;
  }
  const route = (x: XZ, y: XZ): XZ[] => {
    let pts: XZ[] | null | undefined;
    try { pts = o.way?.(x, y); } catch { pts = undefined; }
    if (!pts || pts.length < 2) pts = sites.graph('walk').route(x, y)?.points.map((q) => q.at) ?? [];
    return [...pts, y];
  };
  const way = chaseCourse(sites, kitchen, c.roam, route, rng);
  if (!way) return false;
  let k = LEAD;
  while (k < LEAD + 30 && (sites.onRoadway(way.sample(k).at) || sites.blocked(way.sample(k).at, 0.6))) k += 3;
  k = waitingSpot(sites, way, kitchen, k);
  const spot = way.sample(k).at, clock = chaseClock(k), look = job.people.get(s)!;
  s.at = spot; s.time = clock.time; s.text = `Play tag with the ${c.who.toLowerCase()}`;
  s.progress = `0/${TAGS} tags`;
  const tagged = tagLook(look.appearance, c.who, s.site.name, o.characters);
  const appearance = issue(personLook(tagged, { role: roleAmong(tagged.role, look.appearance?.role), name: c.who }, o.characters as CharactersService | undefined)), gender = appearance.gender;
  job.people.set(s, { ...look, appearance, name: c.who, at: spot, yaw: kit.yawTo(spot, kitchen), anim: 'wave' });
  const cook = job.people.get(start) ?? start.npc;
  if (cook) {
    const kept = { ...cook, appearance: issue(keepLook(cook.appearance, 'kitchen staff', o.characters)) };
    if (job.people.has(start)) job.people.set(start, kept); else start.npc = kept;
  }
  Object.assign(c, { limit: clock.time, par: clock.par * (o.liner ? 1.2 : 1), gauge: 'Freshness', careGauge: 'Hustle', hurry: 0.4, tender: 0, hint: fillPronouns('Tag {him} three times', gender) });
  for (const l of [start.done, s.intro]) if (l && l[0] === DISPATCH && l[1] === STUNTS.jog.brief) l[1] = briefFor(gender);
  COURSES.set(c, { way, who: personaOf(c.who), gender });
  return true;
}
export const staged = (c: Contract | undefined) => !!c && COURSES.has(c);

type Gauge = Pick<Meter, 'aside'> & { s: Service };
interface Crew {
  beats: Set<string>;
  tell(who: string, text: string, delay?: number): void;
  pay(v: number): number;
  cheer(title: string, paid: number, tail?: string): void;
}
interface Body { a: Actor; mood: string; jog?: Jog; route?: XZ[]; pause: number }

export class Chase {
  readonly c: Contract;
  private d: Director;
  private r: LiveRun;
  private s: Step;
  private m: Gauge;
  private crew: Crew;
  private way: Path;
  private who: Persona;
  private gender: Gender;
  readonly jog: Jog = { t: 0, on: false };
  tags = 0;
  won = false;
  skipped = false;
  loose?: { at: XZ; what: string; t: number };
  private round = 0;
  private along: number;
  private dir = 1;
  private goal?: XZ;
  private next = 0;
  private now: Beat = 'run';
  private mark: XZ = [0, 0];
  private still = 0;
  private side = 1;
  private said = -9;
  private burst?: XZ;
  private hailed = false;
  private body?: Body;
  private gap = Infinity;
  private wheels = 1;
  private prev: XZ;
  private back?: Comeback;

  constructor(d: Director, r: LiveRun, s: Step, c: Contract, m: Gauge, crew: Crew) {
    const k = COURSES.get(c)!;
    this.d = d; this.r = r; this.s = s; this.c = c; this.m = m; this.crew = crew; this.way = k.way; this.who = k.who; this.gender = k.gender;
    this.along = this.way.project(s.at).s; this.prev = d.here();
    this.hush();
    const text = c.soul?.diner?.text;
    if (text) crew.tell(`${c.who} (text)`, text, 0.5);
    m.aside = () => this.note();
  }

  private hush() { for (const b of ['chase', 'spent', 'text', 'hail']) this.crew.beats.add(b); }

  private get P() { return this.d.ctx.services.player; }

  private say(t: string) { return fillPronouns(t, this.gender); }
  private note() {
    if (this.jog.spent) return 'Hand over the order';
    if (!canPlay(this.d.car())) return 'Get out of the car to play tag';
    if (!this.jog.on) return this.say(`Tag {him} ${TAGS} times to deliver`);
    if (this.loose) return this.say(`Grab {his} ${this.loose.what}!`);
    if (this.now === 'kick' || this.now === 'dawdle') return cueFor(this.who, this.gender);
    if (this.now === 'burst' && this.tags) return this.say('{He}’s getting away!');
    return this.tags === TAGS - 1 ? 'One more tag!' : this.say(`Sprint after {him} · ${this.tags}/${TAGS} tags`);
  }

  drive(w: Body, p: XZ, dt: number) {
    if (this.jog.spent) return !!this.back && !this.d.indoors() && this.back.tick(dt, p, this.d.car());
    this.hush();
    const a = w.a, me = at(a), gap = (this.gap = dist(me, p)), car = this.d.car(), prev = dist(p, this.prev) > 30 ? p : this.prev;
    this.prev = p;
    if (!this.body) { this.body = w; w.jog = this.jog; w.mood = 'stroll'; w.route ??= [me]; }
    if (!this.jog.on) {
      a.face(p);
      if (!this.hailed && gap < 34 && !this.d.indoors()) { this.hailed = true; a.say(this.c.soul?.diner?.hail ?? 'Over here!'); }
      if (gap > START || this.d.indoors() || !canPlay(car)) return true;
      if (gap < 6) { this.jog.spent = true; this.skipped = true; return false; }
      this.jog.on = true;
      a.play('idle'); a.say(this.who.go);
      accent(this.d, 'go', 'whistle', { volume: 0.35, strength: 0.4 });
      this.crew.cheer('Game on!', 0, this.say(`Tag {him} ${TAGS} times`));
      this.d.ctx.state.stamina = 100;
    }
    this.jog.t += dt;
    this.m.s.care = hustle(this.jog.t, this.tags);
    if (!car) this.d.ctx.state.stamina = Math.min(100, this.d.ctx.state.stamina + 4 * dt);
    const v = this.P.velocity, fast = car ? Math.abs(car.speed) : Math.hypot(v.x, v.z);
    this.wheels += ((car || fast > 8.5 ? Math.max(1, Math.min(1.5, fast / 7.2)) : 1) - this.wheels) * Math.min(1, dt * 0.5);
    const able = !this.d.indoors() && canPlay(car), reach = this.wheels > 1.1 ? 5 : 3.8;
    const l = this.loose;
    if (l) {
      l.t += dt;
      if (able && segDist(l.at, prev, p) < reach - 0.6) this.fetched(true);
      else if (l.t > FETCH) this.fetched(false);
    } else {
      this.round += dt;
      if (able && gap < reach && canTag(this.round)) {
        this.tag(a, me);
        if (this.tags >= TAGS) { this.over(w); return false; }
      }
    }
    if (this.still > 4) this.tags = TAGS;
    if (this.tags >= TAGS || this.jog.t > GIVE_UP || (this.r.time ?? 99) < 8) { this.over(w); return false; }

    const b: Beat = this.loose ? 'burst' : beat(this.who.style, this.round, this.tags);
    if (b !== this.now) this.turn(a, b, gap);
    if ((this.next -= dt) > 0) return true;
    this.next = 0.4;
    this.still = dist(me, this.mark) < 0.3 ? this.still + 0.4 : 0;
    this.mark = me;
    this.along = this.way.project(me, this.along - 25, this.along + 25).s;
    if (this.dir > 0 ? this.along > this.way.length - 12 : this.along < 50) { this.dir = -this.dir; this.goal = undefined; }
    const pace = this.loose ? (gap < 15 ? 9 : 3) * this.wheels : chasePace(this.who.style, b, this.round, gap, this.tags, this.wheels);
    if (!this.goal || dist(me, this.goal) < 8) this.goal = this.ahead(me, b);
    void a.walkTo(this.goal, { speed: Math.min(12, pace), run: true, within: 1 });
    return true;
  }

  private open(from: XZ, to: XZ) {
    const sites = this.d.sites;
    return !sites.blocked(to, 1) && !sites.onRoadway(to) && sites.clearLine(from, to) && !sites.fenced(from, to);
  }

  private ahead(me: XZ, b: Beat): XZ {
    const weave = this.who.style === 'weave' && b === 'kick', drift = this.who.style === 'wander';
    const q = this.way.sample(this.along + this.dir * (weave ? 13 : 30));
    if (!weave && !drift) return q.at;
    this.side = -this.side;
    const off = (weave ? 5 : 7) * this.side, to: XZ = [q.at[0] - q.dz * off, q.at[1] + q.dx * off];
    return this.open(me, to) ? to : q.at;
  }

  private turn(a: Actor, b: Beat, gap: number) {
    this.now = b; this.next = 0;
    if (this.who.style === 'weave') this.goal = undefined;
    if ((b === 'dawdle' || b === 'kick') && gap < 30 && this.jog.t - this.said > 5) {
      this.said = this.jog.t;
      a.say(this.who.trick[(this.tags + Math.floor(this.jog.t)) % this.who.trick.length]);
    }
  }

  private landing(me: XZ): XZ {
    const q = this.way.sample(this.along - this.dir * 9);
    this.side = -this.side;
    for (const k of [this.side, -this.side]) {
      const to: XZ = [q.at[0] - q.dz * 3 * k, q.at[1] + q.dx * 3 * k];
      if (this.open(me, to)) return to;
    }
    return q.at;
  }

  private tag(a: Actor, me: XZ) {
    this.tags++; this.round = 0; this.next = 0; this.burst = me;
    this.s.progress = `${this.tags}/${TAGS} tags`;
    if (!this.d.car()) this.P.character?.oneShot?.('high_five', { seconds: 0.6, upper: true });
    if (this.tags >= TAGS) return;
    const what = this.who.drops[this.tags - 1];
    this.loose = { at: this.landing(me), what, t: 0 };
    accent(this.d, 'trick', 'checkpoint', { at: me, pitch: 1 + this.tags * 0.12, volume: 0.6, strength: 0.5 });
    this.P.cameraAccent?.({ fov: 3, seconds: 0.45 });
    this.crew.cheer(`Tagged! ${this.tags}/${TAGS}`, this.crew.pay(Math.max(3, Math.round(this.c.tip * 0.12))), this.say(`Grab {his} ${what}`));
    a.say(`My ${what}! ${this.who.slip[this.tags - 1]}`);
    this.said = this.jog.t;
    this.now = 'burst';
  }

  private fetched(got: boolean) {
    const l = this.loose!;
    this.loose = undefined; this.round = 0; this.next = 0;
    if (!got) return;
    this.burst = l.at;
    this.d.ctx.state.stamina = Math.min(100, this.d.ctx.state.stamina + 50);
    accent(this.d, 'pickup', 'pickup', { at: l.at, strength: 0.5 });
    this.crew.cheer(this.say(`Got {his} ${l.what}`), this.crew.pay(Math.max(2, Math.round(this.c.tip * 0.08))), this.tags === TAGS - 1 ? 'One more tag!' : this.say('After {him}!'));
  }

  private over(w: Body) {
    const won = (this.won = this.tags >= TAGS);
    this.jog.on = false; this.jog.spent = true; this.loose = undefined;
    this.m.s.care = hustle(this.jog.t, this.tags, true);
    w.a.stop(); w.a.play('idle'); w.a.face(this.d.here()); w.pause = 6;
    w.route = [at(w.a)];
    w.a.say(won ? this.who.caught : 'Fine, fine. I’ll wait!');
    this.s.progress = `${this.tags}/${TAGS} tags`;
    if (won) { accent(this.d, 'combo', 'cheer', { at: at(w.a), volume: 0.5, strength: 0.7 }); this.crew.cheer('Caught!', 0, `${Math.round(this.jog.t)} s chase`); }
    else {
      this.crew.cheer(this.say('{He} waited for you'), 0, `${this.tags} of ${TAGS} tags`);
      this.back = new Comeback(w.a);
      const need = catchUp(dist(at(w.a), this.d.here()));
      if (this.r.time !== undefined && this.r.time < need) { this.r.given = (this.r.given ?? 0) + need - this.r.time; this.r.time = need; }
    }
  }

  get target() { return this.loose?.at; }
  get marked() { return this.gap < 60; }
  draw(fx: Markers) {
    if (this.burst) { const g = this.d.ground(this.burst); fx.burst(g.x, g.y, g.z, GOLD); this.burst = undefined; }
    if (!this.jog.on || !this.body) return;
    const q = this.body.a.position, l = this.loose;
    if (l) {
      fx.beacon(l.at[0], l.at[1], 2, GOLD, this.who.icon, false);
      fx.token(l.at[0], l.at[1], GOLD, 0, -1, 80);
      fx.cue(q.x, q.z, '#ff7a1a', 'delivery');
    } else if (this.marked) fx.beacon(q.x, q.z, 2.5, canTag(this.round) ? '#5fc98a' : GOLD, 'dash', false);
  }
}

interface Loop {
  d: Director; b: Bridge; guided: boolean; meter?: Gauge; company: Crew; reputation: { level: number }; career: { owns(id: string): boolean };
  plan(a: Activity, here: XZ, n: number, kitchen: unknown): { plan: Plan | null; t: { seed: string } };
  entered(s: Step): void;
  score(r: LiveRun, pay: number): Result;
  ended(r: LiveRun, success: boolean): unknown;
  draw(fx: Markers): void;
  point(fx: Markers, r: LiveRun): boolean;
  describe(r: LiveRun, o: Objective): void;
}

export class Tag {
  get chase() { return live; }
  constructor(f: Loop) {
    handRoles(f.d?.ctx?.services?.pedestrians);
    const plan = f.plan.bind(f), entered = f.entered.bind(f), score = f.score.bind(f), ended = f.ended.bind(f), draw = f.draw.bind(f), point = f.point.bind(f), describe = f.describe.bind(f);
    const stop = () => { live = undefined; };
    f.plan = (a, here, n, kitchen) => {
      handRoles(f.d?.ctx?.services?.pedestrians);
      const out = plan(a, here, n, kitchen), S = f.d.ctx.services;
      if (out.plan && a.kind === 'delivery' && S.pedestrians?.spawnActor) {
        const [first, next] = out.plan.steps, taken = !!kitchen && !!next && first.text === next.text;
        try { stageTag(f.d.sites, a, out.plan, out.t.seed, { level: f.reputation.level, liner: f.career.owns('liner'), way: (x, y) => S.world?.route(x, y, 'walk'), ready: (q) => !!S.characters?.clipInfo?.(q), characters: S.characters }); }
        catch (e) { console.warn('[activities] tag', e); }
        if (taken) first.text = next.text;
      }
      return out;
    };
    f.entered = (s) => {
      entered(s);
      stop();
      const r = f.b.run(), c = r && jobOf(r.plan)?.deals.get(s);
      if (c && staged(c) && f.meter) live = new Chase(f.d, r!, s, c, f.meter, f.company);
    };
    f.score = (r, pay) => {
      const l = live, res = score(r, pay);
      if (l && !l.skipped) res.rows.splice(Math.min(1, res.rows.length), 0, ['Chase', l.won ? `Caught in ${Math.round(l.jog.t)} s` : `${l.tags} of ${TAGS} tags`]);
      return res;
    };
    f.ended = (r, success) => { stop(); return ended(r, success); };
    f.draw = (fx) => { draw(fx); live?.draw(fx); };
    f.point = (fx, r) => (!!live?.jog.on && (!!live.target || live.marked)) || point(fx, r);
    f.describe = (r, o) => { describe(r, o); if (live?.target && o.target) o.target = live.target; if (live?.jog.on && o.progress === 'Slow down to hand over') o.progress = r.plan.steps[r.i].progress; else if (live?.jog.on && o.progress === 'Get out to hand it over') o.progress = 'Get out to play tag'; };
  }
}

export const pack: Pack & { tag?: Tag } = definePack({
  setup(h) {
    const f = (h.ctx.services.activities as { flow?: Loop } | undefined)?.flow;
    live = undefined;
    handRoles(h.ctx.services?.pedestrians);
    pack.tag = f?.guided ? new Tag(f) : undefined;
  },
});
