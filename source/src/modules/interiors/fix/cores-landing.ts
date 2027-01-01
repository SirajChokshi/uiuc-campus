import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, area, cleanPoly, edgeDist, inPoly, inRect, inset, maxRect, nearestEdge, overlaps, polyArea, rArea, rd, rectOf, rPoly, rw, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';
import { reachCores } from './cores-reach.ts';
import { openShared } from './cores-shared.ts';
import { fitNow } from '../climb/beside-plan.ts';

const PRIVATE = new Set<Kind>(['office', 'restroom', 'bathroom', 'classroom', 'meeting', 'storage', 'mechanical', 'dorm', 'bedroom', 'apartment', 'lab', 'computer_lab', 'locker', 'kitchen', 'kitchen_pro', 'clinic', 'laundry', 'studio', 'workshop', 'music', 'dining_room']);
const CUT: Partial<Record<Kind, number>> = {
  storage: 1, mechanical: 1.2, office: 1.3, meeting: 1.5, apartment: 1.3, dorm: 1.6, bedroom: 1.6, living: 1.4, lounge: 1.6, open_office: 1.6, laundry: 1.6,
  restroom: 1.8, bathroom: 2, kitchen: 2, kitchen_pro: 2.2, locker: 2, classroom: 2, lab: 2, computer_lab: 2, clinic: 2, studio: 2, workshop: 2, music: 2.2, library: 2.2, game_room: 2, fitness: 2.2, mailroom: 1.6, dining: 2.4, dining_room: 2,
};
const SPARE = new Set<Kind>(['storage', 'mechanical', 'office', 'meeting']);
const HOMELY = new Set<Kind>(['apartment', 'dorm', 'bedroom', 'living']);
const RESIDENTIAL = /apartment|dorm|residence|mixed|hotel|greek/;
const W = 2, STEP = 0.5, FAR = 22;

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const beyond = (w: Wall, i: number) => (w.left === i ? w.right : w.left);
const hall = (r: PRoom | undefined) => !!r && isCirculation(r.kind) && !r.src.unit && !r.src.home;
const isCore = (k: Kind) => k === 'stairs' || k === 'elevator';
const kept = (r: InteriorRoom) => !!(r.tenant || r.home || r.furniture || (r.space && !r.spaceOf && !r.space.shared));

const allowed = new WeakSet<InteriorLayout>(), done = new WeakSet<InteriorFloor>();
export function allowLandings(L: InteriorLayout, skip: boolean) {
  if (!skip && L.floors.length > 1 && L.provenance?.status !== 'fixture' && !/^(house|parking|garage|stadium)$/.test(String(L.kind))) allowed.add(L);
}

export function openCores(L: InteriorLayout, i: number, probe: () => Plan) {
  const f = L.floors[i];
  fitNow(f);
  if (!allowed.has(L) || done.has(f)) return;
  done.add(f);
  if (needs(L, i)) {
    const was = { rooms: f.rooms, openings: f.openings };
    try { new Floor(L, i, probe()).run(); } catch (err) { Object.assign(f, was); console.warn(`[interiors] could not open cores in ${L.buildingId}`, err); }
  }
  openShared(L, i, probe);
  reachCores(L, i, probe);
}

export function cutPassage(L: InteriorLayout, i: number, p: Plan, r: PRoom, may: (q: PRoom) => boolean, most: number) {
  const F = new Floor(L, i, p);
  F.more = { may, most };
  const add = F.passage(r);
  if (!add) return false;
  F.doors.push(...add);
  F.save();
  return true;
}

