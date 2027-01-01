import type { Ctx } from '../../../core/types.ts';
import type { Built } from '../build.ts';
import { ease } from '../ewperf/inwalk-blend-pace.ts';
import { Kept, type Screen } from '../ewperf/inwalk-blend-screen.ts';
import { KeptApart, apart } from '../ewperf/inwalk-engine.ts';

export const DISSOLVE = 0.6, SETTLE = 1.2, RISE = 0.8;
const STEP = 1 / 20;
const STALE = 0.5, DEPTH = 4;
export const NEAR = 1.5;

interface Env {
  setIndoors?(on: boolean): void;
  addLamp?(at: { x: number; y: number; z: number }, color: number, power: number, range: number): () => void;
  dimLamp?(lamp: () => void, share: number): void;
  snap?: boolean; snapLamps?: boolean; inside?: boolean;
  lamps?: { cross?(s: number): void };
  room?: { sunLeak?: { value: number } };
  adapt?: { step(on: boolean, dt: number, snap: boolean): boolean };
}
type Lamp = Built['lamps'][number];

export class StairLight {
  readonly stats = { dissolves: 0, eased: 0 };
  private ctx: Ctx;
  private screen: Screen | null = null;
  private make: () => Screen;
  private broken = false;
  private inner: (() => void) | null = null;
  private run: (() => void) | null = null;
  private kept = -Infinity;
  private t = -1;
  private fresh = false;
  private last = 0;
  private passing = false;
  private hooked = false;
  private lamps = new Map<Lamp, () => void>();
  private of: object | null = null;
  private glow = 1;
  private adopted = false;
  private leak: { from: number; to: number; t: number; set: number } | null = null;

  constructor(ctx: Ctx, make?: () => Screen) {
    this.ctx = ctx;
    this.make = make ?? (() => (apart(ctx) ? new KeptApart(ctx.camera) : new Kept(ctx.renderer, ctx.camera)));
    ctx.events?.on('player:teleport', () => { this.t = -1; this.kept = -Infinity; this.leak = null; });
  }
  private get env() { return this.ctx.services.env as unknown as Env | undefined; }
  get lit() { return this.of; }
  get dissolving() { return this.t >= 0; }

  light(of: object, lamps: readonly Lamp[], at: { x: number; z: number }, most: number) {
    const env = this.env;
    if (!env?.addLamp) return;
    if (this.of === of && this.adopted) return;
    if (this.of !== of) this.dark();
    const fresh = !this.lamps.size;
    this.of = of;
    const list = lamps.length > most ? lamps.slice().sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z)).slice(0, most) : lamps;
    if (fresh) this.glow = env.dimLamp && !this.ctx.config.capture ? 0.02 : 1;
    for (const q of list) {
      if (this.lamps.has(q)) continue;
      const off = env.addLamp({ x: q.x, y: q.y, z: q.z }, q.color, q.power, q.range);
      if (this.glow < 1) env.dimLamp?.(off, this.glow);
      this.lamps.set(q, off);
    }
  }
  adopt(of: object, off: (() => void)[], light: () => void) {
    const from = off.length;
    light();
    this.dark();
    this.of = of;
    off.splice(from).forEach((o, i) => this.lamps.set({ i } as unknown as Lamp, o));
    this.adopted = true;
  }
  dark() {
    this.adopted = false;
    for (const off of this.lamps.values()) off();
    this.lamps.clear();
    this.of = null; this.glow = 1;
  }

  cross(): () => void {
    this.hook();
    const env = this.env, was = env?.room?.sunLeak?.value ?? 0;
    this.passing = true;
    return () => {
      this.passing = false;
      if (env?.room?.sunLeak) {
        const to = env.room.sunLeak.value;
        this.leak = Math.abs(to - was) > 0.01 ? { from: was, to, t: 0, set: was } : null;
        if (this.leak) env.room.sunLeak.value = was;
      }
      env?.lamps?.cross?.(SETTLE);
      this.stats.eased++;
      if (this.inner && this.ctx.time - this.kept <= STALE) { this.t = 0; this.fresh = true; this.last = this.ctx.time; this.stats.dissolves++; }
    };
  }

  private hook() {
    const env = this.env;
    if (this.hooked || !env?.setIndoors) return;
    this.hooked = true;
    const set = env.setIndoors.bind(env);
    env.setIndoors = (on) => {
      if (!this.passing) { set(on); return; }
      if (!on) return;
      const snap = env.snap, lamps = env.snapLamps;
      set(true);
      if (snap !== undefined) env.snap = snap;
      if (lamps !== undefined) env.snapLamps = lamps;
    };
  }

  update(dt: number, near: boolean) {
    const env = this.env;
    if (this.glow < 1) {
      this.glow = Math.min(1, this.glow + dt / RISE);
      for (const off of this.lamps.values()) env?.dimLamp?.(off, ease(this.glow));
    }
    const L = this.leak, leak = env?.room?.sunLeak;
    if (L && leak) {
      if (Math.abs(leak.value - L.set) > 1e-3 && leak.value <= 1) L.to = leak.value;
      L.t = Math.min(1, L.t + dt / SETTLE);
      leak.value = L.set = L.from + (L.to - L.from) * ease(L.t);
      if (L.t >= 1) this.leak = null;
    }
    if (near) this.arm();
    else if (this.t < 0 && !this.passing) this.rest();
  }

  private arm() {
    if (this.inner || this.broken || (!this.ctx.renderer && !apart(this.ctx))) return;
    try {
      if (!this.screen) { this.screen = this.make(); this.screen.warm(); }
    } catch (e) { this.fail(e); return; }
    const inner = (this.inner = this.ctx.render);
    const run = (this.run = () => {
      if (this.run !== run) { inner(); return; }
      let drew = false, failed = false;
      const draw = () => { drew = true; try { inner(); } catch (e) { failed = true; throw e; } };
      try { this.frame(draw); } catch (e) {
        if (failed) throw e;
        this.fail(e);
        if (!drew) inner();
      }
    });
    this.ctx.render = run;
  }

  private frame(draw: () => void) {
    const S = this.screen!, now = this.ctx.time;
    if (this.t >= 0) {
      if (this.fresh) this.fresh = false;
      else this.t += Math.min(Math.max(now - this.last, 0), STEP);
      this.last = now;
      draw();
      if (this.t < DISSOLVE && S.over(1 - ease(this.t / DISSOLVE), DEPTH) !== false) return;
      this.t = -1; this.kept = -Infinity;
      return;
    }
    if (this.passing && now - this.kept <= STALE) {
      draw();
      S.over(1, DEPTH);
      return;
    }
    this.kept = S.keep(draw) === false ? -Infinity : now;
  }

  private rest() {
    if (this.inner && this.ctx.render === this.run) this.ctx.render = this.inner;
    this.inner = this.run = null;
    this.t = -1; this.kept = -Infinity;
    this.screen?.free();
  }
  private fail(e: unknown) { console.warn('[interiors] walkable stair light', e); this.broken = true; this.rest(); }

  end() {
    this.dark();
    this.rest();
    this.passing = false;
    if (this.leak && this.env?.room?.sunLeak) this.env.room.sunLeak.value = this.leak.to;
    this.leak = null;
  }
}
