import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Markers } from '../../fx.ts';
import { GATHER, tourGoal } from '../../play-fix/explore/fixes.ts';
import { dist } from '../../graph.ts';
import { sentences } from '../../lore.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { brief, the, type Fact, type Gazetteer, type Sight } from './gazetteer.ts';
import { Outing, outingPlan, type Beat, type Goal, type Person } from './outing.ts';
import { along, bearing, clamp, chainStops, GUIDE, moodRate, shuffle } from './rules.ts';

export const GUIDE_REWARD = kit.wage(190);
const BOSS = 'Renata';
const PARTY: { name: string; seed: number; sex: 'male' | 'female' }[] = [
  { name: 'Walter', seed: 4101, sex: 'male' }, { name: 'Ifeoma', seed: 4102, sex: 'female' }, { name: 'Gus', seed: 4103, sex: 'male' }, { name: 'Mei', seed: 4104, sex: 'female' },
];
const WANDER = ['Ooh, I need a picture of this!', 'Hang on, I spotted something over there.', 'Is that a squirrel? Be right back!', 'Hold on, I’ve got to tie my shoe.'];
const RIGHT = ['Fascinating!', 'I had no idea.', 'Write that down, dear.', 'Now that’s a good story.'];
const WRONG = ['Hmm, my brochure says otherwise.', 'Are you sure about that?', 'That’s not what I read…'];
const OUT = ['This campus is gorgeous.', 'So where do students hang out?', 'I could get used to this.', 'Lead the way!'];

export interface Stop { g: Sight; f: Fact; wander: boolean }

export const guideHome = (G: Gazetteer) => G.anchor(/Main Library/i, G.sites.spawn);
export function layTour(G: Gazetteer, start: XZ, rng: () => number): Stop[] {
  let pool = G.sights.filter((g) => dist(g.at, start) < 420 && (g.facts.some((f) => f.quiz) || !G.lore?.all.length));
  if (pool.length < 5) pool = [...new Set([...pool, ...G.sights.filter((g) => dist(g.at, start) < 400), ...G.halls(start, 260)])];
  const used = new Set<string>();
  return chainStops(pool, start, 3, 60, 150, 300, rng, (g) => (g.facts.some((f) => f.quiz) ? 60 : 0) + (g.site.grounds ? -30 : 0)).map((g, i) => ({ g, f: G.quizFor(g, rng, used), wander: i > 0 && (i === 1 || rng() < 0.6) }));
}
export const canGuide = (G: Gazetteer, at: XZ) => layTour(G, at, rngFrom('guide')).length === 3;

export function notesFor(f: Fact) {
  if (f.text.length <= 240 || !f.quiz) return f.text;
  const words = f.quiz.right.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [], parts = sentences(f.text);
  const hit = (t: string) => words.filter((w) => t.toLowerCase().includes(w.slice(0, 5))).length;
  const top = [...parts].sort((a, b) => hit(b) - hit(a))[0];
  return top === parts[0] ? top : top.length > 150 ? top : `${parts[0]} ${top}`;
}

class TourRun extends Outing {
  G: Gazetteer; stops: Stop[]; rng: () => number;
  group: Person[] = []; boss: Person;
  mood = 0.8; correct = 0; asked = 0; i = -1;
  phase: 'meet' | 'walk' | 'gather' | 'talk' | 'after' = 'meet';
  stray?: Person; private strayAt = 0; private strayT = 0; private off?: () => void;
  private nag = 0; private lost = 0; private pick = 0; private stuckT = new Map<Person, { t: number; at: XZ }>(); private far = 0; private road = false; private poll = 0;
  private answers: string[] = []; private top = GUIDE.top;

  constructor(s: Session, G: Gazetteer, start: XZ, stops: Stop[], rng: () => number) {
    super(s); this.G = G; this.stops = stops; this.rng = rng;
    const c = G.spot(along(start, bearing(start, this.here) + 60, 5), 6) ?? start;
    const models = (this.ctx.services.characters?.models?.('casual') ?? []).filter((m) => !m.occupation && !/winter/i.test(m.season)).sort((a, b) => (a.id < b.id ? -1 : 1));
    const dress = (seed: number, sex?: string): Appearance => { const m = models.filter((q) => !sex || q.sex === sex); const k = m[seed % (m.length || 1)]; return k ? { seed, outfit: 'casual', model: k.id } : { seed, outfit: 'casual' }; };
    this.meet = c;
    this.boss = this.person(BOSS, along(c, 0, 1.5), { seed: 4100, outfit: 'staff' });
    PARTY.forEach((p, k) => this.group.push(this.person(p.name, along(c, 70 + k * 75, 2.2), dress(p.seed + k * 3, p.sex), this.boss.at)));
    this.prop('pennant', G.spot(along(c, 300, 2.6), 3, 0.5) ?? c);
    this.music(0.25, 'explore');
  }
  meet: XZ;
  private get stop() { return this.stops[this.i]; }
  private lead(p: Person) { p.follow(() => this.here, 2.6, Math.max(GUIDE.top, this.gait.jog * 1.22)); }

