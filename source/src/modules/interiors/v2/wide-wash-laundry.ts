import type { Item } from '../furnish.ts';
import { cap, dist, on, type Piece, type Row, type Score } from './tpl-home-fit.ts';
import type { Kit } from './tpl-home-stock.ts';
import { gear, notice } from './wide-wash-gear.ts';
import { at, by, idOf, type Room } from './wide-wash-room.ts';

type Style = 'home' | 'shared' | 'coin' | 'works' | 'press';

function styleOf(R: Room): Style {
  const { r, text, purpose: p } = R, b = p.building;
  if (/pressing|ironing/.test(text)) return 'press';
  if (p.id === 'laundromat' || b === 'laundry' || /laundromat|coin/.test(text)) return 'coin';
  if (/housekeeping|linen|team laundry|hotel laundry/.test(text) || (/^(hotel|hospital|veterinary|gym|clinic|arena|stadium)$/.test(b) && !/guest/.test(text))) return 'works';
  if (b === 'house' || (r.src.unit && r.area < 16) || /closet/.test(text) || r.area < 7) return 'home';
  return 'shared';
}

const machines = (R: Room) => R.all('washer', 'tumble', 'combo');

export function laundryFault(R: Room): string | undefined {
  const style = styleOf(R), ms = machines(R);
  if (style === 'press') return R.has('table') ? undefined : 'no pressing table';
  if (!ms.length) return 'no machines';
  if (!R.has('combo') && (!R.has('washer') || !R.has('tumble'))) return 'washers and dryers unmatched';
  if (ms.some((m) => !m.side && R.area < 60)) return 'machine off the wall';
  if (R.area >= 12 && style !== 'home' && !R.has('table')) return 'nowhere to fold';
  if (style === 'home' && ms.length > 4) return 'too many machines for a home';
  return undefined;
}

function relay(R: Room, style: Style, was: Item[]): boolean {
  const A = R.area, home = style === 'home';
  const domestic = home || R.purpose.building === 'greek' || was.some((i) => /^home_(washer|dryer)$/.test(idOf(i))) || (A < 12 && R.purpose.building !== 'dorm');
  const W = R.more(style === 'coin' ? 'coinWasher' : domestic ? 'homeWasher' : 'washer'), D = R.more(style === 'coin' ? 'coinDryer' : domestic ? 'homeDryer' : 'stack');
  const table = (home ? R.more('foldTable') : R.more('counter')) ?? R.more('foldTable');
  if (!W || !D) return false;
  const pairs = home ? 1 : cap(A / 8, 1, style === 'coin' ? 16 : 10);
  const main: Score = (s, t) => -Math.min(s.len, 10) * 0.8 - Math.min(dist(on(s, t), R.entry), 6) * 0.4 + (s.entry ? 4 : 0) + (s.glass.length ? 1.5 : 0);
  const line = (n: number) => [...Array<Kit>(n).fill(W), ...Array<Kit>(Math.ceil(n / D.n)).fill(D)];
  let first: Row | null = null, done = 0;
  for (let n = Math.min(pairs, 5); n >= 1 && !first; n--) { first = R.row(line(n), main, { gap: 0.04 }); done = n; }
  if (!first) {
    first = R.tight(() => R.row(line(1), main, { gap: 0.04 })) ?? R.tight(() => R.bank(R.more('combo'), home ? 1 : 2, main, { gap: 0.04 }));
    done = pairs;
    if (!first) return false;
  }
  const fold = table && A >= 9 ? R.tight(() => R.one(table, (s, t) => dist(on(s, t), at(first!.pieces[0])) * 0.4 + (s.entry ? 2 : 0))) ?? R.tight(() => R.one(R.more('foldTable'), R.handy)) : null;
  for (let i = 0; i < 4 && pairs - done >= 1; i++) {
    let row: Row | null = null;
    for (let n = Math.min(pairs - done, 5); n >= 1 && !row; n--) { row = R.row(line(n), R.near(first), { gap: 0.04 }); if (row) done += n; }
    if (!row) break;
  }
  if (!home) {
    if (A >= 16) R.one(R.more('cabSink'), R.near(first));
    if (style === 'works') R.furnish('linen', R.back, 100 + (R.turn % 20));
    else if (A >= 16) R.one(R.get('bench'), R.handy);
    if (A >= 40 && table) R.place(R.spots((p) => dist(p, R.mid)), (x, z) => R.group(R.more('foldTable') ?? table, x, z, R.across, [], 1));
    R.one(R.get('bin'), R.handy);
  }
  if (A >= 9) R.one(R.get('basket'), fold ? R.near(fold) : R.near(first));
  return true;
}

function runs(R: Room): { ms: Piece[]; t0: number; t1: number }[] {
  const low = machines(R).filter((m) => m.side && m.k.h < 1.25).sort((a, b) => R.sides.indexOf(a.side!) - R.sides.indexOf(b.side!) || a.t! - b.t!);
  const got: { ms: Piece[]; t0: number; t1: number }[] = [];
  for (const m of low) {
    const last = got[got.length - 1];
    if (last && last.ms[0].side === m.side && m.t! - m.k.w / 2 - last.t1 < 0.3) { last.ms.push(m); last.t1 = m.t! + m.k.w / 2; }
    else got.push({ ms: [m], t0: m.t! - m.k.w / 2, t1: m.t! + m.k.w / 2 });
  }
  return got.sort((a, b) => b.t1 - b.t0 - (a.t1 - a.t0));
}

