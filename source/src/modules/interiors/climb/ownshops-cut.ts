
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, clamp, edgeDist, inPoly, inRect, polyArea, rArea, rectOf, type Rect } from '../geom.ts';
import { KINDS, isCirculation, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Partition } from '../partition.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, isBackstage, type Door, type Exit, type PLink, type PRoom, type Wall } from '../plan.ts';
import { givenUp, inGivenUp, markGivenUp, type GivenUp } from './ownshops-held.ts';

export interface Cutting {
  b: Building;
  ents: Entrance[]; taken: XZ[];
  generated: boolean;
  gone: Set<InteriorRoom>;
  names(s: string | undefined): boolean;
  landings: Landing[];
  joined?: boolean;
}
export interface Landing { level: number; at: XZ; label?: string }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const core = (k: Kind) => k === 'stairs' || k === 'elevator';
const SERVICE = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'restroom', 'bathroom']);
const HALF = 1.2;

export function exitOf(P: Plan, e: Entrance): Exit | undefined {
  const far = P.exits.length > 0 && P.exits.every((q) => exitGap(q, e) > 15);
  const rank = (q: Exit) => {
    if (!far) return exitGap(q, e);
    const k = P.rooms[q.door.a].kind;
    return gap(e.at, P.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) && (!e.kind || e.kind === 'storefront') ? 10 : 0);
  };
  return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}

class Sets {
  up: number[];
  constructor(n: number) { this.up = Array.from({ length: n }, (_, i) => i); }
  of(i: number): number { while (this.up[i] !== i) i = this.up[i] = this.up[this.up[i]]; return i; }
  join(a: number, b: number) { this.up[this.of(a)] = this.of(b); }
}

export function cutOut(L: InteriorLayout, C: Cutting) {
  const g = groundFloor(L);
  const doorsOn = new Map<InteriorFloor, Entrance[]>();
  for (const e of C.ents) {
    const f = C.generated ? g : entryFloor(L, C.ents, e, C.b.entrances);
    doorsOn.set(f, [...(doorsOn.get(f) ?? []), e]);
  }
  const holds = (f: InteriorFloor) => f.rooms.some((r) => C.gone.has(r));
  const idle: { f: InteriorFloor; at: XZ[] }[] = [];
  for (const end of [0, -1]) for (;;) {
    const n = L.floors.length, f = L.floors.at(end)!, next = L.floors[end ? n - 2 : 1];
    if (n < 2 || f === g || !holds(f) || doorsOn.has(f) || C.landings.some((q) => q.level === f.level)) break;
    const links = (end ? next : f).links ?? [];
    if (!new FloorCut(L, end ? n - 1 : 0, L.floors.indexOf(g), C, []).empty) break;
    idle.push({ f: next, at: links.map((l) => l.at) });
    if (end) { L.floors = L.floors.slice(0, -1); delete next.links; } else L.floors = L.floors.slice(1);
  }
  const at = L.floors.indexOf(g);
  const order = L.floors.map((_, i) => i).sort((m, n) => Math.abs(m - at) - Math.abs(n - at));
  for (const i of order) {
    const f = L.floors[i], dead = idle.filter((q) => q.f === f).flatMap((q) => q.at);
    if (holds(f) || dead.length) new FloorCut(L, i, at, C, doorsOn.get(f) ?? [], dead).run();
  }
  for (const f of L.floors) if (!givenUp(f)) markGivenUp(f, { building: C.b.id, floor: [], doors: C.taken });
}

class FloorCut {
  L: InteriorLayout; i: number; f: InteriorFloor; C: Cutting; doors: Entrance[];
  P: Plan; gone: Set<number>;
  home: 'up' | 'down' | null;
  empty: boolean;
  tried = false;

  constructor(L: InteriorLayout, i: number, gi: number, C: Cutting, doors: Entrance[], dead: XZ[] = []) {
    this.L = L; this.i = i; this.f = L.floors[i]; this.C = C; this.doors = doors;
    this.home = i < gi ? 'up' : i > gi ? 'down' : null;
    this.P = this.plan();
    const P = this.P, idle = (r: PRoom) => core(r.kind) && !P.links.some((l) => l.room === r.i) && dead.some((q) => { const [x, z] = this.local(q); return inPoly(r.poly, x, z) || edgeDist(r.poly, x, z) < 2; });
    this.gone = new Set(P.rooms.filter((r) => idle(r) || (C.gone.has(r.src) && !core(r.kind) && r.kind !== 'garage' && r.kind !== 'reserved' && r.kind !== 'concourse')).map((r) => r.i));
    const rest = this.P.rooms.filter((r) => !this.gone.has(r.i));
    this.empty = this.gone.size > 0 && rest.every((r) => core(r.kind) || (!r.src.tenant && !r.src.unit && (SERVICE.has(r.kind) || r.kind === 'corridor')));
  }

  plan() { return new Plan(this.L, this.i, this.C.b, frameFor(this.f, footprintOf(this.C.b)), this.C.ents, this.C.generated); }
  world(p: XZ) { return this.P.frame.toWorld(p[0], p[1]); }
  local(p: XZ) { return this.P.frame.toLocal(p[0], p[1]); }
  linksIn(rooms: Iterable<number>) { const s = new Set(rooms); return this.P.links.filter((l) => s.has(l.room)); }

