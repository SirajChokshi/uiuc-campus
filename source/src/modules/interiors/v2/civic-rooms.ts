import type { XZ } from '../../../core/data.ts';
import { brandNamed, branded, type Brand } from '../gen/brands.ts';
import type { Dressed } from '../gen/brands-layout.ts';
import { clamp } from '../geom.ts';
import { Group, one, turn, type Bit, type Dir, type Put, type Room } from './civic-kit.ts';
import type { Job } from './civic-plan.ts';
import type { Trade } from './civic-who.ts';

const cap = (area: number, each: number, lo: number, hi: number) => clamp(Math.round(area / each), lo, hi);
const civic = (t: Trade) => t === 'hall' || t === 'police' || t === 'post' || t === 'fire';
const cares = (t: Trade) => t === 'clinic' || t === 'dental' || t === 'therapy' || t === 'counsel';

export const BODY: Record<Trade, number> = { hall: 0x6e4a30, post: 0x1f3a78, police: 0x2c3a52, fire: 0x8a2c26, office: 0x7a5a40, bank: 0x5a4636, clinic: 0x7a98a8, dental: 0x6a9a96, therapy: 0x5a7a9a, counsel: 0x8a6a50 };

const textOf = (R: Room) => `${R.r.src.name ?? ''} ${R.r.src.use ?? ''}`.toLowerCase();

const fronts = (R: Room): Dir[] => (R.W >= R.D * 0.6 && R.D >= 4 ? [0, R.far, R.near, 2] : [R.far, R.near, 0, 2]);

function counter(R: Room, b: Bit, o: { run?: number; at?: number; chair?: boolean; sides?: Dir[]; gap?: number; spare?: boolean } = {}): Put | null {
  const sides = o.sides ?? fronts(R), chair = o.chair ? R.u('office_chair') : undefined, gap = o.gap ?? 1.15;
  const wings = Math.max(0, (o.run ?? 1) - 1);
  let c: Put | null = null;
  for (const s of wings ? sides.slice(0, 2) : []) for (let k = wings; k > 0 && !c; k--) c = R.F.counter(() => b, { sides: [s], at: o.at, gap, wings: k, strict: true, chair });
  c ??= R.F.counter(() => b, { sides: sides.slice(0, 3), at: o.at, gap, chair, strict: true })
    ?? R.F.counter(() => b, { sides, at: o.at, gap: 0.95, chair, strict: true })
    ?? (o.spare === false ? null : R.F.counter((w) => R.F.w('desk', { w: Math.max(1.4, w) }), { sides, at: o.at, w: 1.8, gap: 1, chair }));
  if (c) R.shield(c);
  return c;
}

function dress(R: Room, c: Put | null) {
  const d = branded(R.r) as Dressed | undefined;
  if (!d) return;
  const [x, z] = c ? R.middle(c) : [0, 0];
  d.counter = c ? { u: c.u, v: c.v, f: c.f, w: c.run ?? c.b.w, d: c.b.d, gap: R.F.depth(c) - c.b.d / 2, x, z, yaw: c.it.yaw, kind: 'counter' } : undefined;
}

function queue(R: Room, c: Put, brand: Brand | undefined) {
  if (!brand) return;
  const q = R.fix('queue', brand, 0.12, 2.4), mid = ((c.run ?? c.b.w) - c.b.w) / 2;
  for (const s of [-0.9, 0.9]) { const [u, v] = R.F.off(c, c.b.d / 2 + 3, mid + s); R.F.put({ b: q, u, v, f: c.f }); }
}

function seatFor(R: Room, t: Trade): Bit {
  if (t === 'office' || t === 'counsel' || t === 'bank' || t === 'dental') return R.u('armchair');
  return R.m('waiting');
}

function wallSeats(R: Room, t: Trade, n: number, c: Put | null) {
  const seat = seatFor(R, t), single = seat.w < 1.2, each = single ? 2 : 1;
  const sides = ([R.near, R.far, 2, 0] as Dir[]).filter((s) => s !== c?.f);
  let got = 0;
  for (const s of sides) {
    if (got >= n) break;
    const share = Math.min(n - got, Math.max(each, Math.ceil((n * each) / 2)));
    got += Math.ceil(R.F.line(s, (i) => (single && i % 3 === 2 ? R.m('endTable') : seat), share + (single ? Math.floor(share / 2) : 0), { gap: single ? 0.12 : 0.5, from: 0.4 }) / each);
  }
  if (!got && !R.seated) R.lean(R.m('guest'), R.walls, 0.5, { use: 0.4 }) && R.lean(R.m('guest'), R.walls, 0.7, { use: 0.4 });
}

