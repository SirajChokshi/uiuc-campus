
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG } from '../catalog.ts';
import { itemRect, resolve, type Item, type Npc } from '../furnish.ts';
import { clamp, inset, overlaps, rArea, rd, rw} from '../geom.ts';
import { HALF, type Plan, type PRoom } from '../plan.ts';
import { Fit, SIDES, deskSet, extent, part, sized, tableSet, type Bit, type Dir, type Set as Group } from './academic-fit.ts';
import type { Floor, Laid, Pass } from './pass.ts';

const BOARD = /^(whiteboard|chalkboard|screen|wall_tv)$/;
const BOARD_MODEL = /white_?board|chalk_?board|black_?board|smart_?board|projection_screen|wall_display/;
const SEAT = /^(chair|office_chair|seat_row)$/;
const TOP = /^(student_desk|table|desk|reading_table|conference_table)$/;
const TEACH = /^(instructor|lectern)$/;
const DECOR = /^(art|poster|board|clock|mirror)$/;
const NAMED = /class ?room|teaching room|training room|lecture|instruction(al)? room/;
const YOUNG = /\b(infants?|toddlers?|nursery|pre-?school|pre-?k|pre-?kindergarten|day ?care|child ?care)\b/;

const idOf = (i: Item) => i.model ?? '';
const isBoard = (i: Item) => BOARD.test(i.kind) || (i.kind === 'custom' && BOARD_MODEL.test(`${i.src} ${idOf(i)}`));
const isSeat = (i: Item) => SEAT.test(i.kind) || (i.kind === 'custom' && !!i.seat && /chair|seat/.test(`${i.src} ${idOf(i)}`));
const isDecor = (i: Item) => DECOR.test(i.kind) || (i.kind === 'custom' && i.y > 0.6 && i.d < 0.2 && /display|art|poster/.test(i.src ?? ''));
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const fwd = (i: { yaw: number }): XZ => yawForward(i.yaw);
const weight = (i: Item) => (i.kind === 'seat_row' ? Math.max(1, Math.round(i.w / 0.57)) : 1);
const total = (l: Item[]) => l.reduce((s, i) => s + weight(i), 0);

export function teaches(r: PRoom): boolean {
  const s = r.src;
  if (!r.reached || s.home || s.unit || Array.isArray(s.furniture) || r.faces || r.area < 8) return false;
  if (r.kind !== 'classroom' && r.kind !== 'lecture' && !(r.kind === 'meeting' && NAMED.test((s.name ?? '').toLowerCase()))) return false;
  return !/^sense_(nursery|preschool|bare)/.test(s.furnishingSet ?? '') && !YOUNG.test((s.name ?? '').toLowerCase());
}

export interface Seating { seats: Item[];   way?: XZ; mid: XZ;   reach: number; half: number }

function seating(items: Item[]): Seating | undefined {
  const teachers = items.filter((i) => TEACH.test(i.kind));
  let seats = items.filter((i) => isSeat(i) && !teachers.some((t) => Math.hypot(t.x - i.x, t.z - i.z) < 1.3));
  let dirs = seats.map(fwd);
  const desks = items.filter((i) => i.kind === 'student_desk');
  if (desks.length > seats.length) { seats = desks; dirs = desks.map((d) => yawForward(d.yaw + Math.PI)); }
  if (!seats.length) return;
  const rows = desks.length >= 3 || (teachers.length > 0 && seats.length >= 4);
  if (!rows && items.some((i) => /crib|toy/.test(idOf(i)))) return;
  const n = total(seats);
  let way: XZ | undefined, most = 0;
  const tried: XZ[] = [];
  for (const d of dirs) {
    if (tried.some((t) => dot(t, d) > 0.95)) continue;
    tried.push(d);
    let k = 0, x = 0, z = 0;
    dirs.forEach((e, i) => { if (dot(e, d) > 0.8) { const w = weight(seats[i]); k += w; x += e[0] * w; z += e[1] * w; } });
    if (k > most) { most = k; const l = Math.hypot(x, z); way = [x / l, z / l]; }
  }
  const mid: XZ = [seats.reduce((s, i) => s + i.x, 0) / seats.length, seats.reduce((s, i) => s + i.z, 0) / seats.length];
  if (!way || most < n * 0.75) return { seats, mid, reach: 0, half: 0 };
  const w = way, side: XZ = [-w[1], w[0]];
  const rel = seats.map((i): XZ => [i.x - mid[0], i.z - mid[1]]);
  return { seats, way: w, mid, reach: Math.max(...rel.map((p) => dot(p, w))), half: Math.max(...rel.map((p) => Math.abs(dot(p, side)))) };
}

