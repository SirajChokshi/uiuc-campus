import type { XZ } from '../../../core/data.ts';
import { at, bare, by, curtains, daylit, facing, Gallery, lights, patch, sized } from './tpl-home-dress.ts';
import { along, cap, dist, Fit, on, out, type Piece, type Row, type Score, type Side } from './tpl-home-fit.ts';
import type { Occupant } from './tpl-home-household.ts';
import type { Patch } from './tpl-home-shell.ts';
import type { Kit, KitName } from './tpl-home-stock.ts';

export interface Sleep {
  hotel: boolean;
  shared: boolean;
  main: boolean;
  art: string[];
  turn: number;
  lean: boolean;
  dado?: number;
  small?: boolean;
  who?: Occupant;
}

function anchor(F: Fit, bed: Kit, width: number, lean = 0): Score {
  const fav = lean && F.sides.length > 1 ? F.sides[lean % Math.min(3, F.sides.length)] : undefined;
  return (s, t) => {
    const p = on(s, t), glass = s.glass.some(([a, b]) => t + width / 2 > a - 0.3 && t - width / 2 < b + 0.3);
    const deep = F.depth(s, t);
    if (deep < bed.d + 0.4) return Infinity;
    return (fav && s !== fav ? 1.5 : 0) + (glass ? 4 : 0) + (s.entry ? 2 : 0) + Math.abs(t - s.len / 2) * 0.5 - Math.min(dist(p, F.entry), 5) * 0.4 + (deep < bed.d + 1.2 ? 1.5 : 0) - Math.min(s.len, 5) * 0.2;
  };
}

function bedGroup(F: Fit, bed: Kit, ns: Kit | null, centred: boolean, lean = 0): Row | null {
  const tries: (Kit | null)[][] = ns ? (centred ? [[ns, bed, ns], [ns, bed], [bed, ns], [bed]] : [[ns, bed], [bed, ns], [bed]]) : [[bed]];
  for (const list of tries) {
    const w = Fit.width(list.filter((k): k is Kit => !!k), 0.05), base = anchor(F, bed, w, lean);
    const row = F.row(list, centred && list.length === 3 ? base : F.tucked(w, base, 1.2), { gap: 0.05 });
    if (row) return row;
  }
  return null;
}

function crowds(F: Fit, x: number, z: number, n: XZ, w: number, d: number, gap: number) {
  const ex = (Math.abs(n[1]) * w + Math.abs(n[0]) * d) / 2, ez = (Math.abs(n[0]) * w + Math.abs(n[1]) * d) / 2;
  return F.r.windows.some((q) => {
    const hx = (Math.abs(q.n[1]) * q.w) / 2, hz = (Math.abs(q.n[0]) * q.w) / 2;
    return Math.hypot(Math.max(0, Math.abs(q.at[0] - x) - ex - hx), Math.max(0, Math.abs(q.at[1] - z) - ez - hz)) < gap;
  });
}
function offGlass<T>(F: Fit, gap: number, fn: () => T): T {
  F.bar = (ks: Kit[], s: Side, t0: number, between: number) => {
    let t = t0;
    for (const k of ks) {
      if (/bed/.test(k.kind) && crowds(F, ...on(s, t + k.w / 2, k.d / 2 + 0.02), s.n, k.w, k.d, gap)) return true;
      t += k.w + k.side * 2 + between;
    }
    return false;
  };
  try { return fn(); } finally { F.bar = undefined; }
}

function lengthwise(F: Fit, bed: Kit, gap = 0): Piece | null {
  const span = { ...bed, w: bed.d, d: bed.w };
  const g = F.slot(span, F.tucked(bed.d, F.back, 1), (x, z, n) => (gap && crowds(F, x, z, n, bed.d, bed.w, gap) ? null : F.group(bed, x, z, [-n[1], n[0]], [], 0, 0, true)));
  return g?.[0] ?? null;
}

function desk(F: Fit, score: Score, lean: boolean, thing: KitName = 'laptop', wide = false): Piece | null {
  const d = (wide && F.k('bigDesk')) || F.k('desk'), c = F.k('deskChair');
  if (!d || !c) return null;
  const off = d.d / 2 + c.d / 2 - 0.1;
  const room: Score = (s, t) => (F.vacant(...on(s, t, d.d / 2 + 0.02 + off), c.w + 0.02, c.d + 0.04, s.n) ? score(s, t) : Infinity);
  const p = F.one(d, room, { front: 0.8 }) ?? F.eased(0.7, () => F.one(d, room, { front: 0.8 }));
  if (!p) return null;
  F.stand(c, ...by(p, 0, off), [-p.n[0], -p.n[1]], { ignore: p });
  F.atop(p, F.k(thing), -0.12, thing === 'computer' ? 0.05 : 0.12);
  if (!lean) F.atop(p, F.k('deskLamp'), d.w / 2 - 0.15);
  return p;
}

