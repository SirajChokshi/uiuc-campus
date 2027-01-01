import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { loudnessOf } from '../adaptive/meter.ts';
import { Biquad, clamp, lerp, loopFilter, peakOf, smoothstep } from '../dsp.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import { Loop, type Clip, type Mixer, type Variant } from '../mixer.ts';
import { fault } from '../move-guard/fault.ts';
import { withChannel } from '../samples.ts';

type From = 'twin' | 'single' | 'air';
interface Horn {
  parts: [From, number, number][];
  low: number; high: number;
  lufs: number;
  rise: number; fall: number; sag: number;
  echo: number;
}
const horn = (parts: Horn['parts'], low: number, high: number, lufs: number, o: Partial<Horn> = {}): Horn => ({ parts, low, high, lufs, rise: 0.015, fall: 0.07, sag: 0.02, echo: 0.12, ...o });

const PLAIN = horn([['twin', 1, 1]], 250, 7000, -17);
const HORNS: Partial<Record<VehicleKind, Horn>> = {
  hatchback: horn([['single', 1.08, 1], ['twin', 1.15, 0.5]], 420, 5000, -18.5, { rise: 0.01, fall: 0.05, echo: 0.08 }),
  taxi: horn([['twin', 1.06, 1], ['single', 1.0, 0.35]], 300, 6000, -17),
  sports: horn([['twin', 1.12, 1], ['single', 1.04, 0.6]], 360, 6500, -17, { rise: 0.008, fall: 0.06 }),
  suv: horn([['twin', 0.88, 1]], 200, 5000, -16.5, { rise: 0.02, fall: 0.09 }),
  pickup: horn([['twin', 0.8, 1], ['single', 0.8, 0.4]], 180, 4500, -16.5, { rise: 0.025, fall: 0.1, sag: 0.03 }),
  van: horn([['single', 0.84, 1], ['twin', 0.84, 0.6]], 200, 3500, -17, { rise: 0.025, fall: 0.1 }),
  truck: horn([['air', 0.7, 1]], 100, 4000, -16, { rise: 0.07, fall: 0.22, sag: 0.07, echo: 0.22 }),
  bus: horn([['air', 0.85, 0.7], ['twin', 0.72, 0.6]], 130, 4000, -16.5, { rise: 0.04, fall: 0.14, sag: 0.04, echo: 0.16 }),
};
export const hornFor = (kind: VehicleKind) => HORNS[kind] ?? PLAIN;

const SOURCE: Record<From, string> = { twin: 'horn_hold', single: 'horn', air: 'train_horn' };

export function steady(x: Float32Array, rate: number) {
  const w = Math.round(rate * 0.05), env: number[] = [];
  for (let i = 0; i + w <= x.length; i += w) { let e = 0; for (let j = i; j < i + w; j++) e += x[j] * x[j]; env.push(e); }
  const top = Math.max(0, ...env);
  let best = 0, at = 0, run = 0;
  env.forEach((e, i) => { run = top > 0 && e > top * 0.4 ? run + 1 : 0; if (run > best) { best = run; at = i - run + 1; } });
  const trim = best > 8 ? 1 : 0;
  return { from: (at + trim) * w, len: (best - 2 * trim) * w };
}

export interface Note { x: Float32Array; rate: number }

function looped({ x, rate: r }: Note, speed: number, rate: number, len: number) {
  const step = (speed * r) / rate, have = Math.floor((x.length - 2) / step), y = new Float32Array(have);
  let e = 0;
  for (let i = 0; i < have; i++) { const p = i * step, k = p | 0; y[i] = x[k] + (x[k + 1] - x[k]) * (p - k); e += y[i] * y[i]; }
  const g = 1 / Math.sqrt(e / have || 1);
  const hop = Math.round(rate * 0.05), lv: number[] = [];
  for (let i = 0; i < have; i += hop) { let q = 0; const z = Math.min(have, i + hop); for (let j = i; j < z; j++) q += y[j] * y[j]; lv.push(clamp(1 / (Math.sqrt(q / (z - i)) * g || 1), 0.6, 1.6)); }
  for (let i = 0; i < have; i++) { const u = Math.max(0, i / hop - 0.5), k = u | 0; y[i] *= g * lerp(lv[k], lv[Math.min(k + 1, lv.length - 1)], u - k); }
  const seam = Math.min(Math.round(rate * 0.08), have >> 2), look = Math.min(Math.round(rate * 0.03), have >> 3);
  let n = have - seam, best = -Infinity;
  const span = look;
  for (let d = 0; d < look; d += 2) {
    let c = 0;
    for (let i = 0; i < span; i += 4) c += y[i] * y[have - seam - d + i];
    if (c > best) { best = c; n = have - seam - d; }
  }
  const one = new Float32Array(n);
  for (let i = 0; i < n; i++) one[i] = i < seam ? lerp(y[n + i], y[i], i / seam) : y[i];
  const times = Math.max(1, Math.round(len / n)), out = new Float32Array(len);
  for (let i = 0; i < len; i++) { const p = ((i * times * n) / len) % n, k = p | 0; out[i] = lerp(one[k], one[(k + 1) % n], p - k); }
  return out;
}

