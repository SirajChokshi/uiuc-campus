
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { rayOf, recordSeats, seatedExit } from '../gen/exitseat.ts';
import { clamp, edgeDist, inPoly, inRect, polyArea, rArea, rectOf, segDist, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, isBackstage, type Door, type Exit, type PRoom, type Wall } from '../plan.ts';
import { along, breadth, carve, gap, join, off, seams } from './entryhall-shape.ts';

const WIDE = 2.4, FAR = 24;
const DEEP = 6.5;
const ROOMY = 4.6;
const WORKS = /\b(garage|parking|loading|service|deliver\w*|staff|employee|dock|maintenance|trash|refuse|bike|bicycle|utility|mechanical|storage|emergency|exit only|tunnel|bridge|patio|roof|pool|courtyard)\b/i;
const PLAIN = /^(storage|storage room|storeroom|store room)$/i;

const mm = (v: number) => Math.round(v * 1000) / 1000;
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const filler = (r: InteriorRoom, k: Kind) => k === 'storage' && !/stock/i.test(r.kind) && !r.tenant && !r.unit && !r.home && !r.verified && !r.number && !r.space && !r.furniture?.length && !r.use && (!r.name || PLAIN.test(r.name.trim()));
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.home && !r.src.tenant;
const core = (r: PRoom) => (r.kind === 'stairs' || r.kind === 'elevator') && !r.src.unit && !r.src.home;
const inward = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);

export function sideExit(P: Plan, e: Entrance): Exit | undefined {
  const tied = seatedExit(P, e);
  if (tied) return tied;
  const far = P.exits.every((q) => exitGap(q, e) > 15);
  const rank = (q: Exit) => {
    if (!far) return exitGap(q, e);
    const k = P.rooms[q.door.a].kind;
    return gap(e.at, P.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) ? 10 : 0);
  };
  return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}

const sideDoor = (e: Entrance, ents: Entrance[]) => !e.main && e !== (ents.find((q) => q.main) ?? ents[0]) && !e.kind && e.door !== 'overhead' && Number.isFinite(e.yaw) && !WORKS.test(e.name ?? '');

export function sideHalls(b: Building, L: InteriorLayout, ents: Entrance[], passages: () => Entrance[]) {
  if (ents.length < 2) return;
  const f = groundFloor(L), i = L.floors.indexOf(f);
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    const kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
    const stores = f.rooms.filter((r) => r.kind !== 'void' && filler(r, kind(r)));
    if (!stores.length) return;
    const kept = passages(), here = ents.filter((e) => Number.isFinite(e.yaw) && !kept.some((q) => gap(q.at, e.at) < 0.05) && entryFloor(L, ents, e, b.entrances) === f);
    const doors = here.filter((e) => sideDoor(e, ents) && stores.some((r) => off(r.polygon, e.at) < 6));
    if (!doors.length) return;
    const frame = frameFor(f, footprintOf(b));
    const owners = new Map(f.rooms.filter((r) => r.tenant && r.kind !== 'void').map((r) => [r.id, r.tenant!]));
    const plan = () => {
      const copy: InteriorFloor = { ...f }, M: InteriorLayout = { ...L, floors: L.floors.map((q) => (q === f ? copy : q)) };
      recordSeats(copy, { doors: here, kept, owners, kind: String(L.kind ?? ''), whole: true });
      return new Plan(M, i, b, frame, ents, false);
    };
    let P = plan();
    for (const e of doors) {
      const x = sideExit(P, e), r = x && P.rooms[x.door.a];
      if (!x || !r || x.land || !filler(r.src, r.kind) || !f.rooms.includes(r.src)) continue;
      if (here.some((o) => o !== e && sideExit(P, o) === x)) continue;
      const keep = { rooms: f.rooms, openings: f.openings };
      for (const way of ways(P, e, r).filter((w, j, l) => !l.slice(0, j).some((v) => v.goal === w.goal && gap(v.to, w.to) < 0.5 && v.rest.length === w.rest.length && gap(v.at, w.at) < 1)).slice(0, 5)) {
        let ok = false;
        try {
          const id = lay(L, f, P, r, x, e, way);
          if (id) {
            const Q = plan();
            ok = sound(P, Q, e, here, id, way.goal.src.id);
            if (ok) P = Q;
          }
        } catch { ok = false; }
        if (ok) break;
        Object.assign(f, keep);
      }
    }
  } catch (err) {
    Object.assign(f, was);
    console.warn(`[interiors] could not lay side halls in ${b.id}`, err);
  }
}

