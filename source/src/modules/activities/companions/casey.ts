import type { V3 } from '../../../core/physics.ts';

export const CASEY_ID = '4127#ff5f05';

export type CaseyDoing = 'waiting' | 'greeting' | 'talking' | 'following' | 'racing';

export interface CaseyLine {
  speaker: string;
  text: string;
  seconds: number;
  left: number;
}

export type CaseyWalkOff = 'goodbye' | 'walking';

export interface CaseyLandmark { name: string; at: V3 }

export interface CaseyNow {
  id: typeof CASEY_ID;
  doing: CaseyDoing;
  speaking: boolean;
  with: boolean;
  at: V3;
  ahead: V3[];
  actor: object | null;
  line: CaseyLine | null;
  landmark: CaseyLandmark | null;
  holdsDrink: boolean;
  gaveDrink: number | null;
  leaving: boolean;
  speed: number;
  stop: V3 | null;
  walkOff: CaseyWalkOff | null;
}

const owners: { owner: object; read: () => CaseyNow | null }[] = [];

export function showCasey(owner: object, read: () => CaseyNow | null, last = false) {
  const k = { owner, read };
  if (last) owners.unshift(k); else owners.push(k);
  return () => { const i = owners.indexOf(k); if (i >= 0) owners.splice(i, 1); };
}

export function exposeCasey(service: object | null | undefined) {
  if (service && !Object.hasOwn(service, 'caseyNow')) Object.defineProperty(service, 'caseyNow', { value: caseyNow, configurable: true });
}

export function caseyNow(): CaseyNow | null {
  for (let i = owners.length - 1; i >= 0; i--) {
    const k = owners[i].read();
    if (k) return k;
  }
  return null;
}
