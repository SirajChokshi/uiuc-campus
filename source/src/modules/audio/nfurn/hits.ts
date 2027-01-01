
import { loudnessOf } from '../adaptive/meter.ts';
import { clamp, peakOf } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Clip, Mixer, Variant } from '../mixer.ts';
import { withSlice } from '../samples.ts';

interface Hit {
  from: string;
    at?: number;
  pitch?: number;
    db?: number;
    dull?: number;
    swell?: boolean;
    len?: number;
}
interface Recipe {
    as: string;
    lufs: number;
  hits: Hit[];
}

const semis = (n: number) => 2 ** (n / 12);
export const SWELL = 0.9;

const beat = (up: number, lufs: number): Recipe => ({ as: 'countdown', lufs, hits: [{ from: 'countdown', pitch: semis(up) }, { from: 'timer_tick', pitch: 0.8 * semis(up), db: -9 }] });

export const RECIPES = {
  count3: beat(-2, -22),
  count2: beat(0, -21),
  count1: beat(3, -20),
  swell: { as: 'whoosh_heavy', lufs: -24, hits: [{ from: 'whoosh_heavy', swell: true, len: SWELL, pitch: 0.8 }, { from: 'countdown_go', swell: true, len: SWELL, pitch: 0.8, db: -3 }] },
  go: { as: 'countdown_go', lufs: -18, hits: [{ from: 'countdown_go' }, { from: 'countdown', pitch: semis(7), db: -5 }, { from: 'hit_mass', pitch: 0.8, db: -9, dull: 300 }] },
  gate: { as: 'checkpoint', lufs: -22, hits: [{ from: 'checkpoint' }, { from: 'whoosh_post', pitch: 0.8, db: -8 }] },
  lastGate: { as: 'checkpoint', lufs: -21, hits: [{ from: 'checkpoint' }, { from: 'checkpoint', at: 0.13, pitch: semis(5), db: -2 }, { from: 'whoosh_post', pitch: 0.8, db: -8 }] },
  gained: { as: 'collect', lufs: -22, hits: [{ from: 'collect', pitch: semis(-1), db: -3, len: 0.3 }, { from: 'collect', at: 0.11, pitch: semis(4) }] },
  lead: { as: 'collect', lufs: -20.5, hits: [{ from: 'collect', pitch: semis(-1), db: -4, len: 0.3 }, { from: 'collect', at: 0.1, pitch: semis(3), db: -2, len: 0.3 }, { from: 'collect', at: 0.2, pitch: semis(7) }, { from: 'objective', at: 0.2, db: -6 }] },
  lost: { as: 'waypoint', lufs: -23, hits: [{ from: 'countdown', pitch: semis(5), db: -2, len: 0.25, dull: 2500 }, { from: 'countdown', at: 0.14, pitch: semis(0), dull: 1400 }] },
  tip: { as: 'waypoint', lufs: -24, hits: [{ from: 'waypoint' }, { from: 'waypoint', at: 0.12, pitch: semis(5), db: -2 }] },
  stunt: { as: 'collect', lufs: -24, hits: [{ from: 'collect', pitch: semis(2) }, { from: 'whoosh_post', pitch: 1.1, db: -6 }] },
  stretch: { as: 'objective', lufs: -20.5, hits: [{ from: 'objective' }, { from: 'countdown', db: -4 }, { from: 'countdown', at: 0.22, pitch: semis(3), db: -4 }] },
  line: { as: 'countdown_go', lufs: -19, hits: [{ from: 'countdown_go' }, { from: 'hit_mass', pitch: 0.75, db: -8, dull: 300 }, { from: 'whoosh_car', pitch: 0.9, db: -8 }] },
  tick: { as: 'timer_tick', lufs: -25, hits: [{ from: 'timer_tick' }, { from: 'countdown', pitch: semis(5), db: -6, len: 0.2 }] },
} satisfies Record<string, Recipe>;
export type HitName = keyof typeof RECIPES;

const RATE = 32000;
const TRIM = 2;
const CORE = ['countdown', 'countdown_go', 'checkpoint', 'collect', 'objective', 'waypoint', 'timer_tick'];
const EXTRA = ['whoosh_post', 'whoosh_car', 'whoosh_heavy', 'hit_mass'];