  run() {
    const { f, L, i } = this, below = L.floors[i - 1];
    if (!this.gone.size) { this.plain(new Set()); return; }
    const was = { rooms: f.rooms, openings: f.openings, links: f.links }, under = below?.links;
    const undo = () => { Object.assign(f, was); delete (f as { givenUp?: GivenUp }).givenUp; if (below) below.links = under; };
    for (const how of ['tidy', 'free', 'whole', 'plain'] as const) {
      if ((how === 'free' || how === 'plain') && !this.tried) continue;
      this.tried = false;
      try { if (this.attempt(how === 'whole' || how === 'plain', how === 'tidy' || how === 'whole') && this.sound()) return; } catch (err) { console.warn(`[interiors] could not cut authored shops out of ${this.C.b.id}`, err); }
      undo();
    }
    this.plain(this.gone);
  }

  sound() {
    const A = this.P, B = this.plan();
    if (A.exits.length && !B.exits.length) return false;
    for (const d of ['up', 'down'] as const) if (A.links.some((l) => l[d]) && !B.links.some((l) => l[d])) return false;
    const had = new Map(A.rooms.map((r) => [r.src.id, r]));
    const lost = B.rooms.reduce((s, r) => s + (!r.reached && (had.get(r.src.id)?.reached ?? true) ? r.area : 0), 0);
    if (lost > 8) return false;
    const g = (this.f as { givenUp?: GivenUp }).givenUp!;
    for (const x of B.exits) if (inGivenUp(g, ...B.frame.toWorld(x.door.at[0] - x.door.n[0] * 0.8, x.door.at[1] - x.door.n[1] * 0.8))) return false;
    for (const e of this.doors) {
      const p = exitOf(A, e), q = exitOf(B, e);
      if (!p || !q) continue;
      const d0 = gap(e.at, A.frame.toWorld(...p.door.at)), d1 = gap(e.at, B.frame.toWorld(...q.door.at));
      if (d1 > Math.max(d0 + 12, 14)) return false;
      const r0 = A.rooms[p.door.a], r1 = B.rooms[q.door.a];
      if (isBackstage(r1.kind) && !isBackstage(r0.kind) && (!e.kind || e.kind === 'storefront')) return false;
      if (!this.gone.has(r0.i) && r0.src.id !== r1.src.id && gap(A.frame.toWorld(...p.door.at), B.frame.toWorld(...q.door.at)) > 4) return false;
    }
    return true;
  }

  plain(keep: Set<number>) {
    const swap = new Map<InteriorRoom, InteriorRoom>();
    for (const r of this.P.rooms) if (this.C.gone.has(r.src)) swap.set(r.src, keep.has(r.i) ? this.bare(r, SERVICE.has(r.kind) || r.area < 16 ? 'storage' : r.area < 45 ? 'office' : 'lounge') : this.unnamed(r.src));
    this.f.rooms = this.f.rooms.map((r) => swap.get(r) ?? r);
    if (keep.size) this.f.openings = this.f.openings.map((o) => (o.kind === 'open' && this.touches(o, keep) ? { ...o, kind: 'door', width: Math.min(Number(o.width) || 1.4, 1.6) } : o));
  }
  bare(r: PRoom, kind: Kind, poly = r.src.polygon, id = r.src.id): InteriorRoom {
    return { id, kind, polygon: poly, ...(this.C.generated ? { name: KINDS[kind].label } : {}) };
  }
  unnamed(r: InteriorRoom): InteriorRoom {
    const o = { ...r };
    delete o.tenant;
    if (this.C.names(o.name)) delete o.name;
    if (this.C.names(o.use)) delete o.use;
    if (o.space && !o.space.shared) { delete o.space; delete o.spaceOf; }
    return o;
  }
  touches(o: InteriorOpening, set: Set<number>) {
    const R = this.P.rooms;
    if (o.between?.length) return o.between.some((id) => R.some((r) => r.src.id === id && set.has(r.i)));
    const [x, z] = this.local(o.at);
    return [...set].some((k) => inRect(R[k].box, x, z, 0.6) && edgeDist(R[k].poly, x, z) < 0.6);
  }

