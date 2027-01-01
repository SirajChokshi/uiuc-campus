import type { BrawlClip, BrawlMove } from '../../characters/api.ts';
import type { MeleeMove, MeleeStyle } from '../melee/api.ts';
import { FOE_MOVES, type Move } from '../melee/rules.ts';

export type Kind = 'straight' | 'hook' | 'left' | 'body' | 'uppercut' | 'counter' | 'haymaker' | 'breaker';

export interface Strike extends Move {
  kind: Kind;
  pace: number;
  risk: number;
  take?: string;
}

const S = (kind: Kind, name: MeleeMove, clip: BrawlClip, pace: number, whip: number, back: number, h: [number, number, number, number], risk: number, o: Partial<Strike> = {}): Strike =>
  ({ kind, name, clip, pace, risk, windup: pace - whip, impact: pace, chain: pace + back * 0.8, recover: pace + back, total: pace + back + 0.15, damage: h[0], poise: 30, force: h[1], stop: h[2], push: h[3], across: 0, zone: 'head', heavy: false, ...o });
const from = (kind: Kind, i: number, damage: number, risk: number): Strike => ({ ...FOE_MOVES[i], kind, damage, risk, pace: FOE_MOVES[i].impact });

export const BLOWS: Record<Kind, Strike> = {
  straight: from('straight', 0, 1, 0.9),
  hook: from('hook', 1, 1.3, 1.05),
  left: from('left', 2, 1.25, 1.05),
  body: from('body', 3, 1.1, 0.95),
  uppercut: from('uppercut', 4, 1.4, 1.25),
  counter: S('counter', 'cross', 'enemy_jab', 0.42, 0.11, 0.4, [0.9, 0.55, 0.07, 0.3], 0.95, { take: 'enemy_counter' }),
  haymaker: S('haymaker', 'haymaker', 'haymaker', 0.8, 0.16, 0.8, [1.7, 1, 0.14, 0.8], 1.7, { across: -0.6, heavy: true, take: 'enemy_haymaker' }),
  breaker: S('breaker', 'body', 'body_right', 0.56, 0.14, 0.5, [0.9, 0.7, 0.09, 0.5], 1.2, { zone: 'body', take: 'enemy_shove' }),
};

export const strikeOf = (m: Move): Strike | undefined => { const k = (m as Partial<Strike>).kind; return k && BLOWS[k]; };

export function taken(b: BrawlMove, m: Move, counter = false): BrawlMove {
  const s = strikeOf(m), take = s?.take ?? (counter && s?.kind === 'left' ? 'counter_hook' : undefined);
  return take ? { ...b, take } : b;
}

type Guard = { cost: number; chip: number; broke: boolean; riposte: boolean };
export function breaks(m: Move, stamina: number, damage: number, g: Guard): Guard {
  return strikeOf(m)?.kind === 'breaker' ? { cost: stamina, chip: damage * 0.8, broke: true, riposte: false } : g;
}

type Line = readonly Kind[];
export interface Repertoire {
  single: Line;
  strings: readonly Line[];
  answer: Kind; own: number;
  follow: Line;
  string: number; hold: number; pace: number;
  chase: number; press: number;
}

export const STYLES: Record<MeleeStyle, Repertoire> = {
  brawler: {
    single: ['straight', 'hook', 'left', 'straight', 'hook', 'body', 'uppercut', 'haymaker'],
    strings: [['straight', 'hook'], ['straight', 'left'], ['hook', 'left'], ['body', 'uppercut'], ['body', 'hook', 'left'], ['straight', 'left', 'haymaker']],
    answer: 'hook', own: 0.25, follow: ['left', 'body'],
    string: 1, hold: 1, pace: 1, chase: 0.7, press: 0.6,
  },
  scrapper: {
    single: ['left', 'hook', 'straight', 'left', 'hook', 'body', 'left', 'haymaker'],
    strings: [['left', 'hook'], ['hook', 'left'], ['straight', 'body'], ['hook', 'left', 'hook'], ['left', 'hook', 'left'], ['straight', 'left', 'uppercut']],
    answer: 'left', own: 0.3, follow: ['hook', 'straight'],
    string: 1.35, hold: 0.4, pace: 0.9, chase: 0.85, press: 0.85,
  },
  bruiser: {
    single: ['hook', 'uppercut', 'hook', 'uppercut', 'left', 'haymaker', 'haymaker'],
    strings: [['left', 'uppercut'], ['body', 'haymaker'], ['hook', 'left'], ['straight', 'uppercut'], ['hook', 'left', 'haymaker']],
    answer: 'uppercut', own: 0.4, follow: ['left'],
    string: 0.75, hold: 0.9, pace: 1.06, chase: 0.6, press: 0.7,
  },
  shell: {
    single: ['body', 'uppercut', 'body', 'body', 'straight', 'left', 'uppercut', 'body', 'haymaker'],
    strings: [['body', 'uppercut'], ['body', 'hook'], ['straight', 'body'], ['straight', 'body', 'uppercut'], ['body', 'hook', 'uppercut']],
    answer: 'body', own: 0.35, follow: ['uppercut', 'hook'],
    string: 0.9, hold: 1, pace: 1, chase: 0.6, press: 0.5,
  },
  slick: {
    single: ['straight', 'left', 'straight', 'straight', 'body', 'hook', 'straight', 'left', 'haymaker'],
    strings: [['straight', 'straight'], ['straight', 'left'], ['left', 'uppercut'], ['straight', 'straight', 'hook'], ['left', 'straight', 'uppercut']],
    answer: 'left', own: 0.2, follow: ['straight', 'hook'],
    string: 1, hold: 1.7, pace: 0.97, chase: 0.7, press: 0.6,
  },
  thief: {
    single: ['body', 'straight', 'left', 'body', 'straight', 'body', 'hook', 'left', 'haymaker'],
    strings: [['straight', 'body'], ['body', 'hook'], ['body', 'body'], ['body', 'straight', 'left'], ['straight', 'body', 'haymaker']],
    answer: 'body', own: 0.3, follow: ['hook', 'straight'],
    string: 1.1, hold: 1.4, pace: 0.95, chase: 0.65, press: 0.7,
  },
};

export const repertoire = (style: string): Repertoire => (Object.hasOwn(STYLES, style) ? STYLES[style as MeleeStyle] : STYLES.brawler);
