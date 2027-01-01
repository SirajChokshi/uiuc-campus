
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Shell, flushExits } from '../climb/clear-b-body.ts';
import { fixed, walkable, welcome } from '../climb/clear-b-doors.ts';
import { square } from '../climb/necks-shape.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { Frame2, edgeDist, inPoly, inset, polyArea, rArea, rPoly, rd, rectOf, rw, type Rect } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, PRoom, Plan } from '../plan.ts';
import { inSuite, isBed, isWet } from './access-halls.ts';
import { Sheet, breadth, type Terms } from './access-paths.ts';
import { split } from './foyers-geom.ts';
import { THIN, doorway, near, one, partsOf, shareOut, shared, sum, type Parts, type Seam } from './rooms-arms-shape.ts';

const LEFT = /^(parking|garage|stadium|arena|warehouse|industrial|barn|kiosk|tower|press_box|observatory|utility|greenhouse|retail|restaurant|fast_food|bar|cafe|convenience|grocery|salon|pharmacy|auto_shop|laundry|transit|museum)$/;
const PRICE: Partial<Record<Kind, number>> = { storage: 1, mechanical: 1.2, office: 1.5, meeting: 1.6, classroom: 2, lab: 2, computer_lab: 2, studio: 2.2, music: 2.2, open_office: 2, lounge: 2, library: 2.2, living: 2, dorm: 2.2, bedroom: 2.2, laundry: 2, kitchen: 2.4, game_room: 2.2, dining_room: 2.4 };
const TRIM = new Set<Kind>([...(Object.keys(PRICE) as Kind[]), 'restroom', 'kitchen_pro', 'clinic', 'workshop', 'apartment']);
const BUDGET = 10;

const done = new WeakSet<InteriorFloor>();
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (m: Polygon, [x, z]: XZ) => (inPoly(m, x, z) ? 0 : edgeDist(m, x, z));
const hall = (r: PRoom | undefined) => !!r && isCirculation(r.kind) && !r.src.unit && !r.src.home;
const isBack = (k: Kind) => k === 'storage' || k === 'mechanical';
const special = (s: InteriorRoom) => !!s.space && !s.spaceOf && !s.space.shared && !s.space.derived;
const pliable = (r: PRoom) => !fixed(r) && !r.src.unit && !r.src.verified && !inSuite(r.src) && !r.src.space?.stair && (r.src.space?.spanLevels ?? 1) <= 1 && !special(r.src) && !r.look?.columns && !r.look?.bays;
const within = (m: Polygon, d: { at: XZ; n: XZ; gap?: number }, a: boolean) => { const t = (a ? 1 : -1) * (0.3 + (d.gap ?? 0)); return inPoly(m, d.at[0] + d.n[0] * t, d.at[1] + d.n[1] * t); };
const kin = (a: PRoom, b: PRoom) => (a.src.tenant ?? '') === (b.src.tenant ?? '');