  attempt(whole: boolean, tidy: boolean): boolean {
    const { P, C } = this, R = P.rooms, out = new Set(this.gone);
    const other = (d: Door, k: number) => (d.a === k ? d.b : d.a);
    const arrivals = this.doors.map((e) => ({ e, x: exitOf(P, e) })).filter((q): q is { e: Entrance; x: Exit } => !!q.x);
    const landing = new Set<number>();
    for (const q of C.landings) if (q.level === this.f.level) { const k = P.roomAt(...this.local(q.at)); if (k >= 0) landing.add(k); }

    const promised = new Set<number>();
    for (const q of C.landings) if (q.level === this.f.level && /restroom|toilet|bathroom|washroom/i.test(q.label ?? '')) {
      const at = this.local(q.at), wc = R.filter((r) => (r.kind === 'restroom' || r.kind === 'bathroom') && r.reached).sort((m, n) => edgeDist(m.poly, ...at) - edgeDist(n.poly, ...at))[0];
      if (wc) { promised.add(wc.i); out.delete(wc.i); }
    }

    const groups = () => {
      const S = new Sets(R.length);
      for (const d of P.doors) if (d.b >= 0 && !out.has(d.a) && !out.has(d.b)) S.join(d.a, d.b);
      for (const w of P.walls) if (w.left >= 0 && w.right >= 0 && !out.has(w.left) && !out.has(w.right) && (!R[w.left].doors.some((d) => d.b >= 0) || !R[w.right].doors.some((d) => d.b >= 0))) S.join(w.left, w.right);
      const m = new Map<number, number[]>();
      for (const r of R) if (!out.has(r.i)) { const k = S.of(r.i); (m.get(k) ?? m.set(k, []).get(k)!).push(r.i); }
      return { S, list: [...m.values()] };
    };
    const { S, list } = groups();
    const area = (G: number[]) => G.reduce((s, k) => s + R[k].area, 0);
    const touched = (G: number[]) => G.some((k) => R[k].doors.some((d) => d.b >= 0 && out.has(other(d, k))));
    const served = new Set<number>(), serve = (k: number) => served.add(S.of(k));
    const isServed = (k: number) => served.has(S.of(k));

    const gates: Exit[] = [];
    for (const { x } of arrivals) if (!out.has(x.door.a)) serve(x.door.a);
    if (this.home) for (const l of P.links) if (l[this.home] && !out.has(l.room)) serve(l.room);
    const late = C.joined && arrivals.some(({ x }) => !out.has(x.door.a));
    for (const k of landing) if (!out.has(k)) { if (late) promised.add(k); else serve(k); }
    const stands = list.filter((G) => touched(G) || G.some(isServed));
    const real = (G: number[]) => G.some((k) => !core(R[k].kind) && !SERVICE.has(R[k].kind) && (R[k].src.tenant || R[k].src.unit || R[k].area >= 12));
    for (const { e, x } of arrivals) {
      if (!out.has(x.door.a) || gates.includes(x)) continue;
      const at = this.world(x.door.at), d0 = gap(e.at, at);
      const near = P.exits.some((q) => !out.has(q.door.a) && !isBackstage(R[q.door.a].kind) && gap(e.at, this.world(q.door.at)) < Math.max(d0 + 6, 8));
      if (!near || (!served.size && !stands.some(real) && !P.links.length && !gates.length)) gates.push(x);
    }
    const anchors: { at: XZ; room: number }[] = [];
    if (this.home && !served.size) for (const l of P.links) if (l[this.home]) anchors.push({ at: l.at, room: l.room });
    for (const q of C.landings) if (q.level === this.f.level) { const at = this.local(q.at), k = P.roomAt(...at); if (out.has(k)) anchors.push({ at, room: k }); }
    for (const x of gates) anchors.push({ at: [x.door.at[0] + x.door.n[0] * HALF, x.door.at[1] + x.door.n[1] * HALF], room: x.door.a });

    const extra: { a: number; b: number; at: XZ; n: XZ }[] = [];
    const worth = (G: number[]) => {
      if (G.some((k) => promised.has(k))) return true;
      if (G.every((k) => !R[k].reached)) return false;
      if (C.joined && !G.some((k) => R[k].src.tenant || R[k].src.unit)) return false;
      if (G.some((k) => (R[k].src.tenant || R[k].src.unit) && !core(R[k].kind))) return true;
      const open = G.filter((k) => !core(R[k].kind) && !SERVICE.has(R[k].kind) && !isCirculation(R[k].kind));
      return area(open) >= 20 || (area(G) >= 60 && G.some((k) => isCirculation(R[k].kind)));
    };
    const need = (G: number[]) => (['up', 'down'] as const).some((d) => d !== this.home && this.linksIn(G).some((l) => l[d]) && !P.links.some((l) => l[d] && !out.has(l.room) && isServed(l.room)));

    const owner = (k: number) => R[k].src.unit ?? R[k].src.tenant ?? '';
    const side = (G: number[]) => {
      let best: Wall | undefined, bs = -Infinity;
      const mine = new Set(G);
      for (const w of P.walls) {
        if (w.left < 0 || w.right < 0 || w.len < 1.6 || w.gap) continue;
        const [a, c] = mine.has(w.left) ? [w.left, w.right] : [w.right, w.left];
        if (!mine.has(a) || out.has(c) || !isServed(c)) continue;
        const A = R[a].kind, B = R[c].kind;
        if (A === 'restroom' || B === 'restroom' || A === 'bathroom' || B === 'bathroom' || A === 'elevator') continue;
        const fits = isCirculation(A) || isCirculation(B) || (owner(a) && owner(a) === owner(c)) || (core(A) && !owner(c)) || (SERVICE.has(A) && SERVICE.has(B) && !owner(c));
        if (!fits) continue;
        const s = Math.min(w.len, 6) + (isCirculation(B) ? 10 : 0) + (isCirculation(A) ? 5 : 0);
        if (s > bs) { bs = s; best = w; }
      }
      if (!best) return false;
      extra.push({ a: best.left, b: best.right, at: [best.a[0] + best.dx * best.len / 2, best.a[1] + best.dz * best.len / 2], n: [-best.dz, best.dx] });
      return true;
    };

    const way = new Ways(P, out);
    const kept = new Set<number>();
    const join = (from: (k: number) => boolean, goal: (k: number) => boolean, cells?: number[]) => {
      const path = way.find(from, goal, cells);
      if (!path) return -1;
      if (whole) for (const k of path.rooms) kept.add(k);
      way.lay(path);
      return path.end >= 0 ? path.end : 0;
    };
    let loose = stands.filter((G) => !isServed(G[0])).sort((m, n) => area(n) - area(m));
    for (const G of list) if (!stands.includes(G)) serve(G[0]);
    const target = (k: number) => k >= 0 && !out.has(k) && isServed(k) && R[k].kind !== 'restroom' && R[k].kind !== 'bathroom';

    if (!stands.some((G) => isServed(G[0]))) {
      const first = loose.find(worth) ?? loose.find(need) ?? loose[0];
      if (!first) return false;
      serve(first[0]);
      loose = loose.filter((G) => G !== first);
      if (!anchors.length) {
        const x = arrivals.find((q) => out.has(q.x.door.a))?.x;
        if (x) { gates.push(x); anchors.push({ at: [x.door.at[0] + x.door.n[0] * HALF, x.door.at[1] + x.door.n[1] * HALF], room: x.door.a }); }
      }
    }
    const spots: number[] = [];
    for (const a of anchors) {
      const k = way.cellNear(a.at, a.room);
      spots.push(k);
      if (k < 0 || join((c) => c === k, target) < 0) return false;
      way.widen(a.at, 1.8);
    }
    const porches = new Set(anchors.map((a) => a.room).filter((k) => R[k].area < 40));
    for (const k of porches) kept.add(k);
    const adjoin = (mine: Set<number>) => {
      const w = P.walls.find((q) => q.len >= 1.6 && !q.gap && ((mine.has(q.left) && porches.has(q.right)) || (mine.has(q.right) && porches.has(q.left))));
      if (!w) return false;
      const [a, c] = mine.has(w.left) ? [w.left, w.right] : [w.right, w.left], sg = c === w.left ? 1 : -1;
      way.mouths.push({ at: [w.a[0] + w.dx * w.len / 2, w.a[1] + w.dz * w.len / 2], n: [-w.dz * sg, w.dx * sg], room: c, to: a });
      return true;
    };
    for (let again = true; again;) {
      again = false;
      for (const G of loose) {
        if (isServed(G[0]) || !(worth(G) || need(G))) continue;
        const mine = new Set(G);
        const from = (c: number) => way.beside(c, (k) => mine.has(k));
        const direct = spots.length > 0 && G.some((k) => promised.has(k));
        const straight = () => {
          if (!tidy || whole) return false;
          const run = way.straight(mine, target);
          if (!run) return false;
          const path = way.find(from, target);
          if (path && path.end >= 0 && path.cells.length * way.g.cell + way.lean(way.id[path.end]) / 5 + 8 < run.cost) return false;
          way.layStraight(run); this.tried = true;
          return true;
        };
        const through = () => {
          if (!tidy) return false;
          let best: { k: number; a: Wall; c: Wall; s: number } | undefined;
          const spare = loose.filter((q) => q.length === 1 && q !== G && !isServed(q[0]) && !worth(q) && !need(q) && SERVICE.has(R[q[0]].kind)).map((q) => q[0]);
          for (const k of [...out, ...spare]) {
            if (R[k].area > 30 || kept.has(k) || way.bands.some((q) => q.x0 < R[k].box.x1 && R[k].box.x0 < q.x1 && q.z0 < R[k].box.z1 && R[k].box.z0 < q.z1)) continue;
            const across = (w: Wall) => (w.left === k ? w.right : w.left);
            const walls = R[k].walls.filter((w) => w.len >= 1.6 && !w.gap && across(w) >= 0);
            const a = walls.filter((w) => mine.has(across(w))).sort((m, n) => n.len - m.len)[0];
            if (!a) continue;
            for (const c of walls) {
              const o = across(c);
              if (!target(o) || mine.has(o) || R[o].kind === 'elevator') continue;
              const sc = way.lean(o) + R[k].area;
              if (sc < (best?.s ?? Infinity)) best = { k, a, c, s: sc };
            }
          }
          if (!best) return false;
          const { k } = best;
          out.add(k); kept.add(k); this.tried = true;
          for (const w of [best.a, best.c]) {
            const sg = k === w.left ? 1 : -1;
            way.mouths.push({ at: [w.a[0] + w.dx * w.len / 2, w.a[1] + w.dz * w.len / 2], n: [-w.dz * sg, w.dx * sg], room: k, to: w.left === k ? w.right : w.left });
          }
          return true;
        };
        const opened = direct ? adjoin(mine) || join(from, () => false, spots) >= 0 || side(G) : side(G) || straight() || through() || join(from, target) >= 0;
        if (opened) { serve(G[0]); again = true; }
        else if (G.some((k) => R[k].src.tenant || promised.has(k)) || need(G)) return false;
      }
    }
    for (const d of ['up', 'down'] as const) {
      if (!P.links.some((l) => l[d]) || P.links.some((l) => l[d] && !out.has(l.room) && isServed(l.room)) || P.links.some((l) => l[d] && out.has(l.room) && way.on(l.at))) continue;
      const l = P.links.find((q) => q[d] && out.has(q.room));
      if (!l) return false;
      const k = way.cellNear(l.at, l.room);
      if (k < 0 || join((c) => c === k, target) < 0) return false;
      way.widen(l.at, 1.8);
    }
    for (const G of loose) if (!isServed(G[0])) for (const k of G) out.add(k);

    const halls: { r: InteriorRoom; p: Polygon; of: number }[] = [];
    const ids = new Set(this.f.rooms.map((r) => r.id));
    for (const k of out) {
      const r = R[k];
      let parts: Polygon[];
      if (kept.has(k)) parts = [r.poly];
      else {
        const xs = r.poly[0].map((q) => q[0]), zs = r.poly[0].map((q) => q[1]);
        const flush = (v: number, on: number[], sg: number) => on.reduce((m, e) => ((e - v) * sg > 0 && (e - v) * sg < 0.9 && (e - m) * sg > 0 ? e : m), v);
        if (tidy && way.bands.length) this.tried = true;
        const bands = way.bands.filter((q) => q.x0 < r.box.x1 && r.box.x0 < q.x1 && q.z0 < r.box.z1 && r.box.z0 < q.z1)
          .map((q) => (!tidy ? q : { x0: flush(q.x0, xs, -1), x1: flush(q.x1, xs, 1), z0: flush(q.z0, zs, -1), z1: flush(q.z1, zs, 1) }));
        if (!bands.length) continue;
        const Q = new Partition(r.poly, bands.flatMap((q) => [q.x0, q.x1]), bands.flatMap((q) => [q.z0, q.z1]));
        const lab = Q.pieces.map((c) => (bands.some((q) => inRect(q, c.cx, c.cz)) ? 0 : -1));
        const a = Q.pieces.reduce((s, c, n) => s + (lab[n] === 0 ? c.area : 0), 0);
        if (a < 1) continue;
        parts = r.area - a < 25 || a > r.area * 0.6 ? [r.poly] : Q.merge(lab).get(0) ?? [];
      }
      parts.filter((p) => polyArea(p) > 1 && (p === r.poly || way.runs(p))).forEach((p, n) => {
        let id = n ? `${r.src.id}-way${n}` : `${r.src.id}-way`;
        while (ids.has(id)) id += '_';
        ids.add(id);
        const big = p === r.poly && r.area > 60;
        halls.push({ r: this.bare(r, big ? 'lobby' : 'corridor', P.frame.polyToWorld(p), id), p, of: k });
      });
    }

    const like = R.filter((r) => !out.has(r.i) && isCirculation(r.kind) && !r.src.unit && !r.src.tenant).sort((m, n) => n.area - m.area);
    for (const h of halls) {
      const m = (like.find((r) => r.kind === h.r.kind) ?? like[0])?.src;
      if (m) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (m[key]) h.r[key] = m[key];
    }

    const rooms = this.f.rooms.filter((r) => { const q = R.find((o) => o.src === r); return !q || !out.has(q.i); }).map((r) => (C.gone.has(r) ? this.unnamed(r) : r));
    const goneIds = new Set([...out].map((k) => R[k].src.id));
    const nearest = (at: XZ, max: number) => {
      let top = -1, td = max;
      for (const r of R) if (inRect(r.box, at[0], at[1], td)) { const d = inPoly(r.poly, at[0], at[1]) ? 0 : edgeDist(r.poly, at[0], at[1]); if (d < td) { td = d; top = r.i; } }
      return top;
    };
    const openings: InteriorOpening[] = this.f.openings.filter((o) => {
      if (o.between?.some((id) => goneIds.has(id))) return false;
      const at = this.local(o.at);
      if (o.kind === 'exit' || o.kind === 'window') return !out.has(nearest(at, 4));
      return o.between?.length === 2 || !this.touches(o, out);
    });
    const door = (at: XZ, n: XZ, a: string, c: string, width = 1.4, kind: 'door' | 'open' = 'door'): InteriorOpening => ({ at: this.world(at), yaw: yawFromDir(n[0], n[1]) + P.frame.angle, width, kind, between: [a, c] });
    const linked = new Set(openings.flatMap((o) => (o.between?.length === 2 ? [`${o.between[0]}|${o.between[1]}`, `${o.between[1]}|${o.between[0]}`] : [])));
    for (const d of P.doors) {
      if (d.b < 0 || out.has(d.a) || out.has(d.b) || linked.has(`${R[d.a].src.id}|${R[d.b].src.id}`)) continue;
      if (openings.some((o) => !o.between && (o.kind === 'door' || o.kind === 'open') && gap(this.local(o.at), d.at) < 1.6)) continue;
      if (d.kind === 'open' && isCirculation(R[d.a].kind) && isCirculation(R[d.b].kind)) continue;
      openings.push(door(d.at, d.n, R[d.a].src.id, R[d.b].src.id, d.w, d.kind === 'open' ? 'open' : 'door'));
      linked.add(`${R[d.a].src.id}|${R[d.b].src.id}`).add(`${R[d.b].src.id}|${R[d.a].src.id}`);
    }
    for (const q of extra) openings.push(door(q.at, q.n, R[q.a].src.id, R[q.b].src.id));
    const hallAt = (at: XZ, k: number) => halls.find((h) => h.of === k && edgeDist(h.p, at[0], at[1]) < 0.8);
    for (const m of way.mouths) {
      const h = hallAt(m.at, m.room);
      if (!h) continue;
      const to = out.has(m.to) ? hallAt(m.at, m.to)?.r.id : R[m.to].src.id;
      if (to) openings.push(door(m.at, m.n, h.r.id, to, 1.8));
    }
    for (const w of P.walls) if (out.has(w.left) && out.has(w.right)) for (const c of way.crossings(w)) {
      const h = hallAt(c, w.left), o = hallAt(c, w.right);
      if (h && o) openings.push(door(c, [-w.dz, w.dx], h.r.id, o.r.id, 2.2, 'open'));
    }
    const exit = (x: Exit): InteriorOpening => ({ at: this.world(x.door.at), yaw: yawFromDir(x.door.n[0], x.door.n[1]) + P.frame.angle, width: clamp(x.door.w, 1.4, 2.4), kind: 'exit' });
    for (const x of gates) openings.push(exit(x));
    for (const { x } of arrivals) if (!out.has(x.door.a) && !openings.some((o) => o.kind === 'exit' && gap(this.local(o.at), x.door.at) < 2)) openings.push(exit(x));

    const dead = (l: PLink) => out.has(l.room) && !halls.some((h) => inPoly(h.p, l.at[0], l.at[1]));
    const prune = (links: InteriorFloor['links'], d: 'up' | 'down') => {
      if (!links?.length) return links;
      const rest = links.filter((l) => { const at = this.local(l.at), q = P.links.find((o) => o[d] && gap(o.at, at) < 2.5); return !q || !dead(q); });
      return rest.length ? rest : links;
    };
    const below = this.L.floors[this.i - 1];
    if (this.L.floors[this.i + 1] && this.f.links) this.f.links = prune(this.f.links, 'up');
    if (below?.links) below.links = prune(below.links, 'down');

    this.f.rooms = [...rooms, ...halls.map((h) => h.r)];
    this.f.openings = openings;
    markGivenUp(this.f, { building: C.b.id, floor: leftover(P, out, halls), doors: C.taken });
    return true;
  }
}

