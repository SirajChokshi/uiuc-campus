import type { Building, Entrance, Polygon, Prop, XZ } from '../../core/data.ts';
import type { InteriorsEntrance } from '../interiors/api.ts';
import { Edge, Kit, clean, edgesOf, inPoly, rect, type Door, type DoorOpts, type Mat, type Side, type V3, M } from './kit.ts';

export type Box4 = [x0: number, z0: number, x1: number, z1: number];

export interface Model {
  key: string;
  name: string;
  ref: Box4;
  match: RegExp;
  ids?: string[];
  alias?: string[];
  absorbs?: XZ[];
  site?: boolean;
  rigid?: boolean;
  datum?: XZ;
  doors?: { at: XZ; main?: boolean }[];
  landings?: { at: XZ; y: number; out: XZ }[];
  noDoor?: XZ[];
  ownDoors?: boolean;
  doorStyle?: DoorOpts;
  view?: XZ;
  range?: number;
  ownCollision?: boolean;
  ownsStorefronts?: string[] | true;
  height: number;
  build(k: Kit, s: Site): void;
}

export interface Site {
  model: Model;
  building: Building | null;
  poly: Polygon;
  edges: Edge[];
  doors: Door[];
  surveyed: boolean;
  ground(x: number, z: number): number;
  facing(side: Side, minLen?: number): Edge[];
  near(x: number, z: number): Edge;
  inside(x: number, z: number): boolean;
  hasProp(kind: string, x: number, z: number, r: number): boolean;
  restDoors(k: Kit, o?: DoorOpts): void;
  adopt<T extends Edge[] | Record<string, Edge>>(edges: T, tol?: number): T;
  shell(k: Kit, m: Mat, y: number, top?: Mat | null): void;
}

export interface PlaceArgs { poly: Polygon | null; at: XZ | null; baseY: number; entrances: Entrance[]; building: Building | null; props: Prop[] }

export interface Placement {
  args: PlaceArgs;
  site: Site;
  origin: [number, number, number];
  depth: number;
  toWorld(p: XZ): XZ;
  ghost(p: XZ): boolean;
  strays: XZ[];
  sx: number; sz: number; sy: number;
  radius: number;
}

export function bbox(r: XZ[]): Box4 {
  const b: Box4 = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); }
  return b;
}

export const OSM: Record<string, string[]> = {
  illini_union: ['osm:way/137475374'], foellinger: ['osm:way/49898803'], altgeld: ['osm:way/220347991'],
  memorial_stadium: ['osm:relation/1952939', 'osm:way/144183176'], state_farm_center: ['osm:way/899034633'],
  grainger: ['osm:way/137624140'], main_library: ['osm:relation/1860882'], krannert: ['osm:way/138183445'],
  beckman: ['osm:way/138520025'], mcfarland: ['osm:way/137475345'], observatory: ['osm:way/137475356'],
  harker_hall: ['osm:way/60921443'], lincoln_hall: ['osm:relation/11741953'], engineering_hall: ['osm:way/137624122'], armory: ['osm:way/138183432'],
};

