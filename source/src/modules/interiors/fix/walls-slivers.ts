
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { fixed } from '../climb/clear-b-doors.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { cleanPoly, inPoly, polyArea, segDist, straighten } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { union } from './foyers-geom.ts';

const WIDE = 0.75;
const LEAST = 0.4;

export interface Sliver { poly: Polygon; sides: [XZ, XZ][]; len: number; w: number }

export function sliversOf(poly: Polygon): Sliver[] {
  const ring = straighten(poly[0], 0.02), n = ring.length, out: Sliver[] = [];
  if (n < 6) return out;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], c = ring[(i + 2) % n], d = ring[(i + 3) % n];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), w = Math.hypot(c[0] - b[0], c[1] - b[1]), l3 = Math.hypot(d[0] - c[0], d[1] - c[1]);
    if (w > WIDE || w < 0.02 || Math.min(l1, l3) < LEAST) continue;
    const ux = (b[0] - a[0]) / l1, uz = (b[1] - a[1]) / l1, vx = (d[0] - c[0]) / l3, vz = (d[1] - c[1]) / l3;
    if (ux * vx + uz * vz > -0.995 || Math.abs(ux * (c[0] - b[0]) + uz * (c[1] - b[1])) > 0.05) continue;
    const len = Math.min(l1, l3), mx = (b[0] + c[0]) / 2, mz = (b[1] + c[1]) / 2;
    if (!inPoly(poly, mx - ux * len * 0.5, mz - uz * len * 0.5)) continue;
    const p: XZ = [b[0] - ux * len, b[1] - uz * len], q: XZ = [c[0] + vx * len, c[1] + vz * len];
    const m = cleanPoly([[p, b, c, q]], 0.005);
    if (m) out.push({ poly: m, sides: [[p, b], [b, c], [c, q]], len, w });
  }
  return out;
}

const pliable = (r: PRoom) => !fixed(r) && !r.src.unit && !r.src.verified && r.kind !== 'stairs' && r.kind !== 'elevator' && r.kind !== 'reserved' && r.kind !== 'garage'
  && !(r.src.space && !r.src.spaceOf && !r.src.space.shared && !r.src.space.derived) && !r.src.space?.stair && (r.src.space?.spanLevels ?? 1) <= 1;

function cutOff(poly: Polygon, s: Sliver): Polygon | null {
  const [p] = s.sides[0], q = s.sides[2][1], b = s.sides[1][0], c = s.sides[1][1];
  const ring = straighten(poly[0], 0.02), i = ring.findIndex((v, k) => v[0] === b[0] && v[1] === b[1] && ring[(k + 1) % ring.length][0] === c[0] && ring[(k + 1) % ring.length][1] === c[1]);
  if (i < 0) return null;
  const out: XZ[] = [];
  for (let k = 0; k < ring.length; k++) {
    if (k === i) out.push(p, q);
    else if (k !== (i + 1) % ring.length) out.push(ring[k]);
  }
  const m = cleanPoly([out, ...poly.slice(1)], 0.01);
  return m && Math.abs(polyArea(poly) - polyArea(m) - polyArea(s.poly)) < 0.05 ? m : null;
}

const corners = (m: Polygon) => m.reduce((n, r) => n + straighten(r, 0.02).length, 0);
const twins = (p: Plan) => p.walls.filter((w) => w.gap).length;
const slivers = (p: Plan) => p.rooms.reduce((n, r) => n + sliversOf(r.poly).length, 0);

export function trimSlivers(L: InteriorLayout, p: Plan, build: () => Plan): Plan {
  const f = p.floor, status = L.provenance?.status;
  if (status === 'fixture' || status === 'verified' || fitSkips(L.buildingId) || (f as { curated?: unknown }).curated || p.root < 0) return p;
  const known = new Set(f.rooms), shape = new Map<number, Polygon>();
  const of = (i: number) => shape.get(i) ?? p.rooms[i].poly;
  const movable = (r: PRoom) => known.has(r.src) && pliable(r) && !p.links.some((l) => l.room === r.i);
  const taken = new Set<number>();
  for (const r of p.rooms) {
    if (!movable(r) || taken.has(r.i)) continue;
    for (let round = 0; round < 4; round++) {
      let done = false;
      for (const s of sliversOf(of(r.i))) {
        if (r.doors.some((d) => s.sides.some(([a, b]) => segDist(d.at[0], d.at[1], a, b).d < d.w / 2 + 0.1 && segDist(d.at[0], d.at[1], a, b).d < 0.3))) continue;
        const share = new Map<number, number>();
        for (const [a, b] of [s.sides[0], s.sides[2]]) {
          const ux = (b[0] - a[0]) / s.len, uz = (b[1] - a[1]) / s.len;
          for (let t = 0.1; t < s.len; t += 0.2) for (const sg of [1, -1]) {
            const x = a[0] + ux * t - uz * sg * 0.1, z = a[1] + uz * t + ux * sg * 0.1, o = p.roomAt(x, z);
            if (o >= 0 && o !== r.i) share.set(o, (share.get(o) ?? 0) + 0.2);
          }
        }
        const rest = cutOff(of(r.i), s);
        if (!rest || polyArea(rest) < 3) continue;
        const cands = [...share].filter(([o, len]) => len >= s.len * 0.8 && movable(p.rooms[o]) && (p.rooms[o].src.tenant ?? '') === (r.src.tenant ?? '')).sort((x, y) => y[1] - x[1]);
        for (const [o] of cands) {
          const u = union([of(o), s.poly]);
          if (u.length !== 1 || Math.abs(polyArea(u[0]) - polyArea(of(o)) - polyArea(s.poly)) > 0.1) continue;
          if (u[0].length > of(o).length || corners(u[0]) > corners(of(o)) || sliversOf(u[0]).length > sliversOf(of(o)).length) continue;
          shape.set(r.i, rest); shape.set(o, u[0]); taken.add(o);
          done = true;
          break;
        }
        if (done) break;
      }
      if (!done) break;
    }
  }
  if (!shape.size) return p;
  const was = f.rooms, by = new Map([...shape].map(([i, m]) => [p.rooms[i].src, m]));
  f.rooms = was.map((s) => { const m = by.get(s); return m ? { ...s, polygon: p.frame.polyToWorld(m) } : s; });
  try {
    const q = build(), open = new Set(q.rooms.filter((r) => r.reached).map((r) => r.src.id));
    const same = q.links.length >= p.links.length && q.exits.length === p.exits.length && p.exits.every((e) => q.exits.some((o) => Math.hypot(o.door.at[0] - e.door.at[0], o.door.at[1] - e.door.at[1]) < 0.5));
    if (same && twins(q) <= twins(p) && q.walls.length <= p.walls.length && slivers(q) < slivers(p) && p.rooms.every((r) => !r.reached || open.has(r.src.id))) return q;
  } catch (err) { console.warn(`[interiors] could not trim slivers in ${L.buildingId}`, err); }
  f.rooms = was;
  return p;
}
