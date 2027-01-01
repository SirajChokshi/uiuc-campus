


import { partOf } from '../gen/apartments.ts';
import type { PRoom } from '../plan.ts';
import { ON, isOn } from './adopt-on.ts';
import type { Floor, Pass } from './pass.ts';
import { purposeOf } from './sense-purpose.ts';

const raw = (r: PRoom) => String(r.src.kind ?? '').toLowerCase();
const HOMES = new Set(['apartments', 'house', 'dorm']);

const TYPES: Record<string, (r: PRoom, use: string) => boolean> = {
  living: (r) => r.kind === 'living' || (r.kind === 'apartment' && partOf(r)?.use === 'shared'),
  lobby: (r) => r.kind === 'lobby' && !/vestibule|airlock/.test(raw(r)),
  bedroom: (r) => r.kind === 'bedroom' && raw(r) !== 'hotel_room',
  hotel_room: (r) => r.kind === 'bedroom' && raw(r) === 'hotel_room',
  home_kitchen: (r, use) => r.kind === 'kitchen' && raw(r) !== 'break_room' && (!!r.src.unit || raw(r) === 'home_kitchen' || HOMES.has(use)),
  break_room: (r) => r.kind === 'kitchen' && (raw(r) === 'break_room' || /break|staff/i.test(r.src.name ?? '')),
  meeting: (r) => r.kind === 'meeting' && raw(r) !== 'study_room',
  lounge: (r) => r.kind === 'lounge' && raw(r) !== 'other',
  studio_apt: (r) => r.kind === 'apartment' && !partOf(r),
  study: (r) => (r.kind === 'meeting' || r.kind === 'library') && /study/.test(raw(r)),
  library: (r) => r.kind === 'library' && !/study/.test(raw(r)),
  exam: (r) => r.kind === 'clinic' && raw(r) !== 'patient_room',
  waiting: (r) => r.kind === 'lobby' && /waiting/.test(raw(r)),
  storage: (r) => r.kind === 'storage' && !/fitting|dock/.test(raw(r)),
  warehouse: (r) => r.kind === 'workshop' && /warehouse/.test(raw(r)),
  workshop: (r) => r.kind === 'workshop' && raw(r) === 'workshop',
  fitness: (r) => r.kind === 'fitness' && raw(r) !== 'pool',
  theater: (r) => r.kind === 'theater' && raw(r) !== 'stage',
  dining: (r) => r.kind === 'dining' || r.kind === 'dining_room',
};

const groups = new Map<string, (f: Floor, r: PRoom) => string | undefined>();
const named = new WeakMap<PRoom, Map<string, string | undefined>>();
function groupOf(set: string, f: Floor, r: PRoom) {
  let m = named.get(r);
  if (!m) named.set(r, (m = new Map()));
  if (!m.has(set)) m.set(set, groups.get(set)?.(f, r));
  return m.get(set);
}
export const grouped = (set: string, of: (f: Floor, r: PRoom) => string | undefined) => { groups.set(set, of); };

export function isType(t: string, r: PRoom, f?: Floor, set = ''): boolean {
  if (t.startsWith('group:')) return !!f && groupOf(set, f, r) === t.slice(6);
  if (t === '*') return true;
  if (t.startsWith('raw:')) return raw(r) === t.slice(4);
  if (t.startsWith('purpose:')) return !!f && purposeOf(f, r).id === t.slice(8);
  return Object.hasOwn(TYPES, t) ? TYPES[t](r, f?.use ?? '') : r.kind === t;
}

export function covers(types: readonly string[], r: PRoom, f?: Floor, set = ''): boolean {
  let yes = false;
  for (const t of types) {
    if (t[0] === '-') { if (isType(t.slice(1), r, f, set)) return false; } else if (!yes) yes = isType(t, r, f, set);
  }
  return yes;
}

export const takes = (set: string, f: Floor, r: PRoom) => isOn(set) && covers(ON[set], r, f, set);
export const takesType = (set: string, t: string) => isOn(set) && !ON[set].includes(`-${t}`) && (ON[set].includes('*') || ON[set].includes(t));

export const leaves = (set: string, t: string) => !!ON[set]?.includes(`-${t}`);

const PLANS: Record<string, string[]> = { 'tpl-e': ['studio_apt', 'purpose:studio_apartment'] };

export function adopted(set: string, pass: Pass): Pass {
  if (!isOn(set)) return {};
  const out: Pass = { ...pass };
  if (pass.room) out.room = (f, r, usual) => (takes(set, f, r) ? pass.room!(f, r, usual) : undefined);
  if (pass.owns) out.owns = (f, r) => takes(set, f, r) && pass.owns!(f, r);
  if (pass.plan && PLANS[set] && !PLANS[set].some((t) => takesType(set, t))) delete out.plan;
  if (pass.furnish) out.furnish = (f, laid) => {
    const mine = (i: { room: number }) => { const r = f.plan.rooms[i.room]; return !!r && takes(set, f, r); };
    const part = { ...laid, items: laid.items.filter(mine), npcs: laid.npcs.filter(mine) };
    const got = pass.furnish!(f, part) ?? part;
    return { ...laid, items: [...laid.items.filter((i) => !mine(i)), ...got.items], npcs: [...laid.npcs.filter((n) => !mine(n)), ...got.npcs] };
  };
  return out;
}

export function typeName(r: PRoom, f?: Floor): string {
  for (const t of ['waiting', ...Object.keys(TYPES)]) if (TYPES[t](r, f?.use ?? '')) return t;
  return Object.hasOwn(TYPES, r.kind) ? `raw:${raw(r)}` : r.kind;
}
