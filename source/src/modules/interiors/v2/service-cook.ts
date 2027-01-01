import type { XZ } from '../../../core/data.ts';
import { canopy, fryer, reachIn, reachIn1, splash, walkIn } from './service-draw.ts';
import { cap, dist, Fit, nook, on, type Row, type Score } from './service-fit.ts';
import type { Kit, KitName } from './service-stock.ts';

type Gear = KitName | 'reachIn' | 'fryer';

export interface Cook {
  style: 'break' | 'shared' | 'pro';
  hot: boolean;
  lounge: boolean;
  vending: boolean;
  coffee: boolean;
  drinks: boolean;
  lockers: boolean;
  dish: boolean;
  serve: boolean;
  bake: boolean;
  fry: boolean;
  pizza: boolean;
  seats: number;
}

const tops = (row: Row) => row.pieces.filter((p) => p.k.top !== undefined);
const mid = (row: Row): XZ => on(row.side, (row.t0 + row.t1) / 2, 0.3);

function run(F: Fit, c: Cook, score: Score, second = false): Row | null {
  const cook = c.style === 'shared';
  const plans: KitName[][] = cook ? [
    ['fridge', 'counter', 'stove', 'counter', 'kSink', 'dishwasher', 'counter'],
    ['fridge', 'counter', 'stove', 'counter', 'kSink', 'dishwasher'],
    ['fridge', 'counter', 'stove', 'counter', 'kSink'],
    ['fridge', 'stove', 'counter', 'kSink'],
    ['stove', 'counter', 'kSink'],
  ] : [
    ['fridge', 'fridge', 'counter', 'counter', 'kSink', 'dishwasher', 'counter', 'counter'],
    ['fridge', 'counter', 'counter', 'kSink', 'counter', 'counter'],
    ['fridge', 'counter', 'kSink', 'dishwasher', 'counter'],
    ['fridge', 'counter', 'kSink', 'counter'],
    ['fridge', 'counter', 'kSink'],
    ['counter', 'kSink'],
  ];
  const skip = second ? (cook ? 1 : 2) : F.area < 22 ? plans.length - 4 : !cook && F.area < 40 ? 1 : 0;
  let row: Row | null = null;
  for (const plan of plans.slice(skip)) {
    const ks = plan.map((n) => F.k(n));
    if (ks.some((k) => !k)) continue;
    row = F.row(ks, F.tucked(Fit.width(ks as Kit[]), score, 0.4));
    if (row) break;
  }
  if (!row) return null;
  const up = F.k('upper'), hood = F.k('hood');
  for (const p of row.pieces) {
    if (p.k.name !== 'fridge') F.fix(splash(p.k.w), row.side, p.t!);
    if (p.k.name === 'stove') { if (F.mount(hood, row.side, p.t!, 1.6) && up) F.mount({ ...up, h: 0.41 }, row.side, p.t!, 1.75); }
    else if (up && (p.k.name === 'counter' || p.k.name === 'dishwasher' || p.k.name === 'kSink')) F.mount({ ...up, w: p.k.w }, row.side, p.t!, 1.4);
  }
  const things: KitName[] = cook ? (second ? ['chopping', 'pantry', 'dishes'] : ['microwave', 'chopping', 'coffee', 'pantry']) : second ? ['microwave', 'fruit', 'cups'] : ['microwave', 'coffee', 'cups', 'microwave', 'toaster'];
  tops(row).forEach((p, i) => F.atop(p, F.k(things[i % things.length]), 0, 0.04));
  return row;
}

