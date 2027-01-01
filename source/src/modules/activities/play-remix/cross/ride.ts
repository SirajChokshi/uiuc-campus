import type { Appearance, CharactersService } from '../../../characters/api.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import { stageErrand, type VeoHandoff } from '../../njobs/veohandoff.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { wobbleFor } from '../../packs/veo/banter.ts';
import { cue } from '../../packs/veo/feedback.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import type { Steer } from '../../packs/veo/route.ts';
import type { QuestSet } from '../../play-world/index.ts';
import { moveTo } from '../../play-world/veo/keep.ts';
import { calmCourse, mountBike } from '../../play-world/veo/cross.ts';
import { away, segDist, Streak } from '../../packs/veo/rules.ts';
import { Backtrack, remount } from '../../play-fix/veo/help.ts';
import { kit, type Step } from '../../plan.ts';
import { pick, rngFrom } from '../../sites.ts';
import { clock } from '../../store.ts';
import { Crowd, ease, Folk, offset, Rival, room, seen } from './cast.ts';
import { clockAt } from './courses.ts';
import { Rough, type Blow } from './temper.ts';
import type { Branch, Card, Setup, Stop } from './plan.ts';
import { BRUSH, BRUSH_COST, MELT, THREAD, chosen, clamp, FALL_COST, judge, knock, rivalPace, thaw } from './rules.ts';
import { castGender, castLook, recurringLook } from '../persona.ts';

export const LEAD = 'Robin';
export const rivalLook = (S: Setup, C?: CharactersService) => {
  const { name, shirt } = S.errand.rival!, look = castLook(kit.student(rngFrom(S.seed + ':rival'), { shirt, backpack: false }), { role: 'rival rider', name, gender: castGender({ role: 'rival rider', name, seed: name }) }, C);
  return recurringLook(C, { name, id: `cross:${name}`, gender: look.gender, shirt, backpack: false }, look, look.role);
};
export const friendLook = (q: Pick<Stop, 'friend' | 'gender' | 'role'>, plain: Appearance) => castLook(plain, { role: q.role ?? 'friend', name: q.friend, gender: q.gender ?? castGender({ role: q.role ?? 'friend', name: q.friend, seed: q.friend }) });
const OTHER = '#ffc531', CALM = '#55c8ff', BUSY = '#ff8a3c', FOE = '#c08bff';
const GRACE = 15;

interface Lane { b: Branch; gates: Step[]; s: number; d: number; gate: number; ribbon: XZ[]; mark?: () => void }
interface Post { q: Stop; f: Folk | null; tried: boolean; got: boolean; off: () => void }
interface Bit { c: Card; age: number }

export class Ride {
  readonly S: Setup;
  v: Vehicle | null = null;
  fixed: Path;
  route: Steer;
  off = false;

  choices: string[] = [];
  result: { kind: string; title: string; to: string; score: number; t: number; par: number; kept: number; choices: string[]; cost: number } | null = null;
  on = 0; locked: boolean;
  kept = 1; par: number;
  private s!: Session; private rides: Rides; private step: Step; private last: [string, string];
  private lanes: Lane[]; private posts: Post[] = []; private bits: Bit[]; private crowds: Crowd[] = [];
  private rival: Rival | null = null; private lost = false; private taunts = 0;
  private staged?: VeoHandoff;
  private rng: () => number; private n: number;
  private streak: Streak; private passed = 0; private got = 0; private extra = false; private took = false;
  private before: XZ; private out = 0; private flash = 0; private set!: QuestSet; private look = 0; private hitAt = -9; private talkAt = -9;
  private title: string; private drawn = false; private told = false; private midway = false; private fretted = false; private going = false; private nagged = false;
  private pops: [XZ, string][] = []; private goalOff?: () => void; private panel: GaugePanel | null = null;
  private spent = 0; private frames = 0; private end: XZ; private endYaw: number;

