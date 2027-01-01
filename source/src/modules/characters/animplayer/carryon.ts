import type { Baked } from '../anims.ts';
import type { Layer } from '../motion.ts';

const EMOTES = new Set(['cheer_jump', 'look_around', 'phone_call']);
const HANDOVER = 0.12;

export const givesWay = (c: Baked, gesture: boolean) => gesture || EMOTES.has(c.clip.name);

export interface Carried { from: number; shown: number; out: number }

export function carryOn(clip: Baked, at: number, length: number, rate: number, shown: number): Layer | null {
  if (length - at < HANDOVER) return null;
  const u = (at * rate) / clip.clip.dur;
  const carried = { from: at, shown, out: Math.min(0.25, length / 3, length - at) };
  return { clip, at, row: clip.start + (clip.clip.loop ? u % 1 : Math.min(u, 1)) * clip.frames, w: carriedWeight(carried, at, length), rate, length, carried };
}

export function carriedWeight(c: Carried, at: number, length: number) {
  const since = Math.min(1, Math.max(0, (at - c.from) / HANDOVER)), end = Math.min(1, Math.max(0, (length - at) / c.out));
  const w = (c.shown + (1 - c.shown) * since) * end;
  return w * w * (3 - 2 * w);
}
