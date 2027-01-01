import type { XZ } from '../../../../../core/data.ts';
import type { Markers } from '../../../fx.ts';
import { dist, type Path } from '../../../graph.ts';
import { kit } from '../../../plan.ts';
import { GOOD } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { PilotHint } from '../../job.ts';
import { GOLD, MARSHAL, type Float, type Host, type Spot } from '../api.ts';
import { any, cap, CAP, FOE, HOW, PURPLE, Raid, onto, type Plan, type Raider, type Spec } from './kit.ts';
import { Loot } from './loot.ts';

type Phase = 'snatch' | 'relay' | 'chase' | 'fetch';

export class Heist extends Raid {
  private thief: Raider | null = null; private van: Raider | null = null; private carrier: Raider | null = null;
  private loot: Loot | null = null; private phase: Phase = 'snatch'; private since = 0; private fled = 0; private trail = 0; private victim?: Float;
  private route?: Path;
  constructor(h: Host, spot: Spot<Plan>) { super(h, spot, 0.5); }

  private get fuse() { return Math.min(this.k(21, 19), CAP - 0.5 - this.fled); }
  override suits(f: Float) { return !f.bare; }
  private mark(): Float | undefined { return this.line().find((f) => !f.bare); }
  private small(f: Float): Spec { return { ride: 'raiderScooter', f, nerve: 3, lane: 1, lead: 1, duck: 1.5, honk: 0.5, box: 0.9, least: 4.5, label: 'Topper thief', weight: 3 }; }
  private big(f: Float): Spec { return { ride: 'raiderVan', f, nerve: 4, lane: -1, lead: 14, duck: 1.6, honk: 0.5, box: 0.9, least: 6, label: 'Getaway van', weight: 3 }; }

  override prepare() {
    const f = this.mark(), t = this.spot.data.enter;
    if (!f) return;
    if (t) this.thief = this.lurk(this.small(f), t, 40);
  }
  open() {
    const f = this.mark();
    if (!f) return false;
    const g = (this.thief = this.send(this.small(f), this.thief, 30));
    if (!g) return false;
    g.lane = this.away();
    g.top = 22; g.hold = true; this.victim = f;
    this.van = this.behind({ ...this.big(f), lane: -g.lane }, 26);
    if (this.van) { this.van.hold = true; this.van.top = 24; }
    this.sh.alarm('Topper heist!', `Thieves moving on ${f.name}`, 'notify');
    this.sh.say(FOE, any(['Nobody panic. This is a tasteful robbery.', 'That topper would look great in our clubhouse!'], this.h.rng));
    return true;
  }

  private getaway(g: Raider): Path {
    const h = this.h, s = h.path.project(g.at).s + 4, d = this.spot.data;
    const t = [d.exit, d.more].filter((q) => q && q.s > s + 60 && q.s < s + 300).sort((a, b) => a!.s - b!.s)[0];
    if (t) return onto(h.path, s, t);
    const end = Math.min(h.path.length - 5, s + 360);
    if (end - s > 220) return h.stretch(s, end);
    const q = h.on(s);
    return h.way(g.at, local(q.at, q.yaw, 150, 200 * g.lane)) ?? h.stretch(s, h.path.length);
  }

  private along(g: Raider): Path {
    if (!this.route) return (this.route = this.getaway(g));
    const q = this.route.project(g.at);
    if (q.s > 1) return kit.trim(this.route, q.s, this.route.length);
    return this.getaway(g);
  }

  private carry(g: Raider, phase: Phase) {
    this.carrier = g; this.phase = phase; this.since = this.t;
    g.hold = false; g.here = 0; g.charge = 0; g.mark.label = 'Stolen topper';
    if (g.state !== 'run') g.run(this.along(g));
    g.r.speed = Math.max(g.r.speed, 10);
  }

