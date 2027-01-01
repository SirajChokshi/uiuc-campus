import { firstName, UNISEX_NAMES, type Appearance, type CharactersService, type Gender } from '../../../characters/api.ts';
import { names } from '../../packs/encounters/common.ts';
import { type CastLook, castLook, drawNamed, keepLook, type Namer, recurringLook } from '../persona.ts';

const namer: Namer = (g, s, used) => firstName(g, s, UNISEX_NAMES.filter((n) => n !== 'Casey' && !used.has(n)));

export function roadsideCast(rng: () => number, roles: readonly string[]): { name: string; gender: Gender }[] {
  const drawn = names(rng, roles.length), used = new Set<string>();
  return roles.map((role, i) => {
    const { name, gender } = drawNamed(namer, 0, { role, seed: `${drawn[i]}:${drawn.join()}` }, used);
    used.add(name);
    return { name, gender };
  });
}

export const rideLook = (name: string, plain: Appearance, role: string, C?: CharactersService): CastLook => {
  const look = keepLook(plain, { role, name }, C);
  return recurringLook(C, { name, id: `joyride:${name}`, gender: look.gender, shirt: look.shirt, backpack: look.backpack, outfit: look.outfit === 'player' ? undefined : look.outfit }, look, look.role);
};

export const roadsideLook = (name: string, role: string, seed: number, gender?: Gender): CastLook =>
  castLook({ seed, outfit: role === 'driver' ? 'casual' : 'student', backpack: role !== 'driver' }, { role, name, gender, seed });
