import { allows } from '../../../core/peaceful.ts';
import type { Pack } from '../adaptive/pack.ts';
import { may } from './sounds.ts';

const GENRES = /^(chase|search|fight|police|pursuit|wanted)$/;
const STINGS = /^(escaped|busted|spotted|wanted|arrested|chase)$/;

export function calmMood<T extends string>(mood: T): T {
  if (mood !== 'chase' || allows('police')) return mood;
  return 'drive' as T;
}

export const calmGenre = <T extends string>(genre: T): T => (GENRES.test(genre) && !allows('police') ? 'drive' as T : genre);

export function calmScene(s: { wanted: number; pursuing: boolean; searching: boolean; escape: number; down: boolean }) {
  if (!allows('police')) {
    if (s.wanted > 0) may('police', 'music:wanted');
    s.wanted = 0; s.pursuing = false; s.searching = false; s.escape = 0;
  }
  if (!allows('harm')) s.down = false;
}

export const calmStir = () => may('fight', 'music:fight');

export function calmPack(p: Pack): Pack {
  return {
    ...p,
    cues: p.cues.filter((c) => allows('police') || !GENRES.test(c.genre)),
    stings: p.stings.filter((s) => (allows('police') || !STINGS.test(s.event)) && (allows('harm') || s.event !== 'down')
      && (allows('police') || !GENRES.test(s.genre ?? '') || !p.stings.some((o) => o.event === s.event && !GENRES.test(o.genre ?? '')))),
  };
}
