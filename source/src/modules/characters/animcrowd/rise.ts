import type { Baked } from '../anims.ts';
import type { Anim } from '../api.ts';

const OFF_GROUND = 0.8;
const low = (c: Baked) => c.clip.name.startsWith('sit_ground');

export function riseFade(dur: number, cur: Baked, next: Baked, from: Baked, fade: number, fadeDur: number, anim: Anim) {
  if (low(next) || !(anim === 'idle' || anim === 'walk' || anim === 'run' || anim === 'sprint')) return dur;
  if (low(cur)) return Math.max(dur, OFF_GROUND);
  if (fade < 1 && low(from)) return Math.max(dur, (1 - fade) * fadeDur);
  return dur;
}
