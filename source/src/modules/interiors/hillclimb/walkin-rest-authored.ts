

import type { Building, Entrance } from '../../../core/data.ts';
import type { AskDoor } from '../../../core/hillclimb/walkin-rest-authored.ts';
import type { Fix } from './walkin-dh-fix.ts';
import { lapseOf } from './walkin-dh-merge-stamp.ts';
import { STAMPS } from './walkin-dh-seat-table.ts';
import type { Entry } from './walkin-dh-seat2-table.ts';

export interface Stopgap {
  stamp?: string;
  building: string;
  at: [number, number];
  front: string;
  sill: number;
  fix?: Fix;
  levels?: Entry;
}

export const REST: Record<string, Stopgap> = {

  int_gslis: { building: 'osm:way/225864307', at: [-374.5, -27.4], front: '5.4/1/', sill: 5.775, fix: { exits: { x0: { side: 'in', outY: 5.775, inY: 5.52, landing: 4.6 } } } },
  int_sc_illini_manor: { stamp: '7eumc7pl', building: 'osm:way/275865023', at: [-498.5, 91.1], front: '5.8/5/', sill: 6.6,
    levels: { levels: { 0: 0.32 }, was: 0, lift: 0, origin: [-498.5, 6.28, 90.8], stack: [[0, 0], [4, 11.52]], exits: 1 } },
  int_sc_52_e_green_st: { building: 'osm:way/621489231', at: [-1076, -319.6], front: '1.7/2/', sill: 2.02, fix: { shift: -0.18, exits: { front: { outY: 2.02, inY: 2.02 } } } },
  int_sc_56_e_green_st: { building: 'osm:way/621489227', at: [-1041.15, -316.5], front: '1.4/3/', sill: 1.88, fix: { shift: -0.16, exits: { front: { outY: 1.88, inY: 1.88 } } } },
  int_sc_green_balconies: { building: 'osm:relation/12383500', at: [-288.27, -471.59], front: '-0.7/0/', sill: -0.525, fix: { shift: -0.175, exits: { x0: { outY: -0.525, inY: -0.525 } } } },
  int_sc_605_south_fifth_st: { building: 'osm:way/245487851', at: [-425.62, -385.99], front: '-0.9/0/', sill: -0.869, fix: { shift: 0.18, exits: { main: { outY: -0.87, inY: -0.87 } } } },
};

const r1 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? (Math.round(v * 10) / 10).toFixed(1) : '-');

function nearest(b: Pick<Building, 'entrances'>, at: readonly number[]): (Entrance & { doorY?: number }) | undefined {
  let e: Entrance | undefined, low = Infinity;
  for (const q of b.entrances ?? []) {
    const g = q?.at ? Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) : Infinity;
    if (g < low) { low = g; e = q; }
  }
  return e;
}

export function frontOf(b: Pick<Building, 'baseY' | 'entrances'>, at: readonly number[]): string {
  const e = nearest(b, at);
  return `${r1(b.baseY)}/${e?.steps ?? 0}/${e?.ramp ? 'r' : ''}${e?.doorY !== undefined ? r1(e.doorY) : ''}`;
}

const SAME = 0.05;

type Find = (id: string) => Building | undefined;
let table: Record<string, Stopgap> = REST, find: Find | null = null, ask: AskDoor | undefined;
const live = new Map<string, Stopgap | null>(), joined = new Map<string, Fix>();

export function useRest(f: Find | null, list: Record<string, Stopgap> = REST, door?: AskDoor) { find = f; table = list; ask = door; live.clear(); joined.clear(); }

const own = (id: string) => (Object.hasOwn(table, id) ? table[id] : undefined);

function holds(s: Stopgap, b: Building) {
  if (frontOf(b, s.at) !== s.front) return false;
  const e = nearest(b, s.at), d = e && ask?.(b.id, e);
  return !d || (!d.site && d.y !== null && Math.abs(d.y - s.sill) <= SAME);
}

export function restOf(id: string): Stopgap | undefined {
  if (!find) return undefined;
  const s = own(id);
  if (!s) return undefined;
  let got = live.get(id);
  if (got === undefined) {
    const b = find(s.building);
    live.set(id, (got = b && holds(s, b) ? s : null));
  }
  return got ?? undefined;
}

export const restStamp = (id: string) => own(id)?.stamp;

export function withRest(id: string, base: Fix | undefined): Fix | undefined {
  const f = restOf(id)?.fix;
  if (!f || !base) return f ?? base;
  let j = joined.get(id);
  if (!j) joined.set(id, (j = { ...base, ...f, ...((base.exits || f.exits) && { exits: { ...base.exits, ...f.exits } }) }));
  return j;
}

export const MET = new Set(['int_sc_408_e_healey_st:x0', 'int_sc_the_suites_at_third:main']);

export function restNames(id: string, exit: string) {
  if (find && MET.has(`${id}:${exit}`)) return true;
  const x = restOf(id)?.fix?.exits;
  return !!x && Object.hasOwn(x, exit);
}

export function restLevels(id: string, interior: unknown): Entry | undefined {
  const s = restOf(id), stamp = s?.stamp ?? (Object.hasOwn(STAMPS, id) ? STAMPS[id] : undefined);
  if (!s?.levels || !stamp) return undefined;
  const L = lapseOf(stamp, { interior }, true);
  return L.whole || L.exits.size ? undefined : s.levels;
}

export const REST_FLOORS: Record<string, (number | null)[]> = {
  'int_gslis:x0': [0, 0, 0, 0],
};
