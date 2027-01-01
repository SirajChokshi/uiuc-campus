
import type { XZ } from '../../../core/data.ts';
import { namedTower } from '../climb/beside-towers.ts';
import { branded } from '../gen/brands.ts';
import { MIN_DOOR, traffic } from '../gen/ease.ts';
import { isGrand } from '../gen/stairs.ts';
import { clamp, rectOf, rd, rw, segDist } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { HALF, type Cut, type Door, type PLink, type Plan, type PRoom, type Wall } from '../plan.ts';
import { along, cutOf, onWall } from './doors-leaves.ts';

export interface Shut { at: XZ; n: XZ; w: number; h: number; room: number; behind: PRoom }
export interface Tidied { shut: Shut[]; dropped: number; resized: number; housed: number }
const tidied = new WeakMap<Plan, Tidied>();
const faces = new WeakMap<PLink, { x: number; z: number; n: XZ }>();
export const linkDoor = (l: PLink) => faces.get(l);
export const setLinkDoor = (l: PLink, face: { x: number; z: number; n: XZ }) => { faces.set(l, face); };
export const tidiedOf = (p: Plan) => tidied.get(p);

const CLEAR = 0.36 + HALF * 0.6;
const core = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cell = (p: Plan, [x, z]: XZ) => p.grid.idx(x, z);

const kept = (r: PRoom) => (!!r.src.space && !r.src.space.derived) || !!r.src.home || !!r.faces || !!r.look?.set || r.kind === 'reserved' || r.kind === 'bar' || isGrand(r) || Array.isArray(r.src.furniture);
const free = (p: Plan, d: Door) => {
  if (d.kind !== 'door' || d.b < 0 || d.gap || d.wall.gap || !cutOf(d)) return false;
  const A = p.rooms[d.a], B = p.rooms[d.b];
  return A.reached && B.reached && !kept(A) && !kept(B) && branded(A)?.door !== d && branded(B)?.door !== d;
};

function depth(p: Plan, d: Door, i: number, most = 1.5) {
  const n = into(d, i);
  let s = 0;
  while (s < most && p.roomAt(d.at[0] + n[0] * (s + 0.1), d.at[1] + n[1] * (s + 0.1)) === i) s += 0.1;
  return s;
}

function wallUp(p: Plan, w: Wall, t0: number, t1: number) {
  const a = onWall(w, t0), b = onWall(w, t1), r = rectOf([a, b]), g = p.grid, got: [number, boolean][] = [];
  g.forRect({ x0: r.x0 - CLEAR, z0: r.z0 - CLEAR, x1: r.x1 + CLEAR, z1: r.z1 + CLEAR }, (k) => {
    if (p.block[k] || segDist(g.cx(k), g.cz(k), a, b).d >= CLEAR) return;
    got.push([k, p.lanes.delete(k)]); p.block[k] = 1;
  });
  return got;
}
function undo(p: Plan, got: [number, boolean][]) { for (const [k, lane] of got) { p.block[k] = 0; if (lane) p.lanes.add(k); } }

function holds(p: Plan, got: [number, boolean][], gone = -1): Uint8Array | null {
  const next = p.flood(p.starts()), most = 1.5 / p.grid.cell ** 2;
  let lost = 0;
  for (let k = 0; k < next.length; k++) if (p.reach[k] && !next[k] && !p.block[k] && p.cellRoom[k] !== gone && ++lost > most) return null;
  const stays = (q: XZ) => { const k = cell(p, q); return !p.reach[k] || !!next[k] || p.cellRoom[k] === gone; };
  if (!got.every(([k]) => k !== p.root && !p.wings.includes(k)) || !p.exits.every((e) => stays(e.spot) && (!e.land || stays(e.land))) || !p.links.every((l) => stays(l.spot))) return null;
  return next;
}

