

import type { AssetEntry } from '../assets.ts';
import type { Demand, Kind } from '../texel-fit.ts';
import type { Named } from './tripload-net.ts';
import { BAKED_HOMES } from './tripload-table.ts';

type Size = [number, number] | null;

export interface Known extends Named { check: string; sizes: number[] }
export type Table = Record<string, Known>;

const KINDS: Kind[] = ['data', 'normal', 'colour'];
const ROW = 5;
const VERSION = 1;
const STORE = 'commons-campus.tripload.';

export const tripCapStats = { known: 0, measured: 0, early: 0, late: 0, stale: 0 };

function hash(s: string) {
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

function inputsOf(e: AssetEntry) {
  const x = (e.extra ?? {}) as Record<string, unknown>;
  return JSON.stringify([VERSION, e.maps, e.lods?.map((l) => l.maps), x.hifi, x.placement, x.collision, x.floors, x.rooms]);
}

export const checkOf = (e: AssetEntry, text: string, lengths: number[]) => hash(`${inputsOf(e)}|${lengths.join()}|${text}`);

export function pack(demand: (Demand | null)[], sizes: Size[]): number[] {
  return sizes.flatMap((s, i) => { const d = demand[i]; return [s?.[0] ?? 0, s?.[1] ?? 0, d ? KINDS.indexOf(d.kind) + (d.keep ? 4 : 0) : -1, d?.edge ?? 0, d?.weight ?? 0]; });
}
export function unpack(rows: number[]) {
  const demand: (Demand | null)[] = [], sizes: Size[] = [];
  for (let i = 0; i + ROW <= rows.length; i += ROW) {
    const [w, h, k, edge, weight] = rows.slice(i, i + ROW);
    sizes.push(w || h ? [w, h] : null);
    demand.push(k < 0 ? null : { kind: KINDS[k & 3], keep: k >= 4, edge, weight });
  }
  return { demand, sizes };
}

let table: Table = BAKED_HOMES;
const memory = new Map<string, Known>();
export function useTable(t: Table) { table = t; memory.clear(); }
export function offerKnown(path: string, k: unknown) { if (valid(k as Known)) table = { ...table, [path]: k as Known }; }

const valid = (k: Known | null | undefined): k is Known => !!k && typeof k.check === 'string' && Array.isArray(k.buffers) && Array.isArray(k.images) && Array.isArray(k.sizes);

function stored(path: string): Known | undefined {
  if (memory.has(path)) return memory.get(path);
  try { const s = globalThis.localStorage?.getItem(STORE + path), v = s ? JSON.parse(s) : null; if (valid(v)) { memory.set(path, v); return v; } } catch {   }
}
export function remember(path: string, k: Known) {
  memory.set(path, k);
  try { globalThis.localStorage?.setItem(STORE + path, JSON.stringify(k)); } catch {   }
}
export const namedAhead = (path: string): Named | undefined => stored(path) ?? (valid(table[path]) ? table[path] : undefined);

export interface EarlyPlan { path: string; text: string; lengths: number[]; named: Named;   shaped: Promise<unknown>;   caps?: EarlyCaps }

export interface EarlyCaps {
  cap(i: number): Promise<number | undefined>;
  all: Promise<void>;
}

interface Work {
  choose(d: (Demand | null)[], s: Size[], force?: number): number[];
  worth(s: Size): boolean;
  read(i: number): Promise<Size>;
  measure(files: string[]): Promise<(Demand | null)[]>;
  settle(d: (Demand | null)[], caps: number[]): void;
  fix(i: number, cap: number): void;
  kinds(d: (Demand | null)[]): void;
}

export function fixedCap(choose: Work['choose'], d: Demand | null, s: Size): number | undefined {
  if (!d || d.keep || !s) return choose([d], [s], 0)[0];
  const c = choose([d], [s], 0)[0];
  for (const p of [2, 1, 0.75, 0.5, 0.25]) if (choose([d], [s], p)[0] !== c) return undefined;
  return c;
}

export function earlyCaps(plan: EarlyPlan, entry: AssetEntry, files: string[], w: Work): EarlyCaps {
  const give: ((c: number | undefined) => void)[] = [];
  const caps = files.map(() => new Promise<number | undefined>((r) => give.push(r)));
  const given = new Set<number>();
  const set = (i: number, c: number | undefined) => { if (!given.has(i)) { given.add(i); give[i](c); } };
  const finish = (d: (Demand | null)[], s: Size[]) => {
    if (!s.some(w.worth)) { files.forEach((_, i) => set(i, undefined)); return; }
    const c = w.choose(d, s);
    w.settle(d, c); w.kinds(d);
    c.forEach((v, i) => set(i, v));
  };
  const check = checkOf(entry, plan.text, plan.lengths);
  const seen = [table[plan.path], stored(plan.path)].filter(valid), k = seen.find((q) => q.check === check && q.sizes.length === files.length * ROW);

  const run = async () => {
    if (k) {
      tripCapStats.known++;
      const { demand, sizes } = unpack(k.sizes);
      finish(demand, sizes);
      await Promise.all(files.map((_, i) => w.read(i)));
      return;
    }
    if (seen.length) tripCapStats.stale++;
    tripCapStats.measured++;
    const sizes: (Size | undefined)[] = files.map(() => undefined);
    let demand: (Demand | null)[] | null = null, any = false, whole = true;
    const tryOne = (i: number) => {
      const s = sizes[i];
      if (!demand || !any || s === undefined || given.has(i)) return;
      const c = fixedCap(w.choose, demand[i] ?? null, s);
      if (c !== undefined) { tripCapStats.early++; w.fix(i, c); set(i, c); }
    };
    const reads = files.map(async (_, i) => { const s = (sizes[i] = await w.read(i).catch(() => { whole = false; return null; })); if (!any && w.worth(s)) { any = true; files.forEach((_, j) => tryOne(j)); } else tryOne(i); return s; });
    const measured = plan.shaped.then(() => w.measure(files)).then((d) => { demand = d; w.kinds(d); files.forEach((_, i) => tryOne(i)); return d; });
    measured.catch(() => {});
    const all = await Promise.all(reads);
    if (!all.some(w.worth)) { finish([], all); return; }
    const d = await measured;
    tripCapStats.late += files.length - given.size;
    finish(d, all);
    if (whole) remember(plan.path, { check, ...plan.named, sizes: pack(d, all) });
  };
  const all = run().catch((err) => { console.warn(`textures of ${entry.id}`, err); }).finally(() => files.forEach((_, i) => set(i, undefined)));
  return { cap: (i) => caps[i] ?? Promise.resolve(undefined), all };
}
