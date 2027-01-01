import { clamp } from '../geom.ts';
import { SIDES, atop, deskSet, part, raised, roundSet, sized, smaller, tableSet, turn, type Bit, type Dir, type Fit, type Set } from './tpl-academic-fit.ts';
import { along, blankest, brightest, desk, field, front, has, lengthwise, line, order, rows, text } from './tpl-academic-groups.ts';
import type { Slot } from './tpl-academic-stock.ts';

const count = (a: Fit, per: number, lo: number, hi: number) => clamp(Math.round(a.area / per), lo, hi);

function stageWall(a: Fit) {
  const sc = a.m('screen'), sw = clamp(a.W * 0.38, 2.2, 5.5), y = Math.max(1.0, a.dado + 0.1), sh = Math.min((sw * sc.h) / sc.w, a.r.h - y - 0.25), w = (sh * sc.w) / sc.h;
  const hung = sh >= 1.3 ? a.hang(raised(sized(sc, w, sh), y), [0], 0.5) ?? a.hang(raised(sized(sc, w * 0.8, sh * 0.8), y), [0], 0.5) : null;
  const side = (a.W - w) / 2 - 0.8;
  if (!hung) { a.hang(a.board('board', Math.min(3.7, a.W - 1.5)), [0, 1, 3], 0.5) ?? a.hang(a.m('display'), [0, 1, 3], 0.5); return; }
  if (side >= 1.8) a.hang(a.board('board', Math.min(side, 3.7)), [0], 0.15);
  else a.hang(a.board('board', 2.6), [1, 3, 0], 0.2);
}

function horseshoe(t: Bit, arm: number, foot: number, c: Bit): Set {
  const s: Set = [], W = foot * t.w + 2 * t.d, D = arm * t.w + t.d, off = t.d / 2 + c.d / 2 - 0.04, zb = D / 2 - t.d / 2;
  for (let i = 0; i < foot; i++) {
    const x = (i - (foot - 1) / 2) * t.w;
    s.push(part(t, x, zb));
    for (const k of [-0.25, 0.25]) s.push(part(c, x + k * t.w, zb + off, 2, { opt: true }));
  }
  for (const sg of [-1, 1]) for (let i = 0; i < arm; i++) {
    const x = sg * (W / 2 - t.d / 2), z = -D / 2 + (i + 0.5) * t.w;
    s.push(part(t, x, z, 1));
    for (const k of [-0.25, 0.25]) s.push(part(c, x + sg * off, z + k * t.w, sg > 0 ? 3 : 1, { opt: true }));
  }
  return s;
}

export function seminar(a: Fit) {
  const A = a.area, cap = Math.round((a.r.src.capacity || a.r.area / 3) * Math.min(1, (A * 1.15) / a.r.area)), want = Math.min(cap, 160);
  const t = a.m('seminar'), c = a.m('pupil');
  front(a);
  if (a.W > a.D * 1.3) { const k = a.rot; a.face(turn(k + 1)); if (a.blank(0) < 0.5 || a.doored(0)) a.face(turn(k + 3)); if (a.blank(0) < 0.5 || a.doored(0)) a.face(k); else a.feature = a.at(a.W / 2, 0); }
  stageWall(a);
  a.budget = Math.max(a.budget, want * 2 + 30);
  const v0 = a.D > 7 ? 2.6 : 1.8;
  a.near([part(a.m('lectern'))], a.W * 0.7, 1.4, [0], 0.3, 1.5);
  if (has(a, /speaker/)) for (const f of [0.05, 0.95]) a.wall(a.m('speaker'), [0], f, { under: true });
  const before = a.seats, got = () => a.seats - before;
  const per = t.w > 2.2 ? 4 : 3, unit = tableSet(t, c, { per, one: true });
  const inRows = () => { rows(a, unit, per, v0, want, 3, 1.9, 1.1); };
  const tries: (() => void)[] = [];
  const groups = () => { field(a, () => [...tableSet(t, c, { per: per - 1, ends: true }), ...atop(a.m('papers'), t, 0.3, 0.15)], { most: Math.ceil(want / (per * 2)), gap: 1.1, edge: 0.8, v0 }); };
  if (A / want > 2.2 && want <= 40) {
    const room = a.D - v0 - 0.8, arm = clamp(Math.floor((room - t.d - 0.6) / t.w), 1, 4), foot = clamp(Math.floor((a.W - 1.2 - 2 * t.d - 1.1) / t.w), 1, 3);
    for (const g of [horseshoe(t, arm, foot, c), horseshoe(t, Math.max(1, arm - 1), Math.min(foot, 2), c)]) tries.push(() => { a.near(g, a.W / 2, (v0 + a.D) / 2, [0], 0.3, 1.6); });
    if (a.tint % 2) tries.push(groups);
  } else if (A / want > 3.2 || (a.tint % 3 === 0 && want <= 50)) tries.push(groups);
  const loose = tries.length;
  let at = 0;
  a.best([...tries, inRows], () => Math.min(got(), want) + (at++ < loose && got() >= want * 0.75 ? want : 0));
  if (got() < want * 0.85) for (const [u, v] of [[0.25, 0.8], [0.75, 0.8], [0.5, 0.85], [0.2, 0.5], [0.8, 0.5]]) if (got() < want - 1) a.near(unit, a.W * u, a.D * v, [0], 0.3, 2.5);
  if (got() < want * 0.75) {
    const chair: Set = [part(c, 0, 0, 2)];
    for (let v = v0 + 0.4; v < a.D - 0.4 && got() < want; v += 1.05) for (let u = 0.6; u < a.W - 0.5 && got() < want; u += Math.abs(u - a.W / 2) < 0.6 ? 1.3 : 0.62) a.put(chair, u, v, 0, 0.1);
  }
  a.hang(a.m('clock'), [1, 3], 0.3);
  a.hang(a.m('bulletin'), [2], 0.5);
  a.wall(a.m('plant'), [2, 1, 3], 0.02, { under: true });
  a.sit(count(a, 30, 2, 6));
}

