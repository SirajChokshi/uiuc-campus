import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { at, bare, by, daylit, Gallery, lights, patch, sized } from './tpl-home-dress.ts';
import { along, dist, Fit, nook, on, out, type Piece, type Row, type Score, type Side } from './tpl-home-fit.ts';
import type { Patch } from './tpl-home-shell.ts';
import type { Kit, KitName } from './tpl-home-stock.ts';

export interface Cook { art: string[]; turn: number;   shared: boolean }

const FITTED = new Set(['counter', 'counterRun', 'sinkRun', 'kSink', 'dishwasher', 'stove', 'fridge']);
const DEPTH = 0.66;

interface Span { s: Side; a: number; b: number; len: number; c0: boolean; c1: boolean }

const inCorner = (F: Fit, s: Side, t: number) => { const p = on(s, t, 0.3); return F.sides.some((q) => q !== s && Math.abs(q.n[0] * s.n[0] + q.n[1] * s.n[1]) < 0.3 && Math.abs(out(q, p)) < 0.35 && along(q, p) > -0.4 && along(q, p) < q.len + 0.4); };

function spansOf(F: Fit, front: number): Span[] {
  const got: Span[] = [];
  for (const s of F.sides) for (const [a, b] of F.spans(s, 0.7, front)) {
    if (b - a < 0.75) continue;
    got.push({ s, a, b, len: b - a, c0: a < 0.15 && inCorner(F, s, a), c1: b > s.len - 0.15 && inCorner(F, s, b) });
  }
  return got;
}

function around(all: Span[], sp: Span, end: 0 | 1): { sp: Span; end: 0 | 1 } | null {
  if (!(end ? sp.c1 : sp.c0)) return null;
  const c = on(sp.s, end ? sp.b : sp.a);
  for (const q of all) {
    if (q === sp || Math.abs(q.s.n[0] * sp.s.n[0] + q.s.n[1] * sp.s.n[1]) > 0.3) continue;
    if (q.c0 && dist(on(q.s, q.a), c) < 0.5) return { sp: q, end: 0 };
    if (q.c1 && dist(on(q.s, q.b), c) < 0.5) return { sp: q, end: 1 };
  }
  return null;
}

function fill(F: Fit, len: number): Kit[] {
  const c = F.k('counter')!, long = F.k('counterRun');
  if (len < c.w * 0.6) return [];
  if (long && len >= long.w * 0.85 && len <= long.w * 1.2) return [{ ...long, w: len }];
  const n = Math.max(1, Math.round(len / c.w));
  return Array.from({ length: n }, () => ({ ...c, w: len / n }));
}

function compose(F: Fit, core: Kit[], slots: number[], len: number): Kit[] | null {
  const fixed = Fit.width(core), left = len - fixed;
  if (left < -0.01) return null;
  const total = slots.reduce((s, v) => s + v, 0) || 1;
  let parts = slots.map((v) => (left * v) / total);
  const least = F.k('counter')!.w * 0.6, widest = parts.indexOf(Math.max(...parts));
  parts = parts.map((v, i) => (v < least && i !== widest ? 0 : v));
  parts[widest] += left - parts.reduce((s, v) => s + v, 0);
  const ks: Kit[] = [];
  parts.forEach((v, i) => { ks.push(...fill(F, v)); if (core[i]) ks.push(core[i]); });
  const rest = len - Fit.width(ks);
  if (rest > 0.01 && ks.length) {
    const soft = ks.map((k, i) => (k.kind === 'kitchen_counter' ? i : -1)).filter((i) => i >= 0);
    for (const i of soft) ks[i] = { ...ks[i], w: ks[i].w + rest / soft.length };
  }
  return ks;
}

interface Plan { rows: Row[]; value: number }

