import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import { carve, carving, prisms, type Carve, type Prism } from '../carve.ts';
import { inPoly, inRing, segDist } from '../geom.ts';
import { shade, type Buf, type Mat, type Mesher } from '../mesher.ts';
import type { Door, Plan, Wall } from '../plan.ts';
import { inCoreAt } from './staircore-keep.ts';
import { coredOf, onCoreLanding } from './staircore-plan.ts';
import { drawDrum, drumEdges, drumStrip, onDrumStrip } from './tall-drum.ts';
import { hasDrum, hasTall, inTall, tallLaid, tallOf } from './tall-plan.ts';
import { laidOn, wellsOn } from './walkstair-plan.ts';
import { aheadOf, sideOf } from './walkstair-spec.ts';

type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;
const EDGE = 0.12, LIGHT_WELL = 0xf2f3f2;

const cuts = new WeakMap<Plan, Carve | null>();
function carveOf(p: Plan) {
  if (cuts.has(p)) return cuts.get(p)!;
  const t = tallLaid(p);
  if (!t) return null;
  const list: Prism[] = [];
  for (const r of t.rooms) list.push(...prisms(r.poly, Math.max(r.lo, -1.5), Math.min(r.hi, 20)));
  for (const r of t.under) list.push(...prisms(r.poly, -1.5, Math.min(r.hi, -0.005)));
  const zones = t.open.flatMap((o) => prisms([o.ring], -2, 25, 0.25)).map((zone) => ({ zone, prisms: [] as Prism[] }));
  const c = carving(list, zones);
  cuts.set(p, c);
  return c;
}

const uncut = (d: Door) => {
  const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
  d.wall.cuts = d.wall.cuts.filter((c) => !(c.kind === d.kind && t >= c.t0 - 0.01 && t <= c.t1 + 0.01));
};

export function shutTall(p: Plan) {
  if (!hasTall(p.floor)) return;
  const door = (x: number, z: number) => onCoreLanding(p, x, z, 0.1);
  const bad = (d: Door) => !door(d.at[0], d.at[1]) && [-0.4, 0, 0.4].some((s) => [-0.6, -0.3, 0, 0.3, 0.6].some((t) => inTall(p, d.at[0] + d.n[0] * t + d.n[1] * d.w * s, d.at[1] + d.n[1] * t - d.n[0] * d.w * s, 0.05)));
  const shut = new Set([...p.doors, ...p.windows].filter(bad));
  for (const d of shut) uncut(d);
  if (shut.size) {
    p.doors = p.doors.filter((d) => !shut.has(d));
    p.windows = p.windows.filter((d) => !shut.has(d));
    for (const r of p.rooms) { r.doors = r.doors.filter((d) => !shut.has(d)); r.windows = r.windows.filter((d) => !shut.has(d)); }
  }
  for (const w of p.walls) w.cuts = w.cuts.filter((c) => {
    const t = (c.t0 + c.t1) / 2, x = w.a[0] + w.dx * t, z = w.a[1] + w.dz * t;
    return door(x, z) || ![-0.5, 0, 0.5].some((s) => inTall(p, x - w.dz * s, z + w.dx * s, 0.05));
  });
}

export function blockTall(p: Plan) {
  const t = tallLaid(p);
  if (!t?.rooms.length) return;
  for (const r of t.rooms) p.grid.forRect(r.box, (k) => { if (inTall(p, p.grid.cx(k), p.grid.cz(k), 0.1)) { p.block[k] = 1; p.lanes.delete(k); } });
}

export function freeTall(p: Plan) {
  if (!hasTall(p.floor)) return;
  for (const l of p.links) {
    if (!inTall(p, l.at[0], l.at[1]) && !inTall(p, l.spot[0], l.spot[1])) continue;
    const k = p.nearest(l.at[0], l.at[1], 60, (q) => p.free(q) && !!p.reach[q] && !inTall(p, p.grid.cx(q), p.grid.cz(q)) && !onCoreLanding(p, p.grid.cx(q), p.grid.cz(q), 1.5) && !inCoreAt(p, p.grid.cx(q), p.grid.cz(q)));
    if (k < 0) continue;
    l.at = l.spot = p.pt(k); l.room = p.cellRoom[k];
  }
}

