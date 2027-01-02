import { WORLD } from '../../motionfx/controls.ts';

export interface Talker {
  seed: number; x: number; y: number; z: number;
  at: number; spoke: number;
  beats: number;
  up: number;
  low: number; high: number; rising: boolean;
}

const talkers: Talker[] = [];

export function present(seed: number, x: number, y: number, z: number): Talker {
  const T = WORLD.time;
  let s: Talker | undefined;
  for (const o of talkers) if (o.seed === seed) { s = o; break; }
  if (!s) {
    if (talkers.length >= 32) {
      let i = 0;
      for (let j = 1; j < talkers.length; j++) if (talkers[j].at < talkers[i].at) i = j;
      talkers.splice(i, 1);
    }
    talkers.push((s = { seed, x, y, z, at: T, spoke: -99, beats: 0, up: 0, low: 0, high: 0, rising: true }));
  }
  s.x = x; s.y = y; s.z = z; s.at = T;
  return s;
}

export function speak(s: Talker, up: number) {
  if (WORLD.time - s.spoke > 0.5) { s.low = s.high = up; s.rising = true; }
  s.spoke = WORLD.time; s.up = up;
  if (s.rising) {
    s.high = Math.max(s.high, up);
    if (s.high - up > 0.04) { if (s.high - s.low > 0.06) s.beats++; s.rising = false; s.low = up; }
  } else {
    s.low = Math.min(s.low, up);
    if (up - s.low > 0.04) { s.rising = true; s.high = up; }
  }
}

export const speaking = (s: Talker) => WORLD.time - s.spoke < 0.3;
export const here = (s: Talker) => WORLD.time - s.at < 0.5 && WORLD.time >= s.at;

export function partnerNear(seed: number, x: number, z: number, reach: number): Talker | null {
  let best: Talker | null = null, near = reach;
  for (const s of talkers) {
    if (s.seed === seed || !here(s)) continue;
    const d = Math.hypot(s.x - x, s.z - z) - (speaking(s) ? 0.5 : 0);
    if (d < near) { near = d; best = s; }
  }
  return best;
}