export function trimArms(L: InteriorLayout, p: Plan, build: () => Plan): Plan {
  const f = p.floor, s = L.provenance?.status;
  if (done.has(f)) return p;
  done.add(f);
  if (s === 'fixture' || s === 'verified' || fitSkips(L.buildingId) || LEFT.test(String(L.kind)) || (f as { curated?: unknown }).curated || p.root < 0 || rArea(p.bounds) > 30000) return p;
  if (p.rooms.some((r) => r.kind === 'reserved' || r.src.home) || !p.rooms.some(hall)) return p;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    const known = new Set(f.rooms);
    const todo = p.rooms.flatMap((r) => {
      if (!TRIM.has(r.kind) || r.area < 4 || r.area > 300 || !known.has(r.src)) return [];
      const slim = Math.min(rw(r.inner), rd(r.inner)) < THIN + 0.1;
      if ((!slim && (r.poly[0].length <= 4 || rArea(r.inner) > r.area - 1)) || !pliable(r) || !square(r.poly)) return [];
      if (p.links.some((l) => l.room === r.i) || r.doors.some((d) => d.gap > 0.3)) return [];
      const parts = partsOf(r.poly);
      return parts && parts.arms.length ? [{ r, parts }] : [];
    });
    if (!todo.length) return p;
    let skip = new Set<number>(), before: Reach | null = null;
    for (let round = 0; round < 2; round++) {
      const E = new Edits(p, L);
      const rank = (t: { r: PRoom; parts: Parts }) => (t.parts.body && t.r.doors.some((d) => E.up(t.r, d) && within(t.parts.body!, d, d.a === t.r.i)) ? 1000 : 0) + sum(t.parts.arms);
      for (const t of todo.map((t) => ({ ...t, k: rank(t) })).sort((m, n) => m.k - n.k)) {
        if (E.list.length >= BUDGET) break;
        if (!skip.has(t.r.i) && !E.busy.has(t.r.i)) mend(E, t.r, t.parts);
      }
      if (!E.list.length) break;
      before ??= reach(p);
      E.write();
      const q = build(), now = reach(q);
      const same = q.links.length >= p.links.length && q.exits.length === p.exits.length && p.exits.every((e) => q.exits.some((o) => gap(o.door.at, e.door.at) < 0.5));
      const lost = [...before.open].filter((id) => !now.open.has(id) && !now.small.has(id) && !E.gone.has(id));
      for (const e of E.list) if (e.enter && !now.open.has(e.enter) && !lost.includes(e.enter)) lost.push(e.enter);
      if (same && !lost.length) return q;
      Object.assign(f, was);
      const bad = E.list.filter((e) => lost.some((id) => e.near.has(id)));
      if (!same || !bad.length) break;
      skip = new Set(bad.map((e) => e.i));
    }
  } catch (err) { console.warn(`[interiors] could not trim rooms in ${L.buildingId}`, err); }
  Object.assign(f, was);
  return p;
}

interface Reach { open: Set<string>; small: Set<string> }
function reach(p: Plan): Reach {
  flushExits(p);
  const { got, all, A } = walkable(new Shell(p)), open = new Set<string>(), small = new Set<string>();
  for (const r of p.rooms) {
    const a = all[r.i] * A, g = got[r.i] * A;
    if (a < 1) small.add(r.src.id);
    else if (r.reached && g >= Math.min(1, a * 0.3)) open.add(r.src.id);
  }
  return { open, small };
}

interface Way { a: number; b: number; at: XZ; n: XZ; w: number; kind: 'door' | 'open'; d?: Door; moved?: boolean }
interface Edit { i: number; near: Set<string>; enter?: string }
interface State { shape: Map<number, Polygon | null>; ways: Way[] }