export const tallBlocks = (p: Plan, x: number, z: number) => hasTall(p.floor) && inTall(p, x, z, EDGE);

const built = new WeakMap<Plan, { a: XZ; b: XZ }[]>();

export const noteWalls = (p: Plan) => { built.set(p, []); };

export function noteWall(p: Plan, x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number) {
  if (y0 > 0.3 || y0 + h < 1.2) return;
  const c = Math.cos(yaw), s = Math.sin(yaw), [ux, uz, l] = w >= d ? [c, -s, w / 2] : [s, c, d / 2];
  built.get(p)?.push({ a: [x - ux * l, z - uz * l], b: [x + ux * l, z + uz * l] });
}

export const wallBuilt = (p: Plan, x: number, z: number, ux: number, uz: number) => (built.get(p) ?? []).some((q) => runsAlong(q.a, q.b, x, z, ux, uz));
function runsAlong(a: XZ, b: XZ, x: number, z: number, ux: number, uz: number) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (l < 0.01) return false;
  const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, t = (x - a[0]) * dx + (z - a[1]) * dz;
  return Math.abs(dx * ux + dz * uz) > 0.9 && t >= -0.02 && t <= l + 0.02 && Math.abs((z - a[1]) * dx - (x - a[0]) * dz) < 0.3;
}

export function tallSpans(p: Plan, w: Wall, a: number, b: number, off: number): [number, number][] {
  if (!hasTall(p.floor) || hasDrum(p.floor)) return [[a, b]];
  const out = (t: number) => !tallBlocks(p, w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off);
  if (out((a + b) / 2)) return [[a, b]];
  const n = Math.max(1, Math.ceil((b - a) / 0.1)), d = (b - a) / n, list: [number, number][] = [];
  let from = -1;
  for (let k = 0; k <= n; k++) {
    const ok = k < n && out(a + (k + 0.5) * d);
    if (ok && from < 0) from = k;
    if (ok || from < 0) continue;
    if ((k - from) * d > 0.05) list.push([a + from * d, a + k * d]);
    from = -1;
  }
  return list;
}

export function crosses(p: Plan, x: number, z: number, ux: number, uz: number) {
  const over = (at: XZ, n: XZ, width: number) => {
    const a = aheadOf({ at, n }, x, z);
    return a > -0.4 && a < 1 && Math.abs(sideOf({ at, n }, x, z)) < width / 2 + 0.15 && Math.abs(ux * n[0] + uz * n[1]) < 0.8;
  };
  for (const l of laidOn(p)) {
    if (over(l.at, l.n, l.w.width)) return true;
    if (!l.w.level && inRing(l.well, x, z)) return true;
  }
  return (coredOf(p.floor)?.doors ?? []).some((d) => {
    const at = p.frame.toLocal(...d.at), e = p.frame.toLocal(d.at[0] + d.n[0], d.at[1] + d.n[1]);
    return over(at, [e[0] - at[0], e[1] - at[1]], d.width);
  });
}

export function clearTall<T extends { x: number; z: number; w: number; d: number }>(p: Plan, items: T[]): T[] {
  if (!hasTall(p.floor)) return items;
  const drum = hasDrum(p.floor);
  return items.filter((it) => {
    const e = Math.min(it.w, it.d) / 2;
    if (drum && onDrumStrip(p, it.x, it.z, e)) return false;
    return !inTall(p, it.x, it.z, 0.05) && ![[e, 0], [-e, 0], [0, e], [0, -e]].some(([a, b]) => inTall(p, it.x + a, it.z + b, 0.2));
  });
}

function clip(b: Buf, C: Carve) {
  const P = b.pos, keep: number[] = [];
  let hit = false;
  for (let i = 0; i < b.idx.length; i += 3) {
    const A = b.idx[i], B = b.idx[i + 1], D = b.idx[i + 2], parts = carve(C, P, A, B, D);
    if (!parts) { keep.push(A, B, D); continue; }
    hit = true;
    for (const q of parts) {
      const base = b.n;
      for (const [x, y, z, u, v] of q) {
        const w = 1 - u - v, mix = (a: number[], n: number, k: number) => a[A * n + k] * w + a[B * n + k] * u + a[D * n + k] * v;
        b.pos.push(x, y, z);
        b.nor.push(mix(b.nor, 3, 0), mix(b.nor, 3, 1), mix(b.nor, 3, 2));
        b.uv.push(mix(b.uv, 2, 0), mix(b.uv, 2, 1));
        b.col.push(mix(b.col, 3, 0), mix(b.col, 3, 1), mix(b.col, 3, 2));
      }
      for (let k = 1; k + 1 < q.length; k++) keep.push(base, base + k, base + k + 1);
    }
  }
  if (hit) b.idx = keep;
}

