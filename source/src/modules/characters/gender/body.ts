import { readGender, type Gender } from './core.ts';

export interface DrawnGenders {
  now: Gender | null;
  near: Gender | null;
  mid: Gender | null;
  far: Gender | null;
  impostor: Gender | null;
  levels: (Gender | null)[];
}

export const shapeGender = (fem: number): Gender => (fem > 0.5 ? 'female' : 'male');

export const familyGender = (family: unknown): Gender | null => (family === 'f' ? 'female' : family === 'm' ? 'male' : null);

export function idGender(id: string | null | undefined): Gender | null {
  const words = (id ?? '').toLowerCase().split(/[^a-z]+/);
  const f = words.some((w) => w === 'f' || w === 'female' || w === 'woman' || w === 'girl' || w === 'women');
  const m = words.some((w) => w === 'm' || w === 'male' || w === 'man' || w === 'boy' || w === 'men');
  return f === m ? null : f ? 'female' : 'male';
}

export function authoredGender(m: { gender?: unknown; sex?: unknown; female?: boolean | null; id?: string; name?: string; tags?: readonly string[]; kit?: { family?: string } | null; extra?: { gender?: unknown; sex?: unknown } | null }): Gender | null {
  const said = familyGender(m.kit?.family) ?? readGender(m.gender) ?? readGender(m.sex) ?? readGender(m.extra?.gender) ?? readGender(m.extra?.sex);
  if (said) return said;
  if (typeof m.female === 'boolean') return m.female ? 'female' : 'male';
  const words = (m.tags ?? []).map((t) => t.toLowerCase());
  const f = words.some((w) => w === 'female' || w === 'woman' || w === 'girl'), k = words.some((w) => w === 'male' || w === 'man' || w === 'boy');
  return f !== k ? (f ? 'female' : 'male') : idGender(m.id) ?? idGender((m.name ?? '').replace(/\b[fm]\b/gi, ''));
}
