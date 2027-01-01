import { personLook } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import type { Gazetteer } from '../packs/explore/gazetteer.ts';
import { Outing, outingPlan, type Beat, type Goal, type Person } from '../packs/explore/outing.ts';
import { along, bearing, degText, gap, ORIENT, orientScore, roundTo, turn, wrap360 } from '../packs/explore/rules.ts';
import type { Session } from '../packs.ts';
import type { Plan } from '../plan.ts';
import { rngFrom } from '../sites.ts';
import { Afoot, stopClock } from '../play-fix/orient/care.ts';
import { castFor, troupeOf } from '../play-world/orient/cast.ts';
import { finishOf, looks, paceGrounds } from '../play-world/orient/course.ts';
import { explainIdle, flagPieces, sameLayout, staged, type Grounds } from '../play-world/orient/grounds.ts';
import { questWorld } from '../play-world/index.ts';
import { goldTime, guide, layLegs, lead, legPar, timing, type Leg } from './course.ts';
import { CourseMap } from './coursemap.ts';

const HOST = 'Mikko';
const REACH = 4.5;
const AHEAD = ['Ahead of my pace. I don’t love that.', 'Quick feet! Keep it up.', 'You’re making my record look soft.'];
const BEHIND = ['I’m still ahead. Dig in!', 'Pick up the pace, you can catch me.', 'Less sightseeing, more sprinting!'];
const secs = (v: number) => `${Math.abs(Math.round(v))}s`;

class CourseRun extends Outing {
  c: Leg[]; i = 0; par: number; limit: number;
  strays = 0; helped = 0;
  clock = 0;
  deg?: number;
  inside = false;
  splits: number[] = [];
  private live = false; private offered = false; private on = false; private entered = false; private redraw = 0; private streak = 0;
  private G: Gazetteer; private host: Person; private map?: CourseMap; private trail: XZ[] = []; private flags: XZ[] = []; private gold: number;
  private grounds: Grounds; private explain: (dt: number) => void; private coming: XZ | null = null; private look = 0.5;
  private won = -1; private afoot = new Afoot('punch the flag');

  constructor(s: Session, G: Gazetteer, c: Leg[], grounds = paceGrounds(G, c)) {
    super(s);
    this.G = G; this.c = c; ({ par: this.par, limit: this.limit } = timing(c));
    this.gold = goldTime(this.par, this.limit);
    this.grounds = grounds.join(s); castFor(this);
    this.grounds.judged((p) => () => !this.flags.some((f) => gap(f, p.at) < 1));
    this.explain = explainIdle(this, c.flatMap((l, i) => [l, ...(l.decoy ? [l.decoy] : [])].map((f) => ({ at: f.at, label: `Check control ${f.code}`, say: () => (i === this.i ? null : i < this.i ? `Control ${f.code} is behind you` : `Control ${f.code} belongs to a later leg`) }))), REACH, () => this.live);
    this.host = this.person(HOST, s.sites.nearby(this.here, 4, 5.5, this.P.cameraYaw - 0.3), personLook(looks.mikko(s.ctx), { name: HOST, role: 'host' }, s.ctx.services.characters));
    this.host.stand(this.here); this.host.gesture('wave', 2.2);
    this.music(0.5, 'quest');
  }
  get leg() { return this.c[this.i]; }

  open(i: number) {
    for (const f of this.flags) for (const p of flagPieces(f)) this.grounds.spare(p);
    this.flags = [];
    this.i = i; this.live = true; this.offered = this.inside = this.on = this.entered = false; this.clock = 0; this.redraw = 0;
    const c = this.leg, from: XZ = i ? c.from : [...this.here];
    this.trail = [[...this.here]];
    this.map = new CourseMap(this.G, c, from, i + 1);
    this.ui.set({ eye: `Control ${i + 1} of ${this.c.length}`, aside: `Code ${c.code}`, title: c.where,
      body: i === 0 ? 'Follow the compass to the circle on your map and find the flag inside.' : i === 1 && c.decoy ? 'Two flags share this circle. Check the code before you punch.' : '' });
    this.music(0.5 + (0.25 * i) / this.c.length, 'quest');
    this.flag(c.at);
    this.use(`Punch control ${c.code}`, c.at, REACH, () => this.live, () => this.punch());
    const d = c.decoy;
    if (d) {
      this.flag(d.at);
      let hit = false;
      this.use(`Punch control ${d.code}`, d.at, REACH, () => this.live && !hit, () => {
        hit = true; this.strays++; this.streak = 0; this.penalty(ORIENT.strayPenalty); this.repace();
        this.sound('error', 0.7); this.ui.jolt(); this.ctx.input.rumble(0.45, 220); this.emote('shake_head', 1.1, true);
        this.s.hud.toast(`Wrong control · −${ORIENT.strayPenalty}s`, 3);
        this.say(HOST, `That’s ${d.code}. You’re after ${c.code}.`, true);
      });
    }
    this.use('Ask Mikko to mark the control', null, 0, () => this.live && this.offered, () => {
      this.offered = false; this.helped++; this.target = c.at; this.repace(); this.sound('select');
      this.say(HOST, 'It’s on your map now. Happens to everyone.', true);
    });
    this.ctx.state.stamina = 100;
    if (i === this.c.length - 1) this.meet();
    this.steer(); this.card();
  }
  private repace() { this.gold = goldTime(this.par, this.limit, this.strays, this.helped); }

