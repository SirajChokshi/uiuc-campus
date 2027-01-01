import type { XZ } from '../../../../core/data.ts';
import type { SoundHandle } from '../../../audio/api.ts';
import { dist, type Path } from '../../graph.ts';
import { inHours } from '../../lore.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { HOSTS } from './people.ts';
import { brief, the, yearOf, type Fact, type Gazetteer, type Sight } from './gazetteer.ts';
import { Outing, outingPlan, type Beat, type Goal } from './outing.ts';
import type { Prop } from './props.ts';
import { chainStops, clamp, flameRate, legBurn, paceScore } from './rules.ts';

export const LANTERN_REWARD = kit.wage(160, 1.05);
const HOST = HOSTS.lantern.name;
const WARM = 0xffa94d;

export interface LanternStop { g: Sight; f?: Fact }
export const isDark = (h: number) => h >= 20.5 || h < 4;
export const lanternHome = (G: Gazetteer) => G.anchor(/Lincoln Hall/i, G.sites.spawn);

function stories(g: Sight): { list: Fact[]; pull: number } {
  const dusk = g.facts.filter((f) => f.hours && inHours(f.hours, 21)), other = g.facts.filter((f) => !f.hours);
  if (dusk.length) return { list: dusk, pull: 60 };
  if (other.length) return { list: other, pull: 45 };
  const y = g.building && yearOf(g.building);
  return y ? { list: [{ text: `${g.name} dates to ${y}.` }], pull: 0 } : { list: [], pull: -40 };
}

export function layWalk(G: Gazetteer, start: XZ, rng: () => number): LanternStop[] {
  let pool = G.sights.filter((g) => dist(g.at, start) < 330 && (stories(g).list.length || !G.lore?.all.length));
  if (pool.length < 6) pool = [...new Set([...pool, ...G.halls(start, 260)])];
  const graph = G.sites.graph('walk');
  let best: Sight[] = [], least = Infinity;
  for (let k = 0; k < 3; k++) {
    const run = chainStops(pool, start, 3, 75, 160, 300, rng, (g) => stories(g).pull + (g.site.grounds ? 10 : 0));
    let cost = (3 - run.length) * 1000, p = start;
    for (const g of run) { const d = dist(p, g.at), w = graph.route(p, g.at)?.length ?? d; cost += Math.max(d, w) * 0.5 + Math.max(0, w - 210) * 3 - stories(g).pull + rng() * 60; p = g.at; }
    if (cost < least) { least = cost; best = run; }
    if (!G.lore?.all.length) break;
  }
  return best.map((g) => { const o = stories(g).list; return { g, f: o[Math.floor(rng() * (o.length || 1))] }; });
}
export const canWalk = (G: Gazetteer, at: XZ) => G.sights.filter((g) => dist(g.at, at) < 330).length >= 6 || layWalk(G, at, rngFrom('lantern')).length === 3;

class WalkRun extends Outing {
  stops: LanternStop[]; i = -1; flame = 1; low = 1; path?: Path; s0 = 0;
  private hand: Prop; private posts: Prop[] = []; private lit: XZ[] = []; ready = false; private lighting = false;
  private gust = 0; private warn = 0; private nextGust = 14; private wind?: SoundHandle; private fading = false; private rng: () => number; private par: number;
  private off = 0; private x = 0; private z = 0; private burn = 0;

  constructor(s: Session, stops: LanternStop[], rng: () => number, par: number, again: boolean) {
    super(s); this.stops = stops; this.rng = rng; this.par = par;
    this.hand = this.props.make('hand', this.P.position, 0, WARM); this.hand.o.visible = false;
    const host = this.person(HOST, s.sites.nearby(this.here, 2.5, 4, this.P.yaw + 0.7), HOSTS.lantern.look);
    host.stand(this.here); host.gesture('wave');
    const env = this.ctx.services.env;
    this.ui.set({ eye: 'Lantern walk', title: 'Wait for dusk', body: '' });
    const go = () => {
      if (!s.live) return;
      this.ready = true; this.hand.o.visible = true;
      if (env) { const was = env.timeScale; if (was > 4) { env.timeScale = 4; s.cleanup(() => { if (env.timeScale === 4) env.timeScale = was; }); } }
      this.wind = this.ctx.services.audio?.loop('fire', { volume: 0.12 });
      this.music(0.2, 'explore');
      this.say(HOST, again ? 'Back under the stars? The fireflies know the way.' : 'Follow the fireflies from lantern to lantern. Your flame burns down as you go, faster if you sprint.');
    };
    if (env && !isDark(env.time)) {
      this.fading = true;
      void s.hud.fade(1, 0.8).then(() => { if (s.live) env.setTime(21.5); this.fading = false; void s.hud.fade(0, 1.2); go(); });
    } else go();
  }
  override close() { this.hand.o.visible = false; this.wind?.stop(); if (this.fading) void this.s.hud.fade(0, 0.3); }

