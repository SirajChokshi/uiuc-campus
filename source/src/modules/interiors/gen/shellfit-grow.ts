
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom, InteriorsEntrance } from '../api.ts';
import { edgeDist, inPoly, nearestEdge, rPoly, rectOf, type Rect } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, frameFor, groundFloor, isBackstage } from '../plan.ts';
import { doorY } from '../threshold.ts';
import type { Cover } from './overhang-shells.ts';
import { HEADROOM, outdoors, type Roofs } from './shellfit-ceilings.ts';

const ASTRAY = 8, DEEP = 16;
const NARROW = 2.5, WIDE = 8, LARGEST = 80;
const BRIDGE = 2.5;
const STEP = 0.25;

const solid = (r: InteriorRoom) => r.kind !== 'void';
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const reach = (f: InteriorFloor, [x, z]: XZ) => f.rooms.reduce((m, r) => (solid(r) ? Math.min(m, inPoly(r.polygon, x, z) ? 0 : edgeDist(r.polygon, x, z)) : m), Infinity);
const street = (e: Entrance) => (!e.kind || e.kind === 'storefront') && !/tunnel|bridge|link|connect|walkway|passage|loft|\bvia\b/i.test(e.name ?? '');

interface Host { r: InteriorRoom; at: XZ; yaw: number; side: keyof Rect; cost: number }

function hostOf(R: Roofs, L: InteriorLayout, f: InteriorFloor, box: Rect): Host | null {
  const F = R.E.frame, near = f.rooms.filter((r) => solid(r) && !r.unit && !outdoors(r) && !isBackstage(normKind(r.kind, L.kind)));
  let best: Host | null = null;
  const sides: [keyof Rect, XZ, XZ, XZ][] = [
    ['x0', [box.x0, box.z0], [box.x0, box.z1], [-1, 0]], ['x1', [box.x1, box.z0], [box.x1, box.z1], [1, 0]],
    ['z0', [box.x0, box.z0], [box.x1, box.z0], [0, -1]], ['z1', [box.x0, box.z1], [box.x1, box.z1], [0, 1]],
  ];
  for (const [side, a, c, n] of sides) {
    const len = gap(a, c);
    for (let t = 1; t <= len - 1 + 1e-6; t += 0.5) {
      const p: XZ = [a[0] + ((c[0] - a[0]) * t) / len, a[1] + ((c[1] - a[1]) * t) / len];
      for (let d = -0.5; d <= BRIDGE; d += STEP) {
        const w = F.toWorld(p[0] + n[0] * d, p[1] + n[1] * d), r = f.rooms.find((q) => inPoly(q.polygon, w[0], w[1]));
        if (!r) continue;
        if (!near.includes(r)) break;
        const e = nearestEdge(r.polygon, w[0], w[1]), [nx, nz] = [e.nx * F.c - e.nz * F.s, e.nx * F.s + e.nz * F.c];
        if (nx * n[0] + nz * n[1] < 0.95) break;
        const cost = Math.max(0, d) + (isCirculation(normKind(r.kind, L.kind)) ? 0 : 1.5) + Math.abs(t - len / 2) * 0.1;
        if (!best || cost < best.cost) best = { r, at: [e.x, e.z], yaw: yawFromDir(e.nx, e.nz), side, cost };
        break;
      }
    }
  }
  return best;
}

