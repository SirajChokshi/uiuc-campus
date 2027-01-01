import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { InteriorOpening, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, polyArea, rCenter, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Plan } from '../plan.ts';
import { Field, along, band, breadth, carve, doorway, leaving, onEdge, route, stretches, union } from './uptenants-cut.ts';
import { pairOf, type Held, type Hold } from './uptenants-hold.ts';
import { BACK, CORE, DESK, FOOD, Graph, HOME, LET, crossings, gap, isFront, isHall, open, reaches, said, wellOf, type Gate, type House, type Link, type Occupant } from './uptenants-read.ts';

export interface Out { i: number; at: XZ; w: number; gates: Gate[]; out?: Entrance; fresh?: boolean }
export interface Laid { rooms: { was?: InteriorRoom; r: InteriorRoom }[]; openings: InteriorOpening[]; held: Held; notes: string[] }

const WIDE = 2.4;
const CUT: Partial<Record<Kind, number>> = {
  storage: 1, mechanical: 1.3, office: 1.3, open_office: 1.3, meeting: 1.5, clinic: 1.6, lounge: 1.2, classroom: 1.8, lab: 2, computer_lab: 1.8, studio: 1.8, workshop: 1.8,
  music: 2, game_room: 1.8, fitness: 2, library: 2, gallery: 1.8, ballroom: 2.2, shop: 1.6, cafe: 1.8, restaurant: 1.8, dining: 1.8, bar: 1.8, salon: 2, bank: 2,
  kitchen: 2.6, kitchen_pro: 3, restroom: 6, laundry: 2, lecture: 2.5,
};
const SPARE = new Set<Kind>(['storage', 'mechanical', 'office', 'meeting']);
const fixedRoom = (r: InteriorRoom) => !!(r.unit || r.home || r.verified || r.furniture?.length || (r.space && !r.spaceOf) || r.kind === 'stage' || (r as { curated?: unknown }).curated);

export class Sheet {
  H: House; P: Plan; G: Graph; poly: (Polygon | null)[]; was: number[]; outs: Out[] = []; notes: string[] = [];
  from: number[] = [];
  still = new Set<number>();
  apart = false;
  private made = 0;
  constructor(H: House, P: Plan, G: Graph, gates: Gate[]) {
    this.H = H; this.P = P;
    this.G = new Graph(G.C.map((c) => ({ ...c, r: { ...c.r } })), G.E.map((e) => ({ ...e })));
    this.poly = P.rooms.map((r) => r.poly);
    this.was = P.rooms.map((r) => r.area);
    for (const r of P.rooms) if (fixedRoom(r.src) || r.faces || CORE.has(r.kind) || HOME.has(r.kind) || r.kind === 'garage') this.still.add(r.i);
    for (const l of P.links) if (!CORE.has(P.rooms[wellOf(P, l)]?.kind)) this.still.add(l.room);
    for (const x of P.exits) this.outs.push({ i: x.door.a, at: x.door.at, w: x.door.w, gates: gates.filter((g) => g.x === x), out: x.out });
  }
  get C() { return this.G.C; }
  live(i: number) { return !!this.poly[i]; }
  world(p: XZ) { return this.P.frame.toWorld(p[0], p[1]); }
  local(p: XZ) { return this.P.frame.toLocal(p[0], p[1]); }
  nameOf(who: string) { return this.H.all.find((o) => o.key === who)?.name ?? who; }
  tag(who: string) { return this.H.all.find((o) => o.key === who)?.tag ?? who; }
  finish(kind: Kind) {
    const like = (r: InteriorRoom) => r.finish && !r.unit && normKind(r.kind, this.H.L.kind) === kind;
    const hit = this.C.find((c) => like(c.r))?.r.finish ?? this.H.L.floors.flatMap((f) => f.rooms).find(like)?.finish;
    if (hit) return hit;
    const want = isCirculation(kind) ? ['corridor', 'lobby', 'hall', 'tile_entry'] : kind === 'office' ? ['office'] : [];
    return want.find((k) => this.H.L.finishes?.[k]);
  }
  add(kind: Kind, p: Polygon, who = '', more: Partial<InteriorRoom> = {}) {
    let id: string;
    do id = `${this.P.floor.level}.u${++this.made}`; while (this.C.some((c) => c.r.id === id));
    const fin = this.finish(kind);
    const r: InteriorRoom = { id, kind, polygon: [], ...(fin ? { finish: fin } : {}), ...(who ? { tenant: this.tag(who) } : {}), ...more };
    this.poly.push(p); this.was.push(0);
    return this.C.push({ r, kind: normKind(r.kind, this.H.L.kind), who, area: polyArea(p) }) - 1;
  }
  shape(i: number, p: Polygon | null) {
    this.poly[i] = p; this.C[i].area = p ? polyArea(p) : 0;
    if (!p) this.G.E = this.G.E.filter((e) => e.a !== i && e.b !== i);
  }
  give(i: number, who: string) {
    const c = this.C[i];
    c.who = who; delete c.let;
    if (who) c.r.tenant = this.tag(who); else delete c.r.tenant;
  }
  turn(i: number, kind: Kind, more: Partial<InteriorRoom> = {}) {
    const c = this.C[i], fin = this.finish(kind);
    c.kind = kind; delete c.let;
    c.r = { id: c.r.id, kind, polygon: c.r.polygon, ...(c.who ? { tenant: this.tag(c.who) } : {}), ...(fin ? { finish: fin } : {}), ...more };
  }
  join(a: number, b: number, want?: XZ): boolean {
    if (this.G.joined(a, b)) return true;
    const A = this.poly[a], B = this.poly[b];
    if (!A || !B) return false;
    const both = isHall(this.C[a]) && isHall(this.C[b]);
    const taken = this.G.E.filter((e) => [e.a, e.b].some((i) => i === a || i === b)).map((e) => e.at);
    const big = Math.max(this.C[a].area, this.C[b].area) > 120 && !BACK.has(this.C[a].kind) && !BACK.has(this.C[b].kind);
    const d = doorway(A, B, both ? 2.4 : big ? 1.8 : 1.5, want, taken) ?? doorway(A, B, 1.4, want);
    if (!d) return false;
    this.G.E.push({ a, b, at: d.at, w: both ? Math.max(1.5, Math.min(d.len, 6)) : d.w, open: both });
    return true;
  }
  cut(a: number, b: number) { this.G.E = this.G.E.filter((e) => e.fixed || !((e.a === a && e.b === b) || (e.a === b && e.b === a))); }
  touches(a: number, b: number, least = 1.7) { const A = this.poly[a], B = this.poly[b]; return !!A && !!B && stretches(A, B, least).length > 0; }
  attempt(f: () => boolean) {
    const C = this.C.map((c) => ({ ...c, r: { ...c.r } })), E = this.G.E.map((e) => ({ ...e })), poly = this.poly.slice(), was = this.was.slice();
    const outs = this.outs.map((o) => ({ ...o, gates: o.gates.slice() })), n = this.notes.length, from = this.from.slice(), apart = this.apart;
    if (f()) return true;
    this.G = new Graph(C, E); this.poly = poly; this.was = was; this.outs = outs; this.notes.length = n; this.from = from; this.apart = apart;
    return false;
  }
  shared(who: string, from = this.from) { return this.G.spread(from, (i) => !this.C[i].who && (open(this.C[i], who) || (CORE.has(this.C[i].kind) && from.includes(i)))); }

