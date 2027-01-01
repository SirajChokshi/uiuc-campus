import type { Appearance, CharactersService } from '../../characters/api.ts';
import { genderLook, modelSuits } from './gender.ts';
import type { Stamped } from '../persona.ts';

export type Uniform = 'firefighter' | 'paramedic';
type Wardrobe = Pick<CharactersService, 'models' | 'resolve' | 'genderOf'>;

const worn = new WeakMap<object, Map<string, Stamped>>();

export function uniform(C: Wardrobe | undefined, job: Uniform, plain: Appearance, name?: string): Stamped {
  const who = genderLook(plain, { role: job, name }, C), part = { role: who.role, gender: who.gender, name };
  if (!C?.models) return who;
  let mine = worn.get(C);
  if (!mine) worn.set(C, (mine = new Map()));
  const key = `${job}:${who.seed ?? 0}:${who.gender}:${who.role}:${plain.identity ?? ''}`, had = mine.get(key);
  if (had) return had;
  try {
    const fits = C.models().some((m) => m.outfit !== 'player' && (m.occupation === job || m.uniforms?.includes(job)) && modelSuits(m, who.gender));
    if (!fits) return who;
    const ask: Stamped = { ...who, outfit: 'staff', occupation: job, backpack: false };
    if (ask.model) { delete ask.model; delete ask.identity; }
    const look = genderLook(C.resolve?.(ask) ?? ask, part, C);
    mine.set(key, look);
    return look;
  } catch { return who; }
}

export const tentMedic = (C: Wardrobe | undefined, seed = 7311, who: Appearance = {}, name?: string) =>
  uniform(C, 'paramedic', { ...who, seed, outfit: 'staff', shirt: '#2f6f8f', backpack: false }, name);
