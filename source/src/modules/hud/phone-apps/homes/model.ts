import type { Building, Home, XZ } from '../../../../core/data.ts';

export type About = Pick<Home, 'id' | 'name' | 'address'> & Partial<Pick<Home, 'style' | 'roomIds' | 'tagline' | 'buildingId'>>;

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

export const isDorm = (h: About) => h.style === 'weston' || /\b(dorm|residence hall|double in|double room)\b/i.test(h.tagline ?? '');

export function bedrooms(h: About) {
  const said = /\b(one|two|three|four|five|six|[1-6])[- ]bed(room)?s?\b/i.exec(h.tagline ?? '')?.[1].toLowerCase();
  return said ? NUMBERS[said] ?? Number(said) : (h.roomIds ?? []).filter((r) => /bed(room)?[_-]?\d*$/i.test(r)).length;
}

export function homeKind(h: About) {
  const tag = h.tagline ?? '';
  if (isDorm(h)) return /double/i.test(tag) || h.style === 'weston' ? 'Dorm double' : 'Dorm room';
  const n = bedrooms(h), patio = /\bpatio\b/i.test(tag) ? ' with patio' : '';
  if (n >= 1 && n < WORDS.length) return `${WORDS[n]}-bedroom ${/house/i.test(tag) ? 'house' : 'apartment'}${patio}`;
  return /studio/i.test(tag) ? 'Studio apartment' : '';
}

export const homeLine = (h: About, fallback: string | undefined) => homeKind(h) || fallback || 'Your place';

export function homeStreet(h: About) {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const street = (h.address ?? '').split(',').map((s) => s.trim()).find((s) => /^\d/.test(s)) ?? '';
  return street && !flat(h.name ?? '').includes(flat(street)) ? street : '';
}

export function splitName(name: string): { title: string; unit: string } {
  const m = /^(.+?),?\s+((?:apt|apartment|unit|suite|room|rm)\.?\s*#?\s*[\w-]+|#\s*[\w-]+)$/i.exec(name.trim());
  return m ? { title: m[1], unit: m[2] } : { title: name, unit: '' };
}

export const countLine = (n: number) => (n > 1 ? `You have ${n} homes on campus.` : 'You have a home on campus.');

export const HOME_USES = 'Sleep to skip ahead and save, eat to heal, change outfits, and study for 25% more pay on your next activity.';

export interface Chore { id: 'bed' | 'food' | 'wardrobe' | 'desk'; title: string; text: string }

export function chores(h: About): Chore[] {
  return [
    { id: 'bed', title: 'Bed', text: 'Sleep until morning or evening, or just save' },
    { id: 'food', title: isDorm(h) ? 'Fridge' : 'Fridge and kitchen', text: 'Free food that restores health' },
    { id: 'wardrobe', title: 'Wardrobe', text: 'Change your outfit' },
    { id: 'desk', title: 'Desk', text: 'Study for 25% more pay on your next activity' },
  ];
}

export interface HomeView {
  id: string;
  name: string;
  title: string;
  unit: string;
  line: string;
  about: string;
  street: string;
  here: boolean;
  far: number;
  away: string;
  inferred: boolean;
  blocked: string;
  routed: boolean;
}

export interface Around {
  me: XZ;
  current?: string | null;
  blocked: string;
  route?: XZ | null;
  fmt(m: number): string;
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function describe(h: About, s: { name: string; detail?: string; at: XZ }, w: Around, provenance?: string): HomeView {
  const here = !!w.current && w.current === h.id, far = gap(s.at, w.me), line = homeLine(h, s.detail);
  return {
    id: h.id, name: s.name, ...splitName(s.name), line,
    about: h.tagline || line,
    street: homeStreet(h),
    here, far,
    away: here ? 'Here' : w.fmt(far),
    inferred: provenance === 'inferred',
    blocked: here ? 'You are already here' : w.blocked,
    routed: !here && !!w.route && gap(w.route, s.at) < 2,
  };
}

export const facts = (v: HomeView) => [v.here ? '' : `${v.away} away`, v.line.includes(v.street) ? '' : v.street, v.inferred ? 'Interior layout inferred' : ''].filter(Boolean);

export function favoured(list: readonly HomeView[], last?: string | null): string | undefined {
  const away = list.filter((v) => !v.here);
  return (away.find((v) => v.id === last) ?? [...away].sort((a, b) => a.far - b.far)[0] ?? list[0])?.id;
}


export type Look = 'healey' | 'weston' | 'john' | 'other';
export type Light = 'day' | 'dusk' | 'night';

export function lookOf(h: About): Look {
  if (h.style === 'healey' || h.style === 'weston' || h.style === 'john') return h.style;
  const s = `${h.id} ${h.name} ${h.address}`.toLowerCase().replace(/_/g, ' ');
  if (s.includes('weston') || h.buildingId === 'osm:relation/1860883') return 'weston';
  if (s.includes('healey') || h.buildingId === 'osm:way/245487839') return 'healey';
  if (/\bjohn\b/.test(s) || h.buildingId === 'osm:relation/12324536') return 'john';
  return 'other';
}

export function lightAt(hour: number): Light {
  const t = ((hour % 24) + 24) % 24;
  if (t < 5.5 || t >= 20) return 'night';
  return t < 7.5 || t >= 17.5 ? 'dusk' : 'day';
}

export function hash(s: string) {
  let n = 2166136261;
  for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619) >>> 0;
  return n;
}

export interface Scene {
  look: Look;
  seed: number;
  form: 'block' | 'slab' | 'house';
  floors: number;
  wall: string;
  trim: string;
  roof: string;
  roofShape: 'flat' | 'gable' | 'shed';
  brick: boolean;
  balconies: boolean;
  mine: number;
}

const hex = (c: unknown, d: string) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : d);

