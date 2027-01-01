import { decideGender, nameGender, type Appearance, type CharactersService, type Gender, type Recurring } from '../../characters/api.ts';
import { authoredPerson, personLook, recurring, roleAmong, titleGender } from '../persona.ts';

const cast = (who: Recurring, seed?: number): Recurring & { gender: Gender; role: string } => { const r = recurring(who, seed); return { ...r, sex: r.gender }; };

const HOSTS = new Map<string, Recurring>(([
  ['4127#ff5f05', { name: 'Casey', gender: authoredPerson('Casey')!.gender, role: 'orientation leader', outfit: 'student', likes: ['polo', 'illinois'], shirt: '#ff5f05' }],
  ['900#13294b', { name: 'Tour guide', id: 'tour:0', gender: 'male', role: 'tour guide', outfit: 'student', backpack: true, shirt: '#13294b' }],
  ['901#13294b', { name: 'Tour guide', id: 'tour:1', gender: 'female', role: 'tour guide', outfit: 'student', shirt: '#13294b' }],
  ['902#13294b', { name: 'Tour guide', id: 'tour:2', gender: 'male', role: 'tour guide', outfit: 'casual', shirt: '#13294b' }],
  ['5150#7b4fd6', { name: 'Study buddy', gender: 'female', role: 'study buddy', outfit: 'student', backpack: true, shirt: '#7b4fd6' }],
  ['9077#d8264f', { name: 'Zip', gender: authoredPerson('Zip')!.gender, role: 'rival', outfit: 'athlete', shirt: '#d8264f' }],
  ['7311#d8264f', { name: 'Classmate', id: 'dash:classmate', gender: 'female', role: 'classmate', outfit: 'student', likes: ['leggings', 'hoodie'], shirt: '#d8264f' }],
] as [string, Recurring][]).map(([k, r]) => [k, cast(r)]));
const TROUPE = [...HOSTS.values()];

export const hostOf = (look: Appearance): Recurring | undefined => (look.shirt ? HOSTS.get(`${look.seed}${look.shirt}`) : undefined);

export function hostLook(look: Appearance, C?: CharactersService): Appearance {
  const who = hostOf(look);
  return who ? personLook(look, { gender: who.gender, role: who.role, name: who.name }, C) : personLook(look, {}, C);
}

export function regular(C: CharactersService | undefined, look: Appearance = {}): Appearance {
  const who = hostOf(look);
  if (!who || look.identity) return hostLook(look, C);
  return lasting(C, who, look, TROUPE);
}

export function lasting(C: CharactersService | undefined, who: Recurring, plain: Appearance, troupe?: readonly Recurring[]): Appearance {
  const named = nameGender(who.name), gender = who.gender ?? who.sex ?? authoredPerson(who.name, { role: who.role, seed: plain.seed, id: who.id })?.gender ?? (named === 'female' || named === 'male' ? named : plain.gender);
  const r = cast({ ...who, role: roleAmong(who.role, plain.role) ?? who.jobs?.[0] ?? plain.occupation ?? plain.outfit, gender }, authoredPerson(who.name, { seed: plain.seed }) === authoredPerson(who.name) ? undefined : plain.seed);
  const all = troupe?.map((t) => (t === who ? r : cast(t)));
  const look = C?.castFor?.(r, all) ?? plain;
  return personLook(look.role === r.role ? look : { ...look, role: r.role }, { gender: r.gender, role: r.role, name: r.name, seed: r.id ?? r.name, id: r.id }, C);
}

const FACULTY = ['professor', 'researcher', 'librarian', 'clerk'];
const grown = (name: string, jobs = FACULTY): Recurring => cast({ name, id: `errands:${name}`, gender: authoredPerson(name)!.gender, role: jobs[0], age: 'adult', outfit: 'staff', jobs });
const young = (name: string, more: Partial<Recurring> = {}): Recurring => cast({ name, id: `errands:${name}`, gender: authoredPerson(name)!.gender, role: 'student', backpack: true, ...more });
const MAIL = new Map<number, Recurring>([
  [51, grown('Odalys', ['clerk', 'receptionist', 'librarian'])],
  ...[grown('Wren'), young('Tomasz'), grown('Imani'), grown('Felix'), young('Sunita'), young('Callum'), young('Bao'), young('Rosa')]
    .map((r, i): [number, Recurring] => [700 + i * 31, r]),
]);
const ROVER = new Map<number, Recurring>([[17, young('Ines')], [26, grown('Hollis', ['clerk', 'librarian', 'professor', 'receptionist'])]]);
const PARTY = new Map<number, Recurring>([[61, young('Pip', { backpack: undefined, likes: ['denim', 'graphic'] })]]);
const ERRANDS = new Map([MAIL, ROVER, PARTY].flatMap((t) => { const all = [...t.values()]; return [...t].map(([seed, who]) => [seed, { who, all }] as const); }));

export function errandRegular(C: CharactersService | undefined, seed: number): Appearance | undefined {
  const r = ERRANDS.get(seed);
  return r && lasting(C, r.who, { seed, outfit: r.who.outfit ?? 'student', backpack: r.who.backpack ?? true }, r.all);
}

export const DRUMLINE: Recurring[] = Array.from({ length: 5 }, (_, i) => cast(i
  ? { name: `Drummer ${i}`, id: `drumline:${i}`, role: 'drummer', shirt: '#1d3a6e' }
  : { name: 'Captain Deja', id: 'drumline:0', role: 'drumline captain', shirt: '#e8641b' }));

const SHIRTS = ['#e0a000', '#7d3cff', '#16a085', '#ff4fa0', '#ff5f05', '#2fbf4a', '#d8324a', '#3a7bd5'];
export const pranksters = (names: readonly string[]): Recurring[] => names.map((name, i) => {
  const id = `pursuit:${name}`;
  return cast({ name, id, role: 'prankster', gender: decideGender({ gender: titleGender(name), seed: id }), backpack: false, shirt: SHIRTS[i % SHIRTS.length] });
});