function seating(R: Room, t: Trade, c: Put | null, dense: boolean) {
  const seat = seatFor(R, t), soft = seat.w < 1.2;
  wallSeats(R, t, cap(R.area, dense ? 14 : 20, 2, dense ? 10 : 8), c);
  if (R.area < (dense ? 40 : 55) || Math.min(R.W, R.D) < 5.5) return;
  const group = soft ? R.lounge() : R.island(seat), pair = soft ? group : R.facing(seat), small = soft ? R.lounge(true) : one(seat);
  const max = cap(R.area, dense ? 24 : 32, 1, dense ? 10 : 8), f: Dir = R.W >= R.D ? 0 : 1;
  const n = R.grid((i, j) => ((i + j) % 2 ? [pair, group, small] : [group, small]), { max, aisle: dense ? 1.4 : 1.7, rim: 1.6, f, slide: 1.6 });
  if (n < Math.min(2, max)) R.place([group, small], [R.W / 2, R.D / 2], f, 0.9);
}

function topUp(R: Room, t: Trade, dense: boolean) {
  const seat = seatFor(R, t), soft = seat.w < 1.2, group = soft ? R.lounge() : R.island(seat), small = soft ? R.lounge(true) : one(seat);
  if (R.r.area > (dense ? 50 : 80)) R.spread(() => [group, small], cap(R.r.area, dense ? 40 : 70, 1, 6), dense ? 1.3 : 1.8, R.W >= R.D ? 0 : 1);
}

function front(R: Room, t: Trade) {
  const secure = t === 'police' || (t === 'hall' && R.area > 60);
  const c = counter(R, secure && R.r.h > 2.5 ? R.m('teller') : R.m('reception'), { run: secure ? cap(R.area, 50, 1, 3) : 1, chair: !secure, at: R.W > 9 ? 0.5 : 0.4, spare: R.area >= 40 });
  if (!c && R.area < 40) { waiting(R, t); return; }
  if (c && R.area > 30) R.stand(c, 1.0, 0.4);
  if (c && t === 'hall' && secure && R.area > 120) queue(R, c, brandNamed('USPS'));
  seating(R, t, c, cares(t) || t === 'hall' || t === 'police');
  if (R.area > 60 && (t === 'hall' || t === 'police' || t === 'fire')) R.lean(R.m('trophy'), [R.far, R.near, 0], 0.3, { gap: 0.4 });
  if (R.area > 50 && (t === 'office' || t === 'counsel')) R.lean(R.m('coffee'), [R.far, R.near, 0], 0.2, { gap: 0.3 });
  if (civic(t)) R.hang('board', [R.near, R.far, 0]);
  else if (R.area > 40) R.hang('tv', [R.near, R.far, 0]);
  R.hang('clock', [R.far, 0, R.near]);
  R.decor(cap(R.area, 35, 1, 4), cap(R.area, 40, 1, 3));
  R.sit(R.area > 40 ? 2 : 1, /armchair|bench/);
  R.wings((q) => { seating(q, t, null, cares(t)); q.decor(1, 1); });
  topUp(R, t, cares(t) || t === 'hall' || t === 'police');
}

function waiting(R: Room, t: Trade) {
  seating(R, t, null, true);
  R.hang('tv', [0, R.far, R.near]);
  R.decor(2, 1);
  R.sit(R.area > 40 ? 2 : 1, /armchair|bench/);
  R.wings((q) => seating(q, t, null, true));
  topUp(R, t, true);
}

function entry(R: Room) {
  if (R.area > 8) R.lean(R.m('bench'), [R.far, R.near, 0], 0.5, { use: 0.8 });
  R.hang('board', [R.far, R.near, 0]);
  R.decor(0, 1);
}

function banker(R: Room): Group {
  const g = R.desk(2, { papers: true });
  return g.add(R.m('screen'), g.size[0] + 0.35, 0, 1, { opt: true });
}

function bank(R: Room) {
  const brand = branded(R.r)?.brand;
  const c = counter(R, R.r.h > 2.5 ? R.m('teller') : R.m('reception'), { run: cap(R.area, 55, 1, 4), gap: 1.4 });
  dress(R, c);
  if (c) {
    R.stand(c, 1.0, -0.6);
    if (R.area > 80) queue(R, c, brand ?? brandNamed('USPS'));
  }
  R.row(R.m('atm'), R.area > 100 ? 2 : 1, [R.near, R.far, 2], 0.5, 1);
  wallSeats(R, 'bank', cap(R.area, 50, 1, 4), c);
  if (R.area > 35) {
    const desk = banker(R), plain = R.desk(2), rest = R.lounge(), small = R.lounge(true);
    const max = cap(R.area, 20, 1, 14);
    const n = R.grid((i, j) => ((i + 2 * j) % 3 === 2 ? [rest, desk, small] : [desk, plain, small]), { max, aisle: 1.5, f: 2, rim: 1.3, slide: 1.2 });
    if (n < 2) R.place([plain, R.desk(1)]);
  }
  R.decor(brand ? 0 : 2, cap(R.area, 60, 1, 4));
  R.sit(cap(R.area, 60, 1, 3));
  const desk = banker(R), rest = R.lounge();
  R.spread((n) => (n % 3 === 2 ? [rest, desk] : [desk]), cap(R.r.area, 35, 1, 10), 1.4, 2);
}