  constructor(S: Setup, rides: Rides, step: Step, last: [string, string], n: number) {
    this.S = S; this.rides = rides; this.step = step; this.last = last; this.n = n; this.par = S.par; this.title = S.errand.title;
    this.rng = rngFrom(S.seed + ':live');
    this.rough = new Rough(rngFrom(S.seed + ':rough'));
    this.lanes = S.branches.map((b) => {
      const gates = kit.raceSteps(b.way.path, false);
      return { b, gates, s: 0, d: 0, gate: 0, ribbon: [] };
    });
    this.locked = this.lanes.length < 2;
    if (!this.locked && S.kind === 'fragile') this.on = 1;
    this.par = this.lane.b.par ?? S.par;
    const L = this.lane, fin = L.gates[L.gates.length - 1];
    this.end = L.b.way.path.sample(L.b.way.path.length).at; this.endYaw = fin.yaw ?? 0;
    this.fixed = L.b.way.path; this.before = this.fixed.sample(0).at;
    this.route = { path: this.fixed, s: 0, title: this.title, side: `Gold ${clock(this.par)}`, note: 'Boost on the straights' };
    this.streak = new Streak(L.gates.length);
    this.bits = S.cards.map((c) => ({ c, age: -1 }));
  }
  private back = new Backtrack();
  private get lane() { return this.lanes[this.on]; }
  private get other() { return this.lanes.length > 1 ? this.lanes[1 - this.on] : null; }
  private get E() { return this.S.errand; }
  private get dest() { return this.S.course.to.name; }

  begin(s: Session) {
    this.s = s;
    const vs = s.ctx.services.vehicles, path = this.fixed;
    s.data.veo = s.data.cross = this;
    if (s.ctx.services.player.vehicle) vs.exit();
    this.set = calmCourse(s, this.S.branches.map((b) => b.way.path));
    const v = (this.v = mountBike(s.ctx, this.rides, path));
    if (!vs.enter(v)) { s.fail('Couldn’t get on the Veo'); return; }
    this.rides.job = () => (s.car === v ? this.route : null);
    s.cleanup(() => { this.rides.job = null; this.clear(); });
    this.staged = stageErrand(s, v, this.E.item, this.end, this.endYaw);
    this.before = s.here;

    const busy = this.lanes.find((l) => l.b.busy);
    if (busy) this.crowds = this.S.crowds.map((c) => new Crowd(s, busy.b.way.path, c, this.S.crowd.lines, this.rng, this.set));
    for (const q of this.S.stops) this.posts.push({ q, f: null, tried: false, got: false, off: s.marker({ id: `cross:stop${q.branch}`, at: q.at, kind: 'goal', icon: 'star', label: `${q.friend}: ${q.what}`, color: OTHER }) });
    const foe = this.E.rival;
    if (foe) {
      this.rival = Rival.make(s, this.lanes[this.S.rival].b.way, foe.shirt, rivalLook(this.S, s.ctx.services.characters), this.set);
      if (this.rival) { const r = this.rival; s.marker({ id: 'cross:rival', at: () => r.at, kind: 'rival', icon: 'bike', label: foe.name, color: FOE }); }
    }
    if (!this.locked) {
      this.lanes.forEach((l, i) => {
        const p = l.b.way.path, a = l.b.from;
        for (let k = a; k <= Math.min(l.b.to, a + 70); k += 5) l.ribbon.push(p.sample(k).at);
        l.mark = s.marker({ id: `cross:way${i}`, at: p.sample(Math.min(l.b.to, a + 60)).at, kind: 'bike', icon: 'target', label: `${l.b.label} · ${away(p.length)}${l.b.par ? ` · gold ${clock(l.b.par)}` : ''}`, color: this.tint(l) });
      });
      s.prompt({ label: () => `Follow the ${this.other!.b.label.toLowerCase()}`, at: null, priority: 1, enabled: () => !this.locked && s.car === v, run: () => { this.follow(1 - this.on); cue(s.ctx, 'unlock'); } });
    }
    remount(s, () => this.v, () => this.off);
    this.aim();
    if (this.E.gauge) this.panel = s.gauges = { title: this.E.title, gauges: [{ name: this.E.gauge, value: this.S.kind === 'scatter' ? 0 : 1 }], aside: '', line: '', note: '' };

    s.on('vehicle:crash', (e) => { if (e.vehicle === v && e.force > 3 && s.elapsed > 1 && e.other !== this.rival?.v) { if (e.other) this.bump(knock(e.force) * (this.locked && this.other && !this.lane.b.busy ? 0.5 : 1)); } });
    s.on('vehicle:fall', (e) => {
      if (e.vehicle !== v) return;
      if (!e.up) this.bump(FALL_COST);
      else if (!this.fretted) { this.fretted = true; s.say(LEAD, wobbleFor(this.n)); }
    });
    s.on('vehicle:horn', (e) => { if (e.vehicle === v) this.bell(); });
    if (!s.retried) s.say(LEAD, `${this.E.start} Gold in ${clock(this.par)}.`);
    this.paint();
  }

