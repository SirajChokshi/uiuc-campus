
import type { Building, Business, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { fixed } from '../climb/clear-b-doors.ts';
import { namedFor } from '../climb/lobbymix-who.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { clamp, inPoly, inRect, polyArea, rArea, rCenter, rPoly, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import type { Door, Exit, PRoom, Plan } from '../plan.ts';
import { innerOf, split } from './foyers-geom.ts';
import { doorway, one, sum } from './rooms-arms-shape.ts';

const SALES = new Set<Kind>(['shop', 'cafe', 'restaurant', 'dining', 'bar', 'salon']);
const SMALL = new Set<Kind>(['restroom', 'bathroom', 'storage']);
const GENERIC = /^(rest ?rooms?|bathrooms?|toilets?|washrooms?|storage|store ?room|stock ?room|closet)$/i;
const LEFT = /warehouse|industrial|parking|garage|museum|stadium|arena|academic|library|hospital|church|worship/;

const done = new WeakSet<InteriorFloor>();
const tucked = new WeakMap<InteriorFloor, number>();
export const tuckedOn = (f: InteriorFloor) => tucked.get(f) ?? 0;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const wet = (k: Kind) => k === 'restroom' || k === 'bathroom';
const pliable = (r: PRoom) => !fixed(r) && !r.src.verified && !r.src.unit && !r.src.number && r.poly.length === 1 && !r.look?.columns && !r.look?.bays
  && (!r.src.space || !!r.src.spaceOf || !!r.src.space.shared || !!r.src.space.derived);

const kin = (a: string | undefined, b: string, tenants: Business[]) => !!a && (a === b || (!!namedFor(a, tenants) && namedFor(a, tenants) === namedFor(b, tenants)));

type Pick = (p: Plan, e: Entrance) => Exit | undefined;

export function tuckBackRooms(p: Plan, L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[] | undefined, pick: Pick, build: () => Plan): Plan {
  const f = p.floor;
  if (done.has(f)) return p;
  done.add(f);
  if (!tenants?.length || L.provenance?.status !== 'inferred' || f.basement || fitSkips(b.id) || LEFT.test(p.host) || (f as { curated?: unknown }).curated || p.root < 0) return p;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    const known = new Set(f.rooms), busy = new Set<number>();
    let todo: Move[] = [];
    for (const x of p.exits) {
      const h = p.rooms[x.door.a];
      if (!SALES.has(h.kind) || !h.src.tenant || busy.has(h.i) || !isWayIn(x.out) || h.area < 40 || h.area > 400) continue;
      for (const d of h.doors) {
        if (d.b < 0) continue;
        const r = p.rooms[across(d, h.i)];
        if (!SMALL.has(r.kind) || r.doors.length !== 1 || d.gap || r.area > 24 || r.area > h.area * 0.2) continue;
        if (!known.has(r.src) || !known.has(h.src) || !pliable(r) || !pliable(h) || p.links.some((l) => l.room === r.i || l.room === h.i)) continue;
        if ((r.src.name && !GENERIC.test(r.src.name.trim())) || (r.src.use && !GENERIC.test(r.src.use.trim()))) continue;
        if (r.src.tenant && !kin(r.src.tenant, h.src.tenant, tenants)) continue;
        const m = move(p, h, r, d, x, (q) => kin(q.src.tenant, h.src.tenant!, tenants));
        if (m) { todo.push(m); busy.add(h.i); break; }
      }
    }
    for (let round = 0; round < 2 && todo.length; round++) {
      const swap = new Map(todo.flatMap((m) => [...m.rooms]));
      f.rooms = was.rooms.flatMap((r) => { const o = swap.get(r); return o === undefined ? [r] : o ? [o] : []; });
      f.openings = todo.reduce((l, m) => m.doors(l), was.openings ?? []);
      const q = build(), by = new Map(q.rooms.map((r) => [r.src.id, r]));
      const into = (P: Plan, e: Entrance) => { const x = pick(P, e); return x && P.rooms[x.door.a].src.id; };
      const same = q.exits.length === p.exits.length && q.links.length === p.links.length
        && p.exits.every((x) => q.exits.some((o) => gap(o.door.at, x.door.at) < 0.5 && q.rooms[o.door.a].src.id === p.rooms[x.door.a].src.id))
        && ents.every((e) => into(p, e) === into(q, e));
      if (!same) break;
      const gone = new Set(todo.flatMap((m) => (m.kept ? [] : [m.r.src.id])));
      if (p.rooms.some((r) => r.reached && !gone.has(r.src.id) && !by.get(r.src.id)?.reached)) break;
      const ok = todo.filter((m) => {
        const h = by.get(m.h.src.id)!, r = by.get(m.r.src.id);
        const to = (R: PRoom, P: Plan) => new Set(R.doors.filter((d) => d.b >= 0).map((d) => P.rooms[across(d, R.i)].src.id));
        const now = to(h, q);
        return [...to(m.h, p)].every((i) => i === m.r.src.id || now.has(i)) && (!m.kept || (!!r && r.doors.length === 1 && now.has(m.r.src.id)));
      });
      if (ok.length === todo.length) { tucked.set(f, ok.length); return q; }
      todo = ok;
    }
  } catch (err) { console.warn(`[interiors] could not move back rooms in ${b.id}`, err); }
  Object.assign(f, was);
  return p;
}