const faces = (S: Seating, b: Item) => {
  if (!S.way) return true;
  const p: XZ = [b.x - S.mid[0], b.z - S.mid[1]];
  return dot(fwd(b), S.way) < -0.8 && dot(p, S.way) > S.reach - 0.5 && Math.abs(dot(p, [-S.way[1], S.way[0]])) < S.half + b.w / 2 + 2.5;
};

export type Fault = 'turned' | 'missing';
export function boardFault(r: PRoom, items: Item[]): Fault | undefined {
  if (!teaches(r)) return;
  const S = seating(items);
  if (!S || (r.kind === 'meeting' && !S.way)) return;
  const boards = items.filter(isBoard);
  if (!boards.length) return 'missing';
  return boards.some((b) => faces(S, b)) ? undefined : 'turned';
}

 
interface Run { a: XZ; t: XZ; n: XZ; len: number; cuts: { t0: number; t1: number; y0: number; y1: number; win: boolean }[] }

function runsOf(r: PRoom): Run[] {
  const bits: Run[] = [];
  for (const w of r.walls) {
    const sg = w.left === r.i ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg], off = w.left < 0 || w.right < 0 ? 0 : HALF, t: XZ = [-n[1], n[0]], flip = sg > 0, o = flip ? w.b : w.a;
    bits.push({ a: [o[0] + n[0] * off, o[1] + n[1] * off], t, n, len: w.len, cuts: w.cuts.map((c) => ({ t0: flip ? w.len - c.t1 : c.t0, t1: flip ? w.len - c.t0 : c.t1, y0: c.y0, y1: c.y1, win: c.kind === 'window' })) });
  }
  const out: Run[] = [];
  for (const b of bits.sort((p, q) => dot(p.a, p.t) - dot(q.a, q.t))) {
    const o = out.find((q) => { const d: XZ = [b.a[0] - q.a[0], b.a[1] - q.a[1]]; return dot(q.n, b.n) > 0.999 && Math.abs(dot(d, q.n)) < 0.15 && Math.abs(dot(d, q.t) - q.len) < 0.2; });
    if (!o) { out.push(b); continue; }
    const at = dot([b.a[0] - o.a[0], b.a[1] - o.a[1]], o.t);
    o.cuts.push(...b.cuts.map((c) => ({ ...c, t0: c.t0 + at, t1: c.t1 + at })));
    o.len = at + b.len;
  }
  return out;
}

function gaps(w: Run, y0: number, y1: number, overWindows: boolean): [number, number][] {
  const out: [number, number][] = [];
  let t = 0.2;
  for (const c of w.cuts.filter((c) => c.y0 < y1 && c.y1 > y0 && !(overWindows && c.win)).sort((p, q) => p.t0 - q.t0)) {
    if (c.t0 - 0.25 > t) out.push([t, c.t0 - 0.25]);
    t = Math.max(t, c.t1 + 0.25);
  }
  if (w.len - 0.2 > t) out.push([t, w.len - 0.2]);
  return out;
}

type Stock = Pick<Item, 'kind' | 'src' | 'model' | 'w' | 'h' | 'd' | 'y'>;
function stock(f: Floor, r: PRoom, kind: string): Stock {
  const g = resolve(kind, f.opts, r, kind), [w, h, d] = g.def.size;
  return { kind: g.kind, src: g.src, model: g.model, w, h, d, y: g.def.y ?? CATALOG[kind].y ?? 0.9 };
}

