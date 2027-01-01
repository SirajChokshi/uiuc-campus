import type { ART } from '../types.ts';

export type Art = (typeof ART)[number];

export type Who = 'mom' | 'teddy' | 'crew' | 'anika' | 'rafa' | 'zoe';

export type Trigger =
  | 'welcome' | 'catchup'
  | 'level' | 'busted' | 'escaped' | 'gold' | 'photo' | 'found' | 'bought' | 'storm' | 'night'
  | 'lost' | 'wiped' | 'squirrel' | 'skate' | 'keepsake'
  | 'idle'
  | 'open'
  | 'snap';

export type Say = string | readonly string[];

export type Turn = readonly [say: string, back: Say, next?: readonly Turn[]];

export interface Exchange {
  id: string;
  on: Trigger;
  who: Who;
  min?: number;
  max?: number;
  tag?: string;
  say?: string;
  at?: RegExp;
  near?: number;
  open: Say;
  art?: Art;
  turns?: readonly Turn[];
}

export const bubbles = (s: Say): readonly string[] => (typeof s === 'string' ? [s] : s);