  private tint(l: Lane) { return l.b.busy ? BUSY : l.b.detour && this.S.kind === 'detour' ? OTHER : CALM; }
  private tell(text: string, t = 3) { this.route.title = text; this.flash = t; }
  private chat(who: string, text: string, every = 8) { if (this.s.elapsed - this.talkAt < every) return; this.talkAt = this.s.elapsed; this.s.say(who, text); }

  private follow(i: number) {
    this.par += (this.lanes[i].b.par ?? 0) - (this.lane.b.par ?? 0);
    this.on = i;
    const L = this.lane;
    this.back.clear();
    this.fixed = this.route.path = L.b.way.path; this.route.s = L.s;
    while (L.gate < L.gates.length - 1 && L.gates[L.gate].s! < L.s) L.gate++;
    this.aim();
  }
  private get target(): Stop | null { return this.posts.find((p) => !p.got && p.q.must && p.q.branch === this.on)?.q ?? null; }
  private aim() {
    const q = this.target, foe = this.E.rival, st = this.step;
    st.text = q ? `Grab ${q.what} from ${q.friend}` : foe && this.rival && !this.lost ? `Beat ${foe.name} to ${this.dest}` : this.S.kind === 'scatter' ? `Collect ${this.E.gauge!.toLowerCase()} on the way to ${this.dest}` : `Rush ${this.E.what} to ${this.dest}`;
    st.at = q ? q.at : this.end;
    this.goalOff?.();
    this.goalOff = this.s.marker({ id: 'veo:goal', at: this.end, kind: 'bike', icon: 'target', label: this.dest });
  }

  private bump(n: number) {
    const s = this.s;
    if (n <= 0 || s.elapsed - this.hitAt < 2 || !this.going) return;
    this.hitAt = s.elapsed;
    if (this.streak.drop()) this.tell('Streak lost');
    if (this.S.kind === 'fragile') {
      this.kept = clamp(this.kept - n);
      this.tell(`Ouch! ${this.E.gauge} −${Math.round(n * 100)}%`);
      cue(s.ctx, 'warn');
      this.chat(LEAD, pick(this.E.ouch, this.rng));
    } else if (this.S.kind === 'melt') this.kept = clamp(this.kept - n * 0.3);
  }

  private struck(b: Blow) {
    if (!this.s.live || this.s.elapsed - this.struckAt < 1.5) return;
    const was = this.blow;
    this.blow = was ? { ...was, ...b, speed: Math.max(was.speed, b.speed), pushed: was.pushed } : { ...b, pushed: !!this.s.ctx.input?.held?.('forward') && !this.s.ctx.input.held('back') };
    if (!was) this.blowAt = this.s.elapsed;
  }
  private settle() {
    const s = this.s, b = this.blow;
    if (!b || s.elapsed - this.blowAt < 0.15) return;
    this.blow = null; this.struckAt = s.elapsed;
    const f = this.rough.hit(b, s.elapsed);
    if (f.mood === 'done') { s.fail('Robin called off the errand'); return; }
    this.hitAt = -9; this.bump(f.cargo);
    this.par -= f.secs;
    this.tell(`Bumped someone · −${f.secs}s`);
    cue(s.ctx, 'warn');
    if (f.mood === 'cross' && this.chatMood !== 'cross') { this.talkAt = s.elapsed; s.hush(); s.say(LEAD, f.line); }
    else this.chat(LEAD, f.line, 4);
    this.chatMood = f.mood;
  }
  private rough: Rough; private blow: Blow | null = null; private blowAt = 0; private struckAt = -9; private chatMood = '';

