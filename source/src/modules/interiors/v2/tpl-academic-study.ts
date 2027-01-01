import { clamp } from '../geom.ts';
import { SIDES, atop, deskSet, part, sized, tableSet, turn, type Dir, type Fit, type Set } from './tpl-academic-fit.ts';
import { along, blankest, brightest, carrel, decor, desk, duo, facingSet, field, front, groupSet, has, left, lengthwise, line, loungeSet, nook, others, pairSet, pod, readingSet, rows, sofaSet, station, studyDesk, text } from './tpl-academic-groups.ts';

const count = (a: Fit, per: number, lo: number, hi: number) => clamp(Math.round((a.area / per) * a.share), lo, hi);
const middle = (a: Fit, s: Set, gap = 0.6, v = 0.5) => a.near(s, a.W / 2, a.D * v, along(a), gap);

function fallback(a: Fit) {
  if (a.seats >= 2 && a.count('table', 'round_table', 'cafe_table', 'conference_table', 'reading_table', 'desk')) return;
  const d = a.m('smalldesk');
  if (a.near(duo(a), a.W / 2, a.D / 2, along(a), 0.3)) return;
  if (a.wall(deskSet(d, a.m('chair'), a.m('laptop')), SIDES, 0.5, { under: true })) return;
  a.near(deskSet(d, a.m('chair'), a.m('laptop')), a.W / 2, a.D / 2, SIDES, 0.1);
}

const wanted = (a: Fit, per: number) => Math.min(a.r.src.capacity ?? 0, Math.floor(a.r.area / per));

export function study(a: Fit, homely: boolean, bookish = false) {
  const A = a.area, c = a.m('chair');
  front(a);
  const screen = has(a, /tv|display|screen|monitor/) || (!has(a, /whiteboard/) && a.tint % 2 === 0);
  if (bookish) line(a, a.m('books'), 2, [0]);
  else if (A < 11) a.hang(a.m('cork'), [0, 1, 3]);
  else if (screen) a.hang(a.m('display'), [0, 1, 3]) ?? a.hang(a.board('board', 2), [0, 1, 3]);
  else a.hang(a.board('board', Math.min(2.6, a.W - 0.8)), [0, 1, 3]) ?? a.hang(a.m('display'), [0, 1, 3]);
  const want = wanted(a, 3);
  if (A > 42) {
    const n = field(a, (i) => (i % 3 === 2 ? nook(a, 4, i) : groupSet(a, 1 + i * 2)), { most: Math.max(count(a, 16, 2, 12), Math.min(14, Math.ceil(want / 5))), gap: 1.1, edge: 1.0, tight: 0.5 });
    if (n < 2) field(a, (i) => nook(a, 4, i), { most: 4, gap: 1, edge: 0.6, tight: 0.4 });
    if (a.seats < want * 0.8) a.fillIn((i) => (i % 2 ? duo(a, i) : nook(a, 4, i)), Math.ceil((want - a.seats) / 3), 0.8);
    if (!bookish) line(a, studyDesk(a, homely), Math.max(n < 2 ? 8 : 4, Math.min(10, want - a.seats)), [1, 3, 0, 2], { gap: 0.05, each: 4, under: true });
  } else {
    const t = a.m('table'), l = a.m('longtable'), s = a.m('small');
    const tries: Set[] = [];
    if (A > 24 && !homely) tries.push([...tableSet(l, c, { per: 3, ends: true }), ...left(a, l, 0), ...left(a, l, 1, 0.25, -0.2)]);
    tries.push([...tableSet(t, c, { per: t.w > 2.2 ? 3 : 2, ends: t.w < 2.2 }), ...left(a, t, 0), ...left(a, t, 2, 0.25, -0.2)], groupSet(a), nook(a), [...tableSet(s, c, { per: 2 }), ...left(a, s, 0, 0, 0.1)]);
    const fs: Dir[] = a.D > a.W ? [1, 0] : [0, 1];
    if (!tries.some((set) => a.near(set, a.W / 2, a.D / 2 + 0.2, fs, 0.5, 1.6, 0.2)) && a.r.area > 14) tries.slice(1).some((set) => a.near(set, a.W / 2, a.D / 2, fs, 0.4, 4, 0.3));
    if (a.seats && a.seats < want * 0.75 && A > 24) a.fillIn((i) => (i ? duo(a, i) : nook(a, 4, 1)), 2, 0.7);
  }
  fallback(a);
  if (!bookish && ((A > 22 && a.cover < 0.16) || (A > 16 && a.seats < want * 0.7))) line(a, studyDesk(a, homely, 1), clamp(want - a.seats, 2, 5), brightest(a), { gap: 0.05, each: 3, under: true });
  if (bookish) line(a, a.m('books'), clamp(Math.round(A / 3), 3, 16), blankest(a));
  else if (A > 9) line(a, a.m('books'), A > 40 ? 4 : A > 18 ? 2 : 1, blankest(a).filter((s) => s !== 0));
  if ((has(a, /printer/) && a.kit.display !== 'home_tv_wall') || (A > 60 && !homely)) a.wall(a.m('printer'), [2, 1, 3], 0.9, { under: true });
  if (screen && A > 16 && !bookish) a.hang(a.board('board', 2), [1, 3], 0.5);
  if (homely && A > 22) a.wall(pairSet(a), [2, 1, 3], 0.5, { under: true });
  decor(a, a.panels.length ? 0 : A > 14 ? 2 : 1, 1);
  a.hang(a.m('clock'), [2, 1, 3], 0.5);
  a.sit(a.R() < 0.55 ? (a.seats > 4 ? 2 : 1) : 0);
}