  greet(again: boolean) {
    this.ui.set({ eye: 'Campus visits', title: 'Your group is waiting', body: 'Renata has four visitors for you to show around.' });
    this.boss.stand(this.here); this.boss.gesture('wave', 2.5);
    this.say(BOSS, again ? 'Another group for you. Come grab them!' : 'Oh good, our guide is here! Come meet your group.');
    this.use('Take over the tour group', () => this.boss.at, 6, () => this.phase === 'meet', () => {
      this.say(BOSS, again ? 'Keep them together and read your notes on the way.' : 'Three stops. Keep a steady pace so nobody falls behind, and study your notes on the walk. They love asking questions.', true);
      this.boss.gesture('nod'); this.emote('wave', 1.2, true);
      this.group.forEach((p, k) => { this.lead(p); if (k === 0) p.say('Hi there!'); });
      this.done = true; this.phase = 'walk';
    });
  }

  setOff(i: number) {
    this.i = i; this.phase = 'walk'; this.lost = 0; this.target = this.stop.g.at;
    for (const p of this.group) this.lead(p);
    this.strayAt = this.stop.wander ? Math.max(5, dist(this.here, this.stop.g.at) / 4.5 * 0.3) : Infinity;
    this.ui.set({ eye: `Guide notes · ${i + 1}/${this.stops.length}`, aside: '', title: this.stop.g.name, body: notesFor(this.stop.f), note: '' });
    if (i) this.chat(this.group[i % 4].name, OUT[Math.floor(this.rng() * OUT.length)]);
    this.use('Gather the group', this.stop.g.at, GATHER, () => this.phase === 'gather' && !this.stray && this.far < 18, () => this.present());
  }
  private view(p: XZ) { return along(p, bearing(p, this.stop.g.site.center), 30); }

  private wanderOff() {
    const p = this.group[Math.floor(this.rng() * this.group.length)], side = bearing(this.here, this.stop.g.at) + (this.rng() < 0.5 ? 100 : -100);
    let to: XZ | undefined;
    for (let k = 0; k < 10 && !to; k++) { const q = along(p.at, side + k * 37, 14 + (k % 3) * 3); if (this.G.free(q, 1.5) && this.G.walkable(p.at, q) && dist(q, this.stop.g.at) > 25) to = q; }
    this.strayAt = Infinity;
    if (!to) return;
    this.stray = p; this.strayT = 0;
    const k = Math.floor(this.rng() * WANDER.length), spot = to;
    p.say(WANDER[k]);
    this.say(p.name, WANDER[k], true);
    this.sound('message', 0.6);
    p.walk(spot, 2.4, () => p.stand(k === 3 ? this.here : along(spot, side, 10), k === 3 ? 'kneel' : k === 2 ? 'idle' : 'film'));
    this.off = this.use(`Call ${p.name} back`, () => p.at, 7, () => this.stray === p, () => {
      this.stray = undefined; this.off?.(); this.off = undefined;
      p.say(['Sorry! Coming.', 'Got the shot. Let’s go!'][Math.floor(this.rng() * 2)]);
      this.mood = clamp(this.mood + (this.strayT < 12 ? 0.04 : 0));
      this.lead(p); this.sound('select');
    });
    const mark = this.s.marker({ id: 'explore-stray', at: () => p.at, kind: 'npc', label: p.name, color: '#ffb347' }), call = this.off;
    this.off = () => { call(); mark(); };
  }

