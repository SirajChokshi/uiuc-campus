
import type { Building, XZ } from '../../core/data.ts';
import { makeRng } from '../../core/load.ts';
import type { DisplayRole } from '../vehicles/api.ts';
import type { InteriorLayout } from './api.ts';
import { vocab } from './catalog.ts';
import type { Item } from './furnish.ts';
import { keepOut } from './gen/ease-clear.ts';
import { clamp, inPoly, inset, overlaps, rCenter, rd, rw, type Rect } from './geom.ts';
import type { Plan, PRoom } from './plan.ts';
import { ownerOf } from './v2/claimed.ts';

export type Parked = Item & { vehicle?: DisplayRole;   livery?: string };

export const isVehicle = (it: { kind: string }) => it.kind === 'parked_car' || it.kind === 'engine_truck';

export const MOST_PER_FLOOR = 24;
const HEADROOM = 0.25;

type Body = { role: DisplayRole; w: number; h: number; l: number;   least: number };
const body = (role: DisplayRole, w: number, h: number, l: number, least = h): Body => ({ role, w, h, l, least });
const CAR = body('car', 2.05, 1.8, 5.1, 1.55), COMPACT = body('car', 1.9, 1.7, 4.6, 1.5);
const SHOW = body('showroom', 2.05, 1.8, 5.1, 1.55);
const POLICE = body('police', 2.05, 1.85, 5.1, 1.8);
const WORK = body('work', 2.15, 2.65, 6.0, 2.05);
const AMBULANCE = body('ambulance', 2.45, 2.9, 6.7, 2.8);
const ENGINE = body('firetruck', 2.6, 3.2, 9.5, 3.05);

interface Host { id: string; name: string; kind: string; ground: boolean }
const hosts = new WeakMap<Plan, Host>();
const done = new WeakSet<Plan>();

const words = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().replace(/[_–—-]+/g, ' ') : '');

export function hostVehicles(plan: Plan, L: InteriorLayout, index: number, b: Building) {
  const ground = L.floors.find((f) => f.level === 0 && !f.basement) ?? L.floors.find((f) => !f.basement) ?? L.floors[0];
  hosts.set(plan, { id: L.buildingId ?? '', name: words(`${L.name ?? ''} ${b?.name ?? ''}`), kind: words(`${L.kind ?? ''} ${b?.kind ?? ''}`), ground: L.floors[index] === ground });
}

const POLICE_HOUSE = /\b(police|sheriff|public safety)\b/, SALLY = /\bsally ?port\b|\bprisoner\b|\bsquad\b/;
const MEDIC = /\bambulances?\b|\bems\b|\bparamedic/;
const DEALER = /\b(car|auto|automobile|vehicle|truck)s? (dealer|dealership|sales|showroom)\b|\bdealership\b|\bmotors\b|\bauto park\b/;
const OTHER_MACHINES = /\b(zamboni|resurfacer|farm|machinery|implements?|tractors?|turf|harvest|former|vacant|bicycles?|bikes?|boats?|aircraft|locomotive)\b/;
const THROUGH = /\b(ramp|passage|access|driveway|drive thru|drive through)\b/;
const FLEET = /\b(fleet|car pool|motor pool|grounds|public works|facilities|natural resources|water survey|hitch|maintenance vehicles)\b/;
const PARKING = /\b(parking|car ?park)\b/;

interface Use { bodies: Body[]; most: number;   apart: number;   seek: boolean; deck?: boolean }

const listed = (r: PRoom) => (Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => vocab(f?.item ?? '')) : []);

function reachable(r: PRoom, host: Host) {
  if (!host.ground && !r.doors.some((d) => d.kind === 'exit')) return false;
  return r.walls.some((w) => (w.left < 0 || w.right < 0) && w.len >= 2.4) || r.doors.some((d) => d.kind === 'exit');
}