interface Move { h: PRoom; r: PRoom; kept: boolean; rooms: Map<InteriorRoom, InteriorRoom | null>; doors: (l: InteriorOpening[]) => InteriorOpening[] }

function move(p: Plan, h: PRoom, r: PRoom, d: Door, x: Exit, mine: (q: PRoom) => boolean): Move | null {
  const n = x.door.n, ax: number = Math.abs(n[0]) > 0.97 ? 0 : Math.abs(n[1]) > 0.97 ? 1 : -1;
  if (ax < 0) return null;
  const sg = Math.sign(n[ax]), bx = 1 - ax, o = x.door.at;
  const deep = (q: XZ) => sg * (q[ax] - o[ax]), side = (q: XZ) => q[bx] - o[bx];
  const pt = (s: number, t: number): XZ => { const q: XZ = [0, 0]; q[ax] = o[ax] + sg * t; q[bx] = o[bx] + s; return q; };
  const span = (b: Rect) => { const A: XZ = [b.x0, b.z0], B: XZ = [b.x1, b.z1]; return { s0: side(A), s1: side(B), t0: Math.min(deep(A), deep(B)), t1: Math.max(deep(A), deep(B)) }; };
  const box = (s0: number, s1: number, t0: number, t1: number) => rectOf([pt(s0, t0), pt(s1, t1)]);

  const R = span(r.box), H = span(h.box), off = R.s0 > 0 ? R.s0 : R.s1 < 0 ? -R.s1 : 0;
  if (Math.abs(R.t0) > 1 || off > 6.5 || R.t1 > (H.t1 - H.t0) * 0.5) return null;
  if (!r.walls.some((w) => (w.left < 0 || w.right < 0) && w.len > 1 && Math.abs(deep(w.a) - R.t0) < 0.3 && Math.abs(deep(w.b) - R.t0) < 0.3)) return null;
  if (p.exits.some((e) => e !== x && e.door.a === h.i && isWayIn(e.out) && deep(e.door.at) > 2)) return null;

  const whole = one([h.poly, r.poly]);
  if (!whole || whole.length > 1) return null;
  const F = p.frame, W = (q: XZ) => F.toWorld(q[0], q[1]);
  const others = h.doors.filter((q) => q !== d);
  const write = (shape: Polygon, cell: Polygon | null, at?: { at: XZ; n: XZ }): Move => {
    const ids = [h.src.id, r.src.id];
    const rec = (q: InteriorOpening, e: Door) => !!q?.at && q.kind !== 'exit' && q.kind !== 'window'
      && (q.between?.length === 2 ? q.between.includes(h.src.id) && q.between.includes(p.rooms[across(e, h.i)].src.id) : gap(F.toLocal(q.at[0], q.at[1]), e.at) < 1.5);
    const door = (q: XZ, m: XZ, w: number, kind: InteriorOpening['kind'], between: string[]): InteriorOpening => ({ at: W(q), yaw: yawFromDir(m[0], m[1]) + F.angle, width: w, kind, between });
    return {
      h, r, kept: !!cell,
      rooms: new Map<InteriorRoom, InteriorRoom | null>([[h.src, { ...h.src, polygon: F.polyToWorld(shape) }], [r.src, cell && { ...r.src, polygon: F.polyToWorld(cell) }]]),
      doors: (l) => {
        const out = l.filter((q) => !q?.between?.includes(r.src.id) && !rec(q, d));
        for (const e of others) if (e.b >= 0 && !out.some((q) => rec(q, e))) out.push(door(e.at, e.n, e.w, e.kind, [p.rooms[e.a].src.id, p.rooms[e.b].src.id]));
        if (at) out.push(door(at.at, at.n, 1.2, 'door', ids));
        return out;
      },
    };
  };

  const spare = !wet(r.kind) && p.rooms.some((q) => q !== r && q.kind === 'storage' && q.reached && deep(rCenter(q.box)) > R.t1
    && (others.some((e) => e.b >= 0 && across(e, h.i) === q.i) || mine(q)));
  if (spare) return write(whole, null);

  const I = span(innerOf(whole, 4000));
  const snap = (v: number, of: number[]) => of.filter((c) => Math.abs(c - v) < 0.45).sort((m, n) => Math.abs(m - v) - Math.abs(n - v))[0] ?? v;
  const S = whole[0].map(side), T = whole[0].map(deep);
  I.s0 = snap(I.s0, S); I.s1 = snap(I.s1, S); I.t1 = snap(I.t1, T);
  const want = clamp(r.area, 6, wet(r.kind) ? 12 : 16);
  const sizes: [number, number][] = [];
  for (const t of [2.6, 3, 3.5]) sizes.push([clamp(want / t, 2.2, 4.5), t]);
  let best: { shape: Polygon; cell: Polygon; at: { at: XZ; n: XZ }; v: number } | null = null;
  for (const [w, t] of sizes) for (const end of [0, 1]) {
    if (I.s1 - I.s0 - w < 3.5 || I.t1 - t < 5) continue;
    const s0 = end ? I.s1 - w : I.s0, cut = box(s0, s0 + w, I.t1 - t, I.t1);
    if (others.some((e) => inRect(cut, e.at[0], e.at[1], e.w / 2 + 0.6))) continue;
    if (p.exits.some((e) => inRect(cut, e.spot[0], e.spot[1], 1.2) || (e.land && inRect(cut, e.land[0], e.land[1], 1.2)))) continue;
    const out = end ? s0 + w + 0.3 : s0 - 0.3, mid = s0 + w / 2;
    if (inPoly(whole, ...pt(out, I.t1 - t / 2)) || inPoly(whole, ...pt(mid, I.t1 + 0.3))) continue;
    const { inside, outside } = split(whole, [rPoly(cut)]);
    if (!inside.length || !outside.length || sum(inside.slice(1)) + sum(outside.slice(1)) > 0.2 || Math.abs(polyArea(inside[0]) - rArea(cut)) > 0.3) continue;
    const cell = inside[0], shape = outside[0];
    if (shape.length > 1) continue;
    const face = pt(mid, I.t1 - t), e = doorway(cell, shape, face, 1.8, 1.3, 1.6);
    if (!e || Math.abs(deep(e.at) - (I.t1 - t)) > 0.2) continue;
    const left = innerOf(shape, 2500);
    if (Math.min(rw(left), rd(left)) < 4) continue;
    const v = I.t1 - Math.abs(w * t - want) * 0.3 - Math.abs(w - t) * 0.5 + ((R.s0 + R.s1 > 0) === !!end ? 0.5 : 0);
    if (!best || v > best.v) best = { shape, cell, at: e, v };
  }
  return best && write(best.shape, best.cell, best.at);
}