function tables(F: Fit, c: Cook, from: XZ, n: number) {
  const cook = c.style === 'shared', chair = F.k(cook ? 'homeChair' : (['chair', 'chair2', 'chair3'] as KitName[])[c.seats % 3]);
  const long = F.k('tableLong'), four = F.k(cook ? 'homeTable' : 'table4'), two = F.k('table2');
  let done = 0;
  const order = (gap: number) => F.spots((p) => Math.abs(dist(p, from) - gap) + dist(p, F.mid) * 0.4);
  if (long && F.area >= 24 && (cook || F.R() < 0.5 || n > 3)) {
    for (let i = 0; i < Math.min(n, 4); i++) {
      const g = F.place(order(3.2 + i * 1.5), (x, z) => F.dining(long, chair, x, z, F.across, 0.7));
      if (!g) break;
      done += 2;
      if (i === 0) F.atop(g[0], F.k('fruit'), 0.3);
    }
    if (done) return done;
  }
  for (let i = 0; i < n; i++) {
    const g = F.place(order(3 + i * 0.8), (x, z) => F.dining(four, chair, x, z, F.across, 0.6, !cook));
    if (!g) break;
    done++;
    if (i === 0) F.atop(g[0], F.k('fruit'));
  }
  if (!done && two && (F.place(order(2.6), (x, z) => F.dining(two, chair, x, z, F.across, 0.35) ?? F.dining(two, chair, x, z, [F.across[1], F.across[0]], 0.35)) || nook(F, two, chair, (s, t) => Math.abs(dist(on(s, t), from) - 3)))) done++;
  return done;
}

function lounge(F: Fit, from: XZ) {
  const sofa = F.k('sofa'), low = F.k('lowTable');
  if (!sofa) return;
  const s = F.one(sofa, (sd, t) => (sd.entry || dist(on(sd, t), F.entry) < 3.5 ? Infinity : -Math.min(8, dist(on(sd, t), from)) + Math.abs(t - sd.len / 2) * 0.3), { front: 1.6 });
  if (!s) return;
  if (low) {
    const o = s.k.d / 2 + 0.45 + low.d / 2;
    s.use = undefined;
    const x = s.it.x + s.n[0] * o, z = s.it.z + s.n[1] * o, arm = F.k('armchair');
    const wing = arm ? low.w / 2 + 0.4 + arm.d / 2 : 0;
    if (F.group(low, x, z, s.n, [], 0.3) || F.group(low, x, z, s.n, [], 0.1)) {
      if (arm && F.area > 40) for (const k of [1, -1]) F.group(arm, x - s.n[1] * wing * k, z + s.n[0] * wing * k, [s.n[1] * k, -s.n[0] * k], [], 0.05);
    }
  }
  F.one(F.k('plant'), F.near(s));
  F.hang(F.k('tv'), (sd, t) => {
    if (sd.n[0] * s.n[0] + sd.n[1] * s.n[1] > -0.9) return Infinity;
    const p = on(sd, t), dx = p[0] - s.it.x, dz = p[1] - s.it.z, off = Math.abs(dx * -s.n[1] + dz * s.n[0]);
    return off < 1.5 && Math.hypot(dx, dz) < 7 ? off : Infinity;
  });
}

function everyday(F: Fit, c: Cook): boolean {
  const cook = c.style === 'shared';
  const main: Score = (s, t) => -Math.min(s.len, 6) * 0.8 - Math.min(dist(on(s, t), F.entry), 6) * 0.5 + (s.entry ? 3 : 0);
  let row = F.tight(() => run(F, c, main));
  if (!row) {
    row = F.tight(() => F.row([F.k('kitchenette')], main));
    if (!row) return false;
    F.tight(() => F.one(F.k('microfridge'), F.near(row!)));
  } else if (!F.count('fridge')) F.tight(() => F.one(F.k('fridge'), F.near(row!)) ?? F.one(F.k('microfridge'), F.near(row!)));
  if (cook && !F.count('stove')) F.tight(() => F.one(F.k('stove'), F.near(row!)));
  const from = mid(row);

  if (c.coffee) F.one(F.k('coffeeBar'), F.near(row));
  if (c.drinks) { F.one(F.k('drinks'), F.near(row)); F.one(F.k('cooler'), F.near(row)); }
  if (F.area > (cook ? 26 : 45)) {
    const ends = [on(row.side, row.t0), on(row.side, row.t1)];
    run(F, c, (s, t) => { const d = Math.min(...ends.map((e) => dist(e, on(s, t)))); return d < 3.2 ? d : Infinity; }, true);
  }
  if (cook && F.area > 30) F.one(F.k('fridge'), F.near(row));
  F.one(F.k(cook ? 'homeBin' : 'bin'), F.near(row));

  if (c.vending) {
    const v = F.k('vending');
    if (v) F.bank(v, F.area > 40 ? 2 : 1, F.near(row), { gap: 0.05 });
  }

  const isl = F.k('counterRun');
  if (cook && isl && F.area > 28 && F.short > 4.2) {
    const g = F.place(F.spots((p) => Math.abs(dist(p, from) - 2.3)), (x, z) => F.group(isl, x, z, row!.side.n, [[isl, 0, isl.d, 2]], 1.1));
    if (g) F.atop(g[0], F.k('chopping'), 0.3);
  }
  if ((c.lounge || (!cook && F.area > 45)) && F.area > 22) lounge(F, from);
  if (F.area >= 9) tables(F, c, from, cap(F.area / 14, 1, 6));
  if (!cook && F.area > 30) F.one(F.k('recycling'), F.near(row));
  if (c.lockers && F.area > 25) F.one(F.k('lockers'), F.handy);
  if (cook && F.area > 35) F.one(F.k('cupboard'), F.near(row));

  const wall: Score = (s, t) => Math.abs(t - s.len / 2) * 0.5 + (s === row!.side ? 3 : 0) + (s.entry ? 1 : 0);
  if (cook || F.area <= 16 || !F.hang(F.k('board'), wall)) F.hang(F.k('note'), wall);
  F.hang(F.k('clock'), wall, Math.min(2.1, F.r.h - 0.45));
  return true;
}