  price(i: number, who = '') {
    const c = this.C[i];
    if (!c || this.still.has(i) || !this.poly[i]) return Infinity;
    const v = CUT[c.kind];
    if (v === undefined) return Infinity;
    return v * (c.who && c.who !== who ? 1.8 : 1) * (c.r.name && !c.who ? 1.3 : 1);
  }
  spare(i: number) {
    const c = this.C[i];
    if (c.who || c.let || this.outs.some((o) => o.i === i)) return false;
    return SPARE.has(c.kind);
  }

  corridor(from: { k: number; c: number }[], F: Field, goal: (i: number) => boolean, cost: (i: number) => number, most: number, avoid: XZ[] = [], lead?: XZ, name?: string): number {
    for (const width of [WIDE, 2]) {
      const way = route(F, { from, goal, cost, width, most, avoid });
      if (!way) continue;
      let pts = way.pts;
      if (lead) {
        const p = pts[0], q = pts[1] ?? p;
        pts = q[0] === p[0] && q[1] !== p[1] ? [[p[0], lead[1]], ...pts.slice(1)] : q[1] === p[1] && q[0] !== p[0] ? [[lead[0], p[1]], ...pts.slice(1)] : pts;
      }
      const soft = (i: number) => cost(i) < Infinity;
      const rects = band(F, pts, width, soft, this.poly);
      let id = -1;
      if (this.attempt(() => (id = this.lay(rects, soft, way.to, name)) >= 0 && (!!lead || this.C[id].area < Math.max(30, most * 3.2)))) return id;
    }
    return -1;
  }
  lay(rects: Rect[], soft: (i: number) => boolean, to: number, name?: string): number {
    const got = carve(this.poly, rects, soft, (i) => this.spare(i));
    if (!got) return -1;
    const asked = rects.reduce((s, r) => s + rw(r) * rd(r), 0);
    if (polyArea(got.pass) > asked * 1.35 + 6) return -1;
    for (const [i, p] of got.left) {
      const c = this.C[i];
      if (p && c.who && polyArea(p) < Math.max(12, this.was[i] * 0.55)) return -1;
      if (p && !c.who && polyArea(p) < this.was[i] * 0.4 && !SPARE.has(c.kind) && this.was[i] > 30) return -1;
      if (this.outs.some((o) => o.i === i && (!p || !onEdge(p, o.at, 0.5)) && !o.fresh)) return -1;
    }
    const id = this.add('corridor', got.pass, '', name ? { name } : {});
    this.still.add(id);
    const gone = [...got.left].filter(([, p]) => !p).map(([i]) => i);
    const heirs = gone.flatMap((i) => this.G.near(i).map((q) => q.o)).filter((o) => !gone.includes(o));
    for (const [i, p] of got.left) this.shape(i, p);
    for (const [i, list] of got.scraps) for (const m of list) {
      const c = this.C[i], a = polyArea(m);
      if (a >= 14 && breadth(m) >= 2.6) { const j = this.add(c.kind, m, c.who, { kind: c.r.kind, ...(c.r.finish ? { finish: c.r.finish } : {}), ...(c.r.use ? { use: c.r.use } : {}) }); this.C[j].let = c.let; continue; }
      const by = this.poly.map((p, j) => ({ j, l: p && j !== i && j !== id && !this.still.has(j) && this.C[j].who === c.who && !isCirculation(this.C[j].kind) ? stretches(m, p, 1)[0]?.len ?? 0 : 0 })).sort((x, y) => y.l - x.l)[0];
      const u = by?.l ? union([this.poly[by.j]!, m]) : null;
      if (u) { this.shape(by.j, u); continue; }
      const v = union([this.poly[id]!, m]);
      if (!v) return -1;
      this.shape(id, v);
    }
    for (const e of this.G.E.slice()) {
      if (!got.left.has(e.a) && !got.left.has(e.b)) continue;
      const A = this.poly[e.a]!, B = this.poly[e.b]!;
      if (onEdge(A, e.at) && onEdge(B, e.at) && stretches(A, B, 1).some((s) => segDist(e.at[0], e.at[1], s.a, s.b).d < 0.8)) continue;
      this.G.E = this.G.E.filter((q) => q !== e);
      this.join(e.a, e.b, e.at);
    }
    if (!this.join(id, to)) return -1;
    this.poly.forEach((p, j) => { if (p && j !== id && isHall(this.C[j]) && this.touches(id, j, 1.4)) this.join(id, j); });
    for (const o of heirs) if (!this.C[o].who && !CORE.has(this.C[o].kind) && this.touches(id, o)) this.join(id, o);
    for (const i of got.left.keys()) if (this.live(i) && !this.C[i].who && this.touches(id, i, 2)) this.join(id, i);
    for (let j = id + 1; j < this.C.length; j++) {
      const c = this.C[j], kin = c.who ? this.G.rooms(c.who).find((k) => k !== j && this.touches(j, k)) : undefined;
      if (kin !== undefined) this.join(j, kin); else if (!this.join(j, id)) return -1;
    }
    return id;
  }

