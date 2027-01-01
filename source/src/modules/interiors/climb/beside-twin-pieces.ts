import type { InteriorRoom } from '../api.ts';
import { fold } from '../hero-site.ts';
import { KINDS, type Kind } from '../kinds.ts';

export const twinRoot = (id: string) => id.replace(/(?:~s?\d+|-(?:b|c|k|r|t)\d*(?:-\d+)?)+$/, '');

const PLAIN = new Set(Object.values(KINDS).map((k) => fold(k.label)));

export function sameNamed(a: InteriorRoom, was: InteriorRoom) {
  const name = fold(was.name ?? '');
  return a.id === was.id && !!name && !PLAIN.has(name) && fold(a.name ?? '') === name;
}

const RARE = new Set<Kind>(['gallery', 'game_room']);
export const rareUse = (k: Kind) => RARE.has(k);