class Edits {
  p: Plan; L: InteriorLayout; list: Edit[] = []; busy = new Set<number>(); gone = new Set<string>();
  S: State; depth: Int32Array;
  tries = 4;
  constructor(p: Plan, L: InteriorLayout) {
    this.p = p; this.L = L;
    this.S = { shape: new Map(), ways: p.doors.filter((d) => d.b >= 0 && d.kind !== 'window' && d.kind !== 'exit').map((d) => ({ a: d.a, b: d.b, at: d.at, n: d.n, w: d.w, kind: d.kind === 'open' ? 'open' : 'door', d })) };
    this.depth = new Int32Array(p.rooms.length).fill(99);
    const q = [...new Set([...p.starts().map((k) => p.cellRoom[k]), ...p.exits.map((e) => e.door.a), ...p.rooms.filter((r) => hall(r) && r.reached).map((r) => r.i)])].filter((i) => i >= 0);
    for (const i of q) this.depth[i] = 0;
    for (const i of q) for (const d of p.rooms[i].doors) if (d.b >= 0 && this.depth[across(d, i)] === 99) { this.depth[across(d, i)] = this.depth[i] + 1; q.push(across(d, i)); }
  }
  up(r: PRoom, d: Door) { return d.b < 0 || this.depth[across(d, r.i)] < this.depth[r.i]; }
  of(i: number, S = this.S) { const m = S.shape.get(i); return m === undefined ? this.p.rooms[i].poly : m; }
  fork(): State { return { shape: new Map(this.S.shape), ways: this.S.ways.map((w) => ({ ...w })) }; }
  ways(i: number, S = this.S) { return S.ways.filter((w) => w.a === i || w.b === i); }
  holds(i: number, m: Polygon | null) {
    const r = this.p.rooms[i];
    const keeps = ([x, z]: XZ) => !inPoly(r.poly, x, z) || (!!m && inPoly(m, x, z));
    return r.doors.every((d) => d.b >= 0 || [0.3, 1].every((t) => keeps([d.at[0] + d.n[0] * t, d.at[1] + d.n[1] * t]))) && this.p.links.every((l) => l.room !== i || keeps(l.at));
  }
  free(o: PRoom) { return !this.busy.has(o.i) && pliable(o); }
  beside(m: Polygon, S: State, not: number) { const b = rectOf(m[0]); return this.p.rooms.filter((o) => o.i !== not && near(b, o.box, 2) && this.of(o.i, S)); }
  add(S: State, a: number, b: number, s: Seam, like?: Way) {
    const open = like?.kind === 'open';
    S.ways.push({ a, b, at: s.at, n: [-s.n[0], -s.n[1]], w: open ? Math.min(like.w, s.len) : Math.min(1.6, s.len), kind: open ? 'open' : 'door', moved: true });
  }

  settle(S: State, changed: Set<number>) {
    const owner = (x: number, z: number, was: number) => {
      const m = this.of(was, S);
      if (m && inPoly(m, x, z)) return was;
      for (const i of changed) { const o = this.of(i, S); if (o && inPoly(o, x, z)) return i; }
      return -1;
    };
    const out: Way[] = [], late: Way[] = [];
    for (const w of S.ways) {
      if ((w.moved && !w.d) || (!changed.has(w.a) && !changed.has(w.b))) { out.push(w); continue; }
      const A = owner(w.at[0] + w.n[0] * 0.3, w.at[1] + w.n[1] * 0.3, w.a), B = owner(w.at[0] - w.n[0] * 0.3, w.at[1] - w.n[1] * 0.3, w.b);
      if (A === w.a && B === w.b) out.push(w);
      else if (A >= 0 && B >= 0 && A !== B) {
        const X = this.p.rooms[A], Y = this.p.rooms[B];
        if (hall(X) || hall(Y) || welcome(X, Y) > -Infinity || ((A === w.a || B === w.b) && isBack(X.kind) === isBack(Y.kind) && kin(X, Y) && !isBed(X.kind) && !isBed(Y.kind))) out.push({ ...w, a: A, b: B, moved: true, kind: hall(X) && hall(Y) ? 'open' : w.kind });
        else late.push(w);
      } else late.push(w);
    }
    S.ways = out.filter((w, n) => !(w.moved && w.d) || !out.some((o, m) => o !== w && ((o.a === w.a && o.b === w.b) || (o.a === w.b && o.b === w.a)) && (!o.moved || !o.d || m < n)));
    for (const w of late) {
      const A = this.of(w.a, S), B = this.of(w.b, S);
      if (!A || !B || S.ways.some((o) => (o.a === w.a && o.b === w.b) || (o.a === w.b && o.b === w.a))) continue;
      if (this.joined(S, w.a, w.b)) continue;
      const s = doorway(A, B, w.at, 1.2, 1, 1);
      if (s) this.add(S, w.a, w.b, s, w);
    }
  }
  joined(S: State, a: number, b: number) {
    const seen = new Set([a]);
    for (const i of seen) for (const w of S.ways) { if (w.a === i) seen.add(w.b); else if (w.b === i) seen.add(w.a); if (seen.has(b)) return true; }
    return false;
  }
  commit(r: PRoom, S: State, enter = false) {
    const changed = new Set([...S.shape].filter(([i, m]) => this.S.shape.get(i) !== m).map(([i]) => i));
    for (const i of changed) if (!this.holds(i, this.of(i, S))) return false;
    this.settle(S, changed);
    const roots = this.p.rooms.filter((o) => this.depth[o.i] === 0 && this.of(o.i, S)).map((o) => o.i), seen = new Set(roots), adj = new Map<number, number[]>();
    for (const w of S.ways) { (adj.get(w.a) ?? adj.set(w.a, []).get(w.a)!).push(w.b); (adj.get(w.b) ?? adj.set(w.b, []).get(w.b)!).push(w.a); }
    for (const i of seen) for (const j of adj.get(i) ?? []) seen.add(j);
    const ids = new Set<string>([r.src.id]);
    for (const i of [r.i, ...changed]) {
      const o = this.p.rooms[i];
      ids.add(o.src.id);
      for (const j of [i, ...o.doors.filter((d) => d.b >= 0).map((d) => across(d, i))]) {
        if (this.depth[j] < 99 && this.of(j, S) && !seen.has(j)) return false;
        if (!hall(this.p.rooms[j])) ids.add(this.p.rooms[j].src.id);
      }
      if (!hall(o)) this.busy.add(i);
      if (!this.of(i, S)) this.gone.add(o.src.id);
    }
    this.busy.add(r.i);
    this.S = S;
    this.list.push({ i: r.i, near: ids, enter: enter ? r.src.id : undefined });
    return true;
  }

