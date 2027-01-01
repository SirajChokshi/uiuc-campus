import { clamp } from '../geom.ts';
import { SIDES, atop, deskSet, part, raised, tableSet, turn, type Bit, type Dir, type Fit, type Set } from './tpl-academic-fit.ts';
import { along, blankest, brightest, carrel, desk, facingSet, field, front, has, line, order, others, pod, station, text, workSet } from './tpl-academic-groups.ts';
import type { Lab } from './tpl-academic-fields.ts';
import { gear, type Gear } from './tpl-academic-gear.ts';
import type { Slot } from './tpl-academic-stock.ts';

type Thing = Slot | Gear;
type Bench = 'chem' | 'bio' | 'nature';

const WET = /chem|biolog|biochem|molecul|genom|genetic|microbio|cell|wet|dna|medic|veterin|food|soil|soybean|seed|plant|crop|animal|entomol|pharm|pathol|water|physiolog|ecolog|pest|material/;
const benchOf = (s: string): Bench => (/entomol|ecolog|natural history|botan|pest|ornitholog|biological control/.test(s) && !/chem/.test(s) ? 'nature' : /chem|materials|soil/.test(s) && !/biochem/.test(s) ? 'chem' : 'bio');

function bench(a: Fit, gear: Thing[], i: number, two = 1): Set {
  const t = a.m('side_bench'), seat = a.m(two > 1 ? 'pupil' : 'task'), s: Set = [part(t)];
  gear.forEach((g, k) => s.push(...atop(a.m(g), t, gear.length > 1 ? (k - 0.5) * 0.7 : 0, -0.05)));
  if (two > 1) for (const x of [-0.38, 0.38]) s.push(part(seat, x, t.d / 2 + seat.d / 2 - 0.06, 2, { opt: x > 0 }));
  else if (i % 2 === 0) s.push(part(seat, 0.1, t.d / 2 + seat.d / 2 - 0.06, 2, { opt: true }));
  return s;
}
function twin(a: Fit, gear: Thing[], seats = 1): Set {
  const t = a.m('side_bench'), stool = a.m('task'), s: Set = [];
  for (const f of [0, 2] as Dir[]) {
    const k = f ? -1 : 1, z = (k * t.d) / 2;
    s.push(part(t, 0, z, f));
    gear.forEach((g, i) => s.push(...atop(a.m(g), t, k * (gear.length > 1 ? (i - 0.5) * 0.7 : 0), z, f)));
    for (let i = 0; i < seats; i++) s.push(part(stool, ((i + 0.5) / seats - 0.5) * t.w, z + k * (t.d / 2 + 0.25), turn(f + 2), { opt: true }));
  }
  return s;
}
function island(a: Fit, per: number, gear: Thing[]): Set {
  const b = a.m('bench');
  return [...tableSet(b, a.m('stool'), { per }), ...gear.flatMap((g, i) => atop(a.m(g), b, i % 2 ? 0.75 : -0.7, i % 2 ? -0.42 : 0.42, i % 2 ? 2 : 0))];
}
function station2(a: Fit, k: Thing, seat = a.m('task')): Set {
  const d = a.m('desk');
  return [part(d), ...atop(a.m(k), d, -0.38, -0.05), ...atop(a.m('pc'), d, 0.36, -0.05), part(seat, 0, d.d / 2 + seat.d / 2 - 0.06, 2)];
}
function benches(a: Fit, gear: Thing[][], n: number, sides: Dir[], up: Thing | null = null) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const s = sides[Math.floor(i / 2) % sides.length], at = a.wall(bench(a, gear[(i + a.tint) % gear.length], i), [s, ...sides], 0.2 + (i % 3) * 0.3, { under: true });
    if (!at) break;
    if (i % 2 && up) a.hang(raised(a.m(up), 1.5), [at.s], at.t / a.len(at.s));
    got++;
  }
  return got;
}
const count = (a: Fit, per: number, lo: number, hi: number) => clamp(Math.round((a.area / per) * a.share), lo, hi);
function notices(a: Fit, n = 1) {
  for (let i = 0; i < n; i++) a.hang(a.m(i % 2 ? 'cork' : 'paper'), order(a, a.tint + i), 0.35 + i * 0.3);
}

interface Lay { v0?: number; most: number; taught: boolean; sides: Dir[] }
const over = (a: Fit, L: Lay, make: (i: number) => Set, gap = 1.2, edge = 1.3) => field(a, make, { most: L.most, gap, edge, v0: L.v0 });

const GEAR: Record<Bench, Thing[][]> = {
  chem: [['glass', 'glass'], ['analyzer', 'pc'], ['spin', 'glass'], ['glass', 'balance']],
  bio: [['scope', 'glass'], ['spin', 'glass'], ['analyzer', 'pc'], ['scope', 'spin']],
  nature: [['scope', 'scope'], ['scope', 'papers'], ['pc', 'scope'], ['glass', 'scope']],
};

