import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { coursePlan } from '../../ndoor1/courserun.ts';
import { rngFrom } from '../../sites.ts';
import { HOSTS } from './people.ts';
import { describeSpot, type Gazetteer } from './gazetteer.ts';
import { Outing, outingPlan, type Beat, type Goal } from './outing.ts';
import type { Prop } from './props.ts';
import { along, bearing, degText, orientScore, ORIENT, roundTo, turn, wrap360 } from './rules.ts';

export const ORIENT_REWARD = kit.wage(150);
const HOST = HOSTS.compass.name;
export interface Control { at: XZ; from: XZ; deg: number; len: number; where: string; code: number; decoy?: { at: XZ; code: number } }

export function layCourse(G: Gazetteer, start: XZ, rng: () => number): Control[] {
  const out: Control[] = [], reach = G.sites.graph('walk').reachFrom(start, 900);
  const valid = (p: XZ) => G.free(p, 2) && !G.awkward(p) && G.reachable(p) && reach(p) < 800;
  const codes = new Set<number>(), code = () => { let c; do c = 31 + Math.floor(rng() * 160); while (codes.has(c)); codes.add(c); return c; };
  let cur = start, heading = rng() * 360;
  const want = 5;
  for (let i = 0; i < want; i++) {
    let best: { at: XZ; where: string; s: number } | undefined;
    for (let k = 0; k < 40; k++) {
      const len = i === 0 ? 70 + rng() * 40 : 90 + rng() * 70;
      const home = bearing(cur, start), aim = i === 0 ? rng() * 360 : i >= 3 ? home + (rng() - 0.5) * 120 : heading + 50 + (rng() - 0.5) * 150;
      const at = along(cur, k > 25 ? rng() * 360 : aim, len);
      if (out.some((o) => dist(o.at, at) < 50) || (i < 4 && dist(at, start) < 50) || dist(at, start) > 300) continue;
      const swing = i ? Math.abs(turn(heading, bearing(cur, at))) : 60;
      if ((k < 25 && (swing < 25 || swing > 140)) || !valid(at)) continue;
      const where = describeSpot(G.sites, at);
      if (!where || out.some((o) => o.where === where)) continue;
      const clear = G.walkable(cur, at), s = (clear ? (i < 2 ? 2 : 0.5) : 0) + (/ side of| corner of/.test(where) ? 1 : 0) + rng();
      if (!best || s > best.s) best = { at, where, s };
      if (k > 8 && best.s > 2) break;
    }
    if (!best) break;
    const d = dist(cur, best.at), deg = wrap360(roundTo(bearing(cur, best.at), 5));
    const c: Control = { at: best.at, from: cur, deg, len: d, where: best.where, code: code() };
    if (i > 0) for (let k = 0; k < 12 && !c.decoy; k++) {
      const q = along(best.at, rng() * 360, 22 + rng() * 16);
      if (out.every((o) => dist(o.at, q) > 25) && dist(q, cur) > 40 && valid(q)) c.decoy = { at: q, code: code() };
    }
    heading = bearing(cur, best.at);
    out.push(c); cur = best.at;
  }
  return out;
}
export const orientHome = (G: Gazetteer) => G.anchor(/Krannert Center/i, along(G.sites.spawn, 120, 90));
export const canOrient = (G: Gazetteer, start: XZ) => layCourse(G, start, rngFrom('orient')).length >= 4;

class OrientRun extends Outing {
  c: Control[]; i = 0; deg = 0; len = 0; from: XZ;
  private strays = 0; private helped = 0; private par: number; private limit: number; private live = false; private offered = false;

