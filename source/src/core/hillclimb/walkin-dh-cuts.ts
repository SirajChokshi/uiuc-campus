

import type { Area, Bounds, Building, Prop, Road, TerrainGrid, XZ } from '../data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, sampleTerrain, yawForward } from '../geo.ts';

type Y = number | 'grade';
type Pt = [number, number] | [number, number, Y];
type Wall = 'concrete' | 'brick' | 'stone' | 'glazed' | 'bank' | 'none';
type Rail = 'rail' | 'balustrade' | 'parapet' | 'none';

export interface GroundCutEntry {
  id?: string; kind: 'pit' | 'stairs' | 'ramp';
  polygon?: XZ[]; path?: Pt[]; width?: number;
  y?: Y; depth?: number; from?: Y; to?: Y;
  build?: 'floor' | 'model';
  surface?: string; wall?: Wall; rail?: Rail; railHeight?: number;
  open?: XZ[][]; drop?: string | string[]; drive?: boolean;
  steps?: number;
}
export interface LaidCuts { id: string; building: string; cuts: (Omit<GroundCutEntry, 'drop' | 'steps'> & { id: string; build: 'floor' | 'model' })[] }

export const CUT_SITE = 'grounds:cut:';
export const CUT_DEPTH = 4, CUT_AREA = 1500, CUT_COUNT = 12;
export const CUT_REACH = 30;
const MIN_DEPTH = 0.1, MIN_WIDTH = 0.8, MAX_WIDTH = 30, MAX_POINTS = 200, MAX_PATH = 40;
const UNDER = 12, UNDER_OTHER = 1.5;
const RAMP = 0.5, STAIR = 0.9;
const DOOR_NEAR = 1.5, DOOR_SIDE = 0.6, DOOR_RISE = 1, MARGIN = 0.5;

const FIELDS = ['id', 'kind', 'polygon', 'path', 'width', 'y', 'depth', 'from', 'to', 'build', 'surface', 'wall', 'rail', 'railHeight', 'open', 'drop', 'drive', 'steps'];
const WALLS = ['concrete', 'brick', 'stone', 'glazed', 'bank', 'none'], RAILS = ['rail', 'balustrade', 'parapet', 'none'];

export interface CutSite {
  b: Building; terrain?: TerrainGrid;
  attempt(label: string, fn: () => string | void): void;
  no(why: string): never;
  place(ring: XZ[]): void;
  ways(q: Bounds): Road[];
  shells(q: Bounds): Building[];
  kept(q: Bounds): Area[];
  taken(ring: XZ[]): boolean;
  find(id: string): { roads: Road[]; area?: Area; prop?: Prop };
  mayDrop(p: Prop): boolean;
  drop(layer: 'roads' | 'areas' | 'props', id: string): void;
  add(site: LaidCuts): void;
  clear(ring: XZ[]): void;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]);
const isY = (v: unknown): v is Y => num(v) || v === 'grade';
const span = (a: readonly [number, number, ...unknown[]], b: readonly [number, number, ...unknown[]]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const inside = (r: XZ[], x: number, z: number) => inPolygon([r], x, z);
const fmt = (x: number, z: number) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;

function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
const edgeDist = (r: XZ[], x: number, z: number) => { let d = Infinity; for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(x, z, r[j], r[i])); return d; };

export function stripOf(p: XZ[], half: number, grow = 0): XZ[] {
  const n = p.length, dirs: XZ[] = [];
  for (let i = 0; i < n - 1; i++) { const l = span(p[i], p[i + 1]) || 1; dirs.push([(p[i + 1][0] - p[i][0]) / l, (p[i + 1][1] - p[i][1]) / l]); }
  const L: XZ[] = [], R: XZ[] = [];
  p.forEach((q, i) => {
    const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(n - 2, i)];
    let mx = -(a[1] + b[1]), mz = a[0] + b[0];
    const l = Math.hypot(mx, mz);
    if (l < 1e-6) { mx = -a[1]; mz = a[0]; } else { mx /= l; mz /= l; const k = Math.min(2, 1 / Math.max(0.2, mx * -a[1] + mz * a[0])); mx *= k; mz *= k; }
    const e = i === 0 ? -grow : i === n - 1 ? grow : 0, w = half + grow, x = q[0] + a[0] * e, z = q[1] + a[1] * e;
    L.push([x - mx * w, z - mz * w]); R.push([x + mx * w, z + mz * w]);
  });
  return [...L, ...R.reverse()];
}