export function clipTall(p: Plan, M: Mesher) {
  if (!tallOf(p.floor)) return;
  const C = carveOf(p);
  if (C) for (const b of M.bufs.values()) clip(b, C);
  const D = hasDrum(p.floor) ? drumStrip(p) : null;
  if (D) for (const b of M.bufs.values()) clip(b, D);
}

export function drawTall(p: Plan, M: Mesher, fin: readonly { wall: Mat; wc: number }[], solid: Solid, lamps: { x: number; z: number }[], fixtures: { x: number; z: number }[], low = false, guard?: (a: XZ, b: XZ, out: XZ, h: number) => void, whole: Solid = solid) {
  if (!tallOf(p.floor)) return;
  clipTall(p, M);
  if (!hasTall(p.floor)) return;
  const keep = <T>(list: T[], ok: (q: T) => boolean) => { const left = list.filter(ok); list.length = 0; list.push(...left); };
  keep(lamps, (l) => !inTall(p, ...p.frame.toLocal(l.x, l.z), 0.05));
  keep(fixtures, (l) => !inTall(p, l.x, l.z, 0.05));
  M.place();
  const drum = hasDrum(p.floor);
  if (drum) {
    drawDrum(p, M, whole, low, undefined, true);
    const C = carveOf(p);
    if (C && tallLaid(p)!.rooms.some((r) => r.hall)) for (const b of M.bufs.values()) clip(b, C);
    drawDrum(p, M, whole, low, (id) => Math.max(2.4, wellsOn(p.floor).find((w) => w.id === id)?.height ?? 0));
  }
  for (const e of tallEdges(p)) {
    const f = fin[e.room] ?? fin[0], dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.hypot(dx, dz), h = p.rooms[e.room]?.h ?? p.height;
    const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, yaw = Math.atan2(-dz, dx);
    if (e.sky === undefined && drum) {
      if (!e.out || !guard) continue;
      const dx0 = e.b[0] - e.a[0], dz0 = e.b[1] - e.a[1], n = Math.max(1, Math.ceil(Math.hypot(dx0, dz0) / 0.2)), kept = drumEdges(p);
      const at = (k: number): XZ => [e.a[0] + (dx0 * k) / n, e.a[1] + (dz0 * k) / n];
      let from = -1;
      for (let k = 0; k <= n; k++) {
        const m = at(k + 0.5), open = k < n && !kept.some((q) => segDist(m[0], m[1], q.a, q.b).d < 0.3) && !crosses(p, m[0], m[1], dx0 / len, dz0 / len) && !wallBuilt(p, m[0], m[1], dx0 / len, dz0 / len);
        if (open && from < 0) from = k;
        if (open || from < 0) continue;
        const a = at(from), b = at(k);
        M.quad(f.wall, f.wc, [a[0], 0, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, h, 0]);
        M.quad(f.wall, f.wc, [b[0], 0, b[1]], [a[0] - b[0], 0, a[1] - b[1]], [0, h, 0]);
        guard(a, b, e.out, h);
        from = -1;
      }
      continue;
    }
    if (e.sky === undefined) {
      M.quad(f.wall, shade(f.wc, 0.85), [e.a[0], -0.3, e.a[1]], [dx, 0, dz], [0, 0.3, 0]);
      M.quad(f.wall, shade(f.wc, 0.85), [e.b[0], -0.3, e.b[1]], [-dx, 0, -dz], [0, 0.3, 0]);
      M.quad(f.wall, f.wc, [e.a[0], 0, e.a[1]], [dx, 0, dz], [0, h, 0]);
      M.quad(f.wall, f.wc, [e.b[0], 0, e.b[1]], [-dx, 0, -dz], [0, h, 0]);
    }
    if (e.walled) continue;
    if (drum || !guard || !e.out) solid(mx, 0, mz, len + 0.05, h, 0.15, yaw, GROUP.static, 'interior');
    else guard(e.a, e.b, e.out, h);
  }
  const roof = Math.max(p.height, ...p.rooms.map((r) => r.h)) + 0.5;
  for (const w of tallLaid(p)!.rooms) {
    if (!w.sky) continue;
    const ring = w.poly[0], lo = Math.max(w.lo, -1.5);
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(len / 0.5));
      for (let k = 0; k < n; k++) {
        const x = a[0] + (dx * k) / n, z = a[1] + (dz * k) / n, u = dx / n, v = dz / n;
        const s = inPoly(w.poly, x + u / 2 - (dz / len) * 0.1, z + v / 2 + (dx / len) * 0.1) ? -0.1 : 0.1;
        if (inTall(p, x + u / 2 - (dz / len) * s, z + v / 2 + (dx / len) * s)) continue;
        M.quad('wall_paint', LIGHT_WELL, [x, lo, z], [u, 0, v], [0, roof - lo, 0]);
        M.quad('wall_paint', LIGHT_WELL, [x + u, lo, z + v], [-u, 0, -v], [0, roof - lo, 0]);
      }
    });
  }
}

