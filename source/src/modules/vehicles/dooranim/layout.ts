import type * as THREE from 'three';
import { Box3, Vector3 } from 'three';
import type { AssetEntry } from '../../../core/assets.ts';
import type { VehicleKind } from '../api.ts';
import { Body } from '../body.ts';
import { builtInLayout } from '../cabinfit/layout.ts';
import { carLook, doorSeams } from '../cars.ts';
import { cabShell } from '../heavy.ts';
import type { P3 } from '../mesh.ts';
import type { Model } from '../model.ts';
import { SPECS } from '../specs.ts';
import type { SeatId } from './api.ts';
import { hingesIn, isP3, slides, SLOTS, swings } from './mark.ts';

export interface DoorNotes {
  kind: VehicleKind;
  open?: boolean;
  seats: Record<number, P3>;
  hinges: Record<string, { at: P3; angle: number; slide: number; handle?: P3;   out?: number; span?: [number, number]; guessed?: boolean }>;
  whole?: boolean;
  ways?: Partial<Record<SeatId, { door?: string; exit?: P3 }>>;
  exits?: Record<string, P3>;
  single?: boolean;
  bus?: P3;
  still?: boolean;
}

export interface DoorPlan {
  id: string;
  side: number;
  row: number;
  slide: number;
  angle: number;
  hx: number; hz: number;
  z0: number; z1: number;
  x: number;
  seats: SeatId[];
  seat: P3;
  outside?: P3; handle?: P3;
  out?: number;
  cut?: { y0: number; belt: number; y1: number; a0: number; a1: number; b0?: number; b1: number; open?: boolean };
}

export interface Layout { doors: DoorPlan[]; own: boolean; bus: boolean; bySeat: Map<SeatId, number>;   told?: [P3, number][] }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function noteDoors(scene: THREE.Object3D, e: AssetEntry, role: string, kind: VehicleKind, drop: number, coarse = false): DoorNotes {
  const x = e.extra ?? {}, anchors = (x.anchors ?? {}) as Record<string, unknown>, pivots = (x.pivots ?? {}) as Record<string, unknown>;
  const w = new Vector3();
  const find = (n: string, from: Record<string, unknown> = anchors): P3 | undefined => {
    const o = scene.getObjectByName(n);
    if (o) return o.getWorldPosition(w).toArray() as P3;
    const q = from[n];
    return isP3(q) ? q : undefined;
  };
  const seats: Record<number, P3> = {};
  const names = new Set(Object.keys(anchors));
  scene.traverse((o) => { if (o.name.startsWith('anchor_seat_')) names.add(o.name); });
  for (const n of names) {
    const i = /^anchor_seat_(\d+)$/.exec(n)?.[1], p = i && find(n);
    if (p) seats[Number(i)] = [p[0], p[1] - drop, p[2]];
  }
  const hinges: DoorNotes['hinges'] = {}, spec = !!x.cabin_spec;
  const said = hingesIn(x.doors);
  const drv = find('anchor_seat_driver') ?? [-0.4, 0.5, 0];
  for (const k of SLOTS) {
    const d = said[`door_${k}`], works = !!d && (slides(d) || swings(d));
    if (spec ? !works : k[0] === 'r' && !works) continue;
    const guess = spec && !isP3(pivots[`door_${k}`]) && !scene.getObjectByName(`door_${k}`);
    const at: P3 | undefined = guess ? [(k[1] === 'l' ? -1 : 1) * 0.9, drv[1], drv[2] + (k[0] === 'f' ? -0.8 : 0.3)] : find(`door_${k}`, pivots);
    if (!at) continue;
    const slide = d && slides(d) ? clamp(d.slide![2], -2, 2) : 0, angle = d && !slide && swings(d) ? Math.min(1.4, Math.abs(d.open_rad!)) : 0;
    hinges[k] = { at, angle, slide, ...(slide && d!.slide![0] ? { out: clamp(Math.abs(d!.slide![0]), 0, 0.3) } : {}), ...(guess && { guessed: true }), ...(isP3(d?.handle) && { handle: d.handle }) };
    const node = spec ? scene.getObjectByName(`door_${k}`) : undefined, box = node && new Box3().setFromObject(node);
    if (box && box.max.z - box.min.z > 0.4) hinges[k].span = [box.min.z, box.max.z];
  }
  const told = x.seats && typeof x.seats === 'object' && !Array.isArray(x.seats) ? (x.seats as Record<string, { door?: unknown; exit?: unknown } | null>) : {};
  const ways: NonNullable<DoorNotes['ways']> = {}, exits: Record<string, P3> = {};
  for (const [name, w] of Object.entries(told)) {
    const i = /^anchor_seat_(driver|\d+)$/.exec(name)?.[1];
    if (i && w && typeof w === 'object') ways[i === 'driver' ? i : Number(i)] = { door: typeof w.door === 'string' ? w.door.replace(/^door_/, '') : undefined, exit: typeof w.exit === 'string' ? find(w.exit) : undefined };
  }
  const rightHand = (find('anchor_seat_driver')?.[0] ?? 0) > 0.05;
  const named: [string, string][] = [['rl', 'anchor_exit_rl'], ['rr', 'anchor_exit_rr']];
  if (spec) named.push(rightHand ? ['fr', 'anchor_exit'] : ['fl', 'anchor_exit'], rightHand ? ['fl', 'anchor_exit_l'] : ['fr', 'anchor_exit_r']);
  for (const [k, name] of named) { const p = find(name); if (p) exits[k] = p; }
  const tags = e.tags ?? [], words = `${e.id} ${e.subcategory ?? ''} ${tags.join(' ')}`;
  const front = Object.values(said)[0] as { outside?: string } | undefined;
  return {
    kind, seats, hinges, exits, ways, whole: spec && Object.keys(hinges).length > 0,
    open: (role === 'cart' && !spec) || (/\b(golf_?cart|cart|buggy|atv|gator)\b/.test(words) && !Object.keys(hinges).length),
    single: /\b(two|2|three|3)[ _-]?doors?\b/.test(words) || x.door_count === 2,
    bus: typeof front?.outside === 'string' ? find(front.outside) : undefined,
    still: spec && coarse,
  };
}

