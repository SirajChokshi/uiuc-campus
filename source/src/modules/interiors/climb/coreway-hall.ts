import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { partOf } from '../gen/apartments.ts';
import { inPoly, overlaps, polyArea, rArea, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import type { Door, Plan, PRoom, Wall } from '../plan.ts';
import { Ax, Edit, along, beside, finishOf, gap, isCore, shared, wellDoor, type Cell, type Seam, type Survey } from './coreway-edit.ts';
import { breadth, grow, join, seams, split } from './stairway-shape.ts';

export interface Rules {
    price(r: PRoom): number;
    cut(r: PRoom, left: number, wide: number): 'keep' | 'drop' | null;
    group(i: number): string | undefined;
}

export interface Hall { rects: Rect[]; from: number; to: number; len: number; cost: number;   cuts: Map<number, Polygon | null>;   given: Map<number, Polygon>; way: Polygon }

export function whole(P: Plan, r: PRoom): PRoom {
  const p = partOf(r);
  if (!p) return r;
  if (p.main !== r) return whole(P, p.main);
  const poly = P.frame.polyToLocal(p.unit.polygon);
  return { ...r, src: p.unit, poly, box: rectOf(poly[0]), area: polyArea(poly) };
}
const lead = (r: PRoom) => partOf(r)?.main.i ?? r.i;

interface Face { i: number; A: Ax; v: number; u0: number; u1: number }
const STEP = 0.25;

function faces(S: Survey, set: Set<number>, cost: number[], near: Rect): Face[] {
  const out: Face[] = [];
  for (const w of S.P.walls as Wall[]) {
    if (w.left < 0 || w.right < 0 || w.len < 1.5 || set.has(w.left) === set.has(w.right)) continue;
    const i = set.has(w.left) ? w.left : w.right, o = i === w.left ? w.right : w.left;
    if (cost[o] === Infinity || (Math.abs(w.dx) > 0.03 && Math.abs(w.dz) > 0.03)) continue;
    const mid: XZ = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], ax = Math.abs(w.dx) > 0.5 ? 1 : 0;
    const probe: XZ = ax ? [mid[0], mid[1] + 0.2] : [mid[0] + 0.2, mid[1]];
    const A = new Ax(ax, inPoly(S.P.rooms[o].poly, probe[0], probe[1]) ? 1 : -1);
    const f = { i, A, v: A.v(w.a), u0: Math.min(A.u(w.a), A.u(w.b)), u1: Math.max(A.u(w.a), A.u(w.b)) };
    if (overlaps(A.rect(f.u0, f.v, f.u1, f.v + 0.5), near)) out.push(f);
  }
  return out;
}

const sum = (l: Polygon[]) => l.reduce((t, p) => t + polyArea(p), 0);
const over = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0));