  private meet() {
    const end = finishOf(this.G, this.leg);
    if (!end || this.d(this.host.at) < 60) return;
    this.grounds.get(end.pennant);
    this.coming = end.at; this.arrive();
    if (this.coming) this.host.walk(end.at, 6, () => { this.coming = null; this.host.stand(this.leg.zone); });
  }
  private arrive() {
    const q = this.coming, w = questWorld(this.ctx);
    if (q && !w.seen(this.host.at, 1) && !w.seen(q, 1)) { this.coming = null; this.host.jump(q); this.host.stand(this.leg.zone); }
  }
  private flag(at: XZ) {
    for (const p of flagPieces(at)) this.grounds.get(p);
    this.flags.push(at);
    if ((this.ctx.services.env?.night ?? 0) > 0.3) this.s.cleanupStep(this.lamp(this.s.ground(at, 2), '#ff9a50', 1.5, 8));
  }

  private share(part: number) { return (this.c.slice(0, this.i).reduce((t, l) => t + legPar(l.len), 0) + part * legPar(this.leg.len)) / this.par; }

  private steer() {
    const c = this.leg, me = this.here, g = guide(c, me, this.inside);
    this.inside = g.inside; this.deg = g.deg;
    if (g.inside && !this.entered) { this.entered = true; this.sound('checkpoint', 0.45, undefined, 0.8); this.ctx.input.rumble(0.15, 80); }
    const on = g.deg !== undefined && Math.abs(turn(this.heading, g.deg)) < (this.on ? 9 : 5);
    if (on && !this.on) this.ctx.input.rumble(0.1, 50);
    this.on = on;
    this.ui.compass(this.heading, g.deg === undefined ? undefined : Math.round(g.deg), g.inside ? `Search for flag ${c.code}` : `${Math.max(5, roundTo(g.left, 5))} paces to circle ${this.i + 1}`);
    if (!this.target && !this.offered && this.clock > c.len / 2.2 + 25) { this.offered = true; this.sound('message', 0.6); this.say(HOST, 'Can’t find it? I can mark it for you, though it costs points.'); }
  }
  private card() {
    const c = this.leg, g = guide(c, this.here, this.inside);
    const ahead = Math.min(lead(this.share(0), this.s.elapsed - this.clock, this.gold), lead(this.share(1), this.s.elapsed, this.gold));
    const pace = !this.gold ? 'Out of reach' : Math.abs(ahead) < 1 ? 'Level' : `${secs(ahead)} ${ahead > 0 ? 'ahead' : 'behind'}`;
    this.ui.set({ stats: [[g.inside ? 'Find' : 'Bearing', g.deg === undefined ? `#${c.code}` : degText(wrap360(roundTo(g.deg, 5)))], ['Mikko’s pace', pace]],
      note: this.offered ? `Press ${this.ctx.input.usingPad ? 'X' : 'E'} to have Mikko mark the flag.` : g.inside ? `You’re in the circle. Look for flag ${c.code}.` : '' });
    if (gap(this.trail[this.trail.length - 1], this.here) > 4) this.trail.push([...this.here]);
    const m = this.ui.map(true), box = m.canvas.parentElement;
    if (box) box.style.width = 'min(20em,38vh)';
    this.map?.draw(m, this.here, this.heading, g.inside, this.trail, !!this.target);
  }

