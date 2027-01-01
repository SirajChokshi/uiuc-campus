import { clamp, peakOf } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Clip, Mixer, PlayOpts, Variant, Voice } from '../mixer.ts';
import type { SoundDef } from '../catalog.ts';
import { withChannel } from '../samples.ts';
import { loudnessOf } from './meter.ts';

interface Answer {
    from: string[];
    lufs: number;
  pitch?: number;
    len?: number; tail?: number;
}

const SUCCESS: Answer = { from: ['cheer', 'notify', 'select'], lufs: -23, len: 2.8, tail: 0.6 };
const TRIUMPH: Answer = { ...SUCCESS, lufs: -21.5, len: 3.6 };
const FAIL: Answer = { from: ['ooh', 'back'], lufs: -25, len: 2.2, tail: 0.45 };

const ANSWERS: Record<string, Answer> = {
  activity_success: SUCCESS, activity_fail: FAIL,
  medal_bronze: { from: ['notify', 'cash'], lufs: -27, pitch: 0.75 },
  medal_silver: { from: ['notify', 'cash'], lufs: -26, pitch: 0.84 },
  medal_gold: { from: ['notify', 'cash'], lufs: -25, pitch: 1 },
};

const LATE = 0.8;

export class Feedback {
  private m: Mixer;
  private made = new Map<Answer, Variant[]>();
  private asked = new Set<string>();
  private last = new Map<string, number>();
  private turn = 0;

  constructor(m: Mixer) { this.m = m; }

  private source(a: Answer) { return a.from.find((n) => SOUNDS.has(n) && this.m.hasClip(n)); }

  ready() {
    for (const a of [SUCCESS, FAIL, ANSWERS.medal_gold]) {
      const n = this.source(a);
      if (n && !this.asked.has(n)) { this.asked.add(n); this.m.clips!.get(SOUNDS.get(n)!, () => {}); }
    }
  }

  has(name: string) { return Object.hasOwn(ANSWERS, name); }

  play(def: SoundDef, o: PlayOpts, big = false): Voice | null {
    if (!this.has(def.name)) return null;
    const a = big && def.name === 'activity_success' ? TRIUMPH : ANSWERS[def.name];
    const name = this.source(a), clips = this.m.clips;
    if (!name || !clips) return null;
    const now = this.m.ac.currentTime, due = now + (o.delay ?? 0);
    if (!o.force && Math.abs(due - (this.last.get(def.name) ?? -9)) < Math.max(def.gap, 0.5)) return null;
    this.last.set(def.name, due);
    const from = SOUNDS.get(name)!;
    const fire = (list: Clip[]) => {
      if (!list.length) return null;
      let pool = this.made.get(a);
      if (!pool?.length) this.made.set(a, (pool = list.slice(0, 3).map((c) => this.cut(c, a)).filter((v): v is Variant => !!v)));
      const v = pool[this.turn++ % (pool.length || 1)];
      if (!v) return null;
      const delay = Math.max(0, due - this.m.ac.currentTime);
      this.m.ducking.event({ name: 'notify', bus: 'ui', dur: v.buffer.duration, level: 0.8 }, delay);
      return this.m.start(def, v, { ...o, delay, pitch: a.pitch ?? 1 });
    };
    const list = clips.get(from, () => { if (this.m.ac.currentTime - now < LATE) fire(clips.get(from) ?? []); });
    return list ? fire(list) : null;
  }

  private cut(c: Clip, a: Answer): Variant | null {
    const b = c.buffer, rate = b.sampleRate;
    const [peak, at] = withChannel(b, 0, (first) => {
      const top = peakOf(first);
      let i = 0;
      if (top >= 1e-3 && a.len && b.duration > a.len * 0.6) { while (i < b.length / 2 && Math.abs(first[i]) < top * 0.08) i++; i = Math.max(0, i - Math.round(rate * 0.03)); }
      return [top, i];
    });
    if (peak < 1e-3) return null;
    const n = Math.min(b.length - at, Math.round((a.len ?? 2) * rate)), long = n > rate;
    const inn = long ? rate * 0.06 : 1, out = long ? n * (a.tail ?? 0.4) : Math.min(n, rate * 0.01);
    const ch = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, k) => {
      const y = new Float32Array(n);
      b.copyFromChannel(y, k, at);
      for (let i = 0; i < inn; i++) y[i] *= i / inn;
      for (let i = 0; i < out; i++) y[n - 1 - i] *= (i / out) ** 1.5;
      return y;
    });
    const l = loudnessOf(ch, rate).momentary;
    return { buffer: this.m.buffer({ rate, ch }), gain: clamp(Math.min(10 ** ((a.lufs - l) / 20), 0.9 / peak), 0.03, 8), authored: true };
  }
}
