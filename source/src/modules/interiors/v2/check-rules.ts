import * as THREE from 'three/webgpu';
import type { Building, Business, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorLayout } from '../api.ts';
import { itemKind } from '../catalog.ts';
import { stairRect, type Item, type Stair } from '../furnish.ts';
import { brandLight } from '../gen/brands-dress.ts';
import { edgeDist, inPoly, inRect, polyArea, rCenter, rd, rw, segDist } from '../geom.ts';
import { KINDS, isCirculation, type Kind } from '../kinds.ts';
import { mood } from '../looks/shell.ts';
import type { Plan, PRoom, Wall } from '../plan.ts';
import { asRecorded, badDoor, badEntry, foreign, misfit, offLimits, unusual } from './check-contents.ts';
import { CEILING, CORRIDOR, CORRIDOR_ELSE, CRUDE, DWELLING, LOCAL, NAMED, NEEDS, ROOMS, SCALE, TALL, type Size } from './check-limits.ts';
import type { Person } from './check-people.ts';
import { HOUSING, placeOf, tradeOf, type Place, type Trade } from './check-place.ts';
import { v2Light } from './run.ts';

export const RULES: Record<string, { what: string; hard?: true; per?: 'rooms' | 'people' }> = {
  crash: { what: 'building failed to prepare or stage', hard: true },
  'pass-error': { what: 'a v2 pass threw', hard: true },
  invalid: { what: 'room, piece or person with broken numbers', hard: true },
  'no-exit': { what: 'ground floor without a way out', hard: true },
  'floor-gone': { what: 'floor of the fixed set no longer exists' },
  unreachable: { what: 'room nobody can walk into', per: 'rooms' },
  'room-large': { what: 'room too large for its kind', per: 'rooms' },
  'room-small': { what: 'room too small for its kind', per: 'rooms' },
  'ceiling-high': { what: 'ceiling too high', per: 'rooms' },
  'ceiling-low': { what: 'ceiling too low', per: 'rooms' },
  'corridor-wide': { what: 'corridor too wide', per: 'rooms' },
  'corridor-long': { what: 'corridor runs too far straight', per: 'rooms' },
  'wrong-room': { what: 'kind of room foreign to the building', per: 'rooms' },
  'bad-entry': { what: 'main entrance opens into a back or private room', per: 'rooms' },
  'bad-door': { what: 'door straight between rooms that should not connect', per: 'rooms' },
  'wrong-item': { what: 'furniture foreign to the room or building', per: 'rooms' },
  'missing-item': { what: 'room lacks its defining furniture', per: 'rooms' },
  'item-scale': { what: 'furniture of unbelievable size', per: 'rooms' },
  'item-outside': { what: 'furniture through a wall or ceiling', per: 'rooms' },
  sparse: { what: 'room too bare', per: 'rooms' },
  crowded: { what: 'room too full of furniture', per: 'rooms' },
  'crude-prop': { what: 'blocky built-in stand-in', per: 'rooms' },
  'person-blocked': { what: 'person inside furniture, a wall or stairs', per: 'people' },
  'person-unwelcome': { what: 'people in a private, secure or vacant room', per: 'rooms' },
  'person-idle': { what: 'person left standing alone in open floor', per: 'people' },
  'person-crowd': { what: 'too many people in a room', per: 'rooms' },
  dark: { what: 'room too dark', per: 'rooms' },
  windowless: { what: 'living or sleeping room without a window', per: 'rooms' },
};

export interface Finding { rule: string;   score: number; room: string; kind: string; at: XZ; note: string;   known?: true }
export interface Site { b: Building; L: InteriorLayout; tenants: Business[];   recorded?: string;
    vouched?: (level: number, id: string) => string | undefined;
    air?: (x: number, z: number) => boolean;
  tenant?: (id: string) => Business | undefined }
export interface Staged { plan: Plan; stairs: Stair[]; items: Item[]; npcs: Person[] }

