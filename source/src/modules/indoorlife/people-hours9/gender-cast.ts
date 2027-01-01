import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { decideGender, roleGender, type Appearance, type Gender } from '../../characters/api.ts';
import type { Part } from '../casting.ts';
import type { Hall, Place } from '../rooms.ts';
import type { Trade, Wardrobe } from '../wardrobe.ts';
import { bodyGender, keepLook, lookGender, tradeOfModel, uniformFor, wearAs, type Faces } from './gender-look.ts';
import { buildingOf, castRole, floorGenders, labelSettles, roomGender, spotGender, spotLabels, welcome, type Building, type GenderPlace, type SpotLabel } from './gender-place.ts';
import { atStand, crossesStand, offStand } from './wcs-stand.ts';

interface Cast { b: Building; floor?: string; tenant?: (id: string) => string | undefined; rooms?: (GenderPlace | null)[]; faces?: Faces; y: number; barred: Map<string, Set<number>>; spots?: (SpotLabel & { at: XZ })[] }
const halls = new WeakMap<Hall, Cast>();

export function nameHall(hall: Hall, labels: (string | null | undefined)[], kind = '', floor?: string, tenant?: (id: string) => string | undefined, y = 0, faces?: Faces) {
  halls.set(hall, { b: buildingOf(labels, kind), floor, tenant, faces, y, barred: new Map() });
}

function castOf(hall: Hall): Cast {
  let c = halls.get(hall);
  if (!c) halls.set(hall, (c = { b: buildingOf([]), y: hall.places[0]?.info.floorY ?? 0, barred: new Map() }));
  return c;
}

export function hallGender(hall: Hall, p: Place | undefined): GenderPlace | null {
  if (!p) return null;
  const c = castOf(hall);
  c.rooms ??= floorGenders(hall.places.map((q) => ({
    room: q.info.room, kind: q.use?.as ?? q.info.kind, at: q.info.box.center, urinal: q.items.some((it) => /urinal/.test(`${it.kind} ${it.src ?? ''}`)),
  })), c.b, c.floor, c.tenant);
  return c.rooms[p.i] ?? null;
}

export function hallRoom(hall: Hall, at: XZ): Place | undefined {
  const p = hall.places[hall.W.roomAt(at)];
  if (p) return p;
  let best: Place | undefined;
  for (const q of hall.places) if ((!best || q.info.area < best.info.area) && inPolygon(q.info.room.polygon, at[0], at[1])) best = q;
  return best;
}

function spotAt(hall: Hall, part: Part): SpotLabel | undefined {
  const c = castOf(hall);
  c.spots ??= (hall.survey?.people ?? []).filter((q) => spotLabels(q).length);
  const q = part as Part & SpotLabel, own: SpotLabel = { label: q.label, tenant: q.tenant, stand: q.stand, club: q.club, place: q.place };
  const told = [own, q.seat as SpotLabel | undefined, q.station as SpotLabel | undefined].find((o) => o && (spotGender(o, null) !== null || spotLabels(o).some((l) => l !== o.label)));
  if (told) return told;
  return c.spots.find((q) => Math.hypot(q.at[0] - part.at[0], q.at[1] - part.at[1]) < 0.8);
}

export function spotIn(hall: Hall, p: Place, part: Part): GenderPlace | null {
  const room = hallGender(hall, hallRoom(hall, part.at) ?? p);
  return spotGender(spotAt(hall, part), room);
}

export function plainRole(a: Appearance, part?: string, trade?: Trade, coach = false): string {
  if (a.occupation) return a.occupation;
  if (coach) return 'coach';
  if (trade) return trade === 'plain' ? 'staff' : trade;
  if (a.outfit === 'staff' || a.outfit === 'police') return a.outfit;
  if (part === 'teach') return 'teach';
  return a.outfit === 'student' || a.outfit === 'athlete' ? a.outfit : 'visitor';
}

export function recast(a: Appearance, gender: Gender, role: string, faces?: Faces, w?: Wardrobe, trade: Trade = 'plain'): Appearance {
  const was = bodyGender(a, faces);
  if (!a.model || !was || was === gender || !w || (a.outfit !== 'staff' && a.outfit !== 'police')) return wearAs(a, gender, role, faces);
  const seed = a.seed ?? 1;
  return uniformFor(a.outfit === 'police' ? 'police' : tradeOfModel(w, a.model) ?? trade, seed, makeRng(seed, 'dress'), w, gender, role);
}

