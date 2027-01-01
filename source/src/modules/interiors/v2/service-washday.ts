import type { XZ } from '../../../core/data.ts';
import { cap, dist, Fit, on, type Row, type Score } from './service-fit.ts';
import type { Kit } from './service-stock.ts';

export interface Washday { style: 'shared' | 'home' | 'coin' | 'works' | 'press' | 'cleaners';   quiet?: boolean }

const centre = (r: Row): XZ => on(r.side, (r.t0 + r.t1) / 2, 0.4);

function pressing(F: Fit, recycle: boolean) {
  const t = F.k('folding') ?? F.k('foldTable');
  const row = F.tight(() => F.bank(t, cap(F.area / 10, 1, 3), F.back, { gap: 0.1 }));
  if (!row) return false;
  F.one(F.k('garments'), F.near(row));
  if (recycle) F.one(F.k('recycling'), F.handy) ?? F.one(F.k('bin'), F.handy);
  else F.one(F.k('bin'), F.handy);
  F.one(F.k('basket'), F.near(row));
  F.hang(F.k('note'), F.handy);
  return true;
}

export function laundry(F: Fit, w: Washday, recycle = false): boolean {
  if (w.style === 'press') return pressing(F, recycle);
  const A = F.area, home = w.style === 'home' || A < 8, big = w.style === 'coin' || w.style === 'works' || w.style === 'cleaners' || A > 60;
  const wash = F.k(home ? 'homeWasher' : big ? 'coinWasher' : 'washer');
  const dry = (home ? F.k('homeDryer') : F.k(big ? 'coinDryer' : 'stack')) ?? wash;
  if (!wash || !dry) return false;
  const pairs = home ? cap(A / 8, 1, 2) : cap(A / (w.style === 'cleaners' ? 16 : 5.5), 2, big ? 24 : 10);
  const main: Score = (s, t) => -Math.min(s.len, 10) * 0.8 - Math.min(dist(on(s, t), F.entry), 6) * 0.4 + (s.entry ? 4 : 0);
  const gap = 0.04, dryers = (n: number) => Math.max(1, Math.ceil(n / dry.n));

  if (w.style === 'cleaners') {
    const d = F.k('desk');
    if (d && F.door) {
      const n: XZ = F.door.a === F.r.i ? [-F.door.n[0], -F.door.n[1]] : F.door.n;
      F.place(F.spots((p) => Math.abs(dist(p, F.entry) - 4.5)), (x, z) => F.group(d, x, z, n, [], 1.1));
    }
  }

  const fold = home ? F.k('foldTable') : F.k('folding') ?? F.k('foldTable');
  let first: Row | null = null, washed = 0, dried = 0;
  for (let n = Math.min(pairs, 6); n >= 1 && !first; n--) {
    if (n < Math.min(pairs, 6) * 0.6) break;
    const ks = [...Array<Kit>(n).fill(wash), ...Array<Kit>(dryers(n)).fill(dry)];
    first = (fold && A >= 10 && !home ? F.row([...ks, fold], main, { gap }) : null) ?? F.row(ks, main, { gap });
    if (first) { washed = n; dried = dryers(n) * dry.n; }
  }
  first ??= F.tight(() => F.bank(wash, Math.min(pairs, 10), main, { gap }));
  if (!first) return false;
  if (!washed) washed = first.pieces.length;
  const from = centre(first);

  const more = (k: Kit, n: number, at: Score) => {
    const r = F.bank(k, n, at, { gap });
    return r ? r.pieces.length : 0;
  };
  const beside = F.near(first);
  for (let i = 0; i < 3 && dried < washed; i++) {
    const n = F.tight(() => more(dry, dryers(washed - dried), beside) || null) ?? 0;
    if (!n) break;
    dried += n * dry.n;
  }

  const counter = first.pieces.find((p) => p.k === fold) ?? (fold && A >= 8 ? F.tight(() => F.one(fold, (s, t) => dist(on(s, t), from) * 0.5 + (s.entry ? 2 : 0))) : null);

  for (let i = 0; i < 4 && pairs - washed >= 2; i++) {
    const n = more(wash, Math.min(8, pairs - washed), beside);
    if (!n) break;
    washed += n;
    dried += more(dry, dryers(n), beside) * dry.n;
  }

  if (big && A > 80) for (let i = 0; i < cap(A / 60, 1, 4); i++) {
    const per = 5, pitch = wash.w + gap, parts: [Kit, number, number, number][] = [];
    for (let j = 0; j < per; j++) {
      const a = (j - (per - 1) / 2) * pitch;
      if (j !== 2) parts.push([wash, a, 0, 0]);
      parts.push([wash, a, -wash.d - 0.1, 2]);
    }
    if (!F.place(F.spots((p) => dist(p, F.mid), 0.6), (x, z) => F.group(wash, x, z, F.across, parts, 1.3))) break;
  }

  const table = F.k('foldTable');
  if (table && A > 14) for (let i = 0; i < (counter ? (A > 30 ? cap(A / 35, 1, 5) : 0) : 1); i++) {
    const g = F.place(F.spots((p) => Math.abs(dist(p, from) - 3.2) + dist(p, F.mid) * 0.5), (x, z) => F.group(table, x, z, F.across, [], 0.9));
    if (!g) break;
    if (i === 0) F.atop(g[0], F.k('folded'), -0.4);
  }
  if (w.style === 'cleaners') for (let i = 0; i < cap(A / 25, 2, 6); i++) if (!F.one(F.k('garments'), F.back)) break;
  if (w.style === 'works') { F.bank(F.k('shelf'), cap(A / 25, 1, 4), F.handy, { gap: 0.03 }); F.one(F.k('handSink'), beside); }
  else {
    if (A > 14 && !home) F.one(F.k(big ? 'seats' : 'bench'), F.handy);
    if (A > 25 && !home && !w.quiet) F.one(F.k('vending'), F.handy);
    if (A > 18) F.one(F.k('handSink'), beside);
    if (A > 20) F.hang(F.k('board'), F.handy) ?? F.hang(F.k('note'), F.handy);
    else F.hang(F.k('note'), F.handy);
    if (A > 60) F.hang(F.k('tv'), F.handy, 1.6);
  }
  F.one(F.k('bin'), F.handy);
  if (A > 10) F.one(F.k('basket'), counter ? F.near(counter) : beside);
  return true;
}