function mount(r: PRoom, runs: Run[], b: Stock, way: XZ | undefined, aim: XZ, ahead: number, half: number, least: number, items: Item[], overWindows = false): Item | undefined {
  const y = clamp(b.y, 0.7, Math.max(0.7, r.h - b.h - 0.15));
  let best: Item | undefined, bs = -Infinity;
  for (const w of runs) {
    if (way && dot(w.n, way) > -0.95) continue;
    const d: XZ = [w.a[0] - aim[0], w.a[1] - aim[1]], far = -dot(d, w.n), c = -dot(d, w.t);
    if (far < ahead) continue;
    for (const [g0, g1] of gaps(w, y, y + b.h, overWindows)) {
      const bw = Math.min(b.w, Math.floor((g1 - g0) * 10) / 10);
      if (bw < least) continue;
      const t = clamp(c, g0 + bw / 2, g1 - bw / 2), off = Math.abs(t - c);
      if (way && off > half + 1.5) continue;
      const out = b.d / 2 + (overWindows ? 0.12 : 0.01);
      const it: Item = { kind: b.kind, src: b.src, model: b.model, w: bw, h: b.h * (bw < b.w * 0.6 ? 0.9 : 1), d: b.d, y, x: w.a[0] + w.t[0] * t + w.n[0] * out, z: w.a[1] + w.t[1] * t + w.n[1] * out, yaw: yawFromDir(w.n[0], w.n[1]), solid: false, tint: 0, room: r.i };
      const front = inset(itemRect(it), -0.4);
      if (items.some((i) => !isDecor(i) && !isBoard(i) && !TEACH.test(i.kind) && i.y < y + b.h && i.y + i.h > y + 0.3 && i.kind !== 'projector' && overlaps(itemRect(i), front))) continue;
      const s = bw * 1.5 - off * 1.2 - (way ? far * 0.5 : Math.abs(far - 4) * 0.3);
      if (s > bs) { bs = s; best = it; }
    }
  }
  return best;
}

const covers = (b: Item, i: Item) => isDecor(i) && i.y < b.y + b.h && b.y < i.y + i.h && overlaps(inset(itemRect(b), -0.15), itemRect(i));

function screenFor(f: Floor, r: PRoom, width: number): Stock {
  const s = stock(f, r, 'screen'), w = clamp(width, 1.8, 5), h = Math.min(w * 0.62, r.h - 1.3);
  return { ...s, w, h: Math.max(1, h), y: 1.0 };
}

const bitOf = (i: Item): Bit => ({ kind: i.kind, src: i.src ?? i.kind, w: i.w, h: i.h, d: i.d, y: 0, solid: i.solid, seat: i.seat, model: i.model, parts: i.parts, top: i.h });
const onTop = (i: Item, hosts: Item[]) => i.y > 0.4 && i.y < 1.3 && !i.solid && !isBoard(i) && !isDecor(i) && hosts.some((h) => { const q = itemRect(h); return i.x > q.x0 && i.x < q.x1 && i.z > q.z0 && i.z < q.z1; });

function rotFor(a: Fit, way: XZ): Dir {
  for (const k of SIDES) { a.face(k); if (dot(yawForward(a.yaws[2]), way) > 0.9) return k; }
  return a.rot;
}