function post(R: Room, boxesOnly: boolean) {
  const brand = branded(R.r)?.brand ?? brandNamed('USPS');
  const boxes = brand ? R.fix('postbox', brand, 2.4) : R.m('parcels'), short = brand ? R.fix('postbox', brand, 1.6) : boxes, drop = brand ? R.fix('drop', brand) : R.m('files');
  let c: Put | null = null;
  if (!boxesOnly) {
    c = counter(R, brand ? R.fix('counter', brand, clamp(Math.round(Math.max(R.W, R.D) * 0.45), 3, 8)) : R.m('teller'), { gap: 1.5 });
    dress(R, c);
    if (c) { R.F.behind(c, R.m('shelf'), 3); R.stand(c, 1.0, 0.5); if (R.area > 90) queue(R, c, brand); }
  }
  const sides = ([R.far, R.near, 0, 2] as Dir[]).filter((s) => s !== c?.f), want = cap(R.area, boxesOnly ? 10 : 20, 3, boxesOnly ? 14 : 10);
  let got = R.row(boxes, want, sides, 0, 0.9);
  if (got < want) got += R.row(short, want - got, sides, 0, 0.8);
  if (got < want) { R.F.blinds = 'side'; got += R.row(boxes, want - got, sides, 0, 0.9); R.F.blinds = ''; }
  const bank = R.island(boxes, R.area > 120 ? 2 : 1, 0), half = R.island(short, 1, 0);
  const table = brand ? one(R.fix('longhigh', brand, 1.8, 0.8)) : one(R.m('workTable'));
  const f: Dir = R.W >= R.D ? 0 : 1;
  if (c && got < 3) for (const s of [-1, 1]) {
    const [u, v] = R.F.off(c, 0, s * (c.b.w / 2 + 1.3 + short.w / 2));
    if (R.F.put({ b: short, u, v, f: c.f })) got++;
  }
  if (boxesOnly ? got < want : got < 2) {
    const more = Math.min(boxesOnly ? 4 : 1, Math.ceil((want - got) / 2));
    const n = R.grid(() => [bank, half], { max: more, aisle: 1.8, f, rim: 1.4, slide: 1.6 });
    if (!n && got < 2) R.place([half, one(short)], [R.W / 2, R.D / 2], f, 0.8);
  }
  R.lean(R.m('parcels'), sides, 0.8, { use: 0.9 });
  R.lean(drop, sides, 0.2);
  if (!boxesOnly) R.lean(R.m('kiosk'), sides, 0.5, { gap: 0.3 });
  if (R.area > 40) R.grid(() => [table], { max: cap(R.area, 45, 1, 5), aisle: 1.8, f, rim: 1.6, slide: 1.6 }) || R.place([table]);
  R.lean(R.m('bench'), sides, 0.6);
  R.hang('board', sides);
  R.wings((q) => q.row(boxes, 4, q.walls, 0, 1));
  R.spread((n) => (boxesOnly && n % 2 === 0 ? [half] : [table]), cap(R.r.area, 60, 0, 4), 1.8, f);
}

function sorting(R: Room) {
  const brand = brandNamed('USPS');
  const k = R.m('cubbies'), t = R.m('workTable'), sh = R.m('shelf'), wide = R.area > 600 ? 4 : 2;
  const pair = (b: Bit, n: number, seat?: Bit) => {
    const g = new Group();
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const x = (i - (n - 1) / 2) * (b.w + 0.02);
      g.add(b, x, s * (b.d / 2 + 0.02), s > 0 ? 0 : 2, { opt: i > 0 });
      if (seat && i % 2 === 0) g.add(seat, x, s * (b.d + 0.4), s > 0 ? 2 : 0, { opt: true });
    }
    return g;
  };
  const cases = pair(k, wide, R.m('stool')), table = pair(t, wide / 2), shelves = pair(sh, wide);
  const parcels = brand ? one(R.fix('boxes', brand)) : table;
  R.row(sh, cap(R.area, 60, 3, 12), [0, R.far, R.near], 0.05);
  R.grid((i, j) => (j % 4 === 3 ? [shelves, table] : (i + j) % 3 === 2 ? [table] : (i + 2 * j) % 7 === 3 ? [parcels] : [cases, table]), { max: cap(R.area, 30, 2, 40), aisle: 2, rim: 1.8 }) || R.place([cases, table]);
  R.F.guests(3);
  R.wings((q) => q.F.rows(() => [cases, table], { max: 6, aisle: 1.6 }));
}