  walk(dt: number) {
    const g = this.stop.g;
    if (this.gait.jog * 1.22 > this.top + 0.6) { this.top = this.gait.jog * 1.22; if (this.phase === 'walk') for (const p of this.group) if (p !== this.stray) this.lead(p); }
    if (this.s.stepTime > this.strayAt && this.speed > 1) this.wanderOff();
    if (this.stray) this.strayT += dt;
    for (const p of this.group) if (p !== this.stray) this.far = Math.max(this.far, this.d(p.at));
    if ((this.poll -= dt) <= 0) { this.poll = 0.5; this.road = this.speed < 1 && this.s.sites.onRoadway(this.here); }
    this.nag -= dt;
    const d = this.d(g.at);
    if (this.phase === 'walk' && d < 11) { this.phase = 'gather'; this.target = g.at; }
    if (this.phase === 'gather' && d > GATHER - 1) this.phase = 'walk';
    if (this.phase === 'walk' || this.phase === 'gather') {
      this.mood = clamp(this.mood + moodRate(this.far, this.road, this.strayT) * dt);
      if (!this.stray) this.strayT = 0;
      this.lost = this.far > GUIDE.lost ? this.lost + dt : 0;
      if (this.nag <= 0 && this.far > GUIDE.lagWarn + 4) { this.nag = 10; const p = this.group.filter((q) => q !== this.stray).sort((a, b) => this.d(b.at) - this.d(a.at))[0]; p.say('Wait for us!'); this.chat(p.name, 'Slow down! We can’t keep up.'); }
      if (this.lost > GUIDE.lostFor || (this.stray && this.d(this.stray.at) > 140)) { this.s.fail('You lost your tour group'); return; }
      this.s.step.text = tourGoal(this.stray?.name, the(g.name));
    }
    const near = this.group.filter((p) => p !== this.stray && this.d(p.at) < 18).length;
    this.gauge(near);
    this.s.step.progress = `${this.i}/${this.stops.length}`;
    this.target = this.stray ? this.stray.at : this.phase === 'walk' || this.phase === 'gather' ? g.at : null;
    if (this.phase === 'walk' || this.phase === 'gather') this.ui.set({ note: this.stray ? `${this.stray.name} wandered off. Go and call them back.` : this.lost > 0 ? 'Go back for your group!' : this.far > GUIDE.lagWarn + 4 ? 'Ease off, your group is falling behind.' : this.road ? 'Don’t keep your group standing in the road.' : this.phase === 'gather' && this.far >= 18 ? 'Wait for everyone to catch up.' : '' });
  }
  private gauge(near: number) { this.ui.set({ aside: `${near}/${this.group.length} with you` }); this.ui.gauges([['Group mood', this.mood]]); }

  private present() {
    const { g, f } = this.stop, me = this.here, to = bearing(me, g.site.center);
    this.phase = 'talk'; this.target = null; this.hush();
    this.group.forEach((p, k) => { const q = along(me, to + (k % 2 ? 1 : -1) * (k < 2 ? 62 : 100), k < 2 ? 2.8 : 3.2); const spot = this.G.free(q, 0.5) ? q : p.at; p.walk(spot, 2.2, () => p.stand(this.view(p.at))); });
    this.frame(this.s.ground(along(me, to, 12), 2.5), 1.4, 5);
    const who = this.group[(this.i * 3 + 1) % this.group.length];
    this.emote('point', 1.5, true);
    this.ui.set({ eye: `Guide notes · ${this.i + 1}/${this.stops.length}`, title: 'Questions from the group', body: f.quiz ? 'Think back to your notes.' : '', note: '' });
    if (!f.quiz) { this.after(1, () => this.answered(null, who)); return; }
    this.answers = shuffle([f.quiz.right, ...f.quiz.wrong], this.rng);
    this.pick = this.answers.indexOf(f.quiz.right);
    who.say('Quick question!');
    const ask = () => this.menu(`${who.name}: ${f.quiz!.q}`, this.answers.map((a) => ({ label: a, run: () => this.answered(a === f.quiz!.right, who) })));
    this.opened = false;
    this.after(1.6, () => { this.opened = true; who.face(me); ask(); });
    this.use(`Answer ${who.name}`, () => who.at, 14, () => this.phase === 'talk' && this.opened && !this.ctx.input.blocked, ask);
  }
  private opened = false;

