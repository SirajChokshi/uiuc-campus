
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { bankOf, type EngineBank, type Loaded, type Slice } from '../engineaudio/bank.ts';
import { RANGES, tuneOf, type Family, type Range, type Tune } from '../engineaudio/classes.ts';
import { engineBaseRpm, type EngineSpec } from '../library.ts';
import type { Mixer, PlayOpts, Variant, Voice } from '../mixer.ts';
import type { Drive } from '../model.ts';
import { withSlice } from '../samples.ts';

export const NEAR = [0.8, 1.25] as const;
const WIDE = [0.72, 1.4] as const;
const LEVEL = 0.155;
const SPAN = [6, 10, 15, 21, 28, 40];
const SWAP = 0.3;
const PATIENCE = 1.5;

type Layer = { v: Voice; rpm: number };
interface Host { readonly drive: Drive; readonly layers: Layer[]; readonly dead: boolean }
const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));

export function pressOf(accel: number, speed: number) {
  const hold = 0.22 + 0.15 * clamp(speed / 30);
  return clamp(hold + accel * 0.3) * smoothstep(0.1, 1.2, speed + Math.max(0, accel));
}

export function bandFor(rpms: readonly number[], rpm: number, now: number, from = 0) {
  let best = from, gap = Infinity;
  for (let i = from; i < rpms.length; i++) { const d = Math.abs(Math.log(rpm / rpms[i])); if (d < gap) { gap = d; best = i; } }
  return now >= from && now < rpms.length && Math.abs(Math.log(rpm / rpms[now])) < gap + 0.05 ? now : best;
}

export function pick<T extends { rpm: number }>(on: readonly T[], R: Range): T[] {
  const out = [on[0]];
  for (let i = 1; i < on.length && out[out.length - 1].rpm < R.hard * 0.95; i++) {
    const last = out[out.length - 1].rpm, next = on[i + 1];
    if (on[i].rpm >= last * 1.16 || !next || next.rpm > last * 1.3) out.push(on[i]);
  }
  return out;
}

function cutOut(ac: BaseAudioContext, s: Slice, rpm: number): Variant {
  const sr = s.buffer.sampleRate, a = Math.round(s.from * sr), n = Math.max(1, Math.min(s.buffer.length - a, Math.round((s.to - s.from) * sr)));
  const buffer = ac.createBuffer(1, n, sr);
  withSlice(s.buffer, 0, a, n, (d) => buffer.copyToChannel(d, 0));
  return { buffer, gain: s.gain * LEVEL, rpm, authored: true };
}

interface Kept { loops: Variant[] | null; ready: Promise<Variant[] | null> }
const kept = new WeakMap<EngineBank, Map<Family, Kept>>();

function loopsOf(m: Mixer, bank: EngineBank, f: Family): Kept {
  let all = kept.get(bank);
  if (!all) kept.set(bank, (all = new Map()));
  let k = all.get(f);
  if (!k) {
    const cut = (got: Loaded | null) => (got ? [cutOut(m.ac, got.idle, RANGES[f].idle), ...pick(got.on, RANGES[f]).map((s) => cutOut(m.ac, s, s.rpm))] : null);
    const now = bank.peek(f), made: Kept = { loops: cut(now), ready: Promise.resolve(null) };
    if (!now) made.ready = bank.load(f).then((got) => (made.loops = cut(got))).catch(() => null);
    all.set(f, (k = made));
  }
  return k;
}

export function passingFor(m: Mixer, v: Vehicle, mine: boolean, def: SoundDef, e: EngineSpec, o: PlayOpts, host: Host) {
  return mine || !e.cyl || e.cvt ? null : new Passing(m, v, def, e, o, host);
}

export class Passing {
  private readonly m: Mixer; private readonly def: SoundDef; private readonly e: EngineSpec; private readonly o: PlayOpts;
  private readonly host: Host; private readonly v: Vehicle;
  private readonly tune: Tune | null;
  private readonly own: number; private readonly reach: number;
  private readonly R: Range;
  private loops: Variant[] = []; private rpms: number[] = [];
  private at = -1; private blend = 1; private press = 0; private work = 0; private cut = 0;
  private waited = 0; private asked = false; private was = 0; private fresh = true;
  recorded = false;

  constructor(m: Mixer, v: Vehicle, def: SoundDef, e: EngineSpec, o: PlayOpts, host: Host) {
    this.m = m; this.v = v; this.def = def; this.e = e; this.o = o; this.host = host;
    const kind = def.name.slice(7), t = tuneOf(kind), bank = typeof m.ac?.createBuffer === 'function' ? bankOf(m) : null;
    this.tune = bank && t ? bank.settle(t) : null;
    this.R = (this.tune ?? t)?.range ?? RANGES.road_sedan;
    this.own = 1 + ((((v.id || 0) * 7) % 9) - 4) * 0.008;
    this.reach = e.clatter > 0.7 ? 0.8 : 1;
    if (!bank || !this.tune) { this.standIn(); return; }
    const k = loopsOf(m, bank, this.tune.family);
    if (k.loops) this.use(k.loops, true);
    else void k.ready.then((l) => { if (this.host.dead) return; if (l) this.use(l, true); else this.standIn(); });
  }

  private standIn() {
    if (this.asked) return;
    this.asked = true;
    this.m.loadLayers(this.def, (all) => { if (!this.host.dead && !this.recorded && all.length) this.use(all, false); });
  }

  private use(loops: Variant[], recorded: boolean) {
    const base = engineBaseRpm(this.e);
    const L = this.host.layers;
    if (L[1]) { L[1].v.stop(0.1); L.length = 1; this.blend = 1; }
    this.loops = loops; this.recorded = recorded;
    this.rpms = loops.map((c) => c.rpm ?? (c.authored ? this.e.idle * 1.6 : base));
    this.at = -1;
  }