export function hallsBetween(S: Survey, from: Set<number>, to: Set<number>, also: number[], entry: Door, most: number, R: Rules): Hall[] {
  const { P } = S, rooms = P.rooms.map((r) => whole(P, r));
  const at = (x: number, z: number) => { const i = P.roomAt(x, z); return i < 0 ? i : lead(P.rooms[i]); };
  const cost = rooms.map((r) => (from.has(r.i) || to.has(r.i) || P.links.some((l) => l.room === r.i) ? Infinity : R.price(r)));
  const box = grow(rectOf([...from].flatMap((i) => P.rooms[i].poly[0])), most);
  const keep: Rect[] = P.exits.filter((x) => x.door !== entry && cost[x.door.a] < Infinity).map(({ door: { at, n, w } }) => rectOf([[at[0] - n[1] * w, at[1] + n[0] * w], [at[0] + n[0] * 2 + n[1] * w, at[1] + n[1] * 2 - n[0] * w]]));
  const near = rooms.filter((r) => overlaps(r.box, box) && lead(P.rooms[r.i]) === r.i);
  const lines: number[][] = [[], []];
  for (const r of near) {
    const ring = r.poly[0];
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      for (const ax of [0, 1]) if (Math.abs(a[ax] - b[ax]) < 0.03 && Math.abs(a[1 - ax] - b[1 - ax]) > 1) lines[ax].push(a[ax]);
    }
  }
  const uniq = (l: number[], d = 0.15) => { const out: number[] = []; for (const v of l) if (!out.some((o) => Math.abs(o - v) < d)) out.push(v); return out; };
  const walls = lines.map((l) => uniq(l, 0.1));

  const run = (A: Ax, u0: number, u1: number, v: number, left: number) => {
    let c = 0;
    for (let t = 0; t <= left; t += STEP) {
      const on = (u: number) => { const p = A.pt(u, v + t + STEP / 2); return at(p[0], p[1]); };
      const m = on((u0 + u1) / 2), a = on(u0 + 0.2), b = on(u1 - 0.2);
      if (m < 0 || a < 0 || b < 0) return null;
      if (from.has(m) || from.has(a) || from.has(b)) {
        const i = from.has(m) ? m : from.has(a) ? a : b;
        if (t < 0.2) return null;
        const hit = walls[A.ax].map((q) => q * A.sg).filter((q) => Math.abs(q - (v + t)) < STEP + 0.05).sort((p, q) => Math.abs(p - v - t) - Math.abs(q - v - t))[0] ?? v + t;
        return { i, end: hit, c };
      }
      const k = Math.max(cost[m], cost[a], cost[b]);
      if (k === Infinity) return null;
      c += k * STEP;
      if (on(u0 - 0.6) === m && on(u1 + 0.6) === m) c += 0.8 * STEP;
    }
    return null;
  };
  const legCost = (A: Ax, u0: number, u1: number, v0: number, v1: number) => {
    let c = 0;
    for (let t = v0; t < v1 - 0.01; t += STEP) for (const u of [u0 + 0.2, (u0 + u1) / 2, u1 - 0.2]) {
      const p = A.pt(u, Math.min(v1 - 0.05, t + STEP / 2)), i = at(p[0], p[1]);
      if (i < 0 || cost[i] === Infinity) return Infinity;
      c += (cost[i] * STEP) / 3;
    }
    return c;
  };

  type Raw = { rects: Rect[]; from: number; to: number; len: number; cost: number };
  const raw: Raw[] = [];
  const offer = (rects: Rect[], f: number, t: number, len: number, c: number) => {
    if (len > most || rects.some((r) => keep.some((k) => over(r, k) > 0.2))) return;
    const touch = (i: number) => { const b = P.rooms[i].box; return rects.some((r) => (Math.min(r.x1, b.x1) - Math.max(r.x0, b.x0) >= 1.6 && Math.abs(Math.max(r.z0, b.z0) - Math.min(r.z1, b.z1)) < 0.1) || (Math.min(r.z1, b.z1) - Math.max(r.z0, b.z0) >= 1.6 && Math.abs(Math.max(r.x0, b.x0) - Math.min(r.x1, b.x1)) < 0.1)); };
    for (const i of also) if (i !== t && !beside(P.rooms[i]).some((o) => to.has(o)) && touch(i)) c -= 4;
    if (isCore(P.rooms[t]) && [...to].some(S.hall)) c += 6;
    raw.push({ rects, from: f, to: t, len, cost: c });
  };

  const src = [...from].map((i) => P.rooms[i].box);
  const dist = (x: number, z: number) => Math.min(...src.map((b) => Math.hypot(Math.max(0, b.x0 - x, x - b.x1), Math.max(0, b.z0 - z, z - b.z1))));
  const off = (F: Face) => Math.min(...[F.u0, (F.u0 + F.u1) / 2, F.u1].map((u) => dist(...F.A.pt(u, F.v))));
  const starts = faces(S, to, cost, box).map((F) => ({ F, d: off(F) })).filter((q) => q.d <= most).sort((m, n) => m.d - n.d).slice(0, 16).map((q) => q.F);
  for (const W of [2.2, 1.8]) for (const F of starts) {
    const { A } = F, U = 1 - A.ax, len = F.u1 - F.u0, wide = len < W + 0.8 && len >= 1.7 && len <= 3.4 && !isCore(P.rooms[F.i]) ? len : Math.min(W, len);
    if (wide < 1.7) continue;
    const pen = W < 2 ? 2 : 0;
    const inLine = Math.abs(entry.n[A.ax]) > 0.9 && A.v(entry.at) > F.v;
    const far2 = (u: number) => dist(...A.pt(u + wide / 2, F.v));
    const facing = src.map((b) => A.span(b)).filter((q) => q.v0 > F.v).flatMap((q) => [q.u0, q.u1 - wide, (q.u0 + q.u1 - wide) / 2]);
    const us = uniq([F.u0, F.u1 - wide, (F.u0 + F.u1 - wide) / 2, ...(inLine ? [A.u(entry.at) - wide / 2] : []), ...facing, ...walls[U].flatMap((q) => [q, q - wide])])
      .filter((u) => u > F.u0 - 0.05 && u + wide < F.u1 + 0.05).map((u, k) => ({ u, d: k < 4 ? -1 : far2(u) })).sort((m, n) => m.d - n.d).slice(0, 18).map((q) => q.u);
    for (const u0 of us) {
      const u1 = u0 + wide;
      const r = run(A, u0, u1, F.v, most);
      for (const sg of [1, -1]) {
        const edge = sg > 0 ? u1 : u0, far = r ? r.end - F.v : most;
        let c = 0, held = 0;
        for (let t = 0; t < far; t += STEP) {
          const k = legCost(A, u0, u1, F.v + t, F.v + t + STEP);
          if (k === Infinity) break;
          c += k;
          const i = at(...A.pt(edge + sg * 0.25, F.v + t + STEP / 2));
          held = from.has(i) ? held + STEP : 0;
          if (held >= 2.5) {
            const end = F.v + t + STEP, hit = walls[A.ax].map((q) => q * A.sg).find((q) => q > end - 0.3 && q < end + 1.5 && legCost(A, u0, u1, end, q) < Infinity) ?? end;
            offer([A.rect(u0, F.v, u1, hit)], i, F.i, hit - F.v, c + pen + 3);
            break;
          }
        }
      }
      if (r) {
        const axis = inLine && r.i === entry.a ? Math.max(0, 4 - Math.abs(A.u(entry.at) - (u0 + u1) / 2) * 2) : 0;
        offer([A.rect(u0, F.v, u1, r.end)], r.i, F.i, r.end - F.v, r.c + pen - axis);
      }
      if (wide !== W) continue;
      const far = Math.min(most - 2, r ? r.end - F.v : most);
      const turns = uniq([F.v, ...walls[A.ax].map((q) => q * A.sg).flatMap((q) => [q, q - W]), F.v + 2, F.v + 4], 0.6).filter((v) => v >= F.v && v - F.v + W <= far).sort((p, q) => p - q).slice(0, 8);
      for (const v of turns) {
        const c1 = legCost(A, u0, u1, F.v, v + W);
        if (c1 === Infinity) break;
        for (const sg of [1, -1]) {
          const B = new Ax(U as 0 | 1, sg), s = B.span(A.rect(u0, v, u1, v + W));
          const q = run(B, s.u0, s.u1, s.v1, most - (v - F.v) - W);
          if (!q || q.end - s.v1 < 1) continue;
          offer([A.rect(u0, F.v, u1, v + W), B.rect(s.u0, s.v0, s.u1, q.end)], q.i, F.i, v - F.v + W + q.end - s.v1, c1 + q.c + 8 + pen);
        }
      }
    }
  }
  raw.sort((m, n) => m.cost - n.cost);

  const out: Hall[] = [], tried: Raw[] = [];
  for (const h of raw) {
    if (tried.length > 80 || (out.length >= 12 && tried.length > 30)) break;
    const c = rCenter(h.rects[0]);
    if (tried.some((o) => o.to === h.to && o.from === h.from && o.rects.length === h.rects.length && Math.hypot(rCenter(o.rects[0])[0] - c[0], rCenter(o.rects[0])[1] - c[1]) < 0.5)) continue;
    if (tried.filter((o) => o.to === h.to && o.from === h.from && o.rects.length === h.rects.length).length >= 16) continue;
    tried.push(h);
    const got = shape(near, at, S, trimmed(S, h), cost, R) ?? shape(near, at, S, h, cost, R);
    if (got) out.push(got);
  }
  return out.sort((m, n) => m.cost - n.cost);
}

