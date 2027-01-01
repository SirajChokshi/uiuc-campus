import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { area, cleanPoly, inPoly, rectOf, segDist, type Rect } from '../geom.ts';
import { HALF, type Cut, type Door, type Exit, type Plan, type Wall } from '../plan.ts';

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const rect = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) });

const square = (p: Polygon) => p.every((r) => r.every((a, i) => { const b = r[(i + 1) % r.length]; return Math.abs(a[0] - b[0]) < 0.03 || Math.abs(a[1] - b[1]) < 0.03; }));

export function combine(p: Polygon, r: Rect, keep: (inP: boolean, inR: boolean) => boolean): Polygon | null {
  if (!square(p)) return null;
  const axis = (ax: number, extra: number[]) => {
    const v = [...p.flat().map((q) => q[ax]), ...extra].sort((a, b) => a - b), out: number[] = [];
    for (const c of v) if (!out.length || c - out[out.length - 1] > 0.03) out.push(c);
    return out;
  };
  const xs = axis(0, [r.x0, r.x1]), zs = axis(1, [r.z0, r.z1]), W = xs.length - 1, H = zs.length - 1, on = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2;
    on[j * W + i] = keep(inPoly(p, x, z), x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) ? 1 : 0;
  }
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && on[j * W + i] === 1;
  const key = (i: number, j: number) => j * (W + 1) + i, next = new Map<number, number[]>();
  const edge = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!at(i, j)) continue;
    if (!at(i, j - 1)) edge(key(i, j), key(i + 1, j));
    if (!at(i + 1, j)) edge(key(i + 1, j), key(i + 1, j + 1));
    if (!at(i, j + 1)) edge(key(i + 1, j + 1), key(i, j + 1));
    if (!at(i - 1, j)) edge(key(i, j + 1), key(i, j));
  }
  const rings: XZ[][] = [];
  while (next.size) {
    const start = next.keys().next().value!, ring: XZ[] = [];
    for (let k = start; ;) {
      ring.push([xs[k % (W + 1)], zs[Math.floor(k / (W + 1))]]);
      const l = next.get(k);
      if (!l) return null;
      const n = l.pop()!;
      if (!l.length) next.delete(k);
      if ((k = n) === start) break;
    }
    rings.push(ring);
  }
  const outer = rings.filter((q) => area(q) > 0);
  return outer.length === 1 ? cleanPoly([outer[0], ...rings.filter((q) => area(q) < 0)], 0.01) : null;
}

const roomOf = (f: InteriorFloor, id: string) => f.rooms.find((r) => r.id === id);

export function hand(f: InteriorFloor, from: string, to: string, r: Rect) {
  const A = roomOf(f, from), B = roomOf(f, to);
  if (!A || !B) return false;
  const a = combine(A.polygon, r, (p, q) => p && !q), b = combine(B.polygon, r, (p, q) => p || q);
  if (!a || !b) return false;
  A.polygon = a; B.polygon = b;
  return true;
}

function openingAt(f: InteriorFloor, at: XZ, kind?: string, most = 1.5): InteriorOpening | undefined {
  let best: InteriorOpening | undefined, d = most;
  for (const o of f.openings) if ((!kind || o.kind === kind) && gap(o.at, at) < d) { d = gap(o.at, at); best = o; }
  return best;
}
export function moveOpening(f: InteriorFloor, from: XZ, to: XZ, more: Partial<InteriorOpening> = {}, kind?: string) {
  const o = openingAt(f, from, kind);
  if (o) Object.assign(o, { at: to }, more);
  return !!o;
}

