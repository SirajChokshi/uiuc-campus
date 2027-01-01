import { carFxOf } from '../carfx/index.ts';
import { LAYERS } from '../carfx/sounds.ts';
import { Biquad, clamp, loudness, peakOf } from '../dsp.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { Clip, ClipSource, Mixer } from '../mixer.ts';
import { withSlice } from '../samples.ts';

type Part = [from: string, gain: number, rate: number, at?: number];
interface Cut { len: number; cut: number;   rise?: number; trim: number; parts: Part[] }
const c = (len: number, cut: number, ...parts: Part[]): Cut => ({ len, cut, trim: 1.25, parts });
const rub = (len: number, cut: number, ...parts: Part[]): Cut => ({ len, cut, rise: 0.04, trim: 1.3, parts });

const CUTS: Record<string, Cut> = {
  nudge_body: { ...c(0.3, 900, ['hit_cabin', 1, 1.15]), trim: 0.5 },
  nudge_bumper: { ...c(0.28, 4500, ['hit_plastic', 1, 0.9], ['crash_light', 0.35, 1.15]), trim: 1.2 },
  nudge_stone: c(0.4, 3500, ['hit_masonry', 1, 1.05], ['crash_light', 0.5, 0.95]),
  nudge_post: c(0.5, 7000, ['hit_pole', 1, 1.45], ['hit_pole', 0.4, 1.8, 0.08]),
  nudge_box: { ...c(0.6, 3000, ['hit_hollow', 1, 0.85]), trim: 1.05 },
  nudge_trunk: c(0.4, 1200, ['hit_tree', 1, 0.95]),
  nudge_brush: { ...rub(0.7, 9000, ['hit_hedge', 1, 1.1], ['hit_hedge', 0.7, 1.3, 0.1]), trim: 1.6 },
  nudge_wood: c(0.35, 4000, ['hit_tree', 0.7, 1.6], ['hit_plastic', 0.9, 0.75, 0.01], ['hit_plastic', 0.5, 0.9, 0.09]),
  nudge_fence: c(0.7, 7000, ['hit_fence', 1, 1.1]),
  grazed_paint: rub(0.6, 7000, ['scrape', 1, 1.1]),
  grazed_stone: rub(0.6, 3500, ['hit_sideswipe', 1, 0.95]),
  grazed_post: { ...rub(0.4, 8000, ['panel_snag', 1, 1.35], ['hit_pole', 0.6, 1.7]), trim: 1.5 },
  grazed_wood: rub(0.5, 2200, ['hit_sideswipe', 1, 0.75], ['hit_tree', 0.4, 1.3]),
  grazed_fence: rub(0.7, 8000, ['hit_fence', 1, 1.2], ['panel_snag', 0.6, 1.3, 0.15]),
};
const TAKES = 3;

const defOf = (n: string) => SOUNDS.get(n) ?? LAYERS[n];

function render(C: Cut, takes: Clip[], level: number): Clip | null {
  const rate = takes[0].buffer.sampleRate, n = Math.round(C.len * rate), out = new Float32Array(n);
  C.parts.forEach(([, gain, speed, at = 0], i) => {
    const t = takes[i], from = Math.round(at * rate), step = (speed * t.buffer.sampleRate) / rate;
    const need = Math.min(t.buffer.length, Math.ceil((n - from) * step) + 2);
    withSlice(t.buffer, 0, 0, need, (x) => {
      for (let j = from; j < n; j++) {
        const p = (j - from) * step, k = p | 0;
        if (k + 1 >= need) break;
        out[j] += (x[k] + (x[k + 1] - x[k]) * (p - k)) * gain * t.gain;
      }
    });
  });
  const lp = new Biquad('lp', C.cut, 0.6, rate), hp = new Biquad('hp', C.cut > 2500 ? 140 : 60, 0.6, rate), up = Math.max(1, Math.round((C.rise ?? 0.002) * rate)), hold = n * 0.35;
  for (let i = 0; i < n; i++) out[i] = lp.run(hp.run(out[i])) * (i < up ? i / up : 1) * (i > hold ? (1 - (i - hold) / (n - hold)) ** 2 : 1);
  const l = loudness({ rate, ch: [out] }), pk = peakOf(out);
  if (l < 1e-5) return null;
  const buffer = new AudioBuffer({ length: n, sampleRate: rate, numberOfChannels: 1 });
  buffer.copyToChannel(out, 0);
  return { buffer, gain: clamp(Math.min(level / l, 1.2 / pk), 0.05, 6) };
}

class Knocks implements ClipSource {
  private made = new Map<string, Clip[]>();
  private m: Mixer; private inner: ClipSource | null;
  constructor(m: Mixer) { this.m = m; this.inner = m.clips; }
  private bank(name: string) {
    if (!Object.hasOwn(CUTS, name) || this.inner?.has(name)) return null;
    const b = carFxOf(this.m)?.bank;
    return b && b.open() && CUTS[name].parts.every(([f]) => b.ready(f)) ? b : null;
  }
  has(name: string) { return !!this.bank(name) || !!this.inner?.has(name); }
  get(def: SoundDef, ready?: () => void): Clip[] | null {
    const b = this.bank(def.name);
    if (b) {
      let list = this.made.get(def.name);
      if (!list) this.made.set(def.name, (list = []));
      if (list.length < (this.m.maxVoices > 20 ? TAKES : 2)) {
        const C = CUTS[def.name], takes = C.parts.map(([f]) => b.get(defOf(f))?.[0]);
        const k = takes.every(Boolean) ? render(C, takes as Clip[], def.level * C.trim) : null;
        if (k) list.push(k);
      }
      if (list.length) return list;
    }
    return this.inner ? this.inner.get(def, ready) : [];
  }
}

export function voiceKnocks(m: Mixer) { if (!(m.clips instanceof Knocks)) m.clips = new Knocks(m); }
export const knocked = (m: Mixer, name: string) => Object.hasOwn(CUTS, name) && !!carFxOf(m)?.bank.ready(CUTS[name].parts[0][0]);