  private answered(ok: boolean | null, who: Person) {
    if (this.phase !== 'talk') return;
    this.phase = 'after'; this.hush();
    const { g, f } = this.stop, line = (l: string[]) => l[Math.floor(this.rng() * l.length)];
    if (ok !== null) this.asked++;
    if (ok) { this.correct++; this.mood = clamp(this.mood + GUIDE.right + 0.04); this.sound('applause', 0.4); this.say(who.name, line(RIGHT), true); this.group.forEach((p, k) => p.gesture(k % 2 ? 'clap' : 'nod', 2, 'cheer')); }
    else if (ok === false) { this.mood = clamp(this.mood - GUIDE.wrong); this.sound('error', 0.6); this.ui.jolt(); this.say(who.name, line(WRONG), true); this.group.forEach((p) => p.gesture('shrug', 1.4, 'idle')); }
    this.ui.set({ title: g.name, body: brief(f.text), note: ok === false ? `The answer was: ${f.quiz!.right}` : ok ? 'Right answer!' : '' });
    this.frame(this.s.ground(g.site.center, g.building ? Math.min(9, g.building.height * 0.5) : 2), 2.8, 5);
    if (this.mood > 0.05) this.after(2.4, () => this.group.forEach((p, k) => { if (this.phase === 'after' && k % 2) p.gesture('film', 1.6, 'phone'); }));
    const last = this.i === this.stops.length - 1;
    this.after(3.6, () => {
      if (last) {
        this.settle(clamp(this.mood * 0.6 + (this.asked ? this.correct / this.asked : 1) * 0.4), this.asked ? `${this.correct}/${this.asked} answered right` : 'Tour complete');
        this.group.forEach((p, k) => { p.stand(this.here); p.gesture(k % 2 ? 'clap' : 'wave', 3); });
        this.group[0].say(this.correct >= 2 ? 'Best tour ever!' : 'Thanks for showing us around!');
      }
      this.done = true;
    });
  }

  override tick(dt: number) {
    this.far = 0;
    if (this.mood <= 0.02) { this.s.fail('Your visitors gave up on the tour'); return; }
    for (const p of this.group) {
      if (p === this.stray || this.phase !== 'walk' && this.phase !== 'gather') continue;
      let k = this.stuckT.get(p);
      if (!k) this.stuckT.set(p, (k = { t: 0, at: [...p.at] }));
      if ((k.t += dt) < 7) continue;
      if (dist(k.at, p.at) < 1.5 && this.d(p.at) > 12 && !this.s.car && !this.s.indoors) { p.jump(this.s.sites.nearby(this.here, 8, 11, this.P.cameraYaw + Math.PI)); this.lead(p); }
      k.t = 0; k.at = [...p.at];
    }
  }
  override draw(fx: Markers) {
    if (this.phase === 'meet') fx.cue(this.boss.at[0], this.boss.at[1], this.s.color, this.s.icon);
    else if (this.stray) fx.cue(this.stray.at[0], this.stray.at[1], '#ffb347', 'tour');
    else if (this.phase === 'walk') { const [x, z] = this.stop.g.at; fx.beacon(x, z, 3, this.s.color, this.s.icon); }
  }
  lose() { this.mood = 0; }
  goal(): Goal {
    if (this.phase === 'meet') return { at: this.boss.at, use: 'Take over the tour group', gap: 3.5 };
    if (this.phase === 'talk' || this.phase === 'after') { const who = this.group[(this.i * 3 + 1) % 4]; return this.phase === 'talk' && this.opened ? { at: who.at, use: `Answer ${who.name}`, gap: 12, pick: this.pick } : { at: this.here, wait: true, pick: this.pick }; }
    if (this.stray) return { at: this.stray.at, use: `Call ${this.stray.name} back`, gap: 4 };
    if (this.group.some((p) => this.d(p.at) > 20)) return { at: this.here, wait: true };
    return this.phase === 'gather' ? { at: this.here, use: 'Gather the group', gap: 5 } : { at: this.stop.g.at, gap: 4, calm: true };
  }
}

export function guidePlan(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const stops = layTour(G, start, rng);
  if (stops.length < 3) return null;
  const beats: Beat<TourRun>[] = [{ text: 'Meet your tour group', at: start, enter: (o) => { o.target = o.meet; o.greet(n > 0); } },
    ...stops.map((st, i): Beat<TourRun> => ({ text: `Lead your group to ${the(st.g.name)}`, at: st.g.at, lore: st.f.lore ? [st.f.lore] : undefined, enter: (o) => o.setOff(i), tick: (o, dt) => o.walk(dt) }))];
  const seed = rng();
  const plan = outingPlan(start, GUIDE_REWARD, beats, (s) => new TourRun(s, G, start, stops, rngFrom(`tour${seed}`)), { crowd: 0.5 }, true);
  plan.finale = [BOSS, 'They’re already raving about your tour. Great guiding!'];
  return plan;
}
