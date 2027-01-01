
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { Grid, cleanPoly, edgeDist, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import type { Door, Plan, Wall } from '../plan.ts';
import { shutBeside } from '../climb/beside-plan.ts';

const C = 0.25, WIDE = 1.6, DOOR = 1.5, FAR = 24;

const SHARED = new Set<Kind>(['mailroom', 'laundry', 'fitness', 'gym', 'lounge', 'library', 'game_room', 'dining', 'dining_room', 'restroom', 'meeting', 'classroom', 'lecture', 'computer_lab', 'gallery', 'music', 'ballroom']);
const CROSS: Partial<Record<Kind, number>> = { storage: 1, mechanical: 1.2, apartment: 1.6, dorm: 2, bedroom: 2 };

const allowed = new WeakSet<InteriorLayout>(), done = new WeakSet<InteriorFloor>();
export function allowShared(L: InteriorLayout, skip: boolean) {
  if (!skip && !fitSkips(L.buildingId) && L.provenance?.status !== 'fixture' && !/^(house|parking|garage|stadium|warehouse|industrial)$/.test(String(L.kind))) allowed.add(L);
}
export function openShared(L: InteriorLayout, i: number, F: Frame2) {
  const f = L.floors[i];
  if (!allowed.has(L) || done.has(f)) return;
  done.add(f);
  const was = { rooms: f.rooms, openings: f.openings };
  try { rework(L, i, F); } catch (err) { Object.assign(f, was); console.warn(`[interiors] could not open shared rooms in ${L.buildingId}`, err); }
}

const fixed = (r: InteriorRoom) => !!(r.unit || r.home || r.tenant || r.furniture?.length || r.verified || (r.space && !r.spaceOf && !r.space.shared));
const linksOn = (L: InteriorLayout, i: number) => [...(L.floors[i + 1] ? L.floors[i].links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at);
const kept = (r: InteriorRoom) => /private|en.?suite|staff|suite|resident director|manager/i.test(`${r.name ?? ''} ${r.use ?? ''}`);

interface Rm { r: InteriorRoom; p: Polygon; box: Rect; k: Kind; a: number; way: boolean; want: boolean; cost: number; cut: boolean; gone?: Rm }

function breadth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) * 0.98) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.25, Math.sqrt(rArea(box) / 3000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}
const tidy = (l: Polygon[] = []) => l.map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((m, n) => polyArea(n) - polyArea(m));
const sum = (l: Polygon[]) => l.reduce((s, q) => s + polyArea(q), 0);
function minus(p: Polygon, rs: Rect[]) {
  const P = new Partition(p, rs.flatMap((r) => [r.x0, r.x1]), rs.flatMap((r) => [r.z0, r.z1]));
  const m = P.merge(P.pieces.map((c) => (rs.some((r) => inRect(r, c.cx, c.cz)) ? 1 : 0)));
  return { out: tidy(m.get(0)), lost: sum(m.get(1) ?? []) };
}
function union(list: Polygon[]): Polygon | null {
  const xs: number[] = [], zs: number[] = [];
  for (const p of list) for (const ring of p) for (let n = 0; n < ring.length; n++) {
    const a = ring[n], b = ring[(n + 1) % ring.length];
    if (Math.abs(a[0] - b[0]) > 0.03 && Math.abs(a[1] - b[1]) > 0.03) return null;
    xs.push(a[0]); zs.push(a[1]);
  }
  const boxes = list.map((p) => rectOf(p[0])), P = new Partition(rPoly(rectOf(list.flatMap((p) => p[0]))), xs, zs);
  if (P.pieces.length > 5000) return null;
  const m = P.merge(P.pieces.map((c) => (list.some((p, n) => inRect(boxes[n], c.cx, c.cz) && inPoly(p, c.cx, c.cz)) ? 1 : 0))).get(1) ?? [];
  return m.length === 1 ? cleanPoly(m[0], 0.02) : null;
}

