
import { smooth } from '../../weather.ts';
import { confidence, rank, type Entry } from './catalog.ts';

export interface Spell {
  name: string;
  elev: number;
  cover: number;
  side: number;
  fits(e: Entry): boolean;
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (y: number) => (Math.asin(Math.max(-1, Math.min(1, y))) * 180) / Math.PI;

const DAY_FROM = -7, DAY_FULL = -3;

export const FAIR: Spell = { name: 'fair', elev: 20, cover: 0.4, side: -0.5, fits: (e) => e.light === 'sun' && e.elev > 15 && e.cover >= 0.2 && e.cover <= 0.45 };
export const CLOUDY: Spell = { name: 'cloudy', elev: 40, cover: 0.6, side: 0, fits: (e) => e.light === 'sun' && e.elev > 15 && e.cover > 0.45 && e.cover < 0.8 };
export const GREY: Spell = { name: 'grey', elev: 30, cover: 1, side: 0, fits: (e) => e.light === 'none' && e.cover > 0.95 };
export const SPELLS: Spell[] = [FAIR, CLOUDY, GREY];

export function share(sunY: number, _cover: number, fog: number): number {
  return smooth(DAY_FROM, DAY_FULL, deg(sunY)) * (1 - smooth(0.008, 0.014, fog));
}

export const thinning = (sunY: number) => smooth(-1, -5, deg(sunY)) * 0.6;

export function spellAt(cover: number, held: Spell | null = null): Spell {
  const edge = held === CLOUDY ? 0.5 : held === FAIR ? 0.58 : 0.54, deck = held === GREY ? 0.78 : held === CLOUDY ? 0.86 : 0.82;
  return cover > deck ? GREY : cover > edge ? CLOUDY : FAIR;
}

export function skyFor(spell: Spell, entries: Entry[]): Entry | null {
  const p = rank(entries.filter((e) => !e.indoor && spell.fits(e)), { sunY: Math.sin(rad(spell.elev)), side: spell.side, cover: spell.cover })[0];
  return p && confidence(p.miss) > 0.5 ? p.entry : null;
}
