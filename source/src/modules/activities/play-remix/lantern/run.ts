import { HOSTS } from '../../play-world/explore/outings.ts';
import type { XZ } from '../../../../core/data.ts';
import type { SoundHandle } from '../../../audio/api.ts';
import { emberPickup, gustEmbers } from '../../../fx/fire/others/lanterns.ts';
import { footpaths } from '../../footpath.ts';
import { dist, type Path } from '../../graph.ts';
import { judged } from '../../nplay/goals.ts';
import type { Session } from '../../packs.ts';
import { brief, the } from '../../packs/explore/gazetteer.ts';
import { isDark } from '../../packs/explore/lantern.ts';
import { Outing, safely, toPath, type Goal, type Person } from '../../packs/explore/outing.ts';
import type { Prop } from '../../packs/explore/props.ts';
import { clamp } from '../../packs/explore/rules.ts';
import { Grounds } from '../../play-world/explore/grounds.ts';
import { kit } from '../../plan.ts';
import { escorted } from '../../play-fix/explore/fixes.ts';
import { rngFrom } from '../../sites.ts';
import type { Style } from './debug.ts';
import type { Leg, Meet, Walk } from './layout.ts';
import { burnFor, spare, costOf, cutsThrough, darkRate, PACE, PRICE, rate, refilled, score, worthIt, type Tally } from './model.ts';
import { FORK_LINES } from './nights.ts';
import { castLook, spawning } from '../persona.ts';
import { HOSTS_KEPT, outingPerson, outingRegular } from '../outing-cast.ts';

export const HOST = 'Luz';
export const HOST_LOOK = castLook({ seed: 6120, outfit: 'casual', backpack: false }, { role: 'lantern keeper', name: HOST });
for (const h of Object.values(HOSTS)) if (h.name === HOST) { h.look = { ...HOST_LOOK }; HOSTS_KEPT.add(HOST); }
const WARM = 0xffa94d, BLUE = 0x6fa8ff, EMBER = 0xff7a2a;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const num = (v: number) => String(Math.round(v * 2) / 2);

interface Met { m: Meet; who: Person; lamp?: Prop; state: 'wait' | 'lead' | 'done' | 'passed'; called: boolean; spent: number; drain: number; unmark: () => void; label: string; cost: number }

const startOf = (walk: Walk, start: XZ, i: number) => (i ? walk.legs[i - 1].stop.g.at : start);
const postOf = (w: Grounds, walk: Walk, i: number) => { const g = walk.legs[i].stop.g; return w.prop(i === walk.legs.length - 1 ? 'shrine' : 'post', g.at, kit.yawTo(g.at, g.site.center), WARM); };
function meetOf(w: Grounds, walk: Walk, start: XZ, seed: number, i: number) {
  const m = walk.legs[i]?.meet;
  if (!m) return null;
  const from = startOf(walk, start, i), at = m.kind === 'vigil' ? m.stand : m.at;
  const id = w.slot(m.who.name, walk.legs.slice(0, i).filter((l) => l.meet?.who.name === m.who.name).length), C = w.ctx.services.characters;
  const who = outingPerson((n, look) => spawning(w.ctx.services.pedestrians, () => w.person(n, at, look, from, { id, fixed: m.kind === 'share' })), m.who.name, outingRegular(m.who.name, kit.student(rngFrom(`meet${seed}:${i}`), { backpack: false, ...m.who.look }), 'walker', C), w, id, C);
  const lamp = m.kind === 'vigil' ? w.prop('post', m.at, kit.yawTo(m.at, from), WARM)
    : m.kind === 'share' ? w.prop('hand', [at[0] + 0.6, at[1] + 0.3], 0, WARM, { after: 'leave' }) : undefined;
  return { m, who, lamp };
}
export function stageWalk(w: Grounds, walk: Walk, start: XZ, seed: number) {
  w.set.data.walk = { start, seed };
  walk.legs.forEach((_, i) => { postOf(w, walk, i); meetOf(w, walk, start, seed, i); });
  w.sweep();
}