const layoutOf = new WeakMap<Model, Layout>();
const empty: Layout = { doors: [], own: false, bus: false, bySeat: new Map() };
const REARED = new Set<VehicleKind>(['sedan', 'hatchback', 'suv', 'taxi', 'police']);

export function layoutFor(m: Model, kind?: VehicleKind): Layout {
  let l = layoutOf.get(m);
  if (!l) layoutOf.set(m, (l = m.spec.two || m.doorNotes?.open ? empty : plan(m, kind)));
  return l;
}

function plan(m: Model, guess?: VehicleKind): Layout {
  const s = m.spec, builtIn = m.key in SPECS && SPECS[m.key as VehicleKind] === s;
  const kind = m.doorNotes?.kind ?? (builtIn ? (m.key as VehicleKind) : guess ?? (Object.keys(SPECS) as VehicleKind[]).find((k) => SPECS[k].name === s.name) ?? 'sedan');
  const [dx, dy, dz] = m.seat, dside = dx > 0.05 ? 1 : -1, hw = s.w / 2;
  const n = m.doorNotes, seats = new Map<SeatId, P3>([['driver', m.seat]]);
  if (n) for (const [k, p] of Object.entries(n.seats)) seats.set(Number(k), p);
  if (n && !n.whole && !Object.keys(n.seats).length && m.cabin) {
    for (const q of m.cabin.seats) if (!q.driver && q.at[2] > dz + 0.4) seats.set(seats.size + 20, [q.at[0], q.at[1] + 0.03, q.at[2]]);
  }
  const bySeat = new Map<SeatId, number>();

  if (kind === 'bus' || m.doorTime || m.trailer) {
    const z = n?.bus?.[2] ?? (builtIn ? -s.l / 2 + 0.95 : Math.max(-s.l / 2 + 0.8, dz + 0.1)), len = builtIn ? 1.2 : 1.1;
    bySeat.set('driver', 0);
    return { own: !!m.doorTime || !!m.trailer, bus: true, bySeat, doors: [{ id: 'bus', side: 1, row: 0, slide: len * 0.9, angle: 0, hx: hw, hz: z - len / 2, z0: z - len / 2, z1: z + len / 2, x: hw, seats: ['driver'], seat: m.seat,
      cut: builtIn ? { y0: 0.35, belt: 1.3, y1: 2.5, open: true, a0: z - len / 2, a1: z - len / 2, b1: z + len / 2 } : undefined }] };
  }

  if (!n ? !m.cabin : (!n.whole && !Object.keys(n.seats).length && Math.abs(dx) > 0.15 && !n.hinges.fl?.slide)) seats.set(0, [-dx, dy, dz]);
  if (n && !n.whole && kind === 'taxi' && !Object.values(n.seats).some((p) => p[2] > dz + 0.62)) { seats.set(1, [dx, dy, dz + 0.85]); seats.set(2, [-dx, dy, dz + 0.85]); }
  const shape = builtIn ? builtInShape(kind) : null;
  if (shape && shape.rows.length > 1) { const rz = shape.rows[1].seat; seats.set(1, [dx, dy, rz]); seats.set(2, [-dx, dy, rz]); }
  else if (!n && m.cabin) for (const q of m.cabin.seats) { if (typeof q.name === 'number') seats.set(q.name, [q.at[0], q.at[1] + 0.03, q.at[2]]); }
  else if (!n && REARED.has(kind)) { seats.set(1, [dx, dy, dz + 0.85]); seats.set(2, [-dx, dy, dz + 0.85]); }
  const rear = [...seats.values()].filter((p) => p[2] > dz + 0.4).sort((a, b) => a[2] - b[2])[0];
  const [fa, ra] = [s.axles[0], s.axles[s.axles.length - 1]], r = m.wheelR || s.r;
  const tall = s.h > 2.1 || dy > 1.25;

  const rows: { z0: number; z1: number; seatZ: number; slide: number; angle: number; hx: number; cut?: DoorPlan['cut'] }[] = [];
  if (shape) for (const q of shape.rows) rows.push({ z0: q.z0, z1: q.z1, seatZ: q.seat, slide: q.slide ?? 0, angle: 1.1, hx: q.x, cut: q.cut });
  else {
    const h = n?.hinges.fl ?? n?.hinges.fr, h2 = n?.hinges.rl ?? n?.hinges.rr, big = kind === 'sports' || !!n?.single;
    const known = !!n?.whole && !h?.guessed;
    let z0 = h && (known || Math.abs(h.at[2] - (dz - 0.8)) < 0.7) ? h.at[2] : dz - 0.8;
    if (!tall && !n?.whole && z0 < dz - 0.6) z0 = Math.min(Math.max(z0, fa + r * 0.9), dz - 0.55);
    const rz = rear?.[2] ?? (h2 ? h2.at[2] + 0.6 : 0), rowsTwo = h2 ? true : !n?.whole && !!rear && !big && rz - dz > 0.62;
    const z1 = h2 ? Math.min(h2.at[2] - 0.01, dz + 0.6) : rowsTwo ? clamp(dz + (rz - dz) * 0.33, dz + 0.22, dz + 0.45) : dz + (big ? 0.52 : tall ? 0.38 : 0.4);
    const x = h ? Math.min(Math.abs(h.at[0]), hw + 0.05) : hw * 0.97;
    rows.push({ z0, z1: Math.max(z1, z0 + (h2 ? 0.5 : 0.8)), seatZ: dz, slide: h?.slide ?? 0, angle: h?.angle || 1.1, hx: x });
    if (rowsTwo) {
      const van = kind === 'van' && !h2, gap = rows[0].z1 + (van ? 0.12 : 0.01);
      const a = h2 ? h2.at[2] : rz - gap > 1.1 ? rz - 0.7 : gap;
      const b = van ? Math.max(a + 0.9, Math.min(a + 1.25, ra + 0.3)) : Math.min(rz + 0.42, Math.max(a + 0.75, ra - r * 0.3));
      rows.push({ z0: a, z1: Math.max(b, a + 0.72), seatZ: rz, slide: van ? (b - a) * 0.85 : h2?.slide ?? 0, angle: h2?.angle || 1.1, hx: x });
    }
  }
  const doors: DoorPlan[] = [];
  rows.forEach((q, row) => {
    for (const side of [-1, 1]) {
      const key = `${row ? 'r' : 'f'}${side < 0 ? 'l' : 'r'}`, h = n?.hinges[key];
      if (!h && (n?.whole || (row && (n?.hinges.rl || n?.hinges.rr)))) continue;
      const sx = Math.abs(dx) > 0.15 ? side * Math.abs(dx) : side * hw * 0.4;
      doors.push({ id: key, side, row, slide: h?.slide || q.slide, angle: side * (h?.angle || q.angle), hx: h && n?.whole && !h.guessed ? h.at[0] : side * q.hx, hz: h && n?.whole && !h.guessed ? h.at[2] : q.z0, z0: q.z0, z1: q.z1, x: q.hx, seats: [], seat: [sx, dy, q.seatZ], cut: q.cut, outside: n?.exits?.[key], handle: h?.handle, out: h?.out, ...(h?.span && { z0: h.span[0], z1: h.span[1] }) });
    }
  });
  const given: [P3, number][] = [];
  for (const [id, p] of seats) {
    const way = n?.ways?.[id], told = way?.door ? doors.findIndex((d) => d.id === way.door) : -1;
    const i = told >= 0 ? told : pick(doors, Math.abs(p[0]) < 0.1 ? dside * 0.3 : p[0], p[2]);
    if (told >= 0) given.push([p, told]);
    bySeat.set(id, i); doors[i].seats.push(id);
    if (doors[i].seats.length === 1 && Math.abs(p[0]) >= 0.1) doors[i].seat = p;
    if (doors[i].seats.length === 1 && way?.exit) doors[i].outside = way.exit;
  }
  const cabin = m.cabin ?? (builtIn ? builtInLayout(kind) : null);
  if (cabin) {
    bySeat.clear();
    for (const d of doors) d.seats = [];
    cabin.seats.forEach((q, k) => {
      const id: SeatId = q.name ?? (k ? k - 1 : 'driver'), p: P3 = [q.at[0], q.at[1] + 0.03, q.at[2]];
      const way = n?.ways?.[id], told = way?.door ? doors.findIndex((d) => d.id === way.door) : -1;
      if (told >= 0) { bySeat.set(id, told); doors[told].seats.push(id); return; }
      const across = q.exit ? q.exit[0] : !k ? dx || dside : Math.abs(p[0]) > 0.15 ? p[0] : -dside;
      const i = pick(doors, across, q.exit ? q.exit[2] : p[2]);
      if (q.exit || Math.abs(p[0]) <= 0.15) given.push([p, i]);
      bySeat.set(id, i); doors[i].seats.push(id);
    });
  }
  return { doors, own: false, bus: false, bySeat, told: given };
}

