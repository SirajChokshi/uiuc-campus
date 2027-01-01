import { bandWeights, type Ear, type Gearbox } from '../action/model.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Mixer } from '../mixer.ts';
import { bodyOf, trimOf } from '../nfurn/character.ts';
import type { Loaded, Slice } from './bank.ts';
import type { Range } from './classes.ts';
import type { Drivetrain } from './drivetrain.ts';

export const LEVEL = 0.14;
export const STRETCH = [0.82, 1.18] as const;
export const rateOf = (rpm: number, base: number) => clamp(rpm / base, STRETCH[0], STRETCH[1]);

export const idleShare = (rpm: number, idle: number, low: number) => 1 - smoothstep(idle + (low - idle) * 0.35, idle + (low - idle) * 0.85, rpm);

export const IDLE = 0.27;
export function levelOf(R: Range, rpm: number, load: number) {
  const u = clamp((rpm - R.roll * 0.9) / (R.top - R.roll * 0.9));
  return lerp(0.44, 0.64, u) * lerp(0.72, 1.65, clamp(load));
}

class Glide {
  v: number;
  private readonly p: AudioParam; private readonly ac: BaseAudioContext; private readonly tau: number; private readonly eps: number;
  constructor(ac: BaseAudioContext, p: AudioParam, v: number, tau = 0.03, eps = 0.002) { this.ac = ac; this.p = p; this.v = v; this.tau = tau; this.eps = eps; p.value = v; }
  set(v: number) { if (!Number.isFinite(v) || (Math.abs(v - this.v) <= this.eps * Math.max(1, Math.abs(this.v)) && (v !== 0 || this.v === 0))) return; this.v = v; this.p.setTargetAtTime(v, this.ac.currentTime, this.tau); }
}
interface Layer { s: Slice; to: AudioNode; src: AudioBufferSourceNode | null; gain: GainNode | null; g: Glide | null; rate: Glide | null; quiet: number }
interface Bank { layers: Layer[]; rpms: number[] }

const amp = (ac: BaseAudioContext, v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
const filter = (ac: BaseAudioContext, type: BiquadFilterType, f: number) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, ac.sampleRate * 0.45); b.Q.value = 0.5; return b; };
const chain = (...n: AudioNode[]) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); };

export class EngineVoice {
  private readonly ac: BaseAudioContext; private readonly m: Mixer; private readonly d: Drivetrain;
  private readonly idle: Layer; private readonly on: Bank; private readonly off: Bank;
  private readonly all: Layer[];
  private w: number[] = [];
  private dead = false;
  private readonly nodes: AudioNode[];
  private readonly outNode: GainNode;
  private readonly wall: Glide; private readonly out: Glide;

  constructor(m: Mixer, def: SoundDef, f: Loaded, d: Drivetrain) {
    const ac = (this.ac = m.ac);
    this.m = m; this.d = d;
    const run = amp(ac), wall = filter(ac, 'lowpass', d.tune.shut);
    this.outNode = amp(ac, 0);
    const body = bodyOf(ac, d.tune);
    this.nodes = body ? [run, body, wall, this.outNode] : [run, wall, this.outNode];
    chain(...this.nodes, m.input.sfx);
    this.wall = new Glide(ac, wall.frequency, d.tune.shut, 0.05, 0.03);
    this.out = new Glide(ac, this.outNode.gain, 0, 0.03);
    const layer = (s: Slice, to: AudioNode): Layer => ({ s, to, src: null, gain: null, g: null, rate: null, quiet: 0 });
    const set = (list: Slice[]): Bank => ({ layers: list.map((s) => layer(s, run)), rpms: list.map((s) => s.rpm) });
    this.idle = layer(f.idle, this.outNode);
    this.on = set(f.on);
    this.off = set(f.off);
    this.all = [this.idle, ...this.on.layers, ...this.off.layers];
    m.onPlay?.(def.name, true);
  }

  private start(l: Layer, rate: number) {
    const ac = this.ac, src = (l.src = ac.createBufferSource()), gain = (l.gain = amp(ac, 0));
    src.buffer = l.s.buffer; src.loop = true; src.loopStart = l.s.from; src.loopEnd = l.s.to;
    chain(src, gain, l.to);
    l.g = new Glide(ac, gain.gain, 0, 0.025); l.rate = new Glide(ac, src.playbackRate, rate, 0.025, 0.0005);
    src.onended = () => { src.disconnect(); gain.disconnect(); };
    src.start(ac.currentTime, lerp(l.s.from, l.s.to, this.m.rng() * 0.98));
  }
  private end(l: Layer, delay = 0) { l.src?.stop(this.ac.currentTime + delay); l.src = l.gain = l.g = l.rate = null; }
  private play(l: Layer, g: number, rate: number) {
    if (g < 0.004) {
      if (!l.src) return;
      if (l.g!.v !== 0) { l.g!.set(0); l.quiet = this.ac.currentTime; }
      else if (this.ac.currentTime - l.quiet > 1.5) this.end(l);
      return;
    }
    if (!l.src) this.start(l, rate);
    l.rate!.set(rate); l.g!.set(g * l.s.gain);
  }
  private mix(s: Bank, rpm: number, g: number, tune: number) {
    if (!s.layers.length) return;
    bandWeights(s.rpms, rpm, this.w, 1);
    for (let i = 0; i < s.layers.length; i++) this.play(s.layers[i], this.w[i] * g, rateOf(rpm * tune, s.rpms[i]));
  }

  update(gb: Gearbox, gain: number, ear: Ear, boost: number) {
    if (this.dead) return;
    const d = this.d, T = d.tune, R = T.range, rpm = d.rpm, load = clamp(d.load + 0.15 * boost), cab = ear.cabin;
    const rest = idleShare(rpm, R.idle, this.on.rpms[0]), tune = T.pitch * gb.wobble;
    this.play(this.idle, Math.sqrt(rest) * IDLE, clamp((rpm / R.idle) * tune, 0.95, 1.12));
    const run = Math.sqrt(1 - rest) * levelOf(R, rpm, load) * d.pull.gain;
    const coast = this.off.layers.length ? 1 - smoothstep(0.08, 0.6, load) : 0;
    this.mix(this.on, rpm, run * Math.sqrt(1 - coast), tune);
    this.mix(this.off, rpm, run * Math.sqrt(coast), tune);

    const nose = clamp(0.5 - 0.5 * ear.behind), open = T.open * lerp(0.85, 1.1, d.rev) * lerp(0.95, 1.15, nose);
    const hz = T.shut * (open / T.shut) ** smoothstep(0, 0.9, load) * lerp(1, 0.85, ear.far) * d.pull.tone;
    this.wall.set(Math.min(this.ac.sampleRate * 0.45, hz * (Math.min(hz, 1000) / hz) ** cab));
    this.out.set(gain * LEVEL * T.gain * (1 + 0.1 * boost) * lerp(1.05, 0.9, ear.far) * (1 - 0.1 * cab) * trimOf(T));
  }

  stop() {
    if (this.dead) return;
    this.dead = true;
    const t = this.ac.currentTime, g = this.outNode.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.08);
    const done = () => { for (const n of this.nodes) n.disconnect(); };
    const last = this.all.find((l) => l.src);
    if (!last) return done();
    const { src, gain } = last;
    src!.onended = () => { src!.disconnect(); gain!.disconnect(); done(); };
    for (const l of this.all) this.end(l, 0.45);
  }
}