function wet(a: Fit, L: Lay) {
  const A = a.area, t = text(a), kind = benchOf(WET.test(t) ? t : `${a.f.L.name ?? ''} ${a.about}`.toLowerCase()), gear = GEAR[kind];
  const walls = L.taught ? L.sides : blankest(a);
  let hoods = A < 18 ? 0 : A < 60 ? 1 : clamp(Math.round(A / 55), 2, 5);
  if (kind === 'chem' && A >= 35) hoods = Math.min(6, hoods + 1);
  if (kind === 'nature') hoods = Math.min(hoods, 1);
  const hood = a.m(kind === 'bio' && !has(a, /fume_hood/) ? 'biosafety' : 'hood');
  if (kind === 'bio' && hoods > 1 && a.m('hood') !== hood && a.wall(a.m('hood'), walls, 0.8)) hoods--;
  if (hoods > 1 && !L.taught) {
    const pair: Set = [part(hood, -hood.w / 2 - 0.03), part(hood, hood.w / 2 + 0.03)];
    if (a.wall(pair, walls, 0.3)) hoods -= 2;
  }
  if (hoods && a.wall(hood, walls, 0.2)) hoods--;
  const make = (i: number) => island(a, L.taught ? 3 : a.share < 0.8 ? 1 : 1 + (i % 2), i % (a.share < 0.8 ? 2 : 3) === 1 ? [] : gear[(i + a.tint) % 4].filter((g) => g !== 'pc' && g !== 'analyzer' && g !== 'balance').slice(0, a.share < 0.8 ? 1 : 2));
  a.pad = 0.6;
  const [f0, f1] = along(a), lb = a.m('bench');
  const run = (k: number, i: number): Set => Array.from({ length: k }, (_, q) => make(i + q).map((p) => ({ ...p, x: p.x + (q - (k - 1) / 2) * (lb.w + 0.02) }))).flat();
  const isl = (f: Dir, e: number, k = 1) => () => { a.grid(e, L.v0 ?? e, a.W - e, a.D - e, 1.5, 1.2, (q, r) => (k > 1 ? run(k, q + r) : make(q + r)), { f, most: Math.ceil(L.most / k), gap: 0.9, nudge: k === 1 }); };
  const runs = A > 90 ? [isl(f0, 1.4, 2), isl(f1, 1.4, 2)] : [];
  const side: Dir = a.W >= a.D ? 0 : 1;
  const comb = (s: Dir) => () => {
    const set = make(0).map((p) => ({ ...p, x: p.z, z: p.x, f: turn(p.f + 1) }));
    for (let t = 2.2, k = 0; t < a.len(s) - 2 && k < L.most;) { if (a.onWall(set, s, t, 0.02, 1.2)) { k++; t += 3.8; } else t += 0.4; }
  };
  const tries = [...runs, isl(f0, 1.4), isl(f1, 1.4), isl(f0, 1.0), isl(f1, 1.0), ...(L.taught || Math.min(a.W, a.D) > 7 ? [] : [comb(side), comb(turn(side + 2))])];
  let at = 0;
  a.best(tries, () => a.count('lab_bench') + (at++ < runs.length ? 0.9 : 0));
  let n = a.count('lab_bench');
  if (!n) n += a.near(make(0), a.W / 2, a.D / 2, along(a), 0.6) ? 1 : 0;
  if (n && A > 38 && n < Math.min(L.most, Math.floor(A / 24))) {
    a.pad = 0.3;
    n += a.fillIn((i) => make(i + 1), Math.min(L.most, Math.floor(A / 24)) - n, 0.9, [f0, f1]);
    if (n < 2 || (L.taught && a.seats < (a.r.src.capacity ?? 0) * 0.7)) a.fillIn((i) => twin(a, gear[(i + a.tint) % 4], L.taught ? 2 : 1), n < 2 ? 1 : 3, 0.9, [f0, f1]);
  }
  if (!n) n += a.near(twin(a, gear[0]), a.W / 2, a.D / 2, along(a), 0.5) ? 1 : 0;
  a.pad = 0;
  for (let i = 0; i < hoods; i++) a.wall(hood, walls, 0.8 - i * 0.1);
  benches(a, gear, count(a, 20, 2, 8), L.taught ? L.sides : brightest(a), kind === 'nature' ? 'ledge' : 'reagents');
  a.wall(a.m('sink'), [...walls, ...SIDES], 0.7, { under: true });
  if (A > 20) line(a, a.m(kind === 'nature' ? 'fridge' : 'freezer'), has(a, /freezer/) && A > 50 ? 2 : 1, [2, ...walls], { gap: 0.1 });
  if (kind === 'chem' && A > 40 && !L.taught) a.wall(a.m('cylinders'), walls, 0.95);
  if (kind === 'nature') line(a, a.m('drawers'), 2, [2, ...walls]);
  else line(a, a.m('store'), A > 50 ? 2 : 1, [2, ...walls]);
  if (A > 40 && kind === 'bio') a.wall(a.m('cart'), walls, 0.5, { under: true });
  if (!L.taught) a.hang(a.board('notes', 2.4), walls, 0.5);
}

function support(a: Fit, L: Lay) {
  const A = a.area, sides = blankest(a), gear: Thing[][] = [['spin', 'pc'], ['scope', 'spin'], ['analyzer', 'glass'], ['spin', 'spin']];
  if (A > 30) over(a, { ...L, most: Math.max(1, L.most - 1) }, (i) => (i % 2 ? twin(a, gear[i % 4]) : island(a, 1, ['spin', 'scope'])));
  if (A > 18) a.wall(a.m('hood'), sides, 0.2);
  benches(a, gear, count(a, 10, 2, 8), sides);
  line(a, a.m('freezer'), A > 30 ? 3 : 2, others(sides[0]), { gap: 0.1 });
  a.wall(a.m('sink'), sides, 0.9, { under: true });
  line(a, a.m('rack'), A > 30 ? 3 : 1, [2, ...sides]);
  a.wall(a.m('cart'), sides, 0.5, { under: true });
}

function dry(a: Fit, L: Lay) {
  const A = a.area, walls = L.taught ? L.sides : blankest(a);
  const cramped = L.taught && (a.r.src.capacity ?? 0) * 4 > A;
  if (!cramped && !L.taught && A > 35 && has(a, /test_rig/)) a.wall(a.m('rig'), walls, 0.5, { gap: 0.6 });
  const make = (i: number): Set => (!L.taught && i % 2 ? twin(a, ['meter', 'pc']) : workSet(a, i % 3 === 2 ? ['maker', 'pc'] : ['meter', 'pc'], 2, a.m('pupil')));
  a.pad = 0.5;
  if (!over(a, { ...L, most: L.most + 2 }, make, cramped ? 0.9 : 1.1, cramped ? 0.9 : 1.3)) a.near(workSet(a, ['meter', 'pc'], 1, a.m('task')), a.W / 2, a.D / 2, along(a), 0.5);
  a.pad = 0;
  if (A > 40) a.wall(a.m('workbench'), walls, 0.3);
  for (let i = 0; i < count(a, 12, 2, 14); i++) if (!a.wall(station2(a, i % 3 === 2 ? 'papers' : 'meter', a.m('pupil')), [walls[(i >> 1) % walls.length], ...walls], 0.2 + (i % 3) * 0.3, { under: true })) break;
  a.wall(a.m(has(a, /tool_cabinet/) ? 'tools' : 'store'), walls, 0.9);
  line(a, a.m('rack'), count(a, 40, 1, 6), others(walls[0]));
  if (A > 45 && a.tint % 3 === 0) line(a, a.m('server'), 2, [2, 1, 3]);
  if (!L.taught) a.hang(a.board('board', 2.6), walls, 0.5);
  notices(a);
}

function cubby(a: Fit): Set {
  const ws = a.m('station'), p = a.m('screenwall');
  return [...station(a), part(p, ws.w / 2 + 0.15, p.w / 2 - ws.d / 2, 1, { opt: true })];
}