export function place(model: Model, poly: Polygon | null, at: XZ | null, baseY: number, entrances: Entrance[], terrain: (x: number, z: number) => number, building: Building | null = null, props: Prop[] = []): Placement {
  const args: PlaceArgs = { poly, at, baseY, entrances, building, props: [] };
  const [rx0, rz0, rx1, rz1] = model.ref, rw = rx1 - rx0, rd = rz1 - rz0, rcx = (rx0 + rx1) / 2, rcz = (rz0 + rz1) / 2;
  let cx = at?.[0] ?? rcx, cz = at?.[1] ?? rcz, sx = 1, sz = 1, surveyed = !poly;
  if (poly) {
    const b = bbox(poly[0]);
    cx = (b[0] + b[2]) / 2; cz = (b[1] + b[3]) / 2;
    sx = Math.max(b[2] - b[0], 0.5) / rw; sz = Math.max(b[3] - b[1], 0.5) / rd;
    surveyed = Math.hypot(cx - rcx, cz - rcz) < Math.max(12, 0.2 * Math.max(rw, rd)) && ((sx > 0.8 && sx < 1.25 && sz > 0.8 && sz < 1.25) || (!!model.rigid && sx > 0.5 && sx < 2 && sz > 0.5 && sz < 2));
    if (surveyed && Math.abs(sx - 1) < 0.12 && Math.abs(sz - 1) < 0.12 && Math.hypot(cx - rcx, cz - rcz) < 8) { cx = rcx; cz = rcz; sx = sz = 1; }
    if (model.rigid) {
      const u = surveyed || model.site ? 1 : Math.min(Math.max(Math.min(sx, sz), 0.5), 2);
      sx = sz = u;
    }
  }
  const sy = model.rigid ? sx : 1;
  const toA = ([x, z]: XZ): XZ => [rcx + (x - cx) / sx, rcz + (z - cz) / sz];
  let P: Polygon = poly && !(model.rigid && model.site) ? poly.map((r) => clean(r.map(toA))) : [rect(...model.ref)];
  if (P[0].length < 3) P = [rect(...model.ref)];
  P = [P[0], ...P.slice(1).filter((r) => r.length >= 3)];
  const edges = edgesOf(P), outer = edges.slice(0, P[0].length);
  const toW = (x: number, z: number): XZ => [cx + (x - rcx) * sx, cz + (z - rcz) * sz];
  const hs: number[] = [];
  for (const e of outer) for (let u = 0; u < e.len; u += Math.max(4, e.len / 12)) hs.push(terrain(...toW(...e.at(u, 1))));
  hs.sort((a, b) => a - b);
  if (model.datum) baseY = terrain(...toW(...model.datum));
  else if (building && !(baseY > hs[0] - 0.25 && baseY < hs[hs.length - 1] + 0.25)) baseY = Math.min(Math.max(Number.isFinite(baseY) ? baseY : hs[0], hs[0]), hs[hs.length - 1]);
  const depth = Math.max(3, baseY - hs[0] + 1.5);
  const near = (x: number, z: number, dir?: XZ) => {
    let best = edges[0], bd = Infinity;
    for (const e of outer) {
      const u = Math.min(Math.max(e.u(x, z), 0), e.len), p = e.at(u);
      let d = Math.hypot(p[0] - x, p[1] - z);
      if (dir) d += (1 - (dir[0] * e.nx + dir[1] * e.nz)) * 1.5;
      if (e.len < 1.5) d += 1;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  };
  const ghost = (p: XZ) => surveyed && !!model.noDoor?.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 3);
  const fixed = building?.provenance?.overridden?.some((f) => f.startsWith('entrances'));
  const ownDoors = !!model.ownDoors && surveyed && !fixed;
  const kept = ownDoors ? [] : entrances.filter((e) => !ghost(toA(e.at)));
  if (kept.length || ownDoors) entrances = kept;
  const want = (model.doors?.find((d) => d.main) ?? model.doors?.[0])?.at;
  const override = !!want && surveyed && !model.ids && !fixed && entrances.length > 0;
  const src: { p: XZ; dir?: XZ; main: boolean; name?: string; kind?: string }[] = entrances.length
    ? entrances.map((e) => ({ p: toA(e.at), dir: Number.isFinite(e.yaw) ? [-Math.sin(e.yaw), -Math.cos(e.yaw)] : undefined, main: !!e.main && !override, name: e.name, kind: e.kind }))
    : (model.doors ?? []).map((d) => ({ p: d.at, main: !!d.main }));
  const doors: Door[] = [];
  for (const e of src) {
    if (e.kind && /ramp/i.test(e.kind)) continue;
    const edge = near(e.p[0], e.p[1], e.dir), u = Math.min(Math.max(edge.u(e.p[0], e.p[1]), 0), edge.len);
    const p = edge.at(u);
    const gap = Math.hypot(p[0] - e.p[0], p[1] - e.p[1]);
    if (gap > 2 && edges.slice(outer.length).some((h) => { const q = h.at(Math.min(Math.max(h.u(e.p[0], e.p[1]), 0), h.len)); return Math.hypot(q[0] - e.p[0], q[1] - e.p[1]) < gap; })) continue;
    const twin = doors.find((d) => Math.hypot(d.at[0] - p[0], d.at[1] - p[1]) < 2.5);
    if (twin) { twin.main ||= e.main; continue; }
    const d: Door = { edge, u, main: e.main, name: e.name, kind: e.kind, done: false, at: p, home: edge, raw: e.p };
    edge.doors.push(d); doors.push(d);
  }
  if (doors.length && !doors.some((d) => d.main)) {
    const w = want ?? doors[0].at, off = (d: Door) => Math.hypot(d.at[0] - w[0], d.at[1] - w[1]);
    let best = doors.reduce((a, b) => (off(b) < off(a) ? b : a));
    if (override && off(best) > 10) {
      const edge = near(w[0], w[1]), u = Math.min(Math.max(edge.u(w[0], w[1]), 0), edge.len);
      best = { edge, u, main: true, done: false, at: edge.at(u), home: edge };
      edge.doors.push(best); doors.unshift(best);
    }
    best.main = true;
  }
  const span = Math.max(rw * sx, rd * sz) / 2 + 40;
  for (const q of props) if (q.at && Math.abs(q.at[0] - cx) < span && Math.abs(q.at[1] - cz) < span && q.kind !== 'tree') args.props.push(q);
  const nearby = args.props.map((q) => ({ kind: q.kind, at: toA(q.at) }));
  const site: Site = {
    model, building, poly: P, edges, doors, surveyed,
    ground: (x, z) => (terrain(cx + (x - rcx) * sx, cz + (z - rcz) * sz) - baseY) / sy,
    facing: (side, minLen = 0) => edges.filter((e) => e.side === side && e.len >= minLen).sort((a, b) => b.len - a.len),
    near: (x, z) => near(x, z),
    inside: (x, z) => inPoly(P, x, z),
    hasProp: (kind, x, z, r) => nearby.some((q) => q.kind === kind && Math.hypot(q.at[0] - x, q.at[1] - z) < r),
    restDoors: (k, o) => { for (const d of doors) if (!d.done) k.door(d, o ?? model.doorStyle); },
    adopt(es, tol = 4) {
      const list: Edge[] = Array.isArray(es) ? es : Object.values(es);
      for (const d of doors) {
        if (d.done) continue;
        let best: Edge | null = null, bd = tol;
        for (const e of list) {
          const u = e.u(d.at[0], d.at[1]);
          if (u < 0 || u > e.len || e.nx * d.edge.nx + e.nz * d.edge.nz < 0.5) continue;
          const p = e.at(u), dd = Math.hypot(p[0] - d.at[0], p[1] - d.at[1]);
          if (dd < bd) { bd = dd; best = e; }
        }
        if (!best) continue;
        d.edge.doors = d.edge.doors.filter((q) => q !== d);
        d.edge = best; d.u = best.u(d.at[0], d.at[1]); best.doors.push(d);
      }
      return es;
    },
    shell: (k, m, y, top = M.membrane) => k.prism(m, P, -3, y, top),
  };
  return { args, site, strays: [], ghost: (p) => ownDoors || ghost(toA(p)), origin: [cx, baseY, cz], depth, toWorld: ([x, z]) => toW(x, z), sx, sz, sy, radius: Math.hypot(rw * sx, rd * sz) / 2 };
}

