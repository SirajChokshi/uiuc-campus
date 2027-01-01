import type { Clip } from '../anims.ts';
import { borrowed, type Take } from '../melee/clips.ts';

export function tumbled(name: string, base: (name: string) => Clip | undefined): Take | undefined {
  const m = /^(knockdown|getup)_(forward|left|right)$/.exec(name);
  if (!m) return undefined;
  const fall = base(`tumble_${m[2]}`), rise = base(`tumble_${m[2]}_up`);
  if (!fall || !rise) return undefined;
  const k = m[1] === 'knockdown' ? borrowed(fall, fall.impact ?? fall.dur * 0.56)! : borrowed(rise, 0)!;
  return { ...k, aimed: true };
}