function leftover(P: Plan, out: Set<number>, halls: { p: Polygon; of: number }[]): Polygon[] {
  const res: Polygon[] = [];
  for (const k of out) {
    const r = P.rooms[k], mine = halls.filter((h) => h.of === k);
    if (!mine.length) { res.push(r.src.polygon); continue; }
    if (mine.some((h) => h.p === r.poly)) continue;
    const pts = mine.flatMap((h) => h.p.flat());
    const Q = new Partition(r.poly, pts.map((p) => p[0]), pts.map((p) => p[1]));
    for (const p of Q.merge(Q.pieces.map((c) => (mine.some((h) => inPoly(h.p, c.cx, c.cz)) ? -1 : 0))).get(0) ?? []) if (polyArea(p) > 0.2) res.push(P.frame.polyToWorld(p));
  }
  return res;
}

interface Run { from: number; to: number; first: number; last: number; p0: XZ; p1: XZ; n: XZ; rect: Rect; cost: number }
interface Path { cells: number[]; rooms: Set<number>; end: number; start: number }

class Ways {
  P: Plan; out: Set<number>; g: Grid; id: Int32Array; clear: Uint8Array; N: number[];
  bands: Rect[] = [];
  laid: Uint8Array;
  mouths: { at: XZ; n: XZ; room: number; to: number }[] = [];
  lines: XZ[][] = [];

