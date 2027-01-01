import { clamp, rd, rw } from '../geom.ts';
import { bathroom } from './tpl-home-bath.ts';
import { bare, Gallery, lights, sized } from './tpl-home-dress.ts';
import { cap, dist, Fit, on, type Piece, type Row, type Score, type Side } from './tpl-home-fit.ts';
import type { Kit } from './tpl-home-stock.ts';

export interface Wash {
  showers: boolean;
  homely: boolean;
  single: boolean;
  men: boolean;
  crowd: boolean;
  sinksOnly: boolean;
  art?: string[];
  turn?: number;
  dado?: number;
  tubs?: boolean;
  dressed?: boolean;
  notice?: boolean;
  trade?: boolean;
}

function gallery(F: Fit, w: Wash) { const G = new Gallery(F, w.art ?? [], w.turn); G.low = (w.dado ?? 0) + 0.12; return G; }

const wetOne = (p: Piece) => p.k.kind === 'shower' || p.k.kind === 'bathtub';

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
    if (!got.length) { const p = F.tight(() => F.one(F.k('smallSink'), score)); if (p) add([p]); }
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
    const wet = F.pieces.find((p) => wetOne(p)) ?? sink;
    if (wet) F.hang(F.k('towel'), F.near(wet));
    F.one(F.k('wastebasket'), at);
    return;
  }
  if (shared) { F.one(F.k('bin'), at); return; }
  const dry = sink ? F.hang(F.k('dryer'), at) : null;
  F.one(F.k('bin'), dry ? F.near(dry) : at);
}

function compact(F: Fit, w: Wash, sh: Kit): boolean {
  const wc0 = F.k(w.homely ? 'toilet' : 'wc'), sink0 = F.k('smallSink') ?? F.k('basin');
  if (!wc0 || !sink0) return false;
  const wc = { ...wc0, side: 0.1 }, snug = { ...sh, w: sh.w * 0.9, d: sh.d * 0.9 };
  const spots: Score[] = [F.tucked(sh.w, F.back, 2), (s, t) => F.handy(s, t), (s, t) => Math.min(t, s.len - t) + F.handy(s, t) * 0.3];
  const toiletAt: Score = (s, t) => F.back(s, t) + Math.abs(Math.min(t, s.len - t) - 0.45) * 0.5;
  for (const [k, ease] of [[sh, 0.8], [sh, 0.55], [snug, 0.5]] as [Kit, number][]) for (const spot of spots) for (const order of ['swt', 'stw', 'wst', 'tws']) {
    F.reset();
    const sink = F.eased(ease, () => {
      let got: Piece | null = null;
      const put = { s: () => F.one(k, spot), w: () => F.one(wc, toiletAt), t: () => (got = F.one(sink0, F.handy)) };
      for (const c of order) if (!put[c as 's' | 'w' | 't']()) return null;
      return got as Piece | null;
    });
    if (sink) { mirrorOver(F, sink); finish(F, sink, w.homely); return true; }
  }
  F.reset();
  return false;
}

function single(F: Fit, w: Wash) {
  if (w.homely && bathroom(F, { showers: w.showers, tubs: F.r.kind === 'bathroom' || !!w.tubs, art: w.art ?? [], turn: w.turn ?? 0, dado: w.dado })) return true;
  const sh = w.showers ? F.k('shower') : null;
  const ok = plain(F, w);
  if (!sh || (ok && F.count('shower'))) return ok;
  return compact(F, w, sh) || plain(F, w);
}

function plain(F: Fit, w: Wash) {
  const wc = F.k(w.homely ? 'toilet' : 'wc'), sh = w.showers ? F.k('shower') : null;
  const shower = () => sh && F.tight(() => F.one(sh, F.tucked(sh.w, F.back, 2)));
  const toilet = () => F.tight(() => F.one(wc, (s, t) => F.back(s, t) + Math.abs(Math.min(t, s.len - t) - 0.45) * 0.5));
  const roomy = F.area >= 8;
  if (roomy) shower();
  toilet();
  const nice = w.homely || !!w.dressed;
  const sinks = basins(F, 1, (s, t) => -Math.min(dist(on(s, t), F.entry), 3) + (s.entry ? 3 : 0) + Math.abs(t - s.len / 2) * 0.3, nice);
  if (!roomy) shower();
  finish(F, sinks[0], nice);
  return F.count('wc', 'toilet') > 0 && sinks.length > 0;
}

function across(ks: Kit[], len: number): Kit[] {
  const k = Math.min(1.2, (len - 0.02) / Fit.width(ks));
  return ks.map((q) => ({ ...q, w: q.w * k }));
}