  write() {
    const { p, S } = this, f = p.floor, F = p.frame, by = new Map([...S.shape].map(([i, m]) => [p.rooms[i].src, m]));
    const kept = new Set(S.ways.filter((w) => w.d && !w.moved).map((w) => w.d!));
    const stale = p.doors.filter((d) => d.b >= 0 && d.kind !== 'window' && d.kind !== 'exit' && !kept.has(d));
    const id = (i: number) => p.rooms[i].src.id;
    const old = (f.openings ?? []).filter((o) => {
      if (!o?.at || o.kind === 'exit' || o.kind === 'window') return true;
      if (o.between?.some((k) => this.gone.has(k))) return false;
      const q = F.toLocal(o.at[0], o.at[1]);
      return !stale.some((d) => gap(q, d.at) < 1.8 && (o.between?.length !== 2 || (o.between.includes(id(d.a)) && o.between.includes(id(d.b)))));
    });
    const fresh = S.ways.filter((w) => w.moved).map((w): InteriorOpening => ({ at: F.toWorld(w.at[0], w.at[1]), yaw: 0, width: w.w, kind: w.kind, between: [id(w.a), id(w.b)] }));
    for (const w of S.ways) if (w.d && !w.moved && (this.busy.has(w.a) || this.busy.has(w.b)) && !old.some((o) => o?.between?.includes(id(w.a)) && o.between.includes(id(w.b)))) fresh.push({ at: F.toWorld(w.at[0], w.at[1]), yaw: 0, width: w.w, kind: w.kind, between: [id(w.a), id(w.b)] });
    f.rooms = f.rooms.flatMap((s) => { const m = by.get(s); return m === undefined ? [s] : m ? [{ ...s, polygon: F.polyToWorld(m) }] : []; });
    f.openings = [...old, ...fresh];
  }
}

const other = (w: Way, i: number) => (w.a === i ? w.b : w.a);

function tidier(was: Polygon, now: Polygon, ...got: Polygon[]) {
  const a = partsOf(was), b = partsOf(now);
  return !a || !b || sum(b.arms) - sum(a.arms) < Math.max(0.8, sum(got) * 0.4);
}