export class WalkRun extends Outing {
  walk: Walk; style: Style; i = -1; flame = 1; good = 0; ready = false;
  brought: number[] = [];
  choices: string[] = [];
  path?: Path; s0 = 0; burn = 0;
  way: 'none' | 'long' | 'short' = 'none';
  private long?: Path; private short?: Path; private chose = false; private lean: 'long' | 'short' | '' = '';
  private embers: { at: XZ; y: number; got: boolean }[] = [];
  met: Met | null = null;
  private staged = new Map<number, Met>();
  private posts: Prop[] = [];
  private hand: Prop; private lighting = false; private fading = false; private wind?: SoundHandle;
  private gust = 0; private warn = 0; private nextGust = 14; private told = false; private astray = 0; private off = 0;
  private x = 0; private z = 0; private rng: () => number; private hud = 0; private flash = ''; private flashFor = 0;
  private plan: 'help' | 'skip' | '' = ''; private planFor = 0;
  private heights = new Map<number, number>();
  cpu = { ms: 0, frames: 0 };

  constructor(s: Session, walk: Walk, rng: () => number, again: boolean, style: Style) {
    super(s); this.walk = walk; this.rng = rng; this.style = style;
    this.hand = this.props.make('hand', this.P.position, 0, WARM); this.hand.o.visible = false;
    const greet = () => {
      this.world.unveil();
      const host = this.person(HOST, s.sites.nearby(this.laid.start, 2.5, 4, 0.7), HOST_LOOK);
      host.stand(this.here); host.gesture('wave');
      this.walk.legs.forEach((_, i) => { this.posts[i] = postOf(this.world, this.walk, i); this.stage(i); });
    };
    const env = this.ctx.services.env, n = walk.night;
    this.ui.set({ eye: 'Lantern walk', title: 'Wait for dusk', body: '' });
    const go = () => {
      if (!s.live) return;
      greet();
      this.ready = true; this.hand.o.visible = true;
      if (env) { const was = env.timeScale; if (was > 4) { env.timeScale = 4; s.cleanup(() => { if (env.timeScale === 4) env.timeScale = was; }); } }
      this.wind = this.ctx.services.audio?.loop('fire', { volume: 0.12 });
      this.music(0.2, 'explore');
      this.say(HOST, n.intro);
      this.say(HOST, again ? 'Same deal: spend your flame wisely.' : 'Follow the fireflies. Your flame is yours to spend: share it, or save it.');
    };
    if (env && !isDark(env.time)) {
      this.fading = true;
      void s.hud.fade(1, 0.8).then(() => { if (s.live) env.setTime(21.5); this.fading = false; void s.hud.fade(0, 1.2); go(); });
    } else go();
  }
  override person(...a: Parameters<Outing['person']>) {
    const C = this.ctx.services.characters, w = Grounds.of(this.s), id = w?.slot(a[0], this.people.filter((q) => q.name === a[0]).length) ?? a[0];
    return outingPerson((n, look) => spawning(this.ctx.services.pedestrians, () => super.person(n, a[1], look, a[3])), a[0], outingRegular(a[0], a[2], 'walker', C), w, id, C, a[1]);
  }
  private get world() { return Grounds.of(this.s)!; }
  private get laid(): { start: XZ; seed: number } { return this.world.set.data.walk; }
  override close() { this.hand.o.visible = false; this.wind?.stop(); if (this.fading) void this.s.hud.fade(0, 0.3); }

  get night() { return this.walk.night; }
  get leg(): Leg { return this.walk.legs[this.i]; }
  private get last() { return this.i === this.walk.legs.length - 1; }
  private get ahead() { return this.path ? Math.max(0, this.path.length - this.s0) : 0; }