function relay(f: Floor, r: PRoom, items: Item[], npcs: Npc[], runs: Run[], board: Stock): Laid | undefined {
  const seats = items.filter(isSeat), tops = items.filter((i) => TOP.test(i.kind)), teachers = items.filter((i) => TEACH.test(i.kind));
  const hosts = [...tops, ...teachers];
  const moved = (i: Item) => isSeat(i) || TOP.test(i.kind) || TEACH.test(i.kind) || isBoard(i) || i.kind === 'projector' || onTop(i, hosts);
  const kept = items.filter((i) => !moved(i));
  const row = seats.find((i) => i.kind === 'seat_row'), desk = tops.find((i) => i.kind === 'student_desk'), table = tops.find((i) => i.kind !== 'student_desk');
  const chairItem = seats.find((i) => i.kind !== 'seat_row'), had = Math.max(total(seats), tops.filter((i) => i.kind === 'student_desk').length);
  const want = Math.round(clamp(Math.max(had, Math.min(r.src.capacity || 99, rArea(r.inner) / 3)), 4, row ? 320 : 80));
  let best: { laid: Laid; s: number } | undefined;
  for (const k of SIDES) {
    const a = new Fit(f, r);
    a.face(k);
    if (a.D < 2.8 || a.W < 2.4) continue;
    const way = yawForward(a.yaws[2]), c = a.at(a.W / 2, a.D / 2);
    const b = mount(r, runs, board, way, c, a.D / 2 - 0.5, a.W / 2 - 1.5, Math.min(1.8, board.w), kept);
    if (!b) continue;
    a.budget = 700;
    a.adopt(kept.filter((i) => !covers(b, i)));
    a.items.push(b);
    const bu = a.back([b.x, b.z])[0], v0 = clamp(a.D * 0.27, row ? 2.6 : 1.6, row ? 4 : 3);
    const side = bu > a.W / 2 ? -1 : 1;
    const t0 = teachers[0] ? bitOf(teachers[0]) : r.area > 20 ? a.bit('instructor') : null;
    if (t0) a.near([part(t0)], clamp(bu + side * (b.w / 2 + t0.w / 2 - 0.3), t0.w / 2 + 0.3, a.W - t0.w / 2 - 0.3), 1.2, [0], 0.1, 1.4);
    for (const t of teachers.slice(1)) a.near([part(bitOf(t))], clamp(bu - side * (b.w / 2), 0.8, a.W - 0.8), 1.3, [0], 0.2, 1.4);
    const chair = chairItem ? bitOf(chairItem) : a.bit('chair');
    let unit: Group, per: number, pitch: number, block: number;
    if (row) { const u = bitOf(row); unit = [part(u, 0, 0, 2)]; per = weight(row); pitch = Math.max(1.15, u.d + 0.25); block = 2; }
    else if (desk) { unit = deskSet(bitOf(desk), chair); per = 1; pitch = 1.15; block = 3; }
    else if (table) { const t = sized(bitOf(table), clamp(table.w, 1.4, 2.4), table.h, Math.min(table.d, 0.75)); per = Math.max(2, Math.round(t.w / 0.8)); unit = tableSet(t, chair, { per, one: true }).map((q) => ({ ...q, opt: false })); pitch = 1.6; block = 2; }
    else { unit = [part(chair, 0, 0, 2)]; per = 1; pitch = 1.05; block = 5; }
    const e = extent(unit), w = rw(e) + (per === 1 ? 0.06 : 0), step = Math.max(pitch, rd(e) + 0.12), aisle = row ? 1.3 : 1.0;
    const count = () => total(a.items.filter(isSeat));
    const lay = (edge: number, dv: number, align: number) => () => {
      const span = a.W - 2 * edge;
      let nb = 1, n = 1;
      for (let q = 1; q <= 8; q++) { const m = Math.min(block, Math.floor((span - (q - 1) * aisle) / q / w)); if (m < 1) break; if (q * m > nb * n) { nb = q; n = m; } }
      const all = nb * n * w + (nb - 1) * aisle, u0 = edge + (span - all) * align;
      let got = 0;
      for (let v = v0 + dv - e.z0; v + e.z1 < a.D - 0.2 && got < want; v += step) for (let q = 0; q < nb; q++) for (let i = 0; i < n && got < want; i++) if (a.put(unit, u0 + q * (n * w + aisle) + (i + 0.5) * w, v, 0, 0)) got += per;
    };
    a.best([lay(0.3, 0, 0.5), lay(0.3, 0.5, 0.5), lay(0.3, 0, 0), lay(0.3, 0, 1), lay(1.1, 0, 0.5)], count);
    const got = count();
    if (got < Math.min(had, 4) || got < had * 0.65) continue;
    const ratio = a.W / a.D, s = (Math.min(got, want) / want) * 10 + b.w * 0.5 - Math.max(0, ratio - 1.3) * 4 - (a.D < 4.5 ? 2 : 0) - Math.abs(bu - a.W / 2) * 0.3;
    if (best && s <= best.s) continue;
    const proj = items.find((i) => i.kind === 'projector');
    if (proj) { const p = a.at(bu, Math.min(4.5, a.D / 2)); a.items.push({ ...proj, x: p[0], z: p[1], yaw: a.yaws[2] }); }
    const free = a.items.filter((i) => i.seat);
    npcs.forEach((p, i) => {
      if (p.role === 'sit' && free.length) { const q = free.splice(Math.floor(((i + 0.5) / npcs.length) * free.length), 1)[0]; a.npcs.push({ ...p, x: q.x, z: q.z, yaw: q.yaw }); return; }
      const role = p.role === 'sit' ? 'guest' : p.role;
      if (![0, 0.8, -0.8, 1.6, -1.6].some((o) => [1.0, 1.5, v0 - 0.4].some((v) => a.npc(clamp(bu + o + i * 0.3, 0.5, a.W - 0.5), v, 0, role)))) a.npcs.push({ ...p, role });
    });
    best = { laid: a.laid(), s };
  }
  return best?.laid;
}

