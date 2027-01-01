import type { Vehicle } from '../../vehicles/api.ts';
import { loudnessOf } from '../adaptive/meter.ts';
import type { Part, Pending, Stage } from '../action/stage.ts';
import { Biquad, TAU, clamp, fadeEdges, lerp, smoothstep } from '../dsp.ts';
import { bankOf, type Loaded, type Slice } from '../engineaudio/bank.ts';
import type { Family, Tune } from '../engineaudio/classes.ts';
import { IDLE, LEVEL, idleShare, levelOf } from '../engineaudio/voice.ts';
import { SOUNDS } from '../library.ts';
import type { ClipSource, Voice } from '../mixer.ts';
import { fault } from '../move-guard/fault.ts';
import { withSlice } from '../samples.ts';

export interface Manner {
  crank: number; pace: number;
  flare: number; rise: number; fall: number;
  swell: number;
  die: number; shudder: number;
}
const MANNERS: Record<Family, Manner> = {
  road_sedan: { crank: 0.4, pace: 1, flare: 0.5, rise: 0.16, fall: 1, swell: 10, die: 0.75, shudder: 0.5 },
  road_sports: { crank: 0.32, pace: 0.92, flare: 0.65, rise: 0.14, fall: 1.3, swell: 12, die: 1, shudder: 0.7 },
  road_pickup: { crank: 0.5, pace: 0.86, flare: 0.55, rise: 0.2, fall: 1.15, swell: 10.5, die: 0.95, shudder: 0.8 },
  road_van: { crank: 0.55, pace: 0.82, flare: 0.48, rise: 0.22, fall: 1.1, swell: 9.5, die: 0.95, shudder: 0.8 },
  road_truck: { crank: 0.7, pace: 0.7, flare: 0.5, rise: 0.3, fall: 1.2, swell: 9.5, die: 1.25, shudder: 1 },
};
export function mannerOf(t: Tune): Manner {
  const M = MANNERS[t.family] ?? MANNERS.road_sedan, k = t.sport - (t.family === 'road_sports' ? 1 : 0.3);
  return { ...M, pace: M.pace * t.pitch, flare: clamp(M.flare + k * 0.25, 0.3, 0.8), swell: M.swell + k * 3 };
}
const peakOf = (t: Tune, low: number) => Math.max(low, t.range.idle + (t.range.top - t.range.idle) * mannerOf(t).flare);

export interface Take { x: Float32Array; rate: number; rpm: number }
export interface Source { idle: Take; on: Take[]; off: Take[]; cyl: number }
export interface Made { x: Float32Array; rate: number; handover: number }

const HANDOVER = 0.5;
const loud = (x: Float32Array, rate: number, whole = false) => { const l = loudnessOf([x], rate), v = whole ? l.integrated : l.momentary; return v > -100 ? 10 ** (v / 20) : 0; };
const amp = (db: number) => 10 ** (db / 20);
const leaving = (t: number, from: number) => Math.sqrt(1 - clamp((t - from) / HANDOVER) ** 2);

class Reader {
  private p: number; private t: Take;
  constructor(t: Take, at: number) { this.t = t; this.p = Math.floor(at * (t.x.length - 1)); }
  next(step: number) {
    const x = this.t.x, n = x.length;
    let p = this.p + step; if (p >= n) p -= n;
    this.p = p;
    const i = p | 0, a = x[i];
    return a + (x[i + 1 < n ? i + 1 : 0] - a) * (p - i);
  }
}