function office(R: Room, t: Trade) {
  const aim: XZ = [R.W / 2, clamp(R.D * 0.4, 1.6, 4)];
  const ok = (R.area > 9 && R.place([R.desk(2, { papers: true }), R.desk(1)], aim, 2, 0.4)) || R.wallDesk([0, R.far, R.near, 2]);
  if (ok && R.area > 26) R.place([R.lounge(true), R.table(R.m('fourTop'), R.m('guest'))], [R.W / 2, R.D * 0.75], 0, 0.8);
  R.row(R.m(t === 'police' ? 'files' : 'bookshelf'), R.area > 14 ? 2 : 1, [R.far, R.near, 0], 0.02);
  R.lean(R.m('files'), [R.near, 0, R.far], 0.2);
  R.decor(1, R.area > 12 ? 1 : 0);
  if (R.rand() < 0.35) R.sit(1, /office_chair/);
}

function desks(R: Room, max = cap(R.area, 14, 1, 12)) {
  const four = R.pod(2), two = R.pod(1), six = R.pod(3);
  const n = (R.area > 90 ? R.grid(() => (R.area > 150 ? [six, four, two] : [four, two]), { max, aisle: 1.6, f: R.W >= R.D ? 0 : 1, rim: 1.2 }) : 0)
    || R.F.rows(() => (R.area < 34 ? [two] : [four, two]), { max, aisle: 1.3 });
  if (!n && !R.place([two, R.desk()], [R.W / 2, R.D / 2], 0, 0.5)) { R.wallDesk([0, R.far, R.near], 0.3); R.wallDesk([0, R.far, R.near], 0.7); }
  return n;
}

function open(R: Room, c: Put | null = null) {
  desks(R);
  R.lean(R.u('printer'), [R.near, R.far, 0], 0.3);
  R.row(R.m('files'), cap(R.area, 30, 2, 5), ([R.far, R.near, 0] as Dir[]).filter((s) => s !== c?.f), 0.03);
  R.hang('whiteboard', [R.far, R.near, 0]);
  R.decor(1, cap(R.area, 60, 1, 3));
  R.sit(cap(R.area, 40, 1, 3), /office_chair/);
  R.wings((q) => desks(q, 4));
}

function service(R: Room) {
  const c = counter(R, R.m('teller'), { run: cap(R.area, 30, 1, 3), gap: Math.max(1.2, Math.min(R.D, R.W) * 0.45) });
  if (!c || R.F.depth(c) < 3) desks(R, 2);
  R.row(R.m('files'), 3, c ? [c.f] : R.walls);
  R.decor(0, 1);
}

function suite(R: Room, t: Trade) {
  const deep = R.D >= 7;
  const c = deep ? counter(R, R.m('reception'), { sides: [R.far, R.near], at: 0.72, chair: true }) : counter(R, R.m('reception'), { chair: true });
  if (c) R.stand(c, 1.0, 0.3);
  const seat = seatFor(R, t);
  if (deep) {
    R.F.line(c?.f === R.far ? R.near : R.far, () => seat, seat.w < 1.2 ? 3 : 1, { from: R.D * 0.55, gap: 0.15 });
    if (R.D > 11) R.F.near(R.lounge(), R.W / 2, R.D * 0.75, 0, 2, 1);
  }
  if (!R.items.some((i) => i.seat && i.kind !== 'office_chair')) wallSeats(R, t, 1, c);
  open(R, c);
}