function unhang(p: Plan, d: Door, c: Cut) {
  d.wall.cuts = d.wall.cuts.filter((q) => q !== c);
  p.doors = p.doors.filter((q) => q !== d);
  for (const i of [d.a, d.b]) p.rooms[i].doors = p.rooms[i].doors.filter((q) => q !== d);
}

function close(p: Plan, d: Door, gone = -1) {
  const c = cutOf(d)!, got = wallUp(p, d.wall, c.t0, c.t1), next = holds(p, got, gone);
  const open = (i: number) => i === gone || !!next?.[cell(p, p.rooms[i].spot)] || p.nearest(...p.rooms[i].spot, 20, (k) => p.cellRoom[k] === i && !!next![k]) >= 0;
  if (!next || !open(d.a) || !open(d.b)) { undo(p, got); return false; }
  p.reach = next; unhang(p, d, c);
  for (const i of [d.a, d.b]) {
    const r = p.rooms[i];
    if (i !== gone && !next[cell(p, r.spot)]) r.spot = p.spotNear(r.spot[0], r.spot[1], i) ?? r.spot;
  }
  return true;
}

function dropSeconds(p: Plan, out: Tidied) {
  const pairs = new Map<number, Door[]>();
  for (const d of p.doors) {
    if (d.b < 0) continue;
    const k = Math.min(d.a, d.b) * 1e5 + Math.max(d.a, d.b), l = pairs.get(k);
    if (l) l.push(d); else pairs.set(k, [d]);
  }
  for (const list of pairs.values()) {
    if (list.length < 2) continue;
    const A = p.rooms[list[0].a], B = p.rooms[list[0].b], small = Math.min(A.area, B.area);
    const worth = (d: Door) => (free(p, d) ? 0 : 100) + (d.kind === 'open' ? 50 : 0) + d.w + depth(p, d, d.a) + depth(p, d, d.b);
    const ranked = list.map((d) => ({ d, v: worth(d) })).sort((m, n) => n.v - m.v).map((q) => q.d), stay: Door[] = [];
    for (const d of ranked) {
      const i = stay.findIndex((o) => small < 60 || far(o.at, d.at) < 6);
      if (i < 0) { stay.push(d); continue; }
      if (free(p, d) && close(p, d)) out.dropped++;
      else if (free(p, stay[i]) && close(p, stay[i])) { stay[i] = d; out.dropped++; }
      else stay.push(d);
    }
  }
}

const serves = (l: PLink, r: PRoom) => (r.kind === 'elevator' ? l.kind === 'elevator' : l.kind === 'stairs');

function house(p: Plan, r: PRoom, out: Tidied) {
  const d = r.doors[0], o = across(d, r.i);
  if (!isCirculation(p.rooms[o].kind)) return false;
  const l = p.links.find((q) => q.room === o && serves(q, r) && far(q.at, d.at) < 4);
  if (!l) return false;
  const k = p.nearest(r.spot[0], r.spot[1], 3, (q) => p.cellRoom[q] === r.i && !!p.reach[q]);
  if (k < 0) return false;
  const n = into(d, r.i);
  l.spot = p.pt(k); l.room = r.i; l.n = [-n[0], -n[1]];
  out.housed++;
  return true;
}