function trimmed<T extends { rects: Rect[]; to: number; len: number }>(S: Survey, h: T): T {
  const k = S.P.rooms[h.to], [a, b] = h.rects;
  if (!b || !isCore(k)) return h;
  const flat = rw(a) > rd(a), [lo, hi, c0, c1] = flat ? (['x0', 'x1', 'z0', 'z1'] as const) : (['z0', 'z1', 'x0', 'x1'] as const);
  if (Math.abs(a[c0] - k.box[c1]) > 0.1 && Math.abs(a[c1] - k.box[c0]) > 0.1) return h;
  const q = { ...a };
  if (b[hi] >= a[hi] - 0.1 && k.box[lo] + 2.4 < b[lo] && k.box[lo] > a[lo]) q[lo] = k.box[lo];
  else if (b[lo] <= a[lo] + 0.1 && k.box[hi] - 2.4 > b[hi] && k.box[hi] < a[hi]) q[hi] = k.box[hi];
  else return h;
  return { ...h, rects: [q, b], len: h.len - (a[hi] - a[lo] - (q[hi] - q[lo])) };
}

function flush(near: PRoom[], at: (x: number, z: number) => number, S: Survey, r: Rect, cost: number[]): Rect {
  const q = { ...r }, flat = rw(r) > rd(r);
  for (const k of flat ? (['z0', 'z1'] as const) : (['x0', 'x1'] as const)) {
    const sg = k[1] === '0' ? -1 : 1, probe = (t: number, d: number): XZ => (flat ? [r.x0 + rw(r) * t, r[k] + sg * d] : [r[k] + sg * d, r.z0 + rd(r) * t]);
    const m = probe(0.5, -0.1), i = at(m[0], m[1]);
    if (i < 0) continue;
    let d = 0;
    while (d < 1) { const p = probe(0.5, d + 0.05); if (at(p[0], p[1]) !== i) break; d += 0.1; }
    if (d === 0 || d >= 1) continue;
    const b = whole(S.P, S.P.rooms[i]).box, edge = Math.abs(b[k] - (r[k] + sg * d)) < 0.2 ? b[k] : r[k] + sg * d;
    const strip: Rect = { ...r, [k]: edge, [k[0] + (sg < 0 ? '1' : '0')]: r[k] };
    if (near.some((o) => cost[o.i] === Infinity && over(o.box, strip) > 0.1 && split(o.poly, [strip]))) continue;
    q[k] = edge;
  }
  return q;
}