  private bell() {
    const L = this.lane;
    if (!L.b.busy || !this.locked) return;
    let n = 0;
    for (const c of this.crowds) if (c.out && !c.done) n += c.bell(L.s, offset(L.b.way.path, L.s, this.s.here));
    if (n) { if (!this.choices.includes('bell')) this.choices.push('bell'); this.tell('Make way!', 1.5); }
  }

  idle(dt: number) {
    if (!this.v) return;
    if (!this.going) this.rival?.wait(dt);
    this.gather();
  }

  private gather() {
    const me = this.s.here, L = this.lanes.find((l) => l.b.busy);
    for (const p of this.posts) {
      if (p.tried || p.got || dist(me, p.q.at) > 340) continue;
      p.tried = true;
      const w = this.lanes[p.q.branch].b.way.path, spot = [2.2, -2.2, 3, -3, 1.6, -1.6].map((r) => room(this.s, w, p.q.s, r)).find((q) => q && !this.s.sites.onRoadway(q)) ?? null;
      if (spot) p.f = Folk.make(this.s, spot, kit.yawTo(spot, p.q.at), friendLook(p.q, kit.student(this.rng)), 'wave', { name: p.q.friend, set: this.set, id: `${this.S.seed}:stop${p.q.branch}` });
      return;
    }
    if (!L) return;
    for (const c of this.crowds) {
      if (c.out || c.done || dist(me, L.b.way.path.sample(c.from).at) > 340) continue;
      if (c.from - L.s < 40 && seen(this.s, L.b.way.path.sample(c.from).at)) { c.done = true; continue; }
      c.gather((b) => this.struck(b));
      return;
    }
  }

  tick(dt: number): boolean {
    const t0 = performance.now(), done = this.ride(dt);
    this.spent += performance.now() - t0; this.frames++;
    return done;
  }
  get cost() { return this.frames ? this.spent / this.frames : 0; }