function mend(f: Floor, r: PRoom, items: Item[], npcs: Npc[]): Laid | undefined {
  const S = seating(items)!, runs = runsOf(r), boards = items.filter(isBoard);
  const hall = r.kind === 'lecture' || S.seats.some((i) => i.kind === 'seat_row');
  const old = boards.filter((b) => b.kind !== 'wall_tv').sort((p, q) => q.w - p.w)[0];
  const board: Stock = hall ? screenFor(f, r, Math.max(3, S.half * 1.1)) : old ?? stock(f, r, 'whiteboard');
  const least = Math.min(board.w, hall ? 2.4 : 1.8);
  const rest = items.filter((i) => i !== old || hall);
  const hung = (b: Item, drop?: Item): Laid => {
    const out = items.filter((i) => i !== drop && !covers(b, i)).map((i) => (i.kind === 'projector' && S.way ? { ...i, yaw: yawFromDir(S.way[0], S.way[1]) } : i));
    return { items: [...out, b], npcs };
  };
  const drop = !hall ? old : undefined;
  const sp = r.src.space, fixed = !!sp && (!sp.shared || !!sp.features?.length);
  const b = mount(r, runs, board, S.way, S.mid, S.way ? S.reach + 0.6 : 1, S.half, least, rest);
  if (b && S.way && !fixed && !hall) {
    const aside = Math.abs(dot([b.x - S.mid[0], b.z - S.mid[1]], [-S.way[1], S.way[0]]));
    if (aside > Math.max(1.5, S.half) || total(S.seats) < rArea(r.inner) / 6) { const again = relay(f, r, items, npcs, runs, board); if (again) return again; }
  }
  if (b) return hung(b, drop);
  if (!S.way) {
    const small = mount(r, runs, board, undefined, S.mid, 1, 0, 1.2, rest);
    return small && hung(small, drop);
  }
  if (!fixed && !hall) { const again = relay(f, r, items, npcs, runs, board); if (again) return again; }
  const narrow = mount(r, runs, board, S.way, S.mid, S.reach + 0.4, S.half + 1, 1.2, rest);
  if (narrow) return hung(narrow, drop);
  const sc = mount(r, runs, screenFor(f, r, Math.max(2.4, S.half)), S.way, S.mid, S.reach + 0.4, S.half + 1, 1.4, rest, true);
  if (sc) return hung(sc, drop);
  return !fixed && hall ? relay(f, r, items, npcs, runs, board) : undefined;
}

function furnish(f: Floor, laid: Laid): Laid | void {
  const P: Plan = f.plan, rooms = P.rooms.filter(teaches);
  if (!rooms.length || f.L.provenance?.status === 'verified') return;
  const by = new Map<number, Laid>(rooms.map((r) => [r.i, { items: [], npcs: [] }]));
  for (const i of laid.items) by.get(i.room)?.items.push(i);
  for (const n of laid.npcs) by.get(n.room)?.npcs.push(n);
  const done = new Map<number, Laid>();
  for (const r of rooms) {
    const l = by.get(r.i)!;
    if (!boardFault(r, l.items)) continue;
    const got = mend(f, r, l.items, l.npcs);
    if (got && !boardFault(r, got.items)) done.set(r.i, got);
  }
  if (!done.size) return;
  const all = [...done.values()];
  return { items: [...laid.items.filter((i) => !done.has(i.room)), ...all.flatMap((l) => l.items)], npcs: [...laid.npcs.filter((n) => !done.has(n.room)), ...all.flatMap((l) => l.npcs)] };
}

export const pass: Pass = { everywhere: true, furnish };