export function moveCore(f: InteriorFloor, core: InteriorRoom, around: InteriorRoom, by: XZ) {
  const box = rectOf(core.polygon[0]), shift = (p: XZ): XZ => [p[0] + by[0], p[1] + by[1]];
  const inside = (p: XZ, m = 0.05) => p[0] > box.x0 - m && p[0] < box.x1 + m && p[1] > box.z0 - m && p[1] < box.z1 + m;
  const filled = combine(around.polygon, box, (p, q) => p || q), cut = filled && combine(filled, rect(box.x0 + by[0], box.z0 + by[1], box.x1 + by[0], box.z1 + by[1]), (p, q) => p && !q);
  if (!cut) return false;
  around.polygon = cut; core.polygon = core.polygon.map((r) => r.map(shift));
  for (const o of f.openings) if (o.between?.includes(core.id)) o.at = shift(o.at);
  for (const l of f.links ?? []) if (inside(l.at)) l.at = shift(l.at);
  return true;
}

const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const on = (w: Wall, t: number, o = 0): XZ => [w.a[0] + w.dx * t - w.dz * o, w.a[1] + w.dz * t + w.dx * o];
const CLEAR = 0.36 + HALF * 0.6;
const cutAt = (d: Door) => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.kind === d.kind && t > c.t0 - 0.02 && t < c.t1 + 0.02); };

function remark(plan: Plan, w: Wall, t0: number, t1: number) {
  const g = plan.grid, box = rectOf([on(w, t0 - 0.5, -0.6), on(w, t1 + 0.5, 0.6), on(w, t0 - 0.5, 0.6), on(w, t1 + 0.5, -0.6)]);
  const segs: [XZ, XZ][] = [];
  for (const q of plan.walls) {
    const b = rectOf([q.a, q.b]);
    if (b.x0 > box.x1 + 1 || b.x1 < box.x0 - 1 || b.z0 > box.z1 + 1 || b.z1 < box.z0 - 1) continue;
    for (const [a, c] of plan.solids(q)) segs.push([on(q, a), on(q, c)]);
  }
  g.forRect(box, (k) => {
    if (plan.cellRoom[k] < 0 || plan.block[k] === 2) return;
    const x = g.cx(k), z = g.cz(k), hit = segs.some(([a, b]) => segDist(x, z, a, b).d < CLEAR);
    if (hit) { plan.block[k] = 1; plan.lanes.delete(k); } else if (plan.block[k] === 1) plan.block[k] = 0;
  });
  for (const d of plan.doors) {
    if (d.b < 0 || d.at[0] < box.x0 - 1 || d.at[0] > box.x1 + 1 || d.at[1] < box.z0 - 1 || d.at[1] > box.z1 + 1) continue;
    for (let s = -0.6; s <= 0.6; s += g.cell / 2) for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
      const k = g.idx(d.at[0] + d.n[0] * s - d.n[1] * o, d.at[1] + d.n[1] * s + d.n[0] * o);
      if (k >= 0 && (plan.cellRoom[k] === d.a || plan.cellRoom[k] === d.b)) { plan.block[k] = 0; plan.lanes.add(k); }
    }
  }
  if (plan.root >= 0 && !plan.free(plan.root)) plan.root = plan.nearest(...plan.pt(plan.root), 4, (k) => plan.free(k));
  plan.reach = plan.flood(plan.starts());
}

function clearSpan(plan: Plan, w: Wall, t0: number, t1: number, but?: Cut) {
  const hit = w.cuts.filter((c) => c !== but && c.t0 < t1 + 0.1 && c.t1 > t0 - 0.1);
  if (hit.some((c) => c.kind !== 'window')) return false;
  if (!hit.length) return true;
  const gone = (d: Door) => d.wall === w && hit.some((c) => { const t = along(w, d.at); return t >= c.t0 - 0.01 && t <= c.t1 + 0.01; });
  w.cuts = w.cuts.filter((c) => !hit.includes(c));
  plan.windows = plan.windows.filter((d) => !gone(d));
  for (const r of plan.rooms) r.windows = r.windows.filter((d) => !gone(d));
  return true;
}

function wallAt(plan: Plan, p: XZ, ok: (w: Wall) => boolean, most = 1) {
  let best: Wall | undefined, d = most;
  for (const w of plan.walls) { const s = segDist(p[0], p[1], w.a, w.b).d; if (s < d && ok(w)) { d = s; best = w; } }
  return best;
}
const outer = (w: Wall) => (w.left < 0) !== (w.right < 0);