  private ride(dt: number): boolean {
    const s = this.s, v = this.v, me = s.here, was = this.before;
    this.before = me;
    if (!v || !s.ctx.services.vehicles.all.includes(v)) { s.fail('The Veo is gone'); return false; }
    if (!this.going) { this.going = true; this.brief(); }
    if (this.flash > 0 && (this.flash -= dt) <= 0) this.route.title = this.title;
    if (this.blow) { this.settle(); if (!s.live) return false; }
    this.off = s.car !== v;
    this.race(dt);
    if (this.S.kind === 'melt') this.kept = thaw(this.kept, dt, (this.lane.b.par ?? this.S.par) * MELT);
    if (this.off) {
      if (!this.out) { cue(s.ctx, 'warn'); if (this.streak.drop()) this.tell('Streak lost'); }
      this.out += dt;
      this.step.at = [v.position.x, v.position.z]; this.step.progress = `Get back on the Veo · ${Math.max(0, Math.ceil(GRACE - this.out))}s`;
      if (this.out > GRACE) s.fail('You left the Veo behind');
      return false;
    }
    if (this.out) { this.out = 0; this.aim(); }

    for (const l of this.lanes) {
      const q = l.b.way.path.project(me, l.s - 40, l.s + 150);
      l.d = q.d;
      if (q.d < 35) l.s = q.s;
    }
    if ((this.look -= dt) <= 0) {
      this.look = 1;
      if (this.lane.d >= 35) for (const l of this.lanes) { const q = l.b.way.path.project(me, l.s, l.b.way.path.length); if (q.d < 20) { l.s = q.s; l.d = q.d; } }
    }
    this.decide();
    const L = this.lane;
    const owed = this.locked ? this.target : null;
    if (owed && this.back.update(dt, L.b.way.path, me, L.s, owed.s)) {
      if (this.route.path !== this.back.path) { if (this.route.path === this.fixed) { this.tell(`Missed ${owed.what}!`); cue(s.ctx, 'warn'); } this.route.path = this.back.path!; }
      this.route.s = this.back.s;
    } else {
      if (!owed) this.back.clear();
      this.route.path = this.fixed; this.route.s = L.s;
    }

    this.people(v, dt);
    this.collect(was, me, dt);
    this.visit(was, me);

    if (!this.midway && L.s > L.b.way.path.length * 0.5) { this.midway = true; if (!this.lost && !this.back.path) this.chat(LEAD, this.E.mid, 6); }
    if (this.S.kind === 'melt' && !this.nagged && this.kept < 0.3) { this.nagged = true; this.tell(`${this.E.gauge} running low!`); cue(s.ctx, 'warn'); }

    let g = L.gates[L.gate];
    while (g && !g.finish && (segDist(g.at, was, me) < g.radius + 1 || (L.s > g.s! + 12 && L.d < 30))) {
      if (L.d < 15) {
        this.passed++;
        const won = this.streak.pass();
        s.bonus += won;
        cue(s.ctx, 'gate', 1 + (0.25 * L.gate) / L.gates.length); this.pops.push([g.at, s.color]);
        if (won) { this.tell(`Clean ×${this.streak.count} · +$${won}`); cue(s.ctx, 'streak'); }
      }
      g = L.gates[++L.gate];
    }
    if (segDist(this.end, was, me) < 9 || (L.s > L.b.way.path.length - 3 && L.d < 12)) {
      const need = this.posts.find((p) => p.q.must && !this.took);
      if (!need) { this.finish(); return true; }
      if (s.elapsed - this.talkAt > 6) { this.talkAt = s.elapsed; this.tell(`Still need ${need.q.what}!`); cue(s.ctx, 'warn'); s.say(LEAD, `Wait, where’s ${need.q.what}? ${need.q.friend} still has it!`); }
    }
    this.paint();
    return false;
  }

  private brief() {
    const s = this.s, S = this.S;
    if (S.kind === 'rival' && this.rival) {
      s.say(this.E.rival!.name, this.E.rival!.taunt[0]);
      if (this.other) s.say(LEAD, `${this.E.rival!.name}’s taking the ${this.lanes[S.rival].b.label.toLowerCase()}. Your call!`);
    } else if (S.kind === 'relay') for (const q of S.stops) s.say(LEAD, q.ask);
    else if (this.other && this.crowds.length) s.say(LEAD, `${S.crowd.warn} Or take the quiet way round.`);
    else if (S.kind === 'detour' || S.kind === 'melt') for (const q of S.stops) s.say(LEAD, q.ask);
    if (S.kind === 'melt' && this.other && this.crowds.length) for (const q of S.stops) s.say(LEAD, q.ask);
  }

  private decide() {
    const o = this.other;
    if (!o || this.locked) return;
    const [a, b] = this.lanes, past = Math.max(a.s - a.b.from, b.s - b.b.from);
    if (!this.told && a.b.from - a.s < 90) { this.told = true; this.tell('Pick your way', 4); cue(this.s.ctx, 'unlock'); }
    let i = chosen(a.d, b.d, past);
    if (i < 0 && a.s > a.b.to && a.d < 20) i = this.on;
    if (i < 0) return;
    this.locked = true;
    if (i !== this.on) this.follow(i);
    for (const l of this.lanes) { l.mark?.(); l.mark = undefined; }
    const L = this.lane;
    this.choices.push(`way:${L.b.busy ? 'busy' : L.b.detour && this.S.kind !== 'melt' ? 'detour' : this.S.kind === 'detour' || !this.S.course.quiet ? 'direct' : 'quiet'}`);
    this.tell(L.b.label);
    if (!L.b.busy) for (const c of this.crowds) if (!(this.rival && this.lanes[this.S.rival].b.busy)) c.leave();
    for (const p of this.posts) if (p.q.branch !== i && !p.q.must) { p.got = true; p.off(); p.f?.leave(this.s); }
  }