function shape(near: PRoom[], at: (x: number, z: number) => number, S: Survey, h: Omit<Hall, 'cuts' | 'given' | 'way'>, cost: number[], R: Rules): Hall | null {
  const { P } = S, rects = h.rects.map((r) => flush(near, at, S, r, cost)), cuts = new Map<number, Polygon | null>(), given = new Map<number, Polygon>(), taken: Polygon[] = [];
  let c = h.cost;
  for (const r of near) {
    if (!rects.some((q) => overlaps(q, r.box))) continue;
    const parts = split(r.poly, rects);
    if (!parts) continue;
    const got = sum(parts.inside);
    if (got < 0.3 || parts.inside.every((p) => breadth(p) < 0.25)) continue;
    if (cost[r.i] === Infinity) return null;
    const [main, more] = parts.outside;
    let spare = parts.outside.slice(1);
    if (more && polyArea(more) > 4 && breadth(more) > 1) {
      const heir = !r.src.tenant && !r.src.name && (r.kind === 'apartment' || r.kind === 'office' || r.kind === 'open_office')
        ? near.filter((o) => o !== r && o.kind === r.kind && !o.src.tenant && !o.src.name && cost[o.i] < Infinity && !rects.some((q) => over(q, o.box) > 0.5 && split(o.poly, rects)))
          .map((o) => ({ o, len: seams(more, o.poly, 0.1)[0]?.len ?? 0 })).filter((q) => q.len >= 3).sort((m, n) => n.len - m.len)[0] : undefined;
      const one = heir && !given.has(heir.o.i) && join([heir.o.poly, more]);
      if (!heir || !one) return null;
      given.set(heir.o.i, one); spare = spare.slice(1); c += 5;
    }
    const left = main ? polyArea(main) : 0, wide = main ? breadth(main) : 0;
    const say = R.cut(r, left, wide);
    if (!say) return null;
    c += 2;
    if (say === 'drop' || !main) { cuts.set(r.i, null); taken.push(r.poly); c += 6; continue; }
    if (polyArea(main) < rArea(rectOf(main[0])) * 0.85 && r.area > rArea(r.box) * 0.9) c += 4;
    cuts.set(r.i, main); taken.push(...parts.inside, ...spare);
  }
  if (!cuts.size) return null;
  const way = join(taken);
  if (!way || way.length > 1) return null;
  if ((seams(way, P.rooms[h.from].poly, 0.25)[0]?.len ?? 0) < 1.5 || (seams(way, P.rooms[h.to].poly, 0.25)[0]?.len ?? 0) < 1.5) return null;
  if ([...given.keys()].some((i) => cuts.has(i))) return null;
  return { ...h, rects, cuts, given, way, cost: c };
}

