import { clamp, lerp, mulberry } from '../dsp.ts';
import { KeptTails } from './kept-tails.ts';
import type { Reverb, Room } from './scene.ts';

interface Shape { len: number; pre: number; bright: number; dark: number; build: number; flutter?: number; level: number }
const SHAPES: Record<Room, Shape> = {
  room: { len: 0.9, pre: 0.006, bright: 0.6, dark: 0.15, build: 0.01, level: 2.2 },
  hall: { len: 2.8, pre: 0.025, bright: 0.5, dark: 0.07, build: 0.06, level: 0.9 },
  street: { len: 1.8, pre: 0.015, bright: 0.45, dark: 0.08, build: 0.04, level: 1 },
  underpass: { len: 1.5, pre: 0.005, bright: 0.7, dark: 0.2, build: 0.008, flutter: 0.031, level: 0.75 },
};

export function impulseResponse(ac: BaseAudioContext, kind: Room) {
  const sh = SHAPES[kind], rate = ac.sampleRate, n = Math.round(rate * sh.len), b = ac.createBuffer(2, n, rate), r = mulberry(11, kind);
  const k = (c: number) => 1 - (1 - c) ** (48000 / rate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), pre = Math.round(sh.pre * rate);
    let z = 0, coef = k(sh.bright);
    for (let i = pre; i < n; i++) {
      const u = i / n;
      if ((i & 63) === 0) coef = k(lerp(sh.bright, sh.dark, Math.sqrt(u)));
      z += (r() * 2 - 1 - z) * coef;
      d[i] = z * Math.exp(-u * 6.9) * Math.min(1, (i - pre) / (sh.build * rate)) / Math.sqrt(coef);
    }
    if (sh.flutter) {
      const gap = sh.flutter * (c ? 1.07 : 1);
      for (let j = 1; j < 24; j++) {
        const i = Math.round(j * gap * rate) + pre;
        for (let q = 0; q < 24; q++) d[i + q] += (r() * 2 - 1) * 2.5 * 0.88 ** j;
      }
    }
    const fade = Math.round(n * 0.05);
    for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
  }
  return b;
}

interface Tap { delay: DelayNode; fb: GainNode; level: GainNode; pan: StereoPannerNode | null; dx: number; dz: number }
interface Tail { kind: Room; verb: ConvolverNode; out: GainNode; idle: number }

const RETURN = 0.4;

export class SpaceFx {
  readonly send: GainNode;
  private ac: BaseAudioContext;
  private dest: AudioNode;
  private tails = new Map<Room, Tail>();
  private irs = new Map<Room, AudioBuffer>();
  private taps: Tap[] = [];
  private tone: BiquadFilterNode;
  private current: Room | null = null;
  private useTail: boolean;
  private kept: KeptTails<Room, Tail> | null = null;

  constructor(ac: BaseAudioContext, src: AudioNode, dest: AudioNode, tails: boolean) {
    this.ac = ac; this.dest = dest; this.useTail = tails;
    this.send = this.gain(1);
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160; hp.Q.value = 0.5;
    src.connect(hp).connect(this.send);
    this.tone = ac.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 3200; this.tone.Q.value = 0.5;
    this.send.connect(this.tone);
    for (let i = 0; i < (tails ? 3 : 2); i++) {
      const delay = ac.createDelay(0.5), fb = this.gain(0), level = this.gain(0), damp = ac.createBiquadFilter();
      damp.type = 'lowpass'; damp.frequency.value = 1800;
      delay.delayTime.value = 0.05 + i * 0.03;
      this.tone.connect(delay); delay.connect(damp).connect(fb).connect(delay); delay.connect(level);
      const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
      if (pan) level.connect(pan).connect(dest); else level.connect(dest);
      this.taps.push({ delay, fb, level, pan, dx: 0, dz: 0 });
    }
  }
  get output() { return this.dest; }
  private gain(v: number) { const g = this.ac.createGain(); g.gain.value = v; return g; }

  keep() {
    if (!this.useTail || this.kept) return;
    this.kept = new KeptTails<Room, Tail>(['room', 'hall', 'underpass'], (k) => this.make(k), (k) => this.tails.has(k), (t, on) => { if (on) this.send.connect(t.verb); else this.send.disconnect(t.verb); });
    this.irs.clear();
    this.kept.prepare();
  }

  hasten(idle: () => boolean) { this.kept?.hasten(idle); }

  private make(kind: Room): Tail {
    let ir = this.irs.get(kind);
    if (!ir) this.irs.set(kind, (ir = impulseResponse(this.ac, kind)));
    const verb = this.ac.createConvolver(), out = this.gain(0);
    verb.buffer = ir;
    if (this.kept) this.irs.delete(kind);
    return { kind, verb, out, idle: 0 };
  }

  private tail(kind: Room) {
    let t = this.tails.get(kind);
    if (!t) {
      t = this.kept?.take(kind) ?? this.make(kind);
      if (this.kept) { t.out.gain.cancelScheduledValues(0); t.out.gain.setValueAtTime(0, this.ac.currentTime); }
      this.send.connect(t.verb); t.verb.connect(t.out).connect(this.dest);
      this.tails.set(kind, t);
    }
    return t;
  }

  set(r: Reverb, tau = 0.35) {
    const now = this.ac.currentTime;
    const to = (p: AudioParam, v: number, k = tau) => { if (tau <= 0) { p.cancelScheduledValues(0); p.setValueAtTime(v, now); } else p.setTargetAtTime(v, now, k); };
    if (this.useTail) {
      const on = r.wet > 0.02 ? this.tail(r.kind) : null;
      this.current = on?.kind ?? null;
      for (const t of this.tails.values()) to(t.out.gain, t === on ? r.wet * RETURN * SHAPES[t.kind].level : 0);
    }
    to(this.tone.frequency, r.tone);
    const boost = this.useTail ? 1 : 1.5;
    this.taps.forEach((t, i) => {
      const s = r.taps[i];
      to(t.level.gain, s ? s.gain * boost : 0);
      to(t.fb.gain, s ? clamp(r.feedback, 0, 0.6) : 0);
      if (s) { to(t.delay.delayTime, clamp(s.delay, 0.005, 0.45), 0.4); t.dx = s.dx; t.dz = s.dz; }
    });
  }

  face(fx: number, fz: number) {
    for (const t of this.taps) if (t.pan) t.pan.pan.setTargetAtTime(clamp((t.dz * fx - t.dx * fz) * 0.8, -1, 1), this.ac.currentTime, 0.05);
  }

  update(dt: number) {
    for (const t of this.tails.values()) {
      if (t.kind === this.current) { t.idle = 0; this.kept?.rest(t, true, 0); continue; }
      t.idle += dt;
      if (this.kept) {
        if (!this.kept.rest(t, false, SHAPES[t.kind].len)) continue;
        t.verb.disconnect(); t.out.disconnect();
        this.tails.delete(t.kind); this.kept.put(t.kind, t);
        continue;
      }
      if (t.idle < 4) continue;
      this.send.disconnect(t.verb); t.verb.disconnect(); t.out.disconnect();
      this.tails.delete(t.kind);
    }
  }
}