export function defaultEntrances(pl: Placement): InteriorsEntrance[] {
  const doors = pl.strays.length && pl.site.doors.some((d) => d.raw) ? (pl.site.model.doors ?? []).map((d) => ({ at: d.at, home: pl.site.near(...d.at), main: !!d.main })) : pl.site.doors;
  const list: InteriorsEntrance[] = doors.map((d) => ({ at: pl.toWorld(d.home.at(Math.min(Math.max(d.home.u(d.at[0], d.at[1]), 0), d.home.len), 1)), yaw: Math.atan2(-d.home.nx, -d.home.nz), main: d.main }));
  if (pl.site.surveyed) for (const { at, y, out } of pl.site.model.landings ?? []) list.push({ at: pl.toWorld(at), yaw: Math.atan2(-out[0], -out[1]), main: false, doorY: pl.origin[1] + y * pl.sy });
  return list;
}

export type Cast = (o: [number, number, number], d: [number, number, number], max: number) => number;

const DOWN: V3 = [0, -1, 0], UP: V3 = [0, 1, 0];
const RAISED = 1, HIGHEST = 8;
const CLIMB = 0.42, STRIDE = 0.5;

function leadsDown(step: (x: number, z: number, y: number, dx: number, dz: number, len: number) => number, terrain: (x: number, z: number) => number, x: number, z: number, y: number, ux: number, uz: number): boolean {
  const go = (x: number, z: number, y: number, dx: number, dz: number, far: number, turns: XZ[] = []): boolean => {
    for (let i = 0; i < far / STRIDE; i++) {
      y = step(x, z, y, dx, dz, STRIDE);
      if (Number.isNaN(y)) return false;
      x += dx * STRIDE; z += dz * STRIDE;
      if (y - terrain(x, z) < 0.3) return true;
      if (i % 3 === 2 && turns.some(([tx, tz]) => go(x, z, y, tx, tz, 25))) return true;
    }
    return false;
  };
  const fwd: XZ = [ux, uz], left: XZ = [-uz, ux], right: XZ = [uz, -ux];
  return [fwd, left, right].some(([dx, dz]) => go(x, z, y, dx, dz, 30))
    || go(x, z, y, ...left, 15, [fwd]) || go(x, z, y, ...right, 15, [fwd]) || go(x, z, y, ...fwd, 12, [left, right]);
}