export function moveExit(plan: Plan, x: Exit, to: XZ, width = x.door.w) {
  const d = x.door, c = cutAt(d), p = plan.frame.toLocal(to[0], to[1]), w = wallAt(plan, p, (q) => outer(q) && (q.left === d.a || q.right === d.a) && q.len >= width);
  if (!c || !w) return false;
  const t = Math.min(w.len - width / 2 - 0.1, Math.max(width / 2 + 0.1, along(w, p)));
  if (!clearSpan(plan, w, t - width / 2, t + width / 2, c)) return false;
  const old = d.wall, o0 = c.t0, o1 = c.t1;
  old.cuts = old.cuts.filter((q) => q !== c);
  c.t0 = t - width / 2; c.t1 = t + width / 2; w.cuts.push(c);
  const sg = w.left >= 0 ? 1 : -1;
  d.wall = w; d.at = on(w, t); d.n = [-w.dz * sg, w.dx * sg]; d.w = width;
  remark(plan, old, o0, o1); remark(plan, w, c.t0, c.t1);
  x.spot = plan.spotNear(d.at[0] + d.n[0] * 1.5, d.at[1] + d.n[1] * 1.5, d.a, 4) ?? [d.at[0] + d.n[0], d.at[1] + d.n[1]];
  delete x.land; delete x.look;
  return true;
}

export function addExit(plan: Plan, at: XZ, width: number, out: Entrance, h = 2.4): Exit | null {
  const p = plan.frame.toLocal(at[0], at[1]), w = wallAt(plan, p, (q) => outer(q) && q.len >= width + 0.2);
  if (!w) return null;
  const t = Math.min(w.len - width / 2 - 0.1, Math.max(width / 2 + 0.1, along(w, p)));
  if (!clearSpan(plan, w, t - width / 2, t + width / 2)) return null;
  const sg = w.left >= 0 ? 1 : -1, a = Math.max(w.left, w.right), hh = Math.min(h, plan.rooms[a].h);
  w.cuts.push({ t0: t - width / 2, t1: t + width / 2, y0: 0, y1: hh, kind: 'exit' });
  const d: Door = { at: on(w, t), n: [-w.dz * sg, w.dx * sg], w: width, h: hh, kind: 'exit', a, b: -1, wall: w, gap: 0 };
  plan.doors.push(d); plan.rooms[a].doors.push(d);
  remark(plan, w, t - width / 2, t + width / 2);
  const x: Exit = { door: d, spot: plan.spotNear(d.at[0] + d.n[0] * 1.5, d.at[1] + d.n[1] * 1.5, a, 4) ?? [d.at[0] + d.n[0], d.at[1] + d.n[1]], out };
  plan.exits.push(x);
  return x;
}

export function openBetween(plan: Plan, a: string, b: string, at: XZ, most = 3) {
  const A = plan.rooms.find((r) => r.src.id === a), B = plan.rooms.find((r) => r.src.id === b), p = plan.frame.toLocal(at[0], at[1]);
  if (!A || !B) return false;
  let any = false;
  for (const w of plan.walls) {
    if (!((w.left === A.i && w.right === B.i) || (w.left === B.i && w.right === A.i)) || w.gap || segDist(p[0], p[1], w.a, w.b).d > most) continue;
    const drop = (d: Door) => d.wall === w;
    plan.doors = plan.doors.filter((d) => !drop(d)); A.doors = A.doors.filter((d) => !drop(d)); B.doors = B.doors.filter((d) => !drop(d));
    const h = Math.min(A.h, B.h), left = w.left === A.i, sg = left ? 1 : -1;
    w.cuts = [{ t0: 0, t1: w.len, y0: 0, y1: h, kind: 'open' }];
    const d: Door = { at: on(w, w.len / 2), n: [-w.dz * sg, w.dx * sg], w: w.len, h, kind: 'open', a: A.i, b: B.i, wall: w, gap: 0 };
    plan.doors.push(d); A.doors.push(d); B.doors.push(d);
    remark(plan, w, 0, w.len);
    any = true;
  }
  return any;
}
