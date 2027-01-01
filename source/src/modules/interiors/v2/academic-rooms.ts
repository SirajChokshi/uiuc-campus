import { clamp, rd, rw } from '../geom.ts';
import { SIDES, atop, deskSet, extent, part, roundSet, scaled, sized, tableSet, turn, type Bit, type Dir, type Fit, type Set } from './academic-fit.ts';

export type Role = 'office' | 'workroom' | 'classroom' | 'primary' | 'lecture' | 'nursery' | 'computers' | 'lab' | 'meeting' | 'study' | 'reading' | 'carrels' | 'kitchen' | 'copy' | 'lounge' | 'studio' | 'maker' | 'lunch';

const text = (a: Fit) => `${a.r.src.name ?? ''} ${a.r.src.use ?? ''}`.toLowerCase();
const has = (a: Fit, re: RegExp) => a.wants.some((w) => re.test(w));
const order = (a: Fit, k = a.tint): Dir[] => ([[1, 3, 0, 2], [3, 1, 0, 2], [0, 1, 3, 2], [0, 3, 1, 2]] as Dir[][])[k % 4];
const others = (s: Dir): Dir[] => [turn(s + 1), turn(s + 3), turn(s + 2)];

function decor(a: Fit, arts = 1, plants = 1) {
  for (let i = 0; i < arts; i++) a.hang(a.bit('art', (a.tint + i) % 4), order(a, a.tint + i), 0.3 + a.R() * 0.4, a.tint + i * 7);
  for (let i = 0; i < plants; i++) a.wall(a.bit('plant'), order(a, a.tint + i + 1), (a.tint + i) % 2 ? 0 : 1, { under: true });
}
function shelves(a: Fit, b: Bit, most: number, sides = order(a)) {
  let n = 0;
  for (const s of sides) n += a.run(b, s, most - n);
  return n;
}
function lengthwise(a: Fit) { if (a.W > a.D * 1.1) a.face(turn(a.rot + 1)); }
const along = (a: Fit): Dir[] => (a.W >= a.D ? [0, 1] : [1, 0]);

function desk(a: Fit, small = false, pc = true): Set {
  const d = small ? a.pick('small_desk') : a.bit('desk');
  return deskSet(d, a.bit('office_chair'), pc ? a.bit('computer') : null);
}
function pod(a: Fit, pairs: number, d = a.bit('desk'), pc: Bit | null = a.bit('computer')): Set {
  const c = a.bit('office_chair'), s: Set = [];
  for (let i = 0; i < pairs; i++) { const x = (i - (pairs - 1) / 2) * (d.w + 0.02); s.push(...deskSet(d, c, pc, x, d.d / 2, 0), ...deskSet(d, c, pc, x, -d.d / 2, 2)); }
  return s;
}
function loungeSet(a: Fit, t = a.tint): Set {
  const c = a.bit('coffee_table'), s = a.bit('sofa'), m = a.bit('armchair'), rug = a.bit('rug');
  const back = c.d / 2 + 0.35 + s.d / 2, side = Math.max(c.w, s.w) / 2 + 0.1 + m.d / 2;
  return [part(c), part(s, 0, -back, 0, { t }), part(m, side, 0.15, 3, { t: t + 1, opt: true }), part(m, -side, 0.15, 1, { t: t + 1, opt: true }), part(rug, 0, -0.2, 0, { t, y: 0 })];
}
function pairSet(a: Fit): Set {
  const m = a.bit('armchair'), c = a.bit('cafe_table'), o = c.w / 2 + m.d / 2 + 0.15;
  return [part(c), part(m, o, 0, 3), part(m, -o, 0, 1)];
}
function groupSet(a: Fit, chair = a.bit('chair')): Set {
  const t = a.bit('table');
  return [...tableSet(t, chair), ...atop(a.named('laptop'), t, -t.w * 0.22, t.d * 0.2)];
}
const nook = (a: Fit, n = 4) => roundSet(a.pick('round'), a.bit('chair'), n);

function office(a: Fit) {
  const A = a.r.area, t = text(a), sides = order(a), style = a.tint % 4;
  const shared = /graduate|student|postdoc|\bta\b|shared|group|offices\b/.test(t);
  const many = A >= 26 ? clamp(Math.round(A / (shared ? 11 : 15)), 2, 6) : 1;
  let got = 0;
  if (many > 1 && A >= 44 && Math.min(a.W, a.D) > 5) got += 4 * a.grid(1, 1, a.W - 1, a.D - 1, 1.3, 1.3, () => pod(a, 2), { most: Math.floor(many / 4), f: along(a)[0] });
  if (!got && style < 2 && Math.min(a.W, a.D) > 3.4) {
    const d = a.bit('desk'), c = a.bit('chair'), s = desk(a);
    for (const x of many > 1 ? [-0.4] : [-0.4, 0.4]) s.push(part(c, x, -d.d / 2 - c.d / 2 - 0.05, 0, { opt: true }));
    if (a.near(s, a.W * (style ? 0.35 : 0.5), Math.max(1.5, a.D * 0.4), [2, 1, 3], 0.5)) got++;
  }
  for (let i = 0; got < many && i < many + 2; i++) {
    const s = [sides[i % 3], ...sides];
    if (a.wall(desk(a), s, [0.5, 0.2, 0.8, 0.5][(style + i) % 4], { gap: got ? 0.5 : 0.05, under: true })) got++; else break;
  }
  if (!got && (a.wall(desk(a, true), SIDES, 0.5, { under: true }) || a.near(desk(a, true), a.W / 2, a.D / 2, SIDES, 0.05))) got++;
  if (!got) return;
  if (A >= 22) {
    if (style % 2 === 0 || many > 2) a.near(nook(a, A > 34 ? 4 : 3), a.W / 2, a.D * 0.55, [0], 0.8);
    else a.wall(a.pick('loveseat'), sides, 0.6, { gap: 0.4, under: true });
  } else if (A >= 11) a.wall(style === 3 ? a.bit('armchair') : a.bit('chair'), others(sides[0]), 0.3, { gap: 0.3, under: true });
  shelves(a, a.bit('bookshelf'), A > 30 ? 4 : A > 14 ? 2 + (style % 2) : 1, others(sides[0]));
  a.wall(a.bit('cabinet'), sides, style % 2 ? 0.9 : 0.1);
  if (style === 1 || many > 1) a.hang(a.board('whiteboard', 1.8), others(sides[0]), 0.5);
  decor(a, 1, style !== 2 && A > 12 ? 1 : 0);
  if (a.R() < 0.3) a.sit(1);
}