function human(a: Fit, L: Lay) {
  const A = a.area, t = text(a), style = a.tint % 3;
  const play = /child|family|observation/.test(t), data = /comput|software|data|remote sensing|gis|visual|statistic|survey research/.test(`${t} ${a.f.L.name ?? ''}`.toLowerCase());
  let n = 0;
  if (L.taught) n += over(a, L, () => pod(a, 2), 1.2, 1.0);
  else if (play || (!data && style === 2 && A < 80)) {
    const set = play ? [...workSet(a, ['papers'], 2), part(a.m('rug'), 0, 0, 0, { y: 0 })] : facingSet(a);
    if (a.near(set, a.W / 2, a.D * 0.45, along(a), 0.8)) n++;
    if (play && /child/.test(`${t} ${a.f.L.name ?? ''}`.toLowerCase())) line(a, a.m('toys'), 2, L.sides);
    if (A > 14) a.wall(a.m('camera'), [2, ...L.sides], 0.05, { under: true, off: 0.2 });
    if (A > 40) n += over(a, { ...L, most: L.most - 1 }, (i) => (i % 2 ? workSet(a, ['papers', 'laptop']) : pod(a, 1)));
  } else n += over(a, L, (i) => ((i + a.tint) % 3 === 2 ? workSet(a, ['papers', 'laptop']) : pod(a, A > 50 && data ? 2 : 1)));
  const unit = !data && !play && !L.taught ? cubby(a) : station(a);
  if (!data && !L.taught && A > 14 && !a.items.some((i) => i.src === a.m('camera').src)) a.wall(a.m('camera'), [2, ...L.sides], 0.95, { under: true, off: 0.2 });
  n += line(a, unit, count(a, 12, 2, 14), L.sides, { gap: 0.5, each: 4 });
  if (!n) a.wall(desk(a, true), SIDES, 0.5, { under: true });
  a.wall(a.m('files'), order(a), 0.9);
  line(a, a.m('books'), A > 40 ? 2 : 1, others(order(a)[0]));
  if (data && A > 60) line(a, a.m('server'), 2, [2, 1, 3]);
  if (!L.taught) a.hang(a.board('board', 2.4), order(a), 0.5);
  notices(a, A > 40 ? 2 : 1);
  if (A > 20) a.wall(a.m('plant'), order(a, a.tint + 2), 0, { under: true });
}

function motion(a: Fit, L: Lay) {
  const A = a.area, mill = a.m('mill'), bike = a.m('bike');
  const kit: Set = [part(mill), part(bike, mill.w / 2 + 0.7 + bike.w / 2, 0, 0, { opt: true })];
  let n = over(a, { ...L, most: clamp(Math.round(A / 45), 1, 5) }, (i) => (i % 2 ? workSet(a, ['pc', 'meter'], 1, a.m('task')) : kit), 1.5, 1.2);
  if (!n) n += a.wall(bike, L.sides, 0.4, { gap: 0.4, under: true }) ? 1 : 0;
  if (A > 40) a.wall(a.m('exam'), L.sides, 0.6, { gap: 0.5, under: true });
  line(a, station(a), count(a, 18, 1, 6), L.sides, { gap: 0.5, each: 3 }) || a.wall(desk(a, true), SIDES, 0.5, { under: true });
  a.wall(a.m('store'), order(a), 0.9);
  a.wall(a.m('cart'), order(a), 0.6, { under: true });
  if (!L.taught) a.hang(a.board('board', 2.4), order(a), 0.5);
  notices(a);
}

function geology(a: Fit, L: Lay) {
  const A = a.area, keep = /collection/.test(text(a)), dr = a.m('drawers');
  const bones = /anthropolog|archaeolog|osteolog/.test(`${text(a)} ${a.about}`);
  const make = (i: number): Set => (keep && i % 2 ? [part(dr, 0, dr.d / 2 + 0.01), part(dr, 0, -dr.d / 2 - 0.01, 2)]
    : workSet(a, bones ? (i % 2 ? ['scope', 'tray'] : ['tray', 'papers']) : i % 3 === 0 ? ['cores', 'scope'] : i % 3 === 1 ? ['tray', 'scope'] : ['tray', 'papers'], L.taught ? 3 : 2));
  let n = over(a, { ...L, most: L.most + 1 }, make, 1.2, 1.2);
  if (!n) n += a.near(workSet(a, ['scope'], 1, a.m('pupil'), a.m('small')), a.W / 2, a.D / 2, along(a), 0.5) ? 1 : 0;
  line(a, station2(a, 'scope', a.m('pupil')), count(a, 22, 1, 5), brightest(a), { gap: 0.3, each: 3, under: true }) || a.wall(desk(a, true), SIDES, 0.5, { under: true });
  line(a, dr, count(a, keep ? 12 : 25, 1, 8), blankest(a));
  line(a, a.m(keep ? 'rack' : 'store'), keep ? 4 : 1, [2, ...L.sides]);
  if (!keep && !bones) a.wall(a.m('sink'), L.sides, 0.7, { under: true });
  if (!L.taught) a.hang(a.board('notes', 2.4), order(a), 0.5);
  notices(a, 1);
}

function clinical(a: Fit, L: Lay) {
  const e = a.m('exam'), c = a.m('cart'), s = a.m('stool');
  const bay: Set = [part(e), part(c, e.w / 2 + 0.4 + c.d / 2, -0.3, 3, { opt: true }), part(s, -e.w / 2 - 0.3, 0.2, 1, { opt: true })];
  const n = over(a, { ...L, most: count(a, 14, 2, 20) }, () => bay, 1.0, 1.1) || line(a, bay, 4, L.sides, { gap: 0.8, under: true });
  if (!n) a.wall(e, SIDES, 0.5, { under: true });
  line(a, a.m('sink'), count(a, 40, 1, 3), L.sides, { each: 1, under: true });
  line(a, a.m('store'), count(a, 40, 1, 3), [2, ...L.sides]);
  line(a, desk(a), count(a, 40, 1, 4), L.sides, { gap: 0.3, under: true });
}

function imaging(a: Fit, L: Lay) {
  if (!a.near([part(a.m('scanner'))], a.W / 2, a.D * 0.45, along(a), 1)) { dry(a, L); return; }
  line(a, station(a), 3, [2, ...L.sides], { gap: 0.3, under: true });
  a.wall(a.m('cart'), L.sides, 0.3, { under: true });
  a.wall(a.m('store'), L.sides, 0.9);
  a.wall(a.m('server'), L.sides, 0.1);
}

