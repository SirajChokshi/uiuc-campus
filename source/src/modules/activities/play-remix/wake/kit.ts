import { alsoPast } from '../../peaceful-story/skip.ts';
import { friendly } from '../../peaceful-story/words.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import { stageOf } from '../../packs/story/beats.ts';
import { attempt } from '../../packs/story/hooks.ts';
import type { Person } from '../../packs/story/person.ts';
import { clamp } from '../../packs/story/rules.ts';
import type { Stage } from '../../packs/story/stage.ts';
import { notice, Tempers, Voice } from '../../play-patience/patience.ts';
import type { Person as Real, RealService } from '../../play-real/api.ts';
import type { Step } from '../../plan.ts';
import { BUMP_LINES, bumpCost, bumpFine, RATTLED, SAL_BUMPED } from './temper.ts';

export const COLORS = { gold: '#ffc531', again: '#7dffb0', prize: '#ff6fd8', cut: '#4fd8ff', good: '#5dffa0', warm: '#ffb020', alert: '#ff5148' };

export const across = (p: Path, s: number, side: number): XZ => { const q = p.sample(s); return [q.at[0] - q.dz * side, q.at[1] + q.dx * side]; };

export function arrows(fx: Markers, p: Path, from: number, to: number, color: string, t: number, alpha = 0.85, width = 3) {
  const pts: [number, number][] = [];
  for (let s = Math.max(0, from); s <= Math.min(p.length, to); s += 5) { const q = p.sample(s).at; pts.push([q[0], q[1]]); }
  if (pts.length > 1) fx.trail(pts, color, width, -t * 12, alpha);
}

export class Shout {
  private el: HTMLElement | null = null; private big!: HTMLElement; private small!: HTMLElement; private age = 9; private hold = 2.4;
  constructor(st: Stage) {
    const ui = st.ctx.ui;
    if (!ui || typeof document === 'undefined') return;
    const el = (this.el = document.createElement('div'));
    el.className = 'wake-shout';
    el.style.cssText = 'position:absolute;left:0;right:0;top:17%;text-align:center;pointer-events:none;opacity:0;font-family:var(--display,"GC Display","Arial Narrow",sans-serif);font-size:var(--hud-size,clamp(11px,1.3vmin + 4.5px,24px));text-shadow:0 2px 3px #000e,0 0 14px #000a';
    this.big = document.createElement('div'); this.small = document.createElement('div');
    this.big.style.cssText = 'font-weight:800;font-style:italic;font-size:2.4em;line-height:1;text-transform:uppercase';
    this.small.style.cssText = 'margin-top:.3em;font-weight:700;font-size:1.35em;line-height:1.1;color:#fff;letter-spacing:.04em';
    el.append(this.big, this.small); ui.prepend(el);
    st.s.cleanupStep(() => this.remove());
  }
  say(big: string, small: string, color: string, secs = 2.4) {
    this.age = 0; this.hold = secs;
    if (!this.el) return;
    this.big.textContent = friendly(big); this.small.textContent = friendly(small); this.big.style.color = color;
  }
  get fresh() { return this.age < this.hold - 0.6; }
  tick(dt: number) {
    const a = (this.age += dt);
    if (!this.el || a > this.hold + 0.2) return;
    const i = clamp(a / 0.18, 0, 1);
    this.el.style.opacity = (i * clamp((this.hold - a) / 0.4, 0, 1)).toFixed(2);
    this.el.style.transform = `scale(${(1.15 - 0.15 * i).toFixed(3)})`;
  }
  remove() { this.el?.remove(); this.el = null; }
}

export function around(step: Step, h: { enter?(st: Stage): void; before?(st: Stage, dt: number): void; tick?(st: Stage, dt: number): void; done?(st: Stage): void; draw?(st: Stage, fx: Markers): void; exit?(st: Stage): void }): Step {
  const sc = step.script;
  if (!sc) return step;
  const { enter, tick, draw, exit } = sc;
  alsoPast(step, { before: h.enter, after: h.done });
  sc.enter = (s) => { enter?.(s); h.enter?.(stageOf(s)); };
  sc.tick = (s, dt) => {
    const st = stageOf(s);
    h.before?.(st, dt);
    const done = tick?.(s, dt);
    if (done) h.done?.(st); else h.tick?.(st, dt);
    return done;
  };
  if (h.draw) sc.draw = (s, fx) => { draw?.(s, fx); h.draw!(stageOf(s), fx); };
  sc.exit = (s) => { h.exit?.(stageOf(s)); exit?.(s); };
  return step;
}

export const choose = <T>(list: readonly T[], rng: () => number): T => list[Math.floor(rng() * list.length) % list.length];

const spared = new WeakSet<object>();
const bumped = new WeakMap<object, { tempers: Tempers<string>; voice: Voice; said: number }>();
export function spare(st: Stage, p: Person | undefined) {
  const real = st.ctx.services.real, rig = p?.rig, who = (rig?.actor ?? rig?.body) as Parameters<RealService['person']>[0] | null | undefined;
  if (!real || !who) return;
  attempt(() => {
    const r = real.find(who) as Real | null;
    if (!r?.opts || spared.has(r)) return;
    spared.add(r);
    const was = r.opts.judge;
    real.person(who, { judge: (o) => {
      if (was?.(o)) return true;
      if (o.cause === 'punch') return false;
      if (!o.byPlayer || !p) return true;
      let b = bumped.get(st);
      if (!b) bumped.set(st, (b = { tempers: new Tempers<string>(), voice: new Voice(), said: -9 }));
      const now = st.s.elapsed, sal = st.get('sal'), name = p.who.name;
      const seen = sal && sal !== p && !sal.seat ? notice({ x: sal.at[0], z: sal.at[1] }, sal.yaw, o.at) : 0.5;
      const f = b.tempers.of(name).note(bumpCost(o), now, 0.7 + 0.3 * seen, RATTLED);
      st.s.bonus = Math.max(0, st.s.bonus - bumpFine(f));
      if (now - b.said > 3) { b.said = now; p.bark(b.voice.say((name === 'Sal' ? SAL_BUMPED : BUMP_LINES)[f.mood])); }
      return true;
    } });
  });
}