export function lounge(a: Fit, homely = false) {
  lengthwise(a);
  const A = a.area, split = a.D * (0.4 + (a.tint % 3) * 0.05), want = wanted(a, 4.5);
  if (Math.min(a.W, a.D) < 5.2 && A >= 34) {
    const long = brightest(a).filter((s) => s % 2), side = long[0], t = a.m('table');
    const bays = Math.max(2, Math.floor(a.D / 4.2));
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) / bays, k = (i + a.tint) % 3;
      const one: Set = [...tableSet(t, a.m('chair'), { per: t.w > 2.2 ? 3 : 2, one: true }), ...left(a, t, i)];
      const got = k === 0 ? a.wall(sofaSet(a), [side], at, { under: true, gap: 0.5 }) : k === 1 ? a.wall(one, [side], at, { under: true, gap: 0.5 }) : a.wall(pairSet(a), [side], at, { under: true, gap: 0.5 });
      if (!got) a.wall(studyDesk(a, homely, i), long, at, { under: true });
    }
    line(a, studyDesk(a, homely), count(a, 14, 2, 8), long, { gap: 0.04, each: 4, under: true });
  } else if (A < 34) {
    a.wall(sofaSet(a), [0, 1, 3, 2], 0.5, { under: true, gap: 0.5 }) ?? a.wall(pairSet(a), SIDES, 0.5, { under: true, gap: 0.4 });
    line(a, a.m('books'), 2, blankest(a));
    (homely ? a.near(groupSet(a), a.W / 2, a.D * 0.7, along(a), 0.5) : null) ?? a.near(nook(a), a.W / 2, a.D * 0.7, [0], 0.6) ?? a.near(duo(a), a.W / 2, a.D * 0.7, along(a), 0.5) ?? middle(a, groupSet(a), 0.5);
  } else {
    const flip = a.tint % 2 === 1, soft: [number, number] = flip ? [a.D - split, a.D - 1] : [1, split], hard: [number, number] = flip ? [1, a.D - split] : [split, a.D - 1];
    a.pad = 0.6;
    field(a, (i) => (i % 3 === 2 ? facingSet(a) : loungeSet(a)), { most: count(a, 50, 1, 10), gap: 1.5, edge: 1.2, v0: soft[0], v1: soft[1] }) || middle(a, loungeSet(a), 0.8, flip ? 0.75 : 0.25);
    field(a, (i) => (i % 3 === 2 ? nook(a, 4, i) : i % 3 === 1 && A > 90 ? readingSet(a) : groupSet(a, i)), { most: count(a, 22, 1, 24), gap: 1.3, edge: 1.3, v0: hard[0], v1: hard[1] }) || middle(a, groupSet(a), 0.7, flip ? 0.25 : 0.75);
    a.pad = 0;
    if (a.seats < want * 0.85) a.fillIn((i) => (i % 3 === 2 ? facingSet(a) : i % 3 ? nook(a, 4, i) : groupSet(a, i)), Math.min(8, Math.ceil((want - a.seats) / 4)), 1.0);
    if (A > 60 && a.tint % 3 !== 1) line(a, a.m('booth'), count(a, 50, 2, 5), blankest(a), { gap: 0.6, each: 3, under: true });
    line(a, has(a, /computer|workstation/) ? station(a) : studyDesk(a, homely), count(a, 25, 2, 8), brightest(a), { gap: 0.04, each: 4, under: true });
    a.wall(pairSet(a), brightest(a), 0.5, { under: true, gap: 0.5 });
  }
  fallback(a);
  line(a, a.m('books'), count(a, 10, 4, 14), blankest(a), { each: 5 });
  line(a, a.m('lowbooks'), count(a, 30, 2, 6), brightest(a), { under: true, each: 3 });
  if (has(a, /printer/) || A > 80) a.wall(a.m('printer'), blankest(a), 0.9, { under: true });
  if (A > 60) a.hang(a.board('board', 2.4), blankest(a), 0.5);
  a.hang(a.m(A > 40 ? 'bulletin' : 'cork'), [2], 0.3);
  decor(a, a.panels.length ? 0 : count(a, 35, 1, 4), count(a, 50, 1, 3));
  a.sit(count(a, 35, 1, 5));
}