function workroom(a: Fit) {
  const A = a.r.area, front = a.r.src.kind === 'admin_suite' && A > 24;
  if (front) {
    const rc = a.bit('reception');
    const at = a.wall(rc, [1, 3, 0], 0.65, { off: 1.0, gap: 0.3 });
    if (at) { const [u, v] = a.wallUV(at.s, at.t, 0.55); a.npc(u, v, at.s, 'staff'); }
  }
  const sorting = /sorting|processing|work ?room|mail/.test(text(a)), most = clamp(Math.round(A / (sorting ? 22 : 14)), 1, 20);
  let got = 0;
  const fill = (cap: number) => {
    let n = 0;
    const f = along(a)[0];
    if (Math.min(a.W, a.D) > 6.5 && cap >= 4) { a.grid(1.3, 1.3, a.W - 1.3, a.D - 1.3, 2, 1.8, (i, j) => ((i + j) % 3 === 2 ? groupSet(a) : pod(a, 2)), { f, most: Math.ceil(cap / 3) }); n = a.count('desk'); }
    if (n < cap - 1 && Math.min(a.W, a.D) > 4.2) n += 2 * a.grid(1.1, 1.1, a.W - 1.1, a.D - 1.1, 1.4, 1.4, () => pod(a, 1), { f, most: Math.floor((cap - n) / 2), gap: 1.1 });
    for (const s of order(a)) if (n < Math.min(cap, 6)) n += a.run(desk(a), s, Math.min(cap, 6) - n, { gap: 0.5, under: true });
    return n;
  };
  got += fill(most);
  const main = a.box;
  for (const q of a.annexes()) { a.within(q); got += fill(most - got); }
  a.box = main; a.face(a.doorRot());
  if (!got) a.wall(desk(a, true), SIDES, 0.5, { under: true });
  if (A > 60 && !a.count('table')) a.near(groupSet(a), a.W / 2, a.D * 0.6, along(a), 1);
  a.wall(a.bit('printer'), order(a), 0.8);
  shelves(a, has(a, /shelf/) ? a.bit('shelf') : a.bit('cabinet'), clamp(Math.round(A / 30), 2, 8));
  a.hang(a.board('whiteboard', 2.2), order(a), 0.5);
  decor(a, 1, A > 40 ? 2 : 1);
  a.sit(clamp(Math.floor(got / 6), 0, 3));
}

 
function front(a: Fit) {
  const home = a.doorRot();
  let best = home, bs = -Infinity;
  for (const k of SIDES) {
    a.face(k);
    const ratio = a.W / a.D;
    let s = a.blank(0) * 3 + (k === home ? 0.6 : 0) - (k === turn(home + 2) ? 1.5 : 0);
    if (ratio > 1.7) s -= 2; if (ratio < 0.5) s -= 1.5;
    for (const d of a.r.doors) { const [u, v] = a.back(d.at); if (v < 1.2 && u > -0.5 && u < a.W + 0.5) s -= 2; }
    if (s > bs) { bs = s; best = k; }
  }
  a.face(best);
}
function rows(a: Fit, unit: Set, seats: number, v0: number, most: number, per: number, pitch: number, aisle = 1.1) {
  const e = extent(unit), w = rw(e), d = rd(e), step = Math.max(pitch, d + 0.1), before = a.seats;
  const lay = (edge: number, dv: number, align: number) => () => {
    const span = a.W - 2 * edge;
    let blocks = 1, n = 1;
    for (let b = 1; b <= 8; b++) {
      const k = Math.min(per, Math.floor((span - (b - 1) * aisle) / b / w));
      if (k < 1) break;
      if (b * k > blocks * n) { blocks = b; n = k; }
    }
    const total = blocks * n * w + (blocks - 1) * aisle, u0 = edge + (span - total) * align;
    let got = 0;
    for (let v = v0 + dv - e.z0; v + e.z1 < a.D - 0.25 && got < most; v += step) {
      for (let b = 0; b < blocks; b++) for (let i = 0; i < n && got < most; i++) {
        if (a.put(unit, u0 + b * (n * w + aisle) + (i + 0.5) * w, v, 0, 0)) got += seats;
      }
    }
  };
  const edge = a.W > 8 ? 0.5 : 0.3;
  a.best([lay(edge, 0, 0.5), lay(edge, 0.45, 0.5), lay(edge, 0, 0), lay(edge, 0, 1), lay(0.9, 0, 0.5)], () => a.seats);
  return a.seats - before;
}

