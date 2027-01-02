import type { XZ } from '../../../../core/data.ts';
import { boundsOf, inPolygon, wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { HomePost, HomeUse } from '../../../indoorlife/api.ts';
import type { SurveyGrid, SurveyItem } from '../../../interiors/api.ts';
import { seatFor } from '../../arrival.ts';
import type { EstateSpec, Storey } from '../../estate.ts';
import { polyArea, toWorld2, type Frame2 } from '../../fit.ts';
import { obj, type P3 } from '../../meta.ts';
import { homeStops } from '../elevator/stops.ts';
import { looseBox, markedSeats, nearest, pulledUp, seatNames } from '../play/shared-seats.ts';

type Box = EstateSpec['boxes'][number];
type Room = EstateSpec['rooms'][number];
type Spot = EstateSpec['spots'][number];

const CELL = 0.2;
export const DOORWAY = 1.6;
export const ARRIVAL = 2.2;
const OPENING = 0.9, WORK = 0.34;
const SLOT = 0.2;
const MARGIN = 0.15;

export interface Wishes { own?: string; roommates?: number }

export interface Piece { item: SurveyItem; box: Box;   mine: { at: XZ; tv: boolean }[] }
export interface Cook { top: number; edge: number; stove: boolean; score: number;   clear: boolean }
export interface Space { room: Room; use: HomeUse | null; area: number; posts: HomePost[];   cooks?: Cook[];   ways: XZ[] }
export interface Floor { grid: SurveyGrid; spaces: Space[]; pieces: Piece[];   arrivals: XZ[] }

const xz = (p: P3): XZ => [p[0], p[2]];
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ahead = (at: XZ, yaw: number, f: number, r = 0): XZ => { const c = Math.cos(yaw), s = Math.sin(yaw); return [at[0] - s * f + c * r, at[1] - c * f - s * r]; };
const toward = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);

function off(b: Box, p: XZ) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = p[0] - b.c[0], dz = p[1] - b.c[2];
  const u = Math.abs(dx * c - dz * s) - b.s[0] / 2, v = Math.abs(dx * s + dz * c) - b.s[2] / 2;
  return u > 0 || v > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : Math.max(u, v);
}

const isBedroom = (r: Room) => /bed|dorm/.test(r.kind);

const weight = (spec: EstateSpec, room: string) => spec.spots.reduce((n, s) => n + (s.room === room ? (s.act === 'desk' ? 2 : s.act === 'wardrobe' ? 1 : 0) : 0), 0);

export function bedrooms(spec: EstateSpec, wish: Wishes) {
  const beds = spec.spots.filter((s) => s.act === 'sleep' && s.home).map((s) => spec.rooms.find((r) => r.id === s.room && r.home)).filter((r): r is Room => !!r && isBedroom(r));
  const all = [...new Set(beds)], w = (r: Room) => weight(spec, r.id);
  const own = all.find((r) => r.id === wish.own) ?? all.reduce<Room | undefined>((m, r) => (!m || w(r) > w(m) ? r : m), undefined);
  const spare = all.filter((r) => r !== own).sort((a, b) => w(b) - w(a));
  return { own, mates: spare.slice(0, Math.max(0, Math.min(4, Math.floor(wish.roommates ?? 2)))) };
}

export function ownBed(spec: EstateSpec, wish: Wishes): Spot | undefined {
  const beds = spec.spots.filter((s) => s.act === 'sleep');
  if (beds.length < 2) return beds[0];
  const { own } = bedrooms(spec, wish), room = own?.id ?? wish.own;
  const score = (s: Spot) => (s.home ? 1000 : 0) + (room && s.room === room ? 500 : 0) + weight(spec, s.room);
  return beds.reduce((m, s) => (score(s) > score(m) ? s : m));
}

export function wishes(extra: unknown): Wishes {
  const w = obj(obj(extra).residents);
  return { own: typeof w.own === 'string' ? w.own : undefined, roommates: typeof w.roommates === 'number' && Number.isFinite(w.roommates) ? w.roommates : undefined };
}