  override route(a: XZ, b: XZ): Path {
    const g = this.walk.legs[this.i]?.stop.g.at;
    if (this.path && g && dist(b, g) < 1 && !this.lighting) {
      const pr = this.path.project(a);
      if (pr.d < 12) return toPath([a, ...this.path.points.filter((_, k) => this.path!.s[k] > pr.s + 1.5).map((q) => q.at)]);
    }
    return super.route(a, b);
  }
  private trail(a: XZ, b: XZ, direct = 150): Path { return safely(() => footpaths(this.ctx, this.s.sites).path(a, b, direct)) ?? toPath([a, b]); }
  private y(p: XZ) { return this.s.ground(p).y; }

  private stage(i: number) {
    const m = this.walk.legs[i]?.meet;
    if (!m || this.staged.has(i)) return;
    const w = this.world, { start, seed } = this.laid, { who, lamp } = meetOf(w, this.walk, start, seed, i)!;
    this.person(m.who.name, who.at, { ...m.who.look });
    who.stand(startOf(this.walk, start, i));
    const cost = costOf(m.kind, this.night);
    const label = m.kind === 'share' ? `Share your flame (−${pct(cost)})` : m.kind === 'guide' ? `Walk ${m.who.name} to the lantern (−${pct(cost)})` : `Light the ${m.kind === 'vigil' ? m.who.what : 'lamp'} (−${pct(cost)})`;
    this.staged.set(i, { m, who, lamp, state: 'wait', called: false, spent: 0, drain: 0, unmark: () => {}, label, cost });
  }

  open(i: number) {
    this.i = i; this.waited = 0; this.lighting = false; this.s0 = 0; this.off = 0; this.astray = 0; this.plan = ''; this.planFor = 0;
    this.way = 'none'; this.chose = false; this.lean = ''; this.long = this.short = undefined; this.embers = [];
    const leg = this.leg, g = leg.stop.g, from: XZ = [this.here[0], this.here[1]];
    if (leg.fork) {
      const f = leg.fork;
      this.short = this.trail(from, g.at, 400);
      const a = this.trail(from, f.via), b = this.trail(f.via, g.at);
      this.long = toPath([...a.points.map((q) => q.at), ...b.points.slice(1).map((q) => q.at)]);
      this.embers = [0.3, 0.5, 0.7].map((k) => { const at = this.long!.sample(this.long!.length * k).at; return { at, y: this.y(at), got: false }; });
      this.path = this.long; this.way = 'long';
      this.burn = burnFor(this.long.length, this.night);
    } else {
      this.path = this.trail(from, g.at);
      const m = leg.meet;
      if (m?.by && this.path.project(m.at).d > (m.kind === 'vigil' ? 30 : 16)) {
        const a = this.trail(from, m.by), b = this.trail(m.by, g.at);
        this.path = toPath([...a.points.map((q) => q.at), ...b.points.slice(1).map((q) => q.at)]);
      }
      this.burn = burnFor(this.path.length, this.night);
    }
    this.heights.clear();
    this.stage(i); this.stage(i + 1);
    this.met = this.staged.get(i) ?? null;
    const M = this.met;
    if (M) {
      const at = () => (M.m.kind === 'vigil' ? M.m.at : M.who.at);
      M.unmark = this.s.marker({ id: `explore-lantern-${i}`, at, kind: 'npc', label: `${M.m.who.name} needs light`, color: '#ffb347' });
      this.s.cleanupStep(M.unmark);
      this.use(() => (this.can(M) ? M.label : 'Too little flame to spare'), at, 4.5, () => M.state === 'wait' && !this.lighting, () => this.help(M));
    }
    this.use(() => (this.lagging ? `Wait for ${this.met!.m.who.name}` : this.last ? 'Light the great lantern' : 'Light the lantern'), g.at, 4, () => !this.lighting, () => { if (this.lagging) { this.note(`${this.met!.m.who.name} is still catching up.`); this.sound('error', 0.4); } else this.light(); });
    this.card();
    if (leg.fork) this.after(1, () => { if (this.i === i && !this.lighting) this.say(HOST, FORK_LINES[i % FORK_LINES.length]); });
  }