function rugUnder(F: Fit, bed: Piece, scale = 1.15) {
  const k = F.k('rug');
  if (!k) return;
  for (const s of [scale, 1, 0.8]) if (F.lay(sized(k, s, 1, s), ...by(bed, 0, bed.k.d / 2 - 0.25), bed.n)) return;
}

function sitting(F: Fit, from: XZ, G: Gallery, big: boolean): boolean {
  const low = F.k('lowTable'), arm = F.k('armchair'), sofa = F.k(big ? 'sofa' : 'loveseat');
  if (!low || !arm || !sofa) return false;
  const score: Score = (s, t) => { const d = dist(on(s, t), from); return d < 3.6 ? Infinity : Math.abs(d - 5.5) + Math.abs(t - s.len / 2) * 0.3; };
  const gap = sofa.d / 2 + 0.45 + low.d / 2, wing = low.w / 2 + 0.35 + arm.d / 2;
  const base: [Kit, number, number, number][] = [[low, 0, gap, 0]], one: [Kit, number, number, number][] = [...base, [arm, wing, gap + 0.1, 3]], two: [Kit, number, number, number][] = [...one, [arm, -wing, gap + 0.1, 1]];
  let g: Piece[] | null = null, seat: Piece | null = null;
  for (const more of big ? [two, one, base] : [one, base]) {
    g = F.slot(sofa, (s, t) => Math.min(score(s, t), 1e6), (x, z, n) => (dist([x, z], from) < 3.6 ? null : F.group(sofa, x, z, n, more, 0, 0, true)));
    if (g) break;
  }
  if (g) {
    seat = g[0];
    seat.side = F.sides.find((s) => s.n[0] * seat!.n[0] + s.n[1] * seat!.n[1] > 0.99 && Math.abs(out(s, at(seat!)) - sofa.d / 2) < 0.2 && along(s, at(seat!)) > 0 && along(s, at(seat!)) < s.len);
    if (seat.side) seat.t = along(seat.side, at(seat));
  } else {
    const spots = F.spots((p) => (dist(p, from) < 3.4 ? Infinity : Math.abs(dist(p, from) - 4.2) + dist(p, F.mid) * 0.5));
    g = F.place(spots, (x, z) => F.group(sofa, x, z, F.across, one, 0.4) ?? F.group(sofa, x, z, [F.across[1], F.across[0]], base, 0.4));
    if (!g) return false;
    seat = g[0];
  }
  const t = g[1];
  F.atop(t, F.k('reading'));
  const rug = F.k('rug');
  if (rug) F.lay(sized(rug, 1.2, 1, 1.2), t.it.x, t.it.z, seat.n) ?? F.lay(rug, t.it.x, t.it.z, seat.n);
  F.one(F.k('floorLamp'), F.near(seat));
  G.over(seat, 1.2);
  return true;
}

function nursery(F: Fit, o: Sleep, G: Gallery): { feature?: Patch } | null {
  const crib = F.k('crib');
  if (!crib) return null;
  const c = F.tight(() => F.one(crib, anchor(F, crib, crib.w)));
  if (!c) return null;
  const across = facing(c), opposite: Score = (s, t) => Math.min(across(s, t), 5 + (s === c.side ? 4 : 0));
  const chest = F.one(F.k('dresser'), opposite);
  F.atop(chest, F.k('lamp'), 0.15, 0.05);
  const arm = F.k(o.turn % 2 ? 'armchair' : 'rocker');
  const a = arm && F.one(arm, F.tucked(arm.w, (s, t) => daylit(s, t) * 0.5 + (s === c.side ? 2 : 0) + (s.entry ? 1.5 : 0), 1));
  if (a) F.one(F.k('floorLamp'), F.near(a));
  const toys = F.one(F.k('toys'), F.near(c));
  if (F.area >= 16) { F.one(F.k('closet'), F.handy); F.one(F.k('bookcase'), bare(F)); }
  if (F.area >= 20) { F.one(F.k('loveseat'), bare(F)); F.one(F.k('toys'), bare(F)); }
  const rug = F.k('rug');
  if (rug) F.lay(rug, F.mid[0], F.mid[1], c.n) ?? F.lay(sized(rug, 0.75, 1, 0.75), F.mid[0], F.mid[1], c.n);
  G.over(c, 0.8, 0.45);
  curtains(F);
  if (toys?.side && !F.mount(F.k('wallShelf'), toys.side, toys.t!, Math.max(G.low, 1.2))) G.over(toys, 0.7, 0.4);
  F.one(F.k('basket'), F.near(chest ?? c));
  const ceil = F.k('ceilingLight');
  lights(F, ceil && sized(ceil, 1.5), 4.5, 3);
  return c.side ? { feature: patch(c.side, 0, c.side.len) } : {};
}