export class Hits {
  private readonly m: Mixer;
  private readonly takes = new Map<string, Clip>();
  private readonly made = new Map<HitName, Variant>();

  constructor(m: Mixer) { this.m = m; }

  gather() {
    const clips = this.m.clips;
    if (!clips) return;
    for (const n of [...CORE, ...EXTRA]) {
      if (this.takes.has(n) || !clips.has(n)) continue;
      const c = clips.get(SOUNDS.get(n)!)?.[0];
      if (!c || c.buffer.duration > 3) continue;
      this.takes.set(n, c);
      for (const k of this.made.keys()) if ((RECIPES[k] as Recipe).hits.some((h) => h.from === n)) this.made.delete(k);
    }
  }

  get(k: HitName): Variant | null {
    let v = this.made.get(k);
    if (v) return v;
    const r: Recipe = RECIPES[k];
    if (!this.takes.has(r.hits[0].from)) return null;
    const parts = r.hits.flatMap((h) => {
      const c = this.takes.get(h.from);
      if (!c) return [];
      const x = render(c, h);
      return [{ at: h.swell ? Math.max(0, Math.round(SWELL * RATE) - x.length) : Math.round((h.at ?? 0) * RATE), x }];
    });
    const y = new Float32Array(Math.max(...parts.map((p) => p.at + p.x.length)));
    for (const p of parts) for (let i = 0; i < p.x.length; i++) y[p.at + i] += p.x[i];
    const peak = peakOf(y);
    if (!(peak > 1e-4)) return null;
    const l = loudnessOf([y], RATE).momentary;
    v = { buffer: this.m.buffer({ rate: RATE, ch: [y] }), gain: clamp(Math.min(10 ** ((r.lufs - TRIM - l) / 20), 0.9 / peak), 0.02, 20), authored: true };
    this.made.set(k, v);
    return v;
  }

  prepare(...names: HitName[]) { for (const n of names) this.get(n); }
}

function loudest(b: AudioBuffer) {
  return withSlice(b, 0, 0, b.length, (x) => {
    const w = Math.max(1, Math.round(b.sampleRate * 0.05));
    let best = 0, at = 0;
    for (let i = 0; i + w <= x.length; i += w) { let e = 0; for (let j = i; j < i + w; j++) e += x[j] * x[j]; if (e > best) { best = e; at = i; } }
    return at;
  });
}

function render(c: Clip, h: Hit) {
  const b = c.buffer, src = b.sampleRate, pitch = h.pitch ?? 1, g = c.gain * 10 ** ((h.db ?? 0) / 20);
  const skip = h.swell ? Math.min(b.length - 1, loudest(b)) : 0;
  const n = Math.min(b.length - skip, Math.round((h.len ?? 2) * src * pitch)), len = Math.max(1, Math.floor((n / src / pitch) * RATE));
  const y = new Float32Array(len);
  withSlice(b, 0, skip, n, (x) => {
    const step = (src / RATE) * pitch;
    for (let i = 0; i < len; i++) {
      const p = i * step, j = Math.min(n - 1, Math.floor(p)), f = p - j;
      y[h.swell ? len - 1 - i : i] = (x[j] + ((x[j + 1] ?? x[j]) - x[j]) * f) * g;
    }
  });
  if (h.dull) {
    const a = 1 - Math.exp((-2 * Math.PI * h.dull) / RATE);
    let s = 0, t = 0;
    for (let i = 0; i < len; i++) { s += a * (y[i] - s); t += a * (s - t); y[i] = t; }
  }
  if (h.swell) {
    for (let i = 0; i < len; i++) y[i] *= (i / len) ** 1.5;
    const end = Math.min(len, RATE * 0.02);
    for (let i = 0; i < end; i++) y[len - 1 - i] *= i / end;
  } else if (h.len) {
    const tail = Math.floor(len * 0.5);
    for (let i = 0; i < tail; i++) y[len - 1 - i] *= i / tail;
  }
  return y;
}