function useOf(r: Room, shared: boolean, mates: Room[], hall: boolean): HomeUse | null {
  const k = r.kind.toLowerCase();
  if (r.home) {
    if (!shared) return null;
    if (isBedroom(r)) return mates.includes(r) ? 'bedroom' : null;
    return /kitchen/.test(k) ? 'kitchen' : /living|lounge|dining|family/.test(k) ? 'living' : null;
  }
  if (!hall) return null;
  if (/corridor|hallway|lobby/.test(k)) return 'corridor';
  if (/lounge|common|living/.test(k)) return 'lounge';
  if (/study|meeting|library/.test(k)) return 'study';
  if (/kitchen/.test(k)) return 'kitchen';
  return /laundry/.test(k) ? 'laundry' : null;
}

const grounded = (b: Box, y: number) => b.kind === 'furniture' && b.c[1] - b.s[1] / 2 - y < 0.2 && b.c[1] > y;
const same = (a: Box, b: Box) => a.s.every((v, i) => Math.abs(v - b.s[i]) < 0.03);

const marks = new WeakMap<EstateSpec, ReturnType<typeof marked>>();

function marked(spec: EstateSpec, extra: unknown) {
  const named = seatNames(extra);
  const o: Frame2 = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 };
  const placed = spec.spots.map((s) => ({ s, x: s.p[0], z: s.p[2], target: s.target, yaw: s.yaw, room: s.room }));
  const sits = placed.filter((q) => q.s.act === 'sit'), tvs = new Set(placed.filter((q) => q.s.act === 'tv').map((t) => seatFor(sits, t)?.s));
  const low = spec.boxes.filter((b) => b.kind === 'furniture' && b.s[1] < 1.4);
  return sits.flatMap(({ s }) => {
    const y = spec.floors.find((f) => f.level === s.level)?.y ?? s.p[1];
    const under = low.filter((b) => Math.abs(b.c[0] - s.target[0]) < 4 && Math.abs(b.c[2] - s.target[2]) < 4 && grounded(b, y) && off(b, xz(s.target)) < 0.15).sort((a, b) => off(a, xz(s.target)) - off(b, xz(s.target)))[0];
    const loose = !under || pulledUp(s, under, off(under, xz(s.target))), box = loose ? looseBox(s, y) : under;
    const [x, z] = toWorld2(o, s.target[0], s.target[2]), name = named(x, z);
    const turn = wrapAngle(s.yaw - box.yaw), [w, , d] = box.s, across = Math.abs(Math.sin(turn)) > 0.7 ? d : w;
    const kind = across > 1.2 ? 'sofa' : /armchair|lounge/.test(name) || Math.min(w, d) > 0.7 ? 'armchair' : 'chair';
    return [{ s, box, kind, turn, tv: tvs.has(s), loose }];
  });
}

interface Cells { x0: number; z0: number; w: number; h: number; room: Int16Array; block: Uint8Array; reach: Uint8Array }

function bridge(room: Int16Array, reach: Uint8Array, w: number) {
  const n = room.length, bare: number[] = [];
  for (let k = 2 * w; k < n - 2 * w; k++) {
    if (room[k] >= 0 || k % w < 2 || k % w >= w - 2) continue;
    let a = room[k - 1] >= 0 ? room[k - 1] : room[k - 2], b = room[k + 1] >= 0 ? room[k + 1] : room[k + 2];
    if (a < 0 || b < 0 || a === b) { a = room[k - w] >= 0 ? room[k - w] : room[k - 2 * w]; b = room[k + w] >= 0 ? room[k + w] : room[k + 2 * w]; }
    if (a >= 0 && b >= 0 && a !== b) bare.push(k, a);
  }
  for (let i = 0; i < bare.length; i += 2) room[bare[i]] = bare[i + 1];
  for (let k = 0; k < n; k++) reach[k] = room[k] >= 0 ? 1 : 0;
}