  mend(roots: number[], may: (a: number, b: number) => boolean = () => true) {
    for (let n = 0; n < 40; n++) {
      const got = this.G.spread(roots, (i) => this.live(i));
      const lost = this.C.map((_, i) => i).filter((i) => this.live(i) && !got.has(i) && (i >= this.P.rooms.length || this.P.rooms[i].reached));
      if (!lost.length) return true;
      let best: [number, number] | null = null, bs = -Infinity;
      for (const i of lost) for (const j of got) {
        const A = this.C[i], B = this.C[j];
        if (!may(i, j)) continue;
        if (B.kind === 'elevator' || (A.r.unit && B.r.unit && A.r.unit !== B.r.unit)) continue;
        const s = stretches(this.poly[i]!, this.poly[j]!, 1.3)[0];
        if (!s) continue;
        const v = Math.min(s.len, 6) + (A.who && A.who === B.who ? 60 : 0) + (isHall(B) ? 30 : 0) + (A.who && B.who && A.who !== B.who ? -40 : 0) + (B.who && !A.who ? -10 : 0) + (BACK.has(B.kind) || HOME.has(B.kind) ? -15 : 0) + (CORE.has(B.kind) ? -8 : 0);
        if (v > bs) { bs = v; best = [i, j]; }
      }
      if (!best || !this.join(best[0], best[1])) return false;
    }
    return false;
  }
}