function useIn(r: PRoom, host: Host, given: Item[]): Use | null {
  if (!r.reached) return null;
  const raw = String(r.src.furnishingSet || r.src.kind || '').toLowerCase(), list = listed(r), has = (w: string) => list.includes(w);
  const name = words(r.src.name), said = `${name} ${words(r.src.use)}`, open = r.src.space?.ceilingShape === 'open_air';
  if (has('tractor') || OTHER_MACHINES.test(said)) return null;

  if (raw === 'apparatus_bay' || has('fire_engine')) {
    if (!reachable(r, host)) return null;
    const medic = MEDIC.test(said) || MEDIC.test(host.name);
    return { bodies: medic ? [AMBULANCE] : [ENGINE, AMBULANCE], most: 3, apart: 3.4, seek: true };
  }
  if (r.kind === 'garage') {
    if (THROUGH.test(said) && !/\band parking\b/.test(said)) return null;
    return { bodies: [CAR, COMPACT], most: MOST_PER_FLOOR, apart: 0, seek: false, deck: true };
  }
  if (open && PARKING.test(said)) return given.length ? { bodies: [CAR, COMPACT], most: 8, apart: 0, seek: false, deck: true } : null;
  if (!reachable(r, host)) return null;

  const shop = r.kind === 'shop' || r.kind === 'lobby' || r.kind === 'gallery';
  if ((shop || r.kind === 'workshop') && (DEALER.test(said) || (shop && DEALER.test(host.name) && !r.src.tenant) || (shop && /car dealer/.test(host.kind)))) {
    return { bodies: [SHOW], most: clamp(Math.floor(r.area / 70), 1, 4), apart: 5, seek: r.area >= 60 };
  }
  if (r.kind !== 'workshop' && r.kind !== 'storage') return null;
  const bay = raw === 'service_bay';
  if (!bay && !(has('parking_stall') || has('car_lift') || (given.length && (has('car') || has('parked_car'))))) return null;
  if (r.area < 24) return null;
  const n = (per: number, most: number) => clamp(Math.round(r.area / per), 1, most);
  if (SALLY.test(said) || POLICE_HOUSE.test(host.name)) return { bodies: [POLICE], most: r.area > 300 ? 2 : 1, apart: 5, seek: true };
  if (MEDIC.test(said) || MEDIC.test(host.name)) return { bodies: [AMBULANCE], most: n(100, 3), apart: 4, seek: true };
  if (/\bwash\b/.test(said)) return { bodies: [CAR, COMPACT], most: /tunnel/.test(said) ? 2 : 1, apart: 8, seek: true };
  if (/\bhouse\b/.test(host.kind) || /attached|private/.test(said)) return { bodies: [CAR, COMPACT], most: /two car/.test(said) ? 2 : 1, apart: 2.9, seek: true };
  if (FLEET.test(said) || FLEET.test(host.name) || (!bay && /warehouse/.test(host.kind))) return { bodies: [WORK, CAR, COMPACT], most: n(110, bay ? 4 : 6), apart: 4.5, seek: bay };
  return { bodies: [CAR, COMPACT], most: n(90, 4), apart: 4.2, seek: bay };
}

const boxOf = (i: { x: number; z: number; w: number; d: number; yaw: number }): Rect => {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
};
const around = (p: XZ, m: number): Rect => ({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m });
const into = (d: { a: number; n: XZ }, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);

class Lot {
  private plan: Plan; private r: PRoom;
  private taken: Rect[] = []; private clear: Rect[]; private ways: number[];
  private i0: number; private j0: number; private W: number; private H: number; private shut: Uint8Array; private seen: Uint8Array; private queue: Int32Array;
  private joined: boolean;

  constructor(plan: Plan, r: PRoom, others: Item[], keep: XZ[]) {
    this.plan = plan; this.r = r;
    const g = plan.grid;
    this.i0 = g.ci(r.box.x0) - 1; this.j0 = g.cj(r.box.z0) - 1;
    this.W = g.ci(r.box.x1) - this.i0 + 2; this.H = g.cj(r.box.z1) - this.j0 + 2;
    this.shut = new Uint8Array(this.W * this.H); this.seen = new Uint8Array(this.W * this.H); this.queue = new Int32Array(this.W * this.H);
    for (let c = 0; c < this.shut.length; c++) {
      const i = this.i0 + (c % this.W), j = this.j0 + Math.floor(c / this.W), k = j * g.w + i;
      this.shut[c] = i < 0 || j < 0 || i >= g.w || j >= g.h || plan.cellRoom[k] !== r.i || plan.block[k] ? 1 : 0;
    }
    const pts: XZ[] = [];
    this.clear = keepOut(r);
    for (const d of r.doors) {
      const n = into(d, r.i);
      pts.push([d.at[0] + n[0] * 0.6, d.at[1] + n[1] * 0.6]);
      if (d.kind !== 'open') this.clear.push(around([d.at[0] + n[0] * 0.8, d.at[1] + n[1] * 0.8], 0.9));
    }
    const spots = [...plan.exits.filter((e) => e.door.a === r.i).flatMap((e) => (e.land ? [e.spot, e.land] : [e.spot])), ...plan.links.filter((l) => l.room === r.i).map((l) => l.spot), ...keep.filter((p) => plan.roomAt(p[0], p[1]) === r.i)];
    for (const p of spots) { pts.push(p); this.clear.push(around(p, 1.1)); }
    for (const o of others) {
      if (o.y > 1.8 || !(o.solid || o.h > 0.3)) continue;
      this.take(o);
    }
    this.ways = pts.map((p) => this.near(p)).filter((c) => c >= 0);
    this.joined = this.connects();
  }