export function standing(p: DoorPlan): [number, number] {
  return p.outside ? [p.outside[0], p.outside[2]] : [p.side * (p.x + 0.6), (p.z0 + p.z1) / 2 + (p.slide ? 0 : 0.25)];
}

export function seatIndex(L: Layout, m: Model, seat: SeatId | { x: number; z: number }) {
  if (!L.doors.length) return -1;
  const [x, , z] = m.seat;
  if (seat && typeof seat === 'object') return Number.isFinite(seat.x + seat.z) ? serving(L, seat.x, seat.z, x || -1) : -1;
  const i = L.bySeat.get(seat);
  if (i !== undefined) return i;
  if (typeof seat !== 'number' || !Number.isInteger(seat) || seat < 0) return -1;
  const left = x > 0.05 ? 1 : -1;
  return pick(L.doors, (seat % 2 ? left : -left) * 0.4, seat === 0 ? z : z + 0.85);
}

function serving(L: Layout, x: number, z: number, fallback: number) {
  for (const [p, i] of L.told ?? []) if (Math.abs(p[0] - x) < 0.25 && Math.abs(p[2] - z) < 0.3) return i;
  return pick(L.doors, Math.abs(x) < 0.1 ? fallback : x, z);
}

function pick(doors: readonly DoorPlan[], x: number, z: number) {
  let best = 0, score = Infinity;
  doors.forEach((d, i) => {
    const off = Math.abs(z - d.seat[2]), k = (x * d.side < 0 && Math.abs(x) > 0.05 ? 100 : 0) + Math.min(off, Math.max(d.z0 - z, z - d.z1, 0) + 0.3 * off);
    if (k < score) { score = k; best = i; }
  });
  return best;
}