  constructor(P: Plan, out: Set<number>) {
    this.P = P; this.out = out;
    const box = rectOf([...out].flatMap((k) => P.rooms[k].poly[0]));
    const g = (this.g = new Grid(box, clamp(Math.sqrt(rArea(box) / 40000), 0.4, 1), 4));
    this.id = new Int32Array(g.n).fill(-1);
    this.laid = new Uint8Array(g.n);
    this.N = [1, -1, g.w, -g.w];
    for (const r of P.rooms.slice().sort((m, n) => n.area - m.area)) if (r.box.x0 < box.x1 + 2 && box.x0 - 2 < r.box.x1 && r.box.z0 < box.z1 + 2 && box.z0 - 2 < r.box.z1) g.fill(r.poly, (k) => (this.id[k] = r.i));
    const c = (this.clear = new Uint8Array(g.n));
    for (let k = 0; k < g.n; k++) c[k] = out.has(this.id[k]) ? 200 : 0;
    for (let k = g.w; k < g.n; k++) if (c[k]) c[k] = Math.min(c[k], c[k - 1] + 1, c[k - g.w] + 1);
    for (let k = g.n - g.w - 1; k >= 0; k--) if (c[k]) c[k] = Math.min(c[k], c[k + 1] + 1, c[k + g.w] + 1);
  }
  pt(k: number): XZ { return [this.g.cx(k), this.g.cz(k)]; }
  beside(k: number, f: (i: number) => boolean) { return this.N.some((o) => f(this.id[k + o])); }
  on(at: XZ) { const k = this.g.idx(at[0], at[1]); return k >= 0 && !!this.laid[k]; }
  cellNear(at: XZ, room: number) {
    let best = -1, bd = Infinity;
    const want = Math.ceil(HALF / this.g.cell);
    this.g.forRect({ x0: at[0] - 3, z0: at[1] - 3, x1: at[0] + 3, z1: at[1] + 3 }, (k) => {
      if (this.id[k] !== room) return;
      const d = gap(this.pt(k), at) + Math.max(0, want - this.clear[k]) * 2;
      if (d < bd) { bd = d; best = k; }
    });
    return best;
  }

