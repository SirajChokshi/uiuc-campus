import type { V3 } from '../../core/physics.ts';
import { SOUNDS } from './library.ts';
import type { Mixer, Voice } from './mixer.ts';

const CHANGES = [[4, 2, 0, -5], [0, 4, 2, -5], [0, 2, 4, 0], [4, 0, 2, -5], [-5, 2, 4, 0]];

export interface Strike { t: number; semi: number; vol: number }

export function chimeScore(hour: number, budget = Infinity): Strike[] {
  const full = budget > 60;
  const changes = full ? [1, 2, 3, 4] : [4];
  const beat = full ? 0.85 : 0.7, out: Strike[] = [];
  let t = 0;
  for (const c of changes) { CHANGES[c].forEach((semi, i) => { out.push({ t, semi, vol: 0.8 }); t += i === 3 ? beat * 3 : beat; }); }
  t += beat;
  const strokes = Math.max(1, Math.min(((Math.round(hour) % 12) + 12) % 12 || 12, full ? 12 : 4));
  for (let i = 0; i < strokes; i++) { out.push({ t, semi: -12, vol: 1 }); t += full ? 2.4 : 1.9; }
  return out;
}

export const CHIME_RANGE = 160;

export function ringChimes(m: Mixer, hour: number, at: V3 | null, budget: number, onStart: (v: Voice[]) => void, volume = 1) {
  const def = SOUNDS.get('bell')!;
  if (at && m.dist(at) > CHIME_RANGE * 14) return;
  m.load(def, (v) => {
    const voices = chimeScore(hour, budget).map((s) => m.start(def, v, { at, range: CHIME_RANGE, delay: s.t + 0.02, pitch: 2 ** (s.semi / 12), volume: s.vol * volume * 0.8, outside: true }));
    onStart(voices);
  });
}

export const CONCERT_AT = 12 + 50 / 60;

export function ringConcert(m: Mixer, at: V3, onStart: (v: Voice[]) => void) {
  const def = SOUNDS.get('chimes_concert')!;
  m.load(def, (v) => onStart([m.start(def, v, { at, range: CHIME_RANGE, volume: 1, outside: true })]));
}