  private people(v: Vehicle, dt: number) {
    const L = this.lanes.find((l) => l.b.busy);
    if (!L || (this.locked && L !== this.lane)) return;
    for (const c of this.crowds) {
      if (c.done || !c.out) continue;
      if (L !== this.lane) continue;
      if (Math.abs(L.s - (c.from + c.to) / 2) > 90 && L.s < c.from) continue;
      if (this.locked && c.from - L.s < 50 && c.from - L.s > 0 && !c.told) { c.told = true; this.tell(`${this.S.crowd.name} ahead`, 2.5); }
      if (c.blocks(this.s.here, v.yaw, 14)) ease(v, THREAD, dt);
      const n = c.tick(this.s.here, Math.abs(v.speed) > BRUSH, this.s.elapsed);
      if (n) { this.bump(BRUSH_COST); this.rough.brush(Math.abs(v.speed), this.s.elapsed); }
      if (L.s > c.to + 15) {
        if (c.clean && c.folk.length) { this.rough.calm(this.s.elapsed); this.s.bonus += 5; this.par += 2; this.tell('Smooth weave · +2s'); cue(this.s.ctx, 'streak'); }
        c.leave();
      }
    }
  }

  private collect(was: XZ, me: XZ, dt: number) {
    for (const b of this.bits) {
      if (b.age >= 0) { b.age += dt; continue; }
      if (this.locked && b.c.branch !== this.on) continue;
      if (segDist(b.c.at, was, me) > 2.2) continue;
      b.age = 0; this.got++;
      const k = this.bits.indexOf(b) % this.S.deck;
      this.bits.forEach((o, j) => { if (j % this.S.deck === k && o.age < 0) o.age = 9; });
      this.kept = this.got / this.S.deck;
      cue(this.s.ctx, 'streak', 1 + this.got * 0.04);
      this.s.bonus += 2;
      this.tell(`${this.E.gauge} ${this.got}/${this.S.deck}`, 1.5);
    }
  }

  private visit(was: XZ, me: XZ) {
    for (const p of this.posts) {
      if (p.got) continue;
      if (segDist(p.q.at, was, me) > 7) continue;
      p.got = true; p.off();
      p.f?.a.play('handoff', 1.5); p.f?.leave(this.s, 3);
      this.pops.push([p.q.at, OTHER]);
      cue(this.s.ctx, 'home');
      this.choices.push(`got:${p.q.what}`);
      this.par += p.q.credit;
      if (this.s.time !== undefined) this.s.time += p.q.credit;
      this.s.say(LEAD, p.q.thanks);
      if (p.q.must) { this.took = true; for (const o of this.posts) if (!o.got) { o.got = true; o.off(); o.f?.leave(this.s); } this.tell(`Got ${p.q.what}`); }
      else if (this.S.kind === 'melt') { this.kept = clamp(this.kept + 0.45); this.extra = true; this.tell(`${this.E.gauge} topped up`); }
      else { this.extra = true; const tip = kit.five(this.s.plan.reward * 0.3); this.s.bonus += tip; this.tell(`Bonus errand · +$${tip}`); }
      if (p.q.branch !== this.on) { this.locked = true; for (const l of this.lanes) l.mark?.(); this.follow(p.q.branch); } else this.aim();
    }
  }

  private get span() { return this.locked ? this.lane.b.way.par : this.S.course.fast.par; }
  private share(l: { b: Branch }, s: number) { return clamp(clockAt(l.b.way, s) / l.b.way.par); }