function meeting(R: Room) {
  const long: Dir = R.W > R.D ? 0 : 1, L = Math.max(R.W, R.D), S = Math.min(R.W, R.D), ch = R.u('office_chair');
  const big = R.m('conference'), mid = R.m('groupTable'), small = R.m('fourTop'), tiny = R.m('twoTop');
  const aim: XZ = [R.W / 2, R.D / 2];
  if (L > 13 && S > 8) {
    const g = R.table(big, ch, { top: 'meeting' });
    R.F.rows(() => [g], { max: cap(R.area, 45, 2, 4), aisle: 2 }) || R.place([g, R.table(mid, ch)], aim, long);
  } else {
    const opts = [...(L > big.w + 1.8 && S > 3.4 ? [R.table(big, ch, { ends: L > big.w + 3, top: 'meeting' })] : []), R.table(mid, ch, { top: 'meeting' }), R.table(small, R.m('guest'), { ends: true }), R.table(tiny, R.m('guest'))];
    R.place(opts, aim, long, 0.5) || R.nook(R.m('guest'));
  }
  const head: Dir = long === 0 ? R.far : 0;
  R.hang('tv', [head, 0, R.far, R.near], 0.5, 1.2);
  if (L > 5) R.hang('whiteboard', long === 0 ? [0, 2] : [R.far, R.near]);
  R.decor(0, R.area > 16 ? 1 : 0);
  if (R.rand() < 0.4) R.sit(2);
}

function training(R: Room) {
  const t = R.m('workTable'), g = R.table(t, R.m('hallChair'), { oneSide: true });
  const cols = Math.max(1, Math.min(4, Math.floor((R.W - 1.5) / (t.w + 1.2)))), step = t.w + 1.2;
  let n = 0;
  for (let v = 3.2; v < R.D - 1.5 && n < 16; v += 1.9) for (let i = 0; i < cols; i++) if (R.F.near(g, R.W / 2 + (i - (cols - 1) / 2) * step, v, 0, 0.4, 0.4, 0.6)) n++;
  if (!n) R.place([g, R.table(R.m('fourTop'), R.m('guest'))]);
  if (!R.hang('projector', [0, R.far, R.near])) R.hang('tv', R.walls);
  R.F.near(one(R.m('lectern')), R.W * 0.25, 1.6, 0, 1.2, 0.4);
  R.sit(3);
}

function chamber(R: Room) {
  const dais = R.m('reception'), ch = R.u('office_chair'), g = new Group();
  const n = R.W > 11 ? 3 : R.W > 7 ? 2 : 1;
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (dais.w + 0.02); g.add(dais, x, 0.3, 0).add(ch, x, 0.3 - dais.d / 2 - 0.35, 0, { opt: true }); }
  R.F.near(g, R.W / 2, 2.2, 0, 1.6, 0.3, 0.5) || R.place([one(dais)], [R.W / 2, 2]);
  R.F.near(one(R.m('lectern')), R.W / 2, 5, 2, 1.2, 0.5);
  const seat = R.m('hallChair'), row = new Group();
  const per = clamp(Math.floor((R.W / 2 - 1.8) / 0.6), 2, 6);
  for (let i = 0; i < per; i++) row.add(seat, (i - (per - 1) / 2) * 0.6, 0, 0, { opt: i > 0 });
  for (let v = 6.8; v < R.D - 2 && v < 20; v += 1.3) for (const s of [-1, 1]) R.F.set(row, R.W / 2 + s * (0.9 + (per * 0.6) / 2), v, 2, 0.3, 0.8);
  R.hang('tv', [0], 0.5, 1.8);
  R.decor(2, 2);
  R.sit(4);
}

function kitchenRun(R: Room, cook: boolean) {
  const sides: Dir[] = [0, R.far, R.near, 2];
  const k = (R.area > 14 ? R.lean(R.m('kitchen'), sides, 0.4, { use: 0.9 }) : null) ?? R.lean(R.m('kitchenette'), sides, 0.4, { use: 0.8 });
  if (k) {
    if (cook) R.beside(k, R.m('stove'), 0.03) ?? R.lean(R.m('stove'), sides);
    R.beside(k, R.m('fridge'), 0.05) ?? R.lean(R.m('fridge'), sides, 0.1);
    if (k.b.h < 1.5) R.on(k, R.top('microwave'), 0.92, k.b.w * 0.3);
  } else R.lean(R.m('fridge'), sides);
  return k;
}

function breakRoom(R: Room, t: Trade) {
  const cook = t === 'fire';
  kitchenRun(R, cook);
  if (R.area > 9) {
    const ch = R.m('cafeChair'), four = R.table(R.m('fourTop'), ch, { ends: true, top: 'fruit' }), two = R.table(R.m('twoTop'), ch), long = R.table(R.m('longTable'), ch, { top: 'fruit' });
    const aim: XZ = [R.W / 2, R.D * 0.55];
    const ok = R.area > 40 ? R.F.rows(() => [long, four], { max: cap(R.area, 16, 2, 6), aisle: 1.1 }) || R.place([four, two], aim) : R.place(cook || R.area > 26 ? [long, four, two] : [four, two], aim, 0, 0.5);
    if (!ok) R.nook(ch);
  }
  if (R.area > 18) R.lean(R.area > 30 && !cook ? R.m('vending') : R.m('coffee'), [R.far, R.near, 0], 0.7);
  R.hang('board', [R.near, R.far, 0]);
  R.hang('clock');
  R.sit(R.area > 20 ? 1 : 0);
}