function classroom(a: Fit) {
  const t = text(a), A = a.r.area, school = /school/.test(a.f.plan.host) || /elementary|kindergarten|grade/.test(t);
  front(a);
  const chalk = has(a, /chalk/) || (!has(a, /white/) && a.f.plan.family === 'historic');
  a.hang(a.board(chalk ? 'chalkboard' : 'whiteboard', a.W - 0.8), [0, 1, 3], 0.5);
  const v0 = clamp(a.D * 0.28, 2.2, 3), ins = school ? a.pick('teacher') : a.bit('instructor');
  const side = a.door && a.back(a.door.at)[0] > a.W / 2 ? 0.25 : 0.75;
  if (a.near([part(ins)], a.W * side, 1.3, [0], 0.2, 1.2)) a.npc(a.W * 0.5, 1.1, 0, 'staff');
  const most = Math.round(clamp(Math.min(a.r.src.capacity || 99, school ? 32 : 99, A / 2.2), 6, 72) * a.share);
  a.budget = Math.max(a.budget, Math.max(most, 80) * 2 + 20);
  const chair = a.bit('chair');
  const tables = has(a, /study_table|folding_table|communal_table|conference_table/) || /gather|active.learning|group share|tables/.test(t);
  const own = a.local('tablet_arm_chair', 'chair'), tab = own ?? (/tablet/.test(t) ? a.pick('tablet') : null);
  if (/turn and talk/.test(t)) {
    const tb = a.bit('table'), rt = sized(tb, 1.8, tb.h, 0.7);
    rows(a, tableSet(rt, chair, { per: 2, one: true }).map((q) => ({ ...q, opt: false })), 2, v0 + 0.4, Math.max(most, Math.min(80, Math.round(A / 2.4))), 2, 1.7, 1.3);
  } else if (tab?.model) rows(a, [part(tab, 0, 0, 2)], 1, v0, most, 5, 1.1);
  else if (tables) {
    const tb = a.bit('table'), g = tableSet(tb, chair, { per: 2, ends: tb.d > 0.95 }), g4 = tableSet(tb, chair, { per: 2 });
    const cap = Math.ceil(most / 4), at = (q: Set, f: Dir, m: number) => () => { a.grid(m, v0, a.W - m, a.D - 0.3, 0.9, 0.9, () => q, { f, most: cap, front: true, gap: 0.7 }); };
    a.best([at(g, 0, 0.4), at(g, 1, 0.4), at(g4, 0, 0.4), at(g4, 1, 0.4)], () => a.seats);
    if (a.seats < most * 0.5) {
      const rt = sized(a.pick('row_table'), 1.5, 0.74, 0.65);
      a.grid(0.3, v0, a.W - 0.3, a.D - 0.3, 0.9, 0.3, () => tableSet(rt, chair, { per: 2, one: true }), { most: Math.ceil((most - a.seats) / 2), front: true, gap: 0.2 });
    }
  } else {
    const d = a.bit('student_desk');
    rows(a, [part(d), part(chair, 0, d.d / 2 + chair.d / 2 - 0.1, 2)], 1, v0, most, school ? 3 : 4, 1.15, 1.0);
  }
  if (!a.r.look?.lamp && a.r.h <= a.f.plan.height + 0.01) a.free(a.bit('projector'), a.W / 2, Math.min(4.5, a.D / 2), 2);
  if (school || has(a, /bookshelf|cubbies/)) { a.wall(has(a, /cubbies/) ? a.pick('cubbies') : a.bit('bookshelf'), [1, 3, 2], 0.2); a.hang(a.bit('board'), [3, 1], 0.6); }
  a.hang(a.bit('clock'), [1, 3, 2], 0.5);
  a.wall(a.bit('trash'), [1, 3], 0.05, { under: true });
  a.sit(clamp(Math.floor(a.seats / 10), 0, 3));
}

function kidsWalls(a: Fit, sides: Dir[]) {
  const n = clamp(Math.round(a.r.area / 22), 2, 4);
  for (let i = 0; i < n; i++) {
    const s = sides[i % sides.length];
    a.hang(a.drawn('display', Math.min(1.9, a.len(s) - 0.6), 1.05, 0.03, 1.15), [s, ...sides], i < sides.length ? 0.35 : 0.75, a.tint + i * 5);
  }
}
function readingCorner(a: Fit, sides: Dir[], frac: number) {
  const rug = a.drawn('rug', 2.6, 0.02, 2.0), b = a.pick('low_books'), bag = scaled(a.pick('bean_bag'), 0.75);
  const set: Set = [part(b, -0.4, 0), part(b, 0.4, 0), part(bag, -0.75, 1.1, 1), part(bag, 0.75, 1.1, 3), part(rug, 0, 1.15, 0, { y: 0 })];
  return a.wall(set, sides, frac, { gap: 0.4 });
}

