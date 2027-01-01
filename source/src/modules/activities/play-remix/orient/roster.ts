import type { Appearance, Gender } from '../../../characters/api.ts';
import { genderLook, partGender, partName, type Casters } from '../../play-uniforms/gender.ts';
import type { Stamped } from '../../persona.ts';

export interface Runner { name: string; role: string; gender: Gender; id: string }

export function runnerOf(name: string, role = 'orienteer', gender?: Gender): Runner {
  const id = `orient-${name}`, g = partGender({ role, name, gender, id });
  return { name: partName(name, g, id), role, gender: g, id };
}

export const RUNNERS = {
  mikko: runnerOf('Mikko', 'orienteering host'),
  sven: runnerOf('Sven', 'orienteering rival'),
  pip: runnerOf('Pip', 'orienteer'),
  odette: runnerOf('Odette', 'trail host'),
};

export const runnerNamed = (name: string, role?: string) => Object.values(RUNNERS).find((r) => r.name === name) ?? runnerOf(name, role);

export function lookFor(name: string, look: Appearance, C?: Casters, role?: string): Stamped {
  const r = runnerNamed(name, look.role ?? role);
  return genderLook(look, { role: look.role ?? r.role, name: r.name, gender: r.gender, id: r.id }, C);
}
