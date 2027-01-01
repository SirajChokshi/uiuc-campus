
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Part, Stage } from '../action/stage.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp, lerp, mulberry, smoothstep, type Rng } from '../dsp.ts';
import { bankOf, type EngineBank, type Loaded, type Slice } from '../engineaudio/bank.ts';
import { RANGES, tuneOf, type Family, type Range, type Tune } from '../engineaudio/classes.ts';
import type { Engines } from '../engines.ts';
import { SOUNDS, engineBaseRpm, type EngineSpec } from '../library.ts';
import type { Mixer, PlayOpts, Variant, Voice } from '../mixer.ts';
import type { Drive } from '../model.ts';
import { withSlice } from '../samples.ts';
import { fieldOf, outingOf, stillRacing, type Entrant, type Field, type Outing } from './field.ts';

export const STRETCH = [0.8, 1.25] as const;
const LEVEL = 0.1;
const GEARS = [0.2, 0.32, 0.45, 0.6, 0.78, 1.05];
const SWAP = 0.16;
const CUT = 0.2, BLIP = 0.22;
const SET = 0.75;

type Layer = { v: Voice; rpm: number };
interface Host { readonly drive: Drive; readonly layers: Layer[]; readonly dead: boolean }
const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));

const NERVE: Record<string, [number, number]> = { hothead: [0.5, 1], drifter: [0.75, 0.9], closer: [1.2, 0.7], steady: [1.5, 0.65] };

function cutOut(ac: BaseAudioContext, s: Slice, rpm: number): Variant {
  const sr = s.buffer.sampleRate, a = Math.round(s.from * sr), n = Math.max(1, Math.min(s.buffer.length - a, Math.round((s.to - s.from) * sr)));
  const buffer = ac.createBuffer(1, n, sr);
  withSlice(s.buffer, 0, a, n, (d) => buffer.copyToChannel(d, 0));
  return { buffer, gain: s.gain * LEVEL, rpm, authored: true };
}

export function spread<T extends { rpm: number }>(on: readonly T[]): T[] {
  const out = [on[0]];
  for (let i = 1; i < on.length; i++) {
    const last = out[out.length - 1].rpm, next = on[i + 1];
    if (on[i].rpm >= last * 1.15 || (next ? next.rpm > last * 1.3 : on[i].rpm > last * 1.08)) out.push(on[i]);
  }
  return out;
}

interface Kept { loops: Variant[] | null; ready: Promise<Variant[] | null> }
const kept = new WeakMap<EngineBank, Map<Family, Kept>>();
function loopsOf(m: Mixer, bank: EngineBank, f: Family): Kept {
  let all = kept.get(bank);
  if (!all) kept.set(bank, (all = new Map()));
  let k = all.get(f);
  if (!k) {
    const cut = (got: Loaded | null) => (got ? [cutOut(m.ac, got.idle, RANGES[f].idle), ...spread(got.on).map((s) => cutOut(m.ac, s, s.rpm))] : null);
    const now = bank.peek(f), made: Kept = { loops: cut(now), ready: Promise.resolve(null) };
    if (!now) made.ready = bank.load(f).then((got) => (made.loops = cut(got))).catch(() => null);
    all.set(f, (k = made));
  }
  return k;
}

export function presence(ahead: number, side: number, gain: number, pack: number) {
  const near = 1 - smoothstep(8, 35, Math.hypot(ahead, side));
  const beside = (1 - smoothstep(3, 10, Math.abs(ahead))) * (1 - smoothstep(4, 9, side));
  const hunt = ahead < 0 ? smoothstep(-0.5, 3, gain) * (1 - smoothstep(12, 45, -ahead)) : 0;
  const away = ahead > 0 ? smoothstep(12, 35, ahead) : 0;
  return (1 + Math.max(0.3 * beside, 0.4 * hunt) - 0.2 * away) / Math.sqrt(1 + 0.3 * Math.max(0, pack - 1) * near);
}

class Grid {
  readonly o: Outing; readonly f: Field;
  pack = 1; over = false;
  constructor(o: Outing, f: Field) { this.o = o; this.f = f; }
}
interface Seat { g: Grid; e: Entrant; i: number }
const seats = new WeakMap<Vehicle, Seat>();