export function kitchen(F: Fit, o: Cook): { splashes: Patch[] } | null {
  const C = F.k('counter'), stove = F.k('stove'), sink = F.k('kSink'), fridge = F.k('fridge'), dw = F.k('dishwasher');
  if (!C || !stove || !sink || !fridge) return null;
  const run = F.k('sinkRun');
  F.joined = (p, q) => FITTED.has(p.k.name) && FITTED.has(q.k.name) && Math.abs(p.n[0] * q.n[0] + p.n[1] * q.n[1]) < 0.5;

  const lay = (sp: Span, end: 0 | 1, ks: Kit[] | null, front: number, skip = 0): Row | null => {
    if (!ks?.length) return null;
    const W = Fit.width(ks);
    return end ? F.putRow(ks.slice().reverse(), sp.s, sp.b - skip - W, front) : F.putRow(ks, sp.s, sp.a + skip, front);
  };
  const want = clamp(2.6 + F.area * 0.14, 3.2, o.shared ? 7 : 6);

  const straight = (sp: Span, end: 0 | 1, front: number, swap = false): Row | null => {
    const len = Math.min(sp.len, want), min = fridge.w + fridge.side * 2 + stove.w + sink.w;
    if (len < min) return null;
    const L = sp.len - len < 1 ? sp.len : len, slack = L - min;
    let core: Kit[], slots: number[];
    if (run && slack > run.w - sink.w + 1.1) { core = [fridge, stove, run]; slots = [0, 0.4, 0.45, 0.15]; }
    else if (dw && slack > dw.w + 1.1) { core = [fridge, stove, sink, dw]; slots = [0, 0.4, 0.45, 0, 0.15]; }
    else if (slack > 1.1) { core = [fridge, stove, sink]; slots = [0, 0.5, 0.5, 0]; }
    else { core = [fridge, sink, stove]; slots = [0, 0, 1, 0]; }
    if (swap) {
      if (core[1] === sink) { core = [fridge, stove, sink]; slots = [0, 0.5, 0.5, 0]; }
      else if (core[3] === dw) { core = [fridge, sink, dw, stove]; slots = [0, 0.25, 0, 0.5, 0.25]; }
      else core = [fridge, core[2], stove];
    }
    return lay(sp, end, compose(F, core, slots, L), front);
  };

  const ell = (sp: Span, end: 0 | 1, q: { sp: Span; end: 0 | 1 }, front: number, swap = 0): Row[] | null => {
    const other = q.sp.len - DEPTH - 0.02, total = sp.len + other;
    if (other < 0.8 || total < 3.4) return null;
    const L1 = Math.min(sp.len, Math.max(2.4, want * 0.62)), L2 = Math.min(other, clamp(want - L1, 1.2, 3));
    const l1 = sp.len - L1 < 0.9 ? sp.len : L1, l2 = other - L2 < 0.9 ? other : L2;
    let a: Kit[] | null = null, b: Kit[] | null = null;
    if (swap === 2) {
      if (sp.len - l1 > 0.01 || !(end ? sp.c0 : sp.c1) || l1 < stove.w + fridge.w + 1 || l2 < sink.w + 0.5) return null;
      a = compose(F, [stove, fridge], [0.55, 0.45, 0], l1);
      b = dw && l2 > 2.6 ? compose(F, [dw, sink], [0.35, 0, 0.65], l2) : compose(F, [sink], [0.45, 0.55], l2);
    } else if (swap) {
      if (l1 < sink.w + stove.w + 1.3 || l2 < fridge.w + 0.1) return null;
      a = compose(F, [stove, sink], [0.35, 0.4, 0.25], l1);
      b = compose(F, [fridge], [1, 0], l2);
    } else if (l1 >= sink.w + stove.w + 1.3 && l2 >= fridge.w + 0.1) {
      a = dw && l1 > 3.6 ? compose(F, [dw, sink, stove], [0.3, 0, 0.45, 0.25], l1) : compose(F, [sink, stove], [0.35, 0.4, 0.25], l1);
      b = compose(F, [fridge], [1, 0], l2);
    } else if (l1 >= stove.w + fridge.w + 0.6 && l2 >= sink.w) {
      a = compose(F, [stove, fridge], [0.5, 0.5, 0], l1);
      b = compose(F, [sink], [0.6, 0.4], l2);
    } else if (l1 >= sink.w + 0.3 && l2 >= stove.w + fridge.w + 0.5) {
      a = compose(F, [sink], [0.6, 0.4], l1);
      b = compose(F, [stove, fridge], [0.5, 0.5, 0], l2);
    }
    if (!a || !b) return null;
    const r1 = lay(sp, end, a, front), r2 = r1 && lay(q.sp, q.end, b, front, DEPTH + 0.02);
    return r1 && r2 ? [r1, r2] : null;
  };

  const split = (all: Span[], sp: Span, end: 0 | 1, front: number): Row[] | null => {
    const L1 = Math.min(sp.len, want * 0.7);
    const pairs: [Kit[], Kit][] = [[[stove, sink], fridge], [[fridge, sink], stove], [[fridge, stove], sink]];
    for (const [core, lone] of pairs) {
      if (L1 < Fit.width(core)) continue;
      const m = F.save(), r1 = lay(sp, end, compose(F, core, [0.2, 0.6, 0.2], L1), front);
      if (!r1) continue;
      const mid = on(sp.s, (r1.t0 + r1.t1) / 2);
      for (const q of all.filter((q) => q !== sp && q.len >= lone.w + lone.side * 2).sort((x, y) => dist(on(x.s, (x.a + x.b) / 2), mid) - dist(on(y.s, (y.a + y.b) / 2), mid))) {
        const e: 0 | 1 = q.c0 !== q.c1 ? (q.c0 ? 0 : 1) : dist(on(q.s, q.a), mid) < dist(on(q.s, q.b), mid) ? 0 : 1;
        const L2 = Math.min(q.len, 2.4), r2 = lay(q, e, compose(F, [lone], [lone === fridge ? 0 : 0.5, 0.5], L2), front);
        if (r2) return [r1, r2];
      }
      F.restore(m);
    }
    return null;
  };

  const corner = (s: Side, t: number) => inCorner(F, s, t);
  const worth = (rows: Row[], bonus: number) => {
    let len = 0, tops = 0, v = bonus;
    for (const r of rows) {
      len += r.t1 - r.t0;
      for (const p of r.pieces) {
        if (p.k.top !== undefined) tops += p.k.w;
        if ((p.k.name === 'kSink' || p.k.name === 'sinkRun') && r.side.glass.some(([a, b]) => p.t! > a && p.t! < b)) v += 0.6;
        if (p.k.name === 'stove') {
          if (F.glazed(r.side, p.t! - p.k.w / 2, p.t! + p.k.w / 2, 0, 2)) v -= 1.5;
          if (p === r.pieces[0] || p === r.pieces[r.pieces.length - 1]) v -= 0.3;
        }
        if (p.k.name === 'fridge') {
          const lo = p.t! - p.k.w / 2 < 0.2, hi = p.t! + p.k.w / 2 > r.side.len - 0.2;
          v += (lo && corner(r.side, 0)) || (hi && corner(r.side, r.side.len)) ? 0.8 : -0.4;
        }
      }
      v += Math.min(dist(on(r.side, (r.t0 + r.t1) / 2), F.entry), 5) * 0.15 / rows.length;
      if (r.side.entry) v -= 0.5;
    }
    return v + Math.min(len, want) + Math.min(tops, 3) * 0.8;
  };

  let best: (Plan & { state: ReturnType<Fit['save']> }) | null = null;
  const empty = F.save();
  const attempt = (make: () => Row[] | null, bonus: number) => {
    F.restore(empty);
    const rows = make();
    if (!rows) return;
    const value = worth(rows, bonus);
    if (!best || value > best.value) best = { rows, value, state: F.save() };
  };
  for (const front of [0.95, 0.7, 0.5]) {
    F.restore(empty);
    const all = spansOf(F, front).sort((x, y) => y.len - x.len).slice(0, 6);
    for (const sp of all) for (const end of [0, 1] as const) {
      for (const swap of [false, true]) attempt(() => { const r = straight(sp, end, front, swap); return r && [r]; }, swap ? 1.5 : 1.6);
      const q = around(all, sp, end);
      if (q && F.area >= 8) for (const swap of sp.s.glass.length ? [0, 1, 2] : [0, 2]) attempt(() => ell(sp, end, q, front, swap), 1.3);
    }
    if (!best || (best as Plan).value < 3.5) for (const sp of all.slice(0, 4)) attempt(() => split(all, sp, sp.c1 && !sp.c0 ? 1 : 0, front), -1.5);
    if (best) break;
  }
  F.restore(empty);
  let rows: Row[];
  if (best) { const b = best as Plan & { state: ReturnType<Fit['save']> }; F.restore(b.state); rows = b.rows; }
  else {
    rows = [];
    for (const k of [sink, stove, fridge]) {
      const r = F.eased(0.5, () => F.row([k], rows.length ? F.near(rows[0]) : F.back));
      if (r) rows.push(r);
      else if (k !== fridge) return null;
      else F.tight(() => F.one(F.k('miniFridge'), F.near(rows[0])));
    }
  }
  const row = rows[0];

  if (o.shared && F.area > 20 && F.short >= 3.2) {
    const r = F.row([fridge, C, C], F.near(row));
    if (r) rows = [...rows, r];
  }

  const splashes: Patch[] = [], tops: [Piece, number][] = [], G = new Gallery(F, o.art, o.turn);
  const up = F.k('upper'), hood = F.k('hood');
  for (const r of rows) for (const p of r.pieces) {
    const n = p.k.name as KitName, t = p.t!, s = r.side;
    if (n === 'fridge') continue;
    const lo = t - p.k.w / 2, hi = t + p.k.w / 2;
    splashes.push(patch(s, lo < DEPTH + 0.25 ? 0 : lo, hi > s.len - DEPTH - 0.25 ? s.len : hi, 0.9, 1.42));
    if (n === 'stove') {
      const h = F.mount(hood, s, t, 1.6);
      if (h && up) F.mount({ ...up, h: 0.41 }, s, t, 1.75, h);
    } else if (up) {
      const joinedAt = (e: number) => rows.some((q) => q.side !== s && Math.min(dist(on(s, e), on(q.side, q.t0)), dist(on(s, e), on(q.side, q.t1))) < 1.1);
      const a = lo > 0.5 && lo < 1 && Math.abs(lo - r.t0) < 0.01 && joinedAt(lo) ? up.d + 0.03 : lo;
      const b = hi < s.len - 0.5 && hi > s.len - 1 && Math.abs(hi - r.t1) < 0.01 && joinedAt(hi) ? s.len - up.d - 0.03 : hi;
      const c = Math.max(1, Math.round((b - a) / up.w)), w = (b - a) / c;
      for (let i = 0; i < c; i++) F.mount({ ...up, w }, s, a + (i + 0.5) * w, 1.4);
    }
    if (n === 'sinkRun') tops.push([p, -0.65]);
    else if (n === 'counterRun') tops.push([p, -0.45], [p, 0.45]);
    else if (p.k.top !== undefined && p.k.w >= 0.5) tops.push([p, 0]);
  }
  const from = on(row.side, (row.t0 + row.t1) / 2, 0.3);
  const things: KitName[] = ['coffee', 'toaster', 'chopping', 'pantry'];
  const k0 = o.turn % 4, order: KitName[] = o.shared ? ['microwave', 'microwave', 'coffee'] : ['microwave', things[k0], things[(k0 + 1) % 4]];
  const t0 = tops.length ? o.turn % tops.length : 0;
  const step = tops.length > 3 && tops.length % 2 ? 2 : 1;
  order.slice(0, tops.length).forEach((n, i) => { const [p, dx] = tops[(t0 + i * step) % tops.length]; F.atop(p, F.k(n), dx + (((o.turn >> i) % 3) - 1) * 0.06, 0.03); });
  const bin = F.k(o.shared ? 'bin' : 'homeBin');
  if (bin) for (const r of rows) if (F.put(bin, r.side, r.t1 + bin.w / 2 + 0.06) || F.put(bin, r.side, r.t0 - bin.w / 2 - 0.06)) break;

  const hung: XZ[] = [];
  const pen = F.k('peninsula'), stool = F.k('stool');
  let island = false;
  if (pen && stool && F.area >= 24 && F.short >= 4.6) {
    const n: XZ = [-row.side.n[0], -row.side.n[1]];
    for (const shift of [0, 0.8, -0.8]) {
      const [x, z] = on(row.side, (row.t0 + row.t1) / 2 + shift, 0.7 + 1.15 + pen.d / 2);
      const g = F.group(pen, x, z, n, [[stool, -0.6, -0.72, 0], [stool, 0, -0.72, 0], [stool, 0.6, -0.72, 0]], 0.5);
      if (g) { island = true; hung.push(by(g[0], -0.55, 0), by(g[0], 0.55, 0)); break; }
    }
  }

  const chair = F.k('chair');
  const way = (p: XZ) => Math.min(9, ...F.r.doors.map((d) => dist(p, d.at) - d.w / 2));
  const spots = (gap: number) => F.spots((p) => (way(p) < 1 ? Infinity : Math.abs(dist(p, from) - gap) + dist(p, F.mid) * 0.3), 0.3, 0.9);
  const gap = island ? 5.2 : 2.9;
  const long = F.k('longTable'), four = F.k('table'), round = F.k('roundTable'), two = F.k('smallTable');
  const axes: XZ[] = [row.side.n, [-row.side.n[1], row.side.n[0]]];
  const seat = (t: Kit | null, per: number, ends: boolean, margin: number) => {
    if (!t || !chair) return null;
    const off = t.d / 2 + chair.d / 2 - 0.1, more: [Kit, number, number, number][] = [];
    for (let i = 0; i < per; i++) { const a = ((i + 0.5) / per - 0.5) * t.w; more.push([chair, a, off, 2], [chair, a, -off, 0]); }
    if (ends) more.push([chair, t.w / 2 + chair.d / 2 - 0.1, 0, 3], [chair, -(t.w / 2 + chair.d / 2 - 0.1), 0, 1]);
    return F.place(spots(gap), (x, z) => F.group(t, x, z, axes[0], more, margin) ?? F.group(t, x, z, axes[1], more, margin));
  };
  let table: Piece[] | null = null;
  if (F.area >= 32) table = seat(long, 2, true, 0.4);
  if (!table && F.area >= 11) {
    const wide = four && { ...four, w: four.w * 1.2 };
    table = (o.turn % 2 ? seat(round, 1, true, 0.3) : null) ?? seat(wide, 2, false, 0.25) ?? seat(four, 1, true, 0.2);
  }
  if (!table && !island && F.area >= 9) {
    const wallSpot: Score = (s, t) => (way(on(s, t, 0.5)) < 1.1 ? Infinity : Math.abs(dist(on(s, t), from) - 3) + daylit(s, t) * 0.3);
    table = seat(two, 1, false, 0.2) ?? nook(F, two, chair, wallSpot);
  }
  if (table) {
    if (!o.shared) F.atop(table[0], F.k(o.turn % 2 ? 'fruit' : 'pastry'), table[0].k.w > 1.1 ? -0.25 : 0);
    hung.push(at(table[0]));
  }

  const fitted = new Set(rows.map((r) => r.side));
  const away: Score = (s, t) => (fitted.has(s) || dist(on(s, t), from) < 2.5 ? Infinity : Math.abs(t - s.len / 2) * 0.5 + (s.entry ? 1 : 0));
  if (o.shared) {
    const open: Score = (s, t) => (fitted.has(s) ? Infinity : Math.abs(t - s.len / 2) * 0.5);
    F.one(F.k('recycling'), F.handy) ?? F.one(F.k('bin'), F.handy);
    if (rows.length < 2 && F.area >= 14) F.one(F.k('microfridge'), open);
    if (!F.hang(F.k('notice'), open, 1.05)) F.hang(F.k('cork'), open, 1.3);
  } else if (F.area >= 16) {
    const side = F.one(F.k('console'), away);
    if (side) { F.atop(side, F.k('potPlant'), -0.35, 0.03); G.over(side, 0.85, 0.5); }
  }
  if (F.area >= 28 && !o.shared) {
    const cab = F.bank(F.k('counter'), 3, away, { least: 2 });
    if (cab) {
      F.atop(cab.pieces[0], F.k('dishes'));
      const mid = (cab.t0 + cab.t1) / 2, shelf = F.k('wallShelf');
      if (shelf) F.mount(shelf, cab.side, mid, 1.35);
    }
    if (F.area >= 36) {
      const arm = F.k('armchair'), a = arm && F.one(arm, F.tucked(arm.w, (s, t) => (fitted.has(s) || dist(on(s, t), from) < 3 ? Infinity : daylit(s, t)), 1));
      if (a) F.atop(F.one(F.k('sideTable'), F.near(a)), F.k('lamp'), 0, 0.05);
    }
  }
  if (!o.shared && table && !F.count('art')) { const t0 = table[0]; G.hang((s, t) => (fitted.has(s) ? Infinity : dist(on(s, t), at(t0)) + Math.abs(t - s.len / 2) * 0.2), 0.8); }
  else if (!o.shared && !table && F.area >= 10 && !F.count('art')) G.hang((s, t) => (fitted.has(s) ? Infinity : bare(F)(s, t)), 0.7);
  if (F.area >= 14) F.hang(F.k('clock'), (s, t) => (fitted.has(s) || F.pieces.some((p) => p.k.kind === 'art' && dist(at(p), on(s, t)) < 1.3) ? Infinity : Math.abs(t - s.len / 2) + dist(on(s, t), from) * 0.2), 1.95);
  if (F.area >= 18 && !o.shared) { const pl = F.k('plant'); if (pl) F.one(pl, F.tucked(pl.w, daylit, 1.5)); }

  const pend = F.k('pendant'), ceil = F.k('ceilingLight');
  if (pend && hung.length && F.r.h >= 2.7 && !o.shared) {
    const k = sized(pend, Math.min(0.85, (F.r.h - 2.1) / pend.h));
    for (const [x, z] of hung) F.suspend(k, x, z);
  } else hung.length = 0;
  lights(F, ceil && sized(ceil, 1.4), 3.4, 5, [on(row.side, (row.t0 + row.t1) / 2, 1.2)], hung);
  return { splashes };
}