function sound(A: Plan, B: Plan, e: Entrance, ents: Entrance[], id: string, goal: string) {
  const x = sideExit(B, e), r = x && B.rooms[x.door.a];
  if (!x || !r || r.src.id !== id || !r.reached || !r.doors.some((d) => d.b >= 0 && B.rooms[across(d, r.i)].src.id === goal)) return false;
  if (gap(x.out.at, e.at) > 0.1 && !x.also?.some((q) => gap(q.at, e.at) < 0.1)) return false;
  const lost = (P: Plan) => P.rooms.reduce((s, q) => s + (q.reached ? 0 : q.area), 0);
  if (lost(B) > lost(A) + 2 || B.links.length < A.links.length) return false;
  for (const o of ents) {
    if (o === e) continue;
    const p = sideExit(A, o), q = sideExit(B, o);
    if (p && (!q || A.rooms[p.door.a].src.id !== B.rooms[q.door.a].src.id)) return false;
  }
  return true;
}

interface Way { roomy?: boolean; way: Polygon; rest: Polygon[]; grown?: Polygon; whole?: boolean; at: XZ; n: XZ; goal: PRoom; to: XZ; cost: number }
interface Box { s0: number; s1: number; t0: number; t1: number }

function ways(P: Plan, e: Entrance, r: PRoom): Way[] {
  const ray = rayOf(P.frame, e);
  let front: { w: Wall; t: number; c: number } | undefined;
  for (const w of r.walls) {
    if ((w.left < 0) === (w.right < 0) || w.len < 1.8) continue;
    const n = inward(w), face = n[0] * ray.n[0] + n[1] * ray.n[1];
    if (face < 0.8 || Math.max(Math.abs(n[0]), Math.abs(n[1])) < 0.995) continue;
    const g = segDist(ray.at[0], ray.at[1], w.a, w.b), t = clamp(g.t * w.len, 0.9, w.len - 0.9);
    if (g.d < 4 && g.d < (front?.c ?? Infinity)) front = { w, t, c: g.d };
  }
  if (!front) return [];
  const { w: fw, t: ft } = front;
  const served = r.doors.filter((d) => d.b >= 0).map((d) => P.rooms[across(d, r.i)]);
  const goal = served.find((g) => hall(g) || core(g));
  if (goal && served.filter((g) => !isBackstage(g.kind)).length >= 2 && breadth(r.poly) <= 3.6 && r.poly.length === 1 && r.area <= 160) {
    const n = inward(fw), at: XZ = [fw.a[0] + fw.dx * ft, fw.a[1] + fw.dz * ft];
    return [{ way: r.poly, rest: [], whole: true, at, n, goal, to: at, cost: 0 }, ...waysFrom(P, r, fw, ft, 0)];
  }
  const out = waysFrom(P, r, fw, ft, 0);
  if (out.length) return out;
  for (const d of [1.5, 2, 2.5, 3, 3.5, 4, 4.5]) for (const k of [1, -1]) {
    const t = ft + k * d;
    if (t >= 0.9 && t <= fw.len - 0.9) out.push(...waysFrom(P, r, fw, t, d));
  }
  return out.sort((a, b) => a.cost - b.cost);
}