function primary(a: Fit) {
  const A = a.r.area;
  front(a);
  a.hang(a.board('whiteboard', a.W - 0.8), [0, 1, 3], 0.5);
  const left = !!a.door && a.back(a.door.at)[0] > a.W / 2, v0 = clamp(a.D * 0.24, 2.0, 2.6);
  a.near([part(a.pick('teacher'))], a.W * (left ? 0.25 : 0.75), 1.2, [0], 0.2, 1.2);
  const back: Dir[] = left ? [3, 2, 1] : [1, 2, 3];
  const roomy = A > 45 && Math.min(a.W, a.D) > 4.6;
  if (roomy && !readingCorner(a, [2], left ? 0.8 : 0.2)) readingCorner(a, back, 1);
  if (roomy) a.run(a.pick('cubbies'), back[1], 2, { from: 0.3 }) || a.wall(a.pick('cubbies'), back, 0.2);
  const d = scaled(a.bit('student_desk'), 0.9, 0.88), c = scaled(a.bit('chair'), 0.92, 0.88), most = Math.round(clamp(A / 3.2, 8, 26) * Math.max(0.8, a.share));
  const group = (n: number): Set => {
    const s: Set = [];
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * d.w; s.push(...deskSet(d, c, null, x, d.d / 2, 0), ...deskSet(d, c, null, x, -d.d / 2, 2)); }
    return s;
  };
  const g4 = group(2), g6 = group(3);
  const at = (g: Set, k: number, f: Dir, m: number) => () => { a.grid(m, v0, a.W - m, a.D - 0.4, 0.95, 0.95, () => g, { f, most: Math.ceil(most / k), front: true, gap: 0.6 }); };
  a.best([at(g4, 4, 0, 0.5), at(g4, 4, 1, 0.5), at(g6, 6, 0, 0.5), at(g6, 6, 1, 0.5), at(g4, 4, 0, 0.2), at(group(1), 2, 0, 0.3), () => rows(a, [part(d), part(c, 0, d.d / 2 + c.d / 2 - 0.1, 2)], 1, v0, most, 2, 1.1, 1.0)], () => Math.min(a.seats, most * 0.8));
  if (a.count('student_desk') < most * 0.6) a.grid(0.3, v0, a.W - 0.3, a.D - 0.3, 0.9, 0.9, () => group(1), { most: 4, gap: 0.6 });
  if (!roomy) a.wall(a.pick('cubbies'), back, 0.8);
  a.wall(a.pick('toys'), back, 0.4);
  a.wall(a.bit('bookshelf'), [0, ...back], left ? 0.95 : 0.05);
  kidsWalls(a, back);
  a.hang(a.bit('clock'), [0, 1, 3], 0.9);
  a.sit(clamp(Math.floor(a.seats / 10), 0, 2));
}

function lecture(a: Fit) {
  const A = a.r.area, row = a.bit('seat_row'), per = Math.max(1, Math.round(row.w / 0.57));
  front(a);
  const sc = a.bit('screen'), sw = clamp(a.W * 0.4, 2.4, 5), sh = Math.min(sw * 0.62, a.r.h - 1.3);
  a.hang({ ...sized(sc, sw, sh), y: 1.0 }, [0], 0.5);
  if (a.W > 9) for (const f of [0.15, 0.85]) a.hang(a.board('chalkboard', (a.W - sw) / 2 - 0.8), [0], f);
  else a.hang(a.board('whiteboard', 2.4), [1, 3], 0.15);
  const v0 = clamp(a.D * 0.25, 2.6, 4.2);
  a.near([part(a.bit('instructor'))], a.W * 0.68, 1.6, [0], 0.2, 1.5);
  if (A > 100) a.near([part(a.bit('lectern'))], a.W * 0.32, 1.6, [0], 0.2, 1.2);
  const most = Math.ceil(clamp(Math.max(a.r.src.capacity || 0, A * 0.8), 16, 320) / per), pitch = Math.max(1.15, row.d + 0.25), aisle = 1.3;
  a.budget = Math.max(a.budget, most + 20);
  const unit: Set = [part(row, 0, 0, 2)];
  const lay = (cols: number[], edge: number, dv: number) => () => {
    const span = cols.reduce((t, k) => t + k * row.w, 0) + (cols.length - 1) * aisle, gap = cols.length > 1 ? aisle + (a.W - 2 * edge - span) / (cols.length - 1) : 0;
    let u = cols.length > 1 ? edge : (a.W - span) / 2, n = 0;
    const us: number[] = [];
    for (const k of cols) { for (let i = 0; i < k; i++) us.push(u + (i + 0.5) * row.w); u += k * row.w + gap; }
    for (let v = v0 + dv + row.d / 2; v + row.d / 2 < a.D - 0.3 && n < most; v += pitch) for (const x of us) if (n < most && a.put(unit, x, v, 0, 0)) n++;
  };
  const fit = (blocks: number, edge: number) => Math.floor((a.W - 2 * edge - (blocks - 1) * aisle) / row.w);
  const split = (total: number, blocks: number) => Array.from({ length: blocks }, (_, i) => Math.floor(total / blocks) + (i < total % blocks ? 1 : 0));
  const tries: (() => void)[] = [];
  for (let b = 2; b <= 4; b++) { const t = fit(b, 0.1); if (t >= b && t / b <= 3) tries.push(lay(split(t, b), 0.1, 0), lay(split(t, b), 0.1, 0.5)); }
  for (let b = 1; b <= 3; b++) { const t = fit(b, 1.1); if (t >= b && t / b <= 3) tries.push(lay(split(t, b), 1.1, 0)); }
  if (!tries.length) tries.push(lay([1], 0.1, 0));
  a.best(tries, () => a.count('seat_row'));
  a.hang(a.bit('clock'), [1, 3], 0.2);
}

