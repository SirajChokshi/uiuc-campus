import { genderDraw, pickOfGender, readGender, type Gender } from './core.ts';

export interface Pronouns {
    subject: string;
    object: string;
    possessive: string;
    possessiveAlone: string;
    reflexive: string;
    title: string;
    person: string;
    address: string;
}

const PRONOUNS: Record<Gender, Pronouns> = {
  female: Object.freeze({ subject: 'she', object: 'her', possessive: 'her', possessiveAlone: 'hers', reflexive: 'herself', title: 'Ms.', person: 'woman', address: "ma'am" }),
  male: Object.freeze({ subject: 'he', object: 'him', possessive: 'his', possessiveAlone: 'his', reflexive: 'himself', title: 'Mr.', person: 'man', address: 'sir' }),
};

export const pronounsOf = (gender: Gender): Pronouns => PRONOUNS[gender];

const PAIRS: Record<string, [string, string]> = {
  woman: ['woman', 'man'], girl: ['girl', 'boy'], sister: ['sister', 'brother'], daughter: ['daughter', 'son'], mother: ['mother', 'father'], mom: ['mom', 'dad'],
  aunt: ['aunt', 'uncle'], girlfriend: ['girlfriend', 'boyfriend'], wife: ['wife', 'husband'], grandma: ['grandma', 'grandpa'],
};

export function genderedWord(gender: Gender, word: string) {
  const k = word.toLowerCase(), pair = Object.values(PAIRS).find((p) => p.includes(k));
  if (!pair) return undefined;
  const w = pair[gender === 'female' ? 0 : 1];
  return word[0] === word[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w;
}

const KEYS: Record<string, keyof Pronouns> = { she: 'subject', he: 'subject', subject: 'subject', her: 'object', him: 'object', object: 'object', his: 'possessive', possessive: 'possessive',
  hers: 'possessiveAlone', possessivealone: 'possessiveAlone', herself: 'reflexive', himself: 'reflexive', reflexive: 'reflexive', title: 'title', person: 'person', address: 'address' };

const MORE: [string, string][] = [['she', 'he'], ['her', 'him'], ['her', 'his'], ['hers', 'his'], ['herself', 'himself'], ['ms', 'mr'], ['ms.', 'mr.'], ['mrs', 'mr'], ['mrs.', 'mr.'], ['miss', 'mr'], ['madam', 'sir'], ["ma'am", 'sir'], ['lady', 'gentleman'], ['women', 'men'], ['girls', 'boys'], ['sisters', 'brothers'], ['gal', 'guy'], ['chick', 'dude'], ['queen', 'king'], ['princess', 'prince'], ['actress', 'actor'], ['waitress', 'waiter'], ['bride', 'groom'], ['niece', 'nephew'], ['lady', 'guy'], ['sorority', 'fraternity'], ['sorority', 'frat']];
const isPair = (a: string, b: string) => [...Object.values(PAIRS), ...MORE].some(([f, m]) => f === a && m === b);

export function fillPronouns(text: string, gender: Gender) {
  const p = PRONOUNS[gender];
  return text.replace(/\{([A-Za-z.']+)(?:\|([A-Za-z.']+))?\}/g, (all, a: string, b?: string) => {
    const k = a.toLowerCase();
    let w: string;
    if (b !== undefined) { if (!isPair(k, b.toLowerCase())) return all; w = gender === 'female' ? a : b; }
    else if (Object.hasOwn(KEYS, k)) w = p[KEYS[k]];
    else if (genderedWord(gender, a)) w = genderedWord(gender, a)!;
    else return all;
    return a[0] === a[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w;
  });
}

export interface GenderVoice {
  gender: Gender;
  register: 'high' | 'low';
  hz: number;
  variant: number;
}

export const VOICE_HZ: Readonly<Record<Gender, readonly [number, number]>> = { female: [180, 250], male: [95, 145] };

export function voiceOf(gender: Gender, seed: string | number): GenderVoice {
  const [lo, hi] = VOICE_HZ[gender], variant = genderDraw(seed, 'voice');
  return { gender, register: gender === 'female' ? 'high' : 'low', hz: lo + (hi - lo) * variant, variant };
}

export function voiceGender(v: string | number | { gender?: unknown; sex?: unknown; register?: unknown; voice?: unknown; hz?: number }): Gender | null {
  if (typeof v === 'number') return v >= VOICE_HZ.female[0] ? 'female' : v <= VOICE_HZ.male[1] ? 'male' : null;
  if (typeof v === 'string') {
    const g = readGender(v);
    if (g) return g;
    for (const w of v.toLowerCase().split(/[^a-z]+/)) if (w === 'female' || w === 'male' || w === 'woman' || w === 'man') return readGender(w);
    return null;
  }
  return readGender(v.gender) ?? readGender(v.sex) ?? readGender(v.register) ?? readGender(v.voice) ?? (v.hz === undefined ? null : voiceGender(v.hz));
}

export const pickVoice = <T extends Parameters<typeof voiceGender>[0]>(list: readonly T[], gender: Gender, seed: string | number) =>
  pickOfGender(list, gender, genderDraw(seed, 'voice'), undefined, voiceGender);
