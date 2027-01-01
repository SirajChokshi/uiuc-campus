

import type { Building, Business } from '../../../core/data.ts';
import type { InteriorRoom } from '../api.ts';
import { lookOf } from '../character.ts';
import { rd, rw } from '../geom.ts';
import { KINDS, isCirculation, type Kind } from '../kinds.ts';
import { siteOf, type Matcher } from '../match.ts';
import type { PRoom, Plan } from '../plan.ts';
import { across, gap } from './closedoff-edit.ts';
import { BACK, fixed, isCommon, isCommons, isHall, isLet, said, type Floor, type Unit } from './closedoff-who.ts';

const DESKS = new Set<Kind>(['office', 'open_office', 'meeting', 'clinic']);
const MOVES = new Set<Kind>([...DESKS, 'lab', 'computer_lab', 'classroom', 'mailroom', 'laundry']);
const GENERIC = /^(meeting|conference|exam|treatment|therapy) room( \d+)?$|^(private )?office( \d+)?$|^open office$|^storage$/i;

export interface Mover { P: Plan; F: Floor; b: Building; tenants: Business[]; generated: boolean; match?: Matcher }

const plain = (r: PRoom) => !r.src.name || GENERIC.test(r.src.name);
const stem = (r: PRoom) => r.src.id.split('~')[0];

function movable(M: Mover, r: PRoom) {
  const s = r.src as InteriorRoom & { curated?: unknown };
  if (!r.reached || fixed(r) || s.space || s.spaceOf || s.unit || s.home || s.furniture?.length || s.curated || s.number || r.look?.set) return false;
  if ((M.P.floor as { curated?: unknown }).curated || r.h > M.P.height + 1.5) return false;
  if (M.P.links.some((l) => l.room === r.i) || r.doors.some((d) => d.b < 0) || M.F.ways.some((w) => w.room === r.i)) return false;
  const local = M.match?.at(siteOf(M.b.id, { id: s.id, kind: s.kind }, r.kind, [], undefined));
  return !local?.some((l) => l.rooms.has(s.id.toLowerCase()));
}

function set(M: Mover, r: PRoom, src: InteriorRoom, kind: Kind, owner: number) {
  r.src = src; r.kind = kind; r.label = src.name || KINDS[kind].label;
  const look = M.generated ? undefined : lookOf(M.b, src, kind);
  if (look) r.look = look; else delete r.look;
  const was = M.F.of[r.i];
  if (was >= 0) M.F.units[was].rooms = M.F.units[was].rooms.filter((i) => i !== r.i);
  M.F.of[r.i] = owner;
  if (owner >= 0) M.F.units[owner].rooms.push(r.i);
}

const holder = (M: Mover, u: Unit) => u.t?.id ?? u.rooms.map((i) => M.P.rooms[i].src.tenant).find(Boolean);

function adopt(M: Mover, r: PRoom, k: number) {
  const u = M.F.units[k], tenant = holder(M, u);
  const rest: InteriorRoom = { ...r.src, tenant };
  for (const f of ['use', 'name', 'capacity', 'furnishings', 'furnishingSet'] as const) delete rest[f];
  if (!tenant) delete rest.tenant;
  if (BACK.has(r.kind)) { set(M, r, { ...rest, ...(r.src.name ? { name: r.src.name } : {}) }, r.kind, k); return; }
  if (!u.venue) {
    const main = u.rooms.map((i) => M.P.rooms[i]).filter((q) => DESKS.has(q.kind)).sort((p, q) => q.area - p.area)[0];
    if (main?.kind === 'clinic' && r.area <= 45) set(M, r, { ...rest, kind: 'treatment_room', name: 'Treatment room' }, 'clinic', k);
    else if (r.area > 60) set(M, r, { ...rest, kind: 'open_office' }, 'open_office', k);
    else if (r.kind === 'meeting') set(M, r, { ...rest, kind: 'conference_room', name: 'Meeting Room' }, 'meeting', k);
    else set(M, r, { ...rest, kind: 'office' }, 'office', k);
    return;
  }
  const bare = { ...rest };
  for (const f of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) delete bare[f];
  const has = (f: (q: PRoom) => boolean) => u.rooms.some((i) => f(M.P.rooms[i]));
  const food = has((q) => q.kind === 'cafe' || q.kind === 'restaurant' || q.kind === 'dining' || q.kind === 'bar');
  if (food && !has((q) => q.kind === 'kitchen' || q.kind === 'kitchen_pro') && r.area >= 15 && r.area <= 120) set(M, r, { ...bare, kind: 'kitchen', name: 'Kitchen' }, 'kitchen_pro', k);
  else if (food && r.area > 50) set(M, r, { ...bare, kind: 'dining_room', name: 'Private dining room' }, 'dining', k);
  else if (r.area >= 12 && r.area <= 30 && !has((q) => q.kind === 'office')) set(M, r, { ...bare, kind: 'office', name: "Manager's office" }, 'office', k);
  else set(M, r, { ...bare, kind: 'storage', name: 'Storage' }, 'storage', k);
}