  private rev(d: Drive, speed: number, accel: number, throttle: number, dt: number) {
    const R = this.R, v = this.v, first = this.fresh;
    this.fresh = false;
    const told = !v.kinematic && typeof v.throttle === 'number';
    let want = told ? clamp(throttle) : pressOf(accel, speed);
    if (v.siren && speed > 5) want = Math.max(want, 0.6);
    this.work = first ? want : ease(this.work, want, want > this.work ? 6 : 3, dt);
    this.press = first ? want : ease(this.press, want, want > this.press ? 3 : 1.8, dt);

    const hard = smoothstep(0.2, 0.9, this.press), hi = lerp(R.easy, R.hard, hard), scale = this.reach * lerp(1, 1.4, hard);
    const last = SPAN.length - 1;
    d.shift -= dt; this.cut = Math.max(0, this.cut - dt);
    if (first || d.gear > last) { d.gear = 0; while (d.gear < last && speed > SPAN[d.gear] * scale) d.gear++; }
    else if (d.shift <= 0) {
      if (d.gear < last && speed > SPAN[d.gear] * scale) { d.gear++; d.shift = 1; this.cut = 0.35; }
      else if (d.gear > 0 && speed < SPAN[d.gear - 1] * scale * 0.75) { d.gear--; d.shift = 1; }
    }
    const g = d.gear, end = SPAN[g] * scale, from = g ? SPAN[g - 1] * scale : 0;
    const f = clamp((speed - from) / (end - from));
    const on = g ? lerp(Math.max(R.roll, hi * 0.8), hi, f) : lerp(R.idle, hi, f ** 0.6);
    const off = g ? R.roll * lerp(1, 1.1, clamp(speed / 30)) : lerp(R.idle, R.roll, smoothstep(0.5, 5, speed));
    const stall = g ? 0 : lerp(R.idle, lerp(R.roll, R.easy, 0.5), smoothstep(0.1, 0.7, this.press));
    const target = clamp(Math.max(stall, lerp(off, Math.max(off, on), smoothstep(0.1, 0.6, this.press))), R.idle, R.top);
    d.rpm = first ? target : ease(d.rpm, target, this.cut > 0 ? 8 : target > d.rpm ? 5 : 3.5, dt);
    d.load = this.work * (this.cut > 0 ? 1 - 0.5 * Math.sin((Math.PI * this.cut) / 0.35) : 1);
  }

  private rate(rpm: number, i: number, dop: number) {
    if (!this.recorded) {
      const R = this.R;
      const heard = this.rpms.length > 1 ? rpm * (this.e.idle / R.idle) : this.rpms[0] * (0.85 + 0.4 * clamp((rpm - R.idle) / (R.hard - R.idle)));
      return clamp((heard / this.rpms[i]) * this.own, WIDE[0], WIDE[1]) * dop;
    }
    const k = (rpm / this.rpms[i]) * this.own * this.tune!.pitch;
    return (i ? clamp(k, NEAR[0], NEAR[1]) : clamp(k, 0.95, 1.12)) * dop;
  }

  private choose(rpm: number) {
    const n = this.rpms.length;
    if (n === 1) return 0;
    if (!this.recorded) return bandFor(this.rpms, rpm * (this.e.idle / this.R.idle), this.at);
    const low = this.rpms[1], edge = lerp(this.R.idle, low, this.at === 0 ? 0.65 : 0.5);
    if (rpm < edge) return 0;
    return bandFor(this.rpms, rpm, this.at, 1);
  }

  private level(d: Drive) {
    const R = this.R, u = clamp((d.rpm - R.roll * 0.9) / (R.hard - R.roll * 0.9));
    if (this.recorded) { const k = lerp(1, this.tune!.gain, 0.5); return k * (this.at ? lerp(0.47, 0.58, u) * lerp(0.85, 1.35, d.load) : 0.27); }
    return 0.42 + 0.18 * u + 0.3 * d.load;
  }

  private tone(d: Drive) {
    const w = smoothstep(0, 0.9, d.load);
    if (this.recorded) { const T = this.tune!; return this.at ? T.shut * 1.3 * (T.open / (T.shut * 1.3)) ** w : 6000; }
    return this.loops[0].authored ? 1500 + 3500 * w : 600 + 1400 * w;
  }

  update(dt: number, speed: number, accel: number, throttle: number, fade: number, dop: number, at: V3) {
    const d = this.host.drive, L = this.host.layers;
    this.rev(d, speed, accel, throttle, dt);
    if (!this.loops.length) { if ((this.waited += dt) > PATIENCE) this.standIn(); return; }
    if (this.blend >= 1) {
      const i = this.choose(d.rpm);
      if (i !== this.at) {
        const old = L[0];
        this.at = i;
        L[0] = { v: this.m.start(this.def, this.loops[i], { ...this.o, at, pitch: this.rate(d.rpm, i, dop), cutoff: this.tone(d) }, true), rpm: this.rpms[i] };
        if (old) { L[1] = old; this.was = old.v.volume / Math.max(fade, 0.05); this.blend = 0; }
      }
    }
    this.blend = Math.min(1, this.blend + dt / SWAP);
    const v = L[0].v;
    v.setVolume(fade * this.level(d) * Math.sin(this.blend * 1.5708));
    v.setPitch(this.rate(d.rpm, this.at, dop));
    v.setCutoff(this.tone(d));
    v.setPosition(at);
    const old = L[1];
    if (!old) return;
    if (this.blend >= 1) { old.v.stop(0.05); L.length = 1; return; }
    old.v.setVolume(fade * this.was * Math.cos(this.blend * 1.5708));
    old.v.setPosition(at);
  }
}
