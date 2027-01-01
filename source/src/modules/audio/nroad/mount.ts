import type { Ctx } from '../../../core/types.ts';
import type { Ear } from '../action/model.ts';
import type { Part, Stage } from '../action/stage.ts';
import { carFxOf } from '../carfx/index.ts';
import { clamp, lerp, mulberry, smoothstep, type Rng } from '../dsp.ts';
import { isHeavy, isOpenAir, type Engines } from '../engines.ts';
import { SOUNDS } from '../library.ts';
import type { Loop, Mixer } from '../mixer.ts';

const amp = (db: number) => 10 ** (db / 20);

export interface Seat { hood: number; cabin: number;   tail: number }

export function seatOf(ear: Ear, out: Seat = { hood: 0, cabin: 0, tail: 0 }): Seat {
  out.hood = clamp(ear.hood ?? 0);
  out.cabin = (1 - out.hood) * smoothstep(0.4, 0.9, ear.cabin);
  out.tail = out.hood * smoothstep(-0.2, 0.5, ear.behind);
  return out;
}

export interface Tone { weight: number; body: number; edge: number; air: number; level: number }
export const BANDS = { weight: 120, body: 450, edge: 1500, air: 3200 };

export function toneOf(s: Seat, speed: number, out: Tone = { weight: 0, body: 0, edge: 0, air: 0, level: 0 }): Tone {
  const h = s.hood, c = s.cabin, fast = smoothstep(10, 32, speed);

  out.weight = h * lerp(3, 4.5, s.tail) + c * 3.5;
  out.body = h * -5 + c * 1;
  out.edge = h * lerp(3, 2, s.tail) * lerp(1, 0.6, fast) - c * 3.5;
  out.air = h * lerp(4, 2, fast) - c * 7;
  out.level = h * lerp(0.8, 1.6, fast) - c * 1.5;
  return out;
}

export const buffetOf = (s: Seat, speed: number) => s.hood * smoothstep(5, 36, speed) ** 0.9 * lerp(1, 0.75, s.tail);
export const boomOf = (s: Seat, speed: number) => s.cabin * smoothstep(2, 25, speed) * 0.5;
export const insideOf = (ear: Ear) => 1 - 0.6 * clamp(ear.hood ?? 0);

export function openSeal<T extends { amb: number; sfx: number }>(seal: T, ear: Ear | null): T {
  const h = clamp(ear?.hood ?? 0);
  return h ? { ...seal, amb: seal.amb * (1 - 0.45 * h), sfx: seal.sfx * (1 - 0.5 * h) } : seal;
}

export function trimOf(name: string, s: Seat) {
  if (name === 'carfx_roll_fast') return lerp(1, 0.4, s.hood);
  if (name === 'speed_wind') return lerp(1, 0.48, s.hood);
  if (name.startsWith('road_')) return lerp(1, 0.64, s.hood);
  return 1;
}

class Drift {
  v = 0; private to = 0; private t = 0;
  private rng: Rng; private every: number;
  constructor(rng: Rng, every: number) { this.rng = rng; this.every = every; }
  step(dt: number) {
    if ((this.t -= dt) <= 0) { this.t = this.every * (0.5 + this.rng()); this.to = this.rng() * 2 - 1; }
    return (this.v += (this.to - this.v) * (1 - Math.exp((-dt * 2.5) / this.every)));
  }
}

class Pair {
  private sides: { l: Loop; d: Drift; k: number }[] = [];
  private idle = 0;
  private make: (pan: number) => Loop | null; private rng: Rng; private every: number; private spread: number;
  constructor(make: (pan: number) => Loop | null, rng: Rng, every: number, spread: number) { this.make = make; this.rng = rng; this.every = every; this.spread = spread; }
  set(dt: number, level: number, rate: number, cut: number, sway: number) {
    if (level > 0.005) {
      this.idle = 0;
      if (!this.sides.length) for (const k of [-1, 1]) { const l = this.make(k * this.spread); if (l) this.sides.push({ l, d: new Drift(this.rng, this.every), k }); }
    } else if (this.sides.length && (this.idle += dt) > 1) return this.stop();
    for (const s of this.sides) {
      const d = s.d.step(dt);
      s.l.setVolume(level * (1 + sway * d));
      s.l.setPitch(rate * (1 + 0.03 * s.k));
      s.l.setCutoff(cut * (1 + sway * d));
    }
  }
  stop() { for (const s of this.sides) s.l.stop(0.2); this.sides = []; this.idle = 0; }
}