interface Row { z0: number; z1: number; x: number; seat: number; slide?: number; cut: NonNullable<DoorPlan['cut']> }

function shellRows(body: Body, off: number, edges: number[], seat: (i: number) => number, floor = -9): Row[] {
  const c = body.s.cab!, s0 = c.z0 + (c.gs ?? 0.06), s1 = c.z1 + 0.07, g0 = c.g0 ?? c.z3 - 0.25, g1 = c.g1 ?? c.z2 - 0.1, pw = 0.045, H = 0.94;
  const lean = (p: number) => (s1 + ((g1 - s1) * (p - s0)) / (g0 - s0) - p) * 0.25;
  const at = (zb: number, zt: number) => body.cabPt(c, zb, zt, H, 1);
  const rows: Row[] = [];
  for (let i = 0; i + 1 < edges.length && i < 2; i++) {
    const z0 = edges[i], z1 = edges[i + 1], zm = (z0 + z1) / 2, pillar = (z: number) => c.pillars.includes(z);
    const [a0, A] = i === 0 ? [s0, at(s0, s1)] : pillar(z0) ? [z0 + pw, at(z0 + pw, z0 + lean(z0) + pw)] : [z0, at(z0, z0)];
    const gb = Math.min(g0, z1 + 0.03), [b0, B] = pillar(z1) ? [z1 - pw, at(z1 - pw, z1 + lean(z1) - pw)] : [gb, at(gb, Math.min(g1, gb))];
    rows.push({ z0: z0 + off, z1: z1 + off, x: body.sx(zm, 0.7 * body.top(zm)), seat: seat(i),
      cut: { y0: Math.max(floor, body.bot(zm) + 0.086), belt: body.top(zm) - 0.01, y1: Math.min(A[1], B[1]), a0: a0 + off, a1: A[2] + off, b0: b0 + off, b1: B[2] + off } });
  }
  return rows;
}

