import type { AudioService } from '../../../audio/api.ts';
import { flicker } from './score.ts';

export type Voice = 'snare' | 'kick' | 'tenor' | 'hat' | 'crash' | 'click' | 'rim' | 'brass' | 'tuba' | 'bell';
type Ctor = typeof AudioContext;

const noiseFrom = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };

export function bake(voice: Voice, rate: number, hz = 220, take = 0): Float32Array<ArrayBuffer> {
  const len = { snare: 0.32, kick: 0.5, tenor: 0.45, hat: 0.07, crash: 1.6, click: 0.06, rim: 0.12, brass: 0.42, tuba: 0.36, bell: 0.9 }[voice];
  const n = Math.floor(len * rate), out = new Float32Array(n), rnd = noiseFrom(voice.length * 7919 + 17 + take * 104729), tune = 1 + ((take % 3) - 1) * 0.018 * (take ? 1 : 0);
  let lp = 0, lp2 = 0, ph = 0, ph2 = 0, ph3 = 0;
  const a = (f: number) => 1 - Math.exp((-2 * Math.PI * f) / rate), w = (2 * Math.PI) / rate;
  for (let i = 0; i < n; i++) {
    const t = i / rate, x = rnd();
    let v = 0;
    switch (voice) {
      case 'snare': case 'rim': {
        ph += w * tune * (310 + 260 * Math.exp(-t * 70));
        lp += a(1400) * (x - lp); lp2 += a(9000) * (x - lp - lp2);
        const body = (Math.sin(ph) + 0.5 * Math.sin(ph * 1.59)) * Math.exp(-t * 34);
        v = body * 0.5 + lp2 * 1.7 * Math.exp(-t * 19) + x * 0.5 * Math.exp(-t * 160);
        if (voice === 'rim') v = v * 0.5 + (Math.sin(w * 1720 * i) + Math.sin(w * 2460 * i)) * 0.25 * Math.exp(-t * 60);
        break;
      }
      case 'kick': {
        ph += w * tune * (55 + 110 * Math.exp(-t * 38));
        lp += a(900) * (x - lp);
        v = Math.sin(ph) * Math.exp(-t * 8) * 1.1 + Math.sin(ph * 2) * 0.25 * Math.exp(-t * 20) + lp * 1.2 * Math.exp(-t * 90);
        break;
      }
      case 'tenor': {
        ph += w * hz * (1 + 0.35 * Math.exp(-t * 45));
        lp += a(3000) * (x - lp);
        v = (Math.sin(ph) * 0.8 + Math.sin(ph * 1.5) * 0.25 * Math.exp(-t * 18)) * Math.exp(-t * 11) + lp * 0.8 * Math.exp(-t * 80);
        break;
      }
      case 'hat': case 'crash': {
        lp += a(voice === 'hat' ? 7000 : 4200) * (x - lp);
        let metal = 0;
        for (let k = 0; k < 4; k++) metal += Math.sin(w * [3170, 4210, 5390, 6830][k] * i);
        const env = voice === 'hat' ? Math.exp(-t * 70) : Math.min(1, t * 400) * Math.exp(-t * 3.2);
        v = ((x - lp) * 1.1 + metal * 0.07) * env * (voice === 'hat' ? 0.6 : 0.7);
        break;
      }
      case 'click':
        v = (Math.sin(w * 2100 * i) * 0.6 + Math.sin(w * 3350 * i) * 0.3 + x * 0.3 * Math.exp(-t * 400)) * Math.exp(-t * 110);
        break;
      case 'brass': case 'tuba': {
        const low = voice === 'tuba', f = hz * (1 - 0.03 * Math.exp(-t * 60));
        ph = (ph + f / rate) % 1; ph2 = (ph2 + (f * 1.006) / rate) % 1; ph3 = (ph3 + (f * 0.5) / rate) % 1;
        const saw = low ? ph * 2 - 1 : (ph + ph2 - 1) + 0.3 * (ph3 * 2 - 1);
        const cut = a(hz * (low ? 2.6 : 1.8 + 3 * Math.exp(-t * 9)));
        lp += cut * (saw - lp); lp2 += cut * (lp - lp2);
        const env = Math.min(1, t / (low ? 0.02 : 0.025)) * (1 - Math.max(0, (t - (len - 0.12)) / 0.12)) * (0.65 + 0.35 * Math.exp(-t * 7));
        v = (low ? lp2 * 0.45 + Math.sin(ph * 2 * Math.PI) * 0.75 : lp2 * 0.6 + Math.sin(ph * 2 * Math.PI) * 0.2) * env;
        break;
      }
      case 'bell':
        v = (Math.sin(w * hz * i) + 0.4 * Math.sin(w * hz * 2.76 * i) * Math.exp(-t * 12)) * Math.exp(-t * 5) * 0.5;
        break;
      default: { const never: never = voice; void never; }
    }
    out[i] = Math.tanh(v * 1.2) * Math.min(1, (n - i) / (rate * 0.02));
  }
  return out;
}

