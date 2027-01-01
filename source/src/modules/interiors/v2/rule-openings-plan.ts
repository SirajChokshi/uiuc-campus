
import type { XZ } from '../../../core/data.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { traffic } from '../gen/ease.ts';
import { isGrand } from '../gen/stairs.ts';
import { curated } from '../gen/wares.ts';
import { clamp, rectOf, segDist } from '../geom.ts';
import { isCirculation, type Kind, type Use } from '../kinds.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';
import { along, cutOf, onWall } from './doors-leaves.ts';
import type { Site } from './pass.ts';

export interface Openings {
  home: string[];
  house: boolean;
  fronts: Map<Door, number>;
  closed: number;
  moved: number;
  narrowed: number;
}
const floors = new WeakMap<Plan, Openings>();
export const openingsOf = (p: Plan) => floors.get(p);

export const FRONT = 1.2;
const FRONT_H = 2.2;
const CLEAR = 0.36 + HALF * 0.6;

const kinds = (s: string) => new Set(s.split(' ') as Kind[]);
const LIVED = kinds('apartment living bedroom bathroom dining_room kitchen hall');
const PUBLIC = kinds('corridor lobby concourse hall stairs');
const SLEEP = kinds('bedroom dorm');
const WET = kinds('restroom bathroom');
const TRADE = kinds('shop restaurant cafe bar salon bank counter');
const QUIET = kinds('classroom lecture meeting clinic bedroom dorm restaurant cafe worship');
const CLEAN = kinds('classroom bedroom dorm cafe restaurant clinic');
const PRIVATE = kinds('bedroom dorm bathroom restroom apartment clinic office meeting locker');
const DOORED = kinds('bedroom dorm bathroom restroom apartment clinic office meeting storage mechanical locker kitchen_pro laundry mailroom classroom lab');
const DOMESTIC = kinds('living dining_room kitchen hall');
const WORKS = kinds('workshop garage storage mechanical');

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cell = (p: Plan, [x, z]: XZ) => p.grid.idx(x, z);
const core = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';
const text = (r: PRoom) => `${r.src.kind ?? ''} ${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
const inner = (d: Door) => d.b >= 0 && (d.kind === 'door' || d.kind === 'open');

export function homesOf(s: Pick<Site, 'use' | 'L'>, p: Plan): { home: string[]; house: boolean } {
  const kind = (s.L.kind ?? '').toLowerCase(), flats = p.rooms.some((r) => r.kind === 'apartment' || partOf(r));
  const house = !flats && (/^(house|home|residential|greek_house)$/.test(kind) || (s.use === 'house' && /^(apartments?|other|)$/.test(kind)));
  const home = p.rooms.map((r) => {
    const part = partOf(r);
    if (r.kind === 'reserved' || r.src.home) return '';
    if (part) return part.main.src.unit || part.main.src.id;
    if (house) return r.kind === 'garage' ? '' : 'house';
    if (r.src.unit) return r.src.unit;
    if (r.kind === 'apartment') return r.src.id;
    return r.kind === 'bedroom' && (s.use === 'hotel' || s.use === 'apartments' || s.use === 'dorm') ? r.src.id : '';
  });
  if (!house) {
    const loose = (r: PRoom) => !home[r.i] && !r.src.tenant && !r.src.home && (r.kind === 'living' || r.kind === 'dining_room' || (r.kind === 'bedroom' && s.use !== 'museum'));
    const joins = (r: PRoom) => loose(r) || (!home[r.i] && !r.src.tenant && !r.src.home && LIVED.has(r.kind) && r.src.kind !== 'break_room');
    for (const r of p.rooms) {
      if (!loose(r)) continue;
      const group = [r];
      home[r.i] = r.src.id;
      for (const q of group) for (const d of q.doors) {
        const o = inner(d) ? p.rooms[across(d, q.i)] : undefined;
        if (o && joins(o)) { home[o.i] = r.src.id; group.push(o); }
      }
    }
  }
  return { home, house };
}

const kept = (p: Plan, r: PRoom) => (!!r.src.space && !r.src.space.derived && !r.src.spaceOf) || !!r.src.home || !!r.faces || !!r.look?.set || r.kind === 'reserved' || r.kind === 'bar' || isGrand(r) || Array.isArray(r.src.furniture) || curated(p, r) || r.src.kind === 'stage' || r.src.kind === 'void';
const held = (p: Plan, r: PRoom) => !!r.src.home || !!r.faces || r.kind === 'reserved' || isGrand(r) || Array.isArray(r.src.furniture) || curated(p, r);

function movable(p: Plan, d: Door, O: Openings) {
  if (!inner(d) || d.gap || d.wall.gap || d.wall.left < 0 || d.wall.right < 0 || !cutOf(d)) return false;
  const A = p.rooms[d.a], B = p.rooms[d.b];
  if (!A.reached || !B.reached || branded(A)?.door === d || branded(B)?.door === d) return false;
  const homely = !!(O.home[d.a] || O.home[d.b]);
  const stop = (r: PRoom) => (homely && (O.home[r.i] || PUBLIC.has(r.kind)) ? held(p, r) : kept(p, r));
  return !stop(A) && !stop(B);
}

type Marked = [number, boolean][];
function wallUp(p: Plan, w: Wall, t0: number, t1: number): Marked {
  const a = onWall(w, t0), b = onWall(w, t1), r = rectOf([a, b]), g = p.grid, got: Marked = [];
  g.forRect({ x0: r.x0 - CLEAR, z0: r.z0 - CLEAR, x1: r.x1 + CLEAR, z1: r.z1 + CLEAR }, (k) => {
    if (p.block[k] || segDist(g.cx(k), g.cz(k), a, b).d >= CLEAR) return;
    got.push([k, p.lanes.delete(k)]); p.block[k] = 1;
  });
  return got;
}
function undo(p: Plan, got: Marked) { for (const [k, lane] of got) { p.block[k] = 0; if (lane) p.lanes.add(k); } }

function holds(p: Plan, got: Marked, d: Door): Uint8Array | null {
  if (got.some(([k]) => k === p.root || p.wings.includes(k))) return null;
  const next = p.flood(p.starts()), most = 1.5 / p.grid.cell ** 2;
  let lost = 0;
  for (let k = 0; k < next.length; k++) if (p.reach[k] && !next[k] && !p.block[k] && ++lost > most) return null;
  const stays = (q: XZ) => { const k = cell(p, q); return !p.reach[k] || !!next[k]; };
  if (!p.exits.every((e) => stays(e.spot) && (!e.land || stays(e.land))) || !p.links.every((l) => stays(l.spot))) return null;
  return [d.a, d.b].every((i) => !!next[cell(p, p.rooms[i].spot)] || p.nearest(...p.rooms[i].spot, 20, (k) => p.cellRoom[k] === i && !!next[k]) >= 0) ? next : null;
}

function trim(p: Plan, got: Marked) { for (const [k] of got) p.reach[k] = 0; return p.reach; }

function settle(p: Plan, d: Door, next: Uint8Array) {
  p.reach = next;
  for (const i of [d.a, d.b]) { const r = p.rooms[i]; if (!next[cell(p, r.spot)]) r.spot = p.spotNear(r.spot[0], r.spot[1], i) ?? r.spot; }
}

function close(p: Plan, d: Door, O: Openings) {
  const c = cutOf(d)!, got = wallUp(p, d.wall, c.t0, c.t1), next = holds(p, got, d);
  if (!next) { undo(p, got); return false; }
  d.wall.cuts = d.wall.cuts.filter((q) => q !== c);
  p.doors = p.doors.filter((q) => q !== d);
  for (const i of [d.a, d.b]) {
    const r = p.rooms[i], part = partOf(r);
    r.doors = r.doors.filter((q) => q !== d);
    if (part?.entry === d) part.entry = r.doors.find((q) => O.home[across(q, i)] !== O.home[i]) ?? r.doors[0];
  }
  settle(p, d, next);
  O.closed++;
  return true;
}

function reshape(p: Plan, d: Door, O: Openings, w: number, h: number, most = Infinity) {
  const c: Cut = cutOf(d)!, cw = c.t1 - c.t0;
  let did = false;
  if (w < cw - 0.15) {
    const mid = (c.t0 + c.t1) / 2, t0 = mid - w / 2, t1 = mid + w / 2;
    const spots = new Set([...p.exits.flatMap((e) => (e.land ? [e.spot, e.land] : [e.spot])), ...p.links.map((l) => l.spot)].map((q) => cell(p, q)));
    const got = [...wallUp(p, d.wall, c.t0, t0), ...wallUp(p, d.wall, t1, c.t1)];
    const lane = ([k, was]: [number, boolean]) => was || spots.has(k) || k === p.root || p.wings.includes(k) || Math.abs(along(d.wall, p.pt(k)) - mid) < w / 2 - 0.3;
    undo(p, got.filter(lane));
    const rest = got.filter((q) => !lane(q)), next = cw - w < 0.5 ? trim(p, rest) : holds(p, rest, d);
    if (next) { c.t0 = t0; c.t1 = t1; d.w = w; settle(p, d, next); did = true; } else undo(p, rest);
  }
  if (d.w <= most && (did || most < Infinity)) {
    if (h < c.y1 - 0.05) { c.y1 = d.h = h; did = true; }
    if (most < Infinity && d.kind !== 'door') { c.kind = d.kind = 'door'; did = true; }
  }
  if (did) O.narrowed++;
}
const enclose = (p: Plan, d: Door, O: Openings, w: number, h: number, most: number) => reshape(p, d, O, w, h, most);

export function misplaced(A: PRoom, B: PRoom, O: Pick<Openings, 'home' | 'house'>, use: Use): boolean {
  const ha = O.home[A.i], hb = O.home[B.i];
  if (ha && hb && ha !== hb) return true;
  const bay = (r: PRoom) => r.kind === 'garage' || /service_bay|sally port|apparatus_bay/.test(text(r));
  const one = (x: PRoom, y: PRoom) => {
    const a = x.kind, b = y.kind, home = !!O.home[x.i];
    if (WET.has(a) && b === 'kitchen_pro') return true;
    if (a === 'restroom' && b === 'kitchen' && !O.house) return true;
    if (bay(x) && QUIET.has(b) && use !== 'parking') return true;
    if (a === 'mechanical' && (CLEAN.has(b) || home)) return true;
    if ((SLEEP.has(a) || a === 'apartment') && (TRADE.has(b) || b === 'kitchen_pro' || b === 'dining')) return true;
    if (home && !O.home[y.i] && (b === 'elevator' || b === 'restroom' || b === 'storage' || b === 'workshop' || b === 'fitness')) return true;
    if (a === 'restroom' && !x.src.tenant && (b === 'office' || b === 'meeting' || b === 'counter' || b === 'storage' || b === 'mechanical' || b === 'worship' || b === 'clinic')) return true;
    return false;
  };
  if (one(A, B) || one(B, A)) return true;
  if (A.src.tenant && B.src.tenant && A.src.tenant !== B.src.tenant && TRADE.has(A.kind) && TRADE.has(B.kind)) return true;
  if (!ha && !hb && A.kind === B.kind && (A.kind === 'dorm' || A.kind === 'office' || A.kind === 'meeting' || A.kind === 'restroom' || A.kind === 'clinic')) return Math.max(A.area, B.area) < 60;
  return false;
}

function served(p: Plan, i: number, d: Door, O: Openings, use: Use) {
  const r = p.rooms[i];
  return r.doors.some((o) => {
    if (o === d) return false;
    if (o.kind === 'exit') return true;
    if (!inner(o)) return false;
    const q = p.rooms[across(o, i)];
    return q.reached && q.kind !== 'elevator' && !misplaced(r, q, O, use);
  });
}

function routed(p: Plan, d: Door, O: Openings) {
  const hubs = new Set<number>(p.links.map((l) => l.room));
  for (const e of p.exits) hubs.add(e.door.a);
  const out = (from: number) => {
    const seen = new Set([from]);
    for (const i of seen) {
      if (hubs.has(i) || (isCirculation(p.rooms[i].kind) && !O.home[i])) return true;
      for (const o of p.rooms[i].doors) if (o !== d && inner(o)) seen.add(across(o, i));
    }
    return false;
  };
  return out(d.a) && out(d.b);
}

function rehang(p: Plan, r: PRoom, O: Openings): { d: Door; back: () => void } | null {
  const width = O.home[r.i] ? FRONT : 1.5, g = p.grid;
  for (const w of r.walls.slice().sort((m, n) => n.len - m.len)) {
    if (w.len < width + 0.5) break;
    const j = w.left === r.i ? w.right : w.left, hall = p.rooms[j];
    if (!hall || w.gap || !hall.reached || !isCirculation(hall.kind) || O.home[j] || kept(p, hall)) continue;
    const sg = w.left === r.i ? 1 : -1, h = Math.min(O.home[r.i] ? FRONT_H : 2.3, r.h, hall.h);
    for (const k of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const t = clamp(w.len * k, width / 2 + 0.25, w.len - width / 2 - 0.25), t0 = t - width / 2, t1 = t + width / 2;
      if (w.cuts.some((c) => c.t0 < t1 + 0.3 && c.t1 > t0 - 0.3)) continue;
      const ok = (side: number, i: number, deep: number) => [-0.4, 0, 0.4].every((o) => { const q = cell(p, onWall(w, t + o * width, side * deep)); return q >= 0 && p.cellRoom[q] === i && (o !== 0 || !!p.reach[q]); });
      if (!ok(sg, r.i, 1.1) || !ok(-sg, j, 0.9)) continue;
      const at = onWall(w, t);
      if (hall.doors.some((o) => far(o.at, at) < (o.w + width) / 2 + 0.4) || r.doors.some((o) => far(o.at, at) < 1.5)) continue;
      const c: Cut = { t0, t1, y0: 0, y1: h, kind: 'door' }, d: Door = { at, n: [-w.dz * sg, w.dx * sg], w: width, h, kind: 'door', a: r.i, b: j, wall: w, gap: 0 };
      w.cuts.push(c); p.doors.push(d); r.doors.push(d); hall.doors.push(d);
      const freed: number[] = [], a = onWall(w, t0, -1), b = onWall(w, t1, 1), was = p.reach;
      const walls = [...r.walls, ...hall.walls].filter((q, n, l) => l.indexOf(q) === n && segDist(at[0], at[1], q.a, q.b).d < 3).flatMap((q) => p.solids(q).map(([u, v]) => [onWall(q, u), onWall(q, v)]));
      g.forRect(rectOf([a, b]), (q) => {
        if (p.block[q] !== 1 || (p.cellRoom[q] !== r.i && p.cellRoom[q] !== j)) return;
        const x = g.cx(q), z = g.cz(q), off = Math.abs((x - at[0]) * d.n[0] + (z - at[1]) * d.n[1]);
        const lane = off <= 0.7 && Math.abs(along(w, [x, z]) - t) <= 0.25;
        if (!lane && walls.some(([m, n]) => segDist(x, z, m, n).d < CLEAR)) return;
        p.block[q] = 0; freed.push(q); if (lane) p.lanes.add(q);
      });
      p.reach = p.flood(p.starts());
      const back = () => {
        for (const q of freed) { p.block[q] = 1; p.lanes.delete(q); }
        w.cuts = w.cuts.filter((q) => q !== c); p.doors = p.doors.filter((q) => q !== d);
        r.doors = r.doors.filter((q) => q !== d); hall.doors = hall.doors.filter((q) => q !== d); p.reach = was;
      };
      if (p.reach[cell(p, at)]) return { d, back };
      back();
    }
  }
  return null;
}

function closeMisplaced(p: Plan, O: Openings, use: Use) {
  for (const d of p.doors.slice()) {
    if (!movable(p, d, O)) continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (!misplaced(A, B, O, use)) continue;
    if (served(p, d.a, d, O, use) && served(p, d.b, d, O, use) && routed(p, d, O) && close(p, d, O)) continue;
    for (const r of [A, B]) {
      const part = partOf(r);
      if (O.house || (part && part.main !== r) || (O.home[r.i] && WET.has(r.kind)) || isCirculation(r.kind)) continue;
      const alt = rehang(p, r, O);
      if (!alt) continue;
      if (routed(p, d, O) && close(p, d, O)) { O.closed--; O.moved++; break; }
      alt.back();
    }
  }
}

function oneFront(p: Plan, O: Openings) {
  if (O.house) return;
  const by = new Map<string, Door[]>();
  for (const d of p.doors) {
    if (!inner(d)) continue;
    const a = O.home[d.a], b = O.home[d.b];
    if (a === b) continue;
    for (const h of [a, b]) if (h) { const l = by.get(h); if (l) l.push(d); else by.set(h, [d]); }
  }
  for (const [h, list] of by) {
    if (list.length < 2) continue;
    const worth = (d: Door) => {
      const i = O.home[d.a] === h ? d.a : d.b, r = p.rooms[i], o = p.rooms[across(d, i)];
      return (isCirculation(o.kind) && !O.home[o.i] ? 40 : o.kind === 'stairs' ? 20 : 0) + (r.kind === 'apartment' || r.kind === 'living' || r.kind === 'hall' ? 15 : WET.has(r.kind) ? -20 : 0) + (partOf(r)?.entry === d ? 10 : 0) + (movable(p, d, O) ? 0 : 100);
    };
    const ranked = list.slice().sort((m, n) => worth(n) - worth(m));
    for (const d of ranked.slice(1)) {
      if (!p.doors.includes(d) || !movable(p, d, O)) continue;
      const i = O.home[d.a] === h ? d.a : d.b, o = across(d, i);
      if (p.rooms[o].doors.length > 1 || p.links.some((l) => l.room === o)) close(p, d, O);
    }
  }
}

function closeSeconds(p: Plan, O: Openings) {
  const pairs = new Map<number, Door[]>();
  for (const d of p.doors) if (inner(d)) { const k = Math.min(d.a, d.b) * 1e5 + Math.max(d.a, d.b), l = pairs.get(k); if (l) l.push(d); else pairs.set(k, [d]); }
  for (const list of pairs.values()) {
    if (list.length < 2) continue;
    const A = p.rooms[list[0].a], B = p.rooms[list[0].b];
    if (isCirculation(A.kind) && isCirculation(B.kind)) continue;
    const small = Math.min(A.area, B.area), stay: Door[] = [];
    for (const d of list.slice().sort((m, n) => (movable(p, m, O) ? 0 : 100) - (movable(p, n, O) ? 0 : 100) || n.w - m.w)) {
      if (stay.some((o) => small < 80 || far(o.at, d.at) < 8) && movable(p, d, O) && close(p, d, O)) continue;
      stay.push(d);
    }
  }
}

function doorWidth(r: PRoom, o: PRoom, O: Openings, use: Use, beyond: number): number {
  const k = r.kind;
  if (O.home[r.i] || O.home[o.i]) {
    if (core(r) || core(o)) return 0;
    return r.area > 60 && !SLEEP.has(k) && !WET.has(k) ? 1.9 : 1.5;
  }
  if (core(r) || core(o) || r.look?.classic || o.look?.classic) return 0;
  if (WORKS.has(k) && (use === 'industrial' || use === 'parking' || WORKS.has(o.kind) || r.area > 80)) return 0;
  if (k === 'dorm' || k === 'bathroom' || k === 'bedroom') return 1.5;
  if (PRIVATE.has(k) || k === 'storage' || k === 'mechanical' || k === 'kitchen' || k === 'laundry' || k === 'mailroom') {
    if (r.area > 120) return 0;
    return r.area < 30 && beyond < 80 ? 1.5 : 2;
  }
  if ((k === 'classroom' || k === 'lab' || k === 'computer_lab' || k === 'kitchen_pro' || k === 'music' || k === 'studio') && r.area < 120) return 2;
  return 0;
}

function narrow(p: Plan, O: Openings, use: Use) {
  const { onward, route } = traffic(p);
  const given = (p.floor.openings ?? []).filter((o) => o?.at && (o.height || o.width > 2.6)).map((o) => ({ o, at: p.frame.toLocal(o.at[0], o.at[1]) }));
  for (const d of p.doors) {
    if (!movable(p, d, O)) continue;
    const A = p.rooms[d.a], B = p.rooms[d.b], top = Math.min(A.h, B.h);
    if (O.fronts.has(d)) {
      enclose(p, d, O, FRONT, FRONT_H, 2.6);
      continue;
    }
    if (isCirculation(A.kind) && isCirculation(B.kind)) continue;
    const [r, o] = isCirculation(A.kind) ? [B, A] : isCirculation(B.kind) || A.area <= B.area ? [A, B] : [B, A];
    const homely = !!(O.home[d.a] || O.home[d.b]), beyond = onward.get(d) ?? 0;
    const said = homely ? undefined : given.find((g) => far(g.at, d.at) < 1)?.o;
    if (d.kind === 'door') {
      const w = doorWidth(r, o, O, use, beyond);
      if (!w || (said && said.width > 2.6)) continue;
      const want = !homely && route.has(d) && beyond > 200 ? Math.max(w, 2) : w;
      reshape(p, d, O, want, said?.height ? d.h : Math.min(d.h, homely ? 2.25 : 2.4));
      continue;
    }
    if (said?.height || (said && !PRIVATE.has(r.kind)) || r.look?.classic || o.look?.classic || branded(A) || branded(B)) continue;
    const works = use === 'industrial' || use === 'parking' || (WORKS.has(r.kind) && WORKS.has(o.kind)) || /loading|dock|bay|warehouse/.test(text(r));
    if (!works && (DOORED.has(r.kind) || PRIVATE.has(o.kind)) && r.area < 150 && !(r.kind === o.kind && !PRIVATE.has(r.kind))) {
      enclose(p, d, O, doorWidth(r, o, O, use, beyond) || 2, homely ? 2.25 : 2.4, 2.4);
    } else if (homely && (DOMESTIC.has(r.kind) || r.kind === 'lounge') && d.w > 3 && r.kind !== o.kind) {
      reshape(p, d, O, clamp(Math.sqrt(r.area) * 0.45, 2.2, 3), Math.min(d.h, Math.max(2.3, top - 0.3)));
    } else if (!homely && (r.kind === 'open_office' || r.kind === 'kitchen' || r.kind === 'computer_lab' || r.kind === 'game_room' || r.kind === 'music') && r.kind !== o.kind && d.w > 4 && r.area < 400) {
      reshape(p, d, O, 3, Math.min(d.h, Math.max(2.6, top - 0.3)));
    }
  }
}

export function mendOpenings(s: Pick<Site, 'use' | 'L'>, p: Plan): Openings {
  const O: Openings = { ...homesOf(s, p), fronts: new Map(), closed: 0, moved: 0, narrowed: 0 };
  floors.set(p, O);
  closeMisplaced(p, O, s.use);
  oneFront(p, O);
  closeSeconds(p, O);
  if (!O.house) for (const d of p.doors) {
    if (!inner(d) || d.gap || d.wall.gap || d.wall.left < 0 || d.wall.right < 0 || !cutOf(d)) continue;
    const a = O.home[d.a], b = O.home[d.b];
    if (a === b) continue;
    const i = a ? d.a : d.b, o = p.rooms[across(d, i)];
    if (o.kind === 'elevator' || (!O.home[o.i] && (o.kind === 'storage' || o.kind === 'garage' || o.kind === 'mechanical')) || held(p, o) || held(p, p.rooms[i]) || p.rooms[i].kind === 'garage') continue;
    O.fronts.set(d, i);
  }
  narrow(p, O, s.use);
  for (const d of [...O.fronts.keys()]) if (d.kind !== 'door' || d.w > 2.6 || d.h < 1.9) O.fronts.delete(d);
  return O;
}
