import { about } from '../play-story/people.ts';
import type { Deal, Kind, Prize } from '../play-remix/wake/homeward/plan.ts';
import { partAllowed, partOr, peacefulStory } from './gate.ts';

export const WAKE_ABOUT = about('Sal', 'Sal founded the club and has been napping ever since. Get {him} going your way, then follow {his} roommate’s pickup and save the club’s boxes. Stick with Mo, or break off for treasure.');

export const wakeAllows = (part: string) => partAllowed(`wake:${part}`);
export const wakeForks = <T extends { kind: string }>(forks: T[]): T[] => (peacefulStory() ? forks.filter((f) => wakeAllows(f.kind)) : forks);
export const wakeDeal = (d: Deal): Deal => partOr<Deal>('wake', d, 'errand');
export const wakeKind = (k: Kind, other: Kind = 'rally'): Kind => partOr<Kind>('wake', k, other);
export const wakePrizes = (list: Prize[]) => (peacefulStory() ? list.filter((p) => wakeAllows(p.id)) : list);
export const headstartText = (s: number) => `Head start from ${peacefulStory() ? 'Mo' : 'the chase'}: +${s} seconds`;