function grown(r: XZ[], d: number): XZ[] {
  const n = r.length, s = ringArea(r) > 0 ? 1 : -1;
  const N = r.map((a, i) => { const b = r[(i + 1) % n], l = span(a, b) || 1; return [((b[1] - a[1]) / l) * s, (-(b[0] - a[0]) / l) * s]; });
  return r.map((p, i) => { const u = N[(i + n - 1) % n], v = N[i], k = d / Math.max(0.4, 1 + u[0] * v[0] + u[1] * v[1]); return [p[0] + (u[0] + v[0]) * k, p[1] + (u[1] + v[1]) * k] as XZ; });
}

function samples(r: XZ[]): XZ[] {
  const q = boundsOf(r), step = Math.max(0.5, Math.sqrt(((q.maxX - q.minX) * (q.maxZ - q.minZ)) / 1500)), out: XZ[] = [];
  for (let x = q.minX + step / 2; x < q.maxX; x += step) for (let z = q.minZ + step / 2; z < q.maxZ; z += step) if (inside(r, x, z)) out.push([x, z]);
  return out;
}

function splitAt(r: XZ[], ends: XZ[]): XZ[] {
  const out: XZ[] = [];
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], len = span(a, b), ux = (b[0] - a[0]) / (len || 1), uz = (b[1] - a[1]) / (len || 1);
    const ts = ends.filter((p) => segDist(p[0], p[1], a, b) < 0.4).map((p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uz).filter((t) => t > 0.05 && t < len - 0.05).sort((m, n) => m - n);
    out.push(a);
    let last = 0;
    for (const t of ts) if (t - last > 0.05) { out.push([a[0] + ux * t, a[1] + uz * t]); last = t; }
  });
  return out;
}

type Laid = LaidCuts['cuts'][number];
const median = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];

export function unfitCuts(cuts: readonly Laid[], grade: (x: number, z: number) => number): Map<string, string> {
  const bad = new Map<string, string>();
  for (const c of cuts) {
    const pts: XZ[] = c.polygon ?? c.path!.map(([x, z]) => [x, z]);
    const ring = c.polygon ?? stripOf(pts, c.width! / 2), rim = ring.map(([x, z]) => grade(x, z)), top = Math.max(...rim);
    const given = [c.y, c.from, c.to, ...(c.path ?? []).map((p) => p[2])].filter(num);
    if (c.y === undefined && c.depth !== undefined) given.push(median(pts.map(([x, z]) => grade(x, z))) - c.depth);
    if (!given.length) continue;
    const low = Math.min(...given), deep = top - low;
    if (deep > CUT_DEPTH + 0.005) bad.set(c.id, `${deep.toFixed(2)} m deep below grade ${top.toFixed(2)}; the limit is ${CUT_DEPTH} m`);
    else if (c.polygon && deep < 0.05) bad.set(c.id, `floor ${low.toFixed(2)} is not below grade ${top.toFixed(2)}`);
    else if (c.path && c.y === undefined && c.depth === undefined) {
      const n = pts.length, ends = [c.from ?? c.path[0][2], c.to ?? c.path[n - 1][2]];
      const ys = c.path.map((p, i) => { const v = i === 0 ? ends[0] : i === n - 1 ? ends[1] : p[2]; return v === 'grade' ? grade(p[0], p[1]) : v; });
      let run = 0, last = -1;
      for (let i = 0; i < n; i++) {
        if (i) run += span(pts[i - 1], pts[i]);
        if (ys[i] === undefined) continue;
        const most = c.kind === 'stairs' ? STAIR : RAMP;
        if (last >= 0 && run > 0 && Math.abs(ys[i]! - ys[last]!) / run > most + 1e-6) { bad.set(c.id, `${c.kind} steeper than ${most * 100}% between points ${last} and ${i}`); break; }
        last = i; run = 0;
      }
    }
  }
  return bad;
}

