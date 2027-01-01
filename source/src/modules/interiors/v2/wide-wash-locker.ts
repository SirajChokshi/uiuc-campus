import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { cap, dist, on, type Piece, type Row, type Score } from './tpl-home-fit.ts';
import type { Kit } from './tpl-home-stock.ts';
import { gear, notice } from './wide-wash-gear.ts';
import { at, type Room } from './wide-wash-room.ts';

type Who = 'team' | 'gym' | 'crew' | 'care' | 'staff';

function whoChanges(R: Room): Who {
  const b = R.purpose.building, t = R.text, name = `${R.f.b.name ?? ''} ${R.purpose.tenant?.name ?? ''}`.toLowerCase();
  const sport = /^(gym|arena|stadium)$/.test(b) || /fitness|gym|martial|climbing/.test(R.purpose.trade ?? '') || /gym|fitness|athletic|pool|natatorium/.test(t);
  if (/crew|turnout|fire|police/.test(t) || b === 'police' || b === 'fire_station') return 'crew';
  if (sport && /team|athlet|football|basketball|baseball|softball|tennis|golf|soccer|hockey|volleyball|stadium|arena/.test(`${t} ${name}`)) return 'team';
  if (/staff|employee|carrier/.test(t)) return /hospital|clinic|veterin/.test(b) ? 'care' : 'staff';
  if (sport || ((/\b(wo)?men'?s?\b|boys|girls/.test(t) || /^(community|apartments|hotel|school|dorm|union)$/.test(b)) && !/hospital|clinic|veterin|workshop|research|barn|warehouse/.test(b))) return 'gym';
  return /hospital|clinic|veterin/.test(b) ? 'care' : 'staff';
}

export function lockerFault(R: Room): string | undefined {
  const locks = R.all('lockers'), seats = R.all('bench');
  if (/shower/.test(R.text) && !/locker/.test(R.text)) return R.has('shower') ? undefined : 'no shower';
  if (!locks.length) return 'no lockers';
  if (R.area >= 12 && !seats.length) return 'no bench';
  if (seats.some((b) => !locks.some((l) => dist(at(l), at(b)) < 2.6))) return 'bench adrift from the lockers';
  if (R.area >= 60 && R.short >= 7 && !locks.some((l) => !l.side)) return 'empty middle';
  return undefined;
}

function benchBefore(R: Room, row: Row, bench: Kit, most: number): number {
  const W = row.t1 - row.t0, deep = Math.max(...row.pieces.map((p) => p.k.d));
  const n = Math.min(most, cap(W / 4, 1, 3));
  let got = 0;
  for (let i = 0; i < n; i++) for (const gap of [0.85, 1.1]) {
    const [x, z] = on(row.side, row.t0 + ((i + 0.5) * W) / n, deep + gap + bench.d / 2);
    if (R.group(bench, x, z, row.side.n, [], 0.55)) { got++; break; }
  }
  return got;
}

function island(R: Room, lock: Kit, bench: Kit, x: number, z: number, n: XZ, two: boolean): Piece[] | null {
  const offs = two ? [0, lock.w] : [0], more: [Kit, number, number, number][] = [];
  for (const a of offs) { if (a) more.push([lock, a, 0, 0]); more.push([lock, a, -lock.d, 2]); }
  const c = two ? lock.w / 2 : 0;
  more.push([bench, c, lock.d / 2 + 0.8 + bench.d / 2, 0], [bench, c, -lock.d * 1.5 - 0.8 - bench.d / 2, 2]);
  return R.group(lock, x, z, n, more, 1.0);
}

function washEnd(R: Room, who: Who): Row | undefined {
  const far: Score = (s, t) => -dist(on(s, t), R.entry) - Math.min(s.len, 8) * 0.3 + (s.entry ? 6 : 0);
  const sh = R.get('shower'), st = R.get('stall');
  const wet = sh && R.bank(sh, cap(R.area / 40, 2, 4), R.tucked(sh.w * 2, far, 0.5), { front: 1.1, gap: 0.03 });
  const by0 = wet ? R.near(wet) : far;
  const stalls = st && R.area >= 70 && R.bank(st, cap(R.area / 80, 1, 2), by0, { front: 1 });
  const anchor = stalls ?? wet;
  const long = R.area >= 100 ? R.get('vanity') : null;
  const sink = (long && R.bank(long, 1, anchor ? R.near(anchor) : far)) || R.bank(R.get('basin'), 2, anchor ? R.near(anchor) : far);
  for (const p of sink?.pieces ?? []) if (p.k.h < 1.3) for (let i = 0; i < p.k.n; i++) R.fix(R.get('mirror'), p.side, p.t! + ((i + 0.5) / p.k.n - 0.5) * p.k.w, 1.08, p);
  if (wet) {
    R.wall(gear('hooks', 1.4), R.near(wet), 1.0);
    R.furnish('hamper', R.near(wet));
    if (who === 'gym' || who === 'team') R.furnish('linen', sink ? R.near(sink) : R.near(wet));
  }
  return sink ?? wet ?? undefined;
}

function relay(R: Room, who: Who, had: number): boolean {
  const lock = R.get('lockers'), bench = R.get('bench');
  if (!lock || !bench) return false;
  const A = R.area, wet = (who === 'team' || who === 'gym') ? A >= 30 : who === 'crew' ? A >= 50 && (R.purpose.building === 'fire_station' || /crew/.test(R.text)) : who === 'care' && A >= 80;
  const wash = wet ? washEnd(R, who) : undefined;
  let left = cap(Math.max(had, A / 12), 1, 18);
  if (wash) left = Math.max(3, Math.round(left * 0.8));

  if (/break/.test(R.text)) for (let i = 0; i < cap(A / 60, 1, 2); i++) if (!R.place(R.spots((p) => Math.abs(dist(p, R.entry) - 5), 0.6, 2), (x, z) => R.dining(R.get('longTable'), R.get('chair', 'acad_chair_student'), x, z, R.across, 0.9))) break;

  let isles = 0;
  if (A >= 60 && R.short >= 7) {
    const two = A >= 130 && R.long >= 13, spots = R.spots((p) => dist(p, R.mid) - (wash ? dist(p, at(wash.pieces[0])) * 0.4 : 0), 0.6, 3.2);
    for (; isles < cap(A / 120, 1, 2); isles++) {
      const g = (two && R.place(spots, (x, z) => island(R, lock, bench, x, z, R.across, true))) || R.place(spots, (x, z) => island(R, lock, bench, x, z, R.across, false));
      if (!g) break;
      left -= g.filter((p) => p.k.name === 'lockers').length;
    }
  }

  const rows: Row[] = [];
  const wall: Score = (s, t) => -Math.min(s.len, 10) * 0.5 + (s.entry ? 3 : 0) + Math.min(t, s.len - t) * 0.1;
  left = Math.max(left, isles ? 4 : 1);
  while (left > 0 && rows.length < 6) {
    const row = R.bank(lock, Math.min(left, 5), wall, { front: 0.8, least: rows.length ? Math.min(left, 2) : 1 }) ?? (rows.length ? null : R.tight(() => R.bank(lock, 1, wall)));
    if (!row) break;
    rows.push(row); left -= row.pieces.length;
  }
  if (!rows.length && !isles) return false;
  let sat = isles;
  for (const r of rows) if (sat < 6) sat += benchBefore(R, r, bench, 2);
  if (!sat) R.eased(0.6, () => R.one(bench, R.near(rows[0])) ?? R.one({ ...bench, w: 1.2 }, R.near(rows[0])));

  if (!wash && A >= 20 && (who === 'care' || who === 'crew' || who === 'gym')) {
    const s = R.one(R.get('basin'), R.handy);
    if (s) { R.fix(R.get('mirror'), s.side, s.t!, 1.08, s); R.beside(s, gear('soap'), 0.1, 1.12); R.beside(s, gear('towels'), 0.15, 1.05); }
  }
  if (who === 'crew' && !wash) R.one(R.get('cupboard'), R.handy);
  if (who === 'care' || (who === 'crew' && !wash)) R.furnish('linen', R.back, 100 + (R.turn % 20));
  R.one(R.get('bin'), wash ? R.near(wash) : R.handy);
  return true;
}

function dress(R: Room, who: Who) {
  const sport = who === 'gym' || who === 'team';
  const seats = R.all('bench');
  seats.forEach((b, i) => {
    if ((i + R.turn) % 2 && seats.length > 2) return;
    if (i > 8) return;
    const s = (i % 2 ? 1 : -1) * 0.4;
    R.set(b, 'duffel', s, 0, (R.rnd() - 0.5) * 0.3);
    if (sport) R.set(b, i % 3 ? 'towelStack' : 'flask', -s, 0, 0.2);
  });
  const near: Score = (s, t) => Math.abs(dist(on(s, t), R.entry) - 3);
  if (sport) R.wall(notice('locker', 0.5), near, 1.25) ?? R.wall(notice('locker', 0.45), R.bare(), 1.3);
  else R.wall(notice(who === 'crew' ? 'crew' : 'staffLocker', 0.8), near, 1.2) ?? R.wall(notice(who === 'crew' ? 'crew' : 'staffLocker', 0.7), R.bare(), 1.2);
  if (who === 'team') R.wall(notice('team', 0.6), R.bare(), Math.min(2.15, R.r.h - 0.75));
}

export function lockerRoom(R: Room, was: Item[]): 'locker' | undefined {
  const who = whoChanges(R);
  R.adopt(was);
  const had = R.count('lockers');
  R.reset();
  if (!relay(R, who, had)) return undefined;
  const wrong = lockerFault(R);
  if (wrong && wrong !== 'empty middle') return undefined;
  dress(R, who);
  return 'locker';
}
