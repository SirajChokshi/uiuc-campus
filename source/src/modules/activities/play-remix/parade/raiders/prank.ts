import { dist } from '../../../graph.ts';
import { BAD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { PilotHint } from '../../job.ts';
import { MARSHAL, type Float, type Host, type Spot } from '../api.ts';
import { any, CAP, cap, FOE, PURPLE, Raid, tap, type Plan, type Raider, type Spec } from './kit.ts';

const GOO = ['#8a3ffc', '#7dff6a', '#ff5fd2'];

export class Prank extends Raid {
  private van: Raider | null = null; private hitList: Float[] = []; private tried = 0; private tries = 3;
  private pause = 0; private mop = -1; private shielded = 0; private goo = GOO[0];
  constructor(h: Host, spot: Spot<Plan>) { super(h, spot, 0.5); }

  private spec(f: Float): Spec { return { ride: 'raiderVan', f, nerve: 5, lane: -1, lead: 0, duck: 1.8, honk: 0.5, box: 0.6, least: 15, reach: 28, label: 'Prank van', weight: 3 }; }
  override prepare() {
    const f = this.first(), t = this.spot.data.enter;
    if (f && t) { this.van = this.lurk(this.spec(f), t, 55); if (this.van) this.dressVan(this.van); }
  }
  private first() { const l = this.line().slice(0, 2).reverse(); return l.find((q) => !q.pranked) ?? l[0]; }
  override suits(f: Float) { return !f.pranked; }
  private dressVan(g: Raider) { this.wear(g, 'balloons', 0.5, 0.8); }

  open() {
    const f = this.first();
    if (!f) return false;
    const was = this.van, g = (this.van = this.send(this.spec(f), was, 36));
    if (!g) return false;
    if (g !== was) this.dressVan(g);
    g.lane = this.away(); g.top = 21;
    this.goo = any(GOO, this.h.rng);
    g.struck = (how, n) => {
      if (how === 'box') { g.charge = Math.max(0, g.charge - n * 0.8); return; }
      if (g.charge > 0.15) this.note('Spray spoiled!', 'They have to line it up again');
      g.charge = Math.max(0, g.charge - 0.4 * Math.max(0.6, n));
      this.pause = Math.max(this.pause, 0.5);
    };
    this.sh.alarm('Prank van!', g.state === 'in' ? 'Pulling out of a side street' : 'Coming up from behind', 'notify');
    this.sh.say(MARSHAL, 'That’s the Kazoo goo van! Don’t let them hose down the floats!');
    this.sh.also(FOE, 'It’s a makeover! A mandatory makeover!');
    return true;
  }

  private shielding(g: Raider) {
    const me = this.h.here, mid: [number, number] = [(g.at[0] + g.f.at[0]) / 2, (g.at[1] + g.f.at[1]) / 2];
    return dist(me, mid) < 4.5 || g.crowded();
  }

  private next(g: Raider) {
    const l = this.line().filter((f) => f !== g.f && !f.pranked && !this.hitList.includes(f));
    const pool = l.length ? l : this.line().filter((f) => f !== g.f);
    const cost = (f: Float) => Math.abs(f.s - g.s) + (f.s < g.s - 5 ? 30 : 0);
    if (pool.length) g.f = pool.reduce((a, b) => (cost(a) < cost(b) ? a : b));
    g.charge = 0; this.pause = 1;
  }

  step(dt: number) {
    const g = this.van!;
    if (this.mop >= 0 || !g.live || this.tried >= this.tries) { this.cleanUp(dt); return; }
    if (!this.retarget(g)) { this.timeUp(); return; }
    g.station(dt, this.pause > 0 && g.duck > 0 ? -6 : 0);
    this.pause -= dt;
    if (!g.set || this.pause > 0) return;
    if (this.shielding(g)) {
      this.shielded += dt;
      if (g.cool <= 0) { g.cool = 0.6; this.spray(g.at, this.h.here, this.goo, 20, 2.2); this.note('Blocked!', 'You’re taking the goo for the team', WARN); }
      return;
    }
    if (g.charge === 0) { this.toot(g.at, 0.6); this.sh.sound('spray', 0.6, g.r.v.position, 0.8); }
    g.charge += dt / this.k(5.4, 4.4);
    if (g.cool <= 0) { g.cool = 0.45; this.spray(g.at, g.f.at, this.goo, 10 + Math.round(g.charge * 30), 2.3); }
    if (g.charge < 1) return;
    this.tried++;
    if (!g.f.pranked) this.hitList.push(g.f);
    this.hurt(g.f, 0.16, 'Gooed!');
    this.h.prank(g.f, true);
    this.puff(g.f.at, this.goo, 120, 3);
    this.sh.sound('splash_big', 0.6, g.f.v.position);
    this.taunt(['Purple is your color now!', 'Hold still, I’m an artist!', 'Non-toxic! Mostly pudding!']);
    if (this.tried >= this.tries) { g.leave(false); return; }
    this.next(g);
  }

  private get dirty() { return this.hitList.filter((f) => f.pranked && !f.out); }
  private window = 9;
  private cleanUp(dt: number) {
    if (this.mop < 0) { this.mop = 0; this.window = Math.min(10, 38 - this.t); this.extra = Math.max(0, this.t + this.window + 1 - CAP); if (this.dirty.length) this.sh.chat(MARSHAL, 'Quick, wipe that goo off before it sets!', 0); }
    this.mop += dt;
    if (!this.dirty.length || this.mop > this.window) this.timeUp();
  }

  timeUp() {
    const n = this.hitList.length + (this.tried && !this.hitList.length ? this.tried : 0), left = this.dirty.length;
    const stopped = this.van && this.van.nerve <= 0;
    if (n === 0) this.finish(1, 'Not a drop of goo!', this.shielded > 2 ? 'You took the goo yourself' : this.mostly, 'Spotless! I can see my whistle in that float.');
    else if (n === 1 || (stopped && n <= 2 && !left)) this.finish(clamp(0.85 - 0.15 * n - 0.1 * left, 0.45, 0.8), stopped ? 'Goo van driven off!' : 'Goo mostly dodged', left ? 'One float still needs a wipe' : this.mostly || 'Wiped clean', 'A little goo builds character.');
    else if (!left) this.finish(0.45, 'Goo wiped away!', 'Every float is clean again', 'Squeaky clean. Nobody saw a thing.');
    else this.finish(left < n ? 0.25 : 0.1, 'The floats got gooed', `${n} coats of Kazoo goo`, 'Why is it warm? Goo should not be warm.');
  }

  goal() { return this.mop >= 0 ? 'Wipe the goo off the floats' : `Keep the prank van off ${this.van?.f.name ?? 'the floats'}`; }
  hint() {
    if (this.mop >= 0) return 'Pull alongside the messy float and press [E]';
    return 'Spoil their spray: fire [Fire], honk [H], or squeeze in alongside';
  }
  override target() { return this.mop >= 0 ? this.dirty[0]?.at : this.van?.at; }
  override paint() {
    const g = this.van;
    if (g?.live) { this.flag(g, true); if (g.charge > 0) this.sh.cue(this, g.f.at, BAD, 'shield'); }
  }
  bar() {
    const g = this.van;
    if (!g) return undefined;
    if (this.mop >= 0) return { label: 'Goo setting', value: clamp(1 - this.mop / this.window), color: WARN, text: `${this.dirty.length} to clean`, urgent: true };
    if (g.charge > 0.05) return { label: 'Goo spray', value: clamp(g.charge), color: BAD, text: cap(g.f.name), urgent: g.charge > 0.6 };
    return { label: 'Prank van', value: g.left, color: PURPLE, text: `${Math.round(g.left * 100)}%` };
  }
  override pilot(): PilotHint {
    const g = this.van;
    if (this.mop >= 0) {
      const f = this.dirty[0];
      return f ? this.escort(f.s + 2, f.speed, 3, tap(this.h, 'KeyE', dist(f.at, this.h.here) < 10, 0.5)) : this.idle();
    }
    return g?.live ? this.guard(g, 4) : this.idle();
  }
}
