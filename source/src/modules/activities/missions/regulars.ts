import type { Appearance, CharactersService, Recurring } from '../../characters/api.ts';

const HOSTS = new Map<string, Recurring>([
  ['4127#ff5f05', { name: 'Casey', sex: 'female', outfit: 'student', likes: ['polo', 'illinois'], shirt: '#ff5f05' }],
  ['900#13294b', { name: 'Tour guide', id: 'tour:0', sex: 'male', outfit: 'student', backpack: true, shirt: '#13294b' }],
  ['901#13294b', { name: 'Tour guide', id: 'tour:1', sex: 'female', outfit: 'student', shirt: '#13294b' }],
  ['902#13294b', { name: 'Tour guide', id: 'tour:2', sex: 'male', outfit: 'casual', shirt: '#13294b' }],
  ['5150#7b4fd6', { name: 'Study buddy', sex: 'female', outfit: 'student', backpack: true, shirt: '#7b4fd6' }],
  ['9077#d8264f', { name: 'Zip', sex: 'male', outfit: 'athlete', shirt: '#d8264f' }],
  ['7311#d8264f', { name: 'Classmate', id: 'dash:classmate', sex: 'female', outfit: 'student', likes: ['leggings', 'hoodie'], shirt: '#d8264f' }],
]);
const TROUPE = [...HOSTS.values()];

export function regular(C: CharactersService | undefined, look: Appearance): Appearance {
  const who = look.shirt && !look.identity ? HOSTS.get(`${look.seed}${look.shirt}`) : undefined;
  return (who && C?.castFor?.(who, TROUPE)) ?? look;
}

export const lasting = (C: CharactersService | undefined, who: Recurring, plain: Appearance, troupe?: readonly Recurring[]): Appearance => C?.castFor?.(who, troupe) ?? plain;

const FACULTY = ['professor', 'researcher', 'librarian', 'clerk'];
const grown = (name: string, sex: Recurring['sex'], jobs = FACULTY): Recurring => ({ name, id: `errands:${name}`, sex, age: 'adult', outfit: 'staff', jobs });
const young = (name: string, sex: Recurring['sex'], more: Partial<Recurring> = {}): Recurring => ({ name, id: `errands:${name}`, sex, backpack: true, ...more });
const MAIL = new Map<number, Recurring>([
  [51, grown('Odalys', 'female', ['clerk', 'receptionist', 'librarian'])],
  ...[grown('Wren', 'female'), young('Tomasz', 'male'), grown('Imani', 'female'), grown('Felix', 'male'), young('Sunita', 'female'), young('Callum', 'male'), young('Bao', 'male'), young('Rosa', 'female')]
    .map((r, i): [number, Recurring] => [700 + i * 31, r]),
]);
const ROVER = new Map<number, Recurring>([[17, young('Ines', 'female')], [26, grown('Hollis', 'male', ['clerk', 'librarian', 'professor', 'receptionist'])]]);
const PARTY = new Map<number, Recurring>([[61, young('Pip', 'female', { backpack: undefined, likes: ['denim', 'graphic'] })]]);
const ERRANDS = new Map([MAIL, ROVER, PARTY].flatMap((t) => { const all = [...t.values()]; return [...t].map(([seed, who]) => [seed, { who, all }] as const); }));

export function errandRegular(C: CharactersService | undefined, seed: number): Appearance | undefined {
  const r = ERRANDS.get(seed);
  return r && C?.castFor?.(r.who, r.all);
}

export const DRUMLINE: Recurring[] = (['female', 'male', 'female', 'male', 'female'] as const).map((sex, i) => ({ name: i ? `Drummer ${i}` : 'Captain Deja', id: `drumline:${i}`, sex, shirt: i ? '#1d3a6e' : '#e8641b' }));

const SHIRTS = ['#e0a000', '#7d3cff', '#16a085', '#ff4fa0', '#ff5f05', '#2fbf4a', '#d8324a', '#3a7bd5'];
export const pranksters = (names: readonly string[]): Recurring[] => names.map((name, i) => ({ name, id: `pursuit:${name}`, sex: i % 2 ? 'male' : 'female', backpack: false, shirt: SHIRTS[i % SHIRTS.length] }));