function quarters(F: Fit, G: Gallery): { feature?: Patch } | null {
  const bed = F.k('twin'), ns = F.k('nightstand');
  if (!bed || !ns) return null;
  const beds: Piece[] = [], want = cap(F.area / 8, 2, 8);
  const wall: Score = (s, t) => (s.entry ? 3 : 0) + (s.glass.length ? 3 : 0) - Math.min(s.len, 8) * 0.4 - Math.min(dist(on(s, t), F.entry), 6) * 0.3;
  while (beds.length < want) {
    const n = Math.min(want - beds.length, 3);
    let row: Row | null = null;
    for (let k = n; k >= 1 && !row; k--) row = F.row(Array.from({ length: k }, () => [bed, ns]).flat(), beds.length ? F.near(beds[beds.length - 1]) : wall, { gap: 0.1 });
    if (!row) break;
    for (const p of row.pieces) if (p.k.kind === 'nightstand') F.atop(p, F.k('lamp'), 0, 0.05); else beds.push(p);
  }
  if (!beds.length) return null;
  const lock = F.k('lockers');
  if (!F.bank(lock, cap(beds.length / 4, 1, 2), F.handy)) F.bank(F.k('wardrobe'), Math.min(beds.length, 3), F.handy);
  if (F.area >= 24) desk(F, daylit, true, 'papers');
  F.hang(F.k('clock'), F.handy, 2);
  F.hang(F.k('cork'), F.handy, 1.3);
  G.hang(bare(F));
  F.one(F.k('homeBin'), F.handy);
  const head = beds[0].side;
  return head ? { feature: patch(head, 0, head.len) } : {};
}