const FULL: Seat = { hood: 1, cabin: 0, tail: 0 };
const usable = (ac: BaseAudioContext | undefined) => !!ac && typeof ac.createGain === 'function' && typeof ac.createBiquadFilter === 'function';

export class Mount implements Part {
  readonly seat: Seat = { hood: 0, cabin: 0, tail: 0 };
  readonly tone: Tone = { weight: 0, body: 0, edge: 0, air: 0, level: 0 };
  private m: Mixer; private e: Engines; private ctx: Ctx;
  private bands: { k: keyof typeof BANDS; f: BiquadFilterNode }[] = [];
  private level: GainNode | null = null;
  private air: Pair; private hiss: Pair; private boom: Pair;
  private neutral = true;
  private trimmed = new WeakSet<Loop>();
  private live = new Set<Loop>();

  constructor(ctx: Ctx, m: Mixer, e: Engines) {
    this.ctx = ctx; this.m = m; this.e = e;
    const rng = mulberry(ctx.config?.seed ?? 1, 'nroad.mount');
    const own = (l: Loop | null) => { if (l) this.live.add(l); return l; };
    const plain = (name: string) => (pan: number) => own(m.loop(SOUNDS.get(name)!, { volume: 0, cutoff: 8000, pan, bus: 'sfx' }));
    const rush = (pan: number) => { const b = carFxOf(m)?.bank; return b?.ready('air_rush') ? own(b.loop('air_rush', { volume: 0, cutoff: 8000, pan })) : plain('speed_wind')(pan); };
    this.air = new Pair(rush, rng, 0.25, 0.85);
    this.hiss = new Pair(plain('speed_wind'), rng, 0.4, 0.6);
    this.boom = new Pair(plain('amb_cabin'), rng, 0.8, 0.5);
  }

  private build() {
    const ac = this.m.ac;
    this.bands = ([['weight', 'lowshelf', 0.7], ['body', 'peaking', 0.8], ['edge', 'peaking', 0.8], ['air', 'highshelf', 0.7]] as const).map(([k, type, q]) => {
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = Math.min(BANDS[k], ac.sampleRate * 0.45); f.Q.value = q; f.gain.value = 0;
      return { k, f };
    });
    this.level = ac.createGain();
    for (let i = 1; i < this.bands.length; i++) this.bands[i - 1].f.connect(this.bands[i].f);
    this.bands[this.bands.length - 1].f.connect(this.level);
    this.m.insert(this.bands[0].f, this.level);
  }

  update(dt: number) {
    const v = this.ctx.services.player?.vehicle, s = this.seat;
    if (v && !isOpenAir(v)) seatOf(this.e.ear, s); else s.hood = s.cabin = s.tail = 0;
    const on = s.hood > 0.01 || s.cabin > 0.01;
    if (!on && this.neutral) return;
    if (!this.level) this.build();
    if (!on) s.hood = s.cabin = s.tail = 0;
    this.neutral = !on;

    const speed = v ? Math.abs(v.speed) || 0 : 0, t = this.m.ac.currentTime, T = toneOf(s, speed, this.tone);
    for (const b of this.bands) b.f.gain.setTargetAtTime(T[b.k], t, 0.08);
    this.level!.gain.setTargetAtTime(amp(T.level), t, 0.08);
    this.trim();
    if (!on) { this.air.stop(); this.hiss.stop(); this.boom.stop(); this.live.clear(); return; }

    const deep = v && isHeavy(v.kind) ? 0.85 : 1, air = buffetOf(s, speed), u = clamp(speed / 45);
    this.air.set(dt, air * 0.4, (0.8 + u * 0.4) * deep, 3000 + 9000 * u, 0.5);
    this.hiss.set(dt, air * 0.24, (1.5 + u * 0.5) * deep, 12000, 0.5);
    this.boom.set(dt, boomOf(s, speed), (0.85 + clamp(speed / 30) * 0.25) * deep, 600, 0.15);
  }

  private trim() {
    for (const l of this.live) if (l.stopped) this.live.delete(l);
    for (const l of this.m.loops) {
      if (l.at || this.trimmed.has(l) || this.live.has(l)) continue;
      this.trimmed.add(l);
      const name = l.def.name;
      if (trimOf(name, FULL) === 1) continue;
      const set = l.setVolume.bind(l), asked = l.volume;
      l.setVolume = (vol) => set(vol * trimOf(name, this.seat));
      l.setVolume(asked);
    }
  }
}

export function mountView({ ctx, m, e }: Pick<Stage, 'ctx' | 'm' | 'e'>): Mount | null {
  return usable(m.ac) && typeof m.insert === 'function' ? new Mount(ctx, m, e) : null;
}