function giveAway(E: Edits, S: State, r: PRoom, pieces: Polygon[]) {
  const left: Polygon[] = [];
  const takes = (o: PRoom) => (hall(o) ? !r.src.tenant && !fixed(o) && o.kind === 'corridor' : E.free(o) && TRIM.has(o.kind) && !isWet(o.kind) && kin(r, o) && o.reached);
  for (const m of pieces) {
    const cands = E.beside(m, S, r.i).filter(takes).map((o) => ({ o, len: shared(m, E.of(o.i, S)!) })).filter((c) => c.len >= 0.8)
      .sort((x, y) => y.len * (hall(y.o) ? 0.7 : 1) - x.len * (hall(x.o) ? 0.7 : 1));
    if (!cands.length) { left.push(m); continue; }
    const b = rectOf(m[0]), long = Math.max(rw(b), rd(b)), top = cands[0];
    if (top.len >= long * 0.85 || (cands.length === 1 && top.len >= long * 0.5)) {
      const whole = one([E.of(top.o.i, S)!, m]);
      if (whole && (hall(top.o) || tidier(E.of(top.o.i, S)!, whole, m))) { S.shape.set(top.o.i, whole); continue; }
    }
    const order = cands.slice().sort((x, y) => +hall(x.o) - +hall(y.o)).map((c) => ({ i: c.o.i, m: E.of(c.o.i, S)! }));
    const pts = order.flatMap((c) => c.m.flat());
    const { given, left: rest } = shareOut(m, (x, z) => order.find((c) => inPoly(c.m, x, z))?.i ?? -1, [pts.map((q) => q[0]), pts.map((q) => q[1])]);
    const next = new Map<number, Polygon>();
    for (const [i, l] of given) { const whole = one([E.of(i, S)!, ...l]); if (!whole || (!hall(E.p.rooms[i]) && !tidier(E.of(i, S)!, whole, ...l))) break; next.set(i, whole); }
    if (given.size && next.size === given.size && !rest.length) for (const [i, w] of next) S.shape.set(i, w);
    else left.push(m);
  }
  return left;
}