function look(like: PRoom | undefined, L: InteriorLayout): Partial<InteriorRoom> {
  if (like?.kind !== 'corridor' && L.finishes?.corridor) return { finish: 'corridor' };
  const out = finishOf(like?.src), worn = like?.src.space;
  if (worn) { out.space = { name: worn.name, kinds: ['corridor'], look: worn.look && { ...worn.look, height: undefined, set: undefined }, surfaces: worn.surfaces, ceilingShape: worn.ceilingShape, light: worn.light }; out.spaceOf = worn.name; }
  return out;
}

export function openOnto(E: Edit, k: Cell, halls: Cell[]) {
  if (k.kind === 'stairs') return !!wellDoor(E, k, halls);
  const best = halls.map((c) => ({ c, s: E.seam(k, c, 0.25) })).filter((q): q is { c: Cell; s: Seam } => !!q.s && q.s.len >= 1.5).sort((m, n) => n.s.len - m.s.len)[0];
  if (!best) return false;
  E.ways = E.ways.filter((q) => q.a !== k.id && q.b !== k.id);
  return E.door(k, best.c, best.s.mid, 1.3, 'door', true);
}

const RANK: Partial<Record<Kind, number>> = { corridor: 0, lobby: 0, hall: 0, concourse: 0, apartment: 1, living: 1, open_office: 1, office: 2, dorm: 2, meeting: 2, storage: 4, mechanical: 5, restroom: 6, bedroom: 8, bathroom: 20, stairs: 20, elevator: 30 };