export const PITCHED: Partial<Record<Voice, number>> = { tenor: 220, brass: 466.16, tuba: 116.54, bell: 932.33 };
const TAKES: Partial<Record<Voice, number>> = { snare: 3, kick: 3, hat: 3, tenor: 2, click: 2 };
const baked = new Map<string, Float32Array<ArrayBuffer>[]>();

export class Synth {
  private audio?: AudioService;
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private bank = new Map<Voice, AudioBuffer[]>();
  private tried = false; private n = 0; private r = flicker(777);
  played = 0;

  constructor(audio?: AudioService) { this.audio = audio; }
  private wobble() { return this.r() * 2 - 1; }

  get live() { this.open(); return !!this.ac && this.ac.state === 'running'; }
  private open() {
    if (this.tried || !this.audio?.ready || this.audio.volume <= 0) return;
    this.tried = true;
    try {
      const C: Ctor | undefined = (globalThis as { AudioContext?: Ctor }).AudioContext ?? (globalThis as { webkitAudioContext?: Ctor }).webkitAudioContext;
      if (!C) return;
      const ac = (this.ac = new C());
      const lim = ac.createDynamicsCompressor();
      lim.threshold.value = -14; lim.ratio.value = 6; lim.attack.value = 0.002; lim.release.value = 0.15;
      lim.connect(ac.destination);
      this.out = ac.createGain(); this.out.gain.value = this.level;
      this.out.connect(lim);
      const len = Math.floor(ac.sampleRate * 0.9), ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch), rnd = noiseFrom(99 + ch * 31); let lp = 0;
        for (let i = Math.floor(ac.sampleRate * 0.03); i < len; i++) { lp += 0.35 * (rnd() - lp); d[i] = lp * Math.exp((-i / ac.sampleRate) * 6); }
      }
      const verb = ac.createConvolver(), wet = ac.createGain();
      verb.buffer = ir; wet.gain.value = 0.16;
      this.out.connect(verb); verb.connect(wet); wet.connect(lim);
      void ac.resume().catch(() => {});
    } catch { this.ac = null; this.out = null; }
  }
  private get level() { return 0.55 * (this.audio?.volume ?? 0) * (this.audio?.getBusVolume('sfx') ?? 1); }

  private buffers(ac: AudioContext, v: Voice) {
    let b = this.bank.get(v);
    if (!b) {
      const key = `${v}${ac.sampleRate}`;
      let pcm = baked.get(key);
      if (!pcm) baked.set(key, (pcm = Array.from({ length: TAKES[v] ?? 1 }, (_, i) => bake(v, ac.sampleRate, PITCHED[v], i))));
      this.bank.set(v, (b = pcm.map((d) => { const q = ac.createBuffer(1, d.length, ac.sampleRate); q.getChannelData(0).set(d); return q; })));
    }
    return b;
  }
  hit(v: Voice, gain = 1, delay = 0, hz = 1, pan = 0) {
    this.played++;
    if (!this.live || !this.ac || !this.out) return false;
    try {
      const ac = this.ac, base = PITCHED[v], set = this.buffers(ac, v);
      this.out.gain.setTargetAtTime(this.level, ac.currentTime, 0.02);
      const src = ac.createBufferSource(), g = ac.createGain();
      src.buffer = set[this.n++ % set.length];
      src.playbackRate.value = base ? hz / base : hz * (1 + this.wobble() * 0.012);
      g.gain.value = gain * (1 + this.wobble() * 0.08);
      src.connect(g);
      if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.out); } else g.connect(this.out);
      src.start(ac.currentTime + Math.max(0, delay));
      return true;
    } catch { return false; }
  }
  warm(vs: Voice[]) { this.open(); if (this.ac) for (const v of vs) this.buffers(this.ac, v); }
  close() {
    const ac = this.ac, out = this.out;
    this.ac = null; this.out = null; this.tried = true; this.bank.clear();
    if (!ac) return;
    const end = () => void ac.close().catch(() => {});
    if (!out || ac.state !== 'running') { end(); return; }
    try {
      out.gain.cancelScheduledValues(ac.currentTime); out.gain.setTargetAtTime(0, ac.currentTime, 0.08);
      const tail = ac.createConstantSource(); tail.offset.value = 0; tail.connect(out); tail.onended = end; tail.start(); tail.stop(ac.currentTime + 0.5);
    } catch { end(); }
  }
}
