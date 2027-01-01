import type { XZ } from '../../../core/data.ts';
import { CATALOG, knownKind, type ItemDef } from '../catalog.ts';
import type { Look } from '../character.ts';
import type { Pantry, Ware } from '../gen/dining-stock.ts';
import type { Accent, Mood } from '../looks/spec.ts';
import type { PRoom } from '../plan.ts';

export type Seating = 'booths' | 'banquette' | 'communal' | 'high_tops' | 'lounge' | 'small_tables' | 'four_tops' | 'round_tables' | 'loose';
export type Tone = 'chair' | 'booth' | 'stool' | 'sofa' | 'table';
type Slot = 'chair' | 'stool' | 'two' | 'booth' | 'bench' | 'high';

export interface Recorded {
  look?: Look; accents?: Accent[]; light?: Mood;
  seating?: Seating[]; colours?: Partial<Record<Tone, number>>; models?: Partial<Record<Slot, string>>;
  kiosks?: number; wants?: string[];
  lanterns?: number; mosaic?: boolean; festoon?: boolean; cloth?: number;
}
export interface Dressed extends Recorded { id: string; main: boolean }

const noted = new WeakMap<PRoom, Dressed>();
export const dressedAs = (r: PRoom) => noted.get(r);
export const note = (r: PRoom, d: Dressed | undefined) => { if (d) noted.set(r, d); else noted.delete(r); };

const ASKS: Partial<Record<Seating, string>> = { booths: 'booth', communal: 'communal_table', high_tops: 'high_table', lounge: 'sofa', round_tables: 'round_table' };
const TABLES = new Set(['table', 'cafe_table', 'high_table', 'round_table']);
const BENCH = 'furn_hd_var_com_booth_bench_b', KIOSK = 'furn_com_kiosk_order';

const built = (kind: string, src: string, size: [number, number, number]): Ware => {
  const def: ItemDef = { ...CATALOG[kind], size };
  return { kind, src, def, w: size[0], h: size[1], d: size[2], top: 0, local: false, till: 0 };
};

export function stockEatery(k: Pantry) {
  const d = dressedAs(k.r);
  if (!d) return;
  const sorts = new Set(d.seating ?? []), ask = (w: string) => { if (!k.wants.includes(w)) k.wants.push(w); };
  if (boothless(k.r) && !k.count('booth')) k.wants = k.wants.filter((w) => knownKind(w) !== 'booth');
  const kinds = [...sorts].filter((s) => s !== 'loose'), only = onlyTables(k.r), sole = kinds.length === 1 && (sorts.has('round_tables') || sorts.has('high_tops'));
  if ((only || sole) && ![...TABLES].some((t) => k.count(t))) {
    k.wants = k.wants.filter((w) => !TABLES.has(knownKind(w) ?? '') || /communal|hot.?pot/.test(w));
    if (only) ask(only);
  }
  for (const s of sorts) if (ASKS[s]) ask(ASKS[s]);
  if (d.main) for (const w of d.wants ?? []) ask(w);
  if (d.main && d.kiosks && k.e.part !== 'dine') {
    ask('kiosk'); k.counted.set('atm', { src: 'kiosk', n: d.kiosks });
    const named = k.named.bind(k);
    k.named = (src, kind) => (src === 'kiosk' ? named(src, kind) ?? k.exact('atm', KIOSK, 'kiosk') ?? built('atm', 'kiosk', [0.65, 1.75, 0.45]) : named(src, kind));
  }
  const m = d.models ?? {};
  const prefer = (slot: 'chair' | 'stool' | 'two' | 'booth' | 'high', kind: string) => {
    const id = m[slot];
    if (!id) return;
    const usual = k[slot].bind(k);
    k[slot] = () => k.own((_, c) => c === kind, kind) ?? k.exact(kind, id) ?? usual();
  };
  prefer('chair', 'chair'); prefer('stool', 'stool'); prefer('two', 'cafe_table'); prefer('booth', 'booth'); prefer('high', 'high_table');
}

export function boothless(r: PRoom) {
  const s = dressedAs(r)?.seating;
  return !!s && !s.includes('booths') && (s.includes('loose') || s.includes('banquette'));
}