function builtInShape(k: VehicleKind): { rows: Row[] } {
  const s = SPECS[k], e = s.l / 2, dz = s.seat[2];
  const box = (z0: number, z1: number, x: number, y0: number, belt: number, y1: number, a0: number, b0: number, seat: number): Row => ({ z0, z1, x, seat, cut: { y0, belt, y1, a0, a1: a0, b0, b1: b0 } });
  if (k === 'ambulance' || k === 'truck') {
    const t = cabShell(k), c = t.body.s.cab!;
    return { rows: shellRows(t.body, t.mid, [c.z0 + 0.04, c.g0! + 0.04], () => dz, 0.95) };
  }
  if (k === 'firetruck') return { rows: [{ ...box(-e + 0.36, -e + 1.55, s.w / 2, 0.9, 1.8, 2.6, -e + 0.4, -e + 1.5, dz) }, box(-e + 1.77, -1.71, s.w / 2, 1.26, 1.8, 2.6, -e + 1.8, -1.75, -2.05)] };
  const look = carLook(k)!, body = new Body(look.shell), c = look.shell.cab!, edges = doorSeams(k, look, body);
  const rows = shellRows(body, 0, edges, (i) => (i ? Math.min(dz + 0.85, c.z3 - 0.5) : dz));
  if (k === 'van') {
    const z0 = edges[1] + 0.15, z1 = z0 + 1.3, belt = body.top(0) - 0.01;
    rows.push({ ...box(z0, z1, body.sx(0, 1), 0.52, belt, 2.2, z0, z1, 0.1), slide: 1.15 });
    const cut = rows[1].cut; cut.open = true;
  }
  return { rows };
}