function galley(F: Fit, w: Wash): boolean {
  const stall = F.k('stall'), sh = w.showers ? F.k('shower') : null;
  if (!stall) return false;
  const ax = rw(F.r.inner) >= rd(F.r.inner) ? 0 : 1;
  const ends = F.sides.filter((s) => Math.abs(s.n[ax]) > 0.95 && s.len >= Math.max(stall.w * 0.9, F.short - 0.45)).sort((a, b) => b.far - a.far);
  const close = (s: Side, ks: Kit[]) => F.row(across(ks, s.len), () => 0, { only: s, front: 0.9 });
  const pair = (s: Side) => s.len >= stall.w * 1.72;
  const men = w.men && !w.showers && !!F.k('urinal');
  const rows: Row[] = [];
  for (const s of ends) {
    if (rows.length && (sh || men || F.long < 8)) break;
    const row = (pair(s) && close(s, sh ? [stall, sh] : [stall, stall])) || close(s, [stall]);
    if (row) rows.push(row);
  }
  if (!rows.length) return false;
  const free = ends.find((s) => !rows.some((r) => r.side === s));
  if (sh && free && F.long >= 7) close(free, free.len >= sh.w * 1.9 ? [sh, sh] : [sh]);
  if (sh && !F.count('shower')) return false;

  const urinals = men ? cap(F.long / 5, 1, 3) : 0;
  const lead = on(rows[0].side, rows[0].side.len / 2, stall.d);
  const gap = clamp(dist(lead, F.entry) * 0.5, 2.2, 5);
  const along: Score = (s, t) => (Math.abs(s.n[ax]) > 0.5 ? 6 : 0) + Math.abs(dist(on(s, t), F.entry) - gap) + dist(on(s, t), lead) * 0.1;
  const sinks = basins(F, cap(Math.ceil((F.count('stall') + urinals) / 1.5), 1, 3), along, false, w.showers);
  if (!sinks.length) return false;
  const ur = F.k('urinal');
  if (urinals && ur) F.bank(ur, urinals, (s, t) => (Math.abs(s.n[ax]) > 0.5 ? 6 : 0) + dist(on(s, t), lead), { gap: 0.05 });
  const wet = F.pieces.find((p) => wetOne(p));
  if (wet) F.hang(F.k('towel'), F.near(wet));
  finish(F, sinks[0], false, w.showers);
  if (!F.count('bin')) F.tight(() => F.one(F.k('bin'), F.near(sinks[0])));
  return true;
}

function squeezed(F: Fit, w: Wash): boolean {
  const wc = F.k(w.homely ? 'toilet' : 'wc'), sk = F.k('smallSink') ?? F.k('basin');
  if (!wc || !sk || w.sinksOnly) return false;
  const t = { ...wc, side: 0.05 };
  for (const first of [true, false]) {
    F.squeeze();
    const a = F.one(first ? t : sk, F.tucked(0.5, F.back, 1)), b = a && F.one(first ? sk : t, (s, u) => -dist(on(s, u), [a.it.x, a.it.z]) - dist(on(s, u), F.entry));
    if (a && b) { mirrorOver(F, first ? b : a); return true; }
  }
  F.reset();
  return false;
}

export function washroom(F: Fit, w: Wash): boolean {
  if (!fitOut(F, w) && !squeezed(F, w)) return false;
  if (w.homely) { const c = F.k('ceilingLight'); lights(F, c && sized(c, 1.3), 3.5, 3); }
  else {
    if (w.notice) F.hang(F.k('cork'), F.handy, Math.max(1.3, (w.dado ?? 0) + 0.1));
    if (w.art?.length && (F.area >= 14 || w.dressed || w.trade)) {
      const G = gallery(F, w), wc = F.pieces.find((p) => p.k.name === 'wc');
      const hung = F.pieces.filter((p) => p.it.y > 0.5 || p.k.h > 1.3);
      const room = (s: Side, t: number) => (hung.some((p) => dist([p.it.x, p.it.z], on(s, t)) < 0.9) ? Infinity : 0);
      const b0 = bare(F);
      if (!(wc && room(wc.side!, wc.t!) === 0 && G.over(wc, 0.6, 0.5))) G.hang((s, t) => room(s, t) + b0(s, t), F.area < 10 ? 0.6 : 0.7) ?? G.hang((s, t) => room(s, t) + Math.abs(t - s.len / 2), 0.55);
      if (F.area >= 30) G.hang(bare(F), 0.8);
    }
    if (w.dressed) {
      const pl = F.k('plant');
      if (pl && F.area >= 7) F.one(pl, F.tucked(pl.w, F.back, 1.5));
      if (!F.count('stall')) { const c = F.k('ceilingLight'); lights(F, c && sized(c, 1.3), 3.5, 2); }
    }
  }
  return true;
}

function fitOut(F: Fit, w: Wash): boolean {
  if (w.sinksOnly) {
    const sinks = basins(F, cap(F.area / 4, 2, 9), F.back, false);
    finish(F, sinks[0], false);
    return sinks.length > 0;
  }
  if (w.single || F.r.kind === 'bathroom' || F.area < (w.showers ? 11 : 9)) return single(F, w);
  if (F.short < 2.45 && F.long >= 5.5) { if (galley(F, w)) return true; F.reset(); }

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
  if (urinals && ur) F.bank(ur, urinals, F.near(first), { gap: 0.05 });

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
  const wet = F.pieces.filter((p) => wetOne(p));
  if (sh && !wet.length) { F.reset(); return single(F, w); }
  if (wet.length) {
    const last = wet[wet.length - 1], bench = F.k('bench');
    if (bench && F.area > 25 && !F.one(bench, F.near(last)) && F.area > 40) F.place(F.spots((p) => dist(p, [last.it.x, last.it.z])), (x, z) => F.group(bench, x, z, last.n, [], 1));
    for (let i = 0; i < Math.min(3, wet.length); i++) F.hang(F.k('towel'), F.near(wet[i * Math.ceil(wet.length / 3)] ?? last));
  }
  return true;
}
