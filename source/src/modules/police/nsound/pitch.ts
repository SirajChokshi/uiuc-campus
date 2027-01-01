import { mulberry, Synth } from '../../audio/dsp.ts';
import { babble } from '../../audio/instruments.ts';
import { voiceOf, type Gender } from '../../characters/api.ts';
import { filter, ingredient, RATE } from './kit.ts';

const STEP = 4, LOW = 75, HIGH = 350;

export function pitchOf(x: Float32Array): number | null {
  const y = filter(x.slice(), 'lp', 1200, 0.7), rate = RATE / STEP, n = Math.floor(y.length / STEP);
  const z = new Float32Array(n);
  for (let i = 0; i < n; i++) z[i] = y[i * STEP];
  const win = Math.round(rate * 0.04), lo = Math.floor(rate / HIGH), hi = Math.ceil(rate / LOW), found: number[] = [];
  const r = new Float32Array(hi + 2);
  const stride = Math.max(win, Math.floor((n - win - hi) / 24));
  for (let at = 0; at + win + hi + 1 < n; at += stride) {
    let top = 0;
    for (let k = lo - 1; k <= hi + 1; k++) {
      let ab = 0, aa = 0, bb = 0;
      for (let i = 0; i < win; i++) { const a = z[at + i], b = z[at + i + k]; ab += a * b; aa += a * a; bb += b * b; }
      r[k] = aa > 1e-5 && bb > 1e-5 ? ab / Math.sqrt(aa * bb) : 0;
      if (k >= lo && k <= hi && r[k] > top) top = r[k];
    }
    if (top < 0.5) continue;
    for (let k = lo; k <= hi; k++) {
      if (r[k] < top * 0.85 || r[k] < r[k - 1] || r[k] < r[k + 1]) continue;
      const d = r[k - 1] - 2 * r[k] + r[k + 1], o = d < 0 ? (0.5 * (r[k - 1] - r[k + 1])) / d : 0;
      found.push(rate / (k + o));
      break;
    }
  }
  if (found.length < 3) return null;
  found.sort((a, b) => a - b);
  return found[found.length >> 1];
}

export function generated(gender: Gender, seed: string | number) {
  const v = voiceOf(gender, seed), s = new Synth(2.2, mulberry(Math.floor(v.variant * 1e6), 'police-voice'), RATE);
  babble(s, 0, 2.2, v.hz * 1.03, 1);
  return { x: ingredient(s.buf, RATE), hz: v.hz };
}