function stamp({ x0, z0, w, h, room, block, reach }: Cells, b: Box, y: number) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.s[0] / 2, hd = b.s[2] / 2;
  const ex = Math.abs(c) * hw + Math.abs(s) * hd + MARGIN, ez = Math.abs(s) * hw + Math.abs(c) * hd + MARGIN;
  const soft = b.kind === 'furniture' || b.kind === 'prop' || b.kind === 'stairs' || b.c[1] + b.s[1] / 2 < y + 1.6;
  const shut = soft ? 0.02 : CELL / 2;
  const i0 = Math.max(0, Math.floor((b.c[0] - ex - x0) / CELL)), i1 = Math.min(w - 1, Math.floor((b.c[0] + ex - x0) / CELL));
  const j0 = Math.max(0, Math.floor((b.c[2] - ez - z0) / CELL)), j1 = Math.min(h - 1, Math.floor((b.c[2] + ez - z0) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * w + i;
    if (room[k] < 0) continue;
    const dx = x0 + (i + 0.5) * CELL - b.c[0], dz = z0 + (j + 0.5) * CELL - b.c[2];
    const d = Math.max(Math.abs(dx * c - dz * s) - hw, Math.abs(dx * s + dz * c) - hd);
    if (d < MARGIN) reach[k] = 0;
    if (d < shut && block[k] !== 1) block[k] = soft ? 2 : 1;
  }
}

function clearance(reach: Uint8Array, w: number) {
  const n = reach.length, clear = new Uint8Array(n);
  for (let k = 0; k < n; k++) clear[k] = reach[k] ? 6 : 0;
  for (let k = w; k < n; k++) if (clear[k]) clear[k] = Math.min(clear[k], clear[k - 1] + 1, clear[k - w] + 1);
  for (let k = n - w - 1; k >= 0; k--) if (clear[k]) clear[k] = Math.min(clear[k], clear[k + 1] + 1, clear[k + w] + 1);
  return clear;
}

function seamsOf({ w, room, reach }: Cells, at: (k: number) => XZ) {
  const seams: { a: number; b: number; pts: XZ[] }[] = [], of = new Int32Array(room.length).fill(-1);
  for (let k = 0; k < room.length - w; k++) {
    if (!reach[k]) continue;
    for (let side = 0; side < 2; side++) {
      const m = side ? k + w : k + 1;
      if (!reach[m] || room[k] === room[m]) continue;
      const a = Math.min(room[k], room[m]), b = Math.max(room[k], room[m]);
      let q = -1;
      for (let d = -3 * w; d <= 0 && q < 0; d += w) for (let e = -3; e <= 3; e++) {
        const o = of[k + d + e] ?? -1;
        if (o >= 0 && seams[o].a === a && seams[o].b === b) { q = o; break; }
      }
      if (q < 0) q = seams.push({ a, b, pts: [] }) - 1;
      of[k] = q; seams[q].pts.push(at(k));
    }
  }
  return seams;
}

function cellsOf({ room, reach }: Cells, count: number) {
  const cells: number[][] = Array.from({ length: count }, () => []);
  for (let k = 0; k < room.length; k++) if (reach[k]) cells[room[k]].push(k);
  return cells;
}