  private card() {
    const leg = this.leg, g = leg.stop.g, M = this.met, extra: string[] = [];
    let title = this.last ? 'The great lantern' : 'Follow the fireflies';
    let body = this.last ? `One last light waits by ${the(g.name)}.` : `Head for ${the(g.name)}. Each lantern tops up your flame.`;
    if (leg.fork && this.long && this.short) {
      title = 'Two ways on';
      body = 'Choose by walking. You can change your mind.';
      extra.push(`${this.chose && this.way === 'long' ? '▸ ' : ''}${this.night.hue}: scenic way, ${Math.round(this.long.length)} m, embers +${pct(this.night.ember)} each`);
      extra.push(`${this.chose && this.way === 'short' ? '▸ ' : ''}Blue: dark shortcut, ${Math.round(this.short.length)} m, burns ${darkRate(this.night).toFixed(1)}× faster`);
    } else if (M) {
      const w = PRICE[M.m.kind].worth;
      if (M.state === 'wait') extra.push(M.called ? `${M.m.who.name}: −${pct(M.cost)} flame for +${num(w)} goodwill. Or walk on.` : 'Someone near the trail could use a light.');
      else if (M.state === 'lead') { title = `Guiding ${M.m.who.name}`; body = `Bring ${M.m.who.name} to the lantern by ${the(g.name)}.`; extra.push('Sharing your light burns flame faster.'); }
    }
    this.ui.set({ eye: `${this.night.name} · ${this.i + 1}/${this.walk.legs.length}`, aside: '', title, body, extra, stats: this.stats() });
  }
  private stats(): [string, string][] { return this.walk.want ? [['Goodwill', `${num(this.good)}/${num(this.walk.want)}`]] : []; }
  private note(t: string, s = 3) { this.flash = t; this.flashFor = s; }

  private earn(M: Met) {
    M.state = 'done'; M.unmark();
    this.good += PRICE[M.m.kind].worth;
    this.sound('collect', 0.5, M.who.at, 1.1);
    this.say(M.m.who.name, M.m.who.thanks, true);
    this.note(`+${num(PRICE[M.m.kind].worth)} goodwill`);
  }

  private can(M: Met) { return spare(this.flame, M.cost, this.burn, this.ahead); }

  private help(M: Met) {
    if (!this.can(M)) { this.note('Too little flame. Save what you have.'); this.sound('error', 0.4); return; }
    this.choices.push(`${M.m.kind}:help`);
    this.emote('interact', 1, true);
    this.sound('wreck_ignite', 0.2, M.who.at, 1.8);
    if (M.m.kind === 'guide') {
      M.state = 'lead'; M.unmark();
      M.drain = M.cost / Math.max(8, this.ahead / PACE);
      M.who.follow(() => this.here, 2.2, 7);
      this.say(M.m.who.name, 'Lead on! I’m right behind you. Slightly to the left.', true);
    } else {
      this.flame -= M.cost;
      this.world.light(M.lamp!, 5, { up: M.m.kind === 'vigil' ? 1.55 : 0.15, big: false });
      M.who.stand(this.here); M.who.gesture('cheer');
      this.earn(M);
    }
    this.card();
  }