export function freeLinks(p: Plan, L: InteriorLayout) {
  if (!allowed.has(L)) return;
  let parts: Uint8Array[] | null = null;
  const cell = (q: XZ) => p.grid.idx(q[0], q[1]), gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const l of p.links) {
    const r = p.rooms[l.room];
    if (!r || l.kind === 'ramp' || isCore(r.kind) || hall(r) || !(PRIVATE.has(r.kind) || r.src.unit) || r.area > 400) continue;
    if (p.wings.length) parts ??= p.starts().map((k) => p.flood([k]));
    const here = parts?.find((m) => m[cell(l.spot)]);
    const ok = (room: number) => (k: number) => {
      if (!p.reach[k] || (here && !here[k]) || !hall(p.rooms[p.cellRoom[k]]) || !p.roomy(k, room)) return false;
      const c = p.pt(k);
      return !p.links.some((o) => o !== l && gap(o.spot, c) < 2.6) && !p.exits.some((e) => gap(e.spot, c) < 2);
    };
    let k = p.nearest(l.at[0], l.at[1], 16, ok(0.4));
    if (k < 0) k = p.nearest(l.at[0], l.at[1], 16, ok(0.2));
    if (k >= 0) { l.spot = p.pt(k); l.room = p.cellRoom[k]; }
  }
}