function mend(E: Edits, r: PRoom, { body, arms }: Parts) {
  const p = E.p, ways = E.ways(r.i);
  if (!body) return absorb(E, r);
  if (polyArea(body) < 4.5) return;
  const exits = r.doors.filter((d) => d.b < 0);
  if (exits.some((d) => !within(body, d, true))) return;
  const onArm = (w: Way) => !within(body, w, w.a === r.i);
  const into = (m: Polygon, w: Way) => within(m, w, w.a === r.i);
  const up = (w: Way) => E.depth[other(w, r.i)] < E.depth[r.i];
  const entered = exits.length > 0 || E.depth[r.i] === 0 || ways.some((w) => !onArm(w) && up(w));

  if (entered) {
    const S = E.fork();

    const loose = arms.filter((m) => polyArea(m) >= 1.5 && polyArea(m) / Math.max(0.3, shared(m, body)) >= 1.2 && !ways.some((w) => onArm(w) && into(m, w) && !hall(p.rooms[other(w, r.i)]) && !(up(w) || breadth(m) < 0.8)));
    const left = giveAway(E, S, r, loose);
    if (left.length === loose.length) return;
    const rest = one([body, ...arms.filter((m) => !loose.includes(m)), ...left]);
    if (!rest) return;
    S.shape.set(r.i, rest);
    S.ways = S.ways.filter((w) => !((w.a === r.i || w.b === r.i) && up(w) && !into(rest, w)));
    E.commit(r, S);
    return;
  }
  const old = ways.filter(up).sort((m, n) => +hall(p.rooms[other(n, r.i)]) - +hall(p.rooms[other(m, r.i)]))[0];
  if (!old) return;
  const inside = (w: Way, t: number, o = 0) => { const sg = w.a === r.i ? 1 : -1; return inPoly(r.poly, w.at[0] + w.n[0] * sg * t - w.n[1] * o, w.at[1] + w.n[1] * sg * t + w.n[0] * o); };
  const deep = (w: Way) => edgeDist(body, w.at[0], w.at[1]) < 0.6 && [0, -0.4, 0.4].some((o) => inside(w, 0.6, o) && inside(w, 1.2, o));
  if (ways.some((w) => up(w) && deep(w))) return;
  const from = p.rooms[other(old, r.i)], deps = ways.filter((w) => onArm(w) && !up(w));
  const drop = (S: State) => { S.ways = S.ways.filter((w) => !((w.a === r.i || w.b === r.i) && onArm(w) && up(w))); };

  const finish = (S: State, to: number, s: Seam, rest: Polygon[]) => {
    drop(S);
    const left = giveAway(E, S, r, rest).filter((m) => {
      const h = hall(from) && !fixed(from) && into(m, old) && shared(m, E.of(from.i, S)!) >= 0.9 ? one([E.of(from.i, S)!, m]) : null;
      if (h) S.shape.set(from.i, h);
      return !h;
    });
    const whole = one([body, ...left]);
    if (!whole) return false;
    S.shape.set(r.i, whole);
    E.add(S, r.i, to, s, old);
    return E.commit(r, S, true);
  };

  const direct = E.beside(body, E.S, r.i).filter((o) => o.reached && E.depth[o.i] < E.depth[r.i] && ((hall(o) && welcome(r, o) > -Infinity) || o === from) && !fixed(o))
    .map((o) => ({ o, s: doorway(body, E.of(o.i)!, old.at) })).filter((c) => c.s).sort((m, n) => +hall(n.o) - +hall(m.o));
  for (const c of direct.slice(0, 2)) if (finish(E.fork(), c.o.i, c.s!, arms)) return;
  if (r.src.tenant || r.kind === 'apartment') return;

  for (const wide of E.tries-- > 0 ? [6, 5] : []) {
    const cut = passage(E, r, body, arms, wide);
    if (!cut) continue;
    const S = E.fork();
    for (const [i, m] of cut.shape) S.shape.set(i, m);
    const s = doorway(body, E.of(cut.to, S)!, undefined, wide * 0.25 - 0.15, 1.2, 0.9);
    if (s && finish(S, cut.to, s, cut.rest)) return;
  }
  const arm = arms.find((m) => into(m, old)), blind = !!arm && (breadth(arm) < 0.95 || (edgeDist(body, old.at[0], old.at[1]) > 0.5 && !inside(old, 0.9)));
  if (deps.length) return;

  if (hall(from) && !fixed(from)) {
    const whole = arm && one([E.of(from.i)!, arm]), s = whole && doorway(body, whole, undefined, 0.95, 1.2, 0.8);
    if (s && shared(arm, E.of(from.i)!) >= 3) {
      const S = E.fork();
      S.shape.set(from.i, whole);
      if (finish(S, from.i, s, arms.filter((m) => m !== arm))) return;
    }
  }
  if (blind) {
    const via = E.beside(body, E.S, r.i).filter((o) => o.reached && E.depth[o.i] <= E.depth[r.i] && TRIM.has(o.kind) && !isBed(o.kind) && o.kind !== 'apartment' && welcome(r, o) > -Infinity)
      .map((o) => ({ o, s: doorway(body, E.of(o.i)!, old.at) })).filter((c) => c.s).sort((m, n) => welcome(r, n.o) - welcome(r, m.o));
    for (const c of via.slice(0, 2)) if (finish(E.fork(), c.o.i, c.s!, arms)) return;
  }
}