  private get lagging() { const M = this.met; return M?.state === 'lead' && !M.who.stuck && this.waited < 12 && !escorted(M.who.at, this.here, this.leg.stop.g.at); }
  private waited = 0;
  private light() {
    const { g, f } = this.leg.stop, p = this.posts[this.i], M = this.met, last = this.last;
    this.lighting = true; this.gust = this.warn = 0; this.nextGust = 10;
    if (this.leg.fork) this.choices.push(`fork:${this.way}`);
    if (M?.state === 'lead') {
      M.who.stand(this.here); M.who.gesture('cheer');
      this.earn(M);
    } else if (M?.state === 'wait') { M.state = 'passed'; M.unmark(); this.choices.push(`${M.m.kind}:skip`); }
    this.brought.push(this.flame);
    this.s.step.progress = `${this.i + 1}/${this.walk.legs.length}`;
    if (!last) this.flame = refilled(this.flame, this.night);
    this.emote('interact', 1);
    this.world.light(p, 6, { up: 1.6, big: true }, { up: 2, power: last ? 30 : 8, range: last ? 30 : 16 });
    this.sound('wreck_ignite', 0.25, g.at, 1.6); this.sound('bell', 0.35, g.at, 1 + this.i * 0.12);
    this.ctx.services.fx?.burst('sparks', this.s.ground(g.at, 1.7), { count: 14, color: '#ffb35c' });
    const story = f ? (f.text.length < 220 ? f.text : brief(f.text)) : `A warm glow settles by ${the(g.name)}.`;
    this.ui.set({ eye: `Lantern ${this.i + 1} lit`, title: g.name, body: story, extra: last ? [] : [`Flame topped up to ${pct(this.flame)}`], note: '', stats: this.stats() });
    if (f && !last) this.say(HOST, brief(f.text));
    if (last) this.finish();
    this.after(last ? 2.5 : 4, () => { this.done = true; });
  }

  tally(): Tally { return { kept: this.brought.reduce((a, b) => a + b, 0) / (this.brought.length || 1), good: this.good, want: this.walk.want, secs: this.s.elapsed, par: this.walk.par }; }
  private finish() {
    const t = this.tally(), n = this.night, sc = score(t, n), s = this.s;
    const clock = (v: number) => { const w = Math.round(v); return `${Math.floor(w / 60)}:${String(w % 60).padStart(2, '0')}`; };
    judged(s, [
      { label: 'Flame kept', v: t.kept, best: 0.38, step: 0.05, show: pct, aim: (v) => `${pct(v)}+` },
      { label: 'Goodwill', v: t.good, best: Math.max(t.want, t.good), step: 0.5, show: (v) => `${num(v)}/${num(t.want)}`, aim: (v) => `${num(v)}+` },
      { label: 'Time', v: t.secs, best: Math.floor(t.par), step: 5, show: clock, aim: (v) => `<${clock(v)}` },
    ], ([kept, good, secs]) => score({ ...t, kept, good, secs }, n), sc);
    s.score = sc;
    s.note = t.want && t.good >= t.want ? 'Lit the way for others' : t.kept > 0.4 ? 'Flame kept bright' : 'Every lantern lit';
    s.bonus = Math.round(s.plan.reward * 0.35 * clamp((sc - 0.4) / 0.6));
    s.data.lantern = { ...t, score: sc, choices: this.choices, night: n.id };
  }

  override tick(dt: number) {
    const t0 = performance.now();
    this.step(dt);
    this.cpu.ms += performance.now() - t0; this.cpu.frames++;
  }