export function coffeehouse(a: Fit) {
  lengthwise(a);
  const A = a.area, t = a.m('two'), c = a.m('chair');
  const cup = (i = 0): Set => [...tableSet(t, c, { per: 1 }), ...atop(a.m(i % 3 === 1 ? 'laptop' : 'latte'), t, 0.05, 0)];
  a.pad = 0.4;
  field(a, (i) => (i % 5 === 0 ? groupSet(a, i) : i % 5 === 3 ? loungeSet(a) : cup(i)), { most: count(a, 9, 2, 30), gap: 1.1, edge: 1.2 });
  a.pad = 0;
  a.fillIn(cup, count(a, 30, 1, 8), 0.9);
  fallback(a);
  for (let i = 0; i < count(a, 45, 1, 4); i++) a.wall(i % 2 ? pairSet(a) : sofaSet(a), blankest(a), ((i % 4) + 0.5) / 4, { under: true, gap: 0.6 });
  line(a, a.m('books'), count(a, 60, 1, 3), blankest(a), { each: 2 });
  a.hangRound((i) => a.m((['picture', 'picture2', 'picture3'] as const)[i % 3]), count(a, 25, 2, 8), 3.5);
  decor(a, 0, count(a, 45, 1, 4));
  a.sit(count(a, 30, 1, 6));
}

