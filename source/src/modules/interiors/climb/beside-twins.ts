import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, polyArea } from '../geom.ts';
import { fold } from '../hero-site.ts';
import type { HeroHop, HeroRoom, HeroSpec } from '../hero-spec.ts';
import { KINDS, isCirculation, normKind, type Kind } from '../kinds.ts';
import { TWIN_REACH, answers, promise } from './beside-names.ts';
import { fittedOf } from './beside-plan.ts';
import { rareUse, sameNamed, twinRoot } from './beside-twin-pieces.ts';

export type Twins = Map<string, { was: InteriorRoom; by: InteriorRoom[] }>;

const core = (k: Kind) => k === 'stairs' || k === 'elevator';
const SERVICE = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'garage']);
const WET = new Set<Kind>(['restroom', 'bathroom']);
const fixed = (r: InteriorRoom, k: Kind) => core(k) || k === 'reserved' || r.kind === 'void' || !!r.home;
const numbers = (r: InteriorRoom) => new Set(`${r.number ?? ''} ${r.name ?? ''}`.toLowerCase().match(/\b[a-z]{0,2}\d{2,4}[a-z]{0,2}\b/g) ?? []);

export function twinsOf(L: InteriorLayout, specs: readonly HeroSpec[], hops: readonly HeroHop[] = [], host = ''): (f: InteriorFloor) => Twins {
  const declared = new Map<string, { level: number; r: HeroRoom }[]>(), owners = new Map<string, number>(), unnamed: { level: number; r: HeroRoom }[] = [];
  const pieces = !specs.some((s) => s.id?.startsWith('int_sc_'));
  for (const s of specs) for (const l of s.levels) for (const r of l.rooms) {
    const k = normKind(r.room.kind, String(L.kind ?? ''));
    if (pieces && !r.source && !fixed(r.room, k)) unnamed.push({ level: l.level, r });
    if (!r.source || fixed(r.room, k)) continue;
    declared.set(r.source, [...(declared.get(r.source) ?? []), { level: l.level, r }]);
  }
  for (const f of L.floors) for (const id of new Set(f.rooms.map((r) => r?.id))) if (id) owners.set(id, (owners.get(id) ?? 0) + 1);
  return (f) => {
    const out: Twins = new Map();
    if (pieces) {
      split.add(out);
      floorUses.set(out, new Set(specs.flatMap((s) => s.levels.filter((l) => l.level === f.level).flatMap((l) => l.rooms.map((r) => normKind(r.room.kind, String(L.kind ?? '')))))));
    }
    for (const was of f.rooms) {
      const list = was && (declared.get(was.id) ?? (pieces ? declared.get(twinRoot(was.id)) ?? unnamed.filter((q) => q.level === f.level && sameNamed(q.r.room, was)) : undefined));
      if (!list?.length) continue;
      const by = list.filter((q) => q.level === f.level || owners.get(declared.has(was.id) ? was.id : twinRoot(was.id)) === 1 || (pieces && !declared.has(was.id) && !owners.has(twinRoot(was.id)))).map((q) => q.r.room);
      if (!by.length || !(was.polygon?.[0]?.length > 2)) continue;
      const k = normKind(was.kind, String(L.kind ?? ''));
      const onward = hops.some((h) => h.to.level === f.level && answers(promise(h.label, host), was, k) === 2 && (inPoly(was.polygon, ...h.to.at) || edgeDist(was.polygon, ...h.to.at) < TWIN_REACH));
      if (!onward) out.set(was.id, { was, by });
    }
    return out;
  };
}

export function copiedTwins(twins: Twins, host: string) {
  return new Set([...twins].filter(([, { was, by }]) => {
    const k = normKind(was.kind, host);
    return was.polygon?.[0]?.length > 2 && !fixed(was, k) && !isCirculation(k) && copies(was, k, by, host);
  }).map(([id]) => id));
}

function copies(r: InteriorRoom, k: Kind, by: InteriorRoom[], host: string) {
  const nums = numbers(r), area = polyArea(r.polygon);
  const told = by.filter((a) => {
    const other = numbers(a);
    return !nums.size || !other.size || [...nums].some((n) => other.has(n));
  });
  if (!told.length) return false;
  const kinds = told.map((a) => normKind(a.kind, host));
  if (!kinds.some((q) => isCirculation(q) === isCirculation(k)) && told.reduce((s, a) => s + polyArea(a.polygon), 0) < area * 0.5) return false;
  return !!r.name || !!r.number || !!r.tenant || kinds.includes(k);
}

function otherUse(k: Kind, area: number, by: InteriorRoom[], host: string, landing: boolean, used: Map<Kind, number>, floor?: Set<Kind>): Kind {
  const taken = new Set([k, ...by.map((a) => normKind(a.kind, host))]), names = new Set(by.map((a) => fold(a.name ?? '')));
  const free = (q: Kind) => !taken.has(q) && !names.has(fold(KINDS[q].label)) && !(rareUse(q) && floor?.has(q));
  const tries: Kind[] = landing ? ['lounge', 'gallery', 'game_room']
    : SERVICE.has(k) || area < 14 ? ['storage', 'office', 'meeting', 'lounge']
    : area < 45 ? ['meeting', 'lounge', 'office'] : ['lounge', 'meeting', 'open_office'];
  const left = tries.filter(free);
  if (landing || SERVICE.has(k) || area < 14) return left[0] ?? 'lounge';
  return left.sort((m, n) => (used.get(m) ?? 0) - (used.get(n) ?? 0))[0] ?? 'lounge';
}

const reused = new WeakSet<InteriorRoom>();
const split = new WeakSet<Twins>(), floorUses = new WeakMap<Twins, Set<Kind>>();
const finish = (r: InteriorRoom) => Object.fromEntries((['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const).filter((q) => r[q]).map((q) => [q, r[q]]));

export function reuseTwins(f: InteriorFloor, twins: Twins, host: string, hops: XZ[] = []) {
  if (!twins.size) return;
  const landings = [...(fittedOf(f)?.landings ?? []), ...hops], used = new Map<Kind, number>();
  f.rooms = f.rooms.map((r) => {
    if (!r?.polygon?.[0]?.length) return r;
    const twin = twins.get(r.id) ?? twins.get(split.has(twins) ? twinRoot(r.id) : r.id.replace(/(?:~s?\d+|-(?:b|k|r)\d*)+$/, ''));
    if (!twin || !(twin.was.polygon?.[0]?.length > 2)) return r;
    const k = normKind(r.kind, host), was = normKind(twin.was.kind, host), { by } = twin;
    if (reused.has(r)) { used.set(k, (used.get(k) ?? 0) + 1); return r; }
    if (fixed(r, k) || !copies(twin.was, was, by, host)) return r;
    let out: InteriorRoom;
    if (isCirculation(k)) out = { id: r.id, kind: 'corridor', polygon: r.polygon, ...finish(r) };
    else if (WET.has(k)) { const { name: _n, number: _m, ...rest } = r; out = rest; }
    else {
      const kind = otherUse(was, polyArea(r.polygon), by, host, landings.some(([x, z]) => inPoly(r.polygon, x, z)), used, floorUses.get(twins));
      used.set(kind, (used.get(kind) ?? 0) + 1);
      out = { id: r.id, kind, name: KINDS[kind].label, polygon: r.polygon };
    }
    reused.add(out);
    return out;
  });
}

const noted = new WeakMap<object, Twins>();
export const noteTwins = (C: object, twins: Twins) => { noted.set(C, twins); };
export const twinsNoted = (C: object): Twins => noted.get(C) ?? new Map();