export interface CutDoor { at: XZ; yaw: number; width?: number; y?: number }

export function openBefore(c: Laid, doors: readonly CutDoor[], grade?: (x: number, z: number) => number) {
  if (c.build === 'floor' && c.wall !== 'none') {
    const ring = c.polygon ?? stripOf(c.path!.map(([x, z]): XZ => [x, z]), c.width! / 2);
    const given = [c.y, c.from, c.to, ...(c.path ?? []).map((p) => p[2])].filter(num);
    if (!given.length && c.depth !== undefined && grade) given.push(median(ring.map(([x, z]) => grade(x, z))) - c.depth);
    for (const e of doors) {
      if (!isPt(e?.at) || !num(e.yaw)) continue;
      if (num(e.y) && given.length && (e.y < Math.min(...given) - DOOR_RISE || e.y > Math.max(...given) + DOOR_RISE)) continue;
      const [fx, fz] = yawForward(e.yaw), [x, z] = e.at;
      if (![0.5, 1, DOOR_NEAR].some((d) => inside(ring, x + fx * d, z + fz * d))) continue;
      const half = (e.width ?? 1.4) / 2 + DOOR_SIDE;
      for (let k = 0; k < ring.length; k++) {
        const p = ring[k], r = ring[(k + 1) % ring.length], len = span(p, r);
        if (len < 0.05) continue;
        const ux = (r[0] - p[0]) / len, uz = (r[1] - p[1]) / len;
        if (Math.abs(ux * fx + uz * fz) > 0.6) continue;
        const t = (x - p[0]) * ux + (z - p[1]) * uz, off = (p[0] - x) * fx + (p[1] - z) * fz + t * (ux * fx + uz * fz);
        if (Math.abs(off) > DOOR_NEAR || t + half < 0 || t - half > len) continue;
        const at = (s: number): XZ => [p[0] + ux * s, p[1] + uz * s];
        (c.open ??= []).push([at(Math.max(0, t - half)), at(Math.min(len, t + half))]);
      }
    }
  }
  if (c.polygon && c.open?.length) c.polygon = splitAt(c.polygon, c.open.flatMap((l) => [l[0], l[l.length - 1]]));
}