function clean(a: Fit, L: Lay) {
  const h = a.m('hood'), rig = a.m('rig'), st = a.m('store'), c = a.m('cart');
  const pair = a.area > 150 ? [-h.w / 2 - 0.02, h.w / 2 + 0.02] : [0];
  const hoods: Set = pair.flatMap((x) => [part(h, x, h.d / 2 + 0.02), part(h, x, -h.d / 2 - 0.02, 2)]);
  const tool: Set = [part(rig, 0, rig.d / 2 + 0.02), part(rig, 0, -rig.d / 2 - 0.02, 2), part(st, rig.w / 2 + st.w / 2 + 0.1, 0, 0, { opt: true })];
  const walls = L.taught ? L.sides : blankest(a);
  a.pad = 0.6;
  const n = over(a, { ...L, most: count(a, 18, 1, 20) }, (i) => (i % 3 === 1 ? tool : i % 3 === 2 ? twin(a, ['scope', 'pc']) : hoods), 1.3, 1.4);
  a.pad = 0;
  line(a, h, count(a, 40, 1, 6), walls, { gap: 0.3, each: 3 });
  if (!n || has(a, /test_rig/)) a.wall(rig, walls, 0.6, { gap: 0.5 });
  benches(a, [['scope', 'pc'], ['scope', 'meter']], count(a, 30, 1, 6), walls);
  line(a, st, count(a, 50, 1, 4), [2, ...walls]);
  a.wall(c, walls, 0.4, { under: true });
}

function anatomy(a: Fit, L: Lay) {
  const g = a.m('exam'), s = a.m('stool'), o = g.w / 2 + 0.3;
  const bay: Set = [part(g), part(s, o, 0.3, 3, { opt: true }), part(s, -o, -0.3, 1, { opt: true }), part(s, -o, 0.4, 1, { opt: true })];
  const n = over(a, { ...L, most: count(a, 11, 2, 24) }, () => bay, 1.0, 1.2);
  if (!n) line(a, bay, 3, L.sides, { gap: 0.8, under: true });
  line(a, a.m('sink'), count(a, 40, 1, 4), L.sides, { each: 2, under: true });
  line(a, a.m('store'), count(a, 35, 1, 6), [2, ...L.sides]);
  line(a, a.m('cart'), count(a, 50, 1, 3), L.sides, { each: 1, under: true });
  benches(a, [['scope', 'scope']], count(a, 50, 1, 4), L.sides);
}

function testing(a: Fit, L: Lay) {
  const rig = a.m('rig'), p = a.m('panel');
  const cell: Set = [part(rig, 0, rig.d / 2 + 0.05), part(rig, 0, -rig.d / 2 - 0.05, 2)];
  const air = a.m('air'), wind = has(a, /wind_tunnel/) || /wind tunnel/.test(text(a));
  if (/anechoic/.test(text(a))) {
    a.near([part(a.m('nozzle'))], a.W / 2, a.D / 2, along(a), 1);
    a.hangRound(() => a.m('wedges'), 60, 1.25);
    a.wall(station2(a, 'meter'), L.sides, 0.5, { under: true });
    return;
  }
  if (wind) for (const w of [10, 8, 6, 4.5]) if (a.near([part(gear('tunnel', w))], a.W / 2, a.D / 2, along(a), 1.2)) break;
  const n = over(a, { ...L, most: count(a, 30, 1, 10) }, (i) => (i % 3 === 2 && has(a, /hvac/) ? [part(air)] : cell), 1.8, 1.6);
  if (!n) a.wall(rig, blankest(a), 0.5, { gap: 0.5 });
  line(a, p, count(a, 30, 2, 8), blankest(a), { gap: 0.15, each: 4 });
  line(a, station2(a, 'meter'), 2, [2, ...L.sides], { gap: 0.3, under: true });
  if (has(a, /workbench/)) a.wall(a.m('workbench'), L.sides, 0.3);
  a.wall(a.m('tools'), L.sides, 0.8);
  line(a, a.m('rack'), count(a, 60, 1, 4), L.sides);
}

function growth(a: Fit, L: Lay) {
  const g = a.m('grow'), air = a.m('air');
  over(a, { ...L, most: count(a, 16, 1, 20) }, (i) => [part(has(a, /hvac/) && i % 3 === 0 ? air : g)], 1.2, 1.2);
  if (has(a, /test_rig/)) a.wall(a.m('rig'), blankest(a), 0.5, { gap: 0.4 });
  line(a, a.m('chamber'), count(a, 30, 1, 6), blankest(a));
  benches(a, [['seedlings', 'pc']], 1, L.sides);
  a.wall(a.m('sink'), L.sides, 0.7, { under: true });
}

function livestock(a: Fit, L: Lay) {
  over(a, { ...L, most: count(a, 25, 1, 10) }, () => [part(a.m('pen'))], 1.8, 1.5);
  line(a, a.m('cart'), count(a, 50, 1, 4), L.sides, { each: 2, under: true });
  line(a, a.m('store'), count(a, 60, 1, 4), [2, ...L.sides]);
  line(a, a.m('sink'), 2, L.sides, { each: 1, under: true });
  a.wall(desk(a), L.sides, 0.8, { under: true });
}

function pair(a: Fit, k: Thing, gear: Thing[], seats = 0): Set {
  const t = a.m(k), s: Set = [];
  for (const f of [0, 2] as Dir[]) {
    const q = f ? -1 : 1, z = (q * t.d) / 2;
    s.push(part(t, 0, z, f));
    gear.forEach((g, i) => s.push(...atop(a.m(g), t, q * (gear.length > 1 ? (i - 0.5) * t.w * 0.46 : 0), z + q * 0.05, f)));
    for (let i = 0; i < (f ? seats - 1 : Math.min(seats, 2)); i++) s.push(part(a.m('stool'), seats > 1 ? (i - 0.5) * 0.8 : 0, q * (t.d + 0.25), turn(f + 2), { opt: true }));
  }
  return s;
}
function counter(a: Fit, k: Thing, gear: Thing[], seat = false): Set {
  const t = a.m(k), s: Set = [part(t)];
  gear.forEach((g, i) => s.push(...atop(a.m(g), t, gear.length > 1 ? (i - 0.5) * t.w * 0.46 : 0, 0.05)));
  if (seat) s.push(part(a.m('stool'), 0.2, t.d / 2 + 0.25, 2, { opt: true }));
  return s;
}
function spread(a: Fit, L: Lay, make: (i: number) => Set, most = L.most, gap = 1.2, edge = 1.3) {
  const n = over(a, { ...L, most }, make, gap, edge);
  if (n) return n;
  if (a.near(make(0), a.W / 2, a.D / 2, along(a), 0.5)) return 1;
  return a.wall(make(0), L.sides, 0.5, { under: true }) ? 1 : 0;
}
const one = (a: Fit, k: Thing): Set => [part(a.m(k))];
const setting = (a: Fit) => `${text(a)} ${a.f.L.name ?? ''}`.toLowerCase();