  private step(dt: number) {
    if (!this.ready || !this.path) return;
    this.ui.gauges([['Flame', this.flame]]);
    if (this.lighting) return;
    const me = this.here, g = this.leg.stop.g, v = this.speed, n = this.night;
    if (this.long && this.short) this.pick(me);
    const pr = this.path.project(me, Math.max(0, this.s0 - 10), this.s0 + 60);
    this.s0 = Math.max(this.s0, pr.s); this.off = pr.d;
    for (const e of this.embers) if (!e.got && dist(me, e.at) < 3.5) {
      e.got = true; this.flame = clamp(this.flame + n.ember);
      this.sound('coin', 0.4, e.at, 1.3); this.burst(e.at); this.note(`Ember caught · +${pct(n.ember)} flame`, 2);
    }
    if (this.d(g.at) > 35 || this.gust > 0 || this.warn > 0) {
      if (this.gust > 0) { if ((this.gust -= dt) <= 0) this.nextGust = n.gusts[0] + this.rng() * (n.gusts[1] - n.gusts[0]); }
      else if (this.warn > 0) { if ((this.warn -= dt) <= 0) { this.gust = 2.4; this.sound('gust', 1.2, undefined, 0.85); this.ctx.services.fx?.burst('leaves', this.s.ground(me, 2), { count: 16, radius: 5, color: '#5f8f3a', dir: { x: 1, y: 0.2, z: 0.3 } }); } }
      else if ((this.nextGust -= dt) <= 0 && v > 1) { this.warn = 1.5; this.ui.jolt(); this.sound('gust', 1.3); this.ctx.input.rumble(0.3, 300); if (!this.told) { this.told = true; this.say(HOST, 'Hear that wind? Stop and shield your lantern until it passes.', true); } }
    }
    const M = this.met;
    let lead = 0;
    if (M) {
      const d = dist(me, M.who.at);
      if (M.state === 'wait') {
        if (!M.called && d < (M.m.kind === 'vigil' ? 34 : 24)) { M.called = true; M.who.face(me); M.who.gesture('wave'); this.say(M.m.who.name, M.m.who.ask, true); this.sound('notify', 0.35); this.card(); }
        else if (M.called && d > 45 && this.ahead < 40) {
          M.state = 'passed'; M.unmark(); this.choices.push(`${M.m.kind}:skip`);
          if (M.m.kind !== 'vigil') M.who.say(M.m.who.pass);
          this.card();
        }
      } else if (M.state === 'lead') {
        if (this.lagging && this.d(g.at) < 8) this.waited += dt;
        else if (M.spent < M.cost) { lead = M.drain; M.spent += lead * dt; }
      }
    }
    const rush = this.gait.rushing, dark = this.way === 'short' && this.chose ? darkRate(n) : 1;
    if (!(this.waited > 0 && this.lagging)) this.flame = clamp(this.flame + rate({ burn: this.burn, speed: v, gust: this.gust > 0, rush, dark, lead }) * dt);
    this.wind?.setVolume(0.05 + this.flame * 0.15);
    this.flashFor -= dt;
    if ((this.hud -= dt) <= 0) {
      this.hud = 0.2;
      this.ui.set({ stats: this.stats(), note: this.warn > 0 ? 'A gust is coming. Stand still!' : this.gust > 0 ? (v > 1 ? 'The wind is tearing at your flame!' : 'Shielding the flame…') : this.flashFor > 0 ? this.flash : rush ? 'Rushing burns the flame faster.' : this.off > 30 ? 'You’ve lost the fireflies. Head back to the trail.' : this.flame < 0.25 ? 'Your flame is fading. Hurry to the lantern.' : dark > 1 ? 'The dark is drinking your flame.' : '' });
    }
    if (this.off > 35) {
      if ((this.astray += dt) > 6) { this.path = this.trail(me, g.at); this.heights.clear(); this.long = this.short = undefined; this.embers = []; this.s0 = 0; this.off = 0; this.astray = 0; this.card(); }
    } else this.astray = 0;
    if (this.flame <= 0) this.s.fail('Your lantern went out');
  }

  private pick(me: XZ) {
    const L = this.long!, S = this.short!;
    if (this.lean && !this.chose) { this.way = this.lean; this.path = this.lean === 'short' ? S : L; }
    const l = L.project(me), s = S.project(me), apart = dist(L.sample(l.s).at, S.sample(s.s).at);
    const gap = dist(L.sample(Math.min(L.length, l.s)).at, S.sample(S.project(L.sample(l.s).at).s).at);
    let next = this.way;
    if (Math.max(apart, gap) > 8 || this.chose) {
      if (s.d + 4 < l.d && s.d < 10) next = 'short';
      else if (l.d + 4 < s.d && l.d < 10) next = 'long';
      const was = this.chose;
      if ((next === 'short' ? s.d : l.d) < 10 && Math.abs(l.d - s.d) > 6) this.chose = true;
      if (this.chose && !was && next === this.way) this.card();
    }
    if (next !== this.way) { this.way = next; this.path = next === 'short' ? S : L; this.s0 = next === 'short' ? s.s : l.s; this.card(); }
  }