export function rivalFor(m: Mixer, v: Vehicle, mine: boolean, def: SoundDef, e: EngineSpec, o: PlayOpts, host: Host) {
  if (mine || !e.cyl || e.cvt) return null;
  const seat = seats.get(v);
  return seat && !seat.g.over ? new Rival(m, v, seat, def, e, o, host) : null;
}

export class GridEngines implements Part {
  private readonly ctx: Stage['ctx']; private readonly m: Mixer; private readonly e: Engines;
  private g: Grid | null = null;
  private room = 0;

  constructor({ ctx, m, e }: Pick<Stage, 'ctx' | 'm' | 'e'>) { this.ctx = ctx; this.m = m; this.e = e; }

  update() {
    const o = outingOf(this.ctx.services.activities), f = fieldOf(o);
    if ((f ?? null) !== (this.g?.f ?? null)) { this.leave(); if (o && f && !f.spec?.bike) this.enter(o, f); }
    const g = this.g, me = g?.f.run?.ride?.position;
    if (!g || !me) return;
    g.pack = 0;
    for (const r of g.f.racers) if (stillRacing(r) && Math.hypot(r.v.position.x - me.x, r.v.position.z - me.z) < 25) g.pack++;
  }

  private enter(o: Outing, f: Field) {
    const g = (this.g = new Grid(o, f)), bank = bankOf(this.m);
    f.racers.forEach((e, i) => {
      if (!e?.v) return;
      seats.set(e.v, { g, e, i });
      const t = this.e.tracks.get(e.v);
      if (t?.engine && !t.engine.mine) { t.engine.stop(); t.engine = null; }
      const own = tuneOf(e.v.kind), tune = own && bank?.settle(own);
      if (bank && tune && typeof this.m.ac.createBuffer === 'function') loopsOf(this.m, bank, tune.family);
    });
    const need = Math.min(4, f.racers.length + 1);
    if (this.e.max < need) { this.room = this.e.max; this.e.max = need; }
    const chirp = SOUNDS.get('tire_chirp');
    if (chirp && this.m.hasClip('tire_chirp')) this.m.load(chirp, () => {}, false);
  }

  private leave() {
    if (!this.g) return;
    this.g.over = true;
    for (const e of this.g.f.racers) if (e?.v) seats.delete(e.v);
    this.g = null;
    if (this.room) { this.e.max = this.room; this.room = 0; }
  }
}
export const gridEngines = (s: Stage) => new GridEngines(s);

export class Rival {
  private readonly m: Mixer; private readonly v: Vehicle; private readonly seat: Seat; private readonly def: SoundDef;
  private readonly e: EngineSpec; private readonly o: PlayOpts; private readonly host: Host;
  private readonly tune: Tune | null; private readonly R: Range; private readonly rng: Rng; private readonly own: number;
  private readonly nerve: [number, number];
  private loops: Variant[] = []; private rpms: number[] = [];
  private at = -1; private blend = 1; private was = 0; private waited = 0; private asked = false; private fresh = true;
  private work = 0; private press = 0; private cut = 0; private blip = 0; private flare = 0; private pull = 0;
  private tap = 0; private rest: number; private staged = false; private near = 1;
  recorded = false;

  constructor(m: Mixer, v: Vehicle, seat: Seat, def: SoundDef, e: EngineSpec, o: PlayOpts, host: Host) {
    this.m = m; this.v = v; this.seat = seat; this.def = def; this.e = e; this.o = o; this.host = host;
    const t = tuneOf(def.name.slice(7)), bank = typeof m.ac?.createBuffer === 'function' ? bankOf(m) : null;
    this.tune = bank && t ? bank.settle(t) : null;
    this.R = (this.tune ?? t)?.range ?? RANGES.road_sedan;
    this.rng = mulberry(seat.i + 3, 'nfurn.rival');
    this.own = 1 + [0, -0.03, 0.03, -0.015, 0.015][seat.i % 5];
    const style = seat.e.who?.style ?? '';
    this.nerve = Object.hasOwn(NERVE, style) ? NERVE[style] : NERVE.steady;
    this.rest = 0.1 + (seat.i % 3) * 0.35 + this.rng() * 0.15;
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
    const L = this.host.layers;
    if (L[1]) { L[1].v.stop(0.1); L.length = 1; this.blend = 1; }
    this.loops = loops; this.recorded = recorded; this.at = -1;
    this.rpms = loops.map((c) => c.rpm ?? (c.authored ? this.e.idle * 1.6 : engineBaseRpm(this.e)));
  }