export function lay(E: Edit, S: Survey, h: Hall, L: InteriorLayout, also: number[], R: Rules): boolean {
  const { P } = S, cell = (i: number) => E.get(P.rooms[i].src.id)!;
  const ends = [cell(h.from), cell(h.to)];
  for (const [i, left] of [...h.cuts, ...h.given]) {
    const c = cell(i), part = partOf(P.rooms[i]);
    if (part) {
      c.src = part.unit;
      const inner = new Set(E.cells.filter((o) => o !== c && o.was && partOf(o.was)?.main === part.main).map((o) => o.id));
      E.cells = E.cells.filter((o) => !inner.has(o.id));
      E.ways = E.ways.map((q) => ({ ...q, a: inner.has(q.a) ? c.id : q.a, b: inner.has(q.b) ? c.id : q.b })).filter((q) => q.a !== q.b);
    }
    if (left) E.shape(c, left);
    else E.drop(c);
  }
  const halls = ends.filter(shared).sort((m, n) => +(n.kind === 'corridor') - +(m.kind === 'corridor'));
  const host = halls.find((c) => c.kind === 'corridor' && !c.src.tenant && !c.src.space?.layout && !c.src.space?.features?.some((g) => g.on || g.size) && !P.links.some((l) => l.room === c.was!.i));
  const grown = host && join([host.poly, h.way]);
  let way: Cell;
  if (host && grown) { E.shape(host, grown); way = host; }
  else {
    const like = halls[0]?.was ?? P.rooms.find((r) => S.hall(r.i) && r.kind === 'corridor');
    way = E.add({ ...look(like, L), id: E.fresh('stairway'), kind: 'corridor' }, h.way, 'corridor');
  }
  for (const c of ends) {
    if (c === way) continue;
    if (isCore(c)) { if (!openOnto(E, c, [way])) return false; continue; }
    const s = seams(h.way, c.poly, 0.25)[0];
    if (!s || !E.door(c, way, s.mid, s.len, 'open')) return false;
  }
  for (const i of also) {
    if (i === h.to) continue;
    const k = cell(i);
    if ((seams(h.way, k.poly, 0.25)[0]?.len ?? 0) < 1.6) bridge(E, k, way, h.cuts);
    if ((E.seam(k, way, 0.25)?.len ?? 0) >= 1.6) openOnto(E, k, [way]);
  }

  const live = E.ways.filter((w) => { const A = E.get(w.a), B = E.get(w.b); return !!A && !!B && ((!A.changed && !B.changed) || (E.seam(A, B, 0.3)?.len ?? 0) >= 1.3); });
  const up = new Map<string, string>(), top = (k: string): string => { const q = up.get(k); return q === undefined ? k : top(q); };
  const tie = (a: string, b: string) => { const x = top(a), y = top(b); if (x !== y) up.set(x, y); };
  for (const w of live) tie(w.a, w.b);
  const mouths = E.ways.filter((q) => (q.a === way.id || q.b === way.id) && q.o.kind === 'open' && ends.some((c) => c.id === q.a || c.id === q.b));
  for (const q of live) {
    const A = E.get(q.a)!, B = E.get(q.b)!;
    if (shared(A) === shared(B) || isCore(A) || isCore(B)) continue;
    const m = mouths.find((o) => (o.a === q.a || o.a === q.b || o.b === q.a || o.b === q.b) && gap(o.at, q.at) < o.o.width / 2 + 1.6);
    const s = m && seams(A.poly, B.poly, 0.3)[0];
    if (!s || s.len < 2.4) continue;
    q.at = along(s, gap(s.a, m.at) > gap(s.b, m.at) ? s.a : s.b, 1.1);
    q.o = { ...q.o, at: E.F.toWorld(q.at[0], q.at[1]), width: Math.min(q.o.width, 1.4) };
  }
  E.ways = live.map((q) => {
    const A = E.get(q.a)!, B = E.get(q.b)!, [h1, o] = shared(A) ? [A, B] : [B, A];
    return o.was && h.cuts.has(o.was.i) && shared(h1) && !shared(o) && q.o.kind === 'door' && q.o.width > 1.8 ? { ...q, o: { ...q.o, width: 1.4 } } : q;
  });
  const rooted = new Set(P.exits.map((x) => P.rooms[x.door.a].src.id));
  const parts = new Map<string, Cell[]>();
  for (const c of E.cells) if (c.was?.reached) parts.set(top(c.id), [...(parts.get(top(c.id)) ?? []), c]);
  const by = E.around(way, 1.5).map((q) => q.c);
  for (const [k, list] of [...parts].sort((m, n) => n[1].length - m[1].length)) {
    if (top(k) === top(way.id) || list.some((c) => rooted.has(c.id) && !h.cuts.has(c.was!.i))) continue;
    const pick = list.filter((c) => by.includes(c) && !isCore(c)).sort((m, n) => (RANK[m.kind] ?? 3) - (RANK[n.kind] ?? 3))[0];
    if (pick) {
      const s = E.seam(pick, way)!;
      if (E.door(pick, way, s.mid, shared(pick) ? s.len : 1.2, shared(pick) ? 'open' : 'door')) tie(pick.id, way.id);
      continue;
    }
    const g = R.group(list[0].was!.i);
    const other = list.flatMap((c) => E.around(c, 1.5).map((q) => ({ c, o: q.c }))).filter((q) => top(q.o.id) === top(way.id) && !isCore(q.o) && ((g && q.o.was && R.group(q.o.was.i) === g) || shared(q.o)))[0];
    if (other && E.door(other.c, other.o)) tie(other.c.id, other.o.id);
  }
  for (const [i, left] of h.cuts) {
    if (!left) continue;
    const c = cell(i);
    if (!by.includes(c) || E.next(c).some(shared) || E.next(c).some((o) => o.was && R.group(i) && R.group(o.was.i) === R.group(i) && E.next(o).some(shared))) continue;
    E.door(c, way, undefined, 1.2);
  }
  return true;
}

function bridge(E: Edit, k: Cell, way: Cell, cuts: Map<number, Polygon | null>) {
  const b = k.box;
  for (const ax of [0, 1] as const) for (const sg of [1, -1]) {
    const A = new Ax(ax, sg), q = A.span(b), u = (q.u0 + q.u1) / 2;
    let d = 0.1;
    while (d < 1.2 && !inPoly(way.poly, ...A.pt(u, q.v1 + d))) d += 0.1;
    if (d >= 1.2) continue;
    const edge = way.poly[0].map((p) => A.v(p)).filter((v) => v > q.v1 && v <= q.v1 + d).sort((m, n) => n - m)[0];
    if (edge === undefined) continue;
    const r = A.rect(q.u0, q.v1, q.u1, edge);
    for (const c of E.cells) {
      if (!c.was || !cuts.get(c.was.i)) continue;
      const parts = split(c.poly, [r]);
      if (!parts || parts.outside.length !== 1 || parts.inside.length !== 1) continue;
      const one = join([way.poly, parts.inside[0]]);
      if (one) { E.shape(c, parts.outside[0]); E.shape(way, one); return; }
    }
  }
}
