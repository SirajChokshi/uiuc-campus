import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Ride } from '../action/cockpit.ts';
import { throughCabin } from '../action/model.ts';
import { clamp, lerp, mulberry, smoothstep, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Loop, Mixer } from '../mixer.ts';

export const CORE = 0.45;

export const flowOf = (speed: number) => smoothstep(10, 34, speed) * 0.4 + clamp((speed - 30) / 20) * 0.1;

export function airflow(yaw: number, speed: number, angle: number, wx: number, wz: number, out = { along: 0, across: 0 }) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
  out.along = speed - (wx * fx + wz * fz);
  out.across = -(wx * rx + wz * rz) + speed * Math.sin(clamp(angle, -1.2, 1.2));
  return out;
}

export class Gust {
  v = 0; private to = 0; private t = 0;
  private rng: Rng; private every: number;
  constructor(rng: Rng, every: number) { this.rng = rng; this.every = every; }
  step(dt: number, pace = 1) {
    if ((this.t -= dt * pace) <= 0) { this.t = this.every * (0.5 + this.rng()); this.to = this.rng() * 2 - 1; }
    return (this.v += (this.to - this.v) * (1 - Math.exp((-dt * pace * 2.2) / this.every)));
  }
}

interface Layer { src: AudioBufferSourceNode; rate: number }
interface Side { k: number; cut: BiquadFilterNode; g: GainNode; layers: Layer[]; nodes: AudioNode[]; sway: Gust; flutter: Gust }

const usable = (ac: BaseAudioContext | undefined) => !!ac && ['createGain', 'createBiquadFilter', 'createBufferSource', 'createStereoPanner'].every((f) => typeof (ac as unknown as Record<string, unknown>)[f] === 'function');

type Wind = { x: number; z: number } | undefined;
const around = new WeakMap<Mixer, () => Wind>();
export function airflowFor(m: Mixer, ctx: Ctx) { around.set(m, () => ctx.services.env?.wind); }

export class Airflow {
  level = 0; lean = 0;
  private m: Mixer; private rng: Rng;
  private swell: Gust; private flow = { along: 0, across: 0 };
  private sides: Side[] = []; private out: GainNode | null = null; private buf: AudioBuffer | null = null; private base = 1; private recorded = false;
  private held: Loop | null = null; private loading = false; private idle = 0; private push = 0; private surge = 0;

  constructor(m: Mixer) { this.m = m; this.rng = mulberry(7, 'nroad.airflow'); this.swell = new Gust(this.rng, 1.6); }

  static make(m: Mixer) { return usable(m.ac) && m.input?.sfx ? new Airflow(m) : null; }

  private car: Vehicle | null = null;
  mount(v: Vehicle | null) { if (v !== this.car) { this.car = v; this.stop(); } }

