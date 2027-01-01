
import type { WorldData, XZ } from './data.ts';

type P3 = [number, number, number];
type Box = [number, number, number, number];
type Obj = Record<string, unknown>;

export interface MovedHome {
  home: string; asset: string; building: string;
  key: string;
  prefix: string; main: string;
  name: string; address: string;
  where: string;
  old: RegExp;
  was: { names: string[]; taglines: string[];   door: P3; spawn: P3 };
  gone: XZ[];
}

export const MOVED_HOMES: MovedHome[] = [{
  home: 'healey', asset: 'home_healey', building: 'osm:way/245487839', key: 'apt103', prefix: 'apt103_', main: 'apt103_living',
  name: '411 E Healey St, Apt 103', address: '411 E Healey St Apt 103, Champaign, IL 61820', where: 'off the courtyard at Healey and Fifth',
  old: /apt3(?!\d)|\b(apt|apartment|unit)\.?\s*#?3\b/i,
  was: {
    names: ['411 E Healey St, Apt 3', '411 E Healey St Apt 3', '411 E Healey St Apt 3, Champaign, IL 61820', '411 E Healey St Apt 3, Champaign, IL'],
    taglines: ['A renovated three-bedroom at Healey and Fifth.', 'A shared three-bedroom just off Fifth Street.'],
    door: [-439.05, 0.6, -426.5], spawn: [-456.4, 0.6, -416.2],
  },
  gone: [[-439.05, -426.5], [-447.45, -426.5]],
}];

const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isP3 = (v: unknown): v is P3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function movedBy(building: unknown, rooms: Iterable<string>): MovedHome | undefined {
  const m = MOVED_HOMES.find((q) => q.building === building);
  if (m) for (const id of rooms) if (id.startsWith(m.prefix)) return m;
  return undefined;
}

export function movedHome(extra: unknown): MovedHome | undefined {
  const x = obj(extra);
  return movedBy(x.buildingId, list(x.rooms).map(obj).flatMap((r) => (r.inHome === true && typeof r.id === 'string' ? [r.id] : [])));
}

const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
export function movedTagline(m: MovedHome, kinds: string[]) {
  const n = WORDS[kinds.filter((k) => /bed/.test(k)).length];
  return `A ${n ? `${n}-bedroom ` : ''}first-floor apartment ${m.where}.`;
}

export function movedNames(m: MovedHome, extra: unknown) {
  const x = obj(extra), given = obj(x.home);
  const fresh = (v: unknown) => { const t = text(v); return t && !m.old.test(t) && !m.was.taglines.includes(t) ? t : ''; };
  const kinds = list(x.rooms).map(obj).filter((r) => r.inHome === true).map((r) => text(r.kind));
  return { name: fresh(given.name) || m.name, address: fresh(given.address) || m.address, tagline: fresh(x.tagline) || fresh(given.tagline) || movedTagline(m, kinds) };
}

export function staleRecord(m: MovedHome, extra: unknown) {
  const given = obj(obj(extra).home), ids = [given.roomId, ...list(given.roomIds)].filter((v): v is string => typeof v === 'string');
  return ids.some((id) => m.old.test(id));
}

export function doorApproach(extra: unknown): P3[] {
  const l = list(obj(obj(extra).door).approach);
  return l.length && l.every(isP3) ? (l as P3[]).map(([x, y, z]) => [x, y, z]) : [];
}

export function groundLevel(floors: readonly { y?: number }[], doorY: number | undefined): number {
  if (typeof doorY !== 'number' || !Number.isFinite(doorY)) return 0;
  let best = 0, off = Infinity, low = Infinity;
  for (const f of floors) { const y = f?.y ?? 0, d = Math.abs(y - doorY); low = Math.min(low, y); if (d < off) { off = d; best = y; } }
  return best === low ? best : 0;
}

const claimed = new WeakMap<WorldData, Map<string, Box[]>>();
export function claimGround(data: WorldData, building: string, boxes: Box[]) {
  let all = claimed.get(data);
  if (!all) claimed.set(data, (all = new Map()));
  all.set(building, boxes);
}
export const claimedGround = (data: WorldData, building: string): Box[] => claimed.get(data)?.get(building) ?? [];