  private race(dt: number) {
    const r = this.rival, foe = this.E.rival;
    if (!r || !foe) return;
    if (!r.alive) { this.rival = null; this.aim(); return; }
    const L = this.lane, R = this.lanes[this.S.rival], span = this.span;
    const lead = (this.share(R, r.r.s) - this.share(L, L.s)) * span;
    const k = (r.way.par / span) * rivalPace(lead, this.S.hard);
    const slow = R.b.busy && this.S.crowds.some(([a, b]) => r.r.s > a && r.r.s < b);
    const same = R === L || !this.locked;
    r.ride(dt, k * (R.b.busy && this.S.crowds.length ? 1.06 : 1), slow, same ? this.s.here : [1e6, 1e6], L.s, Math.abs(this.v?.speed ?? 0));
    if (!this.lost && this.taunts < 2 && this.s.elapsed > 20 + this.taunts * 25 && Math.abs(lead) < 6) { this.taunts++; this.chat(foe.name, foe.taunt[this.taunts % foe.taunt.length], 5); }
    if (r.done && !this.lost) {
      this.lost = true; this.choices.push('rival:lost');
      this.tell(`${foe.name} got there first`, 4); cue(this.s.ctx, 'warn');
      this.s.say(foe.name, foe.gloat);
      this.aim();
    }
  }

  private paint() {
    const s = this.s, L = this.lane, w = L.b.way, t = s.elapsed;
    const due = (clockAt(w, L.s) / w.par) * this.par, ahead = Math.round(due - t);
    this.route.side = L.s < 40 ? `Gold ${clock(this.par)}` : ahead >= 0 ? `${ahead}s ahead` : `${-ahead}s behind`;
    const key = s.ctx.input.usingPad ? 'X' : 'E', bell = s.ctx.input.usingPad ? 'LS' : 'H';
    const o = this.other, crowd = L.b.busy && this.crowds.find((c) => c.out && !c.done && L.s > c.from - 45 && L.s < c.to);
    let note = ahead >= 0 ? 'On gold pace' : ahead > -this.par * 0.4 ? 'On silver pace' : 'Keep riding to the finish';
    if (this.back.path && this.target) note = `Head back for ${this.target.what}`;
    else if (o && !this.locked) note = `${L.b.label} shown · ${key} to switch`;
    else if (crowd) note = `Weave through or ring the bell (${bell})`;
    else if (this.S.kind === 'fragile' && L.s < 60) note = 'Bumps and close calls hurt the cargo';
    this.route.note = note;
    let prog = `${this.passed} gates`;
    const foe = this.E.rival;
    if (this.rival && foe) {
      const lead = (this.share(L, L.s) - this.share(this.lanes[this.S.rival], this.rival.r.s)) * this.span;
      prog = this.lost ? `${foe.name} finished` : Math.abs(lead) < 1 ? `Neck and neck with ${foe.name}` : `${Math.abs(Math.round(lead))}s ${lead >= 0 ? 'ahead of' : 'behind'} ${foe.name}`;
    } else if (o && !this.locked) prog = `${this.lanes.map((l) => `${l.b.label} ${away(l.b.way.path.length)}`).join(' / ')}`;
    this.step.progress = prog;
    if (this.panel) {
      const g = this.panel.gauges[0];
      g.value = this.S.kind === 'scatter' ? this.got / this.S.deck : this.kept;
      this.panel.aside = this.S.kind === 'scatter' ? `${this.got}/${this.S.deck}` : `${Math.round(this.kept * 100)}%`;
    }
  }

  private finish() {
    const s = this.s, S = this.S, foe = this.E.rival, won = !!this.rival && !this.lost;
    if (won) this.choices.push('rival:won');
    const kept = S.kind === 'scatter' ? this.got / S.deck : this.kept;
    const kind = S.kind === 'rival' && !this.rival ? 'relay' : S.kind;
    const score = judge({ kind, t: s.elapsed, par: this.par, kept, won, extra: this.extra, rough: this.rough.peak });
    s.score = score;
    if (won) s.bonus += kit.five(s.plan.reward * 0.25);
    if (score >= 0.8) this.last[1] = this.E.fast;
    if (foe && won) s.say(foe.name, foe.beaten);
    s.note = S.kind === 'rival' && foe ? (won ? `Beat ${foe.name}` : `${foe.name} won the race`)
      : S.kind === 'scatter' ? `${this.got}/${S.deck} ${this.E.gauge!.toLowerCase()}`
      : this.E.gauge ? `${this.E.gauge} ${Math.round(kept * 100)}%` : this.extra ? 'Bonus errand done' : `Gold time ${clock(this.par)}`;
    this.result = { kind: S.kind, title: this.E.title, to: this.dest, score, t: s.elapsed, par: this.par, kept, choices: [...this.choices], cost: this.cost };
  }

