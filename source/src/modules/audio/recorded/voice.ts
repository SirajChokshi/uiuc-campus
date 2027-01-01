import type { SayKind } from '../../pedestrians/api.ts';
import type { Register } from '../mixer.ts';

export function speaker(id: number): { voice: Register; pitch: number } {
  const h = Math.imul(Math.abs(Math.trunc(id)) + 1, 0x9e3779b1) >>> 0;
  return { voice: (h >>> 16) & 1 ? 'high' : 'low', pitch: 0.95 + ((h >>> 20) % 11) * 0.01 };
}

const LAUGH = /(^|[^a-z])(ha){2,}h?\b|^ha[!,.]/i;

export const spacing = (kind: SayKind | undefined, roll: number) => (kind === 'chatter' ? 3 + roll * 4 : 1 + roll * 0.8);

export function spoken(text: string, kind: SayKind | undefined, id: number, roll = 1): { name: string; voice: Register; pitch: number; volume: number; range: number } {
  const who = speaker(id);
  if (kind === 'panic' && roll < 0.3) return { name: 'scream', ...who, volume: 1, range: 8 };
  if (LAUGH.test(text)) return { name: 'life_laugh', ...who, volume: kind === 'chatter' ? 0.7 : 1.1, range: 5 };
  const volume = kind === 'chatter' ? 0.75 : kind === 'greet' || !kind ? 0.85 : 1.05;
  return text.length > 60 ? { name: 'life_talk', ...who, volume, range: 5 } : { name: 'chatter', ...who, volume, range: 5 };
}
