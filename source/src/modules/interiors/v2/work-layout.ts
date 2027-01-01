import type { XZ } from '../../../core/data.ts';
import { foot } from '../gen/spacing.ts';
import { clamp, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { WHITE, YELLOW, axis, inward, type Axis, type Kit, type Run, type Yard } from './work-floor.ts';
import type { Job } from './work-kinds.ts';
import { pieceOf, sizeOf, type Piece } from './work-models.ts';
import { rows } from './work-rows.ts';

const q1 = (v: number) => Math.floor(v * 5) / 5;
const cycle = <T>(l: T[], i: number) => l[i % l.length];
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const budget = (Y: Yard, n: number) => Math.round(n * (Y.low ? 0.5 : 1));

function fit(Y: Yard, p: Piece, h = sizeOf(p)[1]): Kit {
  const [w, , d] = sizeOf(p);
  return Y.kit(p, [w, Math.max(0.9, Math.min(h, q1(Y.clear))), d]);
}
const shelf = (Y: Yard, J: Job) => fit(Y, J.archive ? 'archive' : 'shelving', Y.r.h > 3.6 ? 2.4 : 2.1);
const bench = (Y: Yard, run?: Run, t = 0) => (run && run.sillAt(t, t + 2) < 1.9 ? Y.kit('bench', [2, 0.92, 0.8]) : fit(Y, 'bench'));
const real = (Y: Yard, id: string, kind: string) => (Y.low ? null : Y.model(`furn_util_${id}`, kind));

const byDoor = (Y: Yard, runs: Run[], far = false) => {
  const at = Y.door?.at ?? rCenter(Y.r.inner), d = (q: Run) => dist(at, q.at(q.len / 2, 0));
  return [...runs].sort((a, b) => (far ? d(b) - d(a) : d(a) - d(b)));
};

function lineWalls(Y: Yard, k: Kit, most: number, runs = Y.runs(k.w), front = 1.3) {
  let n = 0;
  const blank = (run: Run, t: number) => k.h <= 1.3 || run.sillAt(t, t + k.w) >= Math.min(k.h, 1.5);
  for (const run of runs) for (let t = 0; n < most && t + k.w <= run.len + 0.01;) {
    if (blank(run, t) && Y.lean(run, k, t + k.w / 2, front, n % 6)) { n++; t += k.w + 0.04; } else t += 0.5;
  }
  const short = Math.ceil(most / 2);
  for (const run of runs) if (n < short && run.sill < 1.5) n += Y.line(run, () => k, short - n, { front, gap: 0.04 });
  return n;
}

function block(Y: Yard, A: Axis, a: number, c: number, na: number, nc: number, k: Kit, seed: number, fill = 0.8) {
  const pa = k.w + 0.15, pc = k.d + 0.15, q = A.rect(a - (na * pa) / 2 - 0.15, a + (na * pa) / 2 + 0.15, c - (nc * pc) / 2 - 0.15, c + (nc * pc) / 2 + 0.15);
  if (!Y.free(q, 1.2) || !Y.inside(inset(q, -1.2))) return false;
  for (let i = 0; i < na; i++) for (let j = 0; j < nc; j++) {
    const v = Y.rand(seed * 31 + i * 7 + j);
    if (v < fill || (i === 0 && j === 0)) Y.put(k.at(A.pt(a + (i - (na - 1) / 2) * pa, c + (j - (nc - 1) / 2) * pc), A.pt(0, -1), Math.floor(v * 60) % 6));
  }
  Y.outline(q);
  Y.taken.push(q);
  return true;
}

function blocks(Y: Yard, box: Rect, kits: Kit[], most: number, o: { na?: number; nc?: number; aisle?: number; fill?: number } = {}) {
  const A = axis(rw(box) >= rd(box)), [a0, a1, c0, c1] = A.span(box), k = kits[0], na = o.na ?? 3, nc = o.nc ?? 2, aisle = o.aisle ?? 2.4;
  const L = na * (k.w + 0.15) + 0.3, D = nc * (k.d + 0.15) + 0.3;
  const ma = Math.floor((a1 - a0 - aisle) / (L + aisle)), mc = Math.floor((c1 - c0 - aisle) / (D + aisle));
  if (ma < 1 || mc < 1) return 0;
  const sa = (a1 - a0) / ma, sc = (c1 - c0) / mc;
  let n = 0;
  for (let i = 0; i < ma; i++) for (let j = 0; j < mc && n < most; j++) if (block(Y, A, a0 + (i + 0.5) * sa, c0 + (j + 0.5) * sc, na, nc, cycle(kits, i + j), i * 13 + j, o.fill)) n++;
  return n;
}

function split(Y: Yard, depth: number): { front: Rect; back: Rect; A: Axis } {
  const A = Y.long, [a0, a1, c0, c1] = A.span(Y.r.inner), high = !!Y.door && A.of(Y.door.at)[0] > (a0 + a1) / 2;
  return high ? { A, front: A.rect(a1 - depth, a1, c0, c1), back: A.rect(a0, a1 - depth, c0, c1) } : { A, front: A.rect(a0, a0 + depth, c0, c1), back: A.rect(a0 + depth, a1, c0, c1) };
}

function island(Y: Yard, k: Kit, box: Rect, A: Axis, gap = 1.3, tint = 0) {
  const [a0, a1, c0, c1] = A.span(box);
  for (const u of [0.5, 0.3, 0.7, 0.2, 0.8]) for (const v of [0.5, 0.3, 0.7, 0.2, 0.8]) {
    const it = k.at(A.pt(a0 + (a1 - a0) * u, c0 + (c1 - c0) * v), A.pt(0, -1), tint);
    if (Y.inside(inset(foot(it), -gap)) && Y.put(it, gap)) return it;
  }
  return undefined;
}

function extras(Y: Yard, J: Job) {
  const runs = Y.runs(1);
  const one = (w: string, k: () => Kit | null, n = 1) => { if (!J.has.has(w)) return; const kit = k(); if (kit) for (let i = 0; i < n; i++) Y.anywhere(kit, runs); };
  const has = (p: string) => Y.items.some((i) => pieceOf(i) === p || i.src === p || i.model?.includes(p));
  if (!has('bench') && !has('workbench')) one('workbench', () => real(Y, 'workbench', 'workbench') ?? bench(Y));
  one('tool_cabinet', () => real(Y, 'tool_cabinet', 'cabinet') ?? Y.kit('chest'));
  one('storage_cabinet', () => real(Y, 'storage_cabinet', 'cabinet') ?? Y.stock('cabinet'), 2);
  one('flat_file', () => real(Y, 'flat_file', 'cabinet'), 2);
  one('filing_cabinet', () => Y.model('furn_acad_filing_cabinet', 'cabinet') ?? Y.stock('cabinet'), 3);
  one('lockers', () => Y.named('lockers') ?? Y.stock('lockers'));
  one('book_cart', () => real(Y, 'book_cart', 'custom'), 2);
  one('folding_table', () => real(Y, 'folding_table', 'table') ?? Y.kit('table'));
  one('prep_table', () => Y.model('furn_com_prep_table', 'prep_table') ?? Y.kit('table'));
  one('hvac_unit', () => real(Y, 'hvac_unit', 'machine'), 2);
  one('trash_bin', () => Y.model('furn_acad_trash_bin', 'trash'));
  if (J.has.has('desk') || J.has.has('computer_workstation')) {
    const desk = Y.named('desk');
    if (desk && Y.anywhere(desk, runs, 1.6)) {
      const it = Y.items[Y.items.length - 1], n: XZ = [-Math.sin(it.yaw), -Math.cos(it.yaw)], chair = Y.named('office_chair');
      const pc = Y.f.opts.modelOf?.('computer', 'computer', Y.r, 0);
      if (pc) { const [w, h, d] = pc.def.size; Y.items.push({ kind: 'computer', src: 'computer', x: it.x, z: it.z, y: it.h, yaw: it.yaw, w, h, d, solid: false, tint: 0, room: Y.r.i, model: pc.key }); }
      if (chair) Y.items.push({ ...chair.at([it.x + n[0] * (it.d / 2 + 0.35), it.z + n[1] * (it.d / 2 + 0.35)], [-n[0], -n[1]]), solid: false, seat: true });
    }
  }
}

function crew(Y: Yard, n: number, prefer: string[] = []) {
  const list = Y.items.filter((i) => i.solid && i.y === 0 && i.kind !== 'parked_car'), liked = list.filter((i) => prefer.includes(pieceOf(i) ?? i.kind));
  const from = liked.length ? liked : list;
  for (let i = 0; i < 12 && Y.npcs.length < n && from.length; i++) Y.worker(from[Math.floor(Y.rand(900 + i) * from.length)]);
}

function warehouse(Y: Yard, J: Job) {
  const r = Y.r, h = q1(clamp(Y.clear, 2.2, 9)), k = Y.kit('rack', [2.7, h, 1.1]), big = clamp((r.area - 200) / 1500, 0, 1);
  const len = Math.max(rw(r.inner), rd(r.inner)), stage = r.area > 350 && len > 24 ? clamp(len * 0.18, 7, 12) : 0;
  const { front, back, A } = split(Y, stage);
  const G = { aisle: 2.6 + big * 0.6, edge: 2 + big, side: 2 + big * 0.8, longest: 27, least: 2, pair: true, most: budget(Y, 320) };
  if (stage) {
    Y.hold(back);
    const t = island(Y, Y.kit('table'), front, A, 1.5, 1);
    Y.worker(t);
    blocks(Y, inset(front, 0.5), [Y.kit('load'), real(Y, 'pallet', 'crates') ?? Y.kit('load', [1.2, 0.9, 1]), Y.kit('load', [1.2, 1.5, 1])], 4, { na: 2, nc: 2, aisle: 2.2, fill: 0.7 });
    Y.held.pop();
  }
  const n = rows(Y, k, G, { box: stage ? back : undefined, paint: true });
  if (n < 4) return store(Y, J);
  if (n > 0 && n < G.most * 0.8) lineWalls(Y, k, Math.min(24, G.most - n), Y.runs(8.1).filter((q) => q.sill >= 1.5), G.aisle);
  if (J.has.has('storage_shelf') || !stage) lineWalls(Y, shelf(Y, J), 8, byDoor(Y, Y.runs(3.6)), 1.6);
  extras(Y, J);
  crew(Y, r.area > 1200 ? 3 : r.area > 400 ? 2 : 1);
}

function store(Y: Yard, J: Job) {
  const r = Y.r, k = shelf(Y, J), runs = Y.runs(k.w), most = budget(Y, 110);
  extras(Y, J);
  if (r.area > 140) island(Y, Y.kit('table', [2, 0.92, 1]), split(Y, 8).front, Y.long, 1.4, 1);
  const walls = lineWalls(Y, k, Math.round(most * 0.5), runs);
  const n = rows(Y, k, { aisle: r.area > 250 ? 1.8 : 1.6, edge: 1.7, side: walls ? 2.4 : 1.6, longest: 12, least: 2, pair: true, gap: 0.04, most: most - walls });
  if (!n && r.area > 60) blocks(Y, r.inner, [Y.kit('load')], 3, { na: 2, nc: 1, aisle: 2.2 });
  if (r.area > 150) crew(Y, 1, ['table']);
}

function bulk(Y: Yard, J: Job, kits: Kit[]) {
  const r = Y.r;
  extras(Y, J);
  if (J.has.has('storage_shelf') || J.trade === 'feed') lineWalls(Y, shelf(Y, J), 6, byDoor(Y, Y.runs(3.6), true));
  const box = inset(r.inner, Y.taken.length ? 0.8 : 0), narrow = Math.min(rw(box), rd(box)) < 11;
  const n = blocks(Y, box, kits, budget(Y, 20), { na: r.area > 250 ? 4 : 3, nc: narrow ? 2 : 3, aisle: narrow ? 1.8 : 2.6 });
  if (n < 3) lineWalls(Y, kits[0], 12);
  crew(Y, 1);
}

function hay(Y: Yard) {
  const h = Y.clear >= 2.3 ? 1.9 : Y.clear >= 1.8 ? 1.52 : 1.14, k = Y.kit('hay', [2, h, 1]), low = Y.kit('hay', [2, 0.76, 1]);
  const n = rows(Y, k, { aisle: 1.8, edge: 1.6, side: 1.2, longest: 10, least: 2, pair: true, gap: 0.05, most: budget(Y, 60) }, { pick: (i, row) => ((i + row) % 5 === 4 ? low : k) });
  if (!n) lineWalls(Y, k, 12);
  const bale = real(Y, 'hay_bale', 'crates');
  if (bale) Y.anywhere(bale, byDoor(Y, Y.runs(1.5)));
}

function dock(Y: Yard, J: Job) {
  const r = Y.r, A = Y.long, [a0, a1, c0, c1] = A.span(r.inner), wide = c1 - c0;
  extras(Y, J);
  const side = (s: number) => r.doors.filter((d) => Math.abs(A.of(d.at)[1] - (s < 0 ? c0 : c1)) < 1.5).length;
  const s = side(1) > side(-1) ? 1 : -1, wall = s < 0 ? c0 : c1, lane = clamp(wide - 5, 2.6, 6), deep = clamp(wide - lane - 2.2, 0.3, 2.6);
  const loads = [Y.kit('load'), Y.kit('load', [1.2, 1.5, 1]), real(Y, 'pallet', 'crates') ?? Y.kit('load', [1.2, 0.9, 1])];
  let n = 0;
  for (let a = a0 + 2.5, i = 0; a < a1 - 2.4 && n < budget(Y, 14); a += 0.5) {
    const c = wall - s * (deep + lane / 2), q = A.rect(a - 1.5, a + 1.5, c - lane / 2, c + lane / 2);
    if (!Y.free(q, 0.6)) continue;
    Y.outline(q);
    const per = Math.floor((lane - 0.2) / 1.3), some = i % 4 === 3 ? 0 : 0.45 + Y.rand(i) * 0.5;
    for (let j = 0; j < per; j++) for (const o of [-0.68, 0.68]) if (Y.rand(i * 50 + j * 3 + o * 2) < some) Y.put(cycle(loads, i + j).at(A.pt(a + o, c + s * (lane / 2 - 0.7 - j * 1.3)), A.pt(0, -s), (i + j) % 6));
    Y.taken.push(q); n++; i++; a += 3.9;
  }
  if (n < 2 && !blocks(Y, r.inner, loads, 6, { na: 2, nc: 2 })) lineWalls(Y, loads[0], 8);
  if (wide > 10) island(Y, Y.kit('table'), r.inner, A, 1.6, 1);
  lineWalls(Y, shelf(Y, J), 6, byDoor(Y, Y.runs(3.6), true), 1.6);
  crew(Y, r.area > 300 ? 2 : 1);
}

function mail(Y: Yard, J: Job) {
  const r = Y.r, A = Y.long, k = fit(Y, 'mail'), [a0, a1, c0, c1] = A.span(r.inner);
  extras(Y, J);
  lineWalls(Y, shelf(Y, J), 16, byDoor(Y, Y.runs(3.6), true), 1.6);
  const { front, back } = split(Y, clamp((a1 - a0) * 0.25, 5, 12));
  blocks(Y, front, [Y.kit('load'), Y.kit('load', [1.2, 0.9, 1])], 6, { na: 2, nc: 2, aisle: 2.2, fill: 0.7 });
  rows(Y, k, { aisle: 2.4, edge: 2.6, side: c1 - c0 > 12 ? 2.8 : 1.8, longest: 11, least: 2, pair: true, gap: 0.1, most: budget(Y, 160) }, { box: back });
  crew(Y, r.area > 600 ? 4 : 2, ['mail']);
}

function shop(Y: Yard, J: Job) {
  const r = Y.r, runs = Y.runs(2), A = Y.long, most = clamp(Math.round(r.area / 30), 3, 18);
  const good = real(Y, 'workbench', 'workbench'), chest = real(Y, 'tool_cabinet', 'cabinet') ?? Y.kit('chest');
  const machines: Kit[] = J.craft === 'metal' ? [Y.kit('lathe'), Y.kit('drill'), Y.kit('lathe')] : J.craft === 'light' ? [Y.kit('drill')] : [Y.kit('drill'), Y.kit('lathe')];
  const rig = J.has.has('test_rig') ? real(Y, 'test_rig', 'machine') : null;
  if (rig) machines.unshift(rig);
  let n = 0;
  for (const run of runs.slice(0, r.area > 400 ? 4 : 2)) {
    n += Y.line(run, (i, t) => (i % 3 === 2 ? (n + i < 6 ? chest : Y.kit('chest')) : i === 0 && good && run.sillAt(t, t + good.w) >= good.h ? good : bench(Y, run, t)), Math.min(most - n, 6), { gap: 0.3, front: 1.6, from: 0.4 });
  }
  let m = 0;
  const want = J.craft === 'light' ? 1 : clamp(Math.round(r.area / 80), 1, 5);
  for (const run of runs) if (m < want) m += Y.line(run, (i) => cycle(machines, m + i), want - m, { gap: 1.2, front: 1.8, from: 0.5 });
  if (J.craft !== 'light') lineWalls(Y, fit(Y, 'stock'), r.area > 300 ? 3 : 2, byDoor(Y, runs, true), 1.6);
  lineWalls(Y, shelf(Y, J), clamp(Math.round(r.area / 45), 3, 8), byDoor(Y, runs, true), 1.6);
  const cab = real(Y, 'storage_cabinet', 'cabinet');
  if (cab) Y.anywhere(cab, byDoor(Y, runs, true));
  extras(Y, J);
  const [a0, a1, c0, c1] = A.span(r.inner), floor: Kit[] = J.craft === 'wood' ? [Y.kit('saw'), Y.kit('table'), Y.kit('table')] : J.craft === 'metal' ? [Y.kit('table'), Y.kit('lathe'), Y.kit('table')] : [Y.kit('table')];
  const pa = 4.8, pc = 4.2, ma = Math.max(1, Math.floor((a1 - a0 - 1.5) / pa)), mc = Math.max(1, Math.floor((c1 - c0 - 2) / pc));
  let t = 0;
  for (let i = 0; i < ma; i++) for (let j = 0; j < mc && t < budget(Y, 16); j++) {
    const k = cycle(floor, i + j), it = k.at(A.pt((a0 + a1) / 2 + (i - (ma - 1) / 2) * pa, (c0 + c1) / 2 + (j - (mc - 1) / 2) * pc), A.pt(0, -1), J.craft === 'wood' ? 0 : J.craft === 'metal' ? 2 : (i + j) % 3);
    const q = inset(foot(it), -0.5);
    if (Y.inside(inset(q, -1.2)) && Y.put(it, 1.6)) { Y.outline(q); t++; }
  }
  if (!t) island(Y, Y.kit('table'), r.inner, A, 1.5);
  if (r.area > 150) blocks(Y, split(Y, 10).front, [Y.kit('load')], 1, { na: 2, nc: 1, aisle: 1.6 });
  crew(Y, r.area > 300 ? 2 : 1, ['bench', 'table', 'workbench']);
}

interface Bay { A: Axis; a: number; c: number; w: number; l: number; s: number }

function bays(Y: Yard, w: number, l: number, back: number, most: number): Bay[] {
  const r = Y.r;
  const lay = (A: Axis) => {
    const [a0, a1, c0, c1] = A.span(r.inner), depth = a1 - a0, out: Bay[] = [];
    if (depth < l + 0.4) return out;
    const doors = (at: number) => r.doors.filter((d) => d.kind === 'exit' && Math.abs(A.of(d.at)[0] - at) < 1.5).length;
    const s = doors(a1) > doors(a0) ? -1 : 1, near = s > 0 ? a0 : a1, far = s > 0 ? a1 : a0;
    const two = depth >= 2 * l + back + 7, lead = Math.max(0.2, depth - l - back);
    const count = Math.floor((c1 - c0 - 0.6) / w), start = c0 + (c1 - c0 - count * w) / 2;
    const lines: [number, number][] = two ? [[far - s * (back + l / 2), s], [near + s * (Math.max(back, 2.8) + l / 2), -s]] : [[near + s * (lead + l / 2), s]];
    for (const [a, dir] of lines) for (let i = 0; i < count; i++) {
      const c = start + (i + 0.5) * w, q = A.rect(a - l / 2, a + l / 2, c - w / 2 + 0.3, c + w / 2 - 0.3);
      if (Y.inside(q) && !Y.taken.some((z) => overlaps(z, q))) out.push({ A, a, c, w, l, s: dir });
    }
    return out;
  };
  const exits = r.doors.filter((d) => d.kind === 'exit'), x = exits.filter((d) => Math.abs(d.n[0]) > 0.7).length, z = exits.filter((d) => Math.abs(d.n[1]) > 0.7).length;
  const first = x !== z ? axis(x > z) : axis(!Y.long.X), one = lay(first), two = lay(axis(!first.X));
  return (two.length > one.length * 1.5 ? two : one).slice(0, most);
}

function bodyIn(Y: Yard, J: Job, b: Bay) {
  if (!J.cars) return undefined;
  const car = Y.stock('parked_car');
  const sizes = J.cars.w > 2.3 ? [[J.cars.w, J.cars.l]] : [[J.cars.w, J.cars.l], [1.9, 4.6]];
  for (const [w, d] of sizes) for (const o of [0, 0.5, -0.5, 1, -1]) for (const e of [0, 0.5, -0.5]) {
    const it = { ...car.at(b.A.pt(b.a + b.s * o, b.c + e), b.A.pt(b.s, 0)), w, d };
    if (Y.canDrive(it)) return it;
  }
  return undefined;
}

function garage(Y: Yard, J: Job) {
  const r = Y.r, deep = Math.min(rw(r.inner), rd(r.inner));
  const tall = Y.model('furn_util_car_lift', 'custom'), lift = !J.lifts ? null : tall && tall.h <= Y.clear + 0.5 ? tall : r.h >= 3.4 ? Y.kit('lift', [3.6, q1(clamp(Y.clear + 0.3, 3, 3.6)), 2.2]) : null;
  const long = J.cars ? J.cars.l + 0.4 : 5.8;
  const list = bays(Y, Math.max(lift ? 4.8 : 3.6, (J.cars?.apart ?? 0) + 0.2), J.cars ? clamp(deep - 1.6, 5.2, long) : clamp(deep - 2.4, 4.8, 5.8), deep < 9 ? 1.2 : 2.1, 16);
  const chest = real(Y, 'tool_cabinet', 'cabinet') ?? Y.kit('chest');
  const bodies = list.map((b) => bodyIn(Y, J, b));
  let want = J.cars ? (lift ? Math.min(J.cars.most, Math.max(1, Math.floor(list.length / 2))) : list.length) : 0;
  const parked = new Set<number>(), every = lift ? Math.max(2, Math.floor(list.length / Math.max(1, want))) : 1;
  for (const pass of [0, 1]) list.forEach((_, i) => {
    if (want > 0 && bodies[i] && !parked.has(i) && (pass || i % every === every - 1) && Y.drive({ ...bodies[i]!, tint: i })) { parked.add(i); want--; }
  });
  if (J.cars && (!parked.size || (lift && parked.size === list.length))) { Y.defer = true; return; }
  const spot = (b: Bay, o: number) => lift!.at(b.A.pt(b.a + b.s * o, b.c), b.A.pt(b.s, 0));
  const room = (o: number) => list.filter((b, i) => !parked.has(i) && Y.canPark(spot(b, o))).length;
  const off = lift ? [0, 0.5, 1].reduce((m, o) => (room(o) > room(m) ? o : m), 0) : 0;
  list.forEach((b, i) => {
    const { A, a, c, w, l, s } = b;
    for (const e of [-1, 1]) Y.paint(A.rect(a - l / 2, a + l / 2, c + e * (w / 2 - 0.2) - 0.05, c + e * (w / 2 - 0.2) + 0.05));
    Y.paint(A.rect(a + s * (l / 2), a + s * (l / 2 - 0.1), c - w / 2 + 0.25, c + w / 2 - 0.25));
    if (lift && !parked.has(i)) [off, 0, 0.5, 1, -0.5].some((o) => Y.park(spot(b, o)));
    Y.taken.push(A.rect(a - l / 2 + 0.2, a + l / 2 - 0.2, c - w / 2 + 0.4, c + w / 2 - 0.4));
  });
  list.forEach((b, i) => {
    const { A, a, c, l, s } = b, [a0, a1] = A.span(r.inner), wall = s > 0 ? a1 : a0, k = i % 2 ? chest : Y.kit('bench', [2, 1.9, 0.8]);
    if (Math.abs(wall - (a + s * (l / 2))) > 4) return;
    [0, 1, -1].some((o) => Y.put(k.at(A.pt(wall - s * (k.d / 2 + 0.15), c + o), A.pt(-s, 0), i % 3)));
  });
  const runs = Y.runs(1.2);
  if (!Y.items.some((i) => pieceOf(i) === 'bench')) Y.anywhere(real(Y, 'workbench', 'workbench') ?? bench(Y), runs, 1) || Y.anywhere(bench(Y), runs, 1);
  if (J.lifts || J.has.has('car_lift') || /tire|tyre|auto/i.test(`${Y.f.b.name} ${Y.f.L.kind}`)) lineWalls(Y, fit(Y, 'tires'), clamp(Math.round(r.area / 120), 1, 4), byDoor(Y, runs, true));
  extras(Y, J);
  lineWalls(Y, shelf(Y, J), clamp(Math.round(r.area / 100), 1, 5), runs, 1);
  Y.anywhere(Y.kit('drums'), runs);
  crew(Y, r.area > 400 ? 2 : 1, ['bench', 'chest', 'workbench', 'cabinet']);
}

function shed(Y: Yard, J: Job) {
  const r = Y.r, deep = Math.min(rw(r.inner), rd(r.inner));
  const list = bays(Y, J.cars ? 4.8 : 4.4, clamp(deep - 3, J.cars ? 6.4 : 5, 8), 2.4, 12);
  const stock = J.has.has('hay_bale') ? [Y.kit('hay'), Y.kit('sacks')] : [Y.kit('load'), Y.kit('sacks'), Y.kit('drums')];
  list.forEach((b, i) => {
    const { A, a, c, w, l, s } = b, q = A.rect(a - l / 2, a + l / 2, c - w / 2 + 0.3, c + w / 2 - 0.3);
    const stocked = (i % (J.cars ? 3 : 2) === (J.cars ? 2 : 1)) || (list.length < 3 && i === list.length - 1);
    Y.outline(q, stocked ? WHITE : YELLOW);
    const body = stocked ? undefined : bodyIn(Y, J, b);
    if (body) Y.drive({ ...body, tint: i });
    if (stocked) {
      const k = cycle(stock, Math.floor(i / 2));
      for (let j = 0; j < Math.floor((l - 1) / (k.d + 0.2)) && j < 4; j++) for (const o of k.w > 1.6 ? [0] : [-0.75, 0.75]) Y.put(k.at(A.pt(a + s * (l / 2 - 0.3 - k.d / 2 - j * (k.d + 0.2)), c + o), A.pt(-s, 0), (i + j) % 6));
    }
    Y.taken.push(q);
  });
  const runs = Y.runs(1.5);
  extras(Y, J);
  if (J.has.has('pallet_rack') && Y.clear > 2.4) lineWalls(Y, Y.kit('rack', [2.7, q1(Math.min(Y.clear, 4.5)), 1.1]), 8, runs, 2.4);
  if (!Y.items.some((i) => /bench/.test(i.src ?? ''))) Y.anywhere(bench(Y), runs);
  lineWalls(Y, shelf(Y, J), clamp(Math.round(r.area / 80), 2, 8), runs);
  if (!list.length) blocks(Y, r.inner, stock, 4, { na: 2, nc: 2 });
  crew(Y, 1, ['bench', 'workbench']);
}

function barn(Y: Yard, J: Job) {
  const r = Y.r, A = Y.long, [a0, a1, c0, c1] = A.span(r.inner), wide = c1 - c0, stalls = J.trade === 'stalls';
  const aisle = clamp(wide * 0.22, 2.4, 3.6), pen = stalls ? null : real(Y, 'animal_pen', 'custom');
  const k = stalls ? Y.kit('stall') : pen ?? Y.kit('pen', [3.6, 1.4, q1(clamp((wide - aisle) / 2 - 0.2, 2.6, 4.2))]), d = k.d;
  const unit = 2 * d + aisle, groups = Math.max(1, Math.floor((wide + 0.2) / unit)), lines: [number, number][] = [];
  if (wide < 2 * d + 2.2) lines.push([c1 - d / 2 - 0.15, -1]);
  else for (let g = 0; g < groups; g++) {
    const mid = c0 + ((g + 0.5) * wide) / groups, half = groups === 1 ? Math.min(wide / 2 - d - 0.15, stalls ? 1.8 : 2.4) : aisle / 2;
    lines.push([mid - half - d / 2, 1], [mid + half + d / 2, -1]);
    Y.hold(A.rect(a0, a1, mid - half + 0.05, mid + half - 0.05));
  }
  const end = 1.8, span = a1 - a0 - 2 * end, per = Math.max(3, Math.floor((stalls ? 14 : 15) / k.w)), total = Math.floor(span / k.w);
  const segs = Math.max(1, Math.ceil(total / per)), each = Math.floor((span - (segs - 1) * 2.2) / segs / k.w), used = segs * each * k.w + (segs - 1) * 2.2;
  const most = budget(Y, stalls ? 120 : 40);
  let n = 0;
  for (let g = 0; g < segs; g++) for (let i = 0; i < each; i++) for (const [c, s] of lines) {
    if (n >= most) break;
    const a = (a0 + a1 - used) / 2 + g * (each * k.w + 2.2) + (i + 0.5) * k.w;
    if (Y.put(k.at(A.pt(a, c), A.pt(0, s), (i + g) % 4))) n++;
  }
  const runs = Y.runs(1.5);
  extras(Y, J);
  lineWalls(Y, Y.kit('hay', [2, 1.14, 1]), 3, byDoor(Y, runs, true));
  const bale = real(Y, 'hay_bale', 'crates');
  if (bale) Y.anywhere(bale, runs);
  if (n && r.area > 120) {
    const p = A.pt(a0 + (a1 - a0) * 0.4, lines.length > 1 ? (lines[0][0] + lines[1][0]) / 2 + 0.6 : c0 + 1.2);
    if (Y.inside({ x0: p[0] - 0.4, x1: p[0] + 0.4, z0: p[1] - 0.4, z1: p[1] + 0.4 })) Y.npcs.push({ x: p[0], z: p[1], yaw: k.at(p, A.pt(0, 1)).yaw, role: 'staff', room: r.i });
  }
}

export function layOut(Y: Yard, J: Job) {
  switch (J.trade) {
    case 'warehouse': return warehouse(Y, J);
    case 'store': return store(Y, J);
    case 'bulk': return bulk(Y, J, /chemical|pesticide|hazmat/i.test(`${Y.f.b.name} ${Y.r.src.name}`) ? [Y.kit('drums'), Y.kit('load'), Y.kit('drums')] : [Y.kit('load'), Y.kit('load', [1.2, 1.6, 1]), Y.kit('sacks')]);
    case 'feed': return bulk(Y, J, [Y.kit('sacks'), Y.kit('sacks', [1.2, 1.4, 1]), ...(J.has.has('hay_bale') ? [Y.kit('hay', [1.2, 1.14, 1])] : [])]);
    case 'hay': return hay(Y);
    case 'dock': return dock(Y, J);
    case 'mail': return mail(Y, J);
    case 'shop': return shop(Y, J);
    case 'garage': return garage(Y, J);
    case 'shed': return shed(Y, J);
    case 'stalls': case 'pens': return barn(Y, J);
    default: { const never: never = J.trade; return never; }
  }
}

export const furnished = (Y: Yard) => Y.items.length >= 3 || (Y.marks.length >= 4 && Y.items.length >= 1) || Y.taken.reduce((t, q) => t + rArea(q), 0) > Y.r.area * 0.08;
