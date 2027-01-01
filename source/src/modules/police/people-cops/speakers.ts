import type { Appearance, Character, CharactersService } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { deskOf, isDesk, personaFor, type PolicePersona } from './persona.ts';

interface Walker { id: number; position: { x: number; y?: number; z: number }; state: string; sees?: boolean; ch?: Pick<Character, 'appearance' | 'gender'>; look?: Appearance }
interface Car { v: Vehicle; mode: string; crew?: number; rank?: number }
export interface Desk {
  ctx: { services: { characters?: CharactersService; player?: { position: { x: number; y?: number; z: number } } } };
  cops: readonly Walker[]; cars: readonly Car[];
  indoorOfficers?: readonly Walker[];
  crews?: { driver(C: CharactersService, v: Vehicle): Appearance };
}

export interface Spoken { who: PolicePersona; cop?: Walker; car?: Car }

const said = new WeakMap<object, Spoken>();
const last = new Map<string, number>();
export const called = (sign: string, id: number) => { last.set(sign, id); };

const next = new WeakMap<object, object>();
 
export function sayAs(f: object, by: object | null | undefined, say: () => void) {
  if (by) next.set(f, by);
  try { say(); } finally { next.delete(f); }
}
export function nextBy(f: object) { const by = next.get(f); next.delete(f); return by; }

export const spokenBy = (f: object) => said.get(f) ?? null;

const walker = (C: CharactersService | undefined, o: Walker) => personaFor(C, o.ch?.appearance ?? o.look, o.ch, o.id);

function nearest(list: readonly Walker[], at: { x: number; y?: number; z: number } | undefined) {
  let best: Walker | null = null, gap = Infinity;
  for (const o of list) {
    if (o.state === 'down' || o.state === 'leave' || o.state === 'return') continue;
    const d = at ? Math.hypot(o.position.x - at.x, (o.position.y ?? 0) - (at.y ?? 0), o.position.z - at.z) : 0;
    const k = d * (o.sees ? 0.6 : 1);
    if (k < gap) { gap = k; best = o; }
  }
  return best ?? list[0] ?? null;
}

export function speakerOf(f: Desk, who: string, sign: (id: number) => string, by?: object | null): Spoken {
  const C = f.ctx.services.characters, at = f.ctx.services.player?.position;
  if (isDesk(who)) return { who: deskOf(who) };
  const car = (c: Car): Spoken => ({ who: f.crews && C ? personaFor(C, f.crews.driver(C, c.v)) : deskOf(who), car: c });
  const cop = (o: Walker): Spoken => ({ who: walker(C, o), cop: o });
  const inside = f.indoorOfficers ?? [];
  if (who === 'Officer') {
    const o = [...inside, ...f.cops].find((k) => k === by) ?? nearest(inside, at) ?? nearest(f.cops, at);
    if (o) return cop(o);
    const c = f.cars.find((k) => k.crew !== 0 && (k.mode === 'chase' || k.mode === 'search'));
    return c ? car(c) : { who: deskOf(who) };
  }
  const known = f.cars.find((c) => c === by) ?? f.cars.find((c) => c.v.id === last.get(who) && sign(c.v.id) === who) ?? f.cars.find((c) => sign(c.v.id) === who);
  return known ? car(known) : { who: deskOf(who) };
}

export function note(f: object, s: Spoken) { said.set(f, s); }
const airing = new WeakSet<object>();
export function air(f: object, play: () => void) { airing.add(f); try { play(); } finally { airing.delete(f); } }
export const isAiring = (f: object) => airing.has(f);
