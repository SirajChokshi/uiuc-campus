import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { Grid, cleanPoly, edgeDist, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';

const C = 0.25, WIDE = 1.6, DOOR = 1.5;
const JOINED = 260;

const allowed = new WeakSet<InteriorLayout>(), done = new WeakSet<InteriorFloor>();
export function allowFlats(L: InteriorLayout, skip: boolean) {
  if (!skip && !fitSkips(L.buildingId) && L.provenance?.status !== 'fixture') allowed.add(L);
}
export function freeFlats(L: InteriorLayout, i: number, F: Frame2) {
  const f = L.floors[i];
  if (!allowed.has(L) || done.has(f)) return;
  done.add(f);
  const was = { rooms: f.rooms, openings: f.openings };
  try { rework(L, i, F); } catch (err) { Object.assign(f, was); console.warn(`[interiors] could not open up apartments in ${L.buildingId}`, err); }
}

const fixed = (r: InteriorRoom) => !!(r.unit || r.home || r.tenant || r.furniture?.length || r.verified || (r.space && !r.spaceOf && !r.space.shared));
const linksOn = (L: InteriorLayout, i: number) => [...(L.floors[i + 1] ? L.floors[i].links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at);

interface Rm { r: InteriorRoom; p: Polygon; box: Rect; k: Kind; a: number; way: boolean; flat: boolean; free: boolean; cut: boolean; gone?: Rm }

function breadth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) * 0.98) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.25, Math.sqrt(rArea(box) / 3000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}
const tidy = (l: Polygon[] = []) => l.map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((m, n) => polyArea(n) - polyArea(m));
function minus(p: Polygon, r: Rect) {
  const P = new Partition(p, [r.x0, r.x1], [r.z0, r.z1]);
  const m = P.merge(P.pieces.map((c) => (inRect(r, c.cx, c.cz) ? 1 : 0)));
  return { out: tidy(m.get(0)), lost: (m.get(1) ?? []).reduce((s, q) => s + polyArea(q), 0) };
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
  if (f.rooms.filter((r) => r?.polygon && normKind(r.kind, host) === 'apartment').length < 2) return;
  const rooms: Rm[] = [];
  for (const r of f.rooms) {
    const c = r?.polygon && r.kind !== 'void' ? cleanPoly(r.polygon, 0.01) : null;
    if (!c) continue;
    const p = F.polyToLocal(c), k = normKind(r.kind, host);
    rooms.push({ r, p, box: rectOf(p[0]), k, a: polyArea(p), way: isCirculation(k) && !r.unit, flat: k === 'apartment', free: !fixed(r), cut: false });
  }
  if (!rooms.some((q) => q.way)) return;
  const count = rooms.length;
  const all = rectOf(rooms.flatMap((q) => q.p[0]));
  if (rArea(all) > 40000) return;
  const g = new Grid(all, C, 4), W = g.w, lab = new Int32Array(g.n).fill(-1), nb = [1, -1, W, -W];
  rooms.map((_, n) => n).sort((m, n) => rooms[n].a - rooms[m].a).forEach((n) => g.fill(rooms[n].p, (k) => (lab[k] = n)));
  for (let k = W; k < g.n - W; k++) if (lab[k] < 0) { if (lab[k - 1] >= 0 && lab[k + 1] >= 0) lab[k] = lab[k - 1]; else if (lab[k - W] >= 0 && lab[k + W] >= 0) lab[k] = lab[k - W]; }

  const links = linksOn(L, i).map((l) => F.toLocal(l.at[0], l.at[1]));
  const exits = (f.openings ?? []).filter((o) => o?.kind === 'exit' && o.at).map((o) => F.toLocal(o.at[0], o.at[1]));
  const own = new Set<number>();
  for (const at of links) own.add(lab[g.idx(at[0], at[1])] ?? -1);
  rooms.forEach((q, n) => { if (q.flat && exits.some((e) => edgeDist(q.p, e[0], e[1]) < 1.2)) own.add(n); });

  let adj: [number, number][][] = [];
  const served = new Uint8Array(rooms.length + 100), live = new Uint8Array(rooms.length + 100);
  const survey = () => {
    const m = new Map<number, number>(), bump = (a: number, b: number) => { const key = a < b ? a * 4096 + b : b * 4096 + a; m.set(key, (m.get(key) ?? 0) + C); };
    for (let k = 0; k < g.n - W; k++) {
      const a = lab[k]; if (a < 0) continue;
      if (lab[k + 1] >= 0 && lab[k + 1] !== a) bump(a, lab[k + 1]);
      if (lab[k + W] >= 0 && lab[k + W] !== a) bump(a, lab[k + W]);
    }
    adj = rooms.map(() => []);
    for (const [key, len] of m) { const a = Math.floor(key / 4096), b = key % 4096; adj[a].push([b, len]); adj[b].push([a, len]); }
    live.fill(0); served.fill(0);
    const q: number[] = [], take = (n: number) => { if (!live[n]) { live[n] = 1; q.push(n); } };
    rooms.forEach((r, n) => {
      if (r.gone || !(r.way || r.k === 'stairs')) return;
      if (own.has(n) || exits.some((e) => edgeDist(r.p, e[0], e[1]) < 1.5)) take(n);
    });
    const spread = () => { for (let h = 0; h < q.length; h++) for (const [v, len] of adj[q[h]]) if (len >= 1.2 && (rooms[v].way || rooms[v].k === 'stairs')) take(v); };
    spread();
    if (!q.some((n) => rooms[n].way)) {
      const big = rooms.reduce((m2, r, n) => (r.way && (m2 < 0 || r.a > rooms[m2].a) ? n : m2), -1);
      take(big); spread();
    }
    rooms.forEach((r, n) => { if (r.flat && (own.has(n) || adj[n].some(([v, len]) => live[v] && len >= DOOR))) served[n] = 1; });
  };
  const wanting = () => rooms.map((_, n) => n).filter((n) => rooms[n].flat && !rooms[n].gone && !served[n]);
  survey();
  if (!wanting().length) return;

  const reshape = (n: number, p: Polygon) => { const q = rooms[n]; q.p = p; q.box = rectOf(p[0]); q.a = polyArea(p); q.cut = true; };
  const absorb = (into: number, n: number, whole: Polygon) => {
    reshape(into, whole); rooms[n].gone = rooms[into];
    for (let k = 0; k < g.n; k++) if (lab[k] === n) lab[k] = into;
  };
  const dress: Partial<InteriorRoom> = {};
  const like = rooms.find((q) => q.k === 'corridor')?.r;
  if (like) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial', 'space'] as const) if (like[key]) Object.assign(dress, { [key]: like[key] });
  let changed = false;

  for (let again = true; again;) {
    again = false;
    for (let n = 0; n < rooms.length; n++) {
      const q = rooms[n];
      if (!q.flat || q.gone || !q.free || own.has(n)) continue;
      const hall = adj[n].filter(([v, len]) => live[v] && rooms[v].way && len >= 2).sort((m, o) => o[1] - m[1])[0];
      if (!hall || !adj[n].some(([v, len]) => rooms[v].flat && !served[v] && len >= DOOR) || breadth(q.p) >= 2.6) continue;
      const whole = rooms[hall[0]].k === 'corridor' ? union([rooms[hall[0]].p, q.p]) : null;
      if (whole) absorb(hall[0], n, whole);
      else { q.r = { id: q.r.id, kind: 'corridor', polygon: q.r.polygon, ...dress }; q.k = 'corridor'; q.way = true; q.flat = false; q.cut = true; }
      changed = again = true; survey();
    }
  }

  const edges = (q: Rm) => {
    const out: { ax: 0 | 1; v: number; u0: number; u1: number }[] = [], ring = q.p[0];
    for (let e = 0; e < ring.length; e++) {
      const a = ring[e], b = ring[(e + 1) % ring.length];
      for (const ax of [0, 1] as const) if (Math.abs(a[1 - ax] - b[1 - ax]) < 0.04 && Math.abs(a[ax] - b[ax]) > 0.3) out.push({ ax, v: a[1 - ax], u0: Math.min(a[ax], b[ax]), u1: Math.max(a[ax], b[ax]) });
    }
    return out;
  };
  const cellAt = (ax: number, u: number, w: number) => lab[g.idx(ax ? w : u, ax ? u : w)] ?? -1;
  const rect = (ax: number, u0: number, u1: number, w0: number, w1: number): Rect => (ax ? { x0: Math.min(w0, w1), x1: Math.max(w0, w1), z0: u0, z1: u1 } : { x0: u0, x1: u1, z0: Math.min(w0, w1), z1: Math.max(w0, w1) });
  const cuttable = (q: Rm) => q.free && (q.flat || q.k === 'storage' || q.k === 'mechanical' || q.k === 'laundry');

  const carve = (r: Rect, skip: number, ax: number) => {
    if (links.some((l) => inRect(r, l[0], l[1], 0.5))) return null;
    const edits: [number, Polygon][] = [];
    let cover = 0;
    for (let n = 0; n < rooms.length; n++) {
      const o = rooms[n];
      if (n === skip || o.gone || !overlaps(o.box, r)) continue;
      const { out, lost } = minus(o.p, r);
      if (lost < 0.02) continue;
      cover += lost;
      if (!cuttable(o) || !out.length || out.slice(1).some((p) => polyArea(p) > 1.5)) return null;
      const a = polyArea(out[0]);
      if (thin(r, o, ax)) return null;
      if (o.flat ? a < Math.max(18, o.a * 0.7) || breadth(out[0]) < Math.min(3, breadth(o.p) - 0.05) : a < 3 || breadth(out[0]) < 1.2) return null;
      if (served[n] && !touches(out[0])) return null;
      edits.push([n, out[0]]);
    }
    return cover > rArea(r) * 0.85 ? edits : null;
  };
  const sides = (r: Rect, ax: number) => (ax ? [r.z0, r.z1, r.x0, r.x1] : [r.x0, r.x1, r.z0, r.z1]);
  const strip = (r: Rect, n: number, ax: number, sg: number) => {
    const [u0, u1, w0, w1] = sides(r, ax), w = sg < 0 ? w0 : w1;
    let bad = 0, most = 0;
    for (let u = u0 + 0.25; u < u1; u += 0.5) {
      if (cellAt(ax, u, w + sg * 0.2) !== n) continue;
      let d = 0.2;
      while (d < 1.8 && cellAt(ax, u, w + sg * d) === n) d += 0.2;
      if (d < 1.8) { bad++; most = Math.max(most, d); }
    }
    return bad >= 2 ? most : 0;
  };
  const thin = (r: Rect, o: Rm, ax: number) => { const n = rooms.indexOf(o); return strip(r, n, ax, -1) > 0 || strip(r, n, ax, 1) > 0; };
  const widen = (r: Rect, ax: number) => {
    const [u0, u1, w0, w1] = sides(r, ax), n = cellAt(ax, (u0 + u1) / 2, (w0 + w1) / 2);
    if (n < 0) return r;
    const grow = (sg: number) => {
      const d = strip(r, n, ax, sg), w = (sg < 0 ? w0 : w1) + sg * d;
      return d ? (lineOf(n, ax, w, (u0 + u1) / 2)?.v ?? w) : sg < 0 ? w0 : w1;
    };
    return rect(ax, u0, u1, grow(-1), grow(1));
  };
  const touches = (p: Polygon) => {
    const mine = new Set<number>();
    g.fill(p, (k) => mine.add(k));
    let t = 0;
    for (const k of mine) for (const o of nb) { const m = k + o; if (!mine.has(m) && lab[m] >= 0 && live[lab[m]]) t++; }
    return t * C >= DOOR;
  };
  const lineOf = (n: number, ax: number, w: number, u: number) => edges(rooms[n]).filter((e) => e.ax === ax && e.u0 < u + 0.5 && e.u1 > u - 0.5 && Math.abs(e.v - w) < 0.45).sort((m, o) => Math.abs(m.v - w) - Math.abs(o.v - w))[0];

  const trim = () => {
    for (let n = 0; n < count; n++) {
      const q = rooms[n];
      if (!q.flat || q.gone || !q.free || own.has(n) || q.p[0].length <= 4) continue;
      for (const e of edges(q)) {
        if (e.u1 - e.u0 < 2.5) continue;
        const mid = (e.u0 + e.u1) / 2, to = cellAt(e.ax, mid, e.v + 0.2) === n ? cellAt(e.ax, mid, e.v - 0.2) : cellAt(e.ax, mid, e.v + 0.2);
        if (to < 0 || !live[to] || rooms[to].k !== 'corridor') continue;
        const sg = cellAt(e.ax, mid, e.v + 0.2) === n ? 1 : -1;
        let s = NaN, far = 0, hit = false;
        for (let u = e.u0 + 0.125; u < e.u1 + 0.25 && !hit; u += 0.25) {
          let d = 0;
          if (u < e.u1 && cellAt(e.ax, u, e.v - sg * 0.2) === to) { d = 0.125; while (d < 2.2 && cellAt(e.ax, u, e.v + sg * d) === n) d += 0.25; }
          if (d > 0 && d < 2.2) { if (isNaN(s)) { s = u - 0.125; far = 0; } far = Math.max(far, d); continue; }
          if (isNaN(s)) continue;
          const snap = (u: number) => edges(q).filter((o) => o.ax !== e.ax && Math.abs(o.v - u) < 0.3).sort((m, o) => Math.abs(m.v - u) - Math.abs(o.v - u))[0]?.v ?? u;
          const A = snap(s), B = snap(Math.min(e.u1, u - 0.125));
          s = NaN;
          if (B - A < 2.5) continue;
          const line = lineOf(n, e.ax, e.v + sg * far, (A + B) / 2);
          if (!line || Math.abs(line.v - e.v) < 0.3) continue;
          const r = rect(e.ax, A, B, e.v, line.v), { out, lost } = minus(q.p, r);
          if (lost < rArea(r) * 0.9 || out.length !== 1 || polyArea(out[0]) < Math.max(18, q.a * 0.6) || breadth(out[0]) < 3) continue;
          const whole = union([rooms[to].p, rPoly(r)]);
          if (!whole) continue;
          reshape(n, out[0]); reshape(to, whole);
          g.fill(rPoly(r), (k) => (lab[k] = to));
          hit = changed = true;
        }
        if (hit) { survey(); break; }
      }
    }
  };
  if (wanting().length) trim();

  const open = (n: number) => {
    const q = rooms[n], cands: { r: Rect; to: number; len: number; cost: number; ax: number }[] = [];
    for (const e of edges(q)) {
      const len = e.u1 - e.u0;
      if (len < WIDE) continue;
      const sg = cellAt(e.ax, (e.u0 + e.u1) / 2, e.v + 0.2) === n ? -1 : 1;
      const reach = (u: number) => {
        for (let d = 0.15; d <= 14; d += 0.2) {
          const m = cellAt(e.ax, u, e.v + sg * d);
          if (m < 0) { if (d > 1) return null; continue; }
          if (live[m] && rooms[m].way) return { m, d };
          if (!cuttable(rooms[m])) return null;
        }
        return null;
      };
      const spots = new Set([e.u0, e.u1 - WIDE]);
      for (const [v] of adj[n]) if (cuttable(rooms[v])) for (const s of edges(rooms[v])) if (s.ax !== e.ax && s.u1 - s.u0 > 1.5) for (const u of [s.v, s.v - WIDE]) if (u > e.u0 - 0.01 && u < e.u1 - WIDE + 0.01) spots.add(u);
      for (const u0 of spots) {
        const A = reach(u0 + 0.3), B = reach(u0 + WIDE - 0.3);
        if (!A || !B || A.m !== B.m || Math.abs(A.d - B.d) > 0.3) continue;
        const line = lineOf(A.m, e.ax, e.v + sg * A.d, u0 + WIDE / 2);
        if (!line || line.u0 > u0 + 0.2 || line.u1 < u0 + WIDE - 0.2) continue;
        const far = Math.abs(line.v - e.v);
        if (far < 0.2) continue;
        const mid = u0 + WIDE / 2, w = e.v + sg * far / 2, inside = cellAt(e.ax, mid, w);
        const splits = cellAt(e.ax, u0 - 0.4, w) === inside && cellAt(e.ax, u0 + WIDE + 0.4, w) === inside;
        cands.push({ r: widen(rect(e.ax, u0, u0 + WIDE, e.v, line.v), 1 - e.ax), ax: 1 - e.ax, to: A.m, len: far, cost: far + (splits ? 8 : 0) });
      }
    }
    cands.sort((m, o) => m.cost - o.cost);
    for (const c of cands.slice(0, 8)) {
      const edits = carve(c.r, n, c.ax);
      if (!edits) continue;
      const entry = c.len <= 3, into = entry ? n : c.to;
      const whole = entry || rooms[into].k === 'corridor' ? union([rooms[into].p, rPoly(c.r)]) : null;
      if (entry && !whole) continue;
      for (const [m, p] of edits) reshape(m, p);
      if (whole) { reshape(into, whole); g.fill(rPoly(c.r), (k) => (lab[k] = into)); }
      else {
        const p = rPoly(c.r), id = rooms.push({ r: { id: `${f.level}.flatway${rooms.length}`, kind: 'corridor', polygon: p, ...dress }, p, box: c.r, k: 'corridor', a: rArea(c.r), way: true, flat: false, free: true, cut: true }) - 1;
        g.fill(p, (k) => (lab[k] = id));
      }
      return true;
    }
    return false;
  };
  const fold = (n: number) => {
    const q = rooms[n];
    if (!q.free) return false;
    const near = adj[n].filter(([v, len]) => len >= 2 && rooms[v].flat && rooms[v].free && rooms[v].a + q.a <= JOINED).sort((m, o) => served[o[0]] - served[m[0]] || o[1] - m[1]);
    for (const [v] of near.slice(0, 3)) {
      const whole = union([rooms[v].p, q.p]);
      if (whole) { absorb(v, n, whole); return true; }
    }
    return false;
  };
  for (const step of [open, fold]) {
    for (let again = true; again;) {
      again = false;
      for (const n of wanting()) if (!served[n] && !rooms[n].gone && rooms.length < served.length - 1 && step(n)) { changed = again = true; survey(); }
    }
  }
  if (!changed) return;

  const world = (p: Polygon): Polygon => F.polyToWorld(p).map((ring) => ring.map(([x, z]): XZ => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]));
  const by = new Map(rooms.map((q) => [q.r.id, q])), heir = (q: Rm): Rm => (q.gone ? heir(q.gone) : q);
  const out: InteriorRoom[] = [];
  const put = (q: Rm) => { if (!q.gone) out.push(q.cut ? { ...q.r, polygon: world(q.p) } : q.r); };
  for (const r of f.rooms) { const q = by.get(r.id); if (q) put(q); else out.push(r); }
  for (const q of rooms.slice(count)) put(q);
  const moved = new Map(rooms.filter((q) => q.gone).map((q) => [q.r.id, heir(q).r.id]));
  f.rooms = out;
  if (moved.size && f.openings) f.openings = f.openings.flatMap((o) => {
    if (!o?.between?.some((id) => moved.has(id))) return [o];
    const between = o.between.map((id) => moved.get(id) ?? id);
    return between[0] === between[1] ? [] : [{ ...o, between }];
  });
}