function nursery(a: Fit) {
  const t = text(a), A = a.r.area, babies = /infant|toddler|bab(y|ies)/.test(t) || (/nursery/.test(t) && !/preschool|pre-?k/.test(t));
  const crib = a.named('crib');
  if (crib && (babies || has(a, /crib/))) shelves(a, crib, babies ? clamp(Math.round(A / 14), 2, 6) : 1, [0, 1, 3]);
  const rug = a.drawn('rug', 3.2, 0.02, 2.6), ru = a.W * (babies ? 0.5 : 0.3), rv = a.D * 0.42;
  const cu = clamp(ru, 1.8, Math.max(1.8, a.W - 1.8)), cv = clamp(rv, 1.4, Math.max(1.4, a.D - 1.4));
  a.free(rug, cu, cv);
  a.near([part(babies ? a.pick('rocker') : a.bit('armchair'))], ru, rv - 1.5, [0, 1, 3], 0.3, 2.5);
  if (!babies) for (const k of [-1, 1]) a.near([part(scaled(a.pick('bean_bag'), 0.8))], ru + k * 1.3, rv + 1.1, [2], 0.4, 1.6);
  const tb = a.pick('small_table'), low = sized(tb, 1.2, 0.56, 0.8), kc = scaled(a.pick('kid_chair'), 0.8, 0.68);
  const set = tableSet(low, kc, { per: 2 });
  const want = babies ? clamp(Math.round(A / 35), 1, 2) : clamp(Math.round(A / 14), 2, 6);
  let n = 0;
  for (const [fu, fv] of [[0.72, 0.3], [0.72, 0.62], [0.5, 0.75], [0.28, 0.75], [0.5, 0.2], [0.85, 0.45]]) if (n < want && a.near(set, a.W * fu, a.D * fv, [0, 1], 1.1, 2.4)) n++;
  a.wall(a.pick('cubbies'), [2, 1, 3], 0.3);
  if (A > 50) a.wall(a.pick('cubbies'), [2, 3, 1], 0.7);
  shelves(a, a.pick('toys'), clamp(Math.round(A / 20), 2, 4), [1, 3, 0]);
  a.wall(a.pick('low_books'), [3, 1, 0], 0.5);
  a.wall(a.pick('lab_sink'), [2, 3, 1], 0.8);
  if (!babies) a.near([part(scaled(a.bit('easel'), 0.75))], a.W * 0.5, a.D * 0.5, [0], 0.8, 3);
  kidsWalls(a, [1, 3, 0]);
}

function computers(a: Fit) {
  front(a);
  const ws = a.pick('workstation'), c = a.bit('office_chair'), unit = deskSet(ws, c, ws.model ? null : a.bit('computer'));
  const most = Math.round(clamp(a.r.src.capacity || a.r.area / 3.2, 4, 48) * a.share);
  a.budget = Math.max(a.budget, most * 2 + 10);
  const taught = a.r.area > 30 && a.f.plan.host !== 'library';
  if (taught) a.hang(a.board('whiteboard', a.W - 1), [0, 1, 3], 0.5);
  let n = 0;
  if (a.W > 4.5 && a.D > 5) n = rows(a, unit, 1, taught ? 2.4 : 0.8, most, 3, 2.0, 1.3);
  for (const s of SIDES) if (n < most) n += a.run(unit, s, most - n, { gap: 0.1, under: true });
  const main = a.box, rot = a.rot;
  for (const q of a.annexes()) { a.within(q); for (const s of SIDES) if (n < most) n += a.run(unit, s, most - n, { gap: 0.1, under: true }); }
  a.box = main; a.face(rot);
  a.wall(a.bit('printer'), [2, 1, 3], 0.8);
  a.sit(clamp(Math.floor(n / 8), 0, 3));
}

type Lab = 'wet' | 'dry' | 'human';
const HUMAN = /psych|percept|cognit|behavio|observation|interview|speech|hearing|auditory|linguistic|education|learning research|child|family|hdfs|human factors|usability|mathemat|actuarial|statistic|econom|virtual reality|taste panel|sensory/;
const DRY = /physic|optic|laser|electr|circuit|comput|robot|autonom|mechatron|mechanic|civil|structur|geotech|asphalt|cement|concrete|aerodynam|aerospace|fluid|plasma|nuclear|design|fabricat|manufactur|instrumentation|signal|network|quantum|superconduct|transportation|wood|current|x-ray|nmr|tomograph|electron microscop|scanning/;
const WET = /chem|biolog|biochem|molecul|genom|microbio|cell|wet|dna|medic|veterin|food|soil|plant|crop|animal|entomol|pharm|pathol|water/;

export function labOf(room: string, host: string, wants: string[]): Lab {
  if (wants.some((w) => /fume_hood/.test(w)) && !HUMAN.test(room)) return 'wet';
  if (wants.some((w) => /workbench|tool_cabinet/.test(w))) return 'dry';
  for (const s of [room, host]) {
    if (!s) continue;
    if ((HUMAN.test(s) || (s === room && /survey/.test(s))) && !/animal|chem|microbio/.test(s)) return 'human';
    if (/comput|software|cyber|data scien/.test(s) && !/electr/.test(s)) return 'human';
    if (WET.test(s) && !/physic|instrumentation/.test(s)) return 'wet';
    if (DRY.test(s)) return 'dry';
  }
  return 'wet';
}

function bench(a: Fit, gear: string[], i: number, seat = a.bit('stool')): Set {
  const t = { ...a.pick('steel_table'), top: 0.9 }, s: Set = [part(t)];
  gear.forEach((g, k) => { const b = g === 'computer' ? a.bit('computer') : a.named(g); s.push(...atop(b, t, gear.length > 1 ? (k - 0.5) * 0.7 : 0, -0.03)); });
  if (i % 2 === 0) s.push(part(seat, 0.2, t.d / 2 + seat.d / 2 + 0.02, 2, { opt: true }));
  return s;
}

