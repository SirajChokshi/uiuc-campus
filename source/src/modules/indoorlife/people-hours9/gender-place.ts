import type { XZ } from '../../../core/data.ts';
import { GENDERS, isTeamVenue, placeGender, roleGender, type Gender } from '../../characters/api.ts';
import type { InteriorRoom } from '../../interiors/api.ts';

export interface GenderPlace {
  gender: Gender;
  role: string;
  closed: boolean;
  team: boolean;
  label: string;
}

const WASH = /restroom|bathroom|toilet|washroom|locker|shower|changing|dressing[_ ]room/;
const LOCKER = /locker|changing|dressing[_ ]room/;
const SHARED = /all[- _]?gender|gender[- _]?neutral|unisex|co-?ed|family|single|individual|private|powder|restrooms|locker rooms|cluster|full bath|half bath|en-?suite/;
const TEAM = /basketball|football|baseball|softball|volleyball|wrestling|soccer|hockey|swim|diving|track|tennis|golf|gymnastic|team|player|varsity|illini|practice gym|athletic|rugby|lacrosse|rowing|cross country/;
const WCS = /\bWCS\b|women in comput/i;
const HOME = /^(apartments|house|hotel|residential)$/;

const text = (s: string | undefined) => (s ?? '').replace(/[_]+/g, ' ');
const tidy = (s: string | undefined) => s;

const settles = (l: string | undefined) => !!l && (placeGender(l, 'wcs') === null || placeGender(l, 'fraternity') === null || placeGender(l) !== null);

const ROLES: Record<Gender, { wash: string; team: string; greek: string; any: string }> = {
  female: { wash: 'womens', team: 'womens_team', greek: 'sorority_member', any: 'women' },
  male: { wash: 'mens', team: 'mens_team', greek: 'fraternity_member', any: 'men' },
};
const GREEK = /soror|panhel|frat|alpha|beta|chi|delta|gamma|kappa|phi|pi|sigma|theta|zeta|lambda|omega|acacia|farm ?house|triangle|nabor|koinonia/i;

function roleIn(g: Gender, label: string, wash: string): string {
  const r = ROLES[g];
  if (WCS.test(label) && g === 'female') return /stand|table|booth/i.test(label) ? 'wcs_stand' : 'wcs';
  if (wash) return `${r.wash} ${LOCKER.test(wash) ? 'locker room' : 'restroom'}`;
  if (TEAM.test(label.toLowerCase()) || isTeamVenue(label)) return r.team;
  if (GREEK.test(label) && roleGender(label) === g && !/women|\bmen|girls|boys|ladies|female|male/i.test(label)) return r.greek;
  if (/soror|panhel|frat/i.test(label) && roleGender(label) === g) return r.greek;
  return roleGender(label) === g ? label : r.any;
}

const washOf = (r: InteriorRoom, kind: string) => {
  const t = `${r.kind ?? ''} ${kind}`.toLowerCase();
  return WASH.test(t) ? t : WASH.test((r.name ?? '').toLowerCase()) && !/office|corridor|lobby|hall/i.test(r.name ?? '') && !/apartment/.test(t) ? r.name!.toLowerCase() : '';
};

function placeOf(g: Gender, label: string, wash: string): GenderPlace {
  const role = roleIn(g, label, wash), team = role === 'womens_team' || role === 'mens_team' || (!!wash && TEAM.test(label.toLowerCase()));
  return { gender: g, role, closed: true, team, label: label || role };
}

export interface Building { labels: string[]; kind: string }

export function buildingOf(labels: (string | null | undefined)[], kind = ''): Building {
  return { labels: [...labels.filter((l): l is string => !!l), text(kind)], kind };
}

export function roomGender(r: InteriorRoom, kind: string, b: Building, floor?: string, tenant?: string, also?: string): GenderPlace | null {
  const wash = washOf(r, kind);
  const outside = tenant ?? r.tenant;
  const shop = !!outside && !settles(outside) && !wash;
  const labels = [r.name, outside, also, text(r.kind), r.use, ...(shop ? [] : [floor, ...b.labels])].map(tidy);
  const g = placeGender(...labels);
  if (!g) return null;
  const label = labels.find((l) => !!l && placeGender(l) === g) ?? labels.find((l) => !!l && (isTeamVenue(l) || roleGender(l) === g)) ?? '';
  return placeOf(g, label, wash);
}

export interface GenderRoom { room: InteriorRoom; kind: string; at: XZ; urinal?: boolean; also?: string }