  update(dt: number, v: Vehicle, r: Ride, trim = 1) {
    if (!r.closed) { if (this.out) this.stop(); return; }
    let l = this.held && !this.held.stopped ? this.held : null;
    if (!l && r.speed > 12) for (const q of this.m.loops) if (q.def?.name === 'speed_wind' && !q.at && q.opts?.pan === undefined) { l = q; break; }
    const voice = l?.voice;
    if (voice?.src?.buffer && voice.src.buffer !== this.buf) this.use(voice.src.buffer, voice.base, voice.authored);
    else if (!this.buf && !this.loading && r.speed > 9) {
      this.loading = true;
      this.m.load(SOUNDS.get('speed_wind')!, (c) => { this.loading = false; if (!this.buf) this.use(c.buffer, c.gain, c.authored); });
    }
    if (!this.buf || !this.recorded) return;
    if (l && l !== this.held) {
      const set = l.setVolume.bind(l), asked = l.volume;
      this.held = l;
      l.setVolume = (x) => set(x * CORE);
      l.setVolume(asked);
    }

    const w = around.get(this.m)?.();
    const f = airflow(v.yaw || 0, Math.max(0, r.forward || r.speed), v.handling?.driftAngle || 0, w?.x || 0, w?.z || 0, this.flow);
    const sp = r.speed, cross = clamp(Math.abs(f.across) / 12);
    const air = Math.max(0, sp + clamp(f.along - sp, -6, 6) * 0.6 * smoothstep(8, 16, sp)) + cross * 6 * smoothstep(8, 18, sp);
    this.surge += ((r.boost ? 1 : 0) - this.surge) * (1 - Math.exp(-dt * (r.boost ? 5 : 2.5)));
    this.push += (clamp(r.gas) - this.push) * (1 - Math.exp(-dt * 3));
    const g = this.swell.step(dt, 0.7 + sp / 40);
    const want = flowOf(air) * trim * (1 + 0.3 * this.surge + 0.25 * cross) * (1 + 0.35 * g) * lerp(1, 0.8, this.push) * lerp(1, 0.7, r.ear.cabin);
    this.level += (want - this.level) * (1 - Math.exp(-dt * 6));
    this.lean += (clamp(f.across / 10, -1, 1) * 0.6 - this.lean) * (1 - Math.exp(-dt * 4));

    if (!this.out) { if (this.level < 0.01) return; this.build(); }
    this.idle = this.level < 0.005 ? this.idle + dt : 0;
    if (this.idle > 1.5) return this.drop();

    const ac = this.m.ac, t = ac.currentTime, u = clamp((sp - 10) / 35), cab = r.ear.cabin;
    const heavy = v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck' ? 0.85 : 1;
    this.out!.gain.setTargetAtTime(this.level * this.base, t, 0.06);
    for (const s of this.sides) {
      const a = s.sway.step(dt, 0.8 + u), b = s.flutter.step(dt, 0.8 + u);
      s.g.gain.setTargetAtTime(Math.max(0, 1 + 0.35 * a + 0.15 * b + s.k * this.lean * 0.6), t, 0.05);
      s.cut.frequency.setTargetAtTime(Math.min(ac.sampleRate * 0.45, throughCabin(cab, (3500 + 7000 * u) * (1 + 0.3 * a + 0.3 * g), 1400)), t, 0.08);
      for (const y of s.layers) y.src.playbackRate.setTargetAtTime(y.rate * heavy * (0.85 + 0.35 * u) * (1 + 0.03 * s.k), t, 0.15);
    }
  }

  private use(buf: AudioBuffer, base: number, recorded: boolean) { this.drop(); this.buf = buf; this.base = base; this.recorded = recorded; }

  private build() {
    const ac = this.m.ac, buf = this.buf!;
    const filt = (type: BiquadFilterType, f: number, q: number) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, ac.sampleRate * 0.45); b.Q.value = q; return b; };
    this.out = ac.createGain(); this.out.gain.value = 0; this.out.connect(this.m.input.sfx);
    const start = this.rng() * buf.duration;
    for (const k of [-1, 1]) {
      const cut = filt('lowpass', 6000, 0.5), g = ac.createGain(), pan = ac.createStereoPanner();
      pan.pan.value = k * 0.85;
      cut.connect(g).connect(pan).connect(this.out);
      const nodes: AudioNode[] = [cut, g, pan];
      const layers = [[1, 0.75, 260], [1.9, 0.8, 1500]].map(([rate, gain, low], i) => {
        const src = ac.createBufferSource(), hp = filt('highpass', low, 0.6), lg = ac.createGain();
        src.buffer = buf; src.loop = true; src.playbackRate.value = rate; lg.gain.value = gain;
        src.connect(hp).connect(lg).connect(cut); nodes.push(hp, lg);
        src.start(ac.currentTime, (start + buf.duration * ((k > 0 ? 0.5 : 0) + i * 0.23)) % buf.duration);
        return { src, rate };
      });
      this.sides.push({ k, cut, g, layers, nodes, sway: new Gust(this.rng, 0.7), flutter: new Gust(this.rng, 0.12) });
    }
  }

  private drop() {
    if (!this.out) return;
    const out = this.out, sides = this.sides, t = this.m.ac.currentTime;
    out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.05);
    let first = true;
    for (const s of sides) for (const y of s.layers) {
      if (first) y.src.onended = () => { for (const q of sides) { for (const z of q.layers) z.src.disconnect(); for (const n of q.nodes) n.disconnect(); } out.disconnect(); };
      first = false; y.src.stop(t + 0.3);
    }
    this.out = null; this.sides = []; this.idle = 0;
  }

  stop() { this.drop(); this.level = this.lean = this.surge = 0; this.held = null; this.buf = null; }
}
