import type { Ctx } from '../../../../core/types.ts';
import { isOpen, type Hours } from '../../hours.ts';
import { hashStr, mulberry } from '../../util.ts';

export const LIT = 1, DIM = 0.4;
export const FADE = 1;
export const STAGGER = 3.5 / 60;
const SLACK = 0.002;
const FAST = 600;

interface Front { id: string; index: number; hours: Hours; style: { seed: number } }
interface Sink { setState(i: number, on: number, vary?: number): void; state: { needsUpdate: boolean } }
interface Clock { time: number; timeScale?: number }

const wrap = (h: number) => ((h % 24) + 24) % 24;
const between = (a: number, b: number) => wrap(b - a + 12) - 12;

export function leadOf(id: string): [number, number] {
  const r = mulberry(hashStr(`lights:${id}`));
  return [r() * STAGGER, r() * STAGGER];
}

export function litHours(id: string, hours: Hours): Hours {
  const spans: Hours = [];
  for (const [a, b] of hours) {
    if (!(b > a)) continue;
    if (b - a >= 24) return [[0, 24]];
    const k = -24 * Math.floor(a / 24);
    for (const d of [k - 24, k, k + 24]) spans.push([a + d, b + d]);
  }
  spans.sort((p, q) => p[0] - q[0]);
  const joined: Hours = [];
  for (const [a, b] of spans) {
    const last = joined[joined.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else joined.push([a, b]);
  }
  if (joined.some(([a, b]) => b - a >= 24)) return [[0, 24]];
  const [open, close] = leadOf(id), out: Hours = [];
  joined.forEach(([a, b], i) => {
    if (a < 0 || a >= 24) return;
    const gap = joined[i - 1] ? a - joined[i - 1][1] : 24;
    out.push([a - Math.min(open, gap / 2), b - Math.min(close, (b - a) / 2)]);
  });
  return out;
}

export class HoursFade {
  private sink: Sink;
  private slot: Int32Array;
  private vary: Float64Array;
  private hours: Hours[];
  private goal: Uint8Array;
  private level: Float64Array;
  private shown: Int16Array;
  private moving = new Set<number>();
  private at: Float64Array;
  private who: Int32Array;
  private next = 0;
  private last = 0;
  private live = false;
  private cut = true;

  constructor(fronts: readonly Front[], sink: Sink, hour: number) {
    const n = fronts.length;
    this.sink = sink;
    this.slot = new Int32Array(n); this.vary = new Float64Array(n);
    this.goal = new Uint8Array(n); this.level = new Float64Array(n); this.shown = new Int16Array(n).fill(-1);
    this.hours = fronts.map((f) => litHours(f.id, f.hours));
    const switches: [number, number][] = [];
    fronts.forEach((f, i) => {
      this.slot[i] = f.index;
      this.vary[i] = 0.75 + ((f.style.seed % 100) / 100) * 0.25;
      for (const [a, b] of this.hours[i]) if (b - a < 24) switches.push([wrap(a), i], [wrap(b), i]);
    });
    switches.sort((p, q) => p[0] - q[0]);
    this.at = Float64Array.from(switches, (s) => s[0]);
    this.who = Int32Array.from(switches, (s) => s[1]);
    this.snap(wrap(hour));
    sink.state.needsUpdate = true;
  }

  static follow(ctx: Ctx, fronts: readonly Front[], sink: Sink) {
    const fade = new HoursFade(fronts, sink, ctx.services.env?.time ?? 12);
    if (!ctx.config.capture) {
      ctx.events.on('game:ready', () => fade.start());
      ctx.events.on('player:teleport', () => fade.jump());
    }
    return fade;
  }

  start() { this.live = true; }
  jump() { this.cut = true; }

  update(dt: number, env: Clock | undefined) {
    const hour = wrap(env?.time ?? 12), scale = Number.isFinite(env?.timeScale) ? env!.timeScale! : 0;
    const ran = between(this.last, hour), due = (dt * scale) / 3600;
    if (this.cut || !this.live || Math.abs(ran - due) > SLACK || Math.abs(scale) > FAST) {
      if (this.cut || hour !== this.last || this.moving.size) this.snap(hour);
      this.cut = false;
      return;
    }
    let dirty = false;
    if (ran > 0) this.advance(hour);
    else if (ran < 0) this.retarget(hour);
    this.last = hour;
    if (this.moving.size && dt > 0) {
      const step = dt / FADE;
      for (const i of this.moving) {
        const g = this.goal[i], v = g ? Math.min(1, this.level[i] + step) : Math.max(0, this.level[i] - step);
        this.level[i] = v;
        if (v === g) this.moving.delete(i);
        if (this.write(i)) dirty = true;
      }
    }
    if (dirty) this.sink.state.needsUpdate = true;
  }

  private advance(hour: number) {
    const n = this.at.length;
    if (!n) return;
    if (hour < this.last) {
      while (this.next < n) this.aim(this.who[this.next++], hour);
      this.next = 0;
    }
    while (this.next < n && this.at[this.next] <= hour) this.aim(this.who[this.next++], hour + 1e-9);
  }

  private retarget(hour: number) {
    for (let i = 0; i < this.hours.length; i++) this.aim(i, hour);
    this.seek(hour);
  }

  private aim(i: number, hour: number) {
    const g = isOpen(this.hours[i], hour) ? 1 : 0;
    this.goal[i] = g;
    if (this.level[i] !== g) this.moving.add(i); else this.moving.delete(i);
  }

  private seek(hour: number) {
    let k = 0;
    while (k < this.at.length && this.at[k] <= hour) k++;
    this.next = k;
  }

  private snap(hour: number) {
    let dirty = false;
    this.moving.clear();
    for (let i = 0; i < this.hours.length; i++) {
      this.level[i] = this.goal[i] = isOpen(this.hours[i], hour) ? 1 : 0;
      if (this.write(i)) dirty = true;
    }
    this.last = hour;
    this.seek(hour);
    if (dirty) this.sink.state.needsUpdate = true;
  }

  private write(i: number) {
    const v = this.level[i], on = v >= 1 ? LIT : v <= 0 ? DIM : DIM + (LIT - DIM) * v * v * (3 - 2 * v);
    const byte = Math.round(on * 255);
    if (byte === this.shown[i]) return false;
    this.shown[i] = byte;
    this.sink.setState(this.slot[i], on, this.vary[i]);
    return true;
  }
}