function lab(a: Fit) {
  const A = a.r.area, t = text(a), kind = labOf(t, `${a.f.L.name ?? ''}`.toLowerCase(), a.wants), taught = a.r.src.kind === 'teaching_lab';
  const stool = a.bit('stool'), most = clamp(Math.round((A / 32) * a.share), 1, 10);
  if (taught) { front(a); a.hang(a.board('whiteboard', a.W - 1), [0, 1, 3]); }
  const v0 = taught ? 2.4 : 1.3;
  let n = 0;
  if (kind === 'human') {
    const ws = a.pick('workstation'), c = a.bit('office_chair'), unit = deskSet(ws, c, ws.model ? null : a.bit('computer'));
    n += a.grid(1.4, v0, a.W - 1.4, a.D - 1.4, 1.4, 1.4, (i, j) => ((i + j + a.tint) % 2 ? groupSet(a) : pod(a, 1, ws, ws.model ? null : a.bit('computer'))), { f: along(a)[0], most });
    for (const s of order(a)) if (n < most + 2) n += a.run(unit, s, Math.min(3, most + 2 - n), { gap: 0.6, under: true });
    if (!n) a.wall(desk(a, true), SIDES, 0.5, { under: true });
    a.wall(a.bit('cabinet'), order(a), 0.9); a.wall(a.bit('bookshelf'), order(a), 0.1);
    if (!taught) a.hang(a.board('whiteboard', 2), order(a), 0.5);
  } else if (kind === 'dry') {
    const tb = a.pick('small_table'), top = sized(tb, 1.8, 0.9, 1.0);
    const island = (i: number): Set => [...tableSet(top, stool, { per: taught ? 2 : 1 }), ...atop(a.named(i % 3 === 2 ? 'printer3d' : 'scope'), top, -0.4, 0), ...atop(a.bit('computer'), top, 0.4, -0.1)];
    n += a.grid(1.3, v0, a.W - 1.3, a.D - 1.3, 1.3, 1.2, (i, j) => island(i + j), { f: along(a)[0], most });
    if (!taught && A > 40 && has(a, /test_rig/)) a.wall(a.named('rig'), order(a), 0.5);
    a.wall(a.bit('workbench'), order(a), 0.3);
    for (let i = 0; i < Math.max(1, Math.round(4 * a.share)); i++) if (!a.wall(bench(a, i % 2 ? ['scope', 'computer'] : ['computer'], i), order(a, a.tint + (i >> 1)), 0.2 + i * 0.25, { under: true })) break;
    a.wall(a.pick('tools'), order(a), 0.9); a.wall(a.bit('shelf'), others(order(a)[0]), 0.5);
    if (!taught) a.hang(a.board('whiteboard', 2), order(a), 0.5);
  } else {
    const lb = a.bit('lab_bench'), island = tableSet(lb, stool, { per: taught ? 3 : 1 });
    const hoods = A < 22 ? 0 : A < 70 ? 1 : clamp(Math.round(A / 60), 2, 4);
    const wallSides: Dir[] = taught ? [1, 3, 2] : order(a);
    if (hoods) a.wall(a.bit('fume_hood'), wallSides, 0.15);
    const isl = (m: number, f: Dir) => () => { a.grid(m, taught ? v0 : m, a.W - m, a.D - m, 1.3, 1.1, () => island, { f, most, gap: 1 }); };
    const [f0, f1] = along(a);
    a.pad = 0.7;
    a.best([isl(1.2, f0), isl(1.2, f1), isl(1.0, f0), isl(1.0, f1)], () => a.count('lab_bench'));
    n = a.count('lab_bench');
    if (!n) n += a.near(island, a.W / 2, a.D / 2, [f0, f1], 0.8) ? 1 : 0;
    const main = a.box, rot = a.rot;
    for (const q of a.annexes(20)) { a.within(q); n += a.grid(1, 1, a.W - 1, a.D - 1, 1.4, 1.3, () => island, { f: along(a)[0], most: Math.max(0, most - n) }); }
    a.box = main; a.face(rot); a.pad = 0;
    for (let i = 1; i < hoods; i++) a.wall(a.bit('fume_hood'), wallSides, 0.85 - i * 0.1);
    const gear = [['microscope', 'glassware'], ['glassware'], ['computer'], ['microscope']];
    const side = clamp(Math.round((A / 24) * a.share), 1, 4);
    for (let i = 0; i < side; i++) if (!a.wall(bench(a, gear[(i + a.tint) % 4], i), [wallSides[i % 2], ...wallSides], 0.25 + (i % 3) * 0.25, { under: true })) break;
    if (has(a, /animal_cage/)) shelves(a, a.pick('cage'), 3, wallSides);
    a.wall(a.pick('lab_sink'), wallSides, 0.6);
    if (A > 25) a.wall(has(a, /freezer/) ? a.pick('freezer') : a.bit('fridge'), [2, ...wallSides], 0.9);
    shelves(a, a.bit('cabinet'), A > 60 ? 2 : 1, [2, ...wallSides]);
  }
  if (A > 30 && a.R() < 0.5) a.sit(1);
}

