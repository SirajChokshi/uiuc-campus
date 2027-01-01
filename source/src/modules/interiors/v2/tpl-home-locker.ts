import type { XZ } from '../../../core/data.ts';
import { bare, Gallery, patch } from './tpl-home-dress.ts';
import { cap, dist, on, type Fit, type Piece, type Row, type Score } from './tpl-home-fit.ts';
import type { Patch } from './tpl-home-shell.ts';
import type { Kit } from './tpl-home-stock.ts';

export type Changing = 'team' | 'gym' | 'crew' | 'clinic' | 'staff';
export interface Locker {
  sort: Changing;
  wet: boolean;
  men: boolean;
  showersOnly: boolean;
  toilets: boolean;
  breaks?: boolean;
  art: string[];
  turn: number;
}

function basins(F: Fit, n: number, score: Score): Row | null {
  const long = F.k('basins');
  const row = (n >= 3 && long ? F.bank(long, Math.min(2, Math.floor(n / 3)), score) : null) ?? F.tight(() => F.bank(F.k('basin'), Math.min(n, 3), score));
  for (const p of row?.pieces ?? []) if (p.k.h < 1.3) for (let i = 0; i < p.k.n; i++) F.mount(F.k('mirror'), row!.side, p.t! + ((i + 0.5) / p.k.n - 0.5) * p.k.w, 1.08, p);
  return row;
}

function benchBefore(F: Fit, row: Row, gap: number, bench: Kit | null): number {
  if (!bench) return 0;
  const deep = Math.max(...row.pieces.map((p) => p.k.d)), W = row.t1 - row.t0;
  const b = W < bench.w + 0.2 ? { ...bench, w: Math.max(1.1, W * 0.75) } : bench;
  const n = cap(W / (b.w + 1.2), 1, 4);
  let got = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = on(row.side, row.t0 + ((i + 0.5) * W) / n, deep + gap + b.d / 2);
    if (F.group(b, x, z, row.side.n, [], 0.5)) got++;
  }
  return got;
}

function showers(F: Fit, n: number, score: Score): Row[] {
  const sh = F.k('shower'), rows: Row[] = [];
  let left = n;
  while (sh && left > 0 && rows.length < 3) {
    const row = F.bank(sh, Math.min(left, 6), rows.length ? F.near(rows[0]) : score, { front: 1 }) ?? (rows.length ? null : F.tight(() => F.bank(sh, Math.min(left, 3), score)));
    if (!row) break;
    rows.push(row); left -= row.pieces.length;
  }
  for (const r of rows) F.hang(F.k('towel'), F.near(r));
  return rows;
}
const tiling = (rows: Row[]) => rows.map((r) => patch(r.side, r.t0 - 0.3, r.t1 + 0.3, 0, 2.3));

function showerRoom(F: Fit, o: Locker): { splashes: Patch[] } | null {
  const far: Score = (s, t) => -dist(on(s, t), F.entry) - Math.min(s.len, 6) * 0.4 + (s.entry ? 4 : 0);
  const rows = showers(F, cap(F.area / 5, 1, 10), far);
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  if (o.toilets) {
    const st = F.area >= 12 && F.r.kind !== 'bathroom' ? F.bank(F.k('stall'), cap(F.area / 10, 1, 4), F.near(last)) : null;
    if (!st && !F.tight(() => F.one(F.k('wc'), F.near(last))) && F.r.kind === 'restroom') return null;
  }
  const sink = basins(F, cap(F.area / 8, 1, 6), F.handy);
  const bench = F.k('slatBench');
  let sat = 0;
  for (const r of rows) sat += benchBefore(F, r, 1.4, bench);
  if (!sat) F.one(bench, F.near(last)) ?? F.one(bench && { ...bench, w: 1.2 }, F.near(last));
  F.hang(F.k('towel'), F.near(last));
  F.one(F.k('bin'), sink ? F.near(sink) : F.handy);
  return { splashes: tiling(rows) };
}

function island(F: Fit, lock: Kit, bench: Kit | null, x: number, z: number, n: XZ, two: boolean): Piece[] | null {
  const more: [Kit, number, number, number][] = [[lock, 0, -lock.d, 2]];
  const offs = two ? [0, lock.w] : [0];
  if (two) more.push([lock, lock.w, 0, 0], [lock, lock.w, -lock.d, 2]);
  if (bench) for (const a of offs) more.push([bench, a, lock.d / 2 + 0.65 + bench.d / 2, 0], [bench, a, -lock.d * 1.5 - 0.65 - bench.d / 2, 2]);
  return F.group(lock, x, z, n, more, 0.8);
}

