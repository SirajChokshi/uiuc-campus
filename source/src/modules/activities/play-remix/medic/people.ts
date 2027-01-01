import { firstName, type Gender, nameFor } from '../../../characters/api.ts';
import { castGender, castNameFits, drawNamed, groupOf, groupRole, type Namer, namesLeft } from '../persona.ts';
import type { CallSpec } from './api.ts';

export const NAMES = ['Avery', 'Bea', 'Cyrus', 'Dina', 'Eli', 'Farah', 'Gus', 'Hana', 'Ivo', 'June', 'Kofi', 'Lucia', 'Milo', 'Noor', 'Otis', 'Paloma', 'Quinn', 'Rosa', 'Sami', 'Tess', 'Umar', 'Vera', 'Wes', 'Yuki', 'Zane'];
export const medicNamer: Namer = (g, s, used) => firstName(g, s, NAMES.filter((n) => !used.has(n)));
export const medicName = (g: Gender, seed: string | number, n: string, used: readonly string[] = []) => nameFor(g, seed, n, NAMES.filter((q) => !used.includes(q)));

const VISITING = /^(tourist|mascot|jogger|funrun|finishline|tailgate|skaters|dizzy|spicy|diva|ultimate)$/;

export function patientRole(variant: string, place: string | undefined, outfit?: string) {
  if (variant === 'diva') return 'actress';
  if (VISITING.test(variant)) return 'patient';
  return groupRole(outfit === 'athlete' ? 'player' : 'patient', groupOf(place, outfit === 'athlete'));
}

export const helperRole = (place: string | undefined, outfit?: string) => (outfit === 'staff' ? 'supply clerk' : groupRole(outfit === 'athlete' ? 'player' : 'helper', groupOf(place, outfit === 'athlete')));

export function drawName(used: string[], seed: string | number, role: string): { name: string; gender: Gender } {
  if (!namesLeft(medicNamer, new Set(used))) used.length = 0;
  const { name, gender } = drawNamed(medicNamer, 0, { role, seed }, new Set(used));
  used.push(name);
  return { name, gender };
}

export function castCall(spec: CallSpec, drawn: Readonly<Record<string, Gender>> = {}) {
  const data = { ...(spec.data as Record<string, any>) };
  const outfit = data.tale?.outfit ?? data.guest?.outfit ?? data.rush?.outfit ?? data.run?.outfit;
  const role = spec.kind === 'supply' ? helperRole(data.b?.name, outfit) : patientRole(spec.variant, spec.venue?.name, outfit);
  const had = { ...drawn, ...spec.people }, people: Record<string, Gender> = {};
  const all: string[] = [data.name, typeof data.who === 'string' ? data.who : '', ...(Array.isArray(data.who) ? data.who.map((w: { name: string }) => w.name) : [])].filter(Boolean);
  const cast = (name: string) => {
    const gender = castGender({ role, name, gender: had[name], seed: name });
    let fixed = name;
    if (!castNameFits(name, gender)) fixed = medicName(gender, name, name, [...all, ...Object.keys(people)]);
    people[fixed] = gender;
    if (fixed !== name) spec.radio = spec.radio.replace(new RegExp(`\\b${name}\\b`, 'g'), fixed);
    return fixed;
  };
  if (typeof data.name === 'string') data.name = cast(data.name);
  if (typeof data.who === 'string') data.who = cast(data.who);
  else if (Array.isArray(data.who)) data.who = data.who.map((w: { name: string }) => ({ ...w, name: cast(w.name) }));
  spec.data = data;
  spec.people = people;
  return spec;
}