  open(i: number) {
    this.i = i; this.lighting = false;
    const { g } = this.stops[i], last = i === this.stops.length - 1;
    this.path = this.route(this.here, g.at); this.s0 = 0; this.off = 0; this.burn = legBurn(this.path.length);
    this.posts.push(this.prop(last ? 'shrine' : 'post', g.at, kit.yawTo(g.at, g.site.center), WARM));
    this.ui.set({ eye: `Lantern ${i + 1} of ${this.stops.length}`, aside: '', title: last ? 'The great lantern' : 'Follow the fireflies', body: last ? `One last light waits by ${the(g.name)}.` : i ? 'Each lantern you light refills yours.' : 'Follow the drifting lights to the next lantern.' });
    this.use(last ? 'Light the great lantern' : 'Light the lantern', g.at, 4, () => !this.lighting, () => this.light(last));
  }
  private light(last: boolean) {
    const { g, f } = this.stops[this.i], p = this.posts[this.posts.length - 1];
    this.lighting = true; this.flame = 1; this.gust = this.warn = 0; this.nextGust = 10;
    this.emote('interact', 1);
    p.lamp!.emissiveIntensity = 6;
    this.lit.push(g.at);
    this.lamp(this.s.ground(g.at, 2), '#ffa94d', last ? 30 : 8, last ? 30 : 16);
    this.sound('wreck_ignite', 0.25, g.at, 1.6); this.sound('bell', 0.35, g.at, 1 + this.i * 0.12);
    if (f) { this.ui.set({ eye: `Lantern ${this.i + 1} lit`, title: g.name, body: f.text.length < 220 ? f.text : brief(f.text), note: '' }); this.say(HOST, brief(f.text), true); }
    else this.ui.set({ title: 'Lantern lit', body: `A warm glow settles by ${the(g.name)}.`, note: '' });
    this.ctx.services.fx?.burst('sparks', this.s.ground(g.at, 1.7), { count: 14, color: '#ffb35c' });
    if (last) this.settle(clamp(0.5 * clamp((this.low - 0.1) / 0.35) + 0.5 * paceScore(this.s.elapsed, this.par, this.par * 2) + 0.15), this.low > 0.4 ? 'Flame kept bright' : 'Every lantern lit');
    this.after(last ? 2.5 : 4.5, () => { this.done = true; });
  }
  override tick(dt: number) {
    if (!this.ready || !this.path) return;
    this.ui.gauges([['Flame', this.flame]]);
    if (this.lighting) return;
    const g = this.stops[this.i].g, v = this.speed;
    const pr = this.path.project(this.here, Math.max(0, this.s0 - 10), this.s0 + 60);
    this.s0 = Math.max(this.s0, pr.s); this.off = pr.d;
    if (this.d(g.at) > 35 || this.gust > 0 || this.warn > 0) {
      if (this.gust > 0) { if ((this.gust -= dt) <= 0) this.nextGust = 13 + this.rng() * 8; }
      else if (this.warn > 0) { if ((this.warn -= dt) <= 0) { this.gust = 2.4; this.sound('gust', 1.2, undefined, 0.85); this.ctx.services.fx?.burst('leaves', this.s.ground(this.here, 2), { count: 16, radius: 5, color: '#5f8f3a', dir: { x: 1, y: 0.2, z: 0.3 } }); } }
      else if ((this.nextGust -= dt) <= 0 && v > 1) { this.warn = 1.5; this.ui.jolt(); this.sound('gust', 1.3); this.ctx.input.rumble(0.3, 300); if (!this.told) { this.told = true; this.say(HOST, 'Hear that wind? Stop and shield your lantern until it passes.', true); } }
    }
    const rush = this.gait.rushing;
    this.flame = clamp(this.flame + flameRate(v, this.gust > 0, rush, this.burn) * dt);
    this.low = Math.min(this.low, this.flame);
    this.wind?.setVolume(0.05 + this.flame * 0.15);
    this.ui.set({ note: this.warn > 0 ? 'A gust is coming. Stand still!' : this.gust > 0 ? (v > 1 ? 'The wind is tearing at your flame!' : 'Shielding the flame…') : rush ? 'Rushing burns the flame faster.' : this.off > 25 ? 'You’ve lost the fireflies. Head back to the trail.' : this.flame < 0.3 ? 'Your flame is fading.' : '' });
    if (this.off > 30) { this.astray += dt; if (this.astray > 6) { this.path = this.route(this.here, g.at); this.s0 = 0; this.off = 0; this.astray = 0; } } else this.astray = 0;
    if (this.flame <= 0) this.s.fail('Your lantern went out');
  }
  private told = false; private astray = 0;

