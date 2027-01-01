import type { Home } from '../../../core/data.ts';

type About = Pick<Home, 'id' | 'name' | 'address'> & Partial<Pick<Home, 'style' | 'roomIds' | 'tagline'>>;

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

export function homeKind(h: About) {
  const tag = h.tagline ?? '';
  if (h.style === 'weston' || /\b(dorm|residence hall|double in|double room)\b/i.test(tag)) return /double/i.test(tag) || h.style === 'weston' ? 'Dorm double' : 'Dorm room';
  const said = /\b(one|two|three|four|five|six|[1-6])[- ]bed(room)?s?\b/i.exec(tag)?.[1].toLowerCase();
  const n = said ? NUMBERS[said] ?? Number(said) : (h.roomIds ?? []).filter((r) => /bed(room)?[_-]?\d*$/i.test(r)).length;
  const patio = /\bpatio\b/i.test(tag) ? ' with patio' : '';
  if (n >= 1 && n < WORDS.length) return `${WORDS[n]}-bedroom ${/house/i.test(tag) ? 'house' : 'apartment'}${patio}`;
  return /studio/i.test(tag) ? 'Studio apartment' : '';
}

export const HOME_USES = 'Sleep to skip ahead and save, eat to heal, change outfits, and study for 25% more pay on your next activity.';

export function homeLine(h: About, fallback: string | undefined) { return homeKind(h) || fallback || 'Your place'; }

export function homeStreet(h: About) {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const street = (h.address ?? '').split(',').map((s) => s.trim()).find((s) => /^\d/.test(s)) ?? '';
  return street && !flat(h.name ?? '').includes(flat(street)) ? street : '';
}

export const HOME_CHORES = ['Bed: sleep until morning or evening, or just save', 'Fridge and kitchen: free food that restores health', 'Wardrobe: change your outfit', 'Desk: study for 25% more pay on your next activity'];