function connect(S: Sheet, pub: Set<number>, goals: Set<number>, who: string, most: number, lifts = false) {
  const halls = [...pub].some((i) => isHall(S.C[i]));
  const F = new Field(S.poly), cost = (i: number) => (goals.has(i) || pub.has(i) ? Infinity : S.price(i, who)), src = (i: number) => pub.has(i) && (lifts || S.C[i].kind !== 'elevator') && (!halls || !CORE.has(S.C[i].kind));
  const id = S.corridor(leaving(F, src, cost, WIDE, (i) => (isHall(S.C[i]) ? 0 : 4)), F, (i) => goals.has(i), cost, most);
  if (id < 0) return false;
  for (const j of pub) if (src(j) && S.touches(id, j, 1.4)) S.join(id, j);
  return [...pub].some((j) => src(j) && S.G.joined(id, j)) && S.mend(S.from);
}

function absorb(S: Sheet, i: number, id: number) {
  const c = S.C[i];
  if (c.kind !== 'stairs' || c.area >= 4 || !isHall(S.C[id])) return;
  const whole = union([S.poly[id]!, S.poly[i]!]);
  if (!whole) return;
  S.shape(id, whole);
  const to = (k: number) => (k === i ? id : k);
  S.G.E = S.G.E.map((e) => ({ ...e, a: to(e.a), b: to(e.b) })).filter((e, k, all) => e.a !== e.b && all.findIndex((q) => (q.a === e.a && q.b === e.b) || (q.a === e.b && q.b === e.a)) === k);
  S.shape(i, null);
  S.from = S.from.map(to);
}

export function freeCores(S: Sheet) {
  const halls = S.C.map((_, i) => i).filter((i) => isHall(S.C[i]) && S.C[i].area >= 8);
  if (!halls.length || [...S.shared('')].some((i) => halls.includes(i))) return;
  const net = S.G.spread([halls.sort((a, b) => S.C[b].area - S.C[a].area)[0]], (i) => isHall(S.C[i]));
  const from = S.from.filter((i) => CORE.has(S.C[i].kind));
  if (!from.length) return;
  if (S.attempt(() => {
    for (const i of from) for (const j of net) if (S.touches(i, j) && S.join(i, j)) return true;
    return connect(S, new Set(from), net, '', 20) || connect(S, new Set(from), net, '', 20, true);
  })) {
    for (const i of from) { const j = [...S.shared('')].find((k) => isHall(S.C[k]) && S.touches(i, k, 1.5)); if (j !== undefined) { S.join(i, j); absorb(S, i, j); } }
    S.notes.push('stairs opened onto the hall');
  }
}