  override draw() {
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
    for (const l of this.lit) { const g = this.s.ground(l, 1.6); G.add(g.x, g.y, g.z, 2.4, WARM, 0.5); G.add(g.x, g.y - 1.45, g.z, 7, 0xff8a3a, 0.3, true); }
    if (!this.path || this.lighting) return;
    const goal = this.s.ground(this.stops[this.i].g.at, 1.7);
    G.add(goal.x, goal.y, goal.z, 1.0, 0xc8ff7a, 0.35 + 0.2 * Math.sin(t * 3));
    if (this.gust > 0) for (let k = 0; k < 10; k++) {
      const a = (t * 1.6 + k * 0.37) % 1, y = p.y + 0.9 + ((k * 0.61) % 1) * 0.5;
      G.add(this.x + a * 5, y + a * 0.6, this.z + a * 1.6 + Math.sin(k * 2.3) * 0.4, 0.07, WARM, (1 - a) * 0.9);
    }
    for (let m = Math.floor(this.s0 / 3) * 3; m < Math.min(this.path.length, this.s0 + 42); m += 3) {
      const c = this.path.sample(m), a = clamp((m - this.s0 + 2) / 4) * clamp((this.s0 + 42 - m) / 16), pulse = 0.55 + 0.45 * Math.sin(m * 0.35 - t * 4);
      for (let q = 0; q < 2; q++) {
        const ph = m * 1.7 + q * 3, side = Math.sin(ph + t * 0.9) * 1.3, at = this.s.ground([c.at[0] - c.dz * side, c.at[1] + c.dx * side], 0.8 + ((m * 7 + q * 3) % 10) / 8 + Math.sin(t * 1.5 + ph) * 0.25);
        G.add(at.x, at.y, at.z, 0.32, 0xc4ff6a, a * pulse);
      }
    }
  }
  lose() { this.flame = 0.001; }
  goal(): Goal {
    if (!this.ready || this.i < 0 || this.lighting || this.gust > 0 || this.warn > 0) return { at: this.here, wait: true, beat: this.lighting ? 'lit' : this.ready ? 'gust' : undefined };
    return { at: this.stops[this.i].g.at, use: this.i === this.stops.length - 1 ? 'Light the great lantern' : 'Light the lantern', gap: 2, calm: true };
  }
}

export function lanternPlan(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const stops = layWalk(G, start, rng);
  if (stops.length < 3) return null;
  let len = 0, p = start;
  for (const s of stops) { len += dist(p, s.g.at); p = s.g.at; }
  const par = (len * 1.3) / 3.6 + 30, seed = rng();
  const beats: Beat<WalkRun>[] = [{ text: 'Wait for nightfall', enter() {}, tick: (o) => o.ready },
    ...stops.map((s, i): Beat<WalkRun> => ({ text: i === stops.length - 1 ? 'Follow the fireflies to the great lantern' : 'Follow the fireflies to the next lantern', lore: s.f?.lore ? [s.f.lore] : undefined, enter(o) { o.s.step.progress = `${i}/${stops.length}`; o.open(i); } }))];
  const plan = outingPlan(start, LANTERN_REWARD, beats, (s) => new WalkRun(s, stops, rngFrom(`walk${seed}`), par, n > 0), { crowd: 0.4, traffic: 0.6 }, true);
  plan.finale = [HOST, 'Look at that glow. Thank you for lighting the way tonight.'];
  return plan;
}