export type Kids = 'nursery' | 'primary' | 'play' | 'books';
const KIDS = /\b(infants?|toddlers?|nursery|pre-?school|pre-?k|pre-?kindergarten|kindergarten|day ?care|child ?care|early childhood)\b|children's ministry/;
const PRIMARY = /primary school|kindergarten wing|lab school classroom/;
const PLAY = /play ?room|gross motor|children's play/;

export function kidsOf(kind: string, t: string, wants: string[]): Kids | undefined {
  const asks = (re: RegExp) => wants.some((w) => re.test(w));
  if (/teaching space used by|graduate|seminar|training|plant|tree|piglet|animal|adult/.test(t)) return undefined;
  if (/^(event_hall|gymnasium|game_room|other|multipurpose_room)$/.test(kind) && (PLAY.test(t) || asks(/play_structure/))) return 'play';
  if (kind === 'reading_room' && /children['’]s (area|room|library|section|story)|story ?time/.test(t)) return 'books';
  if (kind === 'other') return KIDS.test(t) && asks(/crib|toy_shelf/) ? 'nursery' : undefined;
  if (kind !== 'classroom') return undefined;
  if (PRIMARY.test(t)) return 'primary';
  return KIDS.test(t) || asks(/^(crib|toy_shelf)$/) ? 'nursery' : undefined;
}

const kidChair = (a: Fit, i = 0) => smaller(a.m(i % 2 ? 'kidchair2' : 'kidchair'), 0.85, 0.76, 0.62);
const kidBag = (a: Fit) => smaller(a.m('beanbag'), 0.75, 0.8, 0.58);
function kidSet(a: Fit, i = 0): Set {
  const t = sized(a.m('kidtable'), 1.3, 0.6, 0.8);
  return [...tableSet(t, kidChair(a, i), { per: 2, ends: true }), ...(i % 2 ? atop(a.m('games'), t, 0.2, 0) : [])];
}
function circle(a: Fit, seat: Bit, bags: number): Set {
  const big = a.area > 60, rug = sized(a.m('rug'), big ? 3 : 2.3, 0.01, big ? 2.2 : 1.7), bag = kidBag(a), o = rug.w / 2 - 0.35;
  const spots: [number, number, Dir][] = [[o, 0.2, 3], [-o, 0.2, 1], [0.45, rug.d / 2 - 0.2, 2], [-0.45, rug.d / 2 - 0.2, 2]];
  return [part(seat, 0, -rug.d / 2), ...spots.slice(0, bags).map(([x, z, f]) => part(bag, x, z, f, { opt: true }))];
}
function gather(a: Fit, set: Set, u: number, v: number, fs: Dir[], gap: number, reach = 99) {
  const got = a.near(set, u, v, fs, gap, reach);
  if (got) {
    const xs = got.map((i) => a.back([i.x, i.z])), big = a.area > 60 ? 2.6 : 2.1;
    const cu = xs.reduce((t, p) => t + p[0], 0) / xs.length, cv = xs.reduce((t, p) => t + p[1], 0) / xs.length;
    a.mat(cu, cv, big, big);
  }
  return got;
}
function kitchen(a: Fit): Set {
  const k = smaller(a.m('playkitchen'), 0.65, 0.65, 0.7);
  return [part(k), ...atop(a.m('fruit'), k, 0.3, 0.05)];
}
function pictures(a: Fit, n: number) {
  const all: Slot[] = ['picture', 'picture2', 'picture3'];
  for (let i = 0; i < n; i++) { const b = a.m(all[(i + a.tint) % 3]); a.hang(raised(sized(b, b.w * 0.8, b.h * 0.8), 1.25), order(a, a.tint + i), 0.25 + (i % 3) * 0.25); }
}
function seatKids(a: Fit, want: number, o: { v0?: number; v1?: number; edge?: number } = {}) {
  const from = a.seats, got = () => a.seats - from;
  a.budget = Math.max(a.budget, a.items.length + want * 1.4 + 40);
  field(a, (i) => kidSet(a, i), { most: Math.ceil(want / 6), gap: 0.9, edge: o.edge ?? 0.9, v0: o.v0, v1: o.v1, tight: 0.55 });
  const r = sized(a.m('round'), 0.95, 0.6, 0.95);
  for (let i = 0; i < 9 && got() < want - 2; i++) {
    const u = a.W * (0.2 + (i % 3) * 0.3), v = (o.v0 ?? 0.8) + ((o.v1 ?? a.D - 0.8) - (o.v0 ?? 0.8)) * (0.2 + Math.floor(i / 3) * 0.3);
    a.near(kidSet(a, i), u, v, [0, 1], 0.6, 2.4) ?? a.near(roundSet(r, kidChair(a, i)), u, v, [0], 0.6, 2.4);
  }
}
const owed = (a: Fit, per: number, most: number) => clamp(Math.round(Math.min((a.r.src.capacity || a.r.area / 3) * Math.min(1, (a.area * 1.15) / a.r.area), a.area / per)), 4, most);

function nursery(a: Fit) {
  const t = text(a), A = a.area, babies = /infant|toddler|bab(y|ies)/.test(t) || (/nursery/.test(t) && !/preschool|pre-?k|school/.test(t));
  lengthwise(a);
  if (babies || has(a, /crib/)) line(a, a.m('crib'), babies ? count(a, 12, 2, 6) : 1, blankest(a), { gap: 0.3 });
  if (babies) {
    const c = gather(a, circle(a, a.m('rocker'), 0), a.W / 2, a.D * 0.4, along(a), 0.6);
    if (!c) a.wall(a.m('rocker'), SIDES, 0.5, { under: true });
    a.wall(a.m('chest'), blankest(a), 0.7, { under: true });
    a.wall(a.m('rocker'), order(a), 0.3, { under: true, gap: 0.3 });
    seatKids(a, count(a, 8, 4, 12), { v0: a.D * 0.55 });
  } else {
    gather(a, circle(a, a.m('armchair'), 2), a.W / 2, a.D * 0.25, [0, 1], 0.6, 3);
    if (A > 25) a.wall(kitchen(a), [1, 3, 0], 0.3, { under: true, gap: 0.2 });
    seatKids(a, owed(a, 2.8, 64), { v0: Math.min(a.D * 0.4, 4.2) });
  }
  line(a, a.m('cubbies'), count(a, 35, 1, 3), [2, 1, 3], { each: 2 });
  line(a, a.m('toys'), count(a, 15, 2, 6), [1, 3, 0, 2], { gap: 0.5, each: 2 });
  line(a, a.m('lowbooks'), count(a, 30, 1, 3), brightest(a), { under: true });
  a.wall(a.m('sink'), [2, 3, 1], 0.8, { under: true });
  if (!babies) a.near([part(smaller(a.m('easel'), 0.75, 0.75, 1))], a.W * 0.8, a.D * 0.3, [turn(a.tint)], 0.7, 4);
  pictures(a, 1);
}

function primary(a: Fit) {
  front(a);
  const b = a.board('board', Math.min(3, a.W - 1));
  a.hang(raised(sized(b, b.w, Math.min(b.h, 1.1)), 0.95), [0, 1, 3]);
  const want = owed(a, 2, 42);
  a.budget = Math.max(a.budget, want * 2 + 40);
  const deep = a.D >= a.W;
  gather(a, circle(a, a.m('armchair'), 2), deep ? a.W / 2 : a.W * 0.85, deep ? a.D - 1.6 : a.D / 2, [2, 1], 0.5, 2.5);
  seatKids(a, want, { v0: 1.5, edge: 0.6 });
  if (a.seats < want * 0.8) {
    const d = sized(a.m('kiddesk'), 0.7, 0.62, 0.48), one = deskSet(d, kidChair(a), null, 0, 0, 2);
    for (let v = 1.8; v < a.D - 0.5 && a.seats < want; v += 0.5) for (let u = 0.6; u < a.W - 0.5 && a.seats < want; u += 0.4) a.put(one, u, v, 0, 0.25);
  }
  line(a, a.m('cubbies'), 2, [2, 1, 3]);
  line(a, a.m('lowbooks'), 3, [2, 3, 1], { under: true });
  line(a, a.m('toys'), 2, [1, 3, 2], { gap: 0.4 });
  a.wall(desk(a, true), [1, 3, 2], 0.15, { under: true });
  pictures(a, 1);
}

function play(a: Fit) {
  lengthwise(a);
  const A = a.area, wide = Math.min(a.W, a.D);
  const h = a.m('hoop'), k = Math.min(0.55, (a.r.h - 0.4) / h.h);
  if (A > 30 && wide > 4) a.wall(smaller(h, k, k, 1.5), [0, 2, 1, 3], 0.5, { under: true, gap: 0.4 });
  a.mat(a.W / 2, a.D * 0.55, Math.min(a.W - 1.6, 6), Math.min(a.D * 0.5, 6));
  const bag = kidBag(a), bench = a.m('lowbench'), toys = a.m('toys');
  const soft: Set = [part(bag), part(bag, 1.0, 0.3, 3, { opt: true }), part(bag, -0.9, 0.5, 1, { opt: true })];
  const island: Set = [part(toys, 0, toys.d / 2 + 0.01), part(toys, 0, -toys.d / 2 - 0.01, 2)];
  const sets: Set[] = [soft, [part(bench)], kidSet(a, 1), island, [part(bench, 0, 0, 1)]];
  for (let i = 0; i < count(a, 16, 2, 8); i++) {
    const u = a.W * (i % 2 ? 0.68 : 0.32), v = a.D * (0.35 + (i % 4) * 0.15);
    a.near(sets[i % sets.length], u, v, along(a), 1.1, 4);
  }
  if (wide > 4) a.wall(kitchen(a), [1, 3, 2], 0.6, { under: true, gap: 0.2 });
  line(a, toys, count(a, 12, 2, 8), [1, 3, 2, 0], { gap: 1.2, each: 3 });
  line(a, a.m('cubbies'), 2, [2, 3, 1], { each: 1 });
  a.wall(a.m('armchair'), [2, 1, 3], 0.8, { under: true, gap: 0.3 });
  pictures(a, 1);
}

function storyTime(a: Fit, size: number): Set {
  const g = a.m('storyrug'), rug = sized(g, size, g.h, size), c = a.m('cushion'), r = size / 2 - 0.45, s: Set = [part(a.m('rocker'), 0, -r)];
  const n = size > 4 ? 9 : 6;
  for (let i = 0; i < n; i++) {
    const q = Math.PI * (-0.15 + (1.3 * i) / (n - 1)), e = i % 2 ? r : r - 0.75;
    s.push(part(c, Math.cos(q) * e, Math.sin(q) * e, 0, { opt: true, t: i }));
  }
  s.push(part(rug, 0, 0, 0, { y: 0 }));
  return s;
}

function books(a: Fit) {
  lengthwise(a);
  const A = a.area, wide = Math.min(a.W, a.D);
  a.budget = Math.max(a.budget, Math.min(600, A * 1.2));
  const face = a.m('faceout'), bin = a.m('bookbin'), bag = kidBag(a);
  const round = sized(a.m('round'), 1.0, 0.6, 1.0);
  const table = (i: number): Set => [...roundSet(round, kidChair(a, i)), ...atop(a.m(i % 2 ? 'games' : 'pile'), round, 0.1, 0)];
  const pair: Set = [-1.7, 0, 1.7].map((z) => part(bin, 0, z));
  const two: Set = [0, 1].flatMap((i) => table(i).map((p) => ({ ...p, x: p.x + (i ? 1.3 : -1.3) })));
  const nook: Set = [part(a.m('sofa'), 0, -0.9), part(bag, 0.8, 0.7, 2, { opt: true }), part(bag, -0.8, 0.7, 2, { opt: true }), part(sized(a.m('rug'), 3, 0.01, 2.4), 0, 0, 0, { y: 0 })];
  const play: Set = [part(a.m('blocks')), part(a.m('toys'), 0, -1.3, 0, { opt: true }), part(a.m('cushion'), 1.1, 0.3, 0, { opt: true })];
  const only = /story/.test(text(a));
  const size = clamp(wide * 0.45, 3, 5.5);
  const rugs = a.items.filter((i) => i.src === a.m('storyrug').src).length;
  if (rugs && A < 120) {
    a.fillIn((i) => (i % 2 ? [part(bin)] : table(i)), count(a, 12, 1, 8), 1.2);
  } else if (only || A < 120) {
    a.near(storyTime(a, size), a.W / 2, a.D * 0.4, [0, 1, 2, 3], 0.6) ?? gather(a, circle(a, a.m('armchair'), 3), a.W / 2, a.D / 2, along(a), 0.4);
    if (!only) a.fillIn(table, count(a, 20, 1, 4), 1.0);
    a.wall(a.m('sofa'), [2, 1, 3], 0.5, { under: true, gap: 0.4 });
  } else {
    const zones = clamp(Math.round(a.D / 10), 2, 3), len = a.D / zones;
    for (let z = 0; z < zones; z++) {
      const v0 = z * len + (z ? 0.6 : 1.6), v1 = (z + 1) * len - (z < zones - 1 ? 0.6 : 1.6), mid = (v0 + v1) / 2, k = z === (a.tint % 2) && rugs < 2 ? 0 : 1 + ((z + a.tint) % 3);
      if (k === 0) {
        a.near(storyTime(a, Math.min(size, len - 2.5)), a.W * 0.3, mid, [1, 3, 0], 1.2, 4);
        const got = a.near(play, a.W * 0.72, mid, [0, 2], 1.2, 4);
        if (got) { const [u, v] = a.back([got[0].x, got[0].z]); a.mat(u, v, 3.6, 3.6); }
        for (const [u, v] of [[0.5, 0.3], [0.5, 0.7], [0.9, 0.3], [0.9, 0.7], [0.1, 0.3], [0.1, 0.7]]) a.near(table(z), a.W * u, v0 + (v1 - v0) * v, [0], 1.1, 2.5);
      } else {
        const make = k === 1 ? (i: number) => (i % 4 === 3 ? two : pair) : k === 2 ? (i: number) => (i % 3 === 2 ? nook : two) : (i: number) => (i % 3 === 1 ? nook : i % 3 === 2 ? two : pair);
        field(a, make, { most: count(a, 20 * zones, 2, 12), gap: 1.4, edge: 1.7, v0, v1 });
      }
    }
    if (!a.items.some((i) => i.src === a.m('storyrug').src)) a.fillIn(() => storyTime(a, 4), 1, 1);
    if (A > 400) a.wall(a.m('front'), [2, 1, 3], 0.2, { off: 0.6, gap: 0.6, under: true });
    a.fillIn((i) => (i % 2 ? [part(bin)] : table(i)), count(a, 30, 2, 16), 1.3);
  }
  line(a, face, count(a, 10, 3, 40), blankest(a), { gap: 0.05, each: 6, under: true });
  line(a, a.m('toys'), count(a, 80, 1, 4), order(a), { each: 1 });
  if (rugs) return;
  a.perimeter(face, clamp(Math.round(a.r.area / 20), 2, 24));
  a.hangRound(() => a.m('mural'), clamp(Math.round(a.r.area / 70), 1, 10), 7);
}

export function children(a: Fit, what: Kids) {
  switch (what) {
    case 'nursery': nursery(a); break;
    case 'primary': primary(a); break;
    case 'play': play(a); break;
    case 'books': books(a); break;
    default: { const never: never = what; return never; }
  }
}
