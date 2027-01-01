import type { Appearance } from '../../../characters/api.ts';
import { castAs, roleOn, type Cast } from '../../play-story/people.ts';

export const hostLook = (a: { id: string; name?: string; kind?: string }, look: Appearance, seed: number): Cast =>
  castAs({ seed, backpack: false, ...look }, { role: roleOn(look, look.occupation) ?? 'host', seed: `host:${a.id}`, place: [a.name, a.kind] });