const linksOn = (L: InteriorLayout, i: number) => [...(L.floors[i + 1] ? L.floors[i].links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at && l.kind !== 'ramp');

function needs(L: InteriorLayout, i: number) {
  const f = L.floors[i], links = linksOn(L, i);
  if (!links.length) return false;
  const halls = new Map<string, InteriorRoom>(), cores = new Map<string, InteriorRoom>();
  for (const r of f.rooms) {
    if (r.kind === 'void') continue;
    const k = normKind(r.kind, L.kind);
    if (isCore(k)) cores.set(r.id, r); else if (isCirculation(k) && !r.unit) halls.set(r.id, r);
  }
  if (!halls.size || !cores.size) return false;
  const open = new Set<string>();
  for (const o of f.openings ?? []) {
    if (o.between?.length !== 2) continue;
    const c = cores.get(o.between[0]) ?? cores.get(o.between[1]), h = halls.get(o.between[0]) ?? halls.get(o.between[1]);
    if (!c || !h) continue;
    const e = nearestEdge(c.polygon, o.at[0], o.at[1]), ux = (e.b[0] - e.a[0]) / e.len, uz = (e.b[1] - e.a[1]) / e.len;
    const meets = (t: number) => { const s = Math.min(Math.max(e.t * e.len + t, 0), e.len); return inPoly(h.polygon, e.a[0] + ux * s - e.nx * 0.3, e.a[1] + uz * s - e.nz * 0.3); };
    if (e.len >= 1.3 && meets(-0.6) && meets(0.6)) open.add(c.id);
  }
  return [...cores.values()].some((r) => !open.has(r.id) && links.some((l) => inPoly(r.polygon, l.at[0], l.at[1]) || edgeDist(r.polygon, l.at[0], l.at[1]) < 1));
}

interface Way { rects: Rect[]; door: XZ; join: XZ; to: number; cost: number; side?: boolean }
interface Cut { rooms: Map<number, Polygon | null>; halves: [number, Polygon][]; pass: Polygon; cost: number }

class Floor {
  f: InteriorFloor; p: Plan; strict: boolean;
  poly: (Polygon | null)[];
  src: InteriorRoom[];
  extra: { src: InteriorRoom; poly: Polygon; box: Rect }[] = [];
  halves: InteriorRoom[] = [];
  doors: InteriorOpening[];
  L: InteriorLayout;
  more?: { may: (q: PRoom) => boolean; most: number };

  constructor(L: InteriorLayout, i: number, p: Plan) {
    this.L = L; this.f = L.floors[i];
    this.p = p;
    this.strict = RESIDENTIAL.test(String(L.kind ?? ''));
    this.poly = this.p.rooms.map((r) => r.poly);
    this.src = this.p.rooms.map((r) => r.src);
    this.doors = (this.f.openings ?? []).slice();
  }

  world(q: XZ): XZ { return this.p.frame.toWorld(q[0], q[1]); }
  local(q: XZ): XZ { return this.p.frame.toLocal(q[0], q[1]); }
  opening(at: XZ, a: string, b: string, kind: 'door' | 'open', width: number): InteriorOpening { return { at: this.world(at), yaw: 0, width, kind, between: [a, b] }; }

  run() {
    const p = this.p;
    let changed = false;
    for (const i of new Set(p.links.filter((l) => l.kind !== 'ramp').map((l) => l.room))) {
      const r = p.rooms[i];
      if (!r || !isCore(r.kind) || r.src.unit || r.src.home) continue;
      const outs = r.doors.filter((d) => d.b >= 0 && d.kind !== 'exit').map((d) => p.rooms[across(d, i)]);
      if (!outs.length || outs.some(hall)) continue;
      const fine = (o: PRoom) => !PRIVATE.has(o.kind) && !o.src.unit && !(this.strict && (o.kind === 'living' || isCore(o.kind)));
      if (outs.some(fine)) continue;
      const direct = r.walls.filter((w) => hall(p.rooms[beyond(w, i)]) && w.len >= 1.3 && (w.gap ?? 0) <= 0.7).sort((m, n) => n.len - m.len)[0];
      let add: InteriorOpening[];
      if (direct) add = [this.opening([(direct.a[0] + direct.b[0]) / 2, (direct.a[1] + direct.b[1]) / 2], r.src.id, p.rooms[beyond(direct, i)].src.id, 'door', 1.5)];
      else {
        const got = this.passage(r);
        if (!got) continue;
        add = got;
      }
      const drop = r.doors.filter((d) => {
        if (d.b < 0 || d.kind === 'exit') return false;
        const o = p.rooms[across(d, i)];
        return o.doors.some((q) => q !== d && q.b >= 0 && !isCore(p.rooms[across(q, o.i)].kind)) || o.walls.some((w) => w.len >= 1.4 && hall(p.rooms[beyond(w, o.i)]));
      });
      this.doors = this.doors.filter((o) => {
        if (o.kind === 'exit' || o.kind === 'window') return true;
        const at = this.local(o.at);
        return !drop.some((d) => (o.between?.length === 2 ? o.between.includes(r.src.id) && o.between.includes(p.rooms[across(d, i)].src.id) : Math.hypot(at[0] - d.at[0], at[1] - d.at[1]) < 1));
      });
      this.doors.push(...add);
      changed = true;
    }
    if (changed) this.save();
  }

  save() {
    const p = this.p, byId = new Map(p.rooms.map((r) => [r.src, r.i]));
    this.f.rooms = [...this.f.rooms.flatMap((s) => { const i = byId.get(s); return i === undefined ? [s] : this.poly[i] ? [this.src[i]] : []; }), ...this.halves, ...this.extra.map((e) => e.src)];
    this.f.openings = this.doors;
  }

  cutCost(i: number) {
    const r = this.p.rooms[i];
    if (this.more) return r && !r.faces && !r.doors.some((d) => d.kind === 'exit') && this.more.may(r) ? CUT[r.kind] ?? 0 : 0;
    if (!r || kept(r.src) || r.faces || r.src.kind === 'stage' || r.doors.some((d) => d.kind === 'exit')) return 0;
    return CUT[r.kind] ?? 0;
  }

  passage(r: PRoom, wide = W): InteriorOpening[] | null {
    const p = this.p, win = inset(r.box, -FAR), g = new Grid(win, 0.25, 0), occ = new Int32Array(g.n).fill(-1);
    const near = p.rooms.filter((q) => this.poly[q.i] && overlaps(q.box, win)).sort((m, n) => n.area - m.area);
    for (const q of near) g.fill(this.poly[q.i]!, (k) => (occ[k] = q.i));
    const E = p.rooms.length;
    this.extra.forEach((e, j) => { if (overlaps(e.box, win)) g.fill(e.poly, (k) => (occ[k] = E + j)); });
    const at = (x: number, z: number) => { const k = g.idx(x, z); return k < 0 ? -1 : occ[k]; };
    const goal = (i: number) => i >= E || (i >= 0 && hall(p.rooms[i]) && p.rooms[i].reached);
    const price = new Map<number, number>();
    for (const q of near) price.set(q.i, this.cutCost(q.i));
    if (!near.some((q) => goal(q.i)) && !this.extra.some((e) => overlaps(e.box, win))) return null;

    const ways: Way[] = [];
    type Leg = { o: XZ; n: XZ; w: number };
    const pt = (l: Leg, s: number, t: number): XZ => [l.o[0] + l.n[0] * s - l.n[1] * t, l.o[1] + l.n[1] * s + l.n[0] * t];
    const rect = (l: Leg, s0: number, s1: number) => rectOf([pt(l, s0, -l.w / 2), pt(l, s1, l.w / 2)]);
    const slice = (l: Leg, s: number, seen: Set<number>): number | { to: number } | null => {
      let c = 0, goals = 0, to = -1;
      for (const t of [-l.w / 2 + 0.2, 0, l.w / 2 - 0.2]) {
        const i = at(...pt(l, s, t));
        if (goal(i)) { goals++; to = i; continue; }
        const v = price.get(i) ?? 0;
        if (!v) return null;
        seen.add(i); c = Math.max(c, v);
      }
      return goals >= 2 ? { to } : goals ? c + 1 : c;
    };
    const hug = (l: Leg, s: number) => {
      const i = at(...pt(l, s, 0));
      return at(...pt(l, s, l.w / 2 + 0.6)) !== i || at(...pt(l, s, -l.w / 2 - 0.6)) !== i;
    };
    const march = (l: Leg, max: number, base: number, seen: Set<number>, each: (s: number, cost: number) => void, end: (s: number, cost: number, to: number) => void) => {
      let cost = base, n = seen.size;
      for (let s = 0; s <= max; s += STEP) {
        if (ways.length > 6 && cost > ways[0].cost * 1.5 + 6) return;
        const v = slice(l, s + STEP / 2, seen);
        if (v === null) return;
        if (typeof v === 'object') { end(s, cost, v.to); return; }
        cost += v * STEP + (hug(l, s + STEP / 2) ? 0 : 1.2 * STEP) + (seen.size - n) * 6;
        n = seen.size;
        each(s + STEP, cost);
      }
    };
    const push = (w: Way) => { ways.push(w); ways.sort((m, n) => m.cost - n.cost); if (ways.length > 40) ways.length = 40; };

    const ring = r.poly[0], sg = area(ring) > 0 ? 1 : -1;
    for (let e = 0; e < ring.length; e++) {
      const a = ring[e], b = ring[(e + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < (wide < W ? 0.9 : 1.2)) continue;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      if (Math.min(Math.abs(dx), Math.abs(dz)) > 0.03) continue;
      const n: XZ = Math.abs(dx) > 0.5 ? [0, -Math.sign(dx) * sg] : [Math.sign(dz) * sg, 0];
      const w = Math.max(Math.min(1.6, wide), Math.min(wide, len)), m1 = Math.min(0.75, len / 2);
      for (const t of new Set([w / 2, len - w / 2, len / 2, w / 2 - 0.5, len - w / 2 + 0.5])) {
        const l: Leg = { o: [a[0] + dx * t, a[1] + dz * t], n, w }, seen = new Set<number>(), m0 = Math.min(Math.max(t, m1), len - m1);
        const door: XZ = [a[0] + dx * m0, a[1] + dz * m0];
        let joined = false;
        march(l, FAR, m0 === t ? 0 : 2, seen, (s, cost) => {
          if (!joined && s >= 2) for (const side of [1, -1]) {
            const edge = (side * (w / 2 + 0.3)), to = at(...pt(l, s - 0.2, edge));
            if (goal(to) && at(...pt(l, s - 1.8, edge)) === to) { joined = true; push({ rects: [rect(l, 0, s)], door, join: pt(l, s - 1, (side * w) / 2), to, cost: cost + 1, side: true }); break; }
          }
          if (s < 2 || (s !== 2 && (s * 2) % 3 !== 0)) return;
          for (const side of [1, -1]) {
            const m: Leg = { o: pt(l, s - W / 2, (side * w) / 2), n: [-n[1] * side, n[0] * side], w: W };
            march(m, FAR - s, cost + 3, new Set(seen), () => {}, (u, c, to) => { if (u > 0) push({ rects: [rect(l, 0, s), rect(m, 0, u)], door, join: pt(m, u, 0), to, cost: c }); });
          }
        }, (s, cost, to) => { if (s > 0) push({ rects: [rect(l, 0, s)], door, join: pt(l, s, 0), to, cost }); });
      }
      for (const side of [1, -1]) {
        const l: Leg = { o: [a[0] + dx * (side > 0 ? 0 : len) + n[0] * W / 2, a[1] + dz * (side > 0 ? 0 : len) + n[1] * W / 2], n: [Math.round(dx) * side, Math.round(dz) * side], w: W }, seen = new Set<number>();
        const door: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        march(l, FAR, 3, seen, (s, cost) => {
          if (s < len + W || (s - len - W) % 1.5 > 0.01) return;
          const m: Leg = { o: pt(l, s - W / 2, 0), n, w: W };
          m.o = [m.o[0] + n[0] * W / 2, m.o[1] + n[1] * W / 2];
          march(m, FAR - s, cost + 3, new Set(seen), () => {}, (u, c, to) => { if (u > 0) push({ rects: [rect(l, 0, s), rect(m, 0, u)], door, join: pt(m, u, 0), to, cost: c }); });
        }, (s, cost, to) => { if (s >= len) push({ rects: [rect(l, 0, s)], door, join: pt(l, s, 0), to, cost }); });
      }
    }
    let best: { w: Way; c: Cut } | null = null;
    for (const w of ways.slice(0, 12)) {
      if (best && w.cost > best.c.cost) break;
      const c = this.carve(r, w, near);
      if (c && (!best || c.cost < best.c.cost)) best = { w, c };
    }
    if (!best) return wide === W ? this.passage(r, 1.3) : null;
    return this.apply(r, best.w, best.c);
  }

  fit(w: Way): Rect[] {
    if (w.side) return w.rects;
    const target = w.to >= this.p.rooms.length ? this.extra[w.to - this.p.rooms.length].poly : this.poly[w.to]!;
    const last = { ...w.rects[w.rects.length - 1] }, e = nearestEdge(target, w.join[0], w.join[1]);
    const sides: [keyof Rect, number][] = [['x0', e.x], ['x1', e.x], ['z0', e.z], ['z1', e.z]];
    const alongX = Math.abs(e.nx) > Math.abs(e.nz);
    const [k] = sides.filter(([k]) => k[0] === (alongX ? 'x' : 'z')).sort((m, n) => Math.abs(last[m[0]] - m[1]) - Math.abs(last[n[0]] - n[1]))[0];
    if (Math.abs(last[k] - (alongX ? e.x : e.z)) < 0.8) last[k] = alongX ? e.x : e.z;
    w.join = alongX ? [last[k], w.join[1]] : [w.join[0], last[k]];
    return [...w.rects.slice(0, -1), last];
  }

  carve(core: PRoom, w: Way, near: PRoom[]): Cut | null {
    const rects = this.fit(w);
    if (rects.some((q) => rw(q) < 0.3 || rd(q) < 0.3)) return null;
    const outs = core.doors.filter((d) => d.b >= 0).map((d) => this.p.rooms[across(d, core.i)]);
    const rooms = new Map<number, Polygon | null>(), took: Polygon[] = [], halves: [number, Polygon][] = [];
    let cost = w.cost;
    for (const q of near) {
      const poly = this.poly[q.i]!;
      if (q === core || !rects.some((s) => overlaps(inset(s, 0.05), q.box))) continue;
      const lines = [...rects, core.box], P = new Partition(poly, lines.flatMap((s) => [s.x0, s.x1]), lines.flatMap((s) => [s.z0, s.z1]));
      const lab = P.pieces.map((c) => (inPoly(core.poly, c.cx, c.cz) ? -1 : rects.some((s) => inRect(s, c.cx, c.cz)) ? 1 : 0));
      if (!lab.includes(1)) continue;
      if (!this.cutCost(q.i)) { if (P.pieces.reduce((s, c, k) => s + (lab[k] === 1 ? c.area : 0), 0) > 0.3) return null; continue; }
      const left = (P.merge(lab).get(0) ?? []).map((m) => ({ m, a: polyArea(m), ok: usable(m) })).sort((m, n) => +n.ok - +m.ok || n.a - m.a);
      const keep = left[0]?.ok ? left[0] : null;
      for (const o of left) if (o !== keep) {
        if (o.ok && o.a > 14) { if (q.src.name || halves.some(([i]) => i === q.i)) return null; halves.push([q.i, o.m]); cost += 15; } else cost += o.a * 0.8;
      }
      if (!keep) {
        if (!SPARE.has(q.kind) || (q.kind !== 'storage' && !this.p.rooms.some((o) => o !== q && o.kind === q.kind && this.poly[o.i]))) return null;
        if (q.src.name && q.kind !== 'storage') cost += 10;
        cost += 6;
      }
      else if (scrap(keep.m) > scrap(poly) + 6) cost += 6;
      else if (keep.a < q.area * 0.5) cost += 8;
      const lab2 = P.pieces.map((c, k) => (lab[k] < 0 ? -1 : keep && (inPoly(keep.m, c.cx, c.cz) || halves.some(([i, m]) => i === q.i && inPoly(m, c.cx, c.cz))) ? 0 : 1));
      const got = P.merge(lab2);
      took.push(...(got.get(1) ?? []));
      rooms.set(q.i, keep ? keep.m : null);
    }
    if (!took.length) return null;
    const pass = took.length === 1 && Math.abs(polyArea(took[0]) - rects.reduce((s, q) => s + rArea(q), 0)) < 0.5 ? took[0] : union([...took, ...rects.map(rPoly)]);
    if (!pass) return null;
    const target = w.to >= this.p.rooms.length ? this.extra[w.to - this.p.rooms.length].poly : this.poly[w.to]!;
    if (!shared(target, pass, 1.2)) return null;
    if (this.more ? polyArea(pass) > this.more.most || halves.length > 0 || [...rooms.values()].includes(null) : polyArea(pass) > (outs.some((o) => HOMELY.has(o.kind) || o.src.unit) ? 40 : 25)) return null;
    return { rooms, halves, pass, cost };
  }

  apply(core: PRoom, w: Way, c: Cut): InteriorOpening[] {
    const p = this.p, id = `${core.src.id}-landing`;
    const to = w.to >= p.rooms.length ? this.extra[w.to - p.rooms.length].src : p.rooms[w.to].src;
    const src: InteriorRoom = { id, kind: 'corridor', polygon: p.frame.polyToWorld(c.pass) };
    for (const k of ['floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial', 'finish'] as const) if (to[k]) src[k] = to[k];
    const ids = new Map([...c.rooms].map(([i, m]) => [p.rooms[i].src.id, m]));
    for (const [i, m] of c.rooms) { this.poly[i] = m; if (m) this.src[i] = { ...p.rooms[i].src, polygon: p.frame.polyToWorld(m) }; }
    this.extra.push({ src, poly: c.pass, box: rectOf(c.pass[0]) });
    const touches = (m: Polygon | null | undefined, q: XZ) => !!m && (inPoly(m, q[0], q[1]) || edgeDist(m, q[0], q[1]) < 0.4);
    const other = new Map(c.halves.map(([i, m]) => [p.rooms[i].src.id, { id: `${p.rooms[i].src.id}-b`, m }]));
    for (const [i, m] of c.halves) this.halves.push({ ...p.rooms[i].src, id: `${p.rooms[i].src.id}-b`, number: undefined, ...(p.rooms[i].src.unit ? { unit: p.rooms[i].src.unit + '-b' } : {}), polygon: p.frame.polyToWorld(m) });
    const now = (k: string, q: XZ) => (!ids.has(k) || touches(ids.get(k), q) ? k : touches(other.get(k)?.m, q) ? other.get(k)!.id : null);
    this.doors = this.doors.flatMap((o) => {
      if (o.kind === 'exit' || o.kind === 'window') return [o];
      const q = this.local(o.at);
      if (!touches(c.pass, q)) return other.size && o.between?.length === 2 ? [{ ...o, between: o.between.map((k) => now(k, q) ?? k) }] : [o];
      if (o.between?.length !== 2) return inPoly(c.pass, q[0], q[1]) && edgeDist(c.pass, q[0], q[1]) > 0.3 ? [] : [o];
      if (o.between.includes(core.src.id)) return [];
      const pair = o.between.map((k) => now(k, q) ?? id);
      return pair[0] === pair[1] ? [] : [{ ...o, between: pair }];
    });
    const out = [this.opening(w.door, core.src.id, id, 'door', 1.5), this.opening(w.join, id, to.id, 'open', W)];
    for (const [rid, m] of [...[...c.rooms].map(([i, m]) => [p.rooms[i].src.id, m] as const), ...[...other.values()].map((o) => [o.id, o.m] as const)]) {
      if (!m) continue;
      const spot = shared(m, c.pass);
      if (spot) out.push(this.opening(spot, rid, id, 'door', 1.3));
    }
    return out;
  }
}

export function scrap(m: Polygon) {
  const b = rectOf(m[0]);
  if (m.length === 1 && m[0].length === 4) return 0;
  const g = new Grid(b, Math.max(0.5, Math.sqrt(rArea(b) / 2000)), 0), mask = new Uint8Array(g.n);
  g.fill(m, (k) => (mask[k] = 1));
  const q = maxRect(mask, g.w, [0, 0, g.w, g.h]);
  return q ? polyArea(m) - (q[2] - q[0]) * (q[3] - q[1]) * g.cell ** 2 : 0;
}

export function usable(m: Polygon) {
  if (polyArea(m) < 6) return false;
  const b = rectOf(m[0]), g = new Grid(b, Math.max(0.25, Math.sqrt(rArea(b) / 4000)), 0), mask = new Uint8Array(g.n);
  g.fill(m, (k) => (mask[k] = 1));
  const q = maxRect(mask, g.w, [0, 0, g.w, g.h]);
  return !!q && Math.min(q[2] - q[0], q[3] - q[1]) * g.cell >= 2;
}

function shared(a: Polygon, b: Polygon, most = 1.6): XZ | null {
  let best: XZ | null = null;
  for (const ring of b) for (let i = 0; i < ring.length; i++) {
    const u = ring[i], v = ring[(i + 1) % ring.length], len = Math.hypot(v[0] - u[0], v[1] - u[1]);
    if (len < most) continue;
    let run = -1;
    const n = Math.ceil(len / 0.25);
    for (let k = 0; k <= n + 1; k++) {
      const t = (k + 0.5) / (n + 1), on = k <= n && edgeDist(a, u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t) < 0.1;
      if (on && run < 0) run = k;
      if (!on && run >= 0) {
        const l = ((k - run) / (n + 1)) * len, m = (run + k) / 2 / (n + 1);
        if (l > most) { most = l; best = [u[0] + (v[0] - u[0]) * m, u[1] + (v[1] - u[1]) * m]; }
        run = -1;
      }
    }
  }
  return best;
}

export function union(parts: Polygon[]): Polygon | null {
  const xs = parts.flatMap((m) => m[0].map((q) => q[0])), zs = parts.flatMap((m) => m[0].map((q) => q[1]));
  const b = rectOf(parts.flatMap((m) => m[0]));
  const P = new Partition(rPoly(b), xs, zs);
  const got = P.merge(P.pieces.map((c) => (parts.some((m) => inPoly(m, c.cx, c.cz)) ? 1 : -1))).get(1) ?? [];
  got.sort((m, n) => polyArea(n) - polyArea(m));
  return got[0] && got.length === 1 ? cleanPoly(got[0], 0.01) : null;
}