  constructor(s: Session, c: Control[], par: number, limit: number, again: boolean) {
    super(s); this.c = c; this.par = par; this.limit = limit; this.from = s.here;
    const m = this.person(HOST, s.sites.nearby(s.here, 2.5, 4, s.ctx.services.player.yaw + 0.8), HOSTS.compass.look);
    m.stand(s.here); m.gesture('wave');
    this.say(HOST, again ? 'New course today. Off you go!' : `Welcome! No markers on this course. Find ${c.length} flags by compass and pace count.`);
    this.music(0.45, 'quest');
  }
  open(i: number) {
    this.i = i; this.live = true; this.offered = false;
    const c = this.c[i];
    if (i) this.from = c.from;
    this.deg = wrap360(roundTo(bearing(this.from, c.at), 5)); this.len = dist(this.from, c.at);
    this.ui.set({ eye: `Control ${i + 1} of ${this.c.length}`, aside: `Code ${c.code}`, title: c.where, body: i === 0 ? 'Turn until the compass marker turns green, then cover that many paces.' : i === 1 ? 'Another course shares this ground. Check the code before you punch.' : '' });
    this.count();
    this.flag(c.at);
    this.use(`Punch control ${c.code}`, c.at, ORIENT.reach, () => this.live, () => this.punch());
    const d = c.decoy;
    if (d) {
      this.flag(d.at);
      let hit = false;
      this.use(`Punch control ${d.code}`, d.at, ORIENT.reach, () => this.live && !hit, () => {
        hit = true; this.strays++; this.penalty(ORIENT.strayPenalty); this.sound('error'); this.ui.jolt();
        this.s.hud.toast(`Wrong control · −${ORIENT.strayPenalty}s`, 3);
        this.say(HOST, `That’s ${d.code}. You’re after ${c.code}.`, true);
      });
    }
    this.use('Ask Mikko to mark the control', null, 0, () => this.live && this.offered, () => {
      this.offered = false; this.helped++; this.target = c.at;
      this.say(HOST, 'It’s on your map now. Happens to everyone.', true);
    });
    this.ctx.state.stamina = 100;
  }
  private flag(at: XZ) {
    const f = this.prop('control', at, at[0]), off = this.lamp(this.s.ground(at, 1.6), '#ff9a50', 1.5, 7);
    this.s.cleanupStep(() => { f.o.visible = false; off(); });
  }
  private count() {
    const want = roundTo(this.len, 5), gone = Math.round(dist(this.from, this.here));
    this.ui.set({ stats: [['Bearing', degText(this.deg)], ['Paces', `${gone} / ${want}`]] });
    if (!this.target && this.s.stepTime > this.len / 2.2 + 30 && !this.offered) { this.offered = true; this.say(HOST, 'Lost the line? I can mark it for you, though it costs points.'); }
    this.ui.set({ note: gone > want + 30 ? 'You’ve gone too far. Head back toward the last control.' : '' });
    this.ui.compass(this.heading, this.deg);
  }
  private punch() {
    const c = this.c[this.i];
    this.live = false; this.target = null;
    this.sound('fare_beep'); this.sound('checkpoint', 0.7); this.emote('interact', 0.6, true); this.burst(c.at);
    this.s.hud.toast(`Control ${c.code} · ${Math.round(this.s.stepTime)}s`, 2.5);
    if (this.i === this.c.length - 1) { this.settle(orientScore(this.s.elapsed, this.par, this.limit, this.strays, this.helped), this.strays || this.helped ? `${this.c.length} controls` : 'Clean card'); this.ui.compass(null); }
    this.done = true;
  }
  override tick() { if (this.live) this.count(); }
  goal(): Goal { const c = this.c[this.i]; return this.live ? { at: c.at, use: `Punch control ${c.code}`, gap: 1.8 } : { at: this.here, wait: true }; }
}

export function orientPlan(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const c = layCourse(G, start, rng);
  if (c.length < 3) return null;
  const par = c.reduce((t, k) => t + k.len * 1.3 / 4.8 + 8, 0), limit = Math.ceil(par * 2 + 15);
  const course = coursePlan(G, start, n, rng, ORIENT_REWARD); if (course) return course;
  const beats: Beat<OrientRun>[] = c.map((_k, i) => ({ text: 'Navigate to the next control', beacon: true, enter(o) { o.s.step.progress = `${i}/${c.length}`; o.open(i); } }));
  const plan = outingPlan(start, ORIENT_REWARD, beats, (s) => new OrientRun(s, c, par, limit, n > 0), { timeout: 'The course closed before you finished' });
  plan.time = limit;
  plan.finale = [HOST, 'Course complete. Fine navigating!'];
  return plan;
}
