
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { QUALITY } from '../../render/quality.ts';
import type { HeroLamp, HeroLevel, HeroSpec } from '../hero-spec.ts';

export const EASE = 1.5;
const MOST = 400;
const REACH = 40;
const EMBER = 0.002;

interface Lit { q: HeroLamp; off: () => void; k: number; on: boolean; }
interface Env { addLamp(at: V3, color?: string, intensity?: number, range?: number): () => void; dimLamp?(lamp: () => void, share: number): void }

const curve = (k: number) => k * k * (3 - 2 * k);
const ease = (k: number) => Math.max(EMBER, curve(k));
const uncurve = (s: number) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, s))) / 3);

export class LevelLamps {
  private env: Env; private spec: HeroSpec; private pool: number; private snaps: boolean;
  private lit = new Map<HeroLamp, Lit>();
  private waiting: HeroLamp[] = [];
  private level: HeroLevel | null = null;
  easing = false;
  keep: ((q: HeroLamp) => boolean) | null = null;

  constructor(ctx: Pick<Ctx, 'config' | 'services'>, spec: HeroSpec) {
    this.env = ctx.services.env; this.spec = spec; this.pool = (QUALITY[ctx.config.quality] ?? QUALITY.high).lamps; this.snaps = !!ctx.config.capture;
  }

  to(l: HeroLevel, at: V3, walked: boolean) {
    if (l === this.level) { if (this.keep) this.again(at); return; }
    const d = (q: HeroLamp) => Math.hypot(q.at.x - at.x, q.at.z - at.z);
    const want = this.spec.lamps.filter((q) => q.level === l.level && (!this.keep || this.keep(q))).sort((a, b) => d(a) - d(b)).slice(0, MOST);
    const soft = walked && this.level !== null && !this.snaps && !!this.env.dimLamp;
    this.level = l; this.waiting = [];
    const keep = new Set(want);
    if (!soft) {
      for (const o of this.lit.values()) if (keep.has(o.q)) { o.on = true; this.set(o, 1); } else this.drop(o);
      for (const q of want) if (!this.lit.has(q)) this.add(q, 1);
      this.easing = false;
      return;
    }
    const far = (q: HeroLamp) => Math.hypot(q.at.x - at.x, q.at.y - at.y - 1.6, q.at.z - at.z);
    const near = (q: HeroLamp) => far(q) <= REACH + q.range;
    const rank = (q: HeroLamp) => Math.max(0, far(q) - q.range * 0.5) + Math.abs(q.at.y - at.y - 1.6) * 3;
    const order = (a: HeroLamp, b: HeroLamp) => rank(a) - rank(b);
    const glow = (q: HeroLamp) => Math.log2(1 + Math.max(0, q.power) * 2.5) / (1 + (far(q) / Math.max(1, q.range)) ** 2);

    const coming = want.filter(near).sort(order).slice(0, this.pool);
    const going = [...this.lit.values()].filter((o) => !keep.has(o.q) && o.k > 0 && near(o.q) && (!this.keep || this.keep(o.q))).sort((a, b) => order(a.q, b.q));
    const room = Math.max(this.pool - coming.length, Math.ceil(this.pool / 2));
    const stay = new Set(going.slice(0, room));
    let lost = 0, held = 0;
    going.forEach((o, i) => {
      if (i >= this.pool) return;
      const g = glow(o.q) * curve(o.k);
      held += g; if (!stay.has(o)) lost += g;
    });
    for (const o of [...this.lit.values()]) {
      if (keep.has(o.q)) o.on = true;
      else if (stay.has(o)) o.on = false;      else this.drop(o);
    }
    const fresh = coming.filter((q) => !this.lit.has(q)), places = Math.max(0, this.pool - this.lit.size);
    const from = lost > 0 ? uncurve(lost / held) : 0;
    for (const q of fresh.slice(0, places)) this.add(q, from);
    for (const q of want.filter((q) => !this.lit.has(q)).sort(order)) {
      if (stay.size) this.waiting.push(q); else this.add(q, from);
    }
    this.easing = this.lit.size > 0 || this.waiting.length > 0;
  }

  again(at: V3) {
    const l = this.level, keep = this.keep;
    if (!l || !keep) return;
    for (const o of [...this.lit.values()]) if (!keep(o.q)) this.drop(o);
    this.waiting = this.waiting.filter(keep);
    const d = (q: HeroLamp) => Math.hypot(q.at.x - at.x, q.at.z - at.z);
    const want = this.spec.lamps.filter((q) => q.level === l.level && keep(q)).sort((a, b) => d(a) - d(b)).slice(0, MOST);
    for (const q of want) {
      const o = this.lit.get(q);
      if (o) o.on = true;
      else if (!this.waiting.includes(q)) this.add(q, 1);
    }
  }

  step(dt: number) {
    if (!this.easing) return;
    const by = Math.max(0, dt) / EASE;
    let more = false;
    for (const o of this.lit.values()) {
      if (o.on) { if (o.k < 1) { this.set(o, Math.min(1, o.k + by)); more ||= o.k < 1; } }
      else if (o.k - by <= 0) this.drop(o);
      else { this.set(o, o.k - by); more = true; }
    }
    if (this.waiting.length) {
      const busy = [...this.lit.values()].some((o) => !o.on);
      while (this.waiting.length && (!busy || this.lit.size < this.pool)) this.add(this.waiting.shift()!, 0);
      more = true;
    }
    this.easing = more;
  }

  clear() { for (const o of this.lit.values()) o.off(); this.lit.clear(); this.waiting = []; this.level = null; this.easing = false; }
  private add(q: HeroLamp, k: number) {
    const o: Lit = { q, off: this.env.addLamp(q.at, q.color, q.power, q.range), k: 1, on: true };
    this.lit.set(q, o);
    if (k < 1) this.set(o, k);
  }
  private set(o: Lit, k: number) { o.k = k; this.env.dimLamp?.(o.off, ease(k)); }
  private drop(o: Lit) { o.off(); this.lit.delete(o.q); }
}

const held = new WeakMap<object, LevelLamps>();

export function lightLevel(owner: object, ctx: Ctx, spec: HeroSpec, l: HeroLevel, at: V3, off: (() => void)[], walked: boolean, keep?: (q: HeroLamp) => boolean) {
  if (!spec.lamps.length || !ctx.services.env?.addLamp) return;
  let L = held.get(owner);
  if (!L) { const made = (L = new LevelLamps(ctx, spec)); held.set(owner, made); off.push(() => { made.clear(); held.delete(owner); }); }
  L.keep = keep ?? null;
  L.to(l, at, walked);
}
export const relight = (owner: object, _l: HeroLevel, at: V3) => held.get(owner)?.again(at);
export const easeLamps = (owner: object, dt: number) => held.get(owner)?.step(dt);