export function onlyTables(r: PRoom): 'cafe_table' | 'table' | '' {
  const s = dressedAs(r)?.seating ?? [];
  return s.includes('small_tables') === s.includes('four_tops') ? '' : s.includes('small_tables') ? 'cafe_table' : 'table';
}

interface Bit { p: Ware; x: number; y: number; fx: number; fy: number }
interface Set { bits: Bit[]; hw: number; hd: number; seats: number }
interface Edge { o: XZ; t: XZ; n: XZ; len: number; depth: number }
export interface Rows {
  k: Pantry; r: PRoom; area: number; sides: Edge[];
  put(g: Set, c: XZ, f: XZ, gap: number, wall?: number): boolean;
  closed(s: Edge, t: number): boolean;
  glazed(s: Edge, t0: number, t1: number): boolean;
  table(t: Ware, c: Ware, mode?: 'pair' | 'cross' | 'wall'): Set;
}

export function recordedSeating(F: Rows, table: Ware, chair: Ware) {
  const d = dressedAs(F.r);
  if (!d?.seating) return;
  if (d.seating.includes('banquette') && !/hot.?pot/.test(table.src)) benches(F, d, table, chair);
  feature(F, d, chair);
}

function feature(F: Rows, d: Dressed, chair: Ware) {
  if (F.k.pot()) return;
  const s = F.sides[0], has = (q: Seating) => d.seating!.includes(q);
  const place = (g: Set, n: number, gap: number) => {
    let done = 0;
    const cells: [number, number, number][] = [];
    for (let y = g.hd + 0.6; y < s.depth - g.hd; y += 0.6) for (let x = g.hw + 0.6; x < s.len - g.hw; x += 0.6) cells.push([x, y, Math.hypot(x - s.len / 2, y - s.depth / 2)]);
    cells.sort((a, b) => a[2] - b[2]);
    for (const [x, y] of cells) {
      if (done >= n) break;
      if (F.put(g, [s.o[0] + s.t[0] * x + s.n[0] * y, s.o[1] + s.t[1] * x + s.n[1] * y], s.n, gap, 0.4)) done++;
    }
  };
  if (has('round_tables') && F.area > 50) place(F.table(F.k.round(), chair), F.area > 180 ? 3 : 2, 0.7);
  if (has('high_tops') && F.area > 40) place(F.table(F.k.high(), F.k.stool(), 'cross'), F.area > 120 ? 3 : 2, 0.7);
}

function benches(F: Rows, d: Dressed, table: Ware, chair: Ware) {
  const bench = F.k.exact('booth', d.models?.bench ?? BENCH, 'banquette') ?? F.k.exact('booth', 'furn_com_booth_bench', 'banquette') ?? built('booth', 'banquette', [1.28, 1.1, 0.62]);
  const pitch = bench.w, deep = bench.d + 0.06 + table.d + 0.2 + chair.d / 2;
  const hd = bench.d + 0.06 + table.d / 2, cy = table.d / 2 + 0.2;
  const n = table.w >= 1.1 ? 2 : 1, off = table.w / 4;
  const bits: Bit[] = [{ p: table, x: 0, y: 0, fx: 0, fy: 1 }, { p: bench, x: 0, y: bench.d / 2 - hd, fx: 0, fy: 1 }];
  for (let i = 0; i < n; i++) bits.push({ p: chair, x: n === 1 ? 0 : (i ? off : -off), y: cy, fx: 0, fy: -1 });
  const g: Set = { bits, hw: pitch / 2 - 0.03, hd, seats: n * 2 };
  const limit = Math.max(2, Math.min(8, Math.round(F.area / 16)));
  const rows = [F.sides[1], F.sides[2], F.sides[0]].filter((s) => s.depth > deep + 1.1 && s.len > pitch * 2);
  rows.sort((a, b) => +F.glazed(a, 0, a.len) - +F.glazed(b, 0, b.len));
  let done = 0;
  for (const s of rows) {
    if (done >= 2) break;
    const slots = Math.floor(s.len / pitch);
    for (let i = 0; i < slots && done < limit; i++) {
      const t = (s.len - slots * pitch) / 2 + (i + 0.5) * pitch, o = hd + 0.03;
      if (F.closed(s, t) && F.put(g, [s.o[0] + s.t[0] * t + s.n[0] * o, s.o[1] + s.t[1] * t + s.n[1] * o], s.n, 0.02)) done++;
    }
  }
}