function crankInto(out: Float32Array, rate: number, S: Source, M: Manner, rec: Take | null, level: number, rand: () => number) {
  const n = Math.min(out.length, Math.round((M.crank + 0.08) * rate)), buf = new Float32Array(n), r = new Reader(S.idle, rand());
  const strokes = 7 * M.pace * (S.cyl >= 8 ? 1.4 : 1);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, sp = lerp(0.75, 1.05, smoothstep(0, M.crank, t));
    ph += (TAU * strokes * sp) / rate;
    const pulse = 0.5 + 0.5 * Math.sin(ph);
    buf[i] = r.next(0.55 * sp * (0.9 + 0.2 * pulse)) * (0.35 + 0.65 * pulse);
  }
  const own = (rec ? 0.5 : 1) / (loud(buf, rate, true) || 1);
  for (let i = 0; i < n; i++) buf[i] *= own;
  if (rec) {
    const span = Math.min(rec.x.length - 1, Math.round(0.46 * rec.rate)), step = (M.pace * rec.rate) / rate, seam = 0.06 * rec.rate;
    const mix = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += step) {
      if (p >= span) p -= span - seam;
      const k = p | 0, v = rec.x[k] + (rec.x[k + 1] - rec.x[k]) * (p - k);
      if (p > span - seam) { const w = (span - p) / seam, j = (p - (span - seam)) | 0; mix[i] = v * w + rec.x[j] * (1 - w); } else mix[i] = v;
    }
    const g = 1 / (loud(mix, rate, true) || 1);
    for (let i = 0; i < n; i++) buf[i] += mix[i] * g;
  }
  const g = level / (loud(buf, rate, true) || 1);
  for (let i = 0; i < n; i++) { const t = i / rate; out[i] += buf[i] * g * smoothstep(0, 0.04, t) * (1 - smoothstep(M.crank, M.crank + 0.08, t)); }
}

const nearest = <T extends { rpm: number }>(list: T[], rpm: number) => list.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a));

type Job<T> = Generator<void, T>;
function finish<T>(j: Job<T>): T { for (;;) { const r = j.next(); if (r.done) return r.value; } }

export const renderStart = (S: Source, t: Tune, rec: Take | null, rand: () => number) => finish(starting(S, t, rec, rand));
function* starting(S: Source, t: Tune, rec: Take | null, rand: () => number): Job<Made> {
  const M = mannerOf(t), R = t.range, rate = S.idle.rate;
  const settle = M.crank + M.rise + M.fall, n = Math.round((settle + HANDOVER) * rate), out = new Float32Array(n);
  const low = S.on[0], peak = peakOf(t, low.rpm), high = nearest(S.on, peak);
  const coast = S.off.length ? nearest(S.off, lerp(low.rpm, peak, 0.4)) : low;
  const idle = new Reader(S.idle, rand()), a = new Reader(high, rand()), b = new Reader(coast, rand());
  const first = Math.round(M.crank * rate), run = new Float32Array(Math.round((M.rise + M.fall) * rate)), wall = new Biquad('lp', t.open, 0.5, rate);
  let g = 0, ga = 0, gb = 0, gi = 0, ra = 1, rb = 1, ri = 1;
  for (let i = 0; i < run.length; i++) {
    if (i % 8192 === 8191) yield;
    if (i % 64 === 0) {
      const s = i / rate, up = smoothstep(0, M.rise, s), back = clamp((s - M.rise - 0.08) / (M.fall - 0.08));
      const rpm = lerp(R.idle, peak, up * (1 - smoothstep(0, 1, back))), load = up * (1 - smoothstep(0, 0.6, back));
      const rest = idleShare(rpm, R.idle, low.rpm), down = smoothstep(0.1, 0.6, back);
      g = Math.sqrt(1 - rest) * levelOf(R, rpm, load * 0.7); ga = Math.sqrt(1 - down); gb = Math.sqrt(down);
      gi = Math.sqrt(rest) * IDLE * smoothstep(0, 0.05, s);
      ra = clamp((rpm / high.rpm) * t.pitch, 0.6, 1.2); rb = clamp((rpm / coast.rpm) * t.pitch, 0.6, 1.25);
      ri = clamp((rpm / R.idle) * t.pitch, 0.95, 1.3) * lerp(0.6, 1, smoothstep(0, 0.12, s));
      wall.set('lp', t.shut * (t.open / t.shut) ** smoothstep(0, 0.9, load), 0.5, rate);
    }
    run[i] = wall.run(a.next(ra) * ga + b.next(rb) * gb) * g;
    out[first + i] = idle.next(ri) * gi;
  }
  for (let i = first + run.length; i < n; i++) out[i] = idle.next(t.pitch) * IDLE * leaving(i / rate, settle);
  const rest0 = loud(S.idle.x.subarray(0, rate * 1.5), rate, true) * IDLE, top = loud(run, rate);
  yield;
  const k = top > 0 ? (rest0 * amp(M.swell)) / top : 0;
  for (let i = 0; i < run.length; i++) out[first + i] += run[i] * k;
  yield;
  crankInto(out, rate, S, M, rec, rest0 * amp(3), rand);
  return { x: out, rate, handover: settle };
}