function bay(R: Room, t: Trade, bed?: Bit): Group {
  const text = textOf(R);
  const b = bed ?? (t === 'dental' ? R.m('dental') : t === 'therapy' || /chiropract|adjustment|massage|manual/.test(text) ? R.m('plinth') : R.m('exam'));
  const side = b.w / 2 + 0.55;
  return one(b).add(R.m('stool'), side, -0.2, 3, { opt: true }).add(R.m('cart'), -side - 0.15, -b.d / 2 + 0.3, 0, { opt: true });
}

function screened(R: Room, t: Trade): Group {
  const g = bay(R, t);
  if (t === 'therapy') return g;
  const sc = R.m('privacy');
  return g.add(sc, -g.size[0] - 0.15, 0, 1, { opt: true });
}

function exam(R: Room, t: Trade) {
  if (R.area > 24 && Math.min(R.W, R.D) >= 4.4) {
    const g = screened(R, t), max = cap(R.area, 15, 2, 14);
    let n = 0;
    if (R.area < 60) {
      const bed = g.parts[0].b, sc = R.m('privacy'), snug = one(bed).add(R.m('stool'), bed.w / 2 + 0.4, 0, 3, { opt: true }).add(sc, -bed.w / 2 - 0.6, 0, 1, { opt: true });
      for (const s of [0, R.far, R.near] as Dir[]) {
        const L = s ? R.D : R.W, k = Math.min(max, Math.floor((L + 0.3) / 2.7));
        if (k < 2) continue;
        for (let i = 0; i < k; i++) { const [u, v] = R.F.a.wallUV(s, ((i + 0.5) / k) * L, snug.size[1] + 0.1); if (R.F.near(snug, u, v, s, 0.4, 0.1)) n++; }
        if (n) break;
      }
      while (n < 2 && R.F.anywhere(n ? snug : g, 0, [R.W / 2, R.D * 0.4], 0.5)) n++;
    } else n = R.grid(() => [g], { max, aisle: 1.2, rim: 0.6, slide: 1.2 }) || R.F.rows(() => [g], { max, aisle: 1.1 });
    if (!n) R.backed(g) || R.place([g]);
    if (R.area > 150) R.place([R.pod(2), R.pod(1)]);
    R.row(R.m('cupboard'), cap(R.area, 40, 1, 5), [0, R.far, R.near]);
    if (R.area > 80) for (let i = 0; i < cap(R.area, 80, 1, 3); i++) R.lean(R.m('sink'), [R.far, 0, R.near], 0.3 + i * 0.2, { gap: 2 });
  } else {
    const g = bay(R, t), b = g.parts[0].b;
    R.backed(g, [0, R.far, R.near], 0.5, t === 'dental' ? 0.7 : 0.1, 0.2) || R.place([g], [R.W / 2, R.D * 0.4], 0, 0.4) || R.lean(b, R.walls, 0.5, { use: 0.4 });
  }
  R.lean(R.m('sink'), [R.near, R.far, 2, 0], 0.7);
  if (R.area > 11) R.wallDesk([R.far, R.near, 0, 2], 0.6, R.m('station'));
  const ch = R.lean(R.m('guest'), [R.near, 2, R.far, 0], 0.8, { use: 0.4 });
  if (ch && R.area > 12) R.beside(ch, R.m('guest'), 0.1);
  if (R.area > 16 && R.area <= 24) R.lean(R.m('cupboard'), [R.far, 0, R.near], 0.2);
  if (R.r.area > 60) { const g = screened(R, t); R.spread(() => [g], cap(R.r.area, 30, 1, 10), 1.2); }
  R.hang('clock');
  R.hang(0, [R.far, R.near, 0]);
}

function ward(R: Room, t: Trade) {
  const g = bay(R, t, R.m('bed'));
  if (R.area > 40) R.F.rows(() => [g], { max: cap(R.area, 18, 2, 8), aisle: 1.4 }) || R.backed(g);
  else R.backed(g, [R.far, 0, R.near], 0.5, 0.15, 0.2) || R.place([g]) || R.lean(R.m('bed'));
  R.lean(R.u('armchair'), [R.near, R.far, 0, 2], 0.3);
  R.lean(R.m('sink'), [2, R.near, R.far], 0.8);
  R.hang('tv', [R.near, R.far, 2, 0], 0.5, 1.5);
}