  private snatch(g: Raider) {
    const f = g.f, loot = Loot.grab(this.h, f, g.r);
    if (!loot) { this.finish(0.8, 'Heist called off', 'Nothing left to steal', 'They came for a topper and left with a pamphlet.'); return; }
    this.loot = loot; this.victim = f; this.fled = this.t;
    this.hurt(f, 0.1);
    const v = this.van;
    if (v?.live) {
      this.carry(g, 'relay');
      g.beaten = () => this.handoff(true);
      v.run(this.along(v)); v.r.speed = Math.max(v.r.speed, 8);
    } else this.last(g);
    this.sh.alarm('Topper stolen!', 'Run down the thief', 'notify');
    this.sh.say(MARSHAL, `They grabbed the topper off ${f.name}! After them!`);
    this.h.excused(true); this.h.pace(0.7);
    this.puff(f.at, GOLD, 90, 3.5);
  }
  private handoff(forced: boolean) {
    const v = this.van, g = this.thief!;
    if (!v?.live || !this.loot?.on || dist(v.at, g.at) > 80) { g.leave(false); this.drop(g); return; }
    this.loot.pass(v.r);
    if (!forced) g.leave(false);
    g.r.cruise = 6; g.r.side = 3;
    this.last(v);
    this.sh.alarm('Passed to the van!', 'Stop the getaway van', 'notify');
    this.sh.say(FOE, forced ? 'Hot potato! Take it, take it!' : 'Relay! We drilled this!');
  }
  private last(g: Raider) { this.carry(g, 'chase'); g.beaten = () => this.drop(g); }
  private drop(g: Raider) {
    this.phase = 'fetch'; this.since = this.t; this.carrier = g;
    this.loot!.drop(g.r.path.sample(Math.min(g.r.path.length, g.r.s + 10)).at);
    this.sh.cheerUp('They dropped the topper!', HOW[g.how]);
    this.sh.say(FOE, 'Fine! It clashed with our van anyway!');
  }

  private flee(g: Raider, dt: number) {
    const d = g.d, top = this.k(12.5, 14.5);
    g.go(top * (d > 70 ? 0.55 : d > 40 ? 0.8 : d < 16 && g.here < 5 ? 1.2 : 1) * (g.duck > 0 ? 0.85 : 1), dt);
  }

  step(dt: number) {
    const g = this.thief!, v = this.van;
    this.loot?.tick(dt);
    switch (this.phase) {
      case 'snatch': {
        if (g.f.out || g.f.away || g.f.bare) {
          const f = this.mark();
          if (!f) { this.timeUp(); return; }
          g.f = this.victim = f;
        }
        g.station(dt);
        if (v?.live) { v.f = g.f; v.station(dt); }
        const d = dist(g.at, g.f.at);
        if (g.set || (this.t > 3 && d < 22)) g.charge += dt / 1.5;
        if (g.charge > 0 && g.cool <= 0) { g.cool = 0.5; this.spray(g.at, g.f.at, GOLD, 16, 2); }
        const ready = !v?.live || dist(v.at, g.at) < 40 || this.t > 7;
        if (!ready) g.charge = Math.min(g.charge, 0.9);
        else if (g.charge >= 1 || (this.t > 8 && d < 40)) this.snatch(g);
        else if (this.t > 13) this.timeUp();
        return;
      }
      case 'relay':
      case 'chase': {
        if (this.loot!.taken) { this.finish(0.3, 'Topper lost', 'The float is out', 'That heist got out of hand for everyone.'); return; }
        const c = this.carrier!;
        this.flee(c, dt);
        if (this.phase === 'relay' && v?.live) {
          const q = c.r.path.project(v.at), gap = q.s > 0.5 ? q.s - c.r.s : -dist(v.at, c.at);
          v.go(clamp(c.r.speed + (16 - gap) * 0.8, 3, 24), dt);
          if ((this.t - this.since > 7 && dist(v.at, c.at) < 40) || this.t - this.since > 10) this.handoff(false);
        }
        if ((this.trail -= dt) <= 0) { this.trail = 0.7; this.puff(c.at, GOLD, 14, 3); }
        if (this.t - this.fled > this.fuse || c.r.done) this.escape();
        return;
      }
      case 'fetch': {
        const l = this.loot!;
        if (l.taken) {
          if (l.f.out) { this.finish(0.5, 'Thieves stopped', HOW[this.carrier!.how], 'We stopped them, at least.'); return; }
          const k = (this.since - this.fled) / this.fuse;
          this.finish(clamp(1.25 - k * 0.6, 0.6, 1), 'Topper recovered!', HOW[this.carrier!.how], any(['Back where it belongs. Slightly sticky.', 'Justice! And also our topper!'], this.h.rng));
        } else if (this.t - this.since > 8) this.timeUp();
        return;
      }
      default: { const never: never = this.phase; void never; }
    }
  }
  private escape() {
    this.hurt(this.victim!, 0.4, 'Topper gone for good');
    this.loot?.forfeit();
    this.finish(0.1, 'The thieves got away', `With the topper off ${this.victim!.name}`, 'They’ll put a kazoo on it. I just know it.');
  }
  timeUp() {
    if (this.phase === 'fetch') this.finish(0.6, 'Topper knocked loose', 'Go pick it up', 'It’s lying in the road. Somebody grab it!');
    else if (this.phase === 'chase' || this.phase === 'relay') this.escape();
    else this.finish(0.7, 'Heist called off', '', 'They lost their nerve. Or their map.');
  }
  override close() { if (this.loot?.on) this.loot.forfeit(); }