function dress(R: Room, style: Style) {
  const tables = R.all('table').filter((t) => t.k.top !== undefined), ms = machines(R);
  tables.slice(0, 4).forEach((t, i) => {
    if (t.k.w < 1.2) { R.set(t, 'towelStack'); return; }
    const busy = R.pieces.some((p) => p !== t && p.it.y > 0.5 && p.it.y < 1.1 && dist(at(p), at(t)) < t.k.w / 2);
    const s = (i + R.turn) % 2 ? 1 : -1, x = t.k.w * 0.25;
    const fold = (dx: number) => (style === 'works' ? R.set(t, 'towelStack', dx, 0.02, 0.1) : R.rest(t, R.get('laundry'), dx, 0.02, (R.rnd() - 0.5) * 0.3));
    if (style === 'press') { R.set(t, 'iron', s * x, 0.05, 1.2); if (!busy) fold(-s * x); return; }
    if (busy) { R.set(t, 'soapJug', 0.5, -0.15, 0.3); return; }
    fold(s * x);
    if (i === 0) R.set(t, 'soapJug', -s * (t.k.w / 2 - 0.25), -0.18, 0.3);
    else if (R.rnd() < 0.6) R.set(t, 'towelStack', -s * x, 0, 0.2);
  });

  const rs = runs(R);
  let shelves = 0;
  for (const r of rs) {
    if (shelves >= 2 || style === 'coin') break;
    const w = Math.min(r.t1 - r.t0 - 0.1, 2.2);
    if (w < 0.8) continue;
    const y = Math.max(...r.ms.map((m) => m.k.h)) + 0.38;
    if (R.fix(gear('supplies', w), r.ms[0].side, (r.t0 + r.t1) / 2, y)) shelves++;
  }
  const flat = ms.filter((m) => m.k.top !== undefined);
  if (flat.length && !tables.length) R.set(flat[0], 'soapJug', 0.1, -0.1, 0.3);
  if (flat.length > 1 && style !== 'coin') R.set(flat[flat.length - 1], 'towelStack', 0, 0.05, 0.2);

  const anchor = ms[0] ?? tables[0];
  if (!anchor) return;
  const sign = style === 'coin' ? 'coin' : style === 'works' ? 'works' : style === 'press' ? 'press' : 'laundry';
  if (style !== 'home') {
    const t = tables.find((q) => q.side);
    if (!(t && R.fix(notice(sign, 0.5), t.side, t.t! + (t.k.w > 1.5 ? 0.4 : 0), 1.3))) R.wall(notice(sign, 0.5), R.near(anchor), 1.35);
    if ((style === 'shared' && R.area >= 18 && R.purpose.building !== 'greek') || style === 'coin') R.wall(gear('vendor'), R.near(anchor), 0.95);
  }
  if ((style === 'shared' || style === 'home') && R.area >= 10 && !R.has('art')) {
    const k = R.get('art', `hd_art_${['home_cove', 'home_monstera', 'cafe_tulips', 'home_lake_dusk'][R.turn % 4]}`), seat = R.all('bench').find((b) => b.side);
    const small = k && { ...k, w: k.w * 0.8, h: k.h * 0.8 };
    if (small && !(seat && R.fix(small, seat.side, seat.t!, 1.2, seat))) R.wall(small, R.bare(), 1.25);
  }
  if (style === 'works' && !R.has('linen') && R.area >= 14) R.furnish('linen', R.back, 100 + (R.turn % 20));
  if ((style === 'works' || style === 'coin' || R.area >= 40) && R.area >= 16) R.furnish('hamper', R.near(anchor));
  if (style === 'shared' && R.area >= 14 && !R.has('board')) R.wall(notice('laundryBoard', 0.7), R.bare(), 1.2);

  const m = ms[Math.floor(R.rnd() * ms.length)];
  if (m && style !== 'press') for (const s of [1, -1]) {
    const [x, z] = by(m, s * (m.k.w / 2 + 0.3), 0);
    if (R.vacant(x, z, 0.45, 0.45, m.n) && R.drop('bag', x, z, m.n)) break;
  }
}

export function laundryRoom(R: Room, was: Item[]): 'laundry' | 'relaid' | undefined {
  const style = styleOf(R);
  R.adopt(was);
  let how: 'laundry' | 'relaid' = 'laundry';
  const wrong = laundryFault(R);
  if (wrong) {
    if (style === 'press') return undefined;
    if (wrong === 'nowhere to fold') {
      const near = R.near(machines(R)[0]);
      R.tight(() => R.one(R.more('counter'), near)) ?? R.tight(() => R.one(R.more('foldTable'), near));
    }
    if (laundryFault(R)) {
      R.reset();
      if (!relay(R, style, was) || laundryFault(R)) return undefined;
      how = 'relaid';
    }
  }
  dress(R, style);
  return how;
}