  draw(fx: Markers) {
    const s = this.s, v = this.v;
    for (const [p, c] of this.pops) { const q = s.ground(p); fx.burst(q.x, q.y, q.z, c); }
    this.pops.length = 0;
    if (!v) return;
    if (s.car !== v) { fx.cue(v.position.x, v.position.z, s.color, 'bike_race'); return; }
    const L = this.lane, o = this.other, path = L.b.way.path;
    const open = !!o && !this.locked;
    const g = L.gates[L.gate], n = L.gates[L.gate + 1];
    const fork = open && L.b.from - L.s < 160;
    if (g && !this.back.path && !(fork && g.s! > L.b.from && this.drawn)) {
      this.drawn = true;
      const turn = n ? wrapAngle(kit.yawTo(g.at, path.sample(g.s! + 45).at) - g.yaw!) : 0;
      if (!g.finish || !this.target) fx.gate(g.at[0], g.at[1], g.yaw!, g.width!, s.color, g.finish ? 'finish' : 'next', turn);
      if (n && !(fork && n.s! > L.b.from)) fx.gate(n.at[0], n.at[1], n.yaw!, n.width!, s.color, 'after', 0);
    }
    if (fork) for (const l of this.lanes) {
      const col = this.tint(l), p = l.b.way.path, k = Math.min(l.b.to, l.b.from + 28), q = p.sample(k);
      if (l !== L && l.ribbon.length > 1) fx.guide(l.ribbon, col, 1.3, l.b.from);
      fx.gate(q.at[0], q.at[1], kit.yawTo(q.at, p.sample(k + 5).at), 5, col, 'next', 0);
    }
    for (const p of this.posts) if (!p.got && (p.q.must || !this.locked || p.q.branch === this.on) && dist(s.here, p.q.at) < 400) fx.beacon(p.q.at[0], p.q.at[1], 3.5, OTHER, p.q.icon);
    this.bits.forEach((b, i) => {
      if (b.age > 0.3 || (this.locked ? b.c.branch !== this.on : b.c.branch !== this.on && b.c.s < L.b.from)) return;
      fx.token(b.c.at[0], b.c.at[1], OTHER, i, b.age, 140);
    });
    if (this.rival && !this.lost) { const p = this.rival.v.position, d = dist(s.here, this.rival.at); if (d > 10) fx.icon('bike_race', p.x, p.y + 2.5, p.z, clamp(d * 0.014, 0.3, 1.6)); }
  }

  pilot(o: { way?: number; detour?: boolean } = {}) {
    const want = o.way ?? (o.detour ? 1 : this.on);
    const L = this.locked ? this.lane : this.lanes[Math.min(want, this.lanes.length - 1)];
    const card = this.bits.find((b) => b.age < 0 && b.c.branch === this.lanes.indexOf(L) && b.c.s > L.s && b.c.s - L.s < 30);
    const crowd = L.b.busy && this.locked ? this.crowds.find((c) => c.out && !c.done && L.s > c.from - 40 && L.s < c.to) : undefined;
    return { path: L.b.way.path, s: L.s, aim: card?.c.at ?? null, crowd: !!crowd, folk: crowd?.ahead() ?? [] };
  }

  over(won: boolean) {
    const kept = won && !!this.v && this.s.car === this.v;
    if (this.v && this.set) moveTo(this.s.ctx, this.v, this.set);
    if (kept) this.rides.release(this.v!);
    this.staged?.finish(kept);
  }

  private clear() {
    for (const c of this.crowds) c.leave();
    for (const p of this.posts) p.f?.leave(this.s);
    this.rival?.clear(); this.rival = null;
    this.s.gauges = null;
  }
}