function meeting(a: Fit) {
  const A = a.r.area, study = a.r.src.kind === 'study_room', c = study ? a.bit('chair') : a.bit('office_chair');
  const ct = a.bit('conference_table'), tb = a.bit('table');
  const big = tableSet(ct, c, { ends: true }), mid = tableSet(tb, c, { ends: true }), small = tableSet(a.pick('small_table'), c, { per: 2 });
  if (A > 70) {
    const g = study || a.r.src.kind === 'seminar_room' ? mid : big;
    a.grid(0.9, 1.4, a.W - 0.9, a.D - 0.9, 1.5, 1.5, () => g, { f: along(a)[0], most: clamp(Math.round(A / 30), 2, 8) });
  }
  if (!a.seats) for (const g of A > 22 && !study ? [big, mid, small, nook(a)] : [mid, small, nook(a), nook(a, 2)]) if (a.near(g, a.W / 2, a.D * 0.45, along(a), 0.3)) break;
  if (!a.seats) a.wall(tableSet(a.pick('small_table'), c, { per: 2, one: true }), SIDES, 0.5, { under: true });
  if (!study) a.hang(a.bit('wall_tv'), [0, 1, 3]);
  a.hang(a.board('whiteboard', study ? 1.8 : 2.4), study ? [0, 1, 3] : [1, 3, 0]);
  if (study && A > 14) a.wall(a.bit('bookshelf'), [3, 1], 0.1);
  decor(a, 0, 1);
  if (a.R() < 0.4) a.sit(1);
}

function reading(a: Fit) {
  const A = a.r.area, quiet = a.r.src.kind === 'reading_room', most = clamp(Math.round(A / 16), 1, 24);
  const rt = a.bit('reading_table'), c = a.bit('chair'), long = tableSet(rt, c);
  const carrels = /carrel/.test(text(a));
  const fill = (cap: number) => {
    let n = 0;
    const f = along(a)[0], wide = Math.min(a.W, a.D);
    if (carrels) return 2 * a.grid(1, 1, a.W - 1, a.D - 1, 1.2, 1.2, () => pod(a, 2, a.pick('carrel'), null), { f, most: Math.ceil(cap / 2) }) + a.run(deskSet(a.pick('carrel'), c), 0, 6);
    if (wide > 4.6) n += a.grid(1, 1, a.W - 1, a.D - 1, 1.5, 1.5, (i, j) => (quiet ? ((i + j) % 4 === 3 ? loungeSet(a) : long) : (i + j + a.tint) % 2 ? loungeSet(a, a.tint + i) : groupSet(a)), { f, most: cap });
    if (n < cap) n += a.grid(0.7, 0.7, a.W - 0.7, a.D - 0.7, 1.2, 1.2, (i, j) => (quiet || (i + j) % 2 ? groupSet(a) : pairSet(a)), { f, most: cap - n, gap: 1 });
    if (n < cap) n += a.grid(0.4, 0.4, a.W - 0.4, a.D - 0.4, 1.1, 1.1, (i, j) => ((i + j) % 2 ? pairSet(a) : nook(a, 2)), { f, most: cap - n, gap: 0.9 });
    return n;
  };
  let n = fill(most);
  const main = a.box, rot = a.rot;
  for (const q of a.annexes()) { a.within(q); n += fill(Math.max(1, most - n)); }
  a.box = main; a.face(rot);
  if (!a.seats) a.near(nook(a, 2), a.W / 2, a.D / 2, [0, 1], 0.2);
  shelves(a, a.bit('bookshelf'), clamp(Math.round(A / (quiet ? 10 : 20)), 2, 16));
  decor(a, 2, 2);
  a.sit(clamp(Math.floor(a.seats / 8), 0, 3));
}

function carrels(a: Fit) {
  const unit = deskSet(a.pick('carrel'), a.bit('chair')), most = clamp(Math.round(a.r.area / 6), 2, 16);
  let n = 0;
  if (Math.min(a.W, a.D) > 6) n += 4 * a.grid(2, 2, a.W - 2, a.D - 2, 1.4, 1.4, () => pod(a, 2, a.pick('carrel'), null), { f: along(a)[0], most: 3 });
  for (const s of order(a)) n += a.run(unit, s, most - n, { gap: 0.08, under: true });
  a.wall(a.bit('bookshelf'), [2, 1, 3], 0.5);
  decor(a, 1, 1);
  a.sit(1);
}

function kitchen(a: Fit) {
  const sides = order(a), k = a.wall(a.pick('kitchenette'), sides, 0.4);
  const near = k ? [k.s, ...sides] : sides;
  a.wall(a.bit('fridge'), near, k ? k.t / a.len(k.s) + 0.2 : 0.7);
  a.wall(a.bit('trash'), near, 0.1, { under: true });
  const most = clamp(Math.round(a.r.area / 14), 1, 5);
  const n = a.r.area > 30 ? a.grid(1.2, 1.2, a.W - 1.2, a.D - 1.2, 1.3, 1.3, () => tableSet(a.bit('table'), a.bit('chair')), { f: along(a)[0], most }) : 0;
  if (!n && !a.near(nook(a), a.W / 2, a.D / 2, [0], 0.8) && !a.near(nook(a, 2), a.W / 2, a.D / 2, [0, 1], 0.5)) a.wall(tableSet(a.pick('small_table'), a.bit('chair'), { per: 2, one: true }), SIDES, 0.5, { under: true });
  if (a.r.area > 35) a.wall(a.bit('sofa'), sides, 0.5, { gap: 0.5, under: true });
  a.hang(a.board('board', 1.4), sides, 0.5);
  decor(a, 1, 1);
}