export function spine(S: Sheet, rooms: number[]) {
  const shut = () => { const sh = S.shared(''); return rooms.filter((i) => S.live(i) && !S.G.near(i).some((n) => sh.has(n.o))); };
  const list = shut();
  if (list.length < 3) return;
  const box = rectOf(list.flatMap((i) => S.poly[i]![0])), ax = rw(box) >= rd(box) ? 0 : 1, w = 2.2;
  const lo = ax ? box.z0 : box.x0, hi = ax ? box.z1 : box.x1, c0 = ax ? box.x0 : box.z0, c1 = ax ? box.x1 : box.z1;
  const pt = (a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
  const mk = (a: number, b: number, s0: number, s1: number) => rectOf([pt(a, s0), pt(b, s1)]);
  const soft = (i: number) => S.price(i) < Infinity, F = new Field(S.poly);
  const halls = [...S.shared('')].filter((i) => S.C[i].kind !== 'elevator');
  const stub = (a: number, c: number, da: number, dc: number) => {
    for (let d = 0.25; d < 10; d += 0.25) {
      const i = F.at(pt(a + da * d, c + dc * d));
      if (halls.includes(i)) return d + 0.3;
      if (i < 0 || !soft(i)) return -1;
    }
    return -1;
  };
  for (const [s0, out] of [[c0, -1], [c1 - w, 1]]) {
    const s1 = s0 + w, mid = s0 + w / 2, tries: Rect[][] = [];
    const d0 = stub(lo, mid, -1, 0), d1 = stub(hi, mid, 1, 0);
    if (d0 > 0) tries.push([mk(lo - d0, hi, s0, s1)]);
    if (d1 > 0) tries.push([mk(lo, hi + d1, s0, s1)]);
    for (const a of [lo, hi - w, (lo + hi - w) / 2]) {
      const edge = out < 0 ? s0 : s1, d = stub(a + w / 2, edge, 0, out);
      if (d > 0) tries.push([mk(lo, hi, s0, s1), mk(a, a + w, edge, edge + out * d)]);
    }
    for (const t of tries) {
      if (S.attempt(() => {
        const id = S.lay(t, soft, list[0]);
        if (id < 0 || !halls.some((h) => S.touches(id, h, 1.5) && S.join(id, h))) return false;
        for (const i of rooms) if (S.live(i) && S.touches(id, i, 1.8)) S.join(id, i);
        return shut().length <= list.length / 3 && S.mend(S.from);
      })) { S.notes.push('corridor along the inner row'); return; }
    }
  }
}

const alike = (a: Kind, b: Kind) => a === b || (DESK.has(a) && DESK.has(b) && a !== 'meeting' && b !== 'meeting') || (FOOD.has(a) && FOOD.has(b)) || (a === 'clinic' && b === 'office') || (a === 'office' && b === 'clinic');

export function admit(S: Sheet, o: Pick<Occupant, 'key' | 'name' | 'kin'>, bold: boolean): boolean {
  const ok = () => reaches(S.G, S.from, o);
  if (ok()) return true;
  const fronts = () => S.G.fronts(o.key);
  if (!fronts().length) return false;
  const done = (what: string) => { S.notes.push(`${o.name}: ${what}`); return true; };

  const pub0 = [...S.shared(o.key)], halls = pub0.some((j) => isHall(S.C[j]));
  const direct = (may: (j: number) => boolean) => S.attempt(() => {
    const pub = [...S.shared(o.key)].filter((j) => S.C[j].kind !== 'elevator' && may(j)).sort((a, b) => +isHall(S.C[b]) - +isHall(S.C[a]));
    const own = fronts().sort((a, b) => +!!S.C[b].r.tenant - +!!S.C[a].r.tenant);
    for (const j of pub) for (const i of own) if (S.touches(i, j) && S.join(i, j) && ok()) { if (!o.key.startsWith('let:')) S.give(i, o.key); return true; }
    return false;
  });
  if (direct((j) => !halls || !CORE.has(S.C[j].kind))) return done('door off the hall');

  const others = new Set(S.C.filter((c) => c.who && c.who !== o.key).map((c) => c.who));
  const way = S.G.path(S.from, (i) => fronts().includes(i), (i) => (S.C[i].who && S.C[i].who !== o.key ? 50 : open(S.C[i], o.key) ? 0 : BACK.has(S.C[i].kind) ? 20 : 5));
  const mid = (way ?? []).filter((i) => !open(S.C[i], o.key, o.kin) && !CORE.has(S.C[i].kind));
  const m = S.G.main(o.key, o.name);
  if (mid.length && mid.length <= 2 && mid.every((i) => !S.C[i].who && !S.C[i].let && !S.C[i].r.unit && isFront(S.C[i]) && !S.C[i].r.name && !LET.test(said(S.C[i].r)) && alike(S.C[i].kind, S.C[m].kind))) {
    const lone = !o.key.startsWith('let:') && !S.C.some((c) => isHall(c) && c.kind === 'corridor') && (!others.size || mid.every((i) => S.G.near(i).every((q) => !S.C[q.o].who || S.C[q.o].who === o.key)));
    if (lone && S.attempt(() => { for (const i of mid) S.give(i, o.key); return ok(); })) return done('takes the room at the stairs');
  }

  if (mid.length === 1 && !o.key.startsWith('let:')) {
    const i = mid[0], c = S.C[i], pub = S.shared(o.key), nb = S.G.near(i);
    if (!c.who && !c.let && !c.r.unit && !c.r.name && !LET.test(said(c.r)) && (alike(c.kind, S.C[m].kind) || [c.kind, S.C[m].kind].every((k) => k === 'clinic' || k === 'office' || k === 'open_office')) && c.area <= Math.min(40, S.C[m].area * 0.6)
      && nb.some((q) => pub.has(q.o) && isHall(S.C[q.o])) && nb.every((q) => pub.has(q.o) || S.C[q.o].who === o.key)
      && S.attempt(() => { S.give(i, o.key); return ok(); })) return done('anteroom off the hall');
  }

  if (mid.length === 1 && S.spare(mid[0]) && S.C[mid[0]].area <= 24 && !S.still.has(mid[0]) && S.attempt(() => { S.turn(mid[0], 'corridor'); return ok(); })) return done('landing made');

  const hall = () => S.attempt(() => {
    const pub = S.shared(o.key), own = fronts().filter((i) => S.C[i].r.tenant || o.key.startsWith('let:'));
    return connect(S, pub, new Set(own.length ? own : fronts()), o.key, 28) && ok();
  });
  const swap = () => S.attempt(() => {
    const c = S.C[m];
    if (S.G.rooms(o.key).some((i) => S.C[i].r.tenant && i !== m) || S.still.has(m) || S.outs.length || o.key.startsWith('let:')) return false;
    const pub = S.shared(o.key);
    const fit = S.C.map((_, i) => i).filter((i) => {
      const q = S.C[i];
      return S.live(i) && !q.who && !q.r.tenant && !q.r.name && !S.still.has(i) && alike(q.kind, c.kind) && q.area > c.area * 0.6 && q.area < c.area * 1.8 && breadth(S.poly[i]!) > 2.8
        && S.G.near(i).some((n) => pub.has(n.o) && S.C[n.o].kind !== 'elevator') && !S.G.near(i).some((n) => S.C[n.o].who || (CORE.has(S.C[n.o].kind) && S.G.near(n.o).length < 2));
    }).sort((a, b) => Math.abs(Math.log(S.C[a].area / c.area)) + gap(rCenter(rectOf(S.poly[a]![0])), rCenter(rectOf(S.poly[m]![0]))) / 30 - Math.abs(Math.log(S.C[b].area / c.area)) - gap(rCenter(rectOf(S.poly[b]![0])), rCenter(rectOf(S.poly[m]![0]))) / 30);
    const i = fit[0];
    if (i === undefined) return false;
    const carry = (what: InteriorRoom, where: InteriorRoom): InteriorRoom => {
      const r: InteriorRoom = { ...what };
      delete r.capacity; delete r.number;
      if (where.capacity) r.capacity = where.capacity;
      if (where.number) r.number = where.number;
      return r;
    };
    const A = { ...S.C[m] }, B = { ...S.C[i] }, pa = S.poly[m]!, pb = S.poly[i]!;
    S.C[m].r = carry(A.r, B.r); S.C[i].r = carry(B.r, A.r);
    S.shape(m, pb); S.shape(i, pa);
    [S.was[m], S.was[i]] = [S.was[i], S.was[m]];
    const other = (k: number) => (k === m ? i : k === i ? m : k);
    for (const e of S.G.E) { e.a = other(e.a); e.b = other(e.b); }
    for (const k of S.G.rooms(o.key)) if (k !== m) S.C[k].who = '';
    return ok();
  });
  if (!bold) return (swap() && done('moved to a room off the hall')) || (halls && direct((j) => CORE.has(S.C[j].kind)) && done('door off the stairs'));
  const crowd = S.C.some((c, i) => c.who && c.who !== o.key && S.live(i) && !reaches(S.G, S.from, { key: c.who }) && S.G.main(c.who) === i);
  if (crowd ? hall() : false) return done('corridor cut');
  if (swap()) return done('moved to a room off the hall');
  if (!crowd && hall()) return done('corridor cut');
  if (halls && direct((j) => CORE.has(S.C[j].kind))) return done('door off the stairs');
  const land = way?.[0] ?? -1;
  if (way && !CORE.has(S.C[land].kind) && !open(S.C[land], o.key)) {
    const through = way.filter((i) => !open(S.C[i], o.key, o.kin));
    if (through.length <= 3 && through.every((i) => S.spare(i) && S.C[i].area <= 24 && (i === land || !S.still.has(i)) && !fixedRoom(S.C[i].r)) && S.attempt(() => {
      const whole = union(through.map((i) => S.poly[i]!));
      if (!whole) return false;
      S.turn(land, 'lobby', { name: `${o.name} foyer` });
      S.shape(land, whole);
      const to = (i: number) => (through.includes(i) ? land : i);
      S.G.E = S.G.E.map((e) => ({ ...e, a: to(e.a), b: to(e.b) })).filter((e, k, all) => e.a !== e.b && all.findIndex((q) => (q.a === e.a && q.b === e.b) || (q.a === e.b && q.b === e.a)) === k);
      for (const i of through) if (i !== land) S.shape(i, null);
      return ok();
    })) return done('foyer at the foot of the stairs');
  }
  return false;
}

export function part(S: Sheet, kin: (a: string, b: string) => boolean) {
  for (const [a, b] of crossings(S.G)) {
    if (kin(a, b)) continue;
    if (S.attempt(() => {
      const before = [a, b].map((who) => S.G.spread([S.G.main(who)], (i) => S.C[i].who === who).size);
      S.G.E = S.G.E.filter((e) => e.fixed || !((S.C[e.a].who === a && S.C[e.b].who === b) || (S.C[e.a].who === b && S.C[e.b].who === a)));
      const all = S.G.spread(S.from, () => true);
      return [a, b].every((who, k) => reaches(S.G, S.from, { key: who }) && S.G.rooms(who).every((i) => all.has(i)) && S.G.spread([S.G.main(who)], (i) => S.C[i].who === who).size >= before[k]);
    })) S.notes.push(`${S.nameOf(a)} walled off from ${S.nameOf(b)}`);
  }
}

export function tidyCores(S: Sheet) {
  for (const i of S.from) {
    if (!CORE.has(S.C[i].kind)) continue;
    const nb = S.G.near(i);
    if (!nb.some((q) => isHall(S.C[q.o]))) continue;
    for (const q of nb) if (S.C[q.o].who && !q.e.fixed) S.attempt(() => { S.cut(i, q.o); return reaches(S.G, S.from, { key: S.C[q.o].who }) && S.G.spread(S.from, () => true).has(q.o); });
  }
}


function keepOld(S: Sheet, old: Out, g: Gate) {
  S.outs = S.outs.filter((o) => !o.fresh);
  old.gates.push(g);
  if (!S.outs.includes(old)) S.outs.push(old);
  return true;
}

function front(S: Sheet, id: number, at: XZ, dir: XZ, most: number) {
  let best: XZ | null = null, bd = most;
  const ring = S.poly[id]![0], ax = dir[0] ? 0 : 1;
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length], len = gap(a, b);
    if (len < 1.6 || Math.abs(a[ax] - b[ax]) > 0.2) continue;
    const s = { a, b, len, n: dir }, t = Math.min(len - 0.8, Math.max(0.8, (at[1 - ax] - a[1 - ax]) * Math.sign(b[1 - ax] - a[1 - ax])));
    const p = along(s, t), q = along(s, t, 0.8);
    if (!inPoly(S.poly[id]!, q[0], q[1]) || S.poly.some((o, j) => o && j !== id && inPoly(o, ...along(s, t, -0.8)))) continue;
    if (gap(p, at) < bd) { bd = gap(p, at); best = p; }
  }
  return best;
}