export function castIn(hall: Hall, p: Place, part: Part, faces = castOf(hall).faces): Appearance {
  const a = part.look, g = spotIn(hall, p, part), spot = spotAt(hall, part), coach = p.use?.host === 'coach' && (part.role === 'teach' || part.role === 'desk' || part.role === 'work');
  const staff = a.outfit === 'staff' || a.outfit === 'police' || part.role === 'desk' || part.role === 'teach' || part.role === 'work';
  const told = typeof spot?.role === 'string' && !/^(staff|guest|sit)$/.test(spot.role) ? spot.role : '';
  const first = labelSettles(spot);
  const own = first ? (g?.role ?? plainRole(a, part.role, staff ? p.use?.trade : undefined, coach)) : told || (roleGender(a.role) ? a.role! : a.role || plainRole(a, part.role, staff ? p.use?.trade : undefined, coach));
  const role = roleGender(own) && (!g || roleGender(own) === g.gender) ? own : castRole(g, own, staff && !first);
  const gender = decideGender({ role, gender: lookGender({ ...a, role: undefined }, faces), seed: a.seed ?? 0 });
  return recast(a, gender, role, faces, hall.venue.wardrobe, p.use?.trade ?? 'plain');
}

export function castRoom(hall: Hall, p: Place, parts: Part[], faces?: Faces) {
  for (const q of parts) q.look = castIn(hall, p, q, faces ?? castOf(hall).faces);
}

export const isClubRoom = (hall: Hall, p: Place) => {
  const g = hallGender(hall, p);
  if (!g) return false;
  return g.role === 'wcs' || /women in|girls in|acm.w|\bswe\b|\bwie\b/i.test(g.label) || ((g.role === 'sorority_member' || g.role === 'fraternity_member') && /lounge|living|chapter|dining/.test(`${p.info.kind} ${p.info.room.kind}`));
};

export function keepIn(hall: Hall, p: Place, part: Part, faces?: Faces): Appearance {
  const a = part.look;
  if (!a.gender || !a.role) return castIn(hall, p, part, faces);
  return keepLook(a, faces);
}

export const admits = (hall: Hall, p: Place | undefined, a: Appearance) => welcome(hallGender(hall, p), a.gender ?? lookGender(a), a.role);

export function barred(hall: Hall, a: Appearance): Set<number> {
  const c = castOf(hall), gender: Gender = a.gender ?? lookGender(a), key = `${gender}|${a.role ?? ''}`;
  let out = c.barred.get(key);
  if (!out) {
    out = new Set();
    for (const p of hall.places) if (!admits(hall, p, a)) out.add(p.i);
    c.barred.set(key, out);
  }
  return out;
}

export function hallAt(hall: Hall, at: XZ) { const p = hallRoom(hall, at); return p ? spotIn(hall, p, { at } as Part) : undefined; }

export const stopsAt = (hall: Hall, at: XZ) => !atStand(at[0], at[1], castOf(hall).y, 0.3);
export const walksTo = (hall: Hall, a: XZ, b: XZ) => atStand(a[0], a[1], castOf(hall).y) || !crossesStand(a, b, castOf(hall).y);

export function clearStand(hall: Hall, p: Place, parts: Part[]) {
  for (const q of parts) {
    if (stopsAt(hall, q.at) || q.seat) continue;
    const to = offStand(q.at[0], q.at[1]).map((c) => hall.space.near(c, p.i, 1.2)).find((c) => !!c && stopsAt(hall, c));
    if (to) { q.at = to; q.station = undefined; q.group = undefined; if (q.role === 'chat') q.role = 'idle'; }
  }
}

export function openWay(hall: Hall, a: XZ, b: XZ, shut: Set<number>) {
  if (!shut.size) return true;
  const from = hall.W.roomAt(a), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
  for (let i = 1; i <= n; i++) {
    const r = hall.W.roomAt([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    if (r !== from && shut.has(r)) return false;
  }
  return true;
}

const residents = new Map<string, { gender: Gender; role: string }>();

export function residentLook(home: string, r: { who: string; gender?: Gender; role?: string }, hall: Hall, p: Place, look: Appearance): Appearance | null {
  const key = `${home}|${r.who}`, room = hallGender(hall, p);
  let k = residents.get(key);
  if (!k) {
    const whole = roomGender({ id: '', kind: '', polygon: [] }, '', castOf(hall).b);
    const role = roleGender(r.role) ? r.role! : castRole(whole, r.role || 'resident');
    k = { gender: decideGender({ role, gender: r.gender, name: r.who, seed: look.seed ?? 0 }), role };
    residents.set(key, k);
  }
  return welcome(room, k.gender, k.role) ? wearAs(look, k.gender, k.role) : null;
}
