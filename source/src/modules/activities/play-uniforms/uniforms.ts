import type { Appearance, CharactersService } from '../../characters/api.ts';

export type Uniform = 'firefighter' | 'paramedic';
type Wardrobe = Pick<CharactersService, 'models' | 'resolve'>;

const worn = new WeakMap<object, Map<string, Appearance>>();

export function uniform(C: Wardrobe | undefined, job: Uniform, plain: Appearance): Appearance {
  if (!C?.models) return plain;
  let mine = worn.get(C);
  if (!mine) worn.set(C, (mine = new Map()));
  const key = `${job}:${plain.seed ?? 0}`, had = mine.get(key);
  if (had) return had;
  try {
    if (!C.models().some((m) => m.outfit !== 'player' && (m.occupation === job || m.uniforms?.includes(job)))) return plain;
    const ask: Appearance = { ...plain, outfit: 'staff', occupation: job, backpack: false };
    const look = C.resolve?.(ask) ?? ask;
    mine.set(key, look);
    return look;
  } catch { return plain; }
}

export const tentMedic = (C: Wardrobe | undefined, seed = 7311) => uniform(C, 'paramedic', { seed, outfit: 'staff', shirt: '#2f6f8f', backpack: false });
