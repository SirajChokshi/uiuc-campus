import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import { isCampusGarage } from '../fixes/campus-center-garage.ts';
import { hasCampus } from '../fixes/pc-campus.ts';
import { at, edgeAB, pt2, type MeshBuf } from '../mesh.ts';
import type { City, Door, Model } from '../model.ts';
import type { Edge } from '../poly.ts';

const cities = new WeakMap<Model, City>();
export const noteWays = (city: City, m: Model) => { cities.set(m, city); };

export const authored = (m: Model) => !!m.site || hasCampus(m) || isCampusGarage(m.b);
export const groundAt = (m: Model, [x, z]: XZ) => cities.get(m)?.groundY(x, z) ?? m.base;

export const doorFace = (o: Door): Edge => (o.seat ? edgeAB(pt2(o.wall.e, 0, o.seat), pt2(o.wall.e, o.wall.e.len, o.seat)) : o.wall.e);
export const along = (e: Edge, [x, z]: XZ): [number, number] => { const dx = x - e.a[0], dz = z - e.a[1]; return [dx * e.tx + dz * e.tz, dx * e.nx + dz * e.nz]; };

const atGrade = (r: Road) => !r.bridge && !r.tunnel && r.kind !== 'rail' && r.tags?.indoor !== 'yes' && !(Number(r.layer ?? 0) > 0);

export function open(m: Model, p: XZ, r: number) {
  if (m.inWay?.(p[0], p[1])) return false;
  for (const o of m.doors ?? []) {
    const [s, d] = along(doorFace(o), p);
    if (d > -0.5 - r && d < 3 + o.rise * 2 + r && Math.abs(s - o.s) < Math.max(0.45, o.w / 2) + 0.15 + r) return false;
  }
  return !cities.get(m)?.geo.roadsNear(p[0], p[1], 16, atGrade).some((h) => {
    const drive = isDrivable(h.road), half = (h.road.width > 0 ? h.road.width : drive ? 4 : 1.5) / 2;
    return h.dist < (drive ? half : Math.min(0.4, half)) + r;
  });
}

export interface Bump { e: Edge; s0: number; s1: number; d: number; y0: number; y1: number;   lo?: number; hi?: number;   firm?: boolean }

const RUN = 3;
const LEAST = 2;
const DIP = 0.25;
const JOIN = 7;

export function layBumps(col: MeshBuf, m: Model, bumps: Bump[]) {
  const walls = new Map<Edge, Bump[]>();
  for (const b of bumps) { const l = walls.get(b.e); if (l) l.push(b); else walls.set(b.e, [b]); }
  for (const [e, list] of walls) {
    list.sort((a, b) => a.s0 - b.s0);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      if (b.s0 < a.s1) { list.splice(i - 1, 2, { ...a, s1: Math.max(a.s1, b.s1), d: Math.max(a.d, b.d), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), ...(a.firm || b.firm ? { firm: true } : {}) }); i--; }
    }
    const free = (b: Bump, s: number, d: number) => open(m, pt2(e, s, d / 2), d / 2);
    let run: Bump[] = [];
    const flush = () => { if (run.length) outline(col, e, run, free); run = []; };
    for (const b of list) {
      const a = run[run.length - 1];
      if (a) {
        const gap = b.s0 - a.s1, d = Math.max(a.d, b.d);
        let join = gap < JOIN && b.s0 <= (a.hi ?? Infinity) && a.s1 >= (b.lo ?? -Infinity) && Math.abs(a.y0 - b.y0) < 1.5;
        for (let s = a.s1 + 0.25; join && s < b.s0; s += 0.5) join = free(a, s, d);
        if (!join) flush();
      }
      run.push(b);
    }
    flush();
  }
}

function outline(col: MeshBuf, e: Edge, run: Bump[], free: (b: Bump, s: number, d: number) => boolean) {
  const y0 = Math.min(...run.map((b) => b.y0)), y1 = Math.max(...run.map((b) => b.y1));
  const end = (b: Bump, side: number): [number, number] => {
    const edge = side < 0 ? b.s0 : b.s1, want = b.d * RUN, limit = side < 0 ? Math.max(0, b.lo ?? 0) : Math.min(e.len, b.hi ?? e.len);
    let room = Math.max(0, Math.min(want, (limit - edge) * side));
    for (let t = 0.2; t <= room + 0.01; t += 0.2) if (!free(b, edge + side * t, b.d * (1 - t / want))) { room = t - 0.2; break; }
    const cut = Math.min(want - room, (b.s1 - b.s0) * 0.5);
    return [edge + side * room, edge - side * cut];
  };
  const last = run[run.length - 1], [f0, a0] = end(run[0], -1), [f1, a1] = end(last, 1);
  const drop = (b: Bump) => { if (b.firm) bevel(col, e, b, free); };
  if (a0 - f0 < run[0].d * LEAST) { drop(run[0]); if (run.length > 1) outline(col, e, run.slice(1), free); return; }
  if (f1 - a1 < last.d * LEAST) { drop(last); if (run.length > 1) outline(col, e, run.slice(0, -1), free); return; }
  const P: [number, number][] = [[f0, 0]];
  run.forEach((b, i) => {
    const n = run[i + 1];
    P.push([i ? b.s0 : a0, b.d], [n ? b.s1 : a1, b.d]);
    if (n && n.s0 > b.s1) P.push([(b.s1 + n.s0) / 2, Math.max(0, (b.d + n.d) / 2 - ((n.s0 - b.s1) / 2) * DIP)]);
  });
  P.push([f1, 0]);
  const line: [number, number][] = [];
  for (const p of P) {
    const b = line[line.length - 1], a = line[line.length - 2];
    if (b && Math.abs(p[0] - b[0]) < 1e-3 && Math.abs(p[1] - b[1]) < 1e-3) continue;
    if (a && Math.abs(a[1] - p[1]) < 1e-3 && Math.abs(b[1] - p[1]) < 1e-3) line.pop();
    line.push(p);
  }
  strip(col, e, line, y0, y1);
}

function strip(col: MeshBuf, e: Edge, line: [number, number][], y0: number, y1: number) {
  for (let i = 1; i < line.length; i++) {
    const [s, o] = line[i - 1], [t, q] = line[i];
    const ds = -(q - o), dout = Math.max(0, t - s);
    col.faceTo([at(e, s, y0, o), at(e, t, y0, q), at(e, t, y1, q), at(e, s, y1, o)], e.tx * ds + e.nx * dout, 0, e.tz * ds + e.nz * dout);
  }
}

function bevel(col: MeshBuf, e: Edge, b: Bump, free: (b: Bump, s: number, d: number) => boolean) {
  const c = (b.s0 + b.s1) / 2, half = Math.max(0.05, (b.s1 - b.s0) / 2 - b.d / 2);
  const side = (k: number) => {
    const edge = c + k * half;
    let run = Math.max(0, Math.min(b.d, k < 0 ? edge : e.len - edge));
    for (let t = 0.1; t <= run; t += 0.1) if (!free(b, edge + k * t, b.d * (1 - t / b.d))) { run = t - 0.1; break; }
    return edge + k * run;
  };
  strip(col, e, [[side(-1), 0], [c - half, b.d], [c + half, b.d], [side(1), 0]], b.y0, b.y1);
}
