
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { SOUNDS, engineBaseRpm, type EngineSpec, type SoundDef } from '../library.ts';
import type { Mixer, Variant } from '../mixer.ts';
import { BANDS, INTAKE } from './engine-sound.ts';
import { bandWeights, throughCabin, type Character, type Ear, type Gearbox } from './model.ts';

const CURVES = new Map<number, Float32Array<ArrayBuffer>>();
function curve(k: number) {
  const key = Math.round(k * 4) / 4;
  let c = CURVES.get(key);
  if (!c) {
    c = new Float32Array(1025);
    for (let i = 0; i <= 1024; i++) { const x = (i / 512 - 1) * 2; c[i] = (Math.tanh(x * key + 0.15) - Math.tanh(0.15)) / key; }
    CURVES.set(key, c);
  }
  return c;
}

class Param {
  v: number; private p: AudioParam; private ac: BaseAudioContext; private eps: number; private tau: number;
  constructor(ac: BaseAudioContext, p: AudioParam, v: number, tau = 0.03, eps = 0.002) { this.ac = ac; this.p = p; this.v = v; this.tau = tau; this.eps = eps; p.value = v; }
  set(v: number) { if (Math.abs(v - this.v) <= this.eps * Math.max(1, Math.abs(this.v)) || !Number.isFinite(v)) return; this.v = v; this.p.setTargetAtTime(v, this.ac.currentTime, this.tau); }
}
interface Src { src: AudioBufferSourceNode; g: Param; rate: Param; rpm: number; base: number }

function biquad(ac: BaseAudioContext, type: BiquadFilterType, f: number, q = 0.7, g = 0) { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; }
function amp(ac: BaseAudioContext, v = 1) { const g = ac.createGain(); g.gain.value = v; return g; }
const chain = (...n: AudioNode[]) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };

export class EngineRig {
  private m: Mixer; private ac: BaseAudioContext;
  private spec: EngineSpec; private c: Character; private detail: boolean;
  private on: Src[] = []; private off: Src[] = [];
  private onR: number[] = []; private offR: number[] = [];
  private w: number[] = [];
  private all: Src[] = [];
  private intake: Src | null = null; private turbo: Src | null = null;
  private fire = 120;
  private dead = false;
  private bank: GainNode; private split = false; private airIn: GainNode; private outNode: GainNode;
  private dry: Param; private wet: Param; private coastCut: Param; private wall: Param; private shelf: Param; private boom: Param; private out: Param;
  authored = false;

  constructor(m: Mixer, kind: string, def: SoundDef, spec: EngineSpec, c: Character, bands?: Record<string, number>) {
    const ac = (this.ac = m.ac);
    this.m = m; this.spec = spec; this.c = c; this.detail = m.maxVoices > 20;
    const sum = amp(ac);
    this.bank = amp(ac); this.outNode = amp(ac, 0);
    const coast = biquad(ac, 'lowpass', 900, 0.3), dry = amp(ac);
    chain(this.bank, coast, dry, sum);
    const pre = amp(ac, 3), sat = ac.createWaveShaper(), post = amp(ac, 0.24), wet = amp(ac, 0);
    sat.curve = curve(1 + c.sport * 1.75);
    const presence = biquad(ac, 'peaking', lerp(650, 1500, c.sport), 0.8, 3 + 3 * c.sport), top = biquad(ac, 'lowpass', c.diesel ? 8000 : lerp(4500, 9000, c.sport), 0.3);
    this.airIn = amp(ac);
    chain(this.bank, pre, sat, post, wet);
    chain(this.airIn, wet);
    chain(wet, presence, top, sum);
    const bed = amp(ac, 0.9), bedCut = biquad(ac, 'lowpass', 2600, 0.3);
    chain(bed, bedCut, sum);
    const shelf = biquad(ac, 'lowshelf', 160, 0.7, c.heft), boom = biquad(ac, 'peaking', c.diesel ? 85 : 115, 1.1), wall = biquad(ac, 'lowpass', 16000, 0.3), sub = biquad(ac, 'highpass', 32, 0.5);
    chain(sum, sub, shelf, boom, wall, this.outNode, m.input.sfx);
    this.dry = new Param(ac, dry.gain, 1, 0.025); this.wet = new Param(ac, wet.gain, 0, 0.02);
    this.coastCut = new Param(ac, coast.frequency, 900, 0.05, 0.02);
    this.wall = new Param(ac, wall.frequency, 16000, 0.08, 0.02);
    this.shelf = new Param(ac, shelf.gain, c.heft, 0.1, 0.1); this.boom = new Param(ac, boom.gain, 0, 0.1, 0.1);
    this.out = new Param(ac, this.outNode.gain, 0, 0.03);

    m.loadLayers(def, (all) => {
      if (this.dead || !all.length) return;
      this.authored = all[0].authored;
      if (this.authored) {
        for (const v of all) this.join(this.on, def.name, v, v.rpm ?? spec.idle * 1.6, this.bank);
      } else {
        const own = BANDS[kind] ?? Object.entries(bands ?? { [def.name]: engineBaseRpm(spec) }).map(([name, rpm]) => ({ name, rpm, off: false }));
        this.split = own.some((b) => b.off);
        for (const b of own) if (this.detail || own.length < 4 || (b.name !== def.name && !b.name.endsWith('_overrun'))) {
          const to = !this.split || b.rpm <= spec.idle * 1.1 ? this.bank : b.off ? bed : pre;
          m.load(SOUNDS.get(b.name)!, (v) => { if (!this.dead) this.join(b.off ? this.off : this.on, b.name, v, b.rpm, to); });
        }
      }
    });
    const set = c.diesel ? INTAKE.diesel : spec.cyl >= 8 ? INTAKE.deep : INTAKE.light;
    this.fire = set.fire;
    this.layer(set.name, this.airIn, (s) => (this.intake = s));
    if (c.turbo && this.detail) this.layer('turbo_spool', this.airIn, (s) => (this.turbo = s));
  }
  get ready() { return this.on.length > 0; }

