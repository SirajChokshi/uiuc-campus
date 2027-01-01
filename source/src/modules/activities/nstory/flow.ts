import { about } from './persona.ts';
export const readTime = (full: number) => Math.min(2.4, Math.max(1.5, full * 0.6));

export function linger(full: number, left: number) {
  return left > 0 ? Math.max(0, Math.min(left, readTime(full) - (full - left))) : 0;
}

export function roomToAsk(tricks: readonly (readonly [number, string])[], lead: number, speed: number) {
  const next = tricks.find(([, k]) => k !== 'swag');
  return !next || next[0] - lead > Math.max(speed, 10) * 9;
}

const MORE: Record<string, string[]> = {
  [about('chip', 'Bea: {He}’s leaving us behind! Hurry. Casually.')]: ['Bea: That SUV is now a dot with an ego.', 'Bea: Gerald, pretend there’s brunch at the end. There is!'],
  [about('chip', 'Bea: Too eager! Give {him} some mystery!')]: ['Bea: Back off. We are aloof. We are an enigma.', 'Bea: Darling, tailgating is not networking.'],
};

export function again(line: string, n: number) {
  const all = [line, ...(MORE[line] ?? [])];
  return all[n % all.length];
}