export function usableEntrances(pl: Placement, src: Entrance[], cast: Cast, terrain: (x: number, z: number) => number): InteriorsEntrance[] {
  const main = pl.site.doors.find((d) => d.main);
  const real = src.filter((e) => !pl.ghost(e.at) && !pl.strays.some((q) => Math.hypot(q[0] - e.at[0], q[1] - e.at[1]) < 0.05));
  if (real.length || pl.site.model.ownDoors || pl.strays.length) src = real;
  let list: InteriorsEntrance[] = src.length ? src : defaultEntrances(pl), pick: Entrance | null = null;
  if (src.length && main) {
    const mp = pl.toWorld(main.raw ?? main.at), off = (e: Entrance) => Math.hypot(e.at[0] - mp[0], e.at[1] - mp[1]);
    pick = main.raw ? src.reduce((a, b) => (off(b) < off(a) ? b : a)) : defaultEntrances(pl)[0];
    if (!main.raw) list = [pick, ...src];
  }
  return fitEntrances(list, pick, pl.origin[1], cast, terrain);
}

export function fitEntrances(list: InteriorsEntrance[], pick: Entrance | null, base: number, cast: Cast, terrain: (x: number, z: number) => number): InteriorsEntrance[] {
  const REACH = 8;
  const floor = (x: number, z: number, top: number) => { const g = terrain(x, z), t = cast([x, top, z], DOWN, top - g + 0.5); return t < Infinity ? Math.max(g, top - t) : g; };
  const step = (x: number, z: number, y: number, dx: number, dz: number, len: number) => {
    if (cast([x, y + CLIMB + 0.03, z], [dx, 0, dz], len) < Infinity) return NaN;
    const nx = x + dx * len, nz = z + dz * len, ny = Math.max(terrain(nx, nz), y + CLIMB - cast([nx, y + CLIMB, nz], DOWN, 2 * CLIMB));
    return Math.abs(ny - y) <= CLIMB + 0.01 ? ny : NaN;
  };
  const headroom = ([x, z]: XZ, y: number) => cast([x, y + 0.1, z], UP, 1.8) === Infinity;

  return list.map((e) => {
    const out: InteriorsEntrance = !pick || !!e.main === (e === pick) ? e : { ...e, main: e === pick };
    if (!Number.isFinite(e.yaw)) return out;
    const dx = -Math.sin(e.yaw), dz = -Math.cos(e.yaw);
    const ahead = (d: number): XZ => [e.at[0] + dx * d, e.at[1] + dz * d];

    const onLanding = (d: number, y: number, given: boolean): InteriorsEntrance | null => {
      let wall = d, sill = y;
      while (wall > -1.5) {
        const ny = step(...ahead(wall), y, -dx, -dz, 0.25);
        if (Number.isNaN(ny)) break;
        wall -= 0.25; y = ny;
        if (wall > -0.1) sill = y;
      }
      let at = e.at;
      if (wall >= 1.25 || (wall < -0.25 && floor(...ahead(0.7), sill + 0.6) < sill - 1.2)) { at = ahead(wall + 0.3); sill = y; }
      if (!given) {
        if (sill - terrain(...at) < RAISED) return null;
        const [x, z] = ahead(wall + 0.1);
        if (!leadsDown(step, terrain, x, z, y, dx, dz)) return null;
      }
      return { ...out, at, doorY: Math.round(sill * 100) / 100 };
    };

    if (typeof e.doorY === 'number' && Number.isFinite(e.doorY)) {
      for (let d = 0.5; d <= REACH; d += 0.5) {
        const p = ahead(d), y = floor(...p, e.doorY + 0.6);
        if (Math.abs(y - e.doorY) <= 0.6 && headroom(p, y)) return onLanding(d, y, true)!;
      }
      return out;
    }


    for (const d of [0.5, 2]) {
      const p = ahead(d), g = terrain(...p), floors: number[] = [];
      for (let top = g + HIGHEST; ; ) {
        const hit = cast([p[0], top, p[1]], DOWN, top - g - 0.25);
        if (hit === Infinity) break;
        top -= hit;
        if (top - g < 0.5) { floors.length = 0; break; }
        floors.unshift(top); top -= 0.05;
      }
      for (const y of floors) {
        const r = headroom(p, y) ? onLanding(d, y, false) : null;
        if (r) return r;
      }
      if (d < 1 && !floors.length && cast([p[0], g + 0.5, p[1]], UP, 80) === Infinity) break;
    }

    let best = Infinity;
    for (const side of [0, 1.5, -1.5]) {
      const sx = e.at[0] + dx * REACH - dz * side, sz = e.at[1] + dz * REACH + dx * side;
      let y = floor(sx, sz, Math.max(terrain(sx, sz), base, terrain(e.at[0], e.at[1])) + 3), depth = REACH;
      if (cast([sx, y + 1.2, sz], UP, 80) < Infinity) return out;
      const STEP = 0.5;
      while (depth > 0) {
        const x = e.at[0] + dx * depth - dz * side, z = e.at[1] + dz * depth + dx * side;
        if (cast([x, y + 0.45, z], [-dx, 0, -dz], STEP) < Infinity) break;
        depth -= STEP;
        y = floor(x - dx * STEP, z - dz * STEP, y + 0.45);
      }
      if (depth < 1.5) return out;
      best = Math.min(best, depth);
    }
    return { ...out, at: ahead(best + 0.3) };
  });
}