function farm(a: Fit, L: Lay) {
  const A = a.area, green = /horticult|plant|greenhouse|headhouse|fruit/.test(setting(a)), walls = L.taught ? L.sides : blankest(a);
  const G: Thing[][] = green ? [['seedlings', 'produce'], ['samples', 'balance'], ['seedlings', 'scope']] : [['samples', 'balance'], ['samples', 'papers'], ['scope', 'samples'], ['seedlings', 'balance']];
  const t = a.m('worktable');
  const sorted = (i: number): Set => [...tableSet(t, a.m(L.taught ? 'pupil' : 'stool'), { per: L.taught ? 3 : 1 }), ...[...G[(i + a.tint) % G.length], G[(i + a.tint + 1) % G.length][0]].flatMap((g, k) => atop(a.m(g), t, (k - 1) * t.w * 0.31, 0, k % 2 ? 2 : 0))];
  if (A > 25) a.wall(a.m('dryer'), walls, 0.15);
  if (!green && A > 40 && !L.taught) a.wall(a.m('grinder'), walls, 0.85, { gap: 0.3 });
  spread(a, L, (i) => (green && i % 3 === 1 && !L.taught ? one(a, 'grow') : sorted(i)), L.most + 1, 1.2, 1.3);
  line(a, a.m('seedrack'), count(a, 30, 1, 4), walls);
  line(a, a.m('sacks'), count(a, 35, 1, 3), [2, ...walls], { gap: 0.2, under: true });
  a.wall(a.m('washup'), walls, 0.5, { under: true }) ?? a.wall(a.m('sink'), walls, 0.5, { under: true });
  if (A > 30) a.wall(a.m('workbench'), walls, 0.6);
  a.wall(a.m('boxes'), walls, 0.95, { under: true });
}

function food(a: Fit, L: Lay) {
  const A = a.area, t = setting(a), walls = L.taught ? L.sides : blankest(a);
  const grain = /dry|grain|mill/.test(t), meat = /meat|animal/.test(t), brew = /ferment|brew/.test(t);
  const G: Thing[][] = grain ? [['samples', 'balance'], ['samples', 'papers'], ['analyzer', 'balance']] : meat ? [['chop', 'balance'], ['chop', 'papers']] : [['chop', 'produce'], ['balance', 'glass'], ['chop', 'papers']];
  const M: Thing[] = grain ? ['grinder', 'mixer', 'silo'] : brew ? ['vat', 'silo', 'vat'] : meat ? ['mixer', 'cold'] : ['vat', 'mixer'];
  if (/kitchen|cooking|food preparation|quantity foods/.test(t)) line(a, a.m('stove'), count(a, 40, 1, 3), walls, { gap: 0.02 });
  else if (!brew) a.wall(a.m(meat ? 'cold' : 'dryer'), walls, 0.15, { under: meat });
  a.wall(a.m('washup'), walls, 0.6, { under: true }) ?? a.wall(a.m('sink'), walls, 0.6, { under: true });
  const make = (i: number): Set => (!L.taught && i % 2 === 1 && (grain || brew || A > 50) ? one(a, M[(i >> 1) % M.length]) : pair(a, 'prep', G[(i + a.tint) % G.length], L.taught ? 3 : i % 4 ? 0 : 1));
  if (!spread(a, L, make, L.most + 2, 1.3, 1.4)) a.wall(counter(a, 'prep', G[0]), L.sides, 0.5, { under: true });
  if (!a.items.some((i) => M.some((m) => i.src === a.m(m).src))) for (let i = 0; i < count(a, 40, 1, 3); i++) a.wall(a.m(M[i % M.length]), walls, 0.3 + i * 0.25, { gap: 0.3, under: true });
  line(a, a.m('trayrack'), count(a, 40, 1, 3), [2, ...walls], { gap: 0.1 });
  if (grain) line(a, a.m('sacks'), count(a, 40, 1, 3), [2, ...walls], { gap: 0.2, under: true });
  else a.wall(a.m(meat ? 'cold' : 'fridge'), walls, 0.9, { under: meat });
  line(a, counter(a, 'prep', G[1 % G.length], L.taught), count(a, 25, 1, 4), L.sides, { each: 2, under: true });
}

function sensory(a: Fit, L: Lay) {
  const b = a.m('taste'), c = a.m('pupil'), walls = blankest(a);
  const unit: Set = [part(b), part(c, 0, b.d / 2 + 0.1, 2, { opt: true })];
  if (a.r.kind === 'computer_lab') a.wall(desk(a), L.sides, 0.1, { under: true });
  const bank = (n: number): Set => Array.from({ length: n }, (_, i) => [0, 2].flatMap((f) => unit.map((p) => ({ ...p, x: (i - (n - 1) / 2) * b.w, z: (f ? -1 : 1) * (p.z + b.d / 2), f: turn(p.f + f) })))).flat();
  line(a, unit, count(a, 5, 3, 16), walls, { gap: 0, each: 6 });
  a.wall(counter(a, 'prep', ['chop', 'balance']), L.sides, 0.5, { under: true });
  if (a.area > 50) over(a, { ...L, most: count(a, 40, 1, 4) }, (i) => (i % 2 ? pair(a, 'prep', ['produce', 'papers']) : bank(3)), 1.3, 1.8);
  if (a.area > 35) a.fillIn((i) => pair(a, 'prep', i % 2 ? ['chop', 'papers'] : ['produce', 'balance'], 1), count(a, 40, 1, 3), 1.1);
  a.wall(a.m('fridge'), L.sides, 0.9);
  a.wall(a.m('sink'), L.sides, 0.8, { under: true });
}

function animals(a: Fit, L: Lay) {
  const c = a.m(/aquatic|fish/.test(text(a)) ? 'tanks' : 'cage'), walls = blankest(a);
  const both: Set = [part(c, 0, c.d / 2 + 0.02), part(c, 0, -c.d / 2 - 0.02, 2)];
  line(a, c, count(a, 15, 2, 10), walls, { gap: 0.1, each: 4 });
  spread(a, L, (i) => (i % 2 ? both : pair(a, 'prep', i % 4 ? ['balance', 'papers'] : ['scope', 'glass'], 1)), L.most, 1.3, 1.6);
  const tight = Math.min(a.W, a.D) < 3.5;
  (tight ? null : a.wall(a.m('washup'), L.sides, 0.5, { under: true })) ?? a.wall(a.m('sink'), L.sides, 0.5, { under: true });
  if (!tight) a.wall(counter(a, 'prep', ['papers', 'balance'], true), L.sides, 0.3, { under: true });
  a.wall(a.m('cart'), L.sides, 0.7, { under: true });
  a.wall(a.m('sacks'), L.sides, 0.95, { under: true });
}