  private cell(x: number, z: number) {
    const g = this.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0;
    return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : j * this.W + i;
  }
  private near(p: XZ) {
    for (let m = 0; m <= 1.2; m += 0.3) for (let a = 0; a < 8; a++) {
      const c = this.cell(p[0] + Math.cos(a * 0.785) * m, p[1] + Math.sin(a * 0.785) * m);
      if (c >= 0 && !this.shut[c]) return c;
      if (!m) break;
    }
    return -1;
  }
  private each(q: Rect, f: (c: number) => void) {
    const g = this.plan.grid;
    const a = Math.max(0, g.ci(q.x0) - this.i0), b = Math.min(this.W - 1, g.ci(q.x1) - this.i0), c = Math.max(0, g.cj(q.z0) - this.j0), d = Math.min(this.H - 1, g.cj(q.z1) - this.j0);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) f(j * this.W + i);
  }
  private connects() {
    if (this.ways.length < 2) return true;
    const { shut, seen, queue, W } = this;
    if (this.ways.some((c) => shut[c])) return false;
    seen.fill(0);
    let n = 0;
    seen[this.ways[0]] = 1; queue[n++] = this.ways[0];
    for (let h = 0; h < n; h++) {
      const c = queue[h];
      for (let s = 0; s < 4; s++) {
        const m = c + (s === 0 ? 1 : s === 1 ? -1 : s === 2 ? W : -W);
        if (m >= 0 && m < shut.length && !seen[m] && !shut[m]) { seen[m] = 1; queue[n++] = m; }
      }
    }
    return this.ways.every((c) => seen[c]);
  }
  take(it: Item) {
    const q = boxOf(it);
    this.taken.push(q);
    if (it.solid) this.each(inset(q, -0.3), (c) => (this.shut[c] = 1));
  }

  fits(it: Item, gap: number) {
    const q = boxOf(it), wide = inset(q, -gap), g = this.plan.grid;
    if (this.taken.some((t) => overlaps(t, wide)) || this.clear.some((t) => overlaps(t, q))) return false;
    const c = Math.cos(it.yaw), s = Math.sin(it.yaw), hw = it.w / 2 + 0.15, hd = it.d / 2 + 0.15;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const x = it.x + u * hw * c + v * hd * s, z = it.z - u * hw * s + v * hd * c;
      if (!inPoly(this.r.poly, x, z)) return false;
    }
    let ok = true;
    g.forRect(inset(q, 0.4), (k) => { if (this.plan.block[k] === 1 || this.plan.lanes.has(k)) ok = false; });
    if (!ok || !this.joined || this.ways.length < 2) return ok;
    const was = this.shut.slice();
    this.each(inset(q, -0.3), (m) => (this.shut[m] = 1));
    ok = this.connects();
    this.shut.set(was);
    return ok;
  }
}

const NUDGE: [number, number][] = [[0, 0], [0, 0.3], [0, -0.3], [0.3, 0], [-0.3, 0], [0, 0.6], [0, -0.6], [0.6, 0], [-0.6, 0], [0, 1], [0, -1]];

function sized(r: PRoom, b: Body, x: number, z: number, yaw: number, kind: string, tint: number, livery: string | undefined): Parked | null {
  const open = r.src.space?.ceilingShape === 'open_air', room = open ? 9 : r.h - HEADROOM;
  if (room < b.least) return null;
  return { kind, x, z, y: 0, yaw, w: b.w, h: Math.min(b.h, room), d: b.l, solid: true, tint, room: r.i, vehicle: b.role, ...(livery && { livery }) };
}

function liveryOf(host: Host, r: PRoom) {
  const t = `${words(r.src.name)} ${host.name}`;
  return /champaign/.test(t) ? 'champaign' : /urbana/.test(t) ? 'urbana' : /university|illinois|uipd/.test(t) ? 'uipd' : undefined;
}