const KNOWN: Record<Exclude<Look, 'other'>, Omit<Scene, 'look' | 'seed' | 'mine'>> = {
  healey: { form: 'block', floors: 3, wall: '#a65a3e', trim: '#b3a48f', roof: '#6f7377', roofShape: 'shed', brick: true, balconies: true },
  weston: { form: 'slab', floors: 4, wall: '#d9dcdb', trim: '#b8603c', roof: '#5f5c5e', roofShape: 'flat', brick: false, balconies: false },
  john: { form: 'block', floors: 3, wall: '#93493a', trim: '#cbb592', roof: '#5e504c', roofShape: 'gable', brick: true, balconies: true },
};
const WALLS = ['#a65a3e', '#c9b79c', '#8d9aa6', '#b98a5e', '#d8d2c4', '#7f8f78'];

export function sceneOf(h: About & Partial<Pick<Home, 'level'>>, b?: Partial<Pick<Building, 'kind' | 'levels' | 'roof' | 'facade'>>): Scene {
  const look = lookOf(h), seed = hash(h.id || h.name || 'home'), level = Math.max(0, Math.floor(Number(h.level) || 0));
  if (look !== 'other') return { look, seed, ...KNOWN[look], mine: Math.min(level, KNOWN[look].floors - 1) };
  const kind = b?.kind ?? '', shape = b?.roof?.shape ?? '';
  const form = kind === 'house' || /house/i.test(h.tagline ?? '') ? 'house' : kind === 'dorm' || isDorm(h) || b?.facade?.windowStyle === 'ribbon' ? 'slab' : 'block';
  const floors = Math.max(form === 'house' ? 1 : 2, Math.min(form === 'house' ? 2 : 5, Math.round(Number(b?.levels) || (form === 'house' ? 2 : 3))));
  const wall = hex(b?.facade?.color, WALLS[seed % WALLS.length]);
  return {
    look, seed, form, floors, wall,
    trim: hex(b?.facade?.trimColor, form === 'slab' ? '#9a4c38' : '#e9e2d3'),
    roof: hex(b?.roof?.color, '#5b5652'),
    roofShape: form === 'slab' ? 'flat' : shape === 'skillion' ? 'shed' : shape === 'flat' && form !== 'house' ? 'flat' : 'gable',
    brick: b?.facade?.material ? /brick/.test(b.facade.material) : form !== 'house',
    balconies: form === 'block' && (b?.facade?.features ? b.facade.features.includes('balconies') : seed % 2 === 0),
    mine: Math.min(level, floors - 1),
  };
}