  private punch() {
    const c = this.leg, last = this.i === this.c.length - 1;
    this.live = false; this.target = null; this.splits.push(this.clock);
    const ahead = lead(this.share(1), this.s.elapsed, this.gold), quick = this.gold > 0 && this.clock <= (legPar(c.len) / this.par) * this.gold;
    this.streak = quick ? this.streak + 1 : 0;
    this.sound('fare_beep'); this.sound('checkpoint', 0.7, undefined, 1 + this.streak * 0.06); this.emote(last ? 'cheer_pump' : 'interact', last ? 1.2 : 0.7, true); this.burst(c.at);
    this.ctx.input.rumble(last ? 0.6 : 0.35, last ? 300 : 160);
    this.s.step.progress = `${this.i + 1}/${this.c.length}`;
    const versus = this.gold ? ` · ${secs(ahead)} ${ahead >= 0 ? 'ahead of' : 'behind'} Mikko` : '';
    this.s.hud.toast(`Control ${c.code} in ${secs(this.clock)}${versus}`, 3);
    if (!last) {
      if (this.i === 1 || this.i === 3) this.say(HOST, (ahead >= 0 ? AHEAD : BEHIND)[(c.code + this.i) % 3], true);
      else if (this.i === this.c.length - 2) this.say(HOST, 'One to go! I’ll be waiting at the finish.', true);
      this.done = true;
      return;
    }
    const clean = !this.strays && !this.helped;
    this.settle(orientScore(this.s.elapsed, this.par, this.limit, this.strays, this.helped), clean ? 'Clean card' : `${this.c.length} controls`);
    this.s.plan.finale = [HOST, this.gold && ahead >= 0 ? 'You beat my pace! I want a rematch.' : 'Course complete. My record survives another day.'];
    this.ui.compass(null); this.ui.map(false);
    this.ui.set({ eye: 'Course complete', aside: '', title: this.gold && ahead >= 0 ? 'You beat Mikko!' : 'Well run!', body: '', stats: [], note: '' });
    this.won = 0; this.coming = null; stopClock(this.s); this.hush(); this.sound('applause', 0.8);
    this.ctx.services.fx?.burst('confetti', this.s.ground(c.at, 2), { count: 30 });
    if (this.d(this.host.at) < 45) this.host.walk(along(this.here, bearing(this.here, this.host.at), 3), 5, () => { this.host.stand(this.here); this.host.gesture('cheer', 2.5); });
    this.after(2.2, () => { this.done = true; });
  }

  override tick(dt: number) {
    if (this.won >= 0) this.won += dt;
    if (!this.live) return;
    this.clock += dt;
    this.grounds.tick(dt); this.explain(dt);
    if (this.coming && (this.look -= dt) <= 0) { this.look = 0.5; this.arrive(); }
    this.afoot.tick(dt, this, () => [this.leg.at]);
    this.steer();
    if ((this.redraw -= dt) <= 0) { this.redraw = 0.12; this.card(); }
  }
  override draw() {
    if (this.won < 0) return;
    const [x, z] = this.leg.at, y = this.s.ground(this.leg.at).y;
    for (let k = 0; k < 20; k++) { const u = (this.won * 0.8 + k / 20) % 1, a = k * 2.4 + u * 3; this.props.glow.add(x + Math.cos(a) * (0.4 + u * 1.5), y + 1 + u * 4, z + Math.sin(a) * (0.4 + u * 1.5), 0.25, '#ff9a50', 1 - u); }
  }
  goal(): Goal { const c = this.leg; return this.live ? { at: c.at, use: `Punch control ${c.code}`, gap: 2.5 } : { at: this.here, wait: true }; }
}

export function coursePlan(G: Gazetteer, start: XZ, n: number, rng: () => number, reward: number): Plan | null {
  const seed = `pace${rng()}`;
  const c = sameLayout(G, seed, () => layLegs(G, start, rngFrom(seed)));
  if (c.length < 3) return null;
  const beats: Beat<CourseRun>[] = c.map((_k, i) => ({ text: i === c.length - 1 ? 'Find the last control' : 'Navigate to the next control', beacon: true, enter(o) {
    o.s.step.progress = `${i}/${c.length}`; o.open(i);
    if (!i) o.say(HOST, o.s.retried ? 'Same course. This time you catch me.' : n ? 'New course. Think you can beat my pace?' : `${c.length} flags, each hidden in a circle on your map. Beat my pace for gold!`);
  } }));
  const grounds = sameLayout(c, 'g', () => paceGrounds(G, c));
  const plan = outingPlan(start, reward, beats, (s) => new CourseRun(s, G, c, grounds), { timeout: 'The course closed before you finished' });
  staged(plan, grounds, (_w, h) => troupeOf(h.ctx, 'explore-compass')?.take());
  plan.time = timing(c).limit;
  plan.finale = [HOST, 'Course complete. Fine navigating!'];
  return plan;
}