function copy(a: Fit) {
  const sides = order(a), p = a.wall(a.bit('printer'), sides, 0.4);
  if (a.r.area > 12) a.wall(a.bit('printer'), p ? [p.s, ...sides] : sides, 0.6);
  const t = a.pick('row_table');
  a.wall([part(t), ...atop(a.named('papers'), t, -0.3)], p ? [p.s, ...sides] : sides, 0.7, { under: true });
  shelves(a, a.bit('cabinet'), 3, sides);
  a.wall(a.bit('shelf'), sides, 0.2);
  a.hang(a.board('board', 1.4), sides, 0.5);
}

function lounge(a: Fit) {
  const most = clamp(Math.round(a.r.area / 20), 1, 8);
  if (most > 1) a.grid(0.8, 0.8, a.W - 0.8, a.D - 0.8, 1.4, 1.4, (i, j) => ((i + j) % 3 === 2 ? nook(a) : loungeSet(a, a.tint + i)), { f: along(a)[0], most });
  if (!a.seats) {
    const s = a.bit('sofa'), c = a.bit('coffee_table');
    a.wall([part(s), part(c, 0, s.d / 2 + 0.4 + c.d / 2, 0), part(a.bit('rug'), 0, s.d / 2 + 0.6, 0, { y: 0 })], order(a), 0.5, { under: true });
    a.wall(a.bit('armchair'), order(a, a.tint + 1), 0.5, { gap: 0.3, under: true });
  }
  a.wall(a.bit('bookshelf'), order(a), 0.1);
  decor(a, 2, 2);
}

function studio(a: Fit) {
  const A = a.r.area, t = `${text(a)} ${a.f.L.name ?? ''}`.toLowerCase(), draft = has(a, /drafting/) || /architect|design|landscape|planning/.test(t);
  const stool = a.bit('stool'), most = clamp(Math.round(a.r.src.capacity || A / 8), 2, 40);
  let n = 0;
  if (draft) {
    const d = a.pick('drafting');
    n = a.grid(0.9, 1.2, a.W - 0.9, a.D - 0.9, 1.1, 1.1, () => pod(a, 1, d, null), { f: along(a)[0], most: Math.ceil(most / 2) });
    for (const s of order(a)) if (n * 2 < most) n += a.run(deskSet(d, stool), s, 4, { gap: 0.6, under: true }) / 2;
    a.wall(a.pick('flat_file'), order(a), 0.2);
  } else {
    const tb = a.bit('table'), e = a.bit('easel');
    const paint: Set = [part(e), part(stool, 0, e.d / 2 + 0.45, 2), part(e, 1.5, 0, 0, { opt: true })];
    n = a.grid(0.9, 1, a.W - 0.9, a.D - 0.9, 1.3, 1.3, (i, j) => ((i + j) % 2 ? paint : tableSet(tb, stool, { per: 2 })), { f: along(a)[0], most: Math.ceil(most / 2) });
    if (!n) a.wall(deskSet(a.pick('small_desk'), stool), SIDES, 0.5, { under: true });
    a.wall(a.pick('flat_file'), order(a), 0.8);
  }
  shelves(a, a.bit('shelf'), clamp(Math.round(A / 30), 1, 5));
  a.wall(a.pick('lab_sink'), [2, 1, 3], 0.5);
  if (draft) a.hang(a.bit('board'), order(a), 0.5);
  decor(a, 3, 0);
}

function maker(a: Fit) {
  const A = a.r.area, tb = a.bit('table'), stool = a.bit('stool'), most = clamp(Math.round(A / 20), 1, 12);
  a.grid(1.4, 1.4, a.W - 1.4, a.D - 1.4, 1.5, 1.5, () => [...tableSet(tb, stool, { per: 2 }), ...atop(a.named('laptop'), tb, 0.3, 0.2)], { f: along(a)[0], most }) || a.near(tableSet(a.pick('small_table'), stool, { per: 1 }), a.W / 2, a.D / 2, [0, 1], 0.5);
  for (let i = 0; i < clamp(Math.round(A / 25), 1, 5); i++) a.wall(bench(a, ['printer3d', 'printer3d'], 1), order(a), 0.2 + i * 0.2);
  a.wall(a.bit('workbench'), others(order(a)[0]), 0.4);
  a.wall(a.pick('tools'), order(a), 0.9);
  shelves(a, a.bit('shelf'), 2);
  a.hang(a.board('whiteboard', 2.2), order(a));
}

function lunch(a: Fit) {
  const t = a.pick('lunch_table'), g = tableSet(t, a.bit('chair'), { per: 3 }), most = clamp(Math.round(a.r.area / 9), 1, 20);
  lengthwise(a);
  if (!a.grid(0.8, 0.8, a.W - 0.8, a.D - 0.8, 1.1, 1.1, () => g, { most })) a.near(groupSet(a), a.W / 2, a.D / 2, [0, 1], 0.3);
  a.wall(a.bit('trash'), order(a), 0.1, { under: true });
  a.hang(a.bit('clock'), order(a));
  decor(a, 2, 1);
  a.sit(2);
}

const ROLES: Record<Role, (a: Fit) => void> = { office, workroom, classroom, primary, lecture, nursery, computers, lab, meeting, study: meeting, reading, carrels, kitchen, copy, lounge, studio, maker, lunch };
export const arrange = (a: Fit, role: Role) => ROLES[role](a);