function shutDeadEnds(p: Plan, out: Tidied) {
  for (const r of p.rooms) {
    if (!r.reached || r.doors.length !== 1 || r.area > 40) continue;
    const d = r.doors[0], o = p.rooms[across(d, r.i)];
    if (!free(p, d) || core(o) || p.cellRoom[p.root] === r.i || p.wings.some((k) => p.cellRoom[k] === r.i)) continue;
    const links = p.links.filter((l) => l.room === r.i), thin = Math.min(rw(r.inner), rd(r.inner));
    const sliver = thin < 1.1 && depth(p, d, r.i) < 1.1 && (core(r) || r.area < 15);
    if (core(r)) {
      if (!sliver && (links.length || house(p, r, out) || namedTower(p, r))) continue;
      if (!links.length && p.links.some((l) => serves(l, r) && !core(p.rooms[l.room]) && far(l.at, r.spot) < 6)) continue;
    } else if (!sliver || links.length || isCirculation(r.kind)) continue;
    const n = into(d, o.i);
    let spot: XZ | null = null;
    if (links.length) {
      if (links.length > 1) continue;
      const k = p.nearest(d.at[0] + n[0] * 1.1, d.at[1] + n[1] * 1.1, 1.5, (q) => p.cellRoom[q] === o.i && !!p.reach[q] && p.roomy(q, 0.2));
      if (k < 0) continue;
      spot = p.pt(k);
    }
    const l = links[0], was = l && { spot: l.spot, room: l.room, n: l.n };
    if (l) { l.spot = spot!; l.room = o.i; l.n = n; }
    if (!close(p, d, r.i)) { if (l) Object.assign(l, was); continue; }
    r.reached = false;
    const face: XZ = [d.at[0] + n[0] * HALF, d.at[1] + n[1] * HALF];
    if (l) faces.set(l, { x: face[0], z: face[1], n });
    else out.shut.push({ at: face, n, w: clamp(d.w - 0.1, 0.9, 1.8), h: Math.min(d.h, 2.3), room: o.i, behind: r });
  }
}

const GRAND = new Set<Kind>(['lecture', 'theater', 'worship', 'gym', 'ballroom', 'dining', 'library', 'gallery', 'stands', 'lobby', 'concourse']);

function resize(p: Plan, out: Tidied) {
  const { onward, route } = traffic(p);
  const given = (p.floor.openings ?? []).filter((o) => o?.at && (o.height || o.width > 1.6)).map((o) => ({ o, at: p.frame.toLocal(o.at[0], o.at[1]) }));
  let grew = false;
  const spots = [...p.exits.flatMap((e) => (e.land ? [e.spot, e.land] : [e.spot])), ...p.links.map((l) => l.spot), ...p.rooms.map((r) => r.spot)].map((q) => cell(p, q));
  const held = new Set([p.root, ...p.wings, ...spots]);
  for (const d of p.doors) {
    if (!free(p, d)) continue;
    const A = p.rooms[d.a], B = p.rooms[d.b], c = cutOf(d)!, r = isCirculation(A.kind) || (!isCirculation(B.kind) && B.area < A.area) ? B : A;
    const grand = GRAND.has(A.kind) || GRAND.has(B.kind) || !!A.look?.classic || !!B.look?.classic || route.has(d);
    const said = given.find((g) => far(g.at, d.at) < 1)?.o;
    const h = said?.height ? d.h : Math.min(d.h, grand ? 2.8 : 2.4);
    const snug = !grand && !core(r) && r.area < 25 && r.doors.length === 1 && !onward.get(d) && !said;
    const w = snug ? Math.min(d.w, MIN_DOOR) : d.w;
    if (h > d.h - 0.05 && w > d.w - 0.05) continue;
    if (w < d.w - 0.05) {
      const mid = (c.t0 + c.t1) / 2, t0 = mid - w / 2, t1 = mid + w / 2;
      for (const [a, b] of [[c.t0, t0], [t1, c.t1]]) {
        const got = wallUp(p, d.wall, a, b);
        undo(p, got.filter(([k, lane]) => lane || held.has(k) || Math.abs(along(d.wall, p.pt(k)) - mid) < w / 2 - 0.3));
      }
      c.t0 = t0; c.t1 = t1; d.w = w; grew = true;
    }
    c.y1 = d.h = h;
    out.resized++;
  }
  if (grew) p.reach = p.flood(p.starts());
}

export function tidyDoors(p: Plan) {
  const out: Tidied = { shut: [], dropped: 0, resized: 0, housed: 0 };
  tidied.set(p, out);
  dropSeconds(p, out);
  shutDeadEnds(p, out);
  resize(p, out);
}