export function lockerRoom(F: Fit, o: Locker): { splashes: Patch[]; feature?: Patch } | null {
  if (o.showersOnly) return showerRoom(F, o);
  const lock = F.k('lockers'), bench = F.k('slatBench');
  if (!lock) return null;
  const G = new Gallery(F, o.art, o.turn);
  const far: Score = (s, t) => -dist(on(s, t), F.entry) - Math.min(s.len, 8) * 0.3 + (s.entry ? 5 : 0);
  const wet = o.wet && F.area >= 22;

  let sink: Row | null = null, washed: Row[] = [];
  if (wet) {
    washed = showers(F, cap(F.area / 16, 2, 10), far);
    const stalls = F.bank(F.k('stall'), cap(F.area / 30, 1, 5), washed.length ? F.near(washed[0]) : far);
    if (o.men && stalls) F.bank(F.k('urinal'), cap(F.area / 45, 1, 3), F.near(stalls), { gap: 0.05 });
    const by = stalls ?? washed[0];
    sink = basins(F, cap(F.area / 18, 2, 6), by ? F.near(by) : F.handy);
  }

  const show: Score = (s, t) => (s.entry ? 3 : 0) + Math.abs(t - s.len / 2) * 0.4 - Math.min(s.len, 6) * 0.4;
  let head: Piece | null = null;
  if (o.sort === 'team') {
    head = (F.area >= 40 ? F.one(F.k('trophies'), show) : null) ?? F.hang(F.k('wallTv'), show, 1.1);
    if (head?.k.name === 'trophies') F.hang(F.k('wallTv'), F.near(head), 1.1);
  } else if (o.sort === 'crew') {
    head = F.hang(F.k('notice'), show, 1.05);
    if (F.area >= 25) F.one(F.k('cupboard'), head ? F.near(head) : show);
  } else if (o.sort === 'clinic') {
    head = F.one(F.k('cupboard'), sink ? F.near(sink) : show);
    F.hang(F.k('cork'), F.handy, 1.3);
  } else if (o.sort === 'staff') head = F.hang(F.k('notice'), F.handy, 1.05) ?? F.hang(F.k('cork'), F.handy, 1.3);
  else head = F.hang(F.k('cork'), F.handy, 1.3);
  if (o.breaks) {
    const spots = F.spots((p) => dist(p, F.mid), 0.5, 1.5);
    for (let i = 0; i < cap(F.area / 50, 1, 3); i++) if (!F.place(spots, (x, z) => F.dining(F.k('longTable'), F.k('chair'), x, z, F.across, 0.9))) break;
  }

  const rows: Row[] = [];
  let left = cap(F.area / 8, 1, 24);
  const wall: Score = (s, t) => -Math.min(s.len, 10) * 0.5 + (s.entry ? 2 : 0) + Math.min(t, s.len - t) * 0.15;
  while (left > 0 && rows.length < 10) {
    const row = F.bank(lock, Math.min(left, 4), rows.length ? F.near(rows[rows.length - 1]) : wall, { front: 0.7 });
    if (!row) break;
    rows.push(row); left -= row.pieces.length;
  }
  if (!rows.length) {
    const r = F.tight(() => F.row([lock], wall) ?? F.row([{ ...lock, w: lock.w * 0.75 }], wall));
    if (!r) return null;
    rows.push(r);
  }
  let sat = 0;
  for (const r of rows) sat += benchBefore(F, r, 0.75, bench);
  if (!sat && bench) {
    const short = { ...bench, w: 1.2 };
    F.one(bench, F.near(rows[0])) ?? F.eased(0.6, () => F.one(short, F.near(rows[0])) ?? benchBefore(F, rows[0], 0.75, short));
  }

  if (!wet && F.area >= 12) sink = basins(F, cap(F.area / 20, 1, 3), F.handy);

  if (F.area >= 60 && F.short >= 6.5) {
    const ring = o.sort === 'team' && F.area >= 90 ? Math.min(F.short * 0.3, 6) : 0;
    const spots = F.spots((p) => (dist(p, F.mid) < ring ? Infinity : Math.abs(dist(p, F.mid) - ring)), 0.6, 2.6);
    const two = F.area >= 120;
    for (let i = 0; i < cap(F.area / (two ? 55 : 40), 1, 8); i++) {
      const g = F.place(spots, (x, z) => island(F, lock, bench, x, z, F.across, two)) ?? (two ? F.place(spots, (x, z) => island(F, lock, bench, x, z, F.across, false)) : null);
      if (!g) break;
    }
  }

  if (o.sort !== 'staff') for (let i = 0; i < cap(F.area / 60, 1, 3); i++) G.hang(bare(F), 1);
  if (wet) F.hang(F.k('homeMirror'), sink ? F.near(sink) : F.handy, 0.8);
  F.hang(F.k('clock'), F.handy, 2.1);
  F.one(F.k('bin'), sink ? F.near(sink) : F.handy);
  if (F.area > 60) F.one(F.k('bin'), F.near(rows[rows.length - 1]));
  if (F.area >= 30 && (o.sort === 'gym' || o.sort === 'team') && washed[0]) F.one(F.k('basket'), F.near(washed[0]));
  return { splashes: tiling(washed), feature: head?.side ? patch(head.side, head.t! - 1.8, head.t! + 1.8) : undefined };
}