function waysFrom(P: Plan, r: PRoom, fw: Wall, ft: number, slid: number): Way[] {
  const o: XZ = [fw.a[0] + fw.dx * ft, fw.a[1] + fw.dz * ft], n0 = inward(fw);
  const ax = Math.abs(n0[0]) > 0.5 ? 0 : 1, dir = Math.sign(n0[ax]), n: XZ = ax ? [0, dir] : [dir, 0];
  const pt = (s: number, t: number): XZ => (ax ? [o[0] + s, o[1] + dir * t] : [o[0] + dir * t, o[1] + s]);
  const S = (p: XZ) => p[1 - ax] - o[1 - ax], T = (p: XZ) => dir * (p[ax] - o[ax]);
  const inside = (s: number, t: number) => inPoly(r.poly, ...pt(s, t));
  if (!inside(0, 2) || !inside(0, 1.2)) return [];
  const filled = (q: Box) => {
    let hit = 0, all = 0;
    for (let s = q.s0 + 0.2; s < q.s1 - 0.1; s += 0.4) for (let t = q.t0 + 0.2; t < q.t1 - 0.1; t += 0.4) { all++; if (inside(s, t)) hit++; }
    return all > 0 && hit >= all * 0.97;
  };
  const corners = r.poly.flat(), cs = corners.map(S), ct = corners.map(T);
  const snap = (v: number, d: number, of: number[]) => {
    let best = v, bd = 1.3;
    for (const c of of) { const k = (c - v) * d; if (k > -0.02 && k < bd) { bd = k; best = c; } }
    return best;
  };
  const rect = (q: Box) => rectOf([pt(q.s0, q.t0), pt(q.s1, q.t1)]);
  const links = P.links.filter((l) => inPoly(r.poly, ...l.at)).map((l) => l.at);
  const otherExits = r.doors.filter((d) => d.kind === 'exit' && gap(d.at, o) > 6 + slid).map((d) => d.at);

  const goals = P.rooms.filter((g) => g !== r && g.reached && (hall(g) || (core(g) && P.links.some((l) => l.room === g.i))) && edgeDist(g.poly, o[0], o[1]) < FAR);
  const cands: { boxes: Box[]; goal: PRoom; to: XZ; cost: number; off?: number }[] = [];
  const h = WIDE / 2;
  for (const g of goals) for (const w of g.walls) {
    if ((w.left === g.i ? w.right : w.left) !== r.i || w.len < 1.6 || w.gap) continue;
    const m: XZ = w.left === r.i ? [-w.dz, w.dx] : [w.dz, -w.dx];
    if (Math.max(Math.abs(m[0]), Math.abs(m[1])) < 0.995) continue;
    const ms = Math.round(m[1 - ax]), mt = Math.round(dir * m[ax]);
    const had = g.doors.find((d) => d.wall === w && d.b >= 0);
    const on = (t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
    const spots: { to: XZ; pen: number }[] = [];
    if (had) spots.push({ to: had.at, pen: 0 });
    if (g.kind !== 'elevator' || !g.doors.length) {
      const pen = had || hall(g) ? 0 : g.doors.some((d) => d.b >= 0 && across(d, g.i) === r.i) ? 4 : 1;
      const near = clamp(segDist(o[0], o[1], w.a, w.b).t * w.len, Math.min(h, w.len / 2), w.len - Math.min(h, w.len / 2));
      for (const t of [w.len / 2, near]) if (!spots.some((q) => gap(q.to, on(t)) < 0.6)) spots.push({ to: on(t), pen });
    }
    for (const { to, pen } of spots) {
      const gs = S(to), gt = T(to), len = Math.abs(gs) + Math.abs(gt);
      if (len > FAR) continue;
      const G: Box = ms ? { s0: ms > 0 ? gs : gs - WIDE, s1: ms > 0 ? gs + WIDE : gs, t0: gt - h, t1: gt + h } : { s0: gs - h, s1: gs + h, t0: mt > 0 ? gt : gt - WIDE, t1: mt > 0 ? gt + WIDE : gt };
      if (G.t0 < 0) { G.t1 -= G.t0; G.t0 = 0; }
      const base = len * 0.6 + pen + slid * 2 + (hall(g) ? -3 : 0) + (mt < 0 ? -1 : 0);
      const offer = (boxes: Box[], extra = 0, off = 0) => {
        if (!boxes.every(filled)) return;
        const area = boxes.reduce((s, q) => s + (q.s1 - q.s0) * (q.t1 - q.t0), 0);
        cands.push({ boxes, goal: g, to, cost: base + extra + off * ms + area * 0.25 + (boxes.length - 1) * 3, off });
      };
      if (ms && core(g) && Math.abs(gs) < 2.2) {
        let run = 0;
        while (run < DEEP && inside(0, run + 0.25)) run += 0.25;
        if (run < DEEP && run >= 4) {
          const far = gs + ms * ROOMY, q: Box = { s0: Math.min(gs, far), s1: Math.max(gs, far), t0: 0, t1: run };
          const off = gs + ms * 2.6, t = ft + off * (ax ? fw.dx : fw.dz);
          if (off * ms > 0.2 && off * ms < 2.4 && t >= 1 && t <= fw.len - 1) offer([q], -14, off);
        }
      }
      for (const shift of [0, -0.4, 0.4]) {
        const s0 = shift - h, s1 = shift + h, D: Box = { s0, s1, t0: 0, t1: Math.max(WIDE, G.t1) };
        const all: Box = { s0: Math.min(s0, G.s0), s1: Math.max(s1, G.s1), t0: 0, t1: Math.max(WIDE, G.t1) };
        const ex = Math.abs(shift) * 4;
        offer([all], ex);
        if (all.t1 < DEEP) {
          offer([{ ...all, t1: DEEP }], ex - 4);
          const end = Math.max(...g.poly[0].map(T));
          if (ms && end > all.t1 + 0.5 && end < DEEP) offer([{ ...all, t1: end }], ex - 4);
        }
        offer([D, { s0: Math.min(s0, G.s0), s1: Math.max(s1, G.s1), t0: G.t0, t1: G.t1 }], ex);
        if (G.t0 > 0.5) offer([{ s0: all.s0, s1: all.s1, t0: 0, t1: WIDE }, { s0: G.s0, s1: G.s1, t0: 0, t1: G.t1 }], ex + 2);
        if (mt > 0) for (const t of [gt, gt + 1.5]) {
          if (t < 0.5) continue;
          offer([{ s0, s1, t0: 0, t1: t + WIDE }, { s0: all.s0, s1: all.s1, t0: t, t1: t + WIDE }], ex + 1);
        }
      }
    }
  }
  cands.sort((a, b) => a.cost - b.cost);

  const out: Way[] = [], seed = pt(0, 0.8), seen = new Set<string>();
  const keep = (q: Polygon) => polyArea(q) >= 8 && breadth(q) >= 1.8;
  for (const c of cands.slice(0, 40)) {
    if (out.length >= 8) break;
    const boxes = c.boxes.map((q) => ({ s0: snap(q.s0, -1, cs), s1: snap(q.s1, 1, cs), t0: q.t0 <= 0 ? -0.6 : snap(q.t0, -1, ct), t1: snap(q.t1, 1, ct) }));
    const key = c.goal.i + boxes.map((q) => [q.s0, q.s1, q.t0, q.t1].map((v) => v.toFixed(1)).join()).join('|');
    const u = c.off ?? 0;
    if (seen.has(key)) continue;
    seen.add(key);
    const rects: Rect[] = boxes.map(rect);
    if (links.some((l) => rects.some((q) => inRect(q, l[0], l[1], 1.5)))) continue;
    const cut = carve(r.poly, rects, seed, keep);
    if (!cut || cut.rest.length > 2 || cut.way.length > 1) continue;
    if (links.some((l) => off(cut.way, l) < 1.5) || otherExits.some((l) => off(cut.way, l) < 1.2)) continue;
    if (edgeDist(cut.way, c.to[0], c.to[1]) > 0.3 || (seams(cut.way, c.goal.poly)[0]?.len ?? 0) < 1.5) continue;
    if (![0.6, 1.4, 2].every((t) => [-0.4, 0.4].every((s) => inPoly(cut.way, ...pt(u + s, t))))) continue;
    const area = polyArea(cut.way);
    if (area > 110) continue;
    let grown: Polygon | undefined, waste = 0;
    for (const q of cut.strips) {
      const g = c.goal, host = grown ?? g.poly, j = g.kind === 'stairs' && !g.src.verified && !g.src.space && host.length === 1 && q.length === 1 ? join(host[0], q[0]) : null;
      if (j && polyArea(j) > rArea(rectOf(j[0])) * 0.95 && polyArea(j) < g.area * 1.6) grown = j; else waste += polyArea(q);
    }
    if (waste > 12) continue;
    let deep = 0;
    while (deep < DEEP && inPoly(cut.way, ...pt(u, deep + 0.25))) deep += 0.25;
    const cost = c.cost + cut.folded * 0.8 + waste * 1.5 + (DEEP - deep) * 0.8 + Math.max(0, cut.rest.length - 1) * 6 + Math.max(0, cut.way[0].length - 6) * 1.5 + (rArea(rectOf(cut.way[0])) - area) * 0.1;
    out.push({ roomy: !!u, way: cut.way, rest: cut.rest, grown, at: u ? pt(u, 0) : o, n, goal: c.goal, to: c.to, cost });
  }
  return out.sort((a, b) => a.cost - b.cost);
}

function lay(L: InteriorLayout, f: InteriorFloor, P: Plan, r: PRoom, x: Exit, e: Entrance, W: Way): string | null {
  const F = P.frame, src = r.src;
  const world = (p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };
  const loc = (p: XZ) => F.toLocal(p[0], p[1]), poly = (p: Polygon) => p.map((g) => g.map(world));
  const yaw = (v: XZ) => mm(yawFromDir(v[0], v[1]) + F.angle);
  const ids = new Set(f.rooms.map((q) => q.id));
  const fresh = (k: string) => { let id = k; for (let j = 2; ids.has(id); j++) id = `${k}-${j}`; ids.add(id); return id; };
  const halls0 = [f, ...L.floors.filter((q) => q !== f)].flatMap((q) => q.rooms.filter((k) => k.finish && !k.tenant && !k.unit && k.kind !== 'void' && isCirculation(normKind(k.kind, L.kind))));
  const like = halls0.find((k) => normKind(k.kind, L.kind) === 'corridor') ?? halls0[0];
  if (W.whole) {
    const finish = like?.finish ?? (L.finishes?.corridor ? 'corridor' : undefined);
    f.rooms = f.rooms.map((q) => (q === src ? { id: src.id, kind: 'corridor', polygon: src.polygon, ...(finish ? { finish } : {}) } : q));
    f.openings = [...f.openings.filter((op) => op.kind !== 'exit' || (gap(loc(op.at), x.door.at) > 1.5 && gap(loc(op.at), W.at) > 2)), { at: world(W.at), yaw: yaw(W.n), width: 1.6, kind: 'exit' }];
    return src.id;
  }
  const id = fresh(`${f.level}-side`);
  const parts = [{ id, poly: W.way }, ...W.rest.map((q, j) => ({ id: j ? fresh(`${src.id}b`) : src.id, poly: q }))];
  const holder = (p: XZ) => parts.reduce((m, q) => (off(q.poly, p) < off(m.poly, p) ? q : m));

  const way: InteriorRoom = { id, kind: 'corridor', name: core(W.goal) ? 'Stair hall' : 'Side entrance', polygon: poly(W.way) };
  if (W.goal.kind === 'elevator') way.name = 'Elevator hall';
  if (like?.finish) way.finish = like.finish; else if (L.finishes?.corridor) way.finish = 'corridor';
  if (core(W.goal) && polyArea(W.way) >= 18 && breadth(W.way) >= 3.4) { way.kind = 'vestibule'; way.furnishings = [{ item: 'bench' }, { item: 'planter' }]; }
  const rooms = f.rooms.filter((q) => q !== src).map((q) => (W.grown && q === W.goal.src ? { ...q, polygon: poly(W.grown) } : q));
  for (const q of parts.slice(1)) rooms.push({ ...src, id: q.id, polygon: poly(q.poly) });
  rooms.push(way);

  const byId = new Map(P.rooms.map((q) => [q.src.id, q]));
  const ops: InteriorOpening[] = [];
  const door = (a: string, b: string, at: XZ, n: XZ, width = 1.2, kind: 'door' | 'open' = 'door') => ops.push({ at: world(at), yaw: yaw(n), width: mm(width), kind, between: [a, b] });
  const joined = (a: string, b: string) => ops.some((o) => o.between?.includes(a) && o.between.includes(b));
  const meet = (q: Polygon, other: Polygon, want: XZ, kind: 'door' | 'open' = 'door') => {
    const s = seams(q, other).filter((k) => k.len >= 1.4).sort((m, n) => segDist(want[0], want[1], m.a, m.b).d - segDist(want[0], want[1], n.a, n.b).d)[0];
    return s ? { s, at: along(s, want, 0.8), w: kind === 'open' ? Math.min(s.len, 4) : 1.2 } : null;
  };

  const g = meet(W.way, W.goal.poly, W.to, hall(W.goal) ? 'open' : 'door');
  if (!g) return null;
  if (hall(W.goal)) door(id, W.goal.src.id, along(g.s), g.s.n, g.w, 'open'); else door(id, W.goal.src.id, g.at, g.s.n);

  const near = (p: XZ) => edgeDist(r.poly, p[0], p[1]) < 0.6;
  const lost: PRoom[] = [];
  for (const op of f.openings ?? []) {
    const p = loc(op.at);
    if (op.kind === 'exit') {
      const mine = gap(p, x.door.at) < 1.5 || (near(p) && gap(op.at, e.at) < 12 && !P.exits.some((q) => q !== x && gap(q.door.at, p) < 1.5));
      if (!mine && gap(p, W.at) > 2) ops.push(op);
      continue;
    }
    if (op.kind === 'window') { if (gap(p, W.at) > 1.6) ops.push(op); continue; }
    let other: PRoom | undefined;
    if (op.between?.length === 2) {
      if (!op.between.includes(src.id)) {
        ops.push(op); continue;
      }
      other = byId.get(op.between.find((k) => k !== src.id)!);
    } else if (near(p)) other = P.rooms.find((q) => q !== r && edgeDist(q.poly, p[0], p[1]) < 0.6);
    if (!other) { if (!op.between?.includes(src.id)) ops.push(op); continue; }
    if (other === W.goal && (holder(p).id === id || core(other))) continue;
    const to = holder(p), kind = op.kind === 'open' && to.id !== id ? 'open' : 'door';
    const m = meet(to.poly, other.poly, p, kind);
    if (m && gap(m.at, p) < 1.5 && !(to.id === id && !hall(other) && !core(other) && m.s.len < 2.2)) { if (!joined(to.id, other.src.id)) door(to.id, other.src.id, m.at, m.s.n, kind === 'open' ? Math.min(m.w, Number(op.width) || 2) : clamp(Number(op.width) || 1.2, 1.2, 2), kind); }
    else lost.push(other);
  }
  for (const d of r.doors) {
    if (d.b < 0) continue;
    const other = P.rooms[across(d, r.i)];
    if (other === W.goal || parts.some((q) => joined(q.id, other.src.id)) || lost.includes(other)) continue;
    lost.push(other);
  }
  for (const other of lost) {
    if (other === W.goal || parts.some((q) => joined(q.id, other.src.id))) continue;
    const order = hall(other) || core(other) ? parts : [...parts.slice(1), parts[0]];
    for (const q of order) {
      const m = meet(q.poly, other.poly, W.at);
      if (m && q.id === id && m.s.len < 2.2 && !hall(other) && !core(other) && parts.length > 1) continue;
      if (m) { door(q.id, other.src.id, along(m.s), m.s.n); break; }
    }
  }
  for (const q of parts.slice(1)) {
    if (W.roomy) {
      const m = meet(W.way, q.poly, W.at);
      if (m) { door(id, q.id, along(m.s, W.at, 1.1), m.s.n); continue; }
    }
    let best: { at: XZ; n: XZ; c: number } | undefined;
    for (const s of seams(W.way, q.poly)) {
      if (s.len < 1.5) continue;
      const ahead = s.n[0] * W.n[0] + s.n[1] * W.n[1] > 0.7;
      for (const k of [0.5, 0.3, 0.7]) {
        const at = along(s, [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k], 0.9);
        const clear = Math.min(4, gap(at, W.at) - 1, ...ops.filter((o) => o.between?.includes(id)).map((o) => gap(at, loc(o.at))));
        const c = (ahead ? 3 : 0) - clear + Math.abs(k - 0.5);
        if (c < (best?.c ?? Infinity)) best = { at, n: s.n, c };
      }
    }
    if (best) door(id, q.id, best.at, best.n);
    else if (!ops.some((o) => o.between?.includes(q.id))) return null;
  }
  ops.push({ at: world(W.at), yaw: yaw(W.n), width: 1.6, kind: 'exit' });
  f.rooms = rooms; f.openings = ops;
  return id;
}