const r1 = (v: number) => Math.round(v * 10) / 10;
const words = (s: string) => new Set(s.split(' ') as Kind[]);
const CORE = words('stairs elevator reserved');
const PRIVATE = words('bedroom bathroom apartment');
const ACTIVE = words('gym fitness studio music gallery corridor concourse stands');
const SERVICE = words('storage mechanical restroom stairs elevator');
const MOODY = words('bar theater worship game_room');
const LIT = words('bedroom living dorm');
const SEATS = /chair|sofa|couch|stool|bench|seat|pew|booth|bed|bleacher|sectional/;
const nameOf = (it: Item) => `${it.kind} ${it.src ?? ''} ${it.model ?? ''}`.toLowerCase();
const onFloor = (it: Item) => it.y < 0.4 && it.h > 0.2 && it.kind !== 'column' && it.kind !== 'pillar';

function off(it: Item, x: number, z: number) {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z;
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - it.w / 2), Math.max(0, Math.abs(dx * s + dz * c) - it.d / 2));
}
const deepIn = (it: Item, x: number, z: number, by: number) => {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z;
  return Math.abs(dx * c - dz * s) < it.w / 2 - by && Math.abs(dx * s + dz * c) < it.d / 2 - by;
};

export function sizeOf(place: Place, r: Pick<PRoom, 'kind' | 'src'>): Size | null {
  const base = ROOMS[r.kind];
  if (!base) return null;
  const out = [...base] as Size, own = LOCAL[place]?.[r.kind];
  if (!TALL.has(r.kind)) out[2] = Math.min(out[2], CEILING[place]);
  if (own) [out[1], out[2]] = own;
  const named = NAMED[r.src.kind];
  if (named) named.forEach((v, i) => { if (v !== undefined && !(i === 2 && own)) out[i] = v; });
  return out;
}

export function lightOf(plan: Plan, r: PRoom) {
  const k = KINDS[r.kind], col = new THREE.Color().setRGB(1, 0.93 - k.warm * 0.12, 0.86 - k.warm * 0.3);
  const t = v2Light(plan, r, mood(r.src.space?.light, col, r.look?.classic || (r.src.kind === 'stage' && r.faces) ? Math.max(1, k.light) : k.light));
  const lit = brandLight(r, { bright: t.power, tone: [t.col.r, t.col.g, t.col.b] });
  const lum = 0.3 * lit.tone[0] + 0.55 * lit.tone[1] + 0.15 * lit.tone[2];
  return lit.bright * Math.min(1, lum / 0.8);
}

function runOf(r: PRoom): [number, number] {
  const ring = r.poly[0];
  let edge = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; edge += Math.hypot(a[0] - b[0], a[1] - b[1]); });
  const half = edge / 2, disc = half * half - 4 * r.area;
  const width = disc > 0 ? (half - Math.sqrt(disc)) / 2 : Math.min(rw(r.box), rd(r.box));
  let run = 0;
  const step = 0.5;
  for (const ax of [0, 1]) {
    const [a0, a1, b0, b1] = ax ? [r.box.z0, r.box.z1, r.box.x0, r.box.x1] : [r.box.x0, r.box.x1, r.box.z0, r.box.z1];
    if (a1 - a0 <= run) continue;
    const n = Math.min(24, Math.max(1, Math.ceil((b1 - b0) / 1.5)));
    for (let i = 0; i < n; i++) {
      const v = b0 + ((i + 0.5) / n) * (b1 - b0);
      let len = 0;
      for (let u = a0 + step / 2; u < a1; u += step) {
        len = (ax ? inPoly(r.poly, v, u) : inPoly(r.poly, u, v)) ? len + step : 0;
        if (len > run) run = len;
      }
    }
  }
  return [width, run];
}

function outlook(plan: Plan, w: Wall, air?: Site['air']) {
  if ((w.left >= 0 && w.right >= 0) || w.len <= 2.5) return false;
  const sg = w.left >= 0 ? 1 : -1, t = w.len / 2;
  return [1.5, 4].every((d) => {
    const x = w.a[0] + w.dx * t + w.dz * sg * d, z = w.a[1] + w.dz * t - w.dx * sg * d;
    return plan.roomAt(x, z) < 0 && (!air || air(...plan.frame.toWorld(x, z)));
  });
}