  offDoor(k: number, i: number) { const p = this.pt(k); return this.P.rooms[i].doors.some((d) => d.b >= 0 && this.out.has(d.a === i ? d.b : d.a) && gap(d.at, p) < 1.5) ? 0 : 8; }

  lean(i: number) { const r = this.P.rooms[i]; return isCirculation(r.kind) ? 0 : core(r.kind) ? 10 : isBackstage(r.kind) ? 40 : 20; }

  straight(mine: Set<number>, goal: (i: number) => boolean): Run | null {
    const P = this.P, R = P.rooms;
    const at = (x: number, z: number) => { const k = this.g.idx(x, z); return k < 0 ? -1 : this.id[k]; };
    const doored = (i: number, p: XZ) => R[i].doors.some((d) => d.b >= 0 && this.out.has(d.a === i ? d.b : d.a) && gap(d.at, p) < 1.2);
    let best: Run | null = null;
    for (const w of P.walls) {
      const [a, c] = mine.has(w.left) ? [w.left, w.right] : [w.right, w.left];
      if (!mine.has(a) || !this.out.has(c) || w.gap || w.len < 1.8 || Math.min(Math.abs(w.dx), Math.abs(w.dz)) > 0.02) continue;
      const ax = Math.abs(w.dx) > 0.5 ? 1 : 0, sg = c === w.left ? 1 : -1, dir = Math.sign((ax ? w.dx : -w.dz) * sg);
      const pt = (s: number, t: number): XZ => (ax ? [s, w.a[1] + dir * t] : [w.a[0] + dir * t, s]);
      const lo = Math.min(w.a[1 - ax], w.b[1 - ax]), hi = Math.max(w.a[1 - ax], w.b[1 - ax]), h = Math.min(HALF, (hi - lo) / 2);
      const tries = new Set([lo + h, hi - h, (lo + hi) / 2]);
      for (let s = lo + h + 1; s < hi - h - 0.5; s += 1) tries.add(s);
      for (const d of R[a].doors) if (d.b >= 0 && this.out.has(d.a === a ? d.b : d.a) && Math.abs(d.at[ax] - w.a[ax]) < 0.3 && d.at[1 - ax] > lo && d.at[1 - ax] < hi) tries.add(clamp(d.at[1 - ax], lo + h, hi - h));
      for (const m of tries) {
        const lanes = [m - h + 0.25, m, m + h - 0.25], rooms = new Set<number>();
        let t = 0.3, end = -1;
        for (; t < 40; t += 0.2) {
          const row = lanes.map((s) => at(...pt(s, t)));
          if (row.every((k) => this.out.has(k))) { for (const k of row) rooms.add(k); continue; }
          if (row[1] >= 0 && row.every((k) => k === row[1]) && goal(row[1]) && !mine.has(row[1])) end = row[1];
          break;
        }
        if (end < 0 || !rooms.size) continue;
        const hit = pt(m, t), wall = R[end].walls.filter((q) => this.out.has(q.left === end ? q.right : q.left) && Math.abs(q.a[ax] - q.b[ax]) < 0.05 && Math.min(q.a[1 - ax], q.b[1 - ax]) < m - 0.7 && Math.max(q.a[1 - ax], q.b[1 - ax]) > m + 0.7)
          .sort((u, v) => Math.abs(u.a[ax] - hit[ax]) - Math.abs(v.a[ax] - hit[ax]))[0];
        if (!wall || Math.abs(wall.a[ax] - hit[ax]) > 1) continue;
        const len = (wall.a[ax] - w.a[ax]) * dir;
        if (len < 0.8) continue;
        const p0 = pt(m, 0), p1 = pt(m, len), last = P.roomAt(...pt(m, len - 0.3));
        if (!this.out.has(last)) continue;
        const cost = len + this.lean(end) / 5 + (core(R[a].kind) && mine.size > 1 ? 3 : 0) + (doored(a, p0) ? 0 : 1.5) + (doored(end, p1) ? 0 : 1.5) + (rooms.size - 1) + (m === lo + h || m === hi - h ? 0 : 0.8);
        if (cost < (best?.cost ?? Infinity)) best = { from: a, to: end, first: c, last, p0, p1, n: ax ? [0, dir] : [dir, 0], rect: rectOf([pt(m - h, -0.3), pt(m + h, len + 0.3)]), cost };
      }
    }
    return best;
  }
  layStraight(r: Run) {
    this.add(r.rect);
    this.lines.push([r.p0, r.p1]);
    this.mouths.push({ at: r.p0, n: r.n, room: r.first, to: r.from }, { at: r.p1, n: [-r.n[0], -r.n[1]], room: r.last, to: r.to });
  }