export function fitStart(S: Source, t: Tune, rec: Take): Made {
  const rate = rec.rate, x = rec.x.slice(), w = Math.round(rate * 0.1), env: number[] = [];
  for (let i = 0; i + w <= x.length; i += w) { let e = 0; for (let j = i; j < i + w; j++) e += x[j] * x[j]; env.push(e); }
  const best = Math.max(0, ...env);
  let at = env.indexOf(best); while (at < env.length && env[at] > best * 0.1) at++;
  const handover = clamp(at / 10 - 0.4, 0, Math.max(0, x.length / rate - HANDOVER));
  const g = (loud(S.idle.x.subarray(0, S.idle.rate * 1.5), S.idle.rate, true) * IDLE * amp(mannerOf(t).swell)) / (loud(x, rate) || 1);
  for (let i = 0; i < x.length; i++) x[i] *= g * leaving(i / rate, handover);
  return { x, rate, handover };
}

export function renderStop(S: Source, t: Tune, rand: () => number): Made {
  const M = mannerOf(t), rate = S.idle.rate, n = Math.round(M.die * rate), out = new Float32Array(n), r = new Reader(S.idle, rand());
  const wall = new Biquad('lp', 6000, 0.5, rate);
  let ph = 0, sp = 1, g = 0;
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0) {
      const u = i / n;
      sp = lerp(1, 0.4, u ** 0.8) * t.pitch;
      if (i % 256 === 0) wall.set('lp', lerp(6000, 500, u), 0.5, rate);
      ph += (32 * TAU * lerp(16, 5, u) * (S.cyl >= 8 ? 1.3 : 1)) / rate;
      g = IDLE * 1.7 * (1 - M.shudder * 0.35 * smoothstep(0.1, 0.5, u) * (1 + Math.sin(ph))) * smoothstep(0, 0.06, i / rate) * (1 - u);
    }
    out[i] = wall.run(r.next(sp)) * g;
  }
  fadeEdges(out, rate, 0.005, 0.03);
  return { x: out, rate, handover: 0 };
}

const take = (b: AudioBuffer, from: number, len: number, gain: number, rpm = 0): Take => {
  const rate = b.sampleRate, at = Math.round(from * rate), n = Math.max(2, Math.min(b.length - at, Math.round(len * rate)));
  return { rate, rpm, x: withSlice(b, 0, at, n, (d) => d.map((v) => v * gain)) };
};
const loop = (s: Slice) => take(s.buffer, s.from, Math.min(s.to - s.from, 2), s.gain, s.rpm);
const sourceOf = (f: Loaded, on: Slice[] = [], off: Slice[] = []): Source => ({ idle: loop(f.idle), on: on.map(loop), off: off.map(loop), cyl: f.cyl });

interface Ready { buffer: AudioBuffer; handover: number }

const START = /^engine_start(_sport|_heavy)?$/, STOP = /^engine_stop(_sport)?$/;

export const engineGain = (t: Tune, far: number, cabin: number) => 0.55 * LEVEL * t.gain * lerp(1.05, 0.9, far) * (1 - 0.1 * cabin);

