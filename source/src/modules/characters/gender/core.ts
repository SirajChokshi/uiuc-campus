
export type Gender = 'female' | 'male';
export const GENDERS: readonly Gender[] = ['female', 'male'];

export const isGender = (v: unknown): v is Gender => v === 'female' || v === 'male';

const WORDS: Record<string, Gender> = { female: 'female', f: 'female', w: 'female', woman: 'female', women: 'female', girl: 'female', high: 'female', she: 'female',
  male: 'male', m: 'male', man: 'male', men: 'male', boy: 'male', low: 'male', he: 'male' };

export function readGender(v: unknown): Gender | null {
  if (typeof v !== 'string') return null;
  const k = v.trim().toLowerCase();
  return Object.hasOwn(WORDS, k) ? WORDS[k] : null;
}

export function genderHash(s: string | number) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

export const genderDraw = (seed: string | number, use: string) => genderHash(`${use}:${seed}`) / 4294967296;

export const seedGender = (seed: string | number, share = 0.5): Gender => (genderDraw(seed, 'gender') < share ? 'female' : 'male');

export interface Gendered { gender?: Gender | null; sex?: Gender | null; female?: boolean | null; appearance?: Gendered | null }

export function genderOf(who: Gendered | Gender | null | undefined): Gender | null {
  if (!who) return null;
  if (typeof who === 'string') return readGender(who);
  if (isGender(who.gender)) return who.gender;
  if (isGender(who.sex)) return who.sex;
  if (typeof who.female === 'boolean') return who.female ? 'female' : 'male';
  return who.appearance ? genderOf(who.appearance) : null;
}

export const sameGender = <T>(list: readonly T[], gender: Gender, of: (t: T) => Gender | null = (t) => genderOf(t as Gendered)): T[] => list.filter((t) => of(t) === gender);

export function pickOfGender<T>(list: readonly T[], gender: Gender, r: number, suits?: (t: T) => boolean, of?: (t: T) => Gender | null): T | null {
  const own = sameGender(list, gender, of), fit = suits ? own.filter(suits) : own, from = fit.length ? fit : own;
  return from.length ? from[Math.min(from.length - 1, Math.max(0, Math.floor(r * from.length)))] : null;
}

export const soleGender = (female: boolean, male: boolean): Gender | null => (female === male ? null : female ? 'female' : 'male');