export function floorOver(e: InteriorsEntrance, p: { x: number; y: number; z: number }, cast: Cast, terrain: (x: number, z: number) => number): number | undefined {
  const y = e.doorY;
  if (y === undefined || y - p.y < RAISED) return undefined;
  const dx = -Math.sin(e.yaw), dz = -Math.cos(e.yaw), rx = p.x - e.at[0], rz = p.z - e.at[1], ahead = rx * dx + rz * dz;
  if (ahead < 0 || ahead > 12 || Math.abs(rz * dx - rx * dz) > 2) return undefined;
  let f = y;
  for (let d = Math.min(0.6, ahead); ; d = Math.min(ahead, d + STRIDE)) {
    const t = cast([p.x + dx * (d - ahead), f + 0.6, p.z + dz * (d - ahead)], DOWN, 1.4);
    if (t === Infinity) return undefined;
    f += 0.6 - t;
    if (d >= ahead) break;
  }
  return f - Math.max(p.y, terrain(p.x, p.z)) > RAISED ? f : undefined;
}

export function buildModel(pl: Placement, lod: number): Kit {
  const { site } = pl, m = site.model;
  let seed = 7;
  for (const ch of m.key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const k = new Kit(lod, seed);
  for (const e of site.edges) e.doors = [];
  k.groundAt = site.ground;
  k.drape = !m.ids;
  for (const d of site.doors) {
    d.done = false; d.edge = d.home; d.u = d.edge.u(d.at[0], d.at[1]); d.edge.doors.push(d);
  }
  m.build(k, site);
  site.restDoors(k);
  if (!m.ownCollision) k.solidPrism(site.poly, -3, m.height);
  if (lod === 2) k.seatRamps();
  const rcx = (m.ref[0] + m.ref[2]) / 2, rcz = (m.ref[1] + m.ref[3]) / 2;
  const tf = (a: number[]) => { for (let i = 0; i < a.length; i += 3) { a[i] = (a[i] - rcx) * pl.sx; a[i + 1] *= pl.sy; a[i + 2] = (a[i + 2] - rcz) * pl.sz; } };
  if (pl.depth > 3) for (const a of [k.buf.pos, k.col.pos, k.clear.pos]) for (let i = 1; i < a.length; i += 3) if (a[i] <= -2.9) a[i] -= pl.depth - 3;
  tf(k.buf.pos); tf(k.col.pos); tf(k.clear.pos);
  if (pl.sx !== pl.sz) {
    const n = k.buf.nor;
    for (let i = 0; i < n.length; i += 3) {
      const x = n[i] / pl.sx, y = n[i + 1] / pl.sy, z = n[i + 2] / pl.sz, l = Math.hypot(x, y, z) || 1;
      n[i] = x / l; n[i + 1] = y / l; n[i + 2] = z / l;
    }
  }
  const one = (p: [number, number, number]) => { tf(p); return p; };
  for (const s of k.signs) s.p.forEach(one);
  for (const l of k.lamps) one(l.p);
  return k;
}