export function entry(S: Sheet, g: Gate, goals: number[], name: string): boolean {
  const [fx, fz] = yawForward((Number(g.e.yaw) || 0) - S.P.frame.angle), n: XZ = [-fx, -fz];
  if (Math.min(Math.abs(n[0]), Math.abs(n[1])) > 0.35) return false;
  const dir: XZ = Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1])];
  const F = new Field(S.poly), at = S.local(g.e.at);
  let verge: XZ | null = null;
  for (let d = -1.5; d < 5; d += 0.25) { const p: XZ = [at[0] + dir[0] * d, at[1] + dir[1] * d]; if (F.at(p) >= 0) { verge = p; break; } }
  if (!verge) return false;
  const old = S.outs.find((o) => o.gates.includes(g))!;
  const behind = F.at([verge[0] + dir[0], verge[1] + dir[1]]);
  if (behind < 0) return false;
  const target = S.G.spread(goals, (i) => goals.includes(i) || isHall(S.C[i]));
  const avoid = S.outs.filter((o) => o !== old || o.gates.length > 1).map((o) => o.at);
  const mine: Out = { i: -1, at: verge, w: 1.6, gates: [g], fresh: true };
  old.gates = old.gates.filter((q) => q !== g);
  if (!old.gates.length) S.outs = S.outs.filter((o) => o !== old);
  S.outs.push(mine);
  const cost = (i: number) => (target.has(i) ? Infinity : S.price(i));
  const start: { k: number; c: number }[] = [];
  for (const off of [0, -0.5, 0.5, -1, 1]) {
    const k = F.G.idx(verge[0] + dir[0] * 1.3 + dir[1] * off, verge[1] + dir[1] * 1.3 + dir[0] * off);
    if (k >= 0 && F.lab[k] >= 0 && cost(F.lab[k]) < Infinity) start.push({ k, c: Math.abs(off) * 3 });
  }
  if (!target.has(behind)) for (const j of target) {
    if (!isHall(S.C[j])) continue;
    const p = front(S, j, at, dir, 9);
    if (!p) continue;
    mine.i = j; mine.at = p;
    return S.mend(S.outs.map((o) => o.i));
  }
  let id = target.has(behind) ? behind : -1;
  if (id < 0 && isHall(S.C[behind])) {
    const lobby = S.G.spread([behind], (i) => isHall(S.C[i])), from = (i: number) => lobby.has(i), price = (i: number) => (lobby.has(i) ? Infinity : cost(i));
    S.from = [behind];
    for (const i of lobby) for (const j of target) if (S.touches(i, j, 1.5) && S.join(i, j)) return S.mend(S.outs.filter((o) => !o.fresh).map((o) => o.i).concat(behind)) && keepOld(S, old, g);
    const pass = S.corridor(leaving(F, from, price, WIDE), F, (i) => target.has(i), price, 25);
    if (pass < 0) return false;
    for (const i of lobby) if (S.touches(pass, i, 1.4)) S.join(pass, i);
    return [...lobby].some((i) => S.G.joined(pass, i)) && S.mend(S.outs.filter((o) => !o.fresh).map((o) => o.i).concat(behind)) && keepOld(S, old, g);
  }
  if (id < 0) {
    const c = S.C[behind];
    if (S.spare(behind) && c.area < 30 && goals.some((j) => S.touches(behind, j))) { S.turn(behind, 'corridor', { name }); id = behind; for (const j of goals) if (S.touches(id, j)) S.join(id, j); }
    else id = S.corridor(start, F, (i) => target.has(i), cost, 35, avoid, verge, name);
  } else if (CORE.has(S.C[id].kind)) return false;
  if (id < 0) return false;
  const best = front(S, id, at, dir, 4);
  if (!best) return false;
  mine.i = id; mine.at = best;
  S.outs = S.outs.filter((o) => o.fresh || o.i !== id || o.gates.length);
  for (const j of goals) if (S.touches(id, j, S.C[j].kind === 'elevator' ? 1.3 : 1.5)) { S.join(id, j); absorb(S, j, id); }
  const pub = S.G.spread([id], (i) => isHall(S.C[i]) || CORE.has(S.C[i].kind));
  if (!goals.some((j) => pub.has(j) || !S.live(j))) return false;
  const roots = S.outs.map((o) => o.i);
  if ([...pub].some((i) => i !== id && isHall(S.C[i]) && S.C[i].area > 40)) return S.mend(roots);
  const crossing = () => S.G.E.filter((e) => pub.has(e.a) !== pub.has(e.b));
  for (const e of crossing()) {
    const o = pub.has(e.a) ? e.b : e.a;
    if (e.fixed || (!S.C[o].who && BACK.has(S.C[o].kind))) continue;
    S.attempt(() => {
      S.cut(e.a, e.b);
      return S.mend(roots, (a, b) => pub.has(a) === pub.has(b));
    });
  }
  if (!S.mend(roots)) return false;
  S.apart = true;
  return true;
}