export function parkVehicles(plan: Plan, items: Item[], keep: XZ[] = []): Item[] {
  const host = hosts.get(plan), first = !done.has(plan);
  done.add(plan);
  const given = new Map<number, Item[]>();
  for (const it of items) if (isVehicle(it) && !(it as Parked).vehicle) { const l = given.get(it.room); if (l) l.push(it); else given.set(it.room, [it]); }
  const wants = (r: PRoom) => given.has(r.i) || (first && !Array.isArray(r.src.furniture) && !r.src.space && (r.kind === 'workshop' || r.kind === 'shop'));
  if (!given.size && !(first && host && plan.rooms.some(wants))) return items;

  const rest = items.filter((it) => !isVehicle(it) || (it as Parked).vehicle), out: Parked[] = [];
  let left = MOST_PER_FLOOR - rest.filter(isVehicle).length;
  const decks: Parked[] = [], cleared = new Set<Item>();
  if (host) for (const r of plan.rooms) {
    if (!wants(r)) continue;
    const slots = given.get(r.i) ?? [], use = useIn(r, host, slots);
    if (!use || (!slots.length && !use.seek)) continue;
    const R = makeRng(11, `cars:${host.id}:${plan.floor.level}:${r.src.id}`), livery = liveryOf(host, r);
    const lot = new Lot(plan, r, rest.filter((o) => o.room === r.i), keep), mine: Parked[] = [];
    const kind = r.src.kind === 'apparatus_bay' || slots[0]?.kind === 'engine_truck' ? 'engine_truck' : 'parked_car';
    const free = (x: number, z: number) => mine.every((m) => Math.hypot(m.x - x, m.z - z) >= use.apart);
    const put = (it: Parked) => { lot.take(it); mine.push(it); };
    const order = slots.map((s) => ({ s, k: R() })).sort((a, b) => a.k - b.k).map((o) => o.s);
    for (const s of order) {
      if (mine.length >= (use.deck ? 400 : use.most)) break;
      if (!free(s.x, s.z)) continue;
      const yaw = s.w > s.d ? s.yaw + Math.PI / 2 : s.yaw, c = Math.cos(yaw), sn = Math.sin(yaw), tint = Math.floor(R() * 997);
      const bodies = use.bodies[0] === WORK && (mine.length ? mine.length % 2 : r.i % 2 && r.area < 100) ? use.bodies.slice(1) : use.bodies;
      find: for (const b of bodies) for (const [u, v] of use.deck ? NUDGE.slice(0, 5) : NUDGE) {
        const it = sized(r, b, s.x + u * c + v * sn, s.z - u * sn + v * c, yaw, kind, tint, livery);
        if (!it) continue find;
        if (lot.fits(it, 0.2)) { put(it); break find; }
      }
    }
    if (use.seek && first && (!mine.length || (!slots.length && use.most > 1))) seek(r, use, lot, mine, put, free, kind, livery, R);
    if (!mine.length && use.seek && first && !use.deck && ownerOf(plan, r.i)) {
      const here = rest.filter((o) => o.room === r.i), fixed = here.filter((o) => o.model?.includes('car_lift') || /column|pillar/.test(o.kind));
      seek(r, { ...use, most: 1 }, new Lot(plan, r, fixed, keep), mine, put, free, kind, livery, R);
      if (mine.length) { const q = inset(boxOf(mine[0]), -0.6); for (const o of here) if (o.y < 1.8 && overlaps(boxOf(o), q)) cleared.add(o); }
    }
    if (use.deck) decks.push(...mine); else for (const m of mine) if (left > 0) { out.push(m); left--; }
  }
  const n = Math.max(0, Math.min(left, decks.length));
  for (let i = 0; i < n; i++) out.push(decks[Math.floor(((i + 0.5) * decks.length) / n)]);
  return [...(cleared.size ? rest.filter((o) => !cleared.has(o)) : rest), ...out];
}

function seek(r: PRoom, use: Use, lot: Lot, mine: Parked[], put: (it: Parked) => void, free: (x: number, z: number) => boolean, kind: string, livery: string | undefined, R: () => number) {
  const b = r.inner, [cx, cz] = rCenter(b), long = rw(b) > rd(b), want = Math.min(use.most, 2);
  const step = Math.max(0.5, Math.sqrt((rw(b) * rd(b)) / 500)), spots: [number, number, number][] = [];
  for (let x = b.x0 + 1; x < b.x1 - 1; x += step) for (let z = b.z0 + 1; z < b.z1 - 1; z += step) spots.push([x, z, Math.hypot(x - cx, z - cz)]);
  spots.sort((p, q) => p[2] - q[2]);
  for (const body of use.bodies) {
    for (const yaw of long ? [Math.PI / 2, 0] : [0, Math.PI / 2]) {
      let tries = 0;
      for (const [x, z] of spots) {
        if (mine.length >= want) return;
        if (!free(x, z)) continue;
        const it = sized(r, body, x, z, yaw, kind, Math.floor(R() * 997), livery);
        if (!it) break;
        if (lot.fits(it, 0.5)) put(it);
        else if (++tries > 250) break;
      }
    }
    if (mine.length) return;
  }
}

export function stepAside(plan: Plan, people: { x: number; z: number; room: number; role: string }[]) {
  const boxes = plan.items.filter(isVehicle).map((it) => inset(boxOf(it), -0.4));
  if (!boxes.length) return;
  for (const n of people) {
    if (n.role === 'sit' || !boxes.some((q) => n.x > q.x0 && n.x < q.x1 && n.z > q.z0 && n.z < q.z1)) continue;
    const k = plan.nearest(n.x, n.z, 8, (c) => plan.cellRoom[c] === n.room && plan.free(c) && !!plan.reach[c] && plan.roomy(c, 0.4));
    if (k >= 0) [n.x, n.z] = plan.pt(k);
  }
}
