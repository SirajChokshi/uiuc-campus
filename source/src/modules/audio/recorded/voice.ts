import type { SayKind } from '../../pedestrians/api.ts';
import { decideGender, type Gender } from '../../characters/api.ts';
import { lineSpeaker, speakerFor, type Speaker } from '../voice/speakers.ts';

export const speaker = (id: number, who?: Gender | object | null): Speaker => speakerFor(id, who);

const LAUGH = /(^|[^a-z])(ha){2,}h?\b|^ha[!,.]/i;

export const spacing = (kind: SayKind | undefined, roll: number) => (kind === 'chatter' ? 3 + roll * 4 : 1 + roll * 0.8);

const lineOf = (p: object) => {
  const { gender, voice } = p as { gender?: Gender; voice?: unknown };
  return { ped: p, gender, voice };
};

export function spoken(text: string, kind: SayKind | undefined, of: Speaker | number, roll = 1, person?: object): Speaker & { name: string; volume: number; range: number } {
  const who = typeof of !== 'number' ? of : person ? lineSpeaker(undefined, lineOf(person), null, of) : speaker(of, decideGender({ seed: of }));
  if (kind === 'panic' && roll < 0.3) return { name: 'scream', ...who, volume: 1, range: 8 };
  if (LAUGH.test(text)) return { name: 'life_laugh', ...who, volume: kind === 'chatter' ? 0.7 : 1.1, range: 5 };
  const volume = kind === 'chatter' ? 0.75 : kind === 'greet' || !kind ? 0.85 : 1.05;
  return text.length > 60 ? { name: 'life_talk', ...who, volume, range: 5 } : { name: 'chatter', ...who, volume, range: 5 };
}
