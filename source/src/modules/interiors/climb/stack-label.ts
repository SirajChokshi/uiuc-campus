
import { hopLabel, stopName } from '../gameplay/hop-label.ts';
import { levelOf, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { floorLabel } from '../plan.ts';
import { fillOf, floorOf, stopOf } from '../sc-fill/spec.ts';

const LEVEL = 0.5;
const RAISED = /^(?:mezzanine|balcony|gallery|loft|upper (?:floor|level))$/i;

type Spec = Pick<HeroSpec, 'levels' | 'source'> & { hops?: readonly HeroHop[] };

export function wayOf(s: Spec, k: HeroHop): number {
  const n = Math.sign(stopOf(s, k) - floorOf(s, k.at.level));
  if (k.leave || !n || !Number.isFinite(k.at.y) || !Number.isFinite(k.to.y)) return n;
  const dy = k.to.y - k.at.y;
  return Math.abs(dy) < LEVEL ? 0 : Math.sign(dy);
}

const SAID = /^Take (stairs|elevator|ramp) (?:up|down) to /;

export function levelLabel(s: Spec, k: HeroHop, usual: string = k.label): string {
  const said = hopLabel(s, k, usual), n = stopOf(s, k) - floorOf(s, k.at.level);
  if (k.leave || !n || k.kind === 'door') return said;
  const way = wayOf(s, k);
  if (way === Math.sign(n)) return said;
  if (way) return said.replace(SAID, `Take $1 ${way > 0 ? 'up' : 'down'} to `);
  if (k.label && /^(?:go|walk|enter|leave|exit|return|back to|follow|cross|continue|visit|open|through)\b/i.test(k.label.trim()) && !/\b(?:up|down|upstairs|downstairs)\b/i.test(k.label)) return usual;
  if (!k.label?.trim()) return `Go on into ${stopName(s, k)}`;
  const flat: HeroHop = { ...k, to: { ...k.to, level: k.at.level } };
  return hopLabel({ levels: s.levels, source: s.source, hops: [] }, flat, usual);
}

export const levelStop = (s: Spec, k: HeroHop) => (k.leave ? floorStop(s, k.to.level, stopName(s, k)) : stopName(s, k));

export function floorStop(s: Spec, level: number, name: string): string {
  if (level >= 0 || !RAISED.test(name.trim())) return name;
  const fill = fillOf(s), own = s.levels.find((l) => floorOf(s, l.level) === level);
  if (own || fill?.names.get(level)) return name;
  const ground = s.levels.find((l) => floorOf(s, l.level) === 0);
  const below = ground ? floorLabel(ground.floor).replace(/\s*\([^)]*\)/g, '').trim() : '';
  return below ? `${name} (below ${/^(?:the )/i.test(below) ? '' : 'the '}${below.toLowerCase()})` : `${name} (below ground)`;
}

export function stopHeight(s: Spec, k: HeroHop): number {
  const own = s.levels.find((l) => floorOf(s, l.level) === k.to.level);
  if (own) return own.y;
  if (!k.leave) return k.to.y;
  const rec = (n: number) => s.source?.floors?.find((f) => f?.level === n)?.y, a = rec(floorOf(s, k.at.level)), c = rec(k.to.level);
  const from = levelOf(s as HeroSpec, k.at.level)?.y ?? k.at.y;
  return a !== undefined && c !== undefined && Number.isFinite(a) && Number.isFinite(c) ? from + c - a : from + 3.5 * (k.to.level - floorOf(s, k.at.level));
}

export function inOrder<T extends { n: number; y: number }>(list: T[]): T[] {
  const out = list.slice().sort((a, b) => b.n - a.n);
  return out.some((q, i) => i > 0 && q.y > out[i - 1].y + LEVEL) ? out.sort((a, b) => b.y - a.y || b.n - a.n) : out;
}