function line(F: Fit, plans: Gear[][], score: Score, gap = 0.02): Row | null {
  for (const plan of plans) {
    const ks = plan.map((n) => (n === 'reachIn' ? reachIn1 : n === 'fryer' ? fryer : F.k(n))).filter((k): k is Kit => !!k);
    if (!ks.length) continue;
    const row = F.row(ks, score, { gap });
    if (row) return row;
  }
  return null;
}
const rep = (n: KitName, k: number) => Array<KitName>(k).fill(n);

function hoods(F: Fit, row: Row | null) {
  const rs = row?.pieces.filter((p) => p.k.name === 'range' || p.k.name === 'fryer') ?? [];
  if (!row || !rs.length) return;
  const a = rs[0], b = rs[rs.length - 1], t0 = a.t! - a.k.w / 2, t1 = b.t! + b.k.w / 2, w = Math.min(row.side.len - 0.1, t1 - t0 + 0.3);
  const t = Math.min(row.side.len - w / 2 - 0.03, Math.max(w / 2 + 0.03, (t0 + t1) / 2));
  F.mount(canopy(w), row.side, t, 2.05);
}

function pro(F: Fit, c: Cook): boolean {
  const A = F.area, main: Score = (s, t) => -Math.min(s.len, 10) * 0.7 - Math.min(dist(on(s, t), F.entry), 8) * 0.5 + (s.entry ? 4 : 0);
  const ranges = c.hot ? cap(A / 25, 1, 4) : 0;
  let lead: Row | null;
  if (A < 32 && !c.dish) {
    const core: KitName = c.hot ? 'range' : 'prep';
    lead = line(F, [[core, 'prep', 'potSink', 'reachIn'], ['reachIn', 'potSink', core], [core, 'potSink', 'reachIn'], [core, 'potSink'], [core]], main);
  } else if (c.dish) lead = line(F, [['prep', 'potSink', 'potSink', 'prep'], ['prep', 'potSink', 'prep'], ['potSink', 'prep'], ['potSink']], main);
  else if (ranges) {
    const hot: Gear[] = c.fry ? [...rep('range', Math.max(1, ranges - 1)), 'fryer', 'fryer'] : rep('range', ranges);
    lead = line(F, [['prep', ...hot, 'prep'], ['prep', ...hot], ['prep', ...rep('range', Math.min(2, ranges))], ['prep', 'range'], ['range']], main);
  }
  else lead = line(F, [['backLine', 'prep', 'prep'], ['prep', 'prep', 'prep'], ['prep', 'prep'], ['prep']], main);
  lead ??= F.tight(() => line(F, [c.hot ? ['range'] : ['prep']], main));
  if (!lead) return false;
  hoods(F, lead);
  const from = mid(lead), away: Score = (s, t) => (s === lead!.side ? 1.5 : 0) - Math.min(s.len, 6) * 0.4 + (s.entry ? 2 : 0) + Math.abs(t - s.len / 2) * 0.1;


  const cold = cap(A / 22, 2, 10), coldAt: Score = (s, t) => away(s, t) + (s === lead!.side ? 3 : 0);
  if (A > 90 && F.r.h > 2.7 && !c.dish) F.one(walkIn, F.tucked(walkIn.w, (s, t) => coldAt(s, t) - dist(on(s, t), F.entry) * 0.3, 1.5));
  const target = F.count('walkIn') ? Math.min(cold, 6) : cold;
  for (let i = 0; i < 3 && F.count('reachIn') < target; i++) {
    const left = target - F.count('reachIn');
    if (!(left >= 2 && F.bank(reachIn, Math.ceil(left / 2), coldAt, { gap: 0.04 })) && !F.tight(() => F.one(reachIn1, coldAt))) break;
  }

  if (!F.count('potSink')) {
    const wash = line(F, A > 40 ? [['potSink', 'prep'], ['potSink']] : [['potSink']], away) ?? F.tight(() => line(F, [['potSink']], away)) ?? F.tight(() => line(F, [['kSink']], away));
    if (wash) F.one(F.k('bin'), F.near(wash));
  }
  if (!F.count('prep')) F.tight(() => F.one(F.k('prep'), F.near(lead!)));
  F.tight(() => F.one(F.k('handSink'), F.handy));
  if (A > 35 && !c.dish) F.one(F.k('freezer'), coldAt);
  if (c.hot && c.pizza) F.one(F.k('pizza'), F.near(lead));
  if (c.hot && (c.bake || A > 70)) F.bank(F.k('oven'), A > 150 ? 2 : 1, F.near(lead), { gap: 0.03 });
  if (A > 110 && !c.dish) { const w2 = line(F, [['prep', 'potSink', 'prep'], ['potSink']], away); if (w2) { F.one(F.k('bin'), F.near(w2)); F.one(F.k('handSink'), F.near(w2)); } }
  if (c.serve || (c.hot && A > 60)) F.one(F.k('backLine'), F.handy);
  if (c.coffee) {
    F.one(F.k('coffeeBar'), F.near(lead));
  }
  if (c.drinks) F.one(F.k('drinks'), away);

  const shelf = F.k('shelf');
  let dry = cap(A / 20, 1, 12);
  for (let i = 0; i < 3 && dry > 0; i++) {
    const r = F.bank(shelf, Math.min(dry, 4), (s, t) => away(s, t) - dist(on(s, t), from) * 0.2, { gap: 0.03 });
    if (!r) break;
    dry -= r.pieces.length;
  }

  const prep = F.k('prep');
  if (prep && A > 18) {
    let n = cap(A / 16, 1, 12);
    const n0 = lead.side.n, spots = F.spots((p) => Math.abs(dist(p, from) - 3) * 0.5 + dist(p, F.mid) * 0.5, 0.5);
    while (n > 0) {
      const pair = n >= 2 && F.place(spots, (x, z) => F.group(prep, x, z, n0, [[prep, prep.w + 0.02, 0, 0], [prep, 0, prep.d, 2], [prep, prep.w + 0.02, prep.d, 2]], 1.15));
      if (pair) { n -= 3; continue; }
      const two = n >= 2 && F.place(spots, (x, z) => F.group(prep, x, z, n0, [[prep, prep.w + 0.02, 0, 0]], 1.1));
      if (two) { n -= 2; continue; }
      if (!F.place(spots, (x, z) => F.group(prep, x, z, n0, [], 1))) break;
      n--;
    }
  }
  if (A > 50) for (let i = 0; i < cap(A / 50, 1, 4); i++) if (!F.bank(c.dish && i % 2 ? F.k('potSink') : prep, 2, away, { gap: 0.02 })) break;
  if (A > 120 && c.hot) hoods(F, line(F, [['prep', 'range', 'range', 'prep'], ['range', 'range']], away));
  if (A > 60) F.one(F.k('boxes'), away);
  if (!F.count('bin')) F.one(F.k('bin'), F.handy);

  F.hang(F.k('clock'), F.handy, Math.min(2.1, F.r.h - 0.45));
  return true;
}

export const kitchen = (F: Fit, c: Cook) => (c.style === 'pro' ? pro(F, c) : everyday(F, c));
