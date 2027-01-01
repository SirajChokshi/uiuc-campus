import { clamp } from '../geom.ts';
import { screen } from './service-draw.ts';
import { cap, dist, Fit, on, type Piece, type Row, type Score } from './service-fit.ts';

export interface Wash {
  showers: boolean;
  homely: boolean;
  single: boolean;
  men: boolean;
  crowd: boolean;
  sinksOnly: boolean;
}

function mirrorOver(F: Fit, p: Piece) {
  if (!p.side || p.k.h > 1.3) return;
  const m = F.k('mirror');
  for (let i = 0; i < p.k.n; i++) F.mount(m, p.side, p.t! + ((i + 0.5) / p.k.n - 0.5) * p.k.w, 1.08, p);
}

function basins(F: Fit, n: number, score: Score, homely: boolean, shared = false): Piece[] {
  const got: Piece[] = [];
  let left = n;
  const add = (ps: Piece[]) => { for (const p of ps) { mirrorOver(F, p); got.push(p); left -= p.k.n; } };
  const next = (): Score => (got.length ? F.near(got[got.length - 1]) : score);
  if (homely) {
    const two = n >= 2 ? F.one(F.k('homeSink2'), score) : null;
    if (two) add([two]);
    while (left > 0) { const p = F.tight(() => F.one(F.k('homeSink'), next())); if (!p) break; add([p]); }
    if (got.length) return got;
  }
  const long = (shared ? F.k('basins') : F.k('vanity')) ?? F.k('vanity') ?? F.k('basins');
  while (long && left >= 3) {
    const many = Math.min(3, Math.floor(left / 3)), row = F.bank(long, many, next());
    if (!row) break;
    add(row.pieces);
  }
  const one = F.k('basin');
  while (one && left > 0 && !got.some((p) => p.k.n > 1)) {
    const row = got.length ? F.bank(one, left, next()) : F.tight(() => F.bank(one, left, score));
    if (!row) break;
    add(row.pieces);
  }
  return got;
}

function finish(F: Fit, sink: Piece | undefined, homely: boolean, shared = false) {
  const at: Score = sink ? F.near(sink) : F.handy;
  if (homely) {
    const wet = F.pieces.find((p) => p.k.kind === 'shower') ?? sink;
    if (wet) F.hang(F.k('towel'), F.near(wet));
    F.one(F.k('homeBin'), at);
    return;
  }
  if (shared) { F.one(F.k('bin'), at); return; }
  const dry = sink ? F.hang(F.k('dryer'), at) : null;
  F.one(F.k('bin'), dry ? F.near(dry) : at);
}

function single(F: Fit, w: Wash) {
  const wc = F.k(w.homely ? 'toilet' : 'wc'), sh = w.showers ? F.k('shower') : null;
  const shower = () => sh && F.tight(() => F.one(sh, F.tucked(sh.w, F.back, 2)));
  const toilet = () => F.tight(() => F.one(wc, (s, t) => F.back(s, t) + Math.abs(Math.min(t, s.len - t) - 0.45) * 0.5));
  const roomy = F.area >= 8;
  if (roomy) shower();
  toilet();
  const sinks = basins(F, 1, (s, t) => F.handy(s, t), w.homely);
  if (!roomy) shower();
  finish(F, sinks[0], w.homely);
  return F.count('wc', 'toilet') > 0 && sinks.length > 0;
}

export function washroom(F: Fit, w: Wash): boolean {
  if (w.sinksOnly) {
    const sinks = basins(F, cap(F.area / 4, 2, 9), F.back, false);
    finish(F, sinks[0], false);
    return sinks.length > 0;
  }
  if (w.single || F.area < (w.showers ? 11 : 9)) return single(F, w);

  const stall = F.k('stall'), sh = w.showers ? F.k('shower') : null;
  const most = w.crowd ? 16 : 10;
  let want = w.showers ? cap(F.area / 10, 2, 6) : cap(F.area / (w.crowd ? 5 : 5.5), 2, most);
  const urinals = w.men && !w.showers && F.area >= 13 && F.k('urinal') ? cap(want * 0.6, 1, 6) : 0;
  if (urinals) want = Math.max(1, want - Math.ceil(urinals / 2));
  const least = urinals ? 1 : 2;

  const rows: Row[] = [];
  const far: Score = (s, t) => F.back(s, t) * 0.6 - Math.min(s.len, want + 1) * 0.8;
  const spot0 = stall ? F.tucked(stall.w * Math.min(want, 3), far, 0.3) : far;
  const first = stall && (F.bank(stall, Math.min(want, 10), spot0, { least }) ?? F.bank(stall, Math.min(want, 6), spot0, { least, front: 0.75 }));
  if (!first) return single(F, w);
  rows.push(first);
  const fixtures = () => F.count('stall', 'urinal');

  const sinkSpot: Score = (s, t) => {
    const d = dist(on(s, t), F.entry);
    return Math.abs(d - clamp(F.long * 0.35, 2.2, 5)) + (s === first.side ? 2.5 : 0) + (s.entry ? 1.5 : 0);
  };
  const ratio = (n: number) => (w.showers ? cap(F.area / 8, 2, 9) : Math.max(1, Math.round(n / 1.5)));
  const sinks = basins(F, Math.min(9, ratio(fixtures() + urinals)), sinkSpot, false, w.showers);
  if (!sinks.length) return false;

  if (sh) {
    let left = cap(F.area / 11, 1, 6);
    const spot: Score = (s, t) => -dist(on(s, t), F.entry) + (s.entry ? 4 : 0);
    while (left > 0) {
      const row = F.bank(sh, Math.min(left, 5), spot, { gap: 0.05 });
      if (!row) break;
      left -= row.pieces.length;
      if (row.pieces.length < 2) break;
    }
  }
  const ur = F.k('urinal');
  const us = urinals && ur ? F.bank(ur, urinals, F.near(first), { gap: 0.05 }) : null;
  us?.pieces.slice(1).forEach((p, i) => F.fix(screen, us.side, (p.t! + us.pieces[i].t!) / 2));

  let more = want - F.count('stall');
  while (more >= 2 && rows.length < 4) {
    const row = F.bank(stall, Math.min(more, 8), F.near(rows[rows.length - 1]), { least: 2 });
    if (!row) break;
    rows.push(row); more -= row.pieces.length;
  }
  const have = () => F.count('vanity', 'basins', 'basin');
  const lack = Math.min(12, ratio(fixtures())) - have();
  if (lack >= 3 || (lack > 0 && !sinks.some((p) => p.k.n > 1))) sinks.push(...basins(F, lack, F.near(sinks[sinks.length - 1]), false, w.showers));

  finish(F, sinks[0], false, w.showers);
  if (have() >= 6) finish(F, sinks[sinks.length - 1], false, w.showers);
  const wet = F.pieces.filter((p) => p.k.kind === 'shower');
  if (wet.length) {
    const last = wet[wet.length - 1], bench = F.k('bench');
    if (bench && F.area > 25 && !F.one(bench, F.near(last)) && F.area > 40) F.place(F.spots((p) => dist(p, [last.it.x, last.it.z])), (x, z) => F.group(bench, x, z, last.n, [], 1));
    for (let i = 0; i < Math.min(3, wet.length); i++) F.hang(F.k('towel'), F.near(wet[i * Math.ceil(wet.length / 3)] ?? last));
  }
  return true;
}
