
import type { XZ } from '../../../core/data.ts';
import type { Carving, Cell, Doorway, Outline, Way } from '../gen/apartments-layout.ts';
import { clamp, inPoly, rd, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, Plan, PRoom } from '../plan.ts';

export interface Opening { at: XZ; n: XZ; w: number }
type Seg = [XZ, XZ];

const off = (o: Opening, a: number, s = 0): XZ => [o.at[0] + o.n[0] * a - o.n[1] * s, o.at[1] + o.n[1] * a + o.n[0] * s];
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function crossing(o: Opening, p: XZ, q: XZ): number | null {
  const a = (p[0] - o.at[0]) * o.n[0] + (p[1] - o.at[1]) * o.n[1], b = (q[0] - o.at[0]) * o.n[0] + (q[1] - o.at[1]) * o.n[1];
  if (a >= 0 || b <= 0) return null;
  const t = a / (a - b), x = p[0] + (q[0] - p[0]) * t - o.at[0], z = p[1] + (q[1] - p[1]) * t - o.at[1];
  return -x * o.n[1] + z * o.n[0];
}
const through = (o: Opening, p: XZ, q: XZ) => { const s = crossing(o, p, q); return s !== null && Math.abs(s) < o.w / 2 - 0.06; };

function crosses(p: XZ, q: XZ, [a, b]: Seg) {
  const side = (u: XZ, v: XZ, w: XZ) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  return side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0;
}

export function onlookers(way: Opening, free: (p: XZ) => boolean = () => true): XZ[] {
  const out: XZ[] = [];
  for (const back of [0.7, 1.3]) for (const s of [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4]) {
    const p = off(way, -back, s);
    if (free(p)) out.push(p);
  }
  return out;
}

export function inside(r: Rect): XZ[] {
  const out: XZ[] = [];
  for (const u of [0.2, 0.5, 0.8]) for (const v of [0.2, 0.5, 0.8]) out.push([r.x0 + rw(r) * u, r.z0 + rd(r) * v]);
  return out;
}

export interface Watch { way: Opening; eyes: XZ[] }

export function exposure(watch: Watch[], door: Opening, spots: XZ[], walls: Seg[] = []): number {
  let seen = 0, all = 0;
  for (const { way, eyes } of watch) for (const e of eyes) for (const t of spots) {
    all++;
    if (through(way, e, t) && through(door, e, t) && !walls.some((w) => crosses(e, t, w))) seen++;
  }
  return all ? seen / all : 0;
}

export const HIDDEN = 0.012;

function fromStep(watch: Watch[], door: Opening, spots: XZ[], walls: Seg[]) {
  let seen = 0, all = 0;
  for (const { way } of watch) {
    const e = off(way, 0.4);
    for (const t of spots) { all++; if (through(door, e, t) && !walls.some((w) => crosses(e, t, w))) seen++; }
  }
  return all ? seen / all : 0;
}