  private waiting(dt: number, left: number) {
    const [gap, hard] = this.nerve;
    if (left < SET) return 0.5 + 0.35 * hard;
    if (this.tap > 0) { this.tap -= dt; return hard; }
    if ((this.rest -= dt) <= 0 && left > SET + 0.3) { this.tap = 0.2 + this.rng() * 0.18; this.rest = gap * (0.7 + 0.6 * this.rng()); return hard; }
    return 0;
  }

  private rev(d: Drive, dt: number, speed: number, accel: number, throttle: number, at: V3) {
    const R = this.R, v = this.v, { g, e } = this.seat, first = this.fresh, live = !g.over && stillRacing(e);
    this.fresh = false;
    if (live && g.o.countdown > 0) {
      this.staged = true;
      const w = this.waiting(dt, g.o.countdown);
      this.work = ease(this.work, w, w > this.work ? 20 : 7, dt);
      const target = lerp(R.idle, lerp(R.easy, R.hard, 0.9), w);
      d.rpm = first ? R.idle : ease(d.rpm, target, target > d.rpm ? 10 : 4, dt);
      d.gear = 0; d.load = this.work; this.press = 1;
      return;
    }
    if (this.staged) {
      this.staged = false; this.flare = 1.3; this.work = 1; this.press = 1;
      const chirp = SOUNDS.get('tire_chirp');
      if (chirp && live) this.m.play(chirp, { at, volume: 0.4 + 0.25 * this.nerve[1], pitch: 0.92 + this.rng() * 0.16, delay: 0.05 + this.rng() * 0.15, range: 8, outside: true, force: true });
    }
    this.pull = first ? accel : ease(this.pull, clamp(accel, -15, 15), 4, dt);
    const told = !v.kinematic && typeof v.throttle === 'number';
    let want = told ? clamp(throttle) : clamp(0.6 + this.pull * 0.2) * smoothstep(0.2, 2, speed);
    if (live && speed > 4) want = this.pull < -2.5 ? Math.min(want, 0.1) : Math.max(want, lerp(0.5, 0.85, smoothstep(0, 3, this.pull)));
    if (this.flare > 0) want = 1;
    if (!live) want *= 0.5;
    this.work = first ? want : ease(this.work, want, want > this.work ? 9 : 4, dt);
    this.press = first ? want : ease(this.press, want, want > this.press ? 4 : 0.7, dt);
    this.flare = Math.max(0, this.flare - dt); this.cut = Math.max(0, this.cut - dt); this.blip = Math.max(0, this.blip - dt);
    d.shift -= dt;

    const top = clamp(v.topSpeed || 50, 30, 80) * (2 - this.own), last = GEARS.length - 1, end = (k: number) => GEARS[k] * top;
    if (first || d.gear > last || (d.gear < last && speed > end(d.gear) * 1.4) || (d.gear > 1 && speed < end(d.gear - 2) * 0.8)) {
      d.gear = 0; while (d.gear < last && speed > end(d.gear)) d.gear++;
    } else if (d.shift <= 0) {
      if (d.gear < last && speed > end(d.gear)) { d.gear++; d.shift = 0.5; this.cut = CUT; }
      else if (d.gear > 0 && speed < end(d.gear - 1) * 0.85) { d.gear--; d.shift = 0.4; if (live && this.pull < -2) this.blip = BLIP; }
    }
    const k = d.gear, hi = lerp(lerp(R.easy, R.hard, 0.6), lerp(R.hard, R.top, 0.5), smoothstep(0.2, 0.7, this.press));
    const from = k ? end(k - 1) * 0.85 : 0, f = clamp((speed - from) / (end(k) - from));
    let target = k ? lerp(hi * 0.74, hi, f) : lerp(R.idle, hi, f ** 0.6);
    if (!k) target = Math.max(target, lerp(R.idle, lerp(R.easy, R.hard, 0.7), this.flare > 0 ? 1 : smoothstep(0.3, 0.9, this.work) * smoothstep(0, 3, speed)));
    target = clamp(target * (1 + 0.08 * Math.sin((Math.PI * this.blip) / BLIP)), R.idle, R.top);
    d.rpm = first ? target : ease(d.rpm, target, this.cut > 0 || this.blip > 0 ? 18 : target > d.rpm ? 9 : 5, dt);
    d.load = Math.max(this.work * (1 - 0.7 * Math.sin((Math.PI * this.cut) / CUT)), this.blip > 0 ? 0.65 : 0);
  }