  find(from: (k: number) => boolean, goal: (i: number) => boolean, ends?: number[]): Path | null {
    const { g, id, clear, N } = this, S = g.n * 4, want = Math.ceil(HALF / g.cell);
    const cost = new Int32Array(S).fill(1 << 30), prev = new Int32Array(S).fill(-1), Q: number[][] = [];
    const push = (s: number, c: number, p: number) => { if (c < cost[s]) { cost[s] = c; prev[s] = p; (Q[c] ??= []).push(s); } };
    const lean = (i: number) => this.lean(i);
    for (let k = 0; k < g.n; k++) if (clear[k] && from(k)) {
      const o = N.find((q) => !clear[k + q] && id[k + q] >= 0);
      const c0 = o === undefined ? 0 : lean(id[k + o]) + this.offDoor(k, id[k + o]);
      for (let d = 0; d < 4; d++) push(k * 4 + d, c0, -1);
    }
    let end = -1, to = -1, best = 1 << 30;
    for (let c = 0; c < Q.length && c < best; c++) for (const s of Q[c] ?? []) {
      if (cost[s] !== c) continue;
      const k = s >> 2, d = s & 3;
      if (ends?.includes(k)) { end = s; break; }
      for (let e = 0; e < 4; e++) {
        const m = k + N[e];
        if (clear[m]) {
          const off = clear[m] < want ? (want - clear[m]) * 6 : Math.min(3, clear[m] - want);
          push(m * 4 + e, c + (this.laid[m] ? 1 : 2 + off) + (e === d ? 0 : 14), s);
        } else if (goal(id[m]) && c + lean(id[m]) < best) { const t = c + lean(id[m]) + this.offDoor(k, id[m]); if (t < best) { best = t; end = s; to = m; } }
      }
    }
    if (end < 0) return null;
    const cells: number[] = [];
    for (let s = end; s >= 0; s = prev[s]) cells.push(s >> 2);
    cells.reverse();
    const first = cells[0], o = N.find((q) => !clear[first + q] && id[first + q] >= 0 && from(first));
    return { cells, rooms: new Set(cells.map((k) => id[k])), end: to, start: o === undefined ? -1 : first + o };
  }