function choices(cut: Carving, o: Outline, id: number, cell: Cell): Doorway[] {
  const out: Doorway[] = [];
  const shared = (x: number, z: number) => cut.owner(x, z) === 0 && inPoly(o.poly, x, z);
  const others = cut.rooms.filter((c, i) => i !== id - 1 && !c.host).map((c) => c.door);
  for (const q of cut.seams) {
    if (!((q.left === id && q.right === 0) || (q.right === id && q.left === 0))) continue;
    const len = dist(q.a, q.b);
    if (len < 1.3) continue;
    const dx = (q.b[0] - q.a[0]) / len, dz = (q.b[1] - q.a[1]) / len, sg = q.left === id ? 1 : -1;
    const n: XZ = [Math.round(-dz * sg) + 0, Math.round(dx * sg) + 0];
    const span = n[1] ? rw(cell.rect) : rd(cell.rect), deep = n[1] ? rd(cell.rect) : rw(cell.rect);
    if (span < deep && deep < 2.7 && span < 2.2) continue;
    for (const w of new Set([Math.min(cell.door.w, clamp(len - 0.45, 1, 1.3)), 1])) {
      const gap = Math.min(0.2, (len - w) / 2);
      for (const end of [0, 1]) {
        const dir = end ? -1 : 1, c = end ? len - gap - w / 2 : gap + w / 2;
        const d: Doorway = { at: [q.a[0] + dx * c, q.a[1] + dz * c], n, along: [Math.round(dx * dir) + 0, Math.round(dz * dir) + 0], w };
        let ok = true;
        for (const s of [-w / 2 + 0.1, 0, w / 2 - 0.1]) {
          for (const a of [0.15, 0.6, 1.0, 1.3]) if (!shared(...off(d, -a, s))) ok = false;
          for (const a of [0.15, 0.8, 1.4]) if (cut.owner(...off(d, a, s)) !== id) ok = false;
        }
        if (!ok) continue;
        if (others.some((b) => dist(off(b, -0.6), off(d, -0.6)) < 1.1 && dist(b.at, d.at) < 1.6)) continue;
        out.push(d);
      }
    }
  }
  return out;
}

export function screenBaths(cut: Carving, o: Outline): Carving {
  const ways: Way[] = o.ways.filter((w) => w.w <= 4);
  if (!ways.length) return cut;
  const watch: Watch[] = ways.map((way) => ({ way, eyes: onlookers(way, (p) => !inPoly(o.poly, p[0], p[1])) }));
  let changed = false;
  const rooms = cut.rooms.map((cell, i) => {
    if (cell.use !== 'bathroom' || cell.host) return cell;
    const id = i + 1, spots = inside(cell.rect);
    const walls: Seg[] = cut.seams.filter((q) => q.left !== id && q.right !== id).map((q) => [q.a, q.b]);
    const now = exposure(watch, cell.door, spots, walls);
    if (now <= HIDDEN) return cell;
    const cost = (d: Doorway, e = exposure(watch, d, spots, walls)) => {
      const alongX = Math.abs(d.n[1]) > 0.5, span = alongX ? rw(cell.rect) : rd(cell.rect), across = alongX ? rd(cell.rect) : rw(cell.rect);
      return e * 10 + fromStep(watch, d, spots, walls) * 0.25 + (span > across ? 0 : 0.08) + (1.3 - d.w) * 0.2;
    };
    let best = cell.door, bc = cost(cell.door, now) - 0.05;
    for (const d of choices(cut, o, id, cell)) {
      const c = cost(d);
      if (c < bc) { bc = c; best = d; }
    }
    if (best === cell.door) return cell;
    changed = true;
    return { ...cell, door: best };
  });
  return changed ? { ...cut, rooms } : cut;
}

export function seenFromHall(plan: Plan, r: PRoom, d: Door): number {
  const m = plan.rooms[d.b];
  if (r.kind !== 'bathroom' || !m || m.kind !== 'apartment' || d.kind !== 'door' || d.w > 1.9) return 0;
  const watch: Watch[] = [];
  for (const q of m.doors) {
    const o = plan.rooms[q.a === m.i ? q.b : q.a];
    if (!o || q.w > 4 || !isCirculation(o.kind)) continue;
    const way: Opening = { at: q.at, n: q.a === m.i ? q.n : [-q.n[0], -q.n[1]], w: q.w };
    watch.push({ way, eyes: onlookers(way, (p) => plan.roomAt(p[0], p[1]) === o.i) });
  }
  if (!watch.length) return 0;
  const spots = inside(r.inner);
  if (exposure(watch, d, spots) <= HIDDEN) return 0;
  const walls: Seg[] = [];
  for (const w of m.walls) {
    if (w.left === r.i || w.right === r.i) continue;
    for (const [a, b] of plan.solids(w)) walls.push([[w.a[0] + w.dx * a, w.a[1] + w.dz * a], [w.a[0] + w.dx * b, w.a[1] + w.dz * b]]);
  }
  return exposure(watch, d, spots, walls);
}