export function tallEdges(p: Plan) {
  const out: { a: XZ; b: XZ; room: number; walled: boolean; sky?: number; out?: XZ }[] = [];
  const wells = tallLaid(p)?.rooms.filter((t) => t.sky) ?? [], drum = hasDrum(p.floor), solids = built.get(p);
  const closed = (x: number, z: number, ux: number, uz: number, r: Plan['rooms'][number]) => {
    const along = (a: XZ, b: XZ) => runsAlong(a, b, x, z, ux, uz);
    if (solids) return wallBuilt(p, x, z, ux, uz);
    return r.walls.some((w) => {
      const off = w.left < 0 ? 0.15 : w.right < 0 ? -0.15 : 0, at = (t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
      return p.solids(w).some(([a, b]) => !tallBlocks(p, w.a[0] + (w.dx * (a + b)) / 2 - w.dz * off, w.a[1] + (w.dz * (a + b)) / 2 + w.dx * off) && along(at(a), at(b)));
    });
  };
  for (const r of p.rooms) for (const ring of r.poly) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const n = Math.max(1, Math.ceil(len / (drum ? 0.5 : 0.2))), nx = -dz / len, nz = dx / len;
    let from = -1, walled = false, side = 1, sky: number | undefined;
    const end = (k: number) => {
      if (from < 0) return;
      out.push({ a: [a[0] + (dx * from) / n, a[1] + (dz * from) / n], b: [a[0] + (dx * k) / n, a[1] + (dz * k) / n], room: r.i, walled, ...(sky !== undefined && { sky }), out: [nx * side, nz * side] as XZ });
      from = -1;
    };
    for (let k = 0; k < n; k++) {
      const x = a[0] + (dx * (k + 0.5)) / n, z = a[1] + (dz * (k + 0.5)) / n, s = inPoly(r.poly, x + nx * 0.2, z + nz * 0.2) ? -1 : 1;
      const meets = drum ? inTall(p, x + nx * s * 0.4, z + nz * s * 0.4) : [0.2, 0.4].some((d) => inTall(p, x + nx * s * d, z + nz * s * d)) && !crosses(p, x, z, dx / len, dz / len);
      const wall = meets && (drum ? r.walls.some((w) => {
        const t = (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
        return t >= -0.05 && t <= w.len + 0.05 && Math.abs((z - w.a[1]) * w.dx - (x - w.a[0]) * w.dz) < 0.3;
      }) : closed(x, z, dx / len, dz / len, r));
      const well = meets ? wells.find((t) => inPoly(t.poly, x + nx * s * 0.4, z + nz * s * 0.4) || (!drum && inPoly(t.poly, x + nx * s * 0.2, z + nz * s * 0.2)))?.lo : undefined;
      if (from >= 0 && (!meets || wall !== walled || well !== sky || (!drum && s !== side))) end(k);
      if (meets && from < 0) { from = k; walled = wall; sky = well; side = s; }
    }
    end(n);
  });
  return out;
}