export function ignition({ ctx, m, e, on }: Stage): Part | null {
  if (typeof m.ac?.createBuffer !== 'function') return null;
  let left: { v: Vehicle; tune: Tune } | null = null, going: { v: Vehicle; voice: Voice } | null = null;
  const crankDef = SOUNDS.get('engine_start')!;

  let coming: Vehicle | null = null;
  on('vehicle:enter', ({ vehicle, stolen }) => { left = null; coming = stolen ? null : vehicle ?? null; });
  on('vehicle:exit', ({ vehicle: v }) => {
    coming = null;
    const en = v && e.tracks.get(v)?.engine, d = en?.mine && en.rig?.recorded ? en.rig.drive : null;
    left = d ? { v, tune: d.tune } : null;
  });

  const kept = new WeakMap<Loaded, Map<Tune, { start?: Ready; stop?: Ready; job?: Job<Made>; failed?: boolean }>>();
  const ready = (made: Made): Ready => {
    const buffer = m.ac.createBuffer(1, made.x.length, made.rate);
    buffer.copyToChannel(made.x as Float32Array<ArrayBuffer>, 0);
    return { buffer, handover: made.handover };
  };
  const pair = (f: Loaded, t: Tune) => {
    let all = kept.get(f);
    if (!all) kept.set(f, (all = new Map()));
    let p = all.get(t);
    if (!p) all.set(t, (p = {}));
    return p;
  };
  const play = (q: Pending, r: Ready, t: Tune) => {
    const delay = clamp(q.o.delay ?? 0, 0, 10);
    m.ducking.event({ name: q.def.name, bus: 'sfx', dur: q.def.dur, level: 1 }, delay);
    return m.start(q.def, { buffer: r.buffer, gain: engineGain(t, e.ear.far, e.ear.cabin), authored: true }, { delay: delay || undefined });
  };

  function* makeStart(f: Loaded, t: Tune, under: ClipSource | null): Job<Made> {
    const own = f.by.get('start')?.[0];
    if (own) return fitStart(sourceOf(f), t, take(own.buffer, own.from, own.to - own.from, 1));
    const low = f.on[0].rpm, peak = peakOf(t, low);
    const S = sourceOf(f, [f.on[0], nearest(f.on, peak)], f.off.length ? [nearest(f.off, lerp(low, peak, 0.4))] : []);
    yield;
    const c = under?.has(crankDef.name) ? under.get(crankDef)?.[0] : null;
    return yield* starting(S, t, c ? take(c.buffer, 0, 0.5, 1) : null, m.rng);
  }
  const jobFor = (f: Loaded, t: Tune, under: ClipSource | null) => { const p = pair(f, t); return (p.job ??= makeStart(f, t, under)); };
  const advance = (p: { start?: Ready; job?: Job<Made>; failed?: boolean }, job: Job<Made>, all: boolean) => {
    try {
      const r = all ? { done: true, value: finish(job) } : job.next();
      if (r.done) { p.start = ready(r.value); p.job = undefined; }
    } catch (err) { p.job = undefined; p.failed = true; fault(m, err); }
    return p.start;
  };
  const prepare = (v: Vehicle) => {
    const en = e.tracks.get(v)?.engine, bank = bankOf(m);
    if (!bank || (en && (!en.rig?.drive || en.fade >= 1))) { coming = null; return; }
    if (!en?.mine || !en.rig?.recorded || !en.rig.drive) return;
    const t = en.rig.drive.tune, f = bank.peek(t.family);
    if (!f) return;
    const p = pair(f, t);
    if (p.start || p.failed || advance(p, jobFor(f, t, bank.under), false) || p.failed) coming = null;
  };
  const start = (q: Pending) => {
    const v = ctx.services.player?.vehicle, en = v && e.tracks.get(v)?.engine, bank = bankOf(m);
    if (!v || !bank || !en?.mine || !en.rig?.recorded || !en.rig.drive || en.fade > 0) return false;
    const t = en.rig.drive.tune, f = bank.peek(t.family);
    if (!f) return false;
    coming = null;
    const p = pair(f, t);
    if (p.failed) return false;
    const r = p.start ?? advance(p, jobFor(f, t, bank.under), true);
    if (!r) return false;
    going = { v, voice: play(q, r, t) };
    en.fade = -((q.o.delay ?? 0) + r.handover) * 2;
    return true;
  };
  const stop = (q: Pending) => {
    const L = left, f = L && bankOf(m)?.peek(L.tune.family);
    left = null;
    if (!L || !f) return false;
    play(q, (pair(f, L.tune).stop ??= ready(renderStop(sourceOf(f), L.tune, m.rng))), L.tune);
    return true;
  };

  return {
    update() {
      if (coming) prepare(coming);
      if (!going) return;
      const en = e.tracks.get(going.v)?.engine;
      if (!en || en.fade >= 1) { if (!en) going.voice.stop(0.15); going = null; return; }
      if ((en.rig?.drive?.foot ?? 0) > 0.3 || Math.abs(going.v.speed) > 1) {
        if (en.fade < 0 && m.ac.currentTime > going.voice.start + 0.3) { en.fade = 0.6; going.voice.stop(0.6); going = null; }
      }
    },
    settle(queue, held) {
      for (let i = queue.length - 1; i >= 0; i--) {
        const q = queue[i], n = q.def.name;
        if (q.o.at || !n.startsWith('engine_st')) continue;
        if (START.test(n) ? start(q) : STOP.test(n) && stop(q)) {
          queue.splice(i, 1);
          for (let j = held.length - 1; j >= 0; j--) if (held[j].fam === 'start') held.splice(j, 1);
        }
      }
      left = null;
    },
  };
}