  goal() {
    switch (this.phase) {
      case 'snatch': return `Thieves are after the topper on ${this.victim?.name ?? 'a float'}`;
      case 'relay': return 'Run down the thief with the topper';
      case 'chase': return 'Stop the getaway van with the topper';
      case 'fetch': return 'Drive over the topper to put it back';
      default: { const never: never = this.phase; return never; }
    }
  }
  hint() {
    if (this.phase === 'fetch') return 'Drive over the topper';
    if (this.phase === 'snatch') return 'Stay close · they’re about to bolt with it';
    return 'Fire [Fire], honk [H], or cut them off and box them in';
  }
  override target() { return this.phase === 'fetch' ? this.loot?.at : (this.carrier ?? this.thief)?.at; }
  override paint(fx: Markers) {
    const g = this.carrier ?? this.thief;
    if (this.van?.live && this.van !== g) this.flag(this.van, false);
    if (!g?.live) return;
    const on = this.phase !== 'snatch';
    this.sh.beacon(g, g.at, on ? 5 : 3.5, on ? GOLD : PURPLE, 'collectibles', true);
    if (on) {
      const pts: XZ[] = [];
      for (let u = g.r.s + 6; u < Math.min(g.r.path.length, g.r.s + 60); u += 6) pts.push(g.r.path.sample(u).at);
      if (pts.length > 1) fx.guide(pts, PURPLE, 1.4, g.r.s);
    }
  }
  bar() {
    const g = this.carrier ?? this.thief;
    if (!g) return undefined;
    if (this.phase === 'fetch') return { label: 'Topper', value: 1, color: GOOD, text: 'Grab it!' };
    if (this.phase === 'snatch') return { label: 'Topper heist', value: clamp(g.charge), color: PURPLE, text: cap(g.f.name), urgent: g.charge > 0.3 };
    const left = Math.max(0, this.fuse - (this.t - this.fled));
    return { label: g.big ? 'Getaway van' : 'Topper thief', value: g.left, color: PURPLE, text: `Escapes in ${Math.ceil(left)} s`, urgent: left < 6 };
  }
  override pilot(): PilotHint {
    if (this.phase === 'fetch' && this.loot) return this.h.drive(this.loot.at, { stop: false, cruise: 14 });
    const g = this.carrier ?? this.thief;
    if (!g?.live) return this.idle();
    return g.state === 'run' ? this.chase(g, 12, this.keys(g)) : this.guard(g);
  }
}