export function computers(a: Fit, homely: boolean) {
  const A = a.area, t = text(a), unit = station(a);
  const named = `${a.r.src.name ?? ''}`.toLowerCase(), shared = /commons|open|drop.?in|success|business|resource/.test(named) && !/class|teach|instruction/.test(t);
  const open = homely || shared || (!(a.r.src.capacity && a.r.src.capacity >= 12) && ( /business|open|commons|success|center|centre|drop/.test(t) || (!/class|teach|instruction/.test(t) && a.tint % 3 === 0)));
  const cap = a.r.src.capacity || 0, seats = cap ? Math.min(cap, 80) : count(a, 3.6, 2, 60);
  if (!open && A > 25) {
    front(a);
    a.hang(a.board('board', a.W - 1.5), [0, 1, 3]);
    const lead = a.D > 7 && (!cap || A / cap > 3.2);
    if (lead) a.near([part(a.m('teacher'))], a.W * 0.3, 1.4, [0], 0.4, 2);
    const dense = !!cap && A / cap < 4, seat = dense ? deskSet(a.m('rowdesk'), a.m('pupil'), a.m('pc')) : unit;
    a.budget = Math.max(a.budget, seats * 3 + 20);
    rows(a, seat, 1, lead ? 2.6 : 1.5, seats, dense ? 6 : 4, dense ? 1.45 : 1.8, 1.0);
    if (a.seats < seats * 0.6) line(a, seat, seats - a.seats, [1, 3, 0, 2], { gap: 0.05, under: true });
  } else {
    const tight = !!cap && A / cap < 4.5, one = tight ? deskSet(a.m('rowdesk'), a.m('pupil'), a.m('pc')) : unit;
    if (tight) a.budget = Math.max(a.budget, seats * 3 + 20);
    const group = tight ? pod(a, 3, a.m('rowdesk'), a.m('pc')).map((p) => (p.b.seat ? { ...p, b: a.m('pupil') } : p)) : pod(a, A > 70 ? 3 : 2);
    if (A > 30) field(a, () => group, { most: tight ? Math.max(1, Math.round(seats / 7)) : Math.ceil(seats / 4), gap: tight ? 1.1 : 1.3, edge: tight ? 1.6 : 2, tight: tight ? 0.6 : undefined });
    line(a, one, Math.max(2, seats - a.seats), [0, 1, 3, 2], { gap: 0.05, under: true });
    if (!shared) a.hang(a.board('board', 2.4), blankest(a), 0.5);
  }
  if (!open && cap && a.seats < seats * 0.85) line(a, deskSet(a.m('rowdesk'), a.m('pupil'), a.m('pc')), seats - a.seats, [1, 3, 2], { gap: 0.05, under: true });
  if (!a.seats) a.wall(desk(a, true), SIDES, 0.5, { under: true }) ?? middle(a, desk(a, true), 0.2);
  a.wall(a.m('printer'), [2, 1, 3], 0.85, { under: true });
  if (open && A > 60) middle(a, groupSet(a), 1);
  if (A > 70 && !homely) a.wall(a.m('server'), [2, 1, 3], 0.1);
  a.hang(a.m(A > 30 && !homely ? 'bulletin' : 'cork'), [2, 1, 3], 0.6) ?? a.hang(a.m('cork'), [2, 1, 3], 0.6);
  a.hang(a.m('clock'), [0, 1, 3], 0.85);
  a.wall(a.m('bin'), [2, 1, 3], 0.02, { under: true });
  if (!a.kit.picture) a.hangRound((i) => { const b = a.m((['art', 'cork', 'art2', 'art3'] as const)[(i + a.tint) % 4]); return b.h > 1 ? sized(b, b.w * 0.8, b.h * 0.8) : b; }, count(a, 18, 2, 4), 3);
  a.sit(count(a, 25, 1, 5));
}

function range(a: Fit, n: number): Set { const b = a.m('stacks'); return Array.from({ length: n }, (_, i) => part(b, (i - (n - 1) / 2) * (b.w + 0.01))); }

function ranges(a: Fit, v0: number, v1: number, most: number, aisle = 1.25) {
  const b = a.m('stacks'), n0 = a.count('stacks');
  const lay = (f: Dir, k: number, e: number) => () => { a.grid(e, v0, a.W - e, v1, 1.4, aisle, () => range(a, k), { f, most: Math.ceil(most / k), gap: 0.9, nudge: false }); };
  const fit = (span: number) => clamp(Math.floor((span - 2) / b.w), 1, 3);
  const close = (f: Dir) => () => { a.grid(0.8, v0 - 0.3, a.W - 0.8, v1 + 0.3, 1.1, aisle - 0.1, () => range(a, 1), { f, most, gap: 0.85 }); };
  a.best([lay(0, fit(a.W), 1.1), lay(1, fit(v1 - v0 + 2), 1.1), lay(0, 1, 0.9), lay(1, 1, 0.9), close(0), close(1)], () => a.count('stacks') * 10 - a.stood.length);
  return a.count('stacks') - n0;
}

function circulation(a: Fit) {
  const d = a.m('front'), c = a.m('task');
  const set: Set = [part(d), part(c, 0, -d.d / 2 - 0.3, 0, { opt: true }), part(a.m('trolley'), d.w / 2 + 0.7, 0, 0, { opt: true })];
  return a.wall(set, [2, 1, 3, 0], 0.25, { off: 0.6, gap: 0.8, under: true });
}