function carry(M: Mover, from: PRoom, to: PRoom, owner: number) {
  set(M, to, { ...from.src, id: to.src.id, polygon: to.src.polygon }, from.kind, owner);
}

const fits = (a: PRoom, b: PRoom, slack: number) => Math.max(a.area, b.area) / Math.min(a.area, b.area) <= slack && Math.min(rw(b.inner), rd(b.inner)) >= Math.min(3, Math.min(rw(a.inner), rd(a.inner)) * 0.8);
const beside = (P: Plan, r: PRoom) => r.doors.filter((d) => d.b >= 0 && d.kind !== 'window').map((d) => P.rooms[across(d, r.i)]);

export function rehouse(M: Mover, pocket: number[], gate: number): boolean {
  const { P, F } = M, R = P.rooms, G = R[gate], k = F.of[gate];
  const rooms = pocket.map((i) => R[i]);
  if (!rooms.length || rooms.length > 6 || !rooms.every((r) => movable(M, r) && (MOVES.has(r.kind) || BACK.has(r.kind)))) return false;
  const lead = rooms.slice().sort((p, q) => +(F.of[q.i] >= 0) - +(F.of[p.i] >= 0) || +plain(p) - +plain(q) || q.area - p.area)[0];
  const j = F.of[lead.i];
  if (rooms.some((r) => (F.of[r.i] >= 0 && F.of[r.i] !== j) || (!plain(r) && r !== lead && !BACK.has(r.kind) && (j < 0 || F.of[r.i] !== j)))) return false;

  if (k < 0) {
    if (j < 0 || F.units[j].venue || rooms.length !== 1 || !isLet(G) || !plain(G) || !movable(M, G) || !DESKS.has(G.kind) || !DESKS.has(lead.kind)) return false;
    if (!beside(P, G).some((o) => isHall(F, o)) || !fits(lead, G, 5)) return false;
    carry(M, lead, G, j);
    adopt(M, lead, j);
    return true;
  }
  const U = F.units[k];
  const named = j >= 0 || !plain(lead) || isCommon(lead);
  if (!named) {
    if (U.venue) {
      if (rooms.length > 2 || lead.area > 120) return false;
    } else if (!rooms.every((r) => DESKS.has(r.kind) || BACK.has(r.kind))) return false;
    for (const r of rooms) adopt(M, r, k);
    return true;
  }
  if (j >= 0 && F.units[j].venue) return false;
  if (j >= 0 && F.units[j].rooms.some((i) => !pocket.includes(i))) {
    const rest = F.units[j].rooms.filter((i) => !pocket.includes(i)).reduce((n, i) => n + R[i].area, 0);
    if (U.venue || rooms.length > 2 || !MOVES.has(lead.kind) || rooms.reduce((n, r) => n + r.area, 0) > rest / 3) return false;
    for (const r of rooms) adopt(M, r, k);
    return true;
  }
  if (!MOVES.has(lead.kind) || rooms.filter((r) => !plain(r) && !BACK.has(r.kind)).length > 1) return false;
  const spare = R.filter((r) => r !== G && !pocket.includes(r.i) && F.of[r.i] < 0 && !r.src.tenant && plain(r) && !isCommon(r) && MOVES.has(r.kind) && fits(lead, r, 2.2)
    && !P.rooms.some((q) => q !== r && stem(q) === stem(r))
    && beside(P, r).some((o) => isHall(F, o) || (isCommons(F, o) && j < 0)) && beside(P, r).every((o) => F.of[o.i] < 0 && (isCirculation(o.kind) || isCommons(F, o) || BACK.has(o.kind)))
    && (!r.windows.length === !lead.windows.length || r.windows.length > 0) && !/vault|server|secure/i.test(said(r)) && movable(M, r));
  const cost = (r: PRoom) => Math.abs(Math.log(r.area / lead.area)) * 4 + (r.kind === lead.kind ? 0 : 1) + (isLet(r) ? 0 : 0.5) + gap(r.spot, lead.spot) / 40;
  const to = spare.sort((p, q) => cost(p) - cost(q))[0];
  if (!to) return false;
  carry(M, lead, to, j);
  for (const r of rooms) adopt(M, r, k);
  return true;
}
