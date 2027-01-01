
import type { Ear } from '../action/model.ts';
import { Biquad, TAU, clamp, crossfadeLoop, lerp, mulberry, rmsOf, smoothstep } from '../dsp.ts';
import type { SoundDef } from '../catalog.ts';
import type { Mixer, Voice } from '../mixer.ts';

const RATE = 12000, LEN = 1;
export const ORDER_HZ = 400, HUM_HZ = 80;
export const ORDERS = [110, 55, 27.5, 14];
export const LEVEL = 0.03;

const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));

export const heardAt = (hz: number) => smoothstep(180, 400, hz) * (1 - smoothstep(700, 1500, hz));

function norm(x: Float32Array) { const k = 0.25 / (rmsOf(x) || 1); for (let i = 0; i < x.length; i++) x[i] *= k; return x; }

export function orderLoop() {
  const n = RATE * LEN, pad = RATE / 5, r = mulberry(11, 'motor'), a = new Biquad('bp', ORDER_HZ, 6, RATE), b = new Biquad('bp', ORDER_HZ, 6, RATE);
  const air = new Float32Array(n + pad);
  for (let i = 0; i < air.length; i++) air[i] = b.run(a.run(r() * 2 - 1));
  const x = norm(crossfadeLoop(air, RATE, 0.2));
  for (let i = 0; i < n; i++) {
    const t = i / RATE, w = 0.5 * Math.sin(TAU * 2 * t) + 0.08 * Math.sin(TAU * 9 * t), ph = TAU * ORDER_HZ * t + w;
    const swell = 1 + 0.15 * Math.sin(TAU * 3 * t);
    x[i] = x[i] * 1.0 + swell * (0.26 * Math.sin(ph) + 0.06 * Math.sin(2 * ph + 1));
  }
  return norm(x);
}

export function humLoop() {
  const n = RATE * LEN, pad = RATE / 5, r = mulberry(12, 'hum'), a = new Biquad('lp', 220, 0.7, RATE), b = new Biquad('hp', 45, 0.7, RATE);
  const air = new Float32Array(n + pad);
  for (let i = 0; i < air.length; i++) air[i] = b.run(a.run(r() * 2 - 1));
  const x = norm(crossfadeLoop(air, RATE, 0.2));
  for (let i = 0; i < n; i++) {
    const ph = TAU * HUM_HZ * (i / RATE) + 0.4 * Math.sin((TAU * 3 * i) / RATE);
    x[i] = x[i] * 0.9 + 0.25 * Math.sin(ph) + 0.14 * Math.sin(2 * ph) + 0.06 * Math.sin(3 * ph);
  }
  return norm(x);
}

export class Effort {
  pull = 0;
  regen = 0;
  level = 0;
  tone = 600;
  private last = NaN; private accel = 0;

  step(dt: number, speed: number, gas: number, boost: boolean) {
    const v = Math.abs(speed) || 0, g = clamp(gas || 0);
    if (Number.isNaN(this.last)) { this.last = v; this.accel = g * 3; this.pull = g; }
    const dv = (v - this.last) / Math.max(dt, 1e-3); this.last = v;
    if (Math.abs(dv) < 60) this.accel = ease(this.accel, dv, 4, dt);
    const want = g * (boost ? 1.15 : lerp(0.6, 1, smoothstep(0, 3, this.accel)));
    this.pull = ease(this.pull, want, want > this.pull ? 14 : 7, dt);
    const back = g < 0.1 ? (0.35 + 0.65 * smoothstep(1, 7, -this.accel)) * smoothstep(1.5, 6, v) : 0;
    this.regen = ease(this.regen, back, 6, dt);
    const moving = smoothstep(0.3, 4, v), pace = lerp(0.7, 1, smoothstep(4, 25, v)) * lerp(1, 0.8, smoothstep(28, 45, v));
    this.level = moving * pace * (0.3 + 0.7 * this.pull + 0.3 * this.regen);
    this.tone = 800 + 1600 * clamp(this.pull) + 700 * this.regen;
  }
}

let loops: { order: Float32Array; hum: Float32Array } | null = null;
const made = new WeakMap<BaseAudioContext, { order: AudioBuffer; hum: AudioBuffer }>();
function buffers(ac: BaseAudioContext) {
  let b = made.get(ac);
  if (!b) {
    loops ??= { order: orderLoop(), hum: humLoop() };
    const one = (x: Float32Array) => { const o = ac.createBuffer(1, x.length, RATE); o.copyToChannel(x as Float32Array<ArrayBuffer>, 0); return o; };
    made.set(ac, (b = { order: one(loops.order), hum: one(loops.hum) }));
  }
  return b;
}

export class Motor {
  readonly effort = new Effort();
  private readonly orders: Voice[]; private readonly hum: Voice;

  constructor(m: Mixer, def: SoundDef) {
    const b = buffers(m.ac);
    const part = (buffer: AudioBuffer, cutoff?: number) => m.start(def, { buffer, gain: LEVEL * 4, authored: false }, { volume: 0, cutoff }, true);
    this.orders = ORDERS.map(() => part(b.order, 800));
    this.hum = part(b.hum);
  }

  private set(p: Voice, rate: number, g: number) { if (g > 0.002) p.setPitch(clamp(rate, 0.25, 4)); p.setVolume(g > 0.002 ? g : 0); }

  update(dt: number, speed: number, gas: number, fade: number, ear: Ear, boost: boolean) {
    const E = this.effort, v = Math.abs(speed) || 0;
    E.step(dt, v, gas, boost);
    const all = E.level * fade * lerp(1.05, 0.9, ear.far) * lerp(1, 0.85, ear.cabin), tone = E.tone * lerp(1, 0.6, ear.cabin);
    let sum = 0;
    for (const k of ORDERS) sum += heardAt(k * v) ** 2;
    const share = 1 / Math.sqrt(Math.max(1, sum));
    for (let i = 0; i < ORDERS.length; i++) {
      const hz = ORDERS[i] * v, lean = lerp(1, hz > 500 ? 1.3 : 0.7, E.regen), g = 0.9 * heardAt(hz) * share * lean * all;
      if (g > 0.002) this.orders[i].setCutoff(tone);
      this.set(this.orders[i], hz / ORDER_HZ, g);
    }
    this.set(this.hum, 0.7 + 0.9 * clamp(v / 40), 0.45 * all * (0.4 + 0.6 * clamp(E.pull)));
  }

  stop() { for (const p of this.orders) p.stop(0.2); this.hum.stop(0.2); }
}

export const motorFor = (m: Mixer, def: SoundDef, mine: boolean) => (mine && def.name === 'engine_car_electric' && !ownClip(m, def.name) && typeof m.ac?.createBuffer === 'function' ? new Motor(m, def) : null);

const ownClip = (m: Mixer, name: string) => !!m.clips?.has(name) && !(m.clips as unknown as { slots?: Map<string, { borrowed?: unknown }> }).slots?.get(name)?.borrowed;