export function reading(a: Fit, homely: boolean) {
  const A = a.area;
  lengthwise(a);
  if (A < 40) {
    const l = a.m('longtable');
    middle(a, readingSet(a), 0.8) ?? middle(a, [...tableSet(l, a.m('chair'), { per: 3 }), ...atop(a.m('tablelamp'), l)], 0.7) ?? middle(a, groupSet(a, 1), 0.6) ?? middle(a, nook(a), 0.5);
    fallback(a);
    line(a, a.m('books'), 4, blankest(a));
    a.wall(pairSet(a), brightest(a), 0.5, { under: true, gap: 0.5 }) ?? a.wall(a.m('armchair'), brightest(a), 0.2, { under: true, gap: 0.3 });
    line(a, a.m('books'), 12, blankest(a));
    line(a, a.m('lowbooks'), 4, brightest(a), { under: true });
    decor(a, a.panels.length ? 0 : 1, 1);
  } else if (Math.min(a.W, a.D) < 6) {
    const t = a.m('table'), c = a.m('chair'), cap = a.r.src.capacity || count(a, 5, 6, 40);
    a.grid(0.6, 1, a.W - 0.6, a.D - 1, 1.2, 1.2, (i, j) => groupSet(a, i + j), { f: 1, most: Math.ceil(cap / 4), gap: 0.9 }) || a.grid(0.6, 1, a.W - 0.6, a.D - 1, 1.2, 1.2, (i, j) => groupSet(a, i + j), { f: 0, most: Math.ceil(cap / 4), gap: 0.9 });
    if (a.seats < cap * 0.7) a.fillIn((i) => [...tableSet(t, c, { per: 2, one: true }), ...left(a, t, i)], Math.ceil((cap - a.seats) / 2), 0.9, [0, 1, 2, 3]);
    fallback(a);
    if (has(a, /computer/)) line(a, station(a), 2, blankest(a), { gap: 0.05, under: true });
    line(a, a.m('books'), count(a, 5, 6, 30), blankest(a), { gap: 0.03 });
    line(a, a.m('lowbooks'), count(a, 25, 2, 8), brightest(a), { under: true, each: 4 });
    decor(a, a.panels.length ? 0 : 2, 1);
  } else {
    if (!homely && (A > 110 || has(a, /reception|counter/))) circulation(a);
    const shelved = !homely && (A > 160 || has(a, /stack/));
    const cut = shelved ? a.D * 0.62 : a.D - 1.4;
    a.pad = 0.6;
    field(a, (i) => (A > 100 && i % 5 === 4 ? loungeSet(a) : readingSet(a)), { most: count(a, 26, 2, 24), gap: 1.4, edge: 1.5, v0: 1.5, v1: cut }) || middle(a, groupSet(a, 1));
    if (shelved) ranges(a, cut + 0.6, a.D - 1.3, count(a, 30, 2, 20));
    a.pad = 0;
    const want = wanted(a, 4.5);
    if (a.seats < want * 0.8) a.fillIn((i) => (i % 2 ? groupSet(a, 1) : readingSet(a)), Math.min(10, Math.ceil((want - a.seats) / 6)), 1.0);
    fallback(a);
    for (let i = 0; i < count(a, 70, 1, 4); i++) a.wall(pairSet(a), brightest(a), 0.25 + (i % 3) * 0.25, { under: true, gap: 0.6 });
    if (!homely && A > 70) line(a, has(a, /computer/) ? station(a) : carrel(a), count(a, 40, 2, 8), brightest(a), { gap: 0.04, each: 4, under: true });
    if (!homely && A > 80) a.wall(a.m('vitrine'), blankest(a), 0.5, { gap: 0.4 });
    line(a, a.m('books'), count(a, 6, 6, 40), blankest(a), { gap: 0.03 });
    line(a, a.m('lowbooks'), count(a, 30, 2, 10), brightest(a), { under: true, each: 4 });
    a.wall(a.m('trolley'), blankest(a), 0.8, { under: true });
    decor(a, a.panels.length ? 0 : count(a, 60, 1, 4), count(a, 70, 1, 3));
  }
  a.sit(count(a, 40, 1, 6));
}

export function music(a: Fit) {
  lengthwise(a);
  const A = a.area;
  if (A < 40) { reading(a, false); return; }
  if (a.door && a.back(a.door.at)[1] > a.D / 2) a.face(turn(a.rot + 2));
  const listen = deskSet(a.m('desk'), a.m('chair'), a.m('phones'));
  if (!a.count('piano')) a.wall(a.m('piano'), blankest(a), 0.5, { gap: 0.4 });
  const cut = a.D * 0.55;
  a.pad = 0.6;
  field(a, (i) => (i % 3 === 2 ? pod(a, 1, a.m('desk'), a.m('phones')) : readingSet(a)), { most: count(a, 30, 2, 14), gap: 1.3, edge: 1.4, v0: 1.4, v1: cut });
  ranges(a, cut + 0.5, a.D - 1.2, count(a, 14, 3, 30));
  a.pad = 0;
  fallback(a);
  line(a, listen, count(a, 40, 2, 6), brightest(a), { gap: 0.1, each: 3, under: true });
  line(a, a.m('drawers'), count(a, 50, 2, 6), blankest(a), { each: 3, under: true });
  line(a, a.m('books'), count(a, 8, 4, 30), blankest(a), { gap: 0.03 });
  a.sit(count(a, 40, 1, 6));
}