export function layCuts(list: unknown, S: CutSite) {
  const { no, b } = S;
  if (!Array.isArray(list)) return no('"cuts" must be a list');
  if (list.length > CUT_COUNT) return no(`"cuts" has more than ${CUT_COUNT} entries`);
  const site: LaidCuts = { id: CUT_SITE + b.id, building: b.id, cuts: [] };
  const grade = S.terrain?.heights?.length ? (x: number, z: number) => sampleTerrain(S.terrain!, x, z) : undefined;
  let used = 0;
  const rings: XZ[][] = [];
  list.forEach((v, i) => S.attempt(`cuts[${i}]`, () => {
    if (!isObj(v)) return no('expected {"kind": "pit", "polygon": [...], "y": ...}');
    for (const k of Object.keys(v)) if (!FIELDS.includes(k)) no(`unknown field "${k}"`);
    const kind = v.kind;
    if (kind !== 'pit' && kind !== 'stairs' && kind !== 'ramp') return no('"kind" is pit, stairs or ramp');
    if (v.id !== undefined && (typeof v.id !== 'string' || !v.id)) no('"id" is a name');
    const id = `${site.id}/${(v.id as string | undefined) ?? i}`;
    if (site.cuts.some((c) => c.id === id)) no(`"id" ${String(v.id)} is used twice`);
    const build = v.build ?? 'floor';
    if (build !== 'floor' && build !== 'model') return no('"build" is "floor" or "model"; the site draws the surfaces');
    const c: Laid = { id, kind, build };
    for (const k of ['y', 'from', 'to'] as const) if (v[k] !== undefined) { if (!isY(v[k])) no(`"${k}" is a world height or "grade"`); c[k] = v[k] as Y; }
    if (v.depth !== undefined) {
      if (v.y !== undefined) no('give "y" or "depth", not both');
      if (!num(v.depth) || v.depth < MIN_DEPTH || v.depth > CUT_DEPTH) no(`"depth" is ${MIN_DEPTH} to ${CUT_DEPTH} m`);
      c.depth = v.depth as number;
    }
    let ring: XZ[], room: XZ[];
    if ((v.polygon === undefined) === (v.path === undefined)) no('give either "polygon" or "path"');
    if (v.polygon !== undefined) {
      if (kind !== 'pit') no(`"${kind}" takes a "path" and "width"`);
      if (!Array.isArray(v.polygon) || !v.polygon.every(isPt)) return no('"polygon" is a list of [x, z] points');
      ring = (v.polygon as XZ[]).map(([x, z]) => [x, z]);
      if (ring.length > 3 && span(ring[0], ring[ring.length - 1]) < 1e-6) ring.pop();
      if (ring.length < 3 || ring.length > MAX_POINTS) no(`"polygon" needs 3 to ${MAX_POINTS} points`);
      const turn = (p: XZ, q: XZ, r: XZ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      const n = ring.length;
      for (let a = 0; a < n; a++) for (let d = a + 2; d < n; d++) {
        if (!a && d === n - 1) continue;
        const [p, q, r, s] = [ring[a], ring[a + 1], ring[d], ring[(d + 1) % n]];
        if (turn(p, q, r) * turn(p, q, s) < 0 && turn(r, s, p) * turn(r, s, q) < 0) no('"polygon" crosses itself');
      }
      if (v.width !== undefined || v.from !== undefined || v.to !== undefined) no('"width", "from" and "to" belong to a "path"');
      if (!num(c.y) && c.depth === undefined) no('a pit needs a floor height "y" or a "depth"');
      c.polygon = ring; room = grown(ring, MARGIN);
    } else {
      const P = v.path;
      if (!Array.isArray(P) || P.length < 2 || P.length > MAX_PATH || !P.every((p) => Array.isArray(p) && (p.length === 2 || (p.length === 3 && isY(p[2]))) && num(p[0]) && num(p[1]))) return no(`"path" is 2 to ${MAX_PATH} [x, z] or [x, z, y] points`);
      const path = (P as Pt[]).map((p) => [...p] as Pt);
      for (let k = 1; k < path.length; k++) if (span(path[k - 1], path[k]) < 0.1) no(`path points ${k - 1} and ${k} coincide`);
      const w = v.width ?? 3;
      if (!num(w) || w < MIN_WIDTH || w > MAX_WIDTH) return no(`"width" is ${MIN_WIDTH} to ${MAX_WIDTH} m`);
      c.path = path; c.width = w;
      const line = path.map(([x, z]): XZ => [x, z]);
      ring = stripOf(line, w / 2); room = stripOf(line, w / 2, MARGIN);
    }
    if (v.surface !== undefined) { if (typeof v.surface !== 'string') no('"surface" is a name'); c.surface = v.surface as string; }
    if (v.wall !== undefined) { if (!WALLS.includes(v.wall as string)) no(`"wall" is one of ${WALLS.join(', ')}`); c.wall = v.wall as Wall; }
    if (v.rail !== undefined) { if (!RAILS.includes(v.rail as string)) no(`"rail" is one of ${RAILS.join(', ')}`); c.rail = v.rail as Rail; }
    if (v.railHeight !== undefined) { if (!num(v.railHeight) || v.railHeight < 0.2 || v.railHeight > 2.2) no('"railHeight" is 0.2 to 2.2 m'); c.railHeight = v.railHeight as number; }
    if (v.drive !== undefined) { if (typeof v.drive !== 'boolean') no('"drive" is true or false'); c.drive = v.drive as boolean; }
    if (v.open !== undefined) {
      if (!Array.isArray(v.open) || !v.open.every((l) => Array.isArray(l) && l.length >= 2 && l.every(isPt))) return no('"open" is a list of lines of [x, z] points');
      c.open = (v.open as XZ[][]).map((l) => l.map(([x, z]): XZ => [x, z]));
    }

    const area = Math.abs(ringArea(ring));
    if (area < 1) no('the cut covers less than 1 m²');
    if (used + area > CUT_AREA) no(`cuts around one building are limited to ${CUT_AREA} m²; this brings them to ${Math.round(used + area)}`);
    S.place(ring);
    if (S.taken(ring)) no("overlaps an apron, a ramp or another building's cut");
    if (grade) { const why = unfitCuts([c], grade).get(id); if (why) no(why); }

    const q = boundsOf(ring), over = samples(ring);
    for (const o of S.shells(q)) {
      const own = o.id === b.id, most = own ? UNDER : UNDER_OTHER;
      for (const [x, z] of over) if (inPolygon(o.polygon, x, z) && o.polygon.every((r) => edgeDist(r, x, z) > most)) no(own ? `runs more than ${UNDER} m under the building at ${fmt(x, z)}` : `reaches under ${o.name || o.id} at ${fmt(x, z)}`);
    }
    for (const a of S.kept(q)) if (over.some(([x, z]) => inPolygon(a.polygon, x, z))) no(`reaches onto ${a.name || `${a.kind} ${a.id}`}`);

    const drops: ['roads' | 'areas' | 'props', string][] = [], gone = new Set<string>();
    const touches = (pts: XZ[]) => pts.some((p, k) => {
      if (inside(ring, p[0], p[1]) || edgeDist(ring, p[0], p[1]) < 1) return true;
      if (!k) return false;
      const a = pts[k - 1], n = Math.ceil(span(a, p) / 0.5);
      for (let m = 1; m < n; m++) if (inside(ring, a[0] + ((p[0] - a[0]) * m) / n, a[1] + ((p[1] - a[1]) * m) / n)) return true;
      return false;
    });
    const names = v.drop === undefined ? [] : [v.drop].flat();
    for (const name of names) {
      if (typeof name !== 'string' || !name) return no('"drop" lists mapped ids');
      const f = S.find(name);
      if (f.area) {
        if (f.area.landmark || !['plaza', 'parking', 'grass', 'garden', 'park', 'courtyard', 'construction'].includes(f.area.kind)) no(`${name} is ${f.area.landmark ? 'a landmark' : f.area.kind} and stays`);
        if (Math.abs(ringArea(f.area.polygon[0])) > CUT_AREA * 2 || !over.some(([x, z]) => inPolygon(f.area!.polygon, x, z))) no(`${name} does not lie in this cut or is too large to drop`);
        drops.push(['areas', name]);
      } else if (f.prop) {
        if (!S.mayDrop(f.prop)) no(`${name} is protected ${f.prop.kind}`);
        if (!touches(f.prop.points?.length ? f.prop.points : [f.prop.at])) no(`${name} does not lie in this cut`);
        drops.push(['props', name]);
      } else if (f.roads.length) {
        const hit = f.roads.filter((r) => touches(r.points));
        if (!hit.length) no(`${name} does not cross this cut`);
        for (const r of hit) {
          if (!['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'service'].includes(r.kind) || r.bridge || (r.tunnel && r.tags?.tunnel !== 'building_passage')) no(`${r.id} is a ${r.kind} way and stays`);
          let len = 0; for (let k = 1; k < r.points.length; k++) len += span(r.points[k - 1], r.points[k]);
          if (len > 120) no(`${r.id} runs ${Math.round(len)} m; only pieces up to 120 m can go`);
          drops.push(['roads', r.id]); gone.add(r.id);
        }
      } else no(`no mapped feature "${name}"`);
    }
    for (const r of S.ways(q)) {
      if (gone.has(r.id) || !isDrivable(r) || c.drive) continue;
      if (over.some(([x, z]) => r.points.some((p, k) => k > 0 && segDist(x, z, r.points[k - 1], p) < Math.max(1, (r.width || 5) / 2 - 0.5)))) no(`runs into ${r.name || `${r.kind} ${r.id}`}; drop it or set "drive"`);
    }

    openBefore(c, b.entrances ?? []);

    for (const [layer, d] of drops) S.drop(layer, d);
    used += area; rings.push(room); site.cuts.push(c);
    return `opens a ${Math.round(area)} m² ${kind}${drops.length ? `, removing ${drops.map((d) => d[1]).join(' ')}` : ''}`;
  }));
  if (!site.cuts.length) return;
  S.add(site);
  for (const r of rings) S.clear(r);
}
