import { GENDERS, sameGender, voiceGender, voiceOf, type Gender } from '../../characters/api.ts';

export type Register = 'low' | 'high';
export const REGISTERS: readonly Register[] = ['low', 'high'];

export const registerOf = (g: Gender): Register => voiceOf(g, 0).register;
export const genderOfRegister = (r: Register): Gender => voiceGender(r) ?? GENDERS[0];

export function takeRegister(t: { gender?: unknown; sex?: unknown; register?: unknown; voice?: unknown } | null | undefined): Register | undefined {
  const g = t && voiceGender({ gender: t.gender, sex: t.sex, register: t.register, voice: t.voice });
  return g ? registerOf(g) : undefined;
}

export function entryRegister(e: { id?: string; name?: string; tags?: unknown; extra?: Record<string, unknown> | null }): Register | undefined {
  const x = e.extra ?? {}, said = takeRegister(x);
  if (said) return said;
  const found = new Set<Gender>();
  for (const w of [e.id, e.name, ...(Array.isArray(e.tags) ? e.tags : [])]) {
    if (typeof w !== 'string') continue;
    for (const k of w.toLowerCase().split(/[^a-z]+/)) {
      const g = k === 'female' || k === 'male' || k === 'woman' || k === 'man' || k === 'girl' || k === 'boy' || k === 'women' || k === 'men' ? voiceGender(k === 'women' ? 'woman' : k === 'men' ? 'man' : k) : null;
      if (g) found.add(g);
    }
  }
  return found.size === 1 ? registerOf([...found][0]) : undefined;
}

export const fitting = <T extends { voice?: Register }>(list: readonly T[], reg: Register): T[] =>
  sameGender(list, genderOfRegister(reg), (t) => voiceGender(t.voice ?? ''));

export const SOLO: ReadonlySet<string> = new Set(['hurt', 'grunt', 'grunt_effort', 'grunt_heavy', 'gasp', 'scream', 'chatter', 'life_talk', 'life_laugh', 'life_call', 'police_radio']);
const RAW = /(^|_)(grunt\w*|gasp\w*|scream\w*|shriek\w*|groan\w*|yelp|ouch|pain|laugh\w*|talk\w*|speech|speak\w*|voice\w*|vocal\w*|shout\w*|yell\w*|cry|crying|cough\w*|sigh|hello|hey|dispatch|announcer|female|male|woman|man)(_|$)/;
const MANY = /(^|_)(crowd|cheer|group|throng|amb|tv|music|siren|dog|bird|crow)(_|$)/;

export const asksSolo = (name: string) => SOLO.has(name) || name === 'damage' || isSolo({ name, group: 'Assets' });
export const isSolo = (def: { name: string; group?: string }) => SOLO.has(def.name) || (def.group === 'Assets' && RAW.test(def.name) && !MANY.test(def.name));

export function fits(def: { name: string; group?: string }, c: { voice?: Register; impact?: boolean }, reg: Register) {
  return c.voice === reg || (!c.voice && !!c.impact && def.name === 'hurt');
}

export const byRegister = <T extends { voice?: Register }>(list: readonly T[], each: number): T[] => GENDERS.flatMap((g) => fitting(list, registerOf(g)).slice(0, each));

export const GROUP: ReadonlySet<string> = new Set([
  'cheer', 'ooh', 'life_whoop', 'bowl_roar', 'bowl_chant', 'sport_calls', 'sport_bat', 'tv_talk', 'tv_sports', 'tv_nature',
  'amb_crowd', 'amb_office', 'amb_cafe', 'amb_bar', 'amb_shop', 'amb_stadium', 'amb_street', 'amb_hallway', 'amb_classroom', 'amb_gym',
  'amb_highstreet', 'amb_dorms', 'amb_throng', 'amb_group', 'amb_crowd_group', 'amb_nightlife', 'amb_bowl',
]);

export const hasVoices = (def: { name: string; group?: string }) => isSolo(def) || GROUP.has(def.name);