  private source(name: string, v: Variant, rpm: number, to: AudioNode): Src {
    const ac = this.ac, src = ac.createBufferSource(), g = amp(ac, 0);
    src.buffer = v.buffer; src.loop = true;
    chain(src, g, to);
    const s = { src, g: new Param(ac, g.gain, 0, 0.03), rate: new Param(ac, src.playbackRate, 1, 0.025, 0.0015), rpm, base: v.gain };
    src.start(ac.currentTime, this.m.rng() * v.buffer.duration * 0.95);
    this.m.onPlay?.(name, v.authored);
    this.all.push(s);
    return s;
  }
  private join(list: Src[], name: string, v: Variant, rpm: number, to: AudioNode) {
    list.push(this.source(name, v, rpm, to));
    list.sort((a, b) => a.rpm - b.rpm);
    if (list === this.on) this.onR = list.map((s) => s.rpm); else this.offR = list.map((s) => s.rpm);
  }
  private layer(name: string, to: AudioNode, set: (s: Src) => void) {
    this.m.load(SOUNDS.get(name)!, (v) => { if (!this.dead) set(this.source(name, v, 1, to)); });
  }
  private play(s: Src | null, g: number, rate: number) {
    if (!s) return;
    s.g.set(g < 0.002 ? 0 : g * s.base);
    if (g >= 0.002) s.rate.set(clamp(rate, 0.4, 2.6));
  }

  update(gb: Gearbox, gain: number, ear: Ear, boost: number) {
    const c = this.c, cab = ear.cabin, rev = gb.rev, rpm = gb.rpm * c.tune, wob = gb.wobble;
    const p = clamp(gb.power), drive = smoothstep(0.08, 0.8, p);
    const split = this.off.length > 0;
    const off = (1 - drive) * smoothstep(0.03, 0.2, rev);
    const level = (0.34 + 0.3 * rev + 0.26 * p * (0.85 + 0.6 * c.sport)) * (1 + 0.15 * boost) * (1 + 0.08 * ear.behind * (1 - cab)) * lerp(1.05, 0.85, ear.far);

    bandWeights(this.onR, rpm, this.w, this.authored ? 0.6 : 1);
    const syn = 1 / Math.max(0.35, Math.sqrt(drive) * 0.85);
    for (let i = 0; i < this.on.length; i++) { const idle = this.on[i].rpm <= this.spec.idle * 1.1; this.play(this.on[i], this.w[i] * (split && !idle ? Math.sqrt(1 - off) * syn : 1), (rpm / this.on[i].rpm) * wob); }
    if (split) {
      bandWeights(this.offR, rpm, this.w, 1);
      for (let i = 0; i < this.off.length; i++) this.play(this.off[i], this.w[i] * Math.sqrt(off), (rpm / this.off[i].rpm) * wob);
    }
    this.dry.set(Math.cos((drive * Math.PI) / 2) * 0.9 + 0.1);
    this.wet.set(Math.sqrt(drive) * (this.authored ? 0.8 + 0.25 * c.sport : 0.7 + 0.2 * c.sport));
    this.coastCut.set((this.authored ? (c.diesel ? 450 : 1000) : 1800) + 2200 * rev + (1 - off) * 1500 * (1 - cab * 0.5));

    const fireHz = (rpm / 120) * Math.max(2, this.spec.cyl);
    this.play(this.intake, c.intake * 0.75 * (0.35 + 0.65 * rev) * lerp(1.2, 0.8, ear.behind * 0.5 + 0.5) * 0.8 * (1 + 0.4 * boost), clamp(fireHz / this.fire, 0.45, 2.2));
    this.play(this.turbo, c.turbo * gb.boost * 0.5 * (1 + 0.6 * boost), 0.6 + 0.9 * gb.boost + 0.2 * rev);

    this.wall.set(throughCabin(cab, lerp(16000, 9000, ear.far), c.diesel ? 1100 : lerp(1400, 2200, c.sport)));
    this.shelf.set(c.heft + cab * 2 + (1 - cab) * ear.behind * 1.5);
    this.boom.set(cab * 3);
    this.out.set(gain * level * (1 - 0.1 * cab));
  }

  stop() {
    if (this.dead) return;
    this.dead = true;
    const t = this.ac.currentTime;
    this.outNode.gain.cancelScheduledValues(t); this.outNode.gain.setTargetAtTime(0, t, 0.08);
    if (!this.all.length) { this.outNode.disconnect(); return; }
    this.all[0].src.onended = () => { this.outNode.disconnect(); for (const s of this.all) s.src.disconnect(); };
    for (const s of this.all) s.src.stop(t + 0.45);
  }
}