  private ground(m: number, p: Path, k: number) {
    const key = k * 10000 + m;
    let y = this.heights.get(key);
    if (y === undefined) { y = this.y(p.sample(m).at); this.heights.set(key, y); }
    return y;
  }
  private flies(p: Path, s0: number, color: number, k: number, dim: number, ahead: number) {
    const G = this.props.glow, t = this.t;
    for (let m = Math.floor(s0 / 3) * 3; m < Math.min(p.length, s0 + ahead); m += 3) {
      const c = p.sample(m), a = clamp((m - s0 + 2) / 4) * clamp((s0 + ahead - m) / 16) * dim, pulse = 0.55 + 0.45 * Math.sin(m * 0.35 - t * 4), y = this.ground(m, p, k);
      for (let q = 0; q < 2; q++) {
        const ph = m * 1.7 + q * 3, side = Math.sin(ph + t * 0.9) * 1.3;
        G.add(c.at[0] - c.dz * side, y + 0.8 + ((m * 7 + q * 3) % 10) / 8 + Math.sin(t * 1.5 + ph) * 0.25, c.at[1] + c.dx * side, 0.32, color, a * pulse);
      }
    }
  }

  override draw() {
    const t0 = performance.now();
    this.paint();
    this.cpu.ms += performance.now() - t0;
  }
  private paint() {
    const G = this.props.glow, p = this.P.position, t = this.t;
    if (this.ready) {
      const yaw = this.P.yaw, guard = this.gust > 0 && this.speed < 1, side = guard ? 0.3 : 0.42, fore = guard ? 0.4 : 0.22;
      this.x = p.x + Math.cos(yaw) * side - Math.sin(yaw) * fore; this.z = p.z - Math.sin(yaw) * side - Math.cos(yaw) * fore;
      const flick = 0.85 + Math.sin(t * 13) * 0.06 + Math.sin(t * 7.3) * 0.06 - (this.gust > 0 ? 0.25 * Math.abs(Math.sin(t * 20)) : 0), f = (0.3 + this.flame * 0.7) * flick;
      const sway = Math.min(1, this.speed / 4), y = p.y + (guard ? 0.85 : 0.62) + Math.sin(t * 9) * 0.025 * sway;
      this.hand.o.visible = this.onFoot;
      if (this.onFoot) {
        this.hand.o.position.set(this.x, y, this.z); this.hand.o.rotation.set(Math.sin(t * 4.5) * 0.12 * sway, yaw, this.gust > 0 ? Math.sin(t * 9) * 0.18 : 0, 'YXZ');
        this.hand.lamp!.emissiveIntensity = 2.5 * f;
        G.add(this.x, y + 0.12, this.z, 0.6 * f + 0.2, WARM, 0.45 * f);
        G.add(this.x, p.y + 0.12, this.z, 4 + 3 * this.flame, 0xff8a3a, 0.25 * f, true);
      }
    }
    if (!this.path || this.lighting) return;
    const post = this.posts[this.i].o.position;
    G.add(post.x, post.y + 1.7, post.z, 1.0, this.night.flies, 0.35 + 0.2 * Math.sin(t * 3));
    if (this.gust > 0 && this.onFoot) gustEmbers(this.ctx, this.hand.o);
    if (this.gust > 0) for (let k = 0; k < 10; k++) {
      const a = (t * 1.6 + k * 0.37) % 1, y = p.y + 0.9 + ((k * 0.61) % 1) * 0.5;
      G.add(this.x + a * 5, y + a * 0.6, this.z + a * 1.6 + Math.sin(k * 2.3) * 0.4, 0.07, WARM, (1 - a) * 0.9);
    }
    for (const e of this.embers) if (!e.got) {
      const b = Math.sin(t * 3 + e.at[0]) * 0.15;
      G.add(e.at[0], e.y + 1 + b, e.at[1], emberPickup(this.ctx, e, e.at[0], e.y + 1 + b, e.at[1]) ? 0.7 : 0.9, EMBER, 0.9);
      G.add(e.at[0], e.y + 0.15, e.at[1], 2.5, EMBER, 0.35, true);
    }
    const M = this.met;
    if (M?.state === 'wait') {
      const w = M.who, b = 0.5 + 0.3 * Math.sin(t * 4);
      G.add(w.at[0], w.y + 2.4, w.at[1], 0.45, 0xffd38a, b);
      G.add(w.at[0], w.y + 0.15, w.at[1], 3.5, 0xffb347, 0.22, true);
    } else if (M?.state === 'lead') G.add(M.who.at[0], M.who.y + 0.15, M.who.at[1], 3, 0xff8a3a, 0.25, true);
    if (this.long && this.short) {
      const me = this.here, onLong = this.way === 'long';
      this.flies(this.long, onLong ? this.s0 : this.long.project(me).s, this.night.flies, 1, onLong ? 1 : 0.5, onLong ? 42 : 30);
      this.flies(this.short, onLong ? this.short.project(me).s : this.s0, BLUE, 2, onLong ? 0.7 : 0.8, onLong ? 30 : 36);
    } else this.flies(this.path, this.s0, this.night.flies, 3, 1, 42);
  }