function scope(a: Fit, L: Lay) {
  const A = a.area, t = text(a);
  const big: Thing | undefined = /\bnmr\b|\bepr\b/.test(t) ? 'magnet' : /electron|\b(tem|stem|sem|sims|xps)\b|cryo-em|ion beam|atom probe/.test(t) ? 'column' : /x-ray|tomograph/.test(t) ? 'vacuum' : undefined;
  const G: Thing[][] = big || /spectromet|cytometry/.test(t) ? [['analyzer', 'pc'], ['analyzer', 'glass'], ['analyzer', 'analyzer']] : [['scope', 'pc'], ['scope', 'scope'], ['scope', 'analyzer']];
  if (big) {
    if (A < 25) a.wall(bench(a, ['pc'], 0), SIDES, 0.5, { under: true });
    const m = a.m(big), set: Set = [part(m), ...deskSet(a.m('desk'), a.m('task'), a.m('pc'), m.w / 2 + 1.1, 0).map((p) => ({ ...p, opt: true }))];
    a.near(set, a.W / 2, a.D * 0.45, along(a), 0.8) ?? a.near([part(m)], a.W / 2, a.D / 2, along(a), 0.5) ?? a.wall(m, blankest(a), 0.5);
    a.wall(a.m('cylinders'), blankest(a), 0.1);
    line(a, a.m('server'), 2, [2, ...L.sides]);
    if (A > 70) a.fillIn((i) => twin(a, G[i % 3]), count(a, 40, 1, 4), 1.2);
  } else spread(a, L, (i) => (i % 3 === 2 && /confocal|light-sheet|imaging/.test(t) ? one(a, 'optics') : twin(a, G[(i + a.tint) % 3])), L.most + 1, 1.2, 1.4);
  benches(a, G, count(a, 10, 2, 8), L.sides);
  a.wall(a.m('store'), L.sides, 0.9);
}

function optics(a: Fit, L: Lay) {
  const o = a.m('optics');
  spread(a, L, (i) => (L.taught && i % 2 ? workSet(a, ['meter', 'pc']) : i % 4 === 3 ? twin(a, ['meter', 'pc']) : [part(o), part(a.m('stool'), 0.5, o.d / 2 + 0.35, 2, { opt: true })]), L.most + 1, 1.4, 1.4);
  line(a, a.m('server'), count(a, 30, 1, 4), blankest(a), { each: 2 });
  a.wall(a.m('cylinders'), blankest(a), 0.9);
  line(a, station2(a, 'meter'), count(a, 20, 1, 5), L.sides, { gap: 0.3, each: 2, under: true });
  if (!L.taught) a.hang(a.board('board', 2.4), L.sides, 0.5);
}

 
function ceramics(a: Fit, L: Lay) {
  const A = a.area, walls = L.taught ? L.sides : blankest(a);
  a.wall(a.m('firebrick'), walls, 0.25, { gap: 0.3 });
  for (let i = 0; i < count(a, 30, 1, 3); i++) a.wall(a.m('toploader'), walls, 0.6 + i * 0.15, { gap: 0.4 });
  spread(a, L, (i) => (!L.taught && i % 3 === 2 ? one(a, 'toploader') : workSet(a, i % 2 ? ['ware', 'tray'] : ['ware', 'furnace'], L.taught ? 2 : 1)), L.most + 1, 1.1, 1.6);
  line(a, a.m('warerack'), count(a, 20, 2, 5), [2, ...walls]);
  a.wall(a.m('sink'), walls, 0.9, { under: true });
}
const clay = (a: Fit) => /ceramic|kiln|pottery/.test(setting(a));

function materials(a: Fit, L: Lay) {
  if (clay(a)) { ceramics(a, L); return; }
  const A = a.area, t = text(a), walls = L.taught ? L.sides : blankest(a);
  const vac = /deposition|sputter|evaporation|ion milling|plasma|etch|lithograph/.test(t), G: Thing[][] = vac ? [['analyzer', 'pc'], ['meter', 'pc']] : [['furnace', 'polisher'], ['scope', 'tray'], ['polisher', 'balance']];
  if (/accelerator|ion implant/.test(t)) for (const w of [8, 6, 4.5]) if (a.near([part(gear('beamline', w))], a.W / 2, a.D / 2, along(a), 1)) break;
  if (A > 25) a.wall(a.m(vac ? 'vacuum' : 'kiln'), walls, 0.2, { gap: 0.2 });
  if (A > 15) a.wall(a.m('cylinders'), walls, 0.35);
  if (A > 50 && !vac && !L.taught) a.wall(a.m('rig'), walls, 0.8, { gap: 0.4 });
  const make = (i: number): Set => (L.taught ? workSet(a, i % 2 ? ['scope', 'tray'] : ['polisher', 'papers'], 3) : i % 3 === 1 ? one(a, vac || (i + a.tint) % 2 ? 'vacuum' : 'kiln') : twin(a, G[(i + a.tint) % G.length]));
  spread(a, L, make, L.most + 1, L.taught ? 1.0 : 1.3, L.taught ? 1.0 : 1.4);
  benches(a, G, count(a, 15, 2, 8), walls);
  if (A > 40 && !vac && !L.taught) a.wall(a.m('hood'), walls, 0.6);
}

function heavy(a: Fit, L: Lay) {
  const A = a.area, t = setting(a), walls = L.taught ? L.sides : blankest(a), wb = a.m('workbench');
  const climate = /refrigeration|air conditioning|climate/.test(t), flow = /water resources|fluid|unit operations/.test(t);
  const M: Thing = climate ? 'air' : flow ? 'vat' : 'rig';
  const benches2: Set = [part(wb, 0, wb.d / 2 + 0.01), part(wb, 0, -wb.d / 2 - 0.01, 2)];
  if (A > 30) a.wall(a.m(M), walls, 0.3, { gap: 0.4 });
  spread(a, L, (i) => (L.taught ? workSet(a, i % 2 ? ['meter', 'pc'] : ['balance', 'papers']) : i % 3 === 0 ? one(a, M) : i % 3 === 1 ? benches2 : workSet(a, ['meter', 'pc'], 1, a.m('task'))), L.most, 1.4, 1.5);
  for (let i = 0; i < count(a, 30, 1, 5); i++) a.wall(wb, [walls[i % 2], ...walls], 0.3 + (i >> 1) * 0.3);
  line(a, a.m('tools'), count(a, 40, 1, 3), walls, { each: 1 });
  a.wall(a.m(climate ? 'panel' : 'cylinders'), walls, 0.9);
  line(a, station2(a, 'meter'), count(a, 30, 1, 4), L.sides, { gap: 0.3, each: 2, under: true });
}