function rework(L: InteriorLayout, i: number, F: Frame2) {
  const f = L.floors[i], host = String(L.kind ?? '');
  const kinds = f.rooms.map((r) => (r?.polygon && r.kind !== 'void' ? normKind(r.kind, host) : null));
  if (!kinds.some((k) => k && CROSS[k]) || !kinds.some((k) => k && isCirculation(k))) return;
  const rooms: Rm[] = [];
  f.rooms.forEach((r, n) => {
    const k = kinds[n], c = k && cleanPoly(r.polygon, 0.01);
    if (!k || !c) return;
    const p = F.polyToLocal(c), a = polyArea(p), way = isCirculation(k) && !r.unit;
    const want = !r.unit && !r.home && a >= 6 && (way || (SHARED.has(k) && !kept(r) && (k !== 'restroom' || a >= 8)));
    rooms.push({ r, p, box: rectOf(p[0]), k, a, way, want, cost: fixed(r) ? 0 : CROSS[k] ?? 0, cut: false });
  });
  if (!rooms.some((q) => q.want)) return;
  const all = rectOf(rooms.flatMap((q) => q.p[0]));
  if (rArea(all) > 40000) return;
  const g = new Grid(all, C, 4), W = g.w, lab = new Int32Array(g.n).fill(-1), nb = [1, -1, W, -W];
  rooms.map((_, n) => n).sort((m, n) => rooms[n].a - rooms[m].a).forEach((n) => g.fill(rooms[n].p, (k) => (lab[k] = n)));
  for (let k = W; k < g.n - W; k++) if (lab[k] < 0) { if (lab[k - 1] >= 0 && lab[k + 1] >= 0) lab[k] = lab[k - 1]; else if (lab[k - W] >= 0 && lab[k + W] >= 0) lab[k] = lab[k - W]; }
  const links = linksOn(L, i).map((l) => F.toLocal(l.at[0], l.at[1]));
  const exits = (f.openings ?? []).filter((o) => o?.kind === 'exit' && o.at).map((o) => F.toLocal(o.at[0], o.at[1]));
  const MAX = rooms.length + 40, live = new Uint8Array(MAX), served = new Uint8Array(MAX), open = new Uint8Array(MAX);
  let adj: [number, number][][] = [];

  const survey = () => {
    const m = new Map<number, number>(), bump = (a: number, b: number) => { const key = a < b ? a * 4096 + b : b * 4096 + a; m.set(key, (m.get(key) ?? 0) + C); };
    for (let k = 0; k < g.n - W; k++) {
      const a = lab[k]; if (a < 0) continue;
      if (lab[k + 1] >= 0 && lab[k + 1] !== a) bump(a, lab[k + 1]);
      if (lab[k + W] >= 0 && lab[k + W] !== a) bump(a, lab[k + W]);
    }
    adj = rooms.map(() => []);
    for (const [key, len] of m) { const a = Math.floor(key / 4096), b = key % 4096; adj[a].push([b, len]); adj[b].push([a, len]); }
    live.fill(0); served.fill(0); open.fill(0);
    const nets: { list: number[]; a: number; entry: boolean }[] = [], seen = new Set<number>();
    rooms.forEach((r, n) => {
      if (!r.way || r.gone || seen.has(n)) return;
      const list = [n]; seen.add(n);
      let a = 0, entry = false;
      for (const u of list) {
        a += rooms[u].a;
        if (exits.some((e) => edgeDist(rooms[u].p, e[0], e[1]) < 1.5) || links.some((l) => inPoly(rooms[u].p, l[0], l[1]))) entry = true;
        for (const [v, len] of adj[u]) if (rooms[v].way && len >= 1.2 && !seen.has(v)) { seen.add(v); list.push(v); }
      }
      nets.push({ list, a, entry });
    });
    nets.sort((x, y) => y.a - x.a);
    nets.forEach((net, n) => { if (n === 0 || net.entry || net.a >= nets[0].a * 0.5) for (const u of net.list) live[u] = 1; });
    const q = rooms.map((_, n) => n).filter((n) => live[n]);
    for (const u of q) { open[u] = 1; served[u] = 1; }
    for (const u of q) for (const [v, len] of adj[u]) {
      if (len < DOOR || served[v]) continue;
      served[v] = 1;
      const o = rooms[v];
      if (!CROSS[o.k] && !o.way && !o.r.tenant && !o.r.unit && (o.k === 'lounge' || o.k === 'living' || o.k === 'open_office' || o.k === 'dining' || o.k === 'ballroom' || o.k === 'garage')) { open[v] = 1; q.push(v); }
    }
  };
  const wanting = () => rooms.map((_, n) => n).filter((n) => rooms[n].want && !rooms[n].gone && !served[n] && adj[n].some(([v, len]) => rooms[v].cost && len >= DOOR));
  survey();
  if (!wanting().length) return;

  type Edge = { ax: 0 | 1; v: number; u0: number; u1: number };
  const memo = new WeakMap<Polygon, Edge[]>();
  const edges = (q: Rm) => {
    const known = memo.get(q.p);
    if (known) return known;
    const out: Edge[] = [], ring = q.p[0];
    memo.set(q.p, out);
    for (let e = 0; e < ring.length; e++) {
      const a = ring[e], b = ring[(e + 1) % ring.length];
      for (const ax of [0, 1] as const) if (Math.abs(a[1 - ax] - b[1 - ax]) < 0.04 && Math.abs(a[ax] - b[ax]) > 0.3) out.push({ ax, v: a[1 - ax], u0: Math.min(a[ax], b[ax]), u1: Math.max(a[ax], b[ax]) });
    }
    return out;
  };
  const cellAt = (ax: number, u: number, w: number) => lab[g.idx(ax ? w : u, ax ? u : w)] ?? -1;
  const rect = (ax: number, u0: number, u1: number, w0: number, w1: number): Rect => (ax ? { x0: Math.min(w0, w1), x1: Math.max(w0, w1), z0: Math.min(u0, u1), z1: Math.max(u0, u1) } : { x0: Math.min(u0, u1), x1: Math.max(u0, u1), z0: Math.min(w0, w1), z1: Math.max(w0, w1) });
  const lineOf = (n: number, ax: number, w: number, u: number) => edges(rooms[n]).filter((e) => e.ax === ax && e.u0 < u + 0.4 && e.u1 > u - 0.4 && Math.abs(e.v - w) < 0.45).sort((m, o) => Math.abs(m.v - w) - Math.abs(o.v - w))[0];

  const probe = (ax: number, u0: number, w: number, sg: number, far: number, stops?: number[]) => {
    let cost = 0;
    for (let d = 0.125; d <= far; d += C) {
      const A = cellAt(ax, u0 + 0.3, w + sg * d), B = cellAt(ax, u0 + WIDE - 0.3, w + sg * d);
      if (A < 0 || B < 0) return null;
      if (live[A] || live[B]) {
        if (A !== B) return null;
        const line = lineOf(A, ax, w + sg * d, u0 + WIDE / 2);
        return line && line.u0 < u0 + 0.3 && line.u1 > u0 + WIDE - 0.3 ? { to: A, end: line.v, cost } : null;
      }
      if (!rooms[A].cost || !rooms[B].cost) return null;
      const out = cellAt(ax, u0 - 0.4, w + sg * d), out2 = cellAt(ax, u0 + WIDE + 0.4, w + sg * d);
      cost += C * (rooms[A].cost + (out === A && out2 === B ? 1 : 0));
      stops?.push(cost);
    }
    return null;
  };

  const touches = (p: Polygon, rs: Rect[]) => {
    const mine = new Set<number>();
    g.fill(p, (k) => mine.add(k));
    let t = 0;
    for (const k of mine) for (const o of nb) { const m = k + o; if (!mine.has(m) && ((lab[m] >= 0 && live[lab[m]]) || rs.some((r) => inRect(r, g.cx(m), g.cz(m))))) t++; }
    return t * C >= DOOR;
  };
  const carve = (rs: Rect[], link: boolean) => {
    if (links.some((l) => rs.some((r) => inRect(r, l[0], l[1], 0.5)))) return null;
    const edits: [number, Polygon | null][] = [], scraps: Polygon[] = [];
    let cover = 0;
    for (let n = 0; n < rooms.length; n++) {
      const o = rooms[n], hit = rs.filter((r) => overlaps(o.box, r));
      if (o.gone || !hit.length) continue;
      const { out, lost } = minus(o.p, hit);
      if (lost < 0.02) continue;
      cover += lost;
      if (!o.cost) { if (live[n] && lost < 0.5) continue; return null; }
      const main = out[0], a = main ? polyArea(main) : 0, w = main ? breadth(main) : 0, rest = sum(out.slice(1));
      const back = o.k === 'storage' || o.k === 'mechanical', bed = o.k === 'dorm' || o.k === 'bedroom';
      const ok = main && rest < 3 && (back ? a >= 4 && w >= 1.4 : bed ? a >= Math.max(8, o.a * 0.6) && w >= 2 : a >= Math.max(18, o.a * (link ? 0.55 : 0.65)) && w >= Math.min(3, breadth(o.p) - 0.05));
      if (ok && (back || !served[n] || touches(main, rs))) { edits.push([n, main]); scraps.push(...out.slice(1)); }
      else if (back && !o.r.name && o.a < 45) { edits.push([n, null]); scraps.push(...out); }
      else return null;
    }
    return cover > rs.reduce((s, r) => s + rArea(r), 0) * 0.85 ? { edits, scraps } : null;
  };

  const dress: Partial<InteriorRoom> = {};
  const like = (rooms.find((q) => q.k === 'corridor') ?? rooms.find((q) => q.way))?.r;
  if (like) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (like[key]) dress[key] = like[key];
  if (like?.space && like.kind === 'corridor') dress.space = like.space;
  const reshape = (n: number, p: Polygon) => { const q = rooms[n]; q.p = p; q.box = rectOf(p[0]); q.a = polyArea(p); q.cut = true; };

  const reach = (n: number) => {
    const q = rooms[n], cands: { rs: Rect[]; to: number; cost: number }[] = [];
    const mine = edges(q).filter((e) => e.u1 - e.u0 >= WIDE).sort((m, o) => o.u1 - o.u0 - (m.u1 - m.u0)).slice(0, 10);
    const around = { x0: q.box.x0 - FAR, z0: q.box.z0 - FAR, x1: q.box.x1 + FAR, z1: q.box.z1 + FAR }, near = rooms.filter((o, m) => live[m] && overlaps(around, o.box));
    if (!near.length) return false;
    for (const e of mine) {
      const len = e.u1 - e.u0, sg = cellAt(e.ax, (e.u0 + e.u1) / 2, e.v + 0.2) === n ? -1 : 1;
      const spots = new Set([e.u0, e.u1 - WIDE]);
      if (len > 6) spots.add(e.u0 + (len - WIDE) / 2);
      for (const [v] of adj[n]) if (rooms[v].cost) for (const s of edges(rooms[v])) if (s.ax !== e.ax && s.u1 - s.u0 > 1.5) for (const u of [s.v, s.v - WIDE]) if (u > e.u0 && u < e.u1 - WIDE) spots.add(u);
      for (const u0 of [...spots].slice(0, 8)) {
        const stops: number[] = [], hit = probe(e.ax, u0, e.v, sg, FAR, stops);
        if (hit) { cands.push({ rs: [rect(e.ax, u0, u0 + WIDE, e.v, hit.end)], to: hit.to, cost: hit.cost }); if (hit.cost < 8) continue; }
        const run = stops.length * C;
        if (run < WIDE - 0.3) continue;
        const turns = new Set<number>([WIDE]);
        const first = rooms[cellAt(e.ax, u0 + WIDE / 2, e.v + sg * 0.2)];
        for (const o of [first, ...near]) for (const s of edges(o)) if (s.ax === e.ax && s.u1 - s.u0 >= WIDE) for (const d of [(s.v - e.v) * sg, (s.v - e.v) * sg + WIDE]) if (d >= WIDE - 0.01 && d <= Math.min(run + 0.3, 16)) turns.add(d);
        for (const d of [...turns].sort((m, o) => m - o).slice(0, 14)) {
          const w0 = e.v + sg * d, bx = 1 - e.ax;
          for (const s2 of [1, -1]) {
            const start = s2 > 0 ? u0 + WIDE : u0, turn = probe(bx, Math.min(w0, w0 - sg * WIDE), start, s2, FAR - d);
            if (turn) cands.push({ rs: [rect(e.ax, u0, u0 + WIDE, e.v, w0), rect(bx, Math.min(w0, w0 - sg * WIDE), Math.max(w0, w0 - sg * WIDE), start, turn.end)], to: turn.to, cost: stops[Math.round(d / C) - 1] + turn.cost + 5 });
          }
        }
      }
    }
    cands.sort((m, o) => m.cost - o.cost);
    for (const c of cands.slice(0, 16)) {
      const got = carve(c.rs, q.way);
      if (!got) continue;
      const parts = [...c.rs.map(rPoly), ...got.scraps];
      let into = c.to, whole = rooms[into].k === 'corridor' || rooms[into].k === 'lobby' ? union([rooms[into].p, ...parts]) : null;
      if (!whole) {
        const p = parts.length === 1 ? parts[0] : union(parts);
        if (!p) continue;
        into = rooms.push({ r: { id: `${f.level}.pass${rooms.length}`, kind: 'corridor', polygon: p, ...dress }, p, box: rectOf(p[0]), k: 'corridor', a: polyArea(p), way: true, want: false, cost: 0, cut: true }) - 1;
        whole = p;
      }
      for (const [m, p] of got.edits) {
        if (p) reshape(m, p);
        else { rooms[m].gone = rooms[into]; g.forRect(rooms[m].box, (k) => { if (lab[k] === m) lab[k] = into; }); }
      }
      reshape(into, whole);
      for (const p of parts) g.fill(p, (k) => (lab[k] = into));
      return true;
    }
    return false;
  };
  let changed = false;
  const tried = new Set<number>();
  for (let round = 0; round < 8; round++) {
    const n = wanting().filter((m) => !tried.has(m)).sort((m, o) => +rooms[o].way - +rooms[m].way || rooms[o].a - rooms[m].a)[0];
    if (n === undefined) break;
    tried.add(n);
    if (reach(n)) { changed = true; survey(); }
  }
  if (!changed) return;

  const world = (p: Polygon): Polygon => F.polyToWorld(p).map((ring) => ring.map(([x, z]): XZ => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]));
  const by = new Map(rooms.map((q) => [q.r.id, q])), had = new Set(f.rooms.map((r) => r.id)), out: InteriorRoom[] = [];
  const put = (q: Rm) => { if (!q.gone) out.push(q.cut ? { ...q.r, polygon: world(q.p) } : q.r); };
  for (const r of f.rooms) { const q = by.get(r.id); if (q) put(q); else out.push(r); }
  for (const q of rooms) if (!had.has(q.r.id)) put(q);
  f.rooms = out;
  const moved = new Map(rooms.filter((q) => q.gone).map((q) => [q.r.id, q.gone!.r.id]));
  if (moved.size && f.openings) f.openings = f.openings.flatMap((o) => {
    if (!o?.between?.some((id) => moved.has(id))) return [o];
    const between = o.between.map((id) => moved.get(id) ?? id);
    return between[0] === between[1] ? [] : [{ ...o, between }];
  });
}