export function* readFloor(spec: EstateSpec, extra: unknown, storey: Storey, arrival: P3): Generator<void, Floor> {
  const o: Frame2 = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 }, W = (p: XZ) => toWorld2(o, p[0], p[1]);
  const y = storey.y, rooms = spec.rooms.filter((r) => r.level === storey.level), { own, mates } = bedrooms(spec, wishes(extra));
  const hall = spec.rooms.some((r) => !r.home && /lounge|common|study|dorm/.test(r.kind));
  const uses = rooms.map((r) => useOf(r, !!own && mates.length > 0, mates, hall));
  const spots = spec.spots.filter((s) => Math.abs(s.p[1] - y) < 1);

  const bb = boundsOf(rooms.flatMap((r) => r.poly[0])), x0 = bb.minX - CELL, z0 = bb.minZ - CELL;
  const w = Math.ceil((bb.maxX - x0) / CELL) + 1, h = Math.ceil((bb.maxZ - z0) / CELL) + 1, n = w * h;
  const at = (k: number): XZ => [x0 + ((k % w) + 0.5) * CELL, z0 + (Math.floor(k / w) + 0.5) * CELL];
  const idx = (p: XZ) => { const i = Math.floor((p[0] - x0) / CELL), j = Math.floor((p[1] - z0) / CELL); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
  const room = new Int16Array(n).fill(-1), block = new Uint8Array(n), reach = new Uint8Array(n);
  for (const [i, r] of rooms.entries()) {
    const b = boundsOf(r.poly[0]);
    for (let j = Math.max(0, Math.floor((b.minZ - z0) / CELL)); j <= Math.min(h - 1, Math.floor((b.maxZ - z0) / CELL)); j++) {
      const z = z0 + (j + 0.5) * CELL, xs: number[] = [];
      for (const ring of r.poly) for (let a = 0, c = ring.length - 1; a < ring.length; c = a++) {
        const [ax, az] = ring[a], [cx, cz] = ring[c];
        if ((az > z) !== (cz > z)) xs.push(ax + ((z - az) / (cz - az)) * (cx - ax));
      }
      xs.sort((m, o) => m - o);
      for (let t = 0; t + 1 < xs.length; t += 2) for (let q = Math.max(0, Math.ceil((xs[t] - x0) / CELL - 0.5)); q < w && x0 + (q + 0.5) * CELL < xs[t + 1]; q++) if (room[j * w + q] < 0) room[j * w + q] = i;
    }
    yield;
  }
  const roomAt = (p: XZ) => { const k = idx(p); return k >= 0 && room[k] >= 0 ? room[k] : rooms.findIndex((r) => inPolygon(r.poly, p[0], p[1])); };
  yield;
  bridge(room, reach, w);
  const solids: Box[] = spec.boxes.filter(({ c, s }) => c[1] + s[1] / 2 > y + 0.25 && c[1] - s[1] / 2 < y + 1.6);
  const stairs = spec.stairs.filter((q) => q.from === storey.level || q.to === storey.level);
  for (const { rect: [a, b, c, d] } of stairs) solids.push({ c: [(a + c) / 2, y + 1, (b + d) / 2], s: [c - a, 2, d - b], yaw: 0, kind: 'stairs' });
  const cabs = homeStops(extra).filter((q) => q.cab && q.level === storey.level);
  for (const { at: [x, z], yaw, cab } of cabs) {
    const d = cab!.depth + 0.2;
    solids.push({ c: [x + Math.sin(yaw) * (d / 2 - 0.1), y + 1, z + Math.cos(yaw) * (d / 2 - 0.1)], s: [cab!.width + 0.2, 2, d], yaw, kind: 'solid' });
  }
  const G: Cells = { x0, z0, w, h, room, block, reach };
  for (let t = 0; t < solids.length; t += 40) { for (const b of solids.slice(t, t + 40)) stamp(G, b, y); yield; }
  const clear = clearance(reach, w);
  yield;

  const doors: XZ[] = [], openings = new Set<XZ>();
  for (const d of spec.doors) if (Math.abs(d.at[1] - y) < 0.6) doors.push([d.at[0] + Math.cos(d.closed) * 0.45, d.at[2] - Math.sin(d.closed) * 0.45]);
  for (const q of [...spec.entrances, spec.door, ...(spec.unitDoor ? [spec.unitDoor] : [])]) if (Math.abs(q.p[1] - y) < 0.8) doors.push(xz(q.p));
  for (const q of stairs) doors.push(q.from === storey.level ? q.start : q.end);
  for (const q of cabs) doors.push(q.at);
  const ways: XZ[][] = rooms.map(() => []);
  const seams = seamsOf(G, at);
  yield;
  for (const q of seams) {
    const b = boundsOf(q.pts), c: XZ = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
    ways[q.a].push(c); ways[q.b].push(c);
    if (Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) < 2.2) { doors.push(c); openings.add(c); }
  }
  const arrives: XZ[] = [spec.spawn.p, arrival, spec.inside.p].filter((p) => Math.abs(p[1] - y) < 0.6).map(xz);
  const free = (p: XZ) => doors.every((d) => gap(d, p) >= DOORWAY) && arrives.every((d) => gap(d, p) >= ARRIVAL);
  const freeToCook = (p: XZ) => doors.every((d) => gap(d, p) >= (openings.has(d) ? OPENING : DOORWAY)) && arrives.every((d) => gap(d, p) >= ARRIVAL);

  yield;
  const all = marks.get(spec) ?? marked(spec, extra), seats = all.filter((m) => !m.loose), on = new Map<Box, typeof all>();
  marks.set(spec, all);
  for (const m of all) on.set(m.box, [...(on.get(m.box) ?? []), m]);
  const pieces: Piece[] = [], local: { box: Box; kind: string; yaw: number; room: number }[] = [];
  yield;
  const here = [...spec.boxes, ...all.filter((m) => m.loose).map((m) => m.box)].filter((b) => grounded(b, y)).map((box) => ({ box, room: roomAt(xz(box.c)) })).filter((q) => q.room >= 0);
  const table = (b: Box) => b.s[1] > 0.68 && b.s[1] < 0.79 && Math.min(b.s[0], b.s[2]) >= 0.45 && Math.max(b.s[0], b.s[2]) >= 0.7;
  const counter = (b: Box) => b.s[1] > 0.85 && b.s[1] < 1.05 && Math.min(b.s[0], b.s[2]) >= 0.5 && Math.max(b.s[0], b.s[2]) >= 0.6;
  const tables = here.filter((q) => table(q.box) || counter(q.box));
  const named = (b: Box, act: Spot['act']) => spots.some((s) => s.act === act && off(b, xz(s.target)) < 0.2);
  for (const [t, { box, room: r }] of here.entries()) {
    if (t % 50 === 49) yield;
    const [bw, bh, bd] = box.s, c = xz(box.c), use = uses[r];
    let kind = 'custom', yaw = box.yaw, size: P3 = [bw, bh, bd];
    const mine = on.get(box) ?? [], copy = mine[0] ?? seats.find((m) => same(m.box, box));
    if (copy) { kind = copy.kind; yaw = box.yaw + copy.turn; }
    else if (table(box)) kind = use === 'bedroom' || named(box, 'desk') ? 'desk' : 'table';
    else if (use === 'kitchen' && counter(box)) kind = 'kitchen_counter';
    else if (use === 'laundry' && bh > 0.85 && bh < 2.1 && Math.min(bw, bd) > 0.55 && Math.max(bw, bd) < 0.9) kind = 'washer';
    else if (use && Math.min(bw, bd) >= 0.36 && Math.max(bw, bd) <= 0.68 && bh > 0.72 && bh < 1.05) {
      const near = tables.filter((q) => q.box !== box && (table(q.box) || (bh > 0.88 && counter(q.box) && off(q.box, ahead(c, box.yaw, 0.6)) < 0.1)) && off(q.box, c) < 0.6).sort((a, b) => off(a.box, c) - off(b.box, c))[0]?.box;
      if (near) {
        const t = xz(near.c), cs = Math.cos(near.yaw), sn = Math.sin(near.yaw), u = (c[0] - t[0]) * cs - (c[1] - t[1]) * sn, v = (c[0] - t[0]) * sn + (c[1] - t[1]) * cs;
        const face = Math.abs(u) - near.s[0] / 2 > Math.abs(v) - near.s[2] / 2 ? near.yaw + (u > 0 ? 1 : -1) * Math.PI / 2 : near.yaw + (v > 0 ? 0 : Math.PI);
        yaw = Math.abs(wrapAngle(face - box.yaw)) < 0.6 ? box.yaw : face;
        kind = table(near) ? 'chair' : 'stool';
      }
    }
    if (!copy && kind !== 'chair' && kind !== 'stool' && bd > bw * 1.3) { size = [bd, bh, bw]; yaw += Math.PI / 2; }
    if (copy && Math.abs(Math.sin(copy.turn)) > 0.7) size = [bd, bh, bw];
    local.push({ box, kind, yaw, room: r });
    const seat = /chair|sofa|stool/.test(kind);
    const item: SurveyItem = { kind, at: W(c), y: 0, yaw: yaw + spec.yaw, size, room: r, seat, solid: !copy?.loose };
    const exact = copy && markedSeats(item, o, copy.s, mine.map((m) => m.s));
    if (exact) item.seats = exact;
    pieces.push({ box, item, mine: mine.map((m) => ({ at: W(xz(m.s.target)), tv: m.tv })) });
  }

  const cells = cellsOf(G, rooms.length);
  const used = spots.filter((s) => s.act !== 'lights').map((s) => xz(s.p));
  const crowd = nearest(used);
  yield;
  const tall = solids.filter((b) => b.kind === 'furniture' && b.c[1] + b.s[1] / 2 > y + 1.4 && b.c[1] - b.s[1] / 2 < y + 1.1);
  const stoves = spots.filter((s) => s.act === 'cook').map((s) => xz(s.target));
  const fridges = spots.filter((s) => s.act === 'fridge').map((s) => xz(s.p));
  const stoveSpots = spots.filter((s) => s.act === 'cook').map((s) => xz(s.p));
  const reachable = (k: number) => [k, k - 1, k + 1, k - w, k + w].some((j) => reach[j] && room[j] === room[k]);
  const roomy = (p: XZ) => solids.every((b) => off(b, p) >= 0.25) && local.every((q, j) => !pieces[j].item.seat || off(q.box, p) >= 0.4);
  const spaces: Space[] = [];
  for (const [i, r] of rooms.entries()) {
    const use = uses[i], posts: HomePost[] = [], area = polyArea(r.poly);
    const add = (p: XZ, look: XZ, kind: string) => posts.push({ at: p, yaw: toward(p, look), look, kind });
    const apart = (p: XZ, d: number) => posts.every((q) => gap(q.at, p) >= d);
    let cooks: Cook[] | undefined;
    if (use === 'kitchen' && r.home) {
      const found: { p: XZ; look: XZ; cook: Cook }[] = [];
      for (const q of local) {
        if (q.room !== i || q.kind !== 'kitchen_counter') continue;
        const c = xz(q.box.c), turned = q.box.s[2] > q.box.s[0], len = q.box.s[turned ? 2 : 0], deep = q.box.s[turned ? 0 : 2], front = turned ? q.box.yaw + Math.PI / 2 : q.box.yaw;
        const slots = Math.max(1, Math.floor((len - 0.5) / SLOT) + 1);
        for (const side of [front, front + Math.PI]) for (let t = 0; t < slots; t++) {
          const along = (t - (slots - 1) / 2) * SLOT, look = ahead(c, side, 0, along), p = ahead(c, side, deep / 2 + WORK, along), k = idx(p);
          if (k < 0 || room[k] !== i || block[k] || !reachable(k) || !freeToCook(p) || !roomy(p)) continue;
          const edge = ahead(c, side, deep / 2 - 0.1, along);
          if (tall.some((b) => off(b, edge) < 0.3)) continue;
          const stove = stoves.some((h) => off(q.box, h) < 0.1 && gap(h, look) < 0.45);
          const fridge = Math.min(1.2, ...fridges.map((f) => gap(f, p))), hob = Math.min(1.2, ...stoveSpots.map((f) => gap(f, p)));
          const score = Math.min(crowd(p), 1) + 0.2 * Math.min(3, ...ways[i].map((w) => gap(p, w))) - 6 * (1.2 - fridge) - 4 * (1.2 - hob);
          found.push({ p, look, cook: { top: q.box.c[1] + q.box.s[1] / 2 - y, edge: WORK, stove, score, clear: fridge >= 0.9 } });
        }
      }
      cooks = [];
      for (const f of found.sort((a, b) => b.cook.score - a.cook.score)) {
        if (posts.length >= 24) break;
        add(f.p, f.look, 'kitchen_counter'); cooks.push(f.cook);
      }
    }
    if (cooks && !cooks.length) cooks = undefined;
    if (!cooks && (use === 'kitchen' || use === 'laundry')) {
      const found: { p: XZ; look: XZ; kind: string; score: number }[] = [];
      for (const q of local) {
        if (q.room !== i || (q.kind !== 'kitchen_counter' && q.kind !== 'washer')) continue;
        const c = xz(q.box.c), machine = q.kind === 'washer', turned = !machine && q.box.s[2] > q.box.s[0];
        const len = q.box.s[turned ? 2 : 0], deep = q.box.s[turned ? 0 : 2], front = turned ? q.box.yaw + Math.PI / 2 : q.box.yaw;
        const slots = Math.max(1, Math.round(len / 0.9));
        for (const side of machine ? [front] : [front, front + Math.PI]) for (let t = 0; t < slots; t++) {
          const along = ((t + 0.5) / slots - 0.5) * len, look = ahead(c, side, 0, along), p = ahead(c, side, deep / 2 + 0.45, along), k = idx(p);
          if (k < 0 || room[k] !== i || !reach[k] || !free(p)) continue;
          const edge = ahead(c, side, deep / 2 - 0.1, along);
          if (!machine && tall.some((b) => off(b, edge) < 0.25)) continue;
          const inward = ways[i].length ? Math.min(6, ...ways[i].map((w) => gap(p, w))) : 0;
          const stove = !machine && stoves.some((s) => gap(s, edge) < 0.8);
          found.push({ p, look, kind: q.kind, score: Math.min(crowd(p), 1.5) + 0.5 * inward + (stove ? 3 : 0) });
        }
      }
      for (const f of found.sort((a, b) => b.score - a.score)) if (apart(f.p, 1.3) && posts.length < 6) add(f.p, f.look, f.kind);
    } else if (use === 'corridor') {
      const run = (p: XZ, dx: number, dz: number) => { let d = 0, k = idx(p); const st = dx + dz * w; while (d < 6) { k += st; if (!reach[k] || room[k] !== i) break; d += CELL; } return d; };
      const list = cells[i].filter((k) => clear[k] >= 2 && (k % w) % 3 === 0 && Math.floor(k / w) % 3 === 0);
      const home = spec.unitDoor && Math.abs(spec.unitDoor.p[1] - y) < 0.6 ? xz(spec.unitDoor.p) : arrives[0];
      if (home) { const far = new Map(list.map((k) => [k, gap(at(k), home)])); list.sort((a, b) => far.get(a)! - far.get(b)!); }
      for (const k of list) {
        const p = at(k);
        if (!apart(p, 5) || !free(p) || crowd(p) < 1.5 || doors.some((d) => gap(d, p) < DOORWAY + 0.4)) continue;
        const e = run(p, 1, 0), wv = run(p, -1, 0), s = run(p, 0, 1), nv = run(p, 0, -1), alongX = e + wv >= s + nv;
        const across = alongX ? s + nv : e + wv, along = alongX ? e + wv : s + nv;
        if (across < 1 || along < 5) continue;
        const sg = (alongX ? s < nv : e < wv) ? 1 : -1, shift = Math.min(0.3, across / 2 - 0.3);
        const mid: XZ = alongX ? [p[0], p[1] + (s - nv) / 2] : [p[0] + (e - wv) / 2, p[1]];
        const q: XZ = alongX ? [mid[0], mid[1] + sg * shift] : [mid[0] + sg * shift, mid[1]];
        const dir: XZ = alongX ? [e > wv ? 3 : -3, 0] : [0, s > nv ? 3 : -3];
        add(q, [q[0] + dir[0], q[1] + dir[1]], 'corridor');
      }
    } else if (use) {
      const mid: XZ = cells[i].length ? cells[i].reduce<XZ>((a, k) => { const p = at(k); return [a[0] + p[0] / cells[i].length, a[1] + p[1] / cells[i].length]; }, [0, 0]) : [0, 0];
      const list = cells[i].filter((k) => clear[k] >= (use === 'lounge' ? 4 : 2)).sort((a, b) => clear[b] - clear[a] || gap(at(a), mid) - gap(at(b), mid));
      const ok = (p: XZ) => free(p) && crowd(p) >= 1.2;
      for (const k of list) {
        if (posts.length >= (area > 80 ? 8 : 4)) break;
        const p = at(k);
        if (!apart(p, 5) || !ok(p)) continue;
        const q = use === 'lounge' ? [0, 1, 2, 3, 4, 5, 6, 7].map((t) => ahead(p, t * Math.PI / 4, 1.2)).find((q) => { const m = idx(q); return m >= 0 && room[m] === i && clear[m] >= 3 && ok(q); }) : undefined;
        if (q) { add(p, q, 'pair'); add(q, p, 'pair'); }
        else if (use !== 'lounge') add(p, gap(p, mid) > 0.8 ? mid : ahead(p, 0, 1), 'open');
      }
    }
    spaces.push({ room: r, use, area, posts: posts.map((q) => ({ ...q, at: W(q.at), look: W(q.look), yaw: q.yaw + spec.yaw })), ways: ways[i].map(W), ...(cooks && { cooks }) });
    if (use) yield;
  }
  return { grid: { origin: W([x0, z0]), yaw: spec.yaw, cell: CELL, w, h, room, block, reach }, spaces, pieces, arrivals: arrives.filter((p, i) => arrives.findIndex((q) => gap(p, q) < 0.2) === i).map(W) };
}