function imaging(R: Room, t: Trade) {
  if (R.r.h < 2.6 || !R.place([one(R.m('scanner'))], [R.W / 2, R.D * 0.4], 0, 0.8)) return exam(R, t);
  R.wallDesk([R.near, R.far, 2], 0.7, R.m('station'));
  R.lean(R.m('cart')); R.lean(R.m('cupboard')); R.lean(R.m('sink'), [R.far, R.near, 2]);
}

function talk(R: Room) {
  if (R.area > 40) {
    const ch = R.m('guest'), g = new Group(), k = 1.6;
    for (let i = -1; i <= 1; i++) g.add(ch, i * 0.8, -k, 0).add(ch, i * 0.8, k, 2, { opt: true }).add(ch, -k, i * 0.8, 1, { opt: true }).add(ch, k, i * 0.8, 3, { opt: true });
    g.add(R.u('rug'), 0, 0, 0, { opt: true });
    R.F.rows(() => [g], { max: cap(R.area, 50, 1, 2), aisle: 1.5 }) || R.place([R.lounge()]);
  } else if (!R.place([R.lounge(), R.lounge(true)], [R.W / 2, R.D * 0.45], 1, 0.4)) {
    const sofa = R.lean(R.u('sofa'), [0, R.far, R.near, 2]);
    R.lean(R.u('armchair'), [R.near, R.far, 0, 2], 0.4, { gap: 0.2 }) ?? (sofa ? R.perch(sofa, R.m('guest'), 1.3) : R.lean(R.m('guest')));
  }
  if (R.area > 12) R.wallDesk([0, R.far, R.near, 2], 0.2);
  R.lean(R.m('bookshelf'), [R.near, R.far, 0], 0.3);
  R.decor(1, 1);
  if (R.rand() < 0.4) R.sit(1, /armchair/);
}

function gym(R: Room) {
  const b = R.m('plinth'), st = R.m('stool'), g = one(b).add(st, b.w / 2 + 0.4, 0, 3, { opt: true });
  const n = cap(R.area, 22, 2, 8);
  for (let i = 0; i < n; i++) if (!R.backed(g, [R.far, 0], 0.1 + i * 0.2, 0.15, 0.6)) break;
  R.row(R.m('bike'), cap(R.area, 50, 1, 4), [R.near, 0, 2], 0.6);
  R.row(R.m('treadmill'), cap(R.area, 80, 1, 3), [R.near, 0, 2], 0.5);
  R.lean(R.m('weights'), [0, R.near, R.far, 2], 0.5, { use: 1.2 });
  if (R.area > 100) R.F.rows(() => [g], { max: cap(R.area, 40, 1, 5), aisle: 2 });
  if (!R.has(/exam_table/)) R.place([g]);
  R.wallDesk([2, R.near, R.far], 0.8, R.m('station'));
  R.F.guests(2);
  R.wings((q) => { const w = one(q.m('plinth')); q.F.rows(() => [w], { max: 3, aisle: 1.4 }); });
}

function practice(R: Room, t: Trade) {
  if (R.D < 8) {
    const c = counter(R, R.m('reception'), { chair: true, sides: [R.far, R.near, 0], at: 0.7 });
    wallSeats(R, t, 2, c);
    if (t === 'counsel') R.place([R.lounge()]); else R.backed(bay(R, t)) || R.place([bay(R, t)]);
    R.decor(1, 1);
    return;
  }
  const split = clamp(R.D - 6, R.D * 0.45, R.D - 4.2), sc = R.m('privacy');
  const c = R.F.counter(() => R.m('reception'), { sides: [0], at: clamp(R.F.door[0] / R.W, 0.25, 0.75), gap: split, chair: R.u('office_chair'), strict: true })
    ?? counter(R, R.m('reception'), { chair: true, sides: [R.far, R.near, 0], at: split / R.D });
  if (c) R.stand(c, 1.0, 0.3);
  const v = c && c.f === 0 ? c.v : split;
  if (c && c.f === 0) for (const s of [-1, 1]) R.F.put({ b: sc, u: c.u + (s * (sc.w + 0.01)) / 2, v: v - c.b.d / 2 - 1.3, f: 0 });
  const seat = seatFor(R, t);
  for (const s of [R.far, R.near]) R.F.line(s, () => seat, seat.w < 1.2 ? 4 : 2, { from: v + 1.2, gap: 0.2 });
  const group = seat.w < 1.2 ? R.lounge() : R.island(seat), small = seat.w < 1.2 ? R.lounge(true) : one(seat);
  if (R.W > 8) R.grid(() => [group, small], { max: cap(R.W, 8, 1, 3), aisle: 1.4, v0: v + 1.2, v1: R.D - 1.2, rim: 1.6 });
  R.F.line(2, () => seat, 2, { gap: 0.2 });
  if (!R.items.some((i) => i.seat && i.kind !== 'office_chair')) R.lean(R.m('guest'), [R.near, R.far, 2]);
  R.reserve(0, v, R.W, R.D);
  const g = t === 'counsel' ? R.lounge() : screened(R, t);
  R.grid(() => [g], { max: cap(R.W * v, 15, 1, 10), aisle: 1.2, v0: 0.8, v1: v - 1.4, rim: 0.8, slide: 1.2 }) || R.place([g], [R.W / 2, v / 2], 0, 0.4);
  if (t !== 'counsel') { R.lean(R.m('sink'), [0, R.far, R.near]); R.lean(R.m('cupboard'), [0, R.far, R.near], 0.8); }
  R.decor(2, 1);
}