function passage(E: Edits, r: PRoom, body: Polygon, arms: Polygon[], n: number) {
  const p = E.p, win: Rect = inset(r.box, -8), F = new Frame2(0, 0, 0);
  const rooms: InteriorRoom[] = [], terms = new Map<string, Terms>(), none: Terms = { cost: 0, least: 0, thin: 0, spare: false };
  const put = (id: string, kind: string, m: Polygon, t: Terms) => { rooms.push({ id, kind, polygon: m }); terms.set(id, t); };
  const clip = [rPoly(inset(win, -2))];
  put(`${r.i}`, 'office', body, none);
  arms.forEach((m, k) => put(`a${k}`, 'storage', m, { cost: 0.3, least: 1e9, thin: 0, spare: true }));
  let halls = 0;
  for (const o of p.rooms) {
    const m = o.i === r.i || !near(o.box, win, 3) ? null : E.of(o.i);
    if (!m) continue;
    if (hall(o) && o.reached && !fixed(o) && !o.src.tenant) {
      const part = rArea(o.box) > 400 ? split(m, clip).inside : [m];
      part.forEach((q, k) => put(`${o.i}.${k}`, 'corridor', q, none));
      halls += part.length;
      continue;
    }
    const c = PRICE[o.kind] ?? 0, a = polyArea(m);
    if (!c || o.src.tenant || !E.free(o) || o.doors.some((d) => d.b < 0) || p.links.some((l) => l.room === o.i)) { put(`${o.i}`, 'storage', m, none); continue; }
    put(`${o.i}`, 'office', m, { cost: c + (o.src.number || o.src.name ? 0.8 : 0), least: Math.max(isBack(o.kind) ? 4 : isBed(o.kind) ? 8 : 7, a * 0.72), thin: isBack(o.kind) ? 1.5 : 2.1, spare: isBack(o.kind) && !o.src.name && !o.src.number && a < 20 });
  }
  if (!halls) return null;
  const S = new Sheet({ ...p.floor, rooms, openings: [] }, F, String(E.L.kind), 0.25, n, [], 'arm', (_k, q) => terms.get(q.id)!);
  const got = S.connect({ from: (i) => S.rooms[i].way, to: (i) => S.rooms[i].r.id === `${r.i}`, far: 14, keep: (i) => { const o = p.rooms[+S.rooms[i].r.id]; return !!o && E.depth[o.i] === 1 && o.doors.some((d) => d.b >= 0 && hall(p.rooms[across(d, o.i)])); } });
  if (got < 0) return null;
  const into = S.rooms[got];
  if (into.made) return null;
  const to = Math.floor(+into.r.id), shape = new Map<number, Polygon | null>();
  const took: Polygon[] = [], rest: Polygon[] = [];
  for (const q of S.rooms) {
    if (q.way) continue;
    const k = q.r.id;
    if (k[0] === 'a') {
      const m = arms[+k.slice(1)];
      if (q.gone) took.push(m);
      else if (q.cut) { took.push(...split(m, [q.p]).outside); rest.push(q.p); } else rest.push(m);
      continue;
    }
    if (!q.cut && !q.gone) continue;
    const i = +k, was = E.of(i)!;
    if (q.gone) { took.push(was); shape.set(i, null); continue; }
    took.push(...split(was, [into.p]).inside);
    shape.set(i, q.p);
  }
  if (!took.length || sum(took) > 30) return null;
  const whole = one([E.of(to)!, ...took]);
  if (!whole) return null;
  shape.set(to, whole);
  return { shape, to, rest };
}

function absorb(E: Edits, r: PRoom) {
  const s = r.src;
  if (r.kind === 'apartment' || s.tenant || r.doors.some((d) => d.b < 0) || (isWet(r.kind) && r.reached && r.area > 8)) return;
  const ways = E.ways(r.i), through = ways.some((w) => E.depth[other(w, r.i)] > E.depth[r.i]);
  const cands = E.beside(r.poly, E.S, r.i).filter((o) => o.reached && (hall(o) ? o.kind === 'corridor' && !fixed(o) : E.free(o) && TRIM.has(o.kind) && !isWet(o.kind) && kin(r, o) && !(isBed(o.kind) && isBed(r.kind) && (s.number || through))))
    .map((o) => ({ o, len: shared(r.poly, E.of(o.i)!) })).filter((c) => c.len >= 1);
  const worth = (c: { o: PRoom; len: number }) => c.len + (through && hall(c.o) ? 20 : 0) + (c.o.kind === r.kind ? 3 : 0);
  for (const { o } of cands.sort((m, n) => worth(n) - worth(m)).slice(0, 3)) {
    const whole = one([E.of(o.i)!, r.poly]);
    if (!whole) continue;
    const S = E.fork();
    S.shape.set(r.i, null); S.shape.set(o.i, whole);
    if (E.commit(r, S)) return;
  }
}