export function checkFloor(site: Site, S: Staged, ground: boolean): Finding[] {
  const { plan, items, npcs } = S, out: Finding[] = [];
  const place = placeOf(site.b, site.recorded, site.tenants, polyArea(site.b.polygon));
  const world = (p: XZ): XZ => plan.frame.toWorld(p[0], p[1]).map(r1) as XZ;
  const add = (rule: string, r: PRoom | undefined, score: number, note: string, at?: XZ) => {
    const known = !!r && ((!!r.src.space && !r.src.space.derived && !r.src.spaceOf) || !!r.src.verified);
    out.push({ rule, score: Math.round(Math.min(score, 99) * 100) / 100, room: r?.src.id ?? '', kind: r?.kind ?? '', at: world(at ?? (r ? rCenter(r.inner) : [0, 0])), note, ...(known ? { known: true as const } : {}) });
  };
  const trades = site.tenants.map(tradeOf);
  const tradeIn = (r: PRoom): Trade | undefined => {
    const id = r.src.tenant;
    if (!id) return undefined;
    const t = site.tenant?.(id) ?? site.tenants.find((q) => q.id === id || q.name === id);
    return t && tradeOf(t);
  };
  const textOf = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''} ${r.src.kind ?? ''}`.toLowerCase();
  const byRoom = plan.rooms.map((): Item[] => []), folk = plan.rooms.map((): Person[] => []);
  for (const it of items) {
    if (![it.x, it.y, it.z, it.yaw, it.w, it.h, it.d].every(Number.isFinite) || !byRoom[it.room]) { add('invalid', plan.rooms[it.room], 1, `piece ${it.kind}`); continue; }
    byRoom[it.room].push(it);
  }
  for (const n of npcs) {
    if (![n.x, n.z, n.yaw].every(Number.isFinite) || !folk[n.room]) { add('invalid', plan.rooms[n.room], 1, 'person'); continue; }
    folk[n.room].push(n);
  }
  if (ground && !plan.exits.length) add('no-exit', undefined, 1, 'no exit');
  const flights = S.stairs.map((s) => stairRect(s));
  const floor = plan.floor, upstairs = !ground && floor.level > 0, above = !floor.basement && floor.level >= 0 && !floor.under?.length;

  for (const r of plan.rooms) {
    if (r.kind === 'reserved') continue;
    if (!Number.isFinite(r.area) || !Number.isFinite(r.h)) { add('invalid', r, 1, 'room'); continue; }
    if (!r.reached) { if (r.area > 2) add('unreachable', r, 1 + r.area / 20, `${r1(r.area)} m² cut off`); continue; }
    const here = byRoom[r.i], people = folk[r.i], size = sizeOf(place, r), tenant = !!r.src.tenant;

    if (size) {
      const [least, most, top, cover] = size;
      if (r.area > most) add('room-large', r, r.area / most, `${Math.round(r.area)} m² > ${most}`);
      if (r.area < least) add('room-small', r, least / Math.max(r.area, 0.1), `${r1(r.area)} m² < ${least}`);
      if (r.h > top + 0.05) add('ceiling-high', r, r.h / top, `${r1(r.h)} m > ${top}`);
      const low = r.kind === 'gym' && r.area > 300 ? 5 : 2.3;
      if (r.h < low) add('ceiling-low', r, low / r.h, `${r1(r.h)} m < ${low}`);
      const used = here.reduce((s, it) => s + (onFloor(it) ? it.w * it.d : 0), 0) / r.area;
      const court = here.some((it) => it.h <= 0.2 && it.w * it.d > r.area * 0.3 && it.kind !== 'rug');
      if (cover && r.area >= 8 && used < cover && !court && r.src.space?.density !== 'sparse') add('sparse', r, 1 + (cover - used) / cover + Math.min(2, r.area / 200), `${r1(used * 100)}% covered < ${Math.round(cover * 100)}% of ${Math.round(r.area)} m²`);
      const full = isCirculation(r.kind) ? 0.4 : 0.7;
      if (used > full && r.area >= 8) add('crowded', r, used / full, `${Math.round(used * 100)}% covered`);
    }
    if (r.kind === 'corridor' && !r.src.unit && r.area > 10) {
      const [wide, long] = CORRIDOR[place] ?? CORRIDOR_ELSE, [w, run] = runOf(r);
      if (w > wide) add('corridor-wide', r, w / wide, `${r1(w)} m wide > ${wide}`);
      if (run > long) add('corridor-long', r, run / long, `${Math.round(run)} m straight > ${long}`);
    }
    const trade = tradeIn(r), text = textOf(r), raw = r.src.kind;
    const said = unusual(place, r.kind) ? site.vouched?.(floor.level, r.src.id) ?? (r.src.unit ? site.vouched?.(floor.level, r.src.id.split('-')[0]) : undefined) : undefined;
    const vouched = !!said && (asRecorded(said, r.kind) || (said === 'apartment_unit' && DWELLING.has(r.kind)));
    const odd = foreign({ place, kind: r.kind, text, raw, trade, trades, tenant, upstairs, mixed: site.recorded === 'mixed_use', vouched, holds: here.map((it) => it.kind) });
    if (odd) add('wrong-room', r, 1 + Math.min(3, r.area / 50), odd);
    if (ground && plan.rooms.length > 3 && badEntry(place, r.kind, tenant)) {
      const e = plan.exits.find((x) => x.out.main && x.door.a === r.i), at = e && (e.land ?? e.spot), there = at ? plan.roomAt(at[0], at[1]) : -1;
      if (e && (there === r.i || there < 0)) add('bad-entry', r, 1, `main entrance into ${r.kind}`, e.door.at);
    }
    for (const d of r.doors) {
      const o = d.a === r.i && d.b >= 0 ? plan.rooms[d.b] : undefined;
      if (o?.reached && badDoor(place, r.kind, o.kind, text, textOf(o))) { add('bad-door', r, 1, `${r.kind} opens into ${o.kind}`, d.at); break; }
    }
    const wants = new Set<string>();
    for (const q of r.src.furnishings ?? []) { wants.add(q.item); const k = itemKind(q.item); if (k) wants.add(k); }
    const spot = { place, kind: r.kind, text, trade, guest: tenant || vouched, asked: (k: string) => wants.has(k) };

    if (!CORE.has(r.kind)) {
      const need = r.kind === 'worship' && r.area < 30 ? undefined : NEEDS[r.kind];
      if (need && r.area >= 6 && !here.some((it) => need.test(nameOf(it)))) add('missing-item', r, 1 + Math.min(2, r.area / 50), `no ${need.source.split('|')[0]}`);
      const tally = new Map<string, { n: number; score: number; note: string; at: XZ }>();
      const mark = (rule: string, it: Item, score: number, note: string) => {
        const t = tally.get(rule);
        if (!t) tally.set(rule, { n: 1, score, note, at: [it.x, it.z] });
        else { t.n++; if (score > t.score) Object.assign(t, { score, note, at: [it.x, it.z] }); }
      };
      for (const it of here) {
        const label = it.src ?? it.kind;
        const why = (it as Item & { fix?: string }).fix ? null : misfit(it.kind === 'custom' ? it.src ?? '' : it.kind, it.src ?? '', spot);
        if (why) mark('wrong-item', it, 1 + Math.min(2, (it.w * it.d) / 4), why);
        const sc = SCALE[it.kind];
        if (sc && !(it as Item & { fix?: string }).fix) {
          const long = Math.max(it.w, it.d), over = Math.max(sc[0] / it.h, it.h / sc[1], sc[2] / long, long / sc[3]);
          if (over > 1) mark('item-scale', it, over, `${label} ${r1(it.w)}×${r1(it.h)}×${r1(it.d)}`);
        }
        if (it.y + it.h > r.h + 0.25 && it.kind !== 'hoop') mark('item-outside', it, (it.y + it.h) / r.h, `${label} top ${r1(it.y + it.h)} m over ${r1(r.h)} m ceiling`);
        else if (onFloor(it) && !inPoly(r.poly, it.x, it.z) && edgeDist(r.poly, it.x, it.z) > 0.3) mark('item-outside', it, 1 + edgeDist(r.poly, it.x, it.z), `${label} outside its room`);
        if (!it.model && !(it as Item & { fix?: string }).fix) {
          const stand = it.kind === 'crates' && !!it.src && itemKind(it.src) !== 'crates';
          if (stand || CRUDE.has(it.kind)) mark('crude-prop', it, 1 + Math.min(3, (it.w * it.h * it.d) / 3), stand ? `crates standing in for ${it.src}` : `built-in ${it.kind}`);
        }
      }
      for (const [rule, t] of tally) add(rule, r, t.score + Math.min(1, (t.n - 1) / 10), t.n > 1 ? `${t.note} (+${t.n - 1})` : t.note);
    }

    const light = lightOf(plan, r), least = MOODY.has(r.kind) ? 0.35 : DWELLING.has(r.kind) && (HOUSING.has(place) || PRIVATE.has(r.kind)) ? 0.75 : 0.6;
    if (!CORE.has(r.kind) && !(light >= least)) add('dark', r, least / Math.max(light || 0, 0.05), `light ${light.toFixed(2)} < ${least}`);
    if (above && LIT.has(r.kind) && !r.windows.length && r.walls.some((w) => outlook(plan, w, site.air))) add('windowless', r, 1, 'outside wall without a window');

    if (!people.length) continue;
    if (PRIVATE.has(r.kind) || SERVICE.has(r.kind) || (r.src.unit && HOUSING.has(place) && place !== 'house') || (place === 'house' && !site.tenants.length && DWELLING.has(r.kind)) || (offLimits(r.kind, text) && people.some((n) => n.visitor ?? n.role !== 'staff'))) add('person-unwelcome', r, 1 + people.length / 4, `${people.length} in ${r.kind}`, [people[0].x, people[0].z]);
    const most = Math.max(4, Math.ceil(r.area / (isCirculation(r.kind) ? 10 : 4)));
    if (people.length > most) add('person-crowd', r, people.length / most, `${people.length} people > ${most}`);
    for (const n of people) {
      const at: XZ = [n.x, n.z];
      if (n.role === 'sit') {
        if (!n.doing && !here.some((it) => (it.seat || SEATS.test(nameOf(it))) && off(it, n.x, n.z) < 0.3)) add('person-blocked', r, 1.5, 'sits on nothing', at);
        continue;
      }
      const hit = here.find((it) => it.solid && !it.parts && it.y < 1 && it.h > 0.3 && deepIn(it, n.x, n.z, 0.1));
      if (hit) add('person-blocked', r, 2, `stands in ${hit.src ?? hit.kind}`, at);
      else if (flights.some((f) => inRect(f, n.x, n.z))) add('person-blocked', r, 2, 'stands in stairs', at);
      else if (r.walls.some((w) => segDist(n.x, n.z, w.a, w.b).d < 0.15 && !w.cuts.length)) add('person-blocked', r, 1.5, 'stands in a wall', at);
      else if (n.role === 'guest' && (!n.doing || n.doing === 'idle') && !n.busy && !ACTIVE.has(r.kind) && !here.some((it) => it.h > 0.2 && it.y < 2.2 && off(it, n.x, n.z) < 2.5) && !people.some((o) => o !== n && Math.hypot(o.x - n.x, o.z - n.z) < 2.5)) {
        const [fx, fz] = yawForward(n.yaw), stares = plan.exits.some((e) => { const dx = e.spot[0] - n.x, dz = e.spot[1] - n.z, d = Math.hypot(dx, dz); return d < 10 && (dx * fx + dz * fz) / d > 0.9; });
        add('person-idle', r, stares ? 2 : 1, stares ? 'alone, staring at the entrance' : 'alone in open floor', at);
      }
    }
  }
  return out;
}