export function stacks(a: Fit) {
  const A = a.area, t = text(a), vault = /archive|vault|collection/.test(t);
  lengthwise(a);
  if (A < 22) {
    ranges(a, 0.9, a.D - 0.9, 2, 1.1);
    line(a, a.m('books'), 12, blankest(a));
    a.wall(a.m('trolley'), SIDES, 0.5, { under: true });
    return;
  }
  const edge = !vault && A > 70 ? clamp(a.D * 0.25, 4.5, 9) : 0;
  const near = a.glazed(0) || (!a.glazed(2) && a.doored(2));
  const v0 = near ? edge + 1.2 : 1.2, v1 = near ? a.D - 1.2 : a.D - edge - 1.2;
  if (/score/.test(t)) line(a, a.m('drawers'), count(a, 20, 2, 6), blankest(a), { under: true });
  if (vault && A > 60) line(a, a.m('drawers'), count(a, 20, 2, 8), blankest(a));
  const n = ranges(a, v0, v1, count(a, 7, 2, 70), vault ? 1.15 : 1.3);
  if (vault && A <= 60) line(a, a.m('drawers'), 2, blankest(a));
  if (edge) {
    const e0 = near ? 1.2 : a.D - edge + 0.4, e1 = near ? edge - 0.4 : a.D - 1.2;
    field(a, (i) => (i % 3 === 2 ? facingSet(a) : readingSet(a)), { most: count(a, 60, 1, 8), gap: 1.4, edge: 1.2, v0: e0, v1: e1 });
    line(a, carrel(a), count(a, 40, 2, 8), brightest(a), { gap: 0.04, each: 4, under: true });
  } else if (!vault && A > 35) a.wall(carrel(a), brightest(a), 0.5, { under: true, gap: 0.5 });
  if (vault && A > 80) middle(a, groupSet(a), 1);
  line(a, a.m('books'), n ? count(a, 15, 2, 16) : 20, blankest(a), { each: 6 });
  for (let i = 0; i < count(a, 80, 1, 3); i++) a.wall(a.m('trolley'), others(turn(a.tint + i)), 0.3 + i * 0.2, { under: true });
  a.sit(edge ? count(a, 100, 1, 3) : 0);
}

export function throughout(a: Fit, lay: (a: Fit) => void, rim = 0, pics = true) {
  if (has(a, /fireplace/) && a.r.kind !== 'computer_lab') {
    const h = a.m('hearth'), m = a.m('armchair');
    a.wall([part(h), part(m, 1.3, 1.5, 3, { opt: true }), part(m, -1.3, 1.5, 1, { opt: true })], blankest(a), 0.5, { gap: 0.5 }) ?? a.wall(h, blankest(a), 0.5);
  }
  if ((has(a, /kitchenette/) || /kitchenette/.test(text(a))) && !a.count('kitchen_counter')) a.wall(a.m('kitchenette'), blankest(a), 0.8, { gap: 0.2 });
  if (has(a, /piano/) && a.r.kind !== 'computer_lab') a.wall(a.m('piano'), blankest(a), 0.5, { gap: 0.4 });
  lay(a);
  const main = a.box, rot = a.rot;
  for (const q of a.annexes(14)) { a.within(q); lay(a); }
  a.box = main; a.face(rot);
  if (rim) a.perimeter(a.m('books'), rim);
  if (pics && a.r.area > 30) {
    const fresh = (['art', 'art2', 'art3'] as const).map((k) => a.m(k)).filter((b) => !a.items.some((i) => i.src === b.src));
    if (fresh.length) a.hangRound((i) => fresh[(i + a.tint) % fresh.length], Math.min(fresh.length, clamp(Math.round(a.r.area / 35), 1, 3)), 4);
  }
}