export function renderHorn(H: Horn, notes: Record<From, Note>): Note {
  const [f0, s0] = H.parts[0], rate = notes[f0].rate, have = (notes[f0].x.length * rate) / (notes[f0].rate * s0) - rate * 0.1;
  const len = Math.round(have * Math.max(1, Math.round((rate * 1.2) / have))), loop = new Float32Array(len);
  for (const [f, speed, gain] of H.parts) { const y = looped(notes[f], speed, rate, len); for (let i = 0; i < len; i++) loop[i] += y[i] * gain; }
  loopFilter(loop, rate, 'hp', H.low); loopFilter(loop, rate, 'lp', H.high);
  const l = loudnessOf([loop], rate).integrated, g = Math.min(10 ** ((H.lufs - l) / 20), 0.9 / (peakOf(loop) || 1));
  for (let i = 0; i < len; i++) loop[i] *= g;
  return { x: loop, rate };
}

export function renderTail(H: Horn, { x, rate }: Note): Note {
  const n = Math.round((H.fall + 0.45) * rate), out = new Float32Array(n), body = new Float32Array(n), wall = new Biquad('lp', 1800, 0.6, rate);
  for (let i = 0, p = 0; i < H.fall * rate; i++) {
    const u = clamp(i / rate / H.fall);
    p = (p + 1 - H.sag * 1.5 * u) % x.length;
    const k = p | 0;
    body[i] = (x[k] + (x[(k + 1) % x.length] - x[k]) * (p - k)) * (1 - u) ** 1.5;
  }
  const taps = [0.09, 0.17, 0.28].map((t) => Math.round(t * rate)), last = Math.round(H.fall * rate);
  for (let i = 0; i < last; i++) {
    const wet = wall.run(body[i]) * H.echo;
    out[i] += body[i];
    for (let j = 0; j < 3; j++) if (i + taps[j] < n) out[i + taps[j]] += wet / (j + 1);
  }
  const end = Math.round(0.1 * rate);
  for (let i = 0; i < end; i++) out[n - 1 - i] *= i / end;
  for (let i = 0, a = Math.round(0.01 * rate); i < a; i++) out[i] *= smoothstep(0, a, i);
  return { x: out, rate };
}

interface Made { loop: Variant; tail: Variant }
const kept = new WeakMap<Mixer, Map<Horn, Made | null>>();

function noteOf(m: Mixer, f: From): Note | null {
  const def = SOUNDS.get(SOURCE[f]), list = def && m.clips?.has(def.name) ? m.clips.get(def) : null;
  let best: Note | null = null;
  for (const c of (list ?? []) as Clip[]) {
    const rate = c.buffer.sampleRate;
    const x = withChannel(c.buffer, 0, (d) => { const s = steady(d, rate); return d.slice(s.from, s.from + Math.min(s.len, Math.round(rate * 1.3))); });
    if (x.length > rate * 0.3 && (!best || x.length > best.x.length)) best = { x, rate };
  }
  return best;
}

function made(m: Mixer, H: Horn): Made | null {
  let all = kept.get(m);
  if (!all) kept.set(m, (all = new Map()));
  const had = all.get(H);
  if (had !== undefined) return had;
  try { const r = make(m, H); if (r) all.set(H, r); return r; } catch (e) { all.set(H, null); fault(m, e); return null; }
}

function make(m: Mixer, H: Horn): Made | null {
  const notes = {} as Record<From, Note>;
  for (const [f] of H.parts) { const n = noteOf(m, f); if (!n) return null; notes[f] = n; }
  const v = ({ x, rate }: Note): Variant => { const buffer = m.ac.createBuffer(1, x.length, rate); buffer.copyToChannel(x as Float32Array<ArrayBuffer>, 0); return { buffer, gain: 1, authored: true }; };
  const loop = renderHorn(H, notes);
  return { loop: v(loop), tail: v(renderTail(H, loop)) };
}

class Held extends Loop {
  private mx: Mixer; private H: Horn; private M: Made;
  constructor(m: Mixer, def: SoundDef, H: Horn, M: Made, pitch: number) {
    super(m, def, { pitch, volume: 1 });
    this.mx = m; this.H = H; this.M = M;
    const v = (this.voice = m.start(def, M.loop, { pitch, volume: 1 }, true)), t = m.ac.currentTime;
    if (H.rise > 0.04) { v.out.gain.cancelScheduledValues(t); v.out.gain.setValueAtTime(0, t); v.out.gain.linearRampToValueAtTime(1, t + H.rise); }
    v.src.playbackRate.setValueAtTime(pitch * (1 - H.sag), t); v.src.playbackRate.linearRampToValueAtTime(pitch, t + H.rise * 1.5);
  }
  override sync() {}
  override stop(fade = 0.06) {
    if (this.stopped) return;
    super.stop(Math.min(fade, 0.04));
    this.mx.start(this.def, this.M.tail, { pitch: this.pitch, volume: 1 });
  }
}

export function readyHorn(m: Mixer, v: Vehicle | null | undefined) {
  const clips = m.clips;
  if (!v || !clips || typeof m.ac?.createBuffer !== 'function') return;
  const H = hornFor(v.kind), make = () => { setTimeout(() => { made(m, H); }, 500); };
  for (const [f] of H.parts) { const d = SOUNDS.get(SOURCE[f]); if (d && clips.has(d.name) && !clips.get(d, make)) return; }
  make();
}

export function holdHorn(m: Mixer, v: Vehicle, name: string, pitch: number): Loop {
  const def = SOUNDS.get(name)!, H = hornFor(v.kind);
  const M = typeof m.ac?.createBuffer === 'function' ? made(m, H) : null;
  return M ? new Held(m, def, H, M, 0.98 + ((((v.id * 7919) % 5) + 5) % 5) * 0.01) : m.loop(def, { pitch, volume: 0.8 });
}