type Cut = (w: Wall, t: number, width: number, kind: 'door' | 'open', h?: number, margin?: number) => Door | null;
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const on = (w: Wall, t: number, o = 0): XZ => [w.a[0] + w.dx * t - w.dz * o, w.a[1] + w.dz * t + w.dx * o];

function passing(r: PRoom) {
  const k = r.kind;
  if (isCirculation(k)) return 0;
  if (k === 'apartment') return 100;
  if (k === 'stairs') return 3;
  if (k === 'elevator') return 80;
  if (k === 'lounge' || k === 'living' || k === 'garage' || k === 'mailroom' || k === 'game_room') return 6;
  if (k === 'restroom' || k === 'bathroom' || k === 'bedroom' || k === 'dorm') return 60;
  return 20;
}

function seat(p: Plan, w: Wall): number {
  let best = -1, bs = 1.5;
  for (const f of [0.5, 0.3, 0.7]) {
    const t = Math.min(w.len - 0.7, Math.max(0.7, w.len * f));
    let s = -Math.abs(f - 0.5) * 0.3;
    for (const [i, sg] of [[w.left, 1], [w.right, -1]]) for (let d = 0; d < 1.5 && p.roomAt(...on(w, t, sg * (d + 0.3))) === i; d += 0.3) s += 0.3;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

export function routeFlats(p: Plan, L: InteriorLayout, cut: Cut) {
  if (!allowed.has(L)) return;
  const R = p.rooms, n = R.length;
  const flat = (i: number) => R[i].kind === 'apartment' && !R[i].src.unit && !R[i].src.home;
  if (!p.doors.some((d) => d.b >= 0 && (flat(d.a) || flat(d.b)))) return;
  const hall = (i: number) => isCirculation(R[i].kind) && !R[i].src.unit;
  const key = (a: number, b: number) => (a < b ? a * 1e5 + b : b * 1e5 + a);

  type E = { to: number; w?: Wall; c: number; t: number };
  const adj: E[][] = R.map(() => []);
  const link = (a: number, b: number, c: number, w?: Wall, t = 0) => { adj[a].push({ to: b, w, c, t }); adj[b].push({ to: a, w, c, t }); };
  const has = new Set(p.doors.filter((d) => d.b >= 0).map((d) => key(d.a, d.b)));
  for (const k of has) link(Math.floor(k / 1e5), k % 1e5, 0);
  const longest = new Map<number, Wall>();
  for (const w of p.walls) {
    if (w.left < 0 || w.right < 0 || w.gap || w.len < 1.3) continue;
    const A = R[w.left], B = R[w.right], k = key(w.left, w.right);
    if (has.has(k) || (flat(w.left) && flat(w.right))) continue;
    if ([A, B].some((r) => r.kind === 'reserved' || r.kind === 'elevator' || r.src.unit || r.src.tenant || r.src.home || r.faces)) continue;
    if (!(hall(w.left) || hall(w.right) || A.kind === 'stairs' || B.kind === 'stairs')) continue;
    if ((longest.get(k)?.len ?? 0) < w.len) longest.set(k, w);
  }
  for (const w of longest.values()) {
    const both = hall(w.left) && hall(w.right), t = both ? w.len / 2 : seat(p, w);
    if (t >= 0) link(w.left, w.right, hall(w.left) || hall(w.right) ? 0.5 : 1, w, t);
  }

  const roots = new Set<number>(p.doors.filter((d) => d.kind === 'exit').map((d) => d.a));
  const stops = new Set<number>();
  for (const l of linksOn(L, p.index)) { const i = p.roomAt(...p.frame.toLocal(l.at[0], l.at[1])); if (i >= 0) stops.add(i); }
  const part = new Int32Array(n).fill(-1);
  for (const r of R) {
    if (part[r.i] >= 0) continue;
    const list = [r.i]; part[r.i] = r.i;
    for (const i of list) for (const d of R[i].doors) if (d.b >= 0 && part[across(d, i)] < 0) { part[across(d, i)] = r.i; list.push(across(d, i)); }
    const ways = list.filter((i) => stops.has(i) && (hall(i) || R[i].kind === 'stairs'));
    for (const i of ways) roots.add(i);
    if (list.some((i) => roots.has(i))) continue;
    const worth = (i: number) => (stops.has(i) ? 1e5 : 0) + (hall(i) ? 5e4 : 0) - passing(R[i]) * 100 + R[i].area;
    const best = list.filter((i) => stops.has(i) || hall(i)).sort((a, b) => worth(b) - worth(a))[0];
    if (best !== undefined) roots.add(best);
  }
  const cost = new Float64Array(n).fill(Infinity), via: (E | undefined)[] = [], from = new Int32Array(n).fill(-1), seen = new Uint8Array(n);
  for (const i of roots) cost[i] = 0;
  for (;;) {
    let i = -1;
    for (let q = 0; q < n; q++) if (!seen[q] && cost[q] < Infinity && (i < 0 || cost[q] < cost[i])) i = q;
    if (i < 0) break;
    seen[i] = 1;
    const pass = passing(R[i]);
    for (const e of adj[i]) {
      if (seen[e.to] || part[e.to] !== part[i]) continue;
      const c = cost[i] + pass + e.c + 0.01;
      if (c < cost[e.to]) { cost[e.to] = c; via[e.to] = e; from[e.to] = i; }
    }
  }
  const tree = new Set<number>(), kept = new Set<number>(), group = Int32Array.from(R, (r) => r.i);
  const top = (i: number): number => (group[i] === i ? i : (group[i] = top(group[i])));
  const keep = (a: number, e: E) => {
    if (e.w) {
      const w = e.w, both = hall(w.left) && hall(w.right);
      if (!(both ? cut(w, e.t, w.len, 'open', p.height, 0) : cut(w, e.t, 1.3, 'door') ?? cut(w, w.len / 2, 1.2, 'door'))) return false;
    }
    tree.add(key(a, e.to));
    group[top(a)] = top(e.to);
    return true;
  };
  for (let i = 0; i < n; i++) {
    const e = via[i];
    if (e && !keep(from[i], e)) kept.add(part[i]);
  }

  const joins: { a: number; e: E; c: number }[] = [];
  for (let a = 0; a < n; a++) for (const e of adj[a]) if (a < e.to && part[a] === part[e.to] && seen[a] && top(a) !== top(e.to)) joins.push({ a, e, c: passing(R[a]) + passing(R[e.to]) + e.c + cost[a] + cost[e.to] });
  joins.sort((m, o) => m.c - o.c);
  for (const { a, e } of joins) if (top(a) !== top(e.to)) keep(a, e);
  const landing = (i: number) => hall(i) || R[i].kind === 'stairs';
  for (let a = 0; a < n; a++) {
    if (!flat(a) || !seen[a] || adj[a].some((e) => landing(e.to) && tree.has(key(a, e.to)))) continue;
    const own = adj[a].find((e) => !e.w && landing(e.to));
    if (own) keep(a, own);
  }
  const drop = new Set(p.doors.filter((d) => d.b >= 0 && (flat(d.a) || flat(d.b)) && !kept.has(part[d.a]) && !tree.has(key(d.a, d.b)) && !R[d.a].src.unit && !R[d.b].src.unit && !R[d.a].faces && !R[d.b].faces));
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