export function write(S: Sheet, ground: boolean): Laid {
  const { P, G } = S, f = P.floor, W = (p: XZ): XZ => { const w = S.world(p); return [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000]; };
  const index = new Map(P.rooms.map((r) => [r.src, r.i]));
  const out = (i: number) => { const c = G.C[i], r = { ...c.r }; if (i >= P.rooms.length || S.poly[i] !== P.rooms[i].poly) r.polygon = S.poly[i]!.map((g) => g.map(W)); return r; };
  const rooms: Laid['rooms'] = [];
  for (const r of f.rooms) { const i = index.get(r); if (i === undefined) rooms.push({ was: r, r }); else if (S.live(i)) rooms.push({ was: r, r: out(i) }); }
  for (let i = P.rooms.length; i < G.C.length; i++) if (S.live(i)) rooms.push({ r: out(i) });

  const ids = new Set(rooms.map((q) => q.r.id)), voids = new Set(f.rooms.filter((r) => !index.has(r)).map((r) => r.id));
  const openings: InteriorOpening[] = (f.openings ?? []).filter((o) => o.kind === 'exit' || o.kind === 'window' || o.between?.some((id) => voids.has(id)));
  const yaw = (e: Link) => { const c = rCenter(rectOf(S.poly[e.b]![0])); return Math.round((yawFromDir(c[0] - e.at[0], c[1] - e.at[1]) + P.frame.angle) * 1e4) / 1e4; };
  for (const e of G.E) {
    if (e.fixed || !S.live(e.a) || !S.live(e.b)) continue;
    const a = G.C[e.a].r.id, b = G.C[e.b].r.id;
    if (ids.has(a) && ids.has(b)) openings.push({ at: W(e.at), yaw: yaw(e), width: Math.round(e.w * 100) / 100, ...(e.kept && e.h ? { height: e.h } : {}), kind: e.open ? 'open' : 'door', between: [a, b] });
  }
  const side = new Map<string, string>(), keep = new Set<string>();
  const apart = ground && S.apart;
  const pub = apart ? G.spread(S.outs.filter((o) => o.fresh).map((o) => o.i), (i) => isHall(G.C[i]) || CORE.has(G.C[i].kind)) : new Set<number>();
  const of = (i: number) => (apart ? (pub.has(i) ? '' : G.C[i].who || '-') : G.C[i].who);
  G.C.forEach((c, i) => { if (S.live(i) && of(i)) side.set(c.r.id, of(i)); });
  for (const e of G.E) if (of(e.a) !== of(e.b)) keep.add(pairOf(of(e.a), of(e.b)));
  const holds: Hold[] = ground ? S.outs.map((o) => ({ room: G.C[o.i].r.id, at: W(o.at), w: o.w, doors: o.gates.map((g) => g.e), out: o.out, ...(o.fresh ? { fresh: true } : {}) })) : [];
  return { rooms, openings, held: { side, open: keep, holds, apart: S.apart }, notes: S.notes };
}