export function bedroom(F: Fit, o: Sleep): { feature?: Patch } | null {
  const queen = F.k('queen'), full = F.k('full') ?? queen, ns = F.k('nightstand');
  if (!full) return null;
  const G = new Gallery(F, o.art, o.turn);
  G.repeats = true;
  if (o.dado) G.low = o.dado + 0.12;
  const who = o.hotel ? undefined : o.who;
  if (who === 'baby' || who === 'crew') {
    const got = who === 'baby' ? nursery(F, o, G) : quarters(F, G);
    if (got) return got;
    F.reset();
  }
  const young = who === 'child' || who === 'teen', studious = who === 'student' || who === 'gamer', settled = who === 'parents' || who === 'couple' || who === 'elder';
  const beds: Piece[] = [], stands: Piece[] = [];
  const take = (row: Row | null) => { for (const p of row?.pieces ?? []) (p.k.kind === 'nightstand' ? stands : beds).push(p); return !!row; };

  const bunk = F.k('bunk');
  const big = !!queen && !o.small && F.area >= (o.main || o.hotel ? 12 : 16) && F.short >= 3.2 && !o.shared && !young && !(studious && F.area < 18);
  const lean = who ? o.turn + 1 : 0, cornered = (studious || young) && (o.turn >> 2) % 2 === 0;
  const arrange = (gap: number) => {
    if (who === 'child' && bunk && F.area >= 11 && o.turn % 2 === 0) {
      const list = ns ? [bunk, ns] : [bunk];
      take(F.row(list, F.tucked(Fit.width(list, 0.05), anchor(F, bunk, bunk.w), 1.2), { gap: 0.05 }));
    }
    if (!beds.length && ns && ((o.hotel && F.area >= 24 && o.turn % 2 === 0) || (o.shared && F.area >= 17))) {
      const pair = o.hotel && queen && F.area >= 30 ? queen : full, list = o.hotel ? [ns, pair, ns, pair, ns] : [full, ns, full], w = Fit.width(list, 0.05);
      take(F.row(list, anchor(F, pair, w), { gap: 0.05 }));
    }
    if (!beds.length && big) take(bedGroup(F, queen!, ns, !cornered, lean));
    if (!beds.length) take(F.tight(() => bedGroup(F, full, ns, F.area >= 14 && !cornered, lean)));
    if (!beds.length) {
      const p = lengthwise(F, full, gap) ?? (gap ? null : lengthwise(F, sized(full, 0.85, 1, 0.95)));
      if (p) beds.push(p);
    }
  };
  if (F.r.windows.length) for (const gap of [0.7, 0.45]) if (!beds.length) offGlass(F, gap, () => arrange(gap));
  if (!beds.length) arrange(0);
  if (!beds.length) return null;
  const bed = beds[0], head = beds[0].side;
  const midT = head ? beds.reduce((s, b) => s + b.t!, 0) / beds.length : 0;
  const span = head ? beds[beds.length - 1].t! - bed.t! + bed.k.w : bed.k.w;
  const centre: Piece = head ? { ...bed, t: midT, k: { ...bed.k, w: span }, it: { ...bed.it, x: on(head, midT, bed.k.d / 2)[0], z: on(head, midT, bed.k.d / 2)[1] } } : bed;

  const lamp = F.k('lamp');
  for (const s of stands) F.atop(s, lamp, 0, 0.05);
  if (F.area >= 11 && !o.hotel) rugUnder(F, centre, beds.length > 1 ? 1.4 : 1.15);

  const across = facing(centre);
  const opposite: Score = (s, t) => { const v = across(s, t); return v < Infinity ? v : 6 + (s === head ? 4 : 0) + Math.abs(t - s.len / 2) * 0.3; };
  const study: Score = (s, t) => daylit(s, t) * (lean && (o.turn >> 3) % 3 === 0 ? -0.3 : 0.6) + (s === head && Math.abs(t - midT) < span / 2 + 1.4 ? 3 : 0) + (s.entry ? 1 : 0);

  const fb = settled && bed.k.name === 'queen' && F.area >= 16 ? F.k('footBench') : null;
  if (fb && head) {
    const b = sized(fb, 0.75, 1, 1);
    F.stand(b, ...by(bed, 0, bed.k.d / 2 + b.d / 2 + 0.05), bed.n, { front: 0.6, ignore: bed });
  }

  let store: Piece | null = null;
  if (o.hotel) {
    store = F.tight(() => F.one(F.k('console'), opposite));
    if (store) F.atop(store, F.k('tv'));
    else F.hang(F.k('wallTv'), opposite);
    desk(F, study, false);
    F.one(F.k('wardrobe'), F.handy);
  } else {
    const closet = F.k('closet'), robe = F.k('wardrobe');
    const keep: Score = (s, t) => (s === head ? 3 : 0) + Math.abs(dist(on(s, t), F.entry) - 2.5) * 0.5;
    const small = F.area < 14;
    const dresser = () => (store = F.eased(small ? 0.6 : 1, () => F.one(F.k('dresser'), opposite)) ?? F.tight(() => F.one(F.k('dresser'), opposite)));
    const clothes = () => F.eased(small ? 0.6 : 1, () => (o.turn % 2 || small ? F.one(closet, keep) ?? F.one(robe, keep) : F.one(robe, keep) ?? F.one(closet, keep)));
    if (settled && F.area >= 12) {
      if (who !== 'elder' && F.area >= 15 && o.turn % 2 === 0) { store = F.one(F.k('console'), opposite); F.atop(store, F.k('tv')); }
      else dresser();
      clothes();
      if (F.area >= 22) { F.one(F.k('bookcase'), opposite); if (F.count('console')) dresser(); }
      if (!store) dresser();
    } else if (who === 'child') {
      const toys = F.one(F.k('toys'), opposite) ?? F.tight(() => F.one(F.k('toys'), opposite));
      if (toys) F.atop(toys, F.k('boardGames'), 0.3, 0.03);
      desk(F, study, o.lean, 'textbook');
      dresser();
      if (F.area >= 14) clothes();
    } else if (who === 'guest') {
      desk(F, study, o.lean, 'computer', F.area >= 13) ?? desk(F, study, o.lean, 'computer');
      F.bank(F.k('bookcase'), F.area >= 14 ? 2 : 1, opposite, { gap: 0.02 });
      if (F.area >= 14) clothes();
    } else if (studious || who === 'teen') {
      desk(F, study, o.lean, who === 'student' ? (o.turn % 3 ? 'laptop' : 'headphones') : 'computer');
      dresser(); clothes();
      if (who === 'gamer' && F.area >= 13) F.atop(F.one(F.k('console'), opposite), F.k('tv'));
    } else if (o.main && F.area >= 14 && !o.shared) { dresser(); clothes(); desk(F, study, o.lean); }
    else { desk(F, study, o.lean); dresser(); clothes(); }
    if (store && !o.lean) F.atop(store, F.k((['potPlant', 'books', 'lamp'] as KitName[])[o.turn % 3]), 0.1, 0.05);
  }

  let sat = false;
  if (F.area >= (settled ? 24 : 26) && !young) sat = sitting(F, at(centre), G, F.area >= 45) || (F.area >= 45 && sitting(F, at(centre), G, false));
  if (!sat && (studious || who === 'guest') && F.area >= 17 && o.turn % 2 === 1) sat = !!F.one(F.k('futon'), (s, t) => (s === head ? 4 : 0) + Math.abs(t - s.len / 2) * 0.3);
  if (!sat && F.area >= (young || settled ? 11 : 13)) {
    const arm = F.k(young || who === 'gamer' ? 'beanBag' : who === 'elder' && o.turn % 2 ? 'rocker' : 'armchair');
    const a = arm && F.one(arm, F.tucked(arm.w, (s, t) => daylit(s, t) * 0.5 + (s === head ? 2 : 0) + (s.entry ? 1.5 : 0), 0.8));
    if (a && !o.lean && !young) F.one(F.k('floorLamp'), F.near(a));
    if (a && who === 'elder') F.atop(F.one(F.k('nightstand'), F.near(a)), F.k('books'), 0, 0.05);
  }
  if (!o.hotel && F.area >= 15 && !F.count('bookcase') && who !== 'child') F.one(F.k('bookcase'), F.tucked(0.8, (s, t) => (s === head ? 2 : 0) + Math.abs(dist(on(s, t), at(centre)) - 4) * 0.3, 0.8));
  if (o.shared && F.area >= 17) { desk(F, study, true); F.one(F.k('dresser'), opposite); }
  if (F.area >= 45) {
    F.one(F.k('dresser'), bare(F));
    if (!F.count('console')) { const c = F.one(F.k('console'), bare(F)); F.atop(c, F.k('tv')); }
  }

  const fairy = head && (who === 'student' || who === 'teen') ? F.k('fairy') : null;
  if (head) {
    if (fairy) F.mount(fairy, head, Math.min(Math.max(midT, fairy.w / 2 + 0.05), head.len - fairy.w / 2 - 0.05), Math.min(2.25, F.r.h - fairy.h - 0.1));
    if (beds.length > 1) for (const b of beds) G.over(b, 1.1, 0.15);
    else if (bed.k.name !== 'bunk' && !G.over(bed, fairy ? 0.9 : 1.2)) G.over(bed, 0.9);
    G.kept = head;
  }
  curtains(F);
  const dr = store as Piece | null;
  if (!o.hotel && dr && dr.side !== head && !G.over(dr, 0.7, 0.35)) F.mount(F.k('homeMirror'), dr.side!, dr.t!, 1.5);
  const dk = F.pieces.find((p) => p.k.name === 'desk');
  if (dk?.side && (studious || young)) {
    const k = F.k(who === 'child' ? 'wallShelf' : 'cork'), y = Math.max(G.low, 1.35);
    if (dk.side === head || !F.mount(k, dk.side, dk.t!, y)) F.hang(k, F.near(dk), y);
  }
  else if (dk && !o.hotel) G.over(dk, 0.75, 0.6);
  if ((F.area >= 14 && !o.lean) || !F.items.some((i) => i.kind === 'art')) G.hang(bare(F));
  if (F.area >= 30) G.hang(bare(F), 1.1);
  if (!F.items.some((i) => i.kind === 'art')) { G.kept = undefined; G.hang((q, t) => Math.abs(t - q.len / 2), 0.6); }

  if (!o.lean) {
    if (F.area >= 12 && who !== 'child') { const pl = F.k('plant'); if (pl) F.one(pl, F.tucked(pl.w, daylit, 1.5)); }
    if (dk && (studious || young)) F.one(F.k('backpack'), F.near(dk));
    if (!o.hotel && dr) F.one(F.k(o.turn % 2 ? 'basket' : 'shoes'), F.near(dr));
    if (o.hotel) { const d = F.pieces.find((p) => p.k.name === 'desk'); if (d) F.one(F.k('wastebasket'), F.near(d)); }
  }
  const ceil = F.k('ceilingLight');
  lights(F, ceil && sized(ceil, 1.5), 4.5, 4);

  return head ? { feature: patch(head, 0, head.len) } : {};
}