function records(R: Room, t: Trade) {
  const f = R.m('files'), sh = t === 'police' ? R.m('shelf') : f;
  R.F.ring(() => sh, cap(R.area, 5, 4, 16), 0.03);
  if (R.area > 30) {
    const g = new Group();
    for (const x of [-0.5, 0.5]) for (const s of [-1, 1]) g.add(sh, x * (sh.w + 0.02), s * (sh.d / 2 + 0.02), s > 0 ? 0 : 2);
    R.F.rows(() => [g], { max: cap(R.area, 16, 1, 6), aisle: 1.3 });
  }
  R.lean(R.u('printer'));
}

function bunks(R: Room) {
  const b = R.u('twin_bed'), n = R.m('endTable'), g = one(b).add(n, b.w / 2 + n.w / 2 + 0.1, -b.d / 2 + n.d / 2, 0, { opt: true });
  for (let i = 0; i < cap(R.area, 10, 1, 5); i++) if (!R.backed(g, [0, R.far, R.near], 0.15 + i * 0.3, 0.05, 0.7)) break;
  R.lean(R.m('cupboard'), [R.near, R.far, 2, 0]);
  R.decor(1, 0);
}

function dayroom(R: Room) {
  const tv = R.lean(R.m('tvStand'), [0, R.far, R.near], 0.5, { use: 1.5 });
  if (tv) {
    const sofa = R.u('sofa'), arm = R.u('armchair'), t = R.m('lowTable');
    const [u, v] = R.F.off(tv, 2.2);
    R.F.near(one(t), u, v, tv.f, 0.4, 0.5);
    const [a, b] = R.F.off(tv, 3.4);
    R.F.near(one(sofa), a, b, turn(tv.f + 2), 0.8, 0.3);
    for (const s of [-1, 1]) { const [x, y] = R.F.off(tv, 2.3, s * 1.9); R.F.near(one(arm), x, y, turn(tv.f + (s > 0 ? 3 : 1)), 0.4, 0.2); }
  }
  if (!R.seated) R.place([R.lounge(), R.lounge(true)]);
  if (R.area > 45) R.place([R.table(R.m('longTable'), R.m('cafeChair'))], [R.W / 2, R.D * 0.75], 0, 1);
  R.lean(R.m('bookshelf'), [R.near, R.far, 2]);
  R.decor(2, 1);
  R.sit(1, /armchair/);
}

function gear(R: Room) {
  R.row(R.m('lockers'), cap(R.area, 12, 1, 5), [0, R.far, R.near], 0.05, 1);
  R.row(R.m('shelf'), cap(R.area, 20, 1, 3), [R.near, R.far, 0]);
  R.lean(R.m('tools'));
  if (R.area > 18) R.place([one(R.m('bench'))], [R.W / 2, R.D / 2], 0, 0.8);
}

export function arrange(R: Room, { role, trade: t }: Job) {
  switch (role) {
    case 'front': return front(R, t);
    case 'waiting': return waiting(R, t);
    case 'entry': return entry(R);
    case 'bank': return bank(R);
    case 'post': return post(R, false);
    case 'boxes': return post(R, true);
    case 'sorting': return sorting(R);
    case 'office': return office(R, t);
    case 'open': return open(R);
    case 'service': return service(R);
    case 'suite': return suite(R, t);
    case 'meeting': return meeting(R);
    case 'training': return training(R);
    case 'chamber': return chamber(R);
    case 'break': return breakRoom(R, t);
    case 'exam': return exam(R, t);
    case 'ward': return ward(R, t);
    case 'imaging': return imaging(R, t);
    case 'talk': return talk(R);
    case 'gym': return gym(R);
    case 'practice': return practice(R, t);
    case 'records': return records(R, t);
    case 'bunks': return bunks(R);
    case 'dayroom': return dayroom(R);
    case 'gear': return gear(R);
    default: { const never: never = role; return never; }
  }
}
