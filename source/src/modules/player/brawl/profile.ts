import { buildOf, suited, type Build } from '../entry-attack/build.ts';
import type { MeleeStyle } from '../melee/api.ts';
import { STREET, TIERS, clamp, type Tier } from '../melee/rules.ts';
import type { Level, Profile, Who } from './api.ts';

type Knobs = Omit<Profile, 'level' | 'style' | 'tier'>;
interface Grade extends Knobs { health: number; damage: number; gap: [number, number]; lead: number; floor: number; window: number; wear: number; graze: number }

export const FAIR = 0.42;

const LEVELS: Record<Level, Grade> = {
  easy: { health: 140, damage: 7.5, gap: [1.0, 1.7], lead: 1.15, floor: 0.58, window: 0.46, wear: 16, graze: 0.4, block: 0.3, dodge: 0.1, patience: 3, counter: 0.5, opening: 1.3, worth: 3, string: 0.15, most: 2, trick: 0.08, keep: 1.5, drift: 0.7, tough: 1 },
  street: { health: 195, damage: 11.5, gap: [0.5, 0.9], lead: 1.08, floor: 0.52, window: 0.3, wear: 22, graze: 0.75, block: 0.3, dodge: 0.12, patience: 3, counter: 0.65, opening: 1.2, worth: 3, string: 0.25, most: 2, trick: 0.22, keep: 1.5, drift: 0.8, tough: 1 },
  normal: { health: 195, damage: 10.5, gap: [0.7, 1.3], lead: 1.04, floor: 0.5, window: 0.3, wear: 26, graze: 0.8, block: 0.3, dodge: 0.15, patience: 3, counter: 0.7, opening: 1.15, worth: 3, string: 0.3, most: 2, trick: 0.28, keep: 1.5, drift: 0.85, tough: 1 },
  hard: { health: 200, damage: 14, gap: [0.5, 1.0], lead: 0.98, floor: 0.46, window: 0.3, wear: 30, graze: 0.85, block: 0.5, dodge: 0.32, patience: 2, counter: 0.85, opening: 1.0, worth: 3, string: 0.45, most: 3, trick: 0.3, keep: 1.5, drift: 0.95, tough: 1 },
};

interface Bend {
  health?: number; damage?: number; rest?: number; warn?: number; open?: number; wear?: number;
  block?: number; dodge?: number; counter?: number; string?: number; trick?: number;
  patience?: number; most?: number; worth?: number;
  keep?: number; drift?: number;
  vary?: number; delay?: number;
}

const STYLES: Record<MeleeStyle, Bend> = {
  brawler: {},
  scrapper: { health: 1.05, damage: 0.8, rest: 0.5, warn: 0.84, open: 0.85, wear: 0.7, block: -0.15, dodge: -0.05, string: 0.6, most: 1, keep: 1.2, drift: 1.2 },
  bruiser: { health: 1.1, damage: 1.35, rest: 1.3, warn: 1.45, open: 1.2, wear: 1.3, block: -0.2, dodge: -0.4, string: -1, most: -1, trick: -0.15, keep: 1.35, drift: 0.25 },
  shell: { health: 0.95, damage: 0.9, rest: 1.5, open: 1.1, block: 0.6, dodge: -0.4, patience: -1, string: -0.3, keep: 1.55, drift: 0.5 },
  slick: { health: 0.9, damage: 0.85, rest: 1.2, block: -0.2, dodge: 0.6, counter: 0.4, trick: -0.1, keep: 1.75, drift: 1.4 },
  thief: { health: 0.85, damage: 0.8, rest: 1.1, warn: 0.95, dodge: 0.3, counter: 0.2, string: 0.1, trick: 0.35, keep: 1.9, drift: 1.5, vary: 0.2, delay: 0.45 },
};

export const STYLE_NAMES = Object.keys(STYLES) as MeleeStyle[];
const DEALT: readonly MeleeStyle[] = ['brawler', 'scrapper', 'bruiser', 'shell', 'slick'];

let deck: MeleeStyle[] = [], last: MeleeStyle | null = null;
const known = new WeakMap<object, MeleeStyle>();

export function deal(rng: () => number, build?: Build | null): MeleeStyle {
  if (build) return (last = suited(DEALT.filter((s) => s !== last), build, rng()));
  if (!deck.some((s) => s !== last)) deck = DEALT.slice();
  const open = deck.filter((s) => s !== last), s = open[Math.floor(rng() * open.length) % open.length];
  deck = deck.filter((d) => d !== s);
  return (last = s);
}

function styleFor(w: Who): MeleeStyle {
  const asked = w.opts.style;
  if (asked && STYLE_NAMES.includes(asked)) return (last = asked);
  const who = (w.body as { a?: object }).a ?? w.body, had = known.get(who);
  if (had) return (last = had);
  const s = deal(w.rng, buildOf(w.body));
  known.set(who, s);
  return s;
}

const marked = new WeakSet<Tier>();
export const minded = (t: Tier) => marked.has(t);

export function profileOf(level: Level, style: MeleeStyle): Profile {
  const L = LEVELS[level], S = STYLES[style], base = level === 'street' ? STREET : TIERS[level];
  const c = (k: 'block' | 'dodge' | 'counter' | 'string' | 'trick') => clamp(L[k] + (S[k] ?? 0), 0, 1);
  const warn = S.warn ?? 1, rest = S.rest ?? 1;
  const tier: Tier = {
    ...base, health: Math.round(L.health * (S.health ?? 1)), damage: L.damage * (S.damage ?? 1),
    gap: [L.gap[0] * rest, L.gap[1] * rest], lead: L.lead * warn, floor: Math.max(FAIR, L.floor * warn),
    window: L.window + Math.max(0, warn - 1) * 0.9, wear: L.wear * (S.wear ?? 1), graze: L.graze,
    vary: S.vary ?? 0.08, delay: S.delay ?? base.delay, answer: 0.8, soak: 1, follow: 0,
  };
  marked.add(tier);
  return {
    level, style, tier, block: c('block'), dodge: c('dodge'), counter: c('counter'), string: c('string'), trick: c('trick'),
    patience: Math.max(0, L.patience + (S.patience ?? 0)), most: Math.max(1, L.most + (S.most ?? 0)), worth: Math.max(1, L.worth + (S.worth ?? 0)),
    opening: L.opening * (S.open ?? 1), keep: S.keep ?? L.keep, drift: S.drift ?? L.drift, tough: L.tough,
  };
}

export function profileFor(w: Who): Profile | null {
  if (w.timid || w.body.officer || w.opts.boxer) return null;
  const level: Level = !w.scripted ? 'street' : w.opts.difficulty && Object.hasOwn(TIERS, w.opts.difficulty) ? w.opts.difficulty : 'normal';
  return profileOf(level, styleFor(w));
}