  lose() { this.flame = 0.001; }

  goal(): Goal {
    if (!this.ready || this.i < 0 || this.lighting || (this.style !== 'rush' && (this.gust > 0 || this.warn > 0))) return { at: this.here, wait: true, beat: this.lighting ? 'lit' : this.ready ? 'gust' : undefined };
    const calm = this.style !== 'rush';
    const later = () => this.walk.legs.slice(this.i + 1).reduce((t, l) => t + (l.meet ? PRICE[l.meet.kind].worth : 0), 0);
    if (this.short && !this.lean) {
      const done = this.walk.legs.slice(0, this.i).reduce((a, l) => a + (l.len / PACE) * 1.2 + 8, 0);
      const cut = this.style === 'wise' ? cutsThrough({ flame: this.flame, burn: this.burn, short: this.short.length, n: this.night, behind: this.s.elapsed > done + 15, owing: this.good < this.walk.want && later() ? 0.25 : 0 }) : this.style !== 'stingy';
      this.lean = cut ? 'short' : 'long';
      this.way = this.lean; this.path = cut ? this.short : this.long; this.s0 = this.path!.project(this.here).s; this.card();
    }
    const M = this.met;
    if (M?.state === 'wait') {
      const at = M.m.kind === 'vigil' ? M.m.at : M.who.at;
      if (!this.plan && (M.called || this.path!.project(at).s - this.s0 < 12)) {
        const yes = this.style === 'greedy' ? this.can(M) : this.style === 'wise' && worthIt({ flame: this.flame, cost: M.cost, burn: this.burn, left: this.ahead + (M.m.kind === 'guide' ? -dist(this.here, at) * 0.5 : dist(this.here, at)), good: this.good, want: this.walk.want, later: later() });
        this.plan = yes ? 'help' : 'skip'; this.planFor = this.t;
      }
      if (this.plan === 'help') {
        if (this.t - this.planFor > 30 || !this.can(M)) this.plan = 'skip';
        else return { at, use: M.label, gap: 2.5, calm, beat: M.m.kind };
      }
    }
    return { at: this.leg.stop.g.at, use: this.last ? 'Light the great lantern' : 'Light the lantern', gap: 2, calm };
  }
}