function robots(a: Fit, L: Lay) {
  const r = a.m('rover'), arena: Set = [part(r, -0.5, 0, 0), part(r, 0.6, 0.2, 1, { opt: true }), part(a.m('tape'), 0, 0, 0, { y: 0 }), part(a.m('camera'), 1.9, 0.8, 3, { opt: true })];
  if (!L.taught) a.near(arena, a.W / 2, a.D / 2, along(a), 1);
  a.fillIn((i) => workSet(a, i % 2 ? ['maker', 'pc'] : ['robot', 'meter'], 1, a.m('task')), L.most + 1, 1.1);
  line(a, station2(a, 'robot'), count(a, 25, 1, 4), L.sides, { gap: 0.4, each: 2, under: true });
  a.wall(a.m('workbench'), blankest(a), 0.5);
  a.wall(a.m('tools'), blankest(a), 0.8);
  if (!L.taught) a.hang(a.board('board', 2.4), L.sides, 0.5);
}

function hearing(a: Fit, L: Lay) {
  const A = a.area, walls = blankest(a);
  if (!L.taught && A > 14) for (let i = 0; i < (A > 70 ? 2 : 1); i++) a.wall(a.m('soundbooth'), walls, 0.2 + i * 0.6, { gap: 0.3 });
  a.wall(station2(a, 'meter'), walls, 0.5, { under: true });
  if (L.taught) over(a, L, (i) => workSet(a, i % 2 ? ['phones', 'pc'] : ['meter', 'phones']));
  else if (A > 35) a.fillIn((i) => (i % 2 ? [part(a.m('console')), part(a.m('task'), 0, 0.75, 2, { opt: true })] : [...workSet(a, ['phones', 'papers'], 1, a.m('pupil')), part(a.m('mic'), 1.3, 0, 3, { opt: true })]), count(a, 22, 1, 6), 1.1);
  a.wall(a.m('speaker'), L.sides, 0.05, { under: true });
  line(a, bench(a, ['phones', 'pc'], 0), count(a, 20, 1, 5), L.sides, { gap: 0.3, each: 2, under: true });
}

function compute(a: Fit, L: Lay) {
  spread(a, L, () => pod(a, a.area > 40 ? 2 : 1), L.most + 2, 1.2, 1.3);
  line(a, station(a), count(a, 12, 2, 10), L.sides, { gap: 0.1, each: 4, under: true });
  line(a, a.m('server'), count(a, 25, 1, 4), blankest(a));
  a.hang(a.m('display'), blankest(a), 0.5);
  if (!L.taught) a.hang(a.board('board', 2.4), L.sides, 0.5);
}

function design(a: Fit, L: Lay) {
  spread(a, L, (i) => workSet(a, i % 2 ? ['maker', 'papers'] : ['laptop', 'papers'], 2), L.most + 1);
  line(a, a.m('drafting'), count(a, 15, 2, 8), brightest(a), { gap: 0.4, each: 3, under: true });
  line(a, a.m('drawers'), 2, blankest(a), { under: true });
  a.hang(a.m('bulletin'), blankest(a), 0.5);
}

interface Lining { gear: Thing[][]; tall: Thing[]; hang: Thing[];   top?: Thing; up?: Thing | null }
const LINING: Record<Lab, Lining> = {
  wet: { gear: GEAR.bio, tall: ['store', 'rack', 'freezer'], hang: ['paper', 'notes', 'cork'], up: 'reagents' },
  support: { gear: [['spin', 'pc'], ['scope', 'spin'], ['analyzer', 'glass']], tall: ['freezer', 'rack', 'store'], hang: ['paper', 'cork'], up: 'reagents' },
  farm: { gear: [['samples', 'balance'], ['seedlings', 'papers'], ['scope', 'samples']], tall: ['seedrack', 'sacks', 'rack'], hang: ['cork', 'paper'], top: 'prep', up: null },
  food: { gear: [['samples', 'balance'], ['balance', 'papers'], ['analyzer', 'samples']], tall: ['trayrack', 'rack', 'store'], hang: ['cork', 'paper'], top: 'prep', up: null },
  sensory: { gear: [['chop', 'papers']], tall: ['store', 'rack'], hang: ['cork'], top: 'prep', up: null },
  animals: { gear: [['balance', 'papers'], ['scope', 'glass']], tall: ['cage', 'rack', 'store'], hang: ['paper', 'cork'], top: 'prep', up: null },
  scope: { gear: [['analyzer', 'pc'], ['scope', 'pc']], tall: ['store', 'server'], hang: ['paper', 'cork'], up: null },
  optics: { gear: [['meter', 'pc'], ['meter', 'meter']], tall: ['server', 'store', 'cylinders'], hang: ['paper', 'cork'], up: null },
  materials: { gear: [['furnace', 'tray'], ['polisher', 'scope'], ['analyzer', 'pc']], tall: ['store', 'cylinders', 'rack'], hang: ['paper', 'notes'], up: null },
  heavy: { gear: [['meter', 'pc'], ['meter', 'papers']], tall: ['rack', 'tools', 'store'], hang: ['paper', 'board'] },
  robots: { gear: [['robot', 'pc'], ['meter', 'pc']], tall: ['rack', 'tools'], hang: ['paper', 'board'] },
  hearing: { gear: [['phones', 'pc'], ['meter', 'pc']], tall: ['files', 'books'], hang: ['foam'], up: 'foam' },
  compute: { gear: [['pc'], ['pc', 'papers']], tall: ['server', 'books'], hang: ['paper', 'cork'], up: null },
  design: { gear: [['laptop', 'papers'], ['maker', 'papers']], tall: ['books', 'rack'], hang: ['art', 'art2', 'art3'], up: null },
  dry: { gear: [['meter', 'pc'], ['pc', 'papers'], ['meter', 'meter']], tall: ['rack', 'tools', 'store'], hang: ['paper', 'cork', 'board'] },
  human: { gear: [['pc'], ['pc', 'papers']], tall: ['books', 'files'], hang: ['art', 'cork', 'art2'] },
  field: { gear: [['scope', 'tray'], ['tray', 'papers']], tall: ['drawers', 'rack', 'drawers'], hang: ['paper', 'cork'] },
  motion: { gear: [['pc', 'meter']], tall: ['store', 'files'], hang: ['paper', 'cork'] },
  clinical: { gear: [['pc', 'papers']], tall: ['store', 'cart'], hang: ['paper', 'cork'] },
  imaging: { gear: [['pc']], tall: ['store'], hang: ['paper'] },
  clean: { gear: [['scope', 'pc'], ['scope', 'meter']], tall: ['store', 'rig'], hang: ['paper'] },
  anatomy: { gear: [['scope', 'scope']], tall: ['store', 'cart'], hang: ['paper', 'notes'] },
  testing: { gear: [['meter', 'pc']], tall: ['panel', 'rack', 'tools'], hang: ['paper'] },
  growth: { gear: [['seedlings', 'pc']], tall: ['chamber', 'rack'], hang: ['paper'] },
  livestock: { gear: [['papers']], tall: ['store', 'cart'], hang: ['paper'] },
};