  lay(p: Path) {
    const { g } = this, pts = p.cells.map((k) => this.pt(k));
    const mouth = (inner: number, outer: number) => {
      const a = this.pt(inner), b = this.pt(outer), n: XZ = [(a[0] - b[0]) / g.cell, (a[1] - b[1]) / g.cell];
      const at: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      this.mouths.push({ at, n, room: this.id[inner], to: this.id[outer] });
      this.add(rectOf([[at[0] - Math.abs(n[1]) * HALF - n[0] * 0.5, at[1] - Math.abs(n[0]) * HALF - n[1] * 0.5], [at[0] + Math.abs(n[1]) * HALF + n[0] * HALF * 2, at[1] + Math.abs(n[0]) * HALF + n[1] * HALF * 2]]));
    };
    const turns: XZ[] = [pts[0]];
    for (let n = 1; n < p.cells.length - 1; n++) if (p.cells[n] - p.cells[n - 1] !== p.cells[n + 1] - p.cells[n]) turns.push(pts[n]);
    turns.push(pts[pts.length - 1]);
    for (let n = 0; n + 1 < turns.length; n++) { const r = rectOf([turns[n], turns[n + 1]]); this.add({ x0: r.x0 - HALF, z0: r.z0 - HALF, x1: r.x1 + HALF, z1: r.z1 + HALF }); }
    this.lines.push(turns);
    if (p.end >= 0) mouth(p.cells[p.cells.length - 1], p.end);
    if (p.start >= 0) mouth(p.cells[0], p.start);
  }
  add(r: Rect) { this.bands.push(r); this.g.forRect(r, (k) => (this.laid[k] = 1)); }
  spots: XZ[] = [];
  runs(p: Polygon) {
    return this.spots.some((q) => inPoly(p, q[0], q[1])) || this.mouths.some((m) => inPoly(p, m.at[0] + m.n[0] * 0.4, m.at[1] + m.n[1] * 0.4)) || this.lines.some((L) => L.some((a, n) => {
      const b = L[n + 1] ?? a, m = Math.ceil(gap(a, b) / 0.4) || 1;
      for (let i = 0; i <= m; i++) if (inPoly(p, a[0] + ((b[0] - a[0]) * i) / m, a[1] + ((b[1] - a[1]) * i) / m)) return true;
      return false;
    }));
  }
  widen(at: XZ, h: number) { this.spots.push(at); this.add({ x0: at[0] - h, z0: at[1] - h, x1: at[0] + h, z1: at[1] + h }); }

  crossings(w: Wall): XZ[] {
    const res: XZ[] = [];
    for (const L of this.lines) for (let n = 0; n + 1 < L.length; n++) {
      const [a, b] = [L[n], L[n + 1]], s = (p: XZ) => (p[0] - w.a[0]) * -w.dz + (p[1] - w.a[1]) * w.dx, u = s(a), v = s(b);
      if (u * v > 0 || u === v) continue;
      const t = u / (u - v), c: XZ = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], along = (c[0] - w.a[0]) * w.dx + (c[1] - w.a[1]) * w.dz;
      if (along > 0.3 && along < w.len - 0.3) res.push(c);
    }
    return res;
  }
}