type Cut = (w: Wall, t: number, width: number, kind: 'door' | 'open', h?: number, margin?: number) => Door | null;
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);

export function routeShared(p: Plan, L: InteriorLayout, cut: Cut) {
  shutBeside(p);
  if (!allowed.has(L)) return;
  const R = p.rooms, hall = (i: number) => isCirculation(R[i].kind) && !R[i].src.unit;
  const main = new Set<number>();
  const grow = (s: number) => { const q = [s]; main.add(s); for (const u of q) for (const d of R[u].doors) if (d.b >= 0 && hall(across(d, u)) && !main.has(across(d, u))) { main.add(across(d, u)); q.push(across(d, u)); } return q; };
  const halls = R.filter((r) => hall(r.i)).sort((a, b) => b.area - a.area);
  if (!halls.length) return;
  grow(halls[0].i);
  for (const r of halls) if (!main.has(r.i) && (r.area >= halls[0].area * 0.5 || r.doors.some((d) => d.kind === 'exit'))) grow(r.i);
  for (const l of linksOn(L, p.index)) {
    const i = p.roomAt(...p.frame.toLocal(l.at[0], l.at[1]));
    if (i < 0) continue;
    if (hall(i) && !main.has(i)) grow(i);
    else if (R[i].kind === 'stairs') for (const d of R[i].doors) if (d.b >= 0 && hall(across(d, i)) && !main.has(across(d, i))) grow(across(d, i));
  }
  const drop = new Set<Door>();
  for (const r of R) {
    const way = hall(r.i);
    if (main.has(r.i) || r.src.unit || r.src.home || r.faces || !(way || (SHARED.has(r.kind) && !kept(r.src)))) continue;
    const inner = r.doors.filter((d) => d.b >= 0);
    if (!inner.length || r.doors.some((d) => d.kind === 'exit')) continue;
    const back = inner.filter((d) => CROSS[R[across(d, r.i)].kind]);
    if (!back.length || inner.some((d) => !CROSS[R[across(d, r.i)].kind] && !main.has(across(d, r.i)))) continue;
    let front = inner.some((d) => main.has(across(d, r.i)));
    if (!front) {
      const w = p.walls.filter((w) => (w.left === r.i || w.right === r.i) && w.left >= 0 && w.right >= 0 && !w.gap && w.len >= 1.3 && main.has(w.left === r.i ? w.right : w.left)).sort((a, b) => b.len - a.len)[0];
      if (!w) continue;
      front = !!(way ? cut(w, w.len / 2, w.len, 'open', p.height, 0) : cut(w, w.len / 2, 1.4, 'door'));
      if (!front) continue;
    }
    if (way) grow(r.i);
    for (const d of back) {
      const o = R[across(d, r.i)];
      if (o.doors.some((e) => e !== d && !drop.has(e) && (e.b < 0 ? e.kind === 'exit' : hall(across(e, o.i)) || R[across(e, o.i)].kind === 'stairs'))) drop.add(d);
    }
  }
  if (!drop.size) return;
  for (const d of drop) {
    const pair = (w: Wall) => (w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a);
    for (const w of d.gap ? p.walls.filter(pair) : [d.wall]) w.cuts = w.cuts.filter((c) => {
      if (c.y0 >= 0.1) return true;
      const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, off = Math.abs(-(d.at[0] - w.a[0]) * w.dz + (d.at[1] - w.a[1]) * w.dx);
      return off > d.gap + 0.3 || t < c.t0 - 0.05 || t > c.t1 + 0.05;
    });
    for (const i of [d.a, d.b]) R[i].doors = R[i].doors.filter((q) => q !== d);
  }
  p.doors = p.doors.filter((d) => !drop.has(d));
}