function seatClass(a: Fit, cap: number, kind: Lab) {
  const short = () => cap * 0.85 - a.seats;
  if (short() <= 0) return;
  const g: Thing = /^(dry|heavy|optics|robots)$/.test(kind) ? 'meter' : /^(human|compute|design)$/.test(kind) ? 'laptop' : kind === 'field' ? 'tray' : kind === 'farm' ? 'samples' : kind === 'hearing' ? 'phones' : 'scope';
  const t = a.m('worktable'), c = a.m('pupil');
  a.budget = Math.max(a.budget, a.items.length + cap * 2);
  a.fillIn(() => [...tableSet(t, c, { per: 2 }), ...atop(a.m(g), t)], Math.ceil(short() / 4), 0.7);
  if (short() > 0) a.fillIn(() => twin(a, [g], 2), Math.ceil(short() / 4), 0.6);
  if (short() > 0) a.line(() => bench(a, [g], 0, 2), Math.ceil(short() / 2), { each: 4, between: 0.6, clear: 0.7, skip: a.feature });
}

function dressWalls(a: Fit, kind: Lab, taught: boolean) {
  const A = a.r.area, L: Lining = kind === 'materials' && clay(a) ? { gear: [['ware', 'tray'], ['furnace', 'ware']], tall: ['warerack', 'store'], hang: ['paper', 'cork'], up: null } : LINING[kind], t = `${text(a)} ${a.f.L.name ?? ''} ${a.about}`.toLowerCase();
  const gear = kind === 'wet' ? GEAR[benchOf(WET.test(text(a)) ? text(a) : t)] : L.gear;
  const dense = a.share < 0.9, most = clamp(Math.round((A / (dense ? 16 : 11)) * a.share), 2, dense ? 6 : 14);
  const short = () => taught && a.seats < (a.r.src.capacity ?? 0);
  const hang = (i: number): Bit => { const k = L.hang[(i + a.tint) % L.hang.length]; return k === 'notes' || k === 'board' ? (a.count('whiteboard') || a.items.some((q) => q.src === 'labgear:sketch') ? a.m('paper') : a.board(k, 2)) : a.m(k); };
  a.budget = Math.max(a.budget, a.items.length + most * 4 + 8);
  a.line((i, glazed) => {
    const k = (i + a.tint) % 5;
    if (k >= (dense ? 2 : 3) && !glazed && !short()) return [part(a.m(L.tall[(i + Math.floor(i / 5)) % L.tall.length]))];
    const g = dense ? gear[i % gear.length].filter((g) => g !== 'scope' && g !== 'maker').slice(0, 1) : gear[i % gear.length];
    return L.top ? counter(a, L.top, g, short()) : bench(a, g, short() || kind === 'human' ? 0 : dense ? 1 : i);
  }, most, { each: 4, between: dense ? 1.6 : 0.8, clear: 0.9, skip: taught ? a.feature : undefined, over: (i) => (L.up !== null && i % (dense ? 3 : 2) === 0 ? raised(a.m(L.up ?? 'ledge'), L.up === 'foam' ? 1.25 : 1.45) : null) });
  if (!dense && A > 15) a.line((i, glazed) => (glazed ? null : [part(a.m(L.tall[i % L.tall.length]))]), clamp(Math.round(A / 25), 1, 4), { each: 2, between: 2, clear: 0.9, skip: taught ? a.feature : undefined });
  a.hangRound(hang, clamp(Math.round(A / 22), 1, dense ? 3 : 6) * (kind === 'hearing' ? 2 : 1), kind === 'hearing' ? 1.6 : 3.5);
}

const LABS: Record<Lab, (a: Fit, L: Lay) => void> = { farm, food, sensory, animals, scope, optics, materials, heavy, robots, hearing, compute, design, clean, anatomy, testing, growth, livestock, wet, support, dry, human, field: geology, motion, clinical, imaging };

export function lab(a: Fit, kind: Lab) {
  const taught = a.r.src.kind === 'teaching_lab';
  a.sketches = true;
  const cap = taught ? a.r.src.capacity ?? 0 : 0;
  const most = Math.max(count(a, kind === 'wet' ? 22 : kind === 'dry' ? 18 : 22, 1, kind === 'wet' ? 18 : 24), Math.min(24, Math.ceil(cap / 5)));
  let sides = order(a);
  if (taught) {
    front(a);
    sides = [1, 3, 2];
    a.hang(a.board(kind === 'wet' ? 'notes' : 'board', a.W - 1.2), [0, 1, 3]);
    if (a.D > 7 && a.W > 5) a.near([part(a.m('teacher'))], a.W / 2, 1.5, [0], 0.5, 2);
    a.hang(raised(a.m('clock'), Math.min(2.3, a.r.h - 0.45)), [0], 0.9);
  }
  LABS[kind](a, { v0: taught ? (a.D > 7 ? 2.8 : 1.6) : undefined, most, taught, sides });
  const main = a.box, rot = a.rot;
  for (const q of a.annexes(12)) {
    a.within(q);
    LABS[kind === 'imaging' || kind === 'scope' ? 'compute' : kind](a, { most: count(a, 24, 1, 8), taught: false, sides: order(a) });
  }
  a.box = main; a.face(rot);
  if (cap && /^(wet|dry|field|human|farm|optics|materials|heavy|robots|hearing|compute|design)$/.test(kind)) seatClass(a, cap, kind);
  if (!/anechoic/.test(text(a))) dressWalls(a, kind, taught);
  if (!a.items.some((i) => /bench|table|desk/.test(i.kind))) a.wall(desk(a, true), SIDES, 0.5, { under: true }) ?? a.wall(carrel(a), SIDES, 0.5, { under: true });
  a.sit(a.r.area > 80 ? 2 : a.r.area > 20 && a.R() < 0.6 ? 1 : 0);
}