export function growHalls(R: Roofs, L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, cover: Cover | null, others: Polygon[] = []) {
  const { E } = R, F = E.frame, ground = groundFloor(L);
  const floorOf = (e: Entrance) => (generated ? ground : entryFloor(L, ents, e, b.entrances));
  const was = ents.map(floorOf);
  for (const e of ents) {
    const f = floorOf(e);
    if (f.basement || f.level < 0 || f.under?.length || !street(e) || ((e as InteriorsEntrance).level ?? 0) < 0) continue;
    const far = reach(f, e.at), sill = doorY(e);
    if (far < 1.5 || far > DEEP || (sill !== undefined && Math.abs(sill - (b.baseY || 0) - f.y) > 2.5)) continue;

    const [ox, oz] = yawForward(e.yaw || 0), at = F.toLocal(e.at[0], e.at[1]), ahead = F.toLocal(e.at[0] - ox, e.at[1] - oz);
    const dx = ahead[0] - at[0], dz = ahead[1] - at[1], alongX = Math.abs(dx) > Math.abs(dz), s = Math.sign(alongX ? dx : dz) || 1;
    const pt = (d: number, w: number): XZ => (alongX ? [at[0] + s * d, at[1] + w] : [at[0] + w, at[1] + s * d]);
    const open = (cover?.regions ?? []).filter((q) => q.top - f.y >= HEADROOM).flatMap((q) => q.rects);
    const taken = (p: XZ) => { const [x, z] = F.toWorld(p[0], p[1]); return f.rooms.some((r) => inPoly(r.polygon, x, z)); };
    const free = (d: number, w: number) => {
      const p = pt(d, w), k = E.grid.idx(p[0], p[1]);
      if (k < 0 || E.top[k] < f.y + HEADROOM) return false;
      const [x, z] = F.toWorld(p[0], p[1]);
      if (others.some((o) => inPoly(o, x, z)) || f.rooms.some((r) => inPoly(r.polygon, x, z))) return false;
      if (!open.length) return true;
      const [u, v] = cover!.frame.toLocal(x, z);
      return !open.some((q) => u > q.x0 && u < q.x1 && v > q.z0 && v < q.z1);
    };

    let d0 = 0.5;
    while (d0 < 2 && !free(d0, 0)) d0 += STEP;
    let d1 = d0;
    while (d1 < DEEP && free(d1 + STEP, 0)) d1 += STEP;
    if (d1 - d0 < NARROW || d1 >= DEEP) continue;
    const spread = (side: number) => {
      let w = 0;
      for (; w < WIDE; w += STEP) {
        let ok = true;
        for (let d = d0 + 0.5; d <= d1 - 0.25 && ok; d += 0.5) ok = free(d, side * (w + STEP));
        if (!ok) break;
      }
      return side * w;
    };
    let w0 = spread(-1), w1 = spread(1);
    const most = Math.min(WIDE, LARGEST / (d1 - d0));
    if (w1 - w0 > most) { w0 = Math.max(w0, Math.min(-most / 2, w1 - most)); w1 = w0 + most; }
    if (w1 - w0 < NARROW) continue;
    const box = rectOf([pt(d0, w0), pt(d1, w1)]);
    const host = hostOf(R, L, f, box);
    if (!host) continue;
    const [hx, hz] = F.toLocal(host.at[0], host.at[1]);
    box[host.side] = host.side[0] === 'x' ? hx : hz;
    let over = 0;
    for (let x = box.x0 + 0.4; x < box.x1 - 0.3; x += 0.5) for (let z = box.z0 + 0.4; z < box.z1 - 0.3; z += 0.5) if (taken([x, z])) over++;
    if (over > 2) continue;

    let id = `${f.level}.hall`;
    while (f.rooms.some((r) => r.id === id)) id += '_';
    const i = L.floors.indexOf(f), build = () => new Plan(L, i, b, frameFor(f, footprintOf(b)), ents, generated);
    const lost = (p: Plan) => p.rooms.filter((r) => !r.reached).length;
    const walk = (p: Plan) => p.exits.reduce((m, x) => ([x.out, ...(x.also ?? [])].some((q) => q?.at && gap(q.at, e.at) < 0.1) ? Math.min(m, gap(p.frame.toWorld(...x.spot), e.at)) : m), Infinity);
    const old = build();
    if (walk(old) <= ASTRAY) continue;
    const had = { lost: lost(old), links: old.links.length }, before = { rooms: f.rooms, openings: f.openings };
    f.rooms = [...f.rooms, { id, name: 'Entrance hall', kind: 'vestibule', polygon: F.polyToWorld(rPoly(box)) }];
    f.openings = [...f.openings,
      { at: F.toWorld(...pt(d0, 0)), yaw: e.yaw || 0, width: Math.min(1.8, w1 - w0 - 0.6), kind: 'exit' },
      { at: host.at, yaw: host.yaw, width: 1.4, kind: 'door', between: [id, host.r.id] }];
    let ok = ents.every((q, n) => floorOf(q) === was[n]);
    if (ok) {
      const p = build(), hall = p.rooms.find((r) => r.src.id === id);
      ok = !!hall?.reached && hall.doors.some((d) => d.b >= 0) && walk(p) <= ASTRAY / 2 + 1 && lost(p) <= had.lost && p.links.length >= had.links;
    }
    if (!ok) Object.assign(f, before);
  }
}
