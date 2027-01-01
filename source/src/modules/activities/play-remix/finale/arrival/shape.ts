import { partAllowed, partOr } from '../../../peaceful-story/gate.ts';
import { friendly } from '../../../peaceful-story/words.ts';
import { CAST, parseLine, type Line } from '../../../packs/story/cast.ts';
import type { Cue } from '../../../packs/story/enroute.ts';
import { clamp } from '../../../packs/story/rules.ts';
import type { Char } from '../../../packs/story/stage.ts';
import type { CrewId, Fair, Outcome } from '../contract.ts';

export type Tier = 0 | 1 | 2;
export type Mood = 'bold' | 'safe' | 'even';
export type Known = Pick<Fair, 'host' | 'last' | 'riders' | 'score' | 'ledger' | 'past'>;

export const tierOf = (score: number): Tier => (score >= 0.75 ? 2 : score >= 0.45 ? 1 : 0);
export const nameOf = (c: CrewId) => CAST[c].name;
export const secondOf = (f: Known): CrewId => f.ledger.done[1]?.who ?? f.host;

export function moodOf(all: readonly Outcome[]): Mood {
  const done = chosen(all);
  const n = (c: string) => done.filter((o) => o.choice === c).length, b = n('bold'), s = n('safe');
  if (b !== s) return b > s ? 'bold' : 'safe';
  return b ? (done[0]?.choice ?? done.find((o) => o.choice)?.choice) ?? 'even' : 'even';
}
export function chosen(done: readonly Outcome[]): readonly Outcome[] {
  const real = done.filter((o) => o.choice && !o.implied);
  return real.length ? real : done;
}

export function aboard(f: Pick<Fair, 'riders'>, lines: Line[]): Line[] {
  const names = new Set(f.riders.map((r: Char) => (typeof r === 'string' ? CAST[r].name : r.name)));
  return lines.filter((l) => { const who = parseLine(l)[0]; return /text/i.test(who) || names.has(who); });
}

const CUES: Record<CrewId, Record<Mood, Cue[]>> = {
  arlo: { even: ['grab', 'honk', 'grab'], bold: ['grab', 'smash'], safe: ['grab', 'honk'] },
  bea: { even: ['honk', 'grab', 'honk'], bold: ['honk', 'smash'], safe: ['honk', 'grab'] },
  sal: { even: ['smash', 'grab', 'honk'], bold: ['smash', 'grab', 'smash'], safe: ['grab', 'honk', 'grab'] },
};

export interface Shape {
  tier: Tier;
  mood: Mood;
  cues: Cue[];
  every: number;
  bonus: number;
  edge: number;
  stunts: boolean;
}

export function shapeOf(f: Known): Shape {
  const tier = tierOf(f.score), mood = moodOf(f.ledger.done), cues = CUES[f.host][mood].map((c) => partOr<Cue>('cue', c, 'grab'));
  if (tier === 2 && cues[cues.length - 1] !== 'honk') cues.push('honk');
  if (tier === 0 && cues[cues.length - 1] !== 'grab') cues.push('grab');
  const edge = Math.round(clamp((f.score - 0.55) * 0.8, -0.25, 0.3) * 100) / 100;
  return { tier, mood, cues, every: mood === 'bold' ? 140 : 165, bonus: tier === 0 ? 3 : 2, edge, stunts: mood !== 'safe' && partAllowed('mayhem:stunts') };
}

export function verdict(won: boolean, got: number, of: number, raced = true): { won: boolean; note: string; choice: string } {
  const show = of > 0 && got / of >= 0.6;
  const note = !raced ? (show ? 'Arrived in style' : 'Made it to the fair') : won ? (show ? 'Beat Chip in style' : 'Outraced Chip') : show ? friendly('Stole the show from Chip') : 'Chip got there first';
  return { won, note, choice: show ? 'showboat' : 'straight' };
}