  private rate(rpm: number, i: number, dop: number) {
    const R = this.R;
    if (!this.recorded) {
      const k = this.rpms.length > 1 ? (rpm * this.e.idle) / R.idle / this.rpms[i] : 0.85 + 0.5 * clamp((rpm - R.idle) / (R.top - R.idle));
      return clamp(k * this.own, 0.72, 1.4) * dop;
    }
    const k = (rpm / this.rpms[i]) * this.own * this.tune!.pitch;
    return (i ? clamp(k, STRETCH[0], STRETCH[1]) : clamp(k, 0.95, 1.12)) * dop;
  }

  private choose(rpm: number) {
    const n = this.rpms.length;
    if (n === 1) return 0;
    let from = 0, x = (rpm * this.e.idle) / this.R.idle;
    if (this.recorded) {
      if (rpm < lerp(this.R.idle, this.rpms[1], this.at === 0 ? 0.6 : 0.45)) return 0;
      from = 1; x = rpm;
    }
    let best = from, gap = Infinity;
    for (let i = from; i < n; i++) { const d = Math.abs(Math.log(x / this.rpms[i])); if (d < gap) { gap = d; best = i; } }
    return this.at >= from && Math.abs(Math.log(x / this.rpms[this.at])) < gap + 0.05 ? this.at : best;
  }

  private level(d: Drive) {
    const R = this.R, u = clamp((d.rpm - R.roll) / (R.top - R.roll)), grid = this.staged ? 0.65 : 1;
    if (!this.recorded) return grid * (0.36 + 0.16 * u + 0.26 * d.load);
    return lerp(1, this.tune!.gain, 0.5) * (this.at ? grid * lerp(0.5, 0.64, u) * lerp(0.75, 1.4, d.load) : 0.4);
  }
  private tone(d: Drive) {
    const w = smoothstep(0, 0.9, d.load);
    if (this.recorded) { const T = this.tune!, shut = T.shut * 1.4; return this.at ? shut * (T.open / shut) ** w : 6000; }
    return this.loops[0].authored ? 1800 + 4000 * w : 700 + 1600 * w;
  }

  private place(dt: number) {
    const { g, e } = this.seat, me = g.f.run?.ride, v = this.v;
    let want = 1;
    if (me?.position && !g.over && stillRacing(e) && g.o.elapsed > 0) {
      const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), dx = v.position.x - me.position.x, dz = v.position.z - me.position.z;
      want = presence(dx * fx + dz * fz, Math.abs(dz * fx - dx * fz), (v.speed || 0) - (me.speed || 0), g.pack);
    }
    this.near = ease(this.near, want, 2.5, dt);
  }

  update(dt: number, speed: number, accel: number, throttle: number, fade: number, dop: number, at: V3) {
    const d = this.host.drive, L = this.host.layers;
    this.rev(d, dt, speed, accel, throttle, at);
    this.place(dt);
    if (!this.loops.length) { if ((this.waited += dt) > 1) this.standIn(); return; }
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
    v.setVolume(fade * this.level(d) * this.near * Math.sin(this.blend * 1.5708));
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