export function floorGenders(rooms: GenderRoom[], b: Building, floor?: string, tenant: (id: string) => string | undefined = () => undefined): (GenderPlace | null)[] {
  const out = rooms.map((q) => roomGender(q.room, q.kind, b, floor, q.room.tenant ? tenant(q.room.tenant) : undefined, q.also));
  const open: number[] = [];
  rooms.forEach((q, i) => {
    const wash = washOf(q.room, q.kind);
    if (out[i] || !wash) return;
    const about = `${q.room.name ?? ''} ${q.room.use ?? ''}`.toLowerCase();
    if (SHARED.test(about) || settles(q.room.name) || settles(q.room.use) || q.room.unit || q.room.home || HOME.test(b.kind)) return;
    if (q.urinal) out[i] = placeOf('male', '', wash);
    else open.push(i);
  });
  open.sort((i, j) => (rooms[i].room.id < rooms[j].room.id ? -1 : 1));
  const left = new Set(open), gap = (i: number, j: number) => Math.hypot(rooms[i].at[0] - rooms[j].at[0], rooms[i].at[1] - rooms[j].at[1]);
  const alike = (i: number, j: number) => LOCKER.test(washOf(rooms[i].room, rooms[i].kind)) === LOCKER.test(washOf(rooms[j].room, rooms[j].kind));
  for (const i of open) {
    if (!left.has(i)) continue;
    left.delete(i);
    let mate = -1;
    for (const j of left) if (alike(i, j) && gap(i, j) < 20 && (mate < 0 || gap(i, j) < gap(i, mate))) mate = j;
    if (mate >= 0) {
      left.delete(mate);
      out[i] = placeOf('female', '', washOf(rooms[i].room, rooms[i].kind));
      out[mate] = placeOf('male', '', washOf(rooms[mate].room, rooms[mate].kind));
      continue;
    }
    const beside = rooms.findIndex((q, j) => j !== i && !!out[j] && !!washOf(q.room, q.kind) && alike(i, j) && gap(i, j) < 12);
    if (beside >= 0) out[i] = placeOf(GENDERS.find((g) => g !== out[beside]!.gender)!, '', washOf(rooms[i].room, rooms[i].kind));
  }
  return out;
}

export const welcome = (p: GenderPlace | null, gender: Gender, _role?: string) => !p || p.gender === gender;
const OUTSIDE = /coach|trainer|referee|spectator|fan|staff|custodian|janitor|cook|chef|visitor/i;

export function castRole(p: GenderPlace | null, role: string, _staff = false): string {
  if (!p) return role;
  return roleGender(role) === p.gender ? role : p.role;
}

export interface SpotLabel { label?: unknown; tenant?: unknown; stand?: unknown; role?: unknown; club?: unknown; place?: unknown; occupation?: unknown }
const said = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const PLAIN = new Set(['staff', 'guest', 'sit', 'seat']);
const roleSaid = (s: SpotLabel | null | undefined) => { const r = said(s?.role); return r && !PLAIN.has(r) ? r : undefined; };

export function spotLabels(s: SpotLabel | null | undefined): string[] {
  if (!s) return [];
  return [said(s.label), roleSaid(s), said(s.club), said(s.stand), said(s.tenant), said(s.place)].filter((l): l is string => !!l);
}

const spotPlace = (l: string) => placeOf(placeGender(l)!, l, WASH.test(l.toLowerCase()) ? l.toLowerCase() : '');

export function labelSettles(s: SpotLabel | null | undefined) {
  const l = said(s?.label);
  return !!l && (!!placeGender(l) || (settles(l) && (OUTSIDE.test(l) || SHARED.test(l.toLowerCase()) || /\b(men|women)/i.test(l))));
}

export function spotGender(s: SpotLabel | null | undefined, room: GenderPlace | null): GenderPlace | null {
  const label = said(s?.label);
  if (label && labelSettles(s)) return placeGender(label) ? spotPlace(label) : null;
  const r = roleSaid(s);
  if (r) {
    const g = roleGender(r);
    if (g) return { gender: g, role: r, closed: true, team: false, label: r };
    if (OUTSIDE.test(r)) return null;
  }
  for (const l of [said(s?.club), said(s?.stand), said(s?.tenant), said(s?.place)]) {
    if (!l) continue;
    if (placeGender(l)) return spotPlace(l);
    if (settles(l)) return null;
  }
  const job = said(s?.occupation);
  if (job && roleGender(job)) return { gender: roleGender(job)!, role: job, closed: true, team: false, label: job };
  return room;
}
