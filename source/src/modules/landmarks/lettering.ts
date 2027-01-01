import type { Building, Business } from '../../core/data.ts';

const FILLER = new Set(['the', 'and', 'of', 'at', 'for', 'champaign', 'urbana']);
const NOISE = new Set(['illinois', 'universityillinois', 'university', 'emergency', 'parking', 'entrance', 'north', 'south', 'east', 'west']);

function words(s: unknown) {
  if (typeof s !== 'string') return [];
  return s.toLowerCase().normalize('NFD').replace(/['\u2019\u0300-\u036f]/g, '').replace(/theatre/g, 'theater').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.has(w));
}
const key = (s: unknown) => words(s).join('');

export function namesakes(b: Building, businesses: Business[]): Business[] {
  const host = words(b.name), k = host.join('');
  return k.length < 4 ? [] : businesses.filter((s) => {
    if (s.buildingId !== b.id) return false;
    const own = words(s.name), t = own.join('');
    return t.length >= 4 && t.slice(0, 6) === k.slice(0, 6) && (host.includes(own[own.length - 1]) || k.startsWith(t));
  });
}

export function spells(texts: string[], s: Business): boolean {
  const runs = texts.map(key), all = runs.join(''), name = key(s.name);
  if (name.length >= 6 && all.includes(name)) return true;
  return runs.some((t, i) => {
    if (t.length < 4 || /^\d+$/.test(t) || NOISE.has(t)) return false;
    return (name.startsWith(t) && (t.length >= 5 || t === name)) || (t.length >= 12 && name.endsWith(t));
  });
}
