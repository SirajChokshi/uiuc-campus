import type { XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { fittedOf } from '../climb/beside-plan.ts';
import { across, cutOf, on } from '../climb/closedoff-edit.ts';
import { laidOn, meets } from '../climb/walkstair-plan.ts';
import { beyond } from '../climb/walkstair-spec.ts';
import { partOf } from '../gen/apartments.ts';
import { clamp, inset, rectOf, segDist } from '../geom.ts';
import { HALF, type Cut, type Door, type Plan, type PLink, type PRoom, type Wall } from '../plan.ts';
import { tidiedOf } from '../v2/doors-plan.ts';

const CLEAR = 0.36 + HALF * 0.6;

const wanted = new WeakMap<InteriorLayout, { floors: ReadonlySet<number>; ids: ReadonlySet<string>; ways: readonly { level: number; at: XZ; kind?: string }[] }>();
export const askClosed = (L: InteriorLayout, floors: ReadonlySet<number>, ids: ReadonlySet<string>, ways: readonly { level: number; at: XZ; kind?: string }[] = []) => { if (ids.size) wanted.set(L, { floors, ids, ways }); };

function entries(P: Plan, ways: readonly XZ[]) {
  const m = fittedOf(P.floor), out: number[] = [];
  for (const w of ways) {
    const a = m?.arrivals?.find((q) => Math.hypot(q.from[0] - w[0], q.from[1] - w[1]) < 0.05)?.to ?? w, [x, z] = P.frame.toLocal(a[0], a[1]);
    const i = P.roomAt(x, z), k = P.nearest(x, z, 4, (c) => P.free(c) && !!P.reach[c] && (i < 0 || P.cellRoom[c] === i));
    if (k >= 0) out.push(k);
  }
  return out;
}

function landings(P: Plan) {
  const rooms = new Set<number>(), cells: number[] = [];
  for (const l of laidOn(P)) {
    for (const r of P.rooms) if (r.src.id === l.w.hall) rooms.add(r.i);
    for (let a = 0.2; a < l.w.landing; a += 0.2) for (const s of [-0.3, 0, 0.3]) {
      const [x, z] = beyond(l, a, s * l.w.width), i = P.roomAt(x, z);
      if (i >= 0) rooms.add(i);
    }
    const [x, z] = beyond(l, l.w.landing / 2), k = P.nearest(x, z, 1, (q) => P.free(q) && !!P.reach[q]);
    if (k >= 0) cells.push(k);
  }
  return { rooms, cells };
}

export function closeRooms(L: InteriorLayout, P: Plan) {
  const w = wanted.get(L);
  if (!w || !w.floors.has(P.floor.level)) return;
  try {
    const named = new Map<number, string>();
    for (const r of P.rooms) {
      const unit = partOf(r)?.unit.id, id = w.ids.has(r.src.id) ? r.src.id : unit && w.ids.has(unit) ? unit : undefined;
      if (id) named.set(r.i, id);
    }
    const seen = new Set<number>(), own = named.size ? entries(P, w.ways.filter((q) => q.level === P.floor.level).map((q) => q.at)) : [];
    const walked = landings(P);
    for (const i of walked.rooms) {
      if (named.has(i)) console.warn(`[interiors] fill: room ${named.get(i)} stays open, since a walkable stair lands there`);
      named.delete(i);
    }
    const cores = retireCores(P, named, w.ways.some((q) => q.level === P.floor.level && q.kind === 'elevator'), walked.cells);
    for (const i of named.keys()) {
      if (seen.has(i)) continue;
      const group = [i];
      seen.add(i);
      for (let n = 0; n < group.length; n++) for (const d of P.rooms[group[n]].doors) {
        const o = across(d, group[n]);
        if (named.has(o) && !seen.has(o)) { seen.add(o); group.push(o); }
      }
      if (shut(P, new Set(group), own, walked.cells)) continue;
      let left = [...new Set(group.map((k) => named.get(k)!))];
      for (let more = left.length > 1; more && left.length;) {
        const rest = left.filter((id) => !shut(P, new Set(group.filter((k) => named.get(k) === id)), own, walked.cells));
        more = rest.length < left.length; left = rest;
      }
      for (const id of left) if (!cores.has(id)) console.warn(`[interiors] fill: room ${id} stays open, since other rooms or ways depend on it`);
    }
    for (const [i, id] of named) if (cores.has(id) && P.rooms[i].reached) asHall(P, P.rooms[i]);
    const left = tidiedOf(P)?.shut;
    if (left) for (let k = left.length - 1; k >= 0; k--) if (cores.has(named.get(left[k].behind.i) ?? '') && !P.rooms[left[k].behind.i].reached) left.splice(k, 1);
  } catch (err) { console.warn('[interiors] fill could not close rooms', err); }
}

const isCore = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';

function retireCores(P: Plan, named: Map<number, string>, lifts: boolean, walked: readonly number[]) {
  const out = new Set<string>(), R = P.cellRoom, inCore = (l: PLink, i: number) => l.room === i || R[P.grid.idx(l.spot[0], l.spot[1])] === i;
  const cores = [...named.keys()].filter((i) => isCore(P.rooms[i]));
  if (!cores.length) return out;
  for (const i of cores) {
    const mine = P.links.filter((l) => inCore(l, i)), rest = P.links.filter((l) => !mine.includes(l) && !cores.includes(l.room));
    const body = P.flood([P.grid.idx(P.rooms[i].spot[0], P.rooms[i].spot[1])]);
    const serves = (o: PLink) => !!body[P.grid.idx(o.spot[0], o.spot[1])];
    const walks = walked.some((k) => body[k]) && laidOn(P).some((w) => meets(P, w.w));
    const twin = (l: PLink) => (walks && (l.kind !== 'elevator' || !lifts)) || rest.some((o) => serves(o) && ((o.kind === 'elevator') === (l.kind === 'elevator') || (l.kind === 'elevator' && !lifts)));
    if (!mine.every(twin)) continue;
    P.links = P.links.filter((l) => !mine.includes(l));
    out.add(named.get(i)!);
  }
  return out;
}

function asHall(P: Plan, r: PRoom) {
  r.kind = 'corridor'; r.label = 'Hallway';
  r.src = { ...r.src, kind: 'corridor', name: 'Hallway' };
  delete r.src.furnishingSet; delete r.src.furnishings; delete r.src.furniture; delete r.src.space; delete r.src.finish;
  for (const d of r.doors) {
    if (d.b < 0) continue;
    const c = cutOf(d);
    if (!c) continue;
    d.kind = c.kind = 'open';
    d.h = c.y1 = Math.min(r.h, P.rooms[across(d, r.i)].h);
  }
}

export function cutsOf(P: Plan, d: Door): [Wall, Cut][] {
  const c = cutOf(d);
  if (!c) return [];
  const out: [Wall, Cut][] = [[d.wall, c]];
  if (d.gap) for (const w of [...P.rooms[d.a].walls, ...P.rooms[d.b].walls]) {
    if (w === d.wall || !w.gap || !((w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a))) continue;
    const x = d.at[0] - w.a[0], z = d.at[1] - w.a[1], t = x * w.dx + z * w.dz;
    if (Math.abs(z * w.dx - x * w.dz) > d.gap + 0.3) continue;
    const q = w.cuts.find((k) => k.y0 < 0.1 && t > k.t0 - 0.1 && t < k.t1 + 0.1);
    if (q && !out.some(([, k]) => k === q)) out.push([w, q]);
  }
  return out;
}

function shut(P: Plan, gone: Set<number>, own: readonly number[], landings: readonly number[]) {
  const rooms = [...gone].map((i) => P.rooms[i]), G = P.grid, R = P.cellRoom, cell = (p: XZ) => G.idx(p[0], p[1]);
  if (rooms.every((r) => !r.reached)) return true;
  if (rooms.some((r) => r.src.home)) return false;
  if (P.links.some((l) => gone.has(l.room) || gone.has(R[cell(l.spot)])) || P.exits.some((e) => gone.has(e.door.a))) return false;
  const doors = [...new Set(rooms.flatMap((r) => r.doors))].filter((d) => d.b >= 0 && !(gone.has(d.a) && gone.has(d.b)));
  const cuts = doors.flatMap((d) => cutsOf(P, d));
  if (doors.some((d) => !cutOf(d))) return false;

  const starts = P.starts().filter((k) => k >= 0), before = P.flood(starts);
  const joined = landings.map((k) => P.flood([k]));
  const met = laidOn(P).filter((l) => meets(P, l.w));
  const moved = starts.map((k) => {
    if (!gone.has(R[k])) return k;
    for (const d of doors) { const o = gone.has(d.a) ? d.b : d.a, s = cell(P.rooms[o].spot); if (s >= 0 && before[s]) return s; }
    return -1;
  });
  if (moved.some((k) => k < 0)) return false;

  const held = blockCuts(P, cuts);
  const undo = () => { for (const [k, lane] of held) { P.block[k] = 0; if (lane) P.lanes.add(k); } return false; };
  const from = moved.map((k) => (P.free(k) ? k : P.nearest(...P.pt(k), 4, (q) => P.free(q) && R[q] === R[k])));
  if (from.some((k) => k < 0)) return undo();
  let next = P.flood(from);
  for (let n = 0; n < landings.length; n++) {
    const k = landings[n];
    if (!P.free(k) || !next[k]) return undo();
    const part = P.flood([k]);
    if (from.some((s) => joined[n][s] && !part[s]) || own.some((s) => joined[n][s] && !part[s] && !gone.has(R[s])) || landings.some((s) => joined[n][s] && !part[s])) return undo();
    if (P.links.some((l) => { const s = cell(l.spot); return s >= 0 && joined[n][s] && !part[s]; })) return undo();
  }
  for (const k of own) if (before[k] && !next[k] && !gone.has(R[k]) && P.free(k)) { from.push(k); next = P.flood(from); }
  const had = new Int32Array(P.rooms.length), now = new Int32Array(P.rooms.length);
  for (let k = 0; k < next.length; k++) { if (before[k]) had[R[k]]++; if (next[k]) now[R[k]]++; }
  if (P.rooms.some((r) => !gone.has(r.i) && had[r.i] && (!now[r.i] || had[r.i] - now[r.i] > Math.max(60, had[r.i] * 0.1)))) return undo();
  if (met.length) {
    const had = P.reach;
    P.reach = next;
    const kept = met.every((l) => meets(P, l.w));
    P.reach = had;
    if (!kept) return undo();
  }
  const lost = (p: XZ) => { const k = cell(p); return k >= 0 && !!before[k] && !next[k]; };
  if (P.links.some((l) => lost(l.spot)) || P.exits.some((e) => lost(e.spot) || (e.land && lost(e.land)))) return undo();

  unhang(P, doors, cuts);
  const reach = P.reach.map((v, k) => (gone.has(R[k]) || (before[k] && !next[k]) ? 0 : v));
  P.reach = reach;
  if (P.root >= 0) { P.root = from[0]; P.wings = from.slice(1); }
  for (const r of P.rooms) if (!gone.has(r.i) && lost(r.spot)) r.spot = P.spotNear(r.spot[0], r.spot[1], R[cell(r.spot)], 3) ?? r.spot;

  const list = tidiedOf(P)?.shut;
  for (const d of doors) {
    const i = gone.has(d.a) ? d.a : d.b, o = P.rooms[across(d, i)];
    if (list && d.kind === 'door' && !d.gap && o.reached) list.push(face(d, i, o, P.rooms[i]));
  }
  for (const r of rooms) r.reached = false;
  return true;
}

export function blockCuts(P: Plan, cuts: readonly [Wall, Cut][]) {
  const G = P.grid, held: [number, boolean][] = [];
  for (const [w, c] of cuts) {
    const a = on(w, c.t0), b = on(w, c.t1);
    G.forRect(inset(rectOf([a, b]), -CLEAR), (k) => { if (P.cellRoom[k] >= 0 && !P.block[k] && segDist(G.cx(k), G.cz(k), a, b).d < CLEAR) { held.push([k, P.lanes.delete(k)]); P.block[k] = 1; } });
  }
  return held;
}
export function unhang(P: Plan, doors: readonly Door[], cuts: readonly [Wall, Cut][]) {
  for (const [w, c] of cuts) w.cuts = w.cuts.filter((q) => q !== c);
  const drop = new Set(doors);
  P.doors = P.doors.filter((d) => !drop.has(d));
  for (const r of P.rooms) if (r.doors.some((d) => drop.has(d))) r.doors = r.doors.filter((d) => !drop.has(d));
}

export function face(d: Door, i: number, o: PRoom, behind: PRoom) {
  const n: XZ = d.a === i ? [-d.n[0], -d.n[1]] : d.n;
  return { at: [d.at[0] + n[0] * HALF, d.at[1] + n[1] * HALF] as XZ, n, w: clamp(d.w - 0.1, 0.9, 1.8), h: Math.min(d.h, 2.3), room: o.i, behind };
}
