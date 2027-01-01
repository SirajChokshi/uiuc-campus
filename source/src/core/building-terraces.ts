
import type { ResolvedGrounds } from './building-grounds.ts';
import type { Area, Bounds, Building, Road, WorldData, XZ } from './data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, yawForward } from './geo.ts';

export interface TerraceSteps { at: XZ; width?: number;   outside?: boolean; rail?: boolean;   walk?: number }
export interface TerraceRamp { path: XZ[]; width?: number; rail?: boolean }
export interface Terrace {
  ring: XZ[]; height: number; surface?: string; wall?: string;
    lip?: number;
  piers?: boolean; rail?: boolean; keepTrees?: boolean;
  steps?: TerraceSteps[]; ramps?: TerraceRamp[];
}

export interface Run { a: XZ; u: XZ; len: number; half: number; ring: XZ[] }
export interface LaidSteps extends Run { n: number; outside: boolean; rail: boolean }
export interface LaidClimb { parts: (Run & { flat?: boolean })[]; rail: boolean }
export interface LaidTerrace {
  id: string; of: string; ring: XZ[]; b: Bounds; height: number; surface: string; wall: string; lip: number; piers: boolean; rail: boolean;
  steps: LaidSteps[]; climbs: LaidClimb[];
    walks: XZ[][];
    on?: string;
}

export const TERRACE_SURFACES: Record<string, string> = { lawn: 'grass', mulch: 'mulch', gravel: 'gravel', concrete: 'concrete', sidewalk: 'sidewalk', brick: 'brick', grey: 'paving_stones' };
export const TERRACE_WALLS = ['concrete', 'brick', 'stone', 'rubble', 'block'];
const MAX_TERRACES = 8, MAX_AREA = 800, MAX_TOTAL = 1500, MIN_H = 0.15, MAX_H = 0.9;
export const RISER = 0.17, TREAD = 0.32;
const STEEPEST = 0.125;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const fmt = (p: XZ) => `(${p[0].toFixed(1)}, ${p[1].toFixed(1)})`;
const inside = (r: XZ[], x: number, z: number) => inPolygon([r], x, z);
const dist = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const meet = (a: Bounds, b: Bounds, m = 0) => a.minX - m <= b.maxX && a.maxX + m >= b.minX && a.minZ - m <= b.maxZ && a.maxZ + m >= b.minZ;
function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
function edgeDist(r: XZ[], x: number, z: number) { let d = Infinity; for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(x, z, r[j], r[i])); return d; }
const side = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a: XZ, b: XZ, c: XZ, d: XZ) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
function lineGap(r: XZ[], a: XZ, b: XZ) {
  if (inside(r, a[0], a[1]) || inside(r, b[0], b[1]) || r.some((p, i) => cross(p, r[(i + 1) % r.length], a, b))) return 0;
  let d = Math.min(edgeDist(r, a[0], a[1]), edgeDist(r, b[0], b[1]));
  for (const p of r) d = Math.min(d, segDist(p[0], p[1], a, b));
  return d;
}
function overlaps(r: XZ[], q: XZ[]) {
  const deep = (p: XZ[], o: XZ[]) => p.some((a, i) => {
    const b = p[(i + 1) % p.length], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    return (inside(o, a[0], a[1]) && edgeDist(o, a[0], a[1]) > 0.05) || (inside(o, x, z) && edgeDist(o, x, z) > 0.05);
  });
  return deep(r, q) || deep(q, r) || r.some((p, i) => q.some((s, j) => cross(s, q[(j + 1) % q.length], p, r[(i + 1) % r.length])));
}
const within = (r: XZ[], q: XZ[], m: number) => r.every(([x, z]) => inside(q, x, z) && edgeDist(q, x, z) >= m) && !r.some((p, i) => q.some((s, j) => cross(s, q[(j + 1) % q.length], p, r[(i + 1) % r.length])));

export const runAt = (r: { a: XZ; u: XZ }, d: number, o: number): XZ => [r.a[0] + r.u[0] * d - r.u[1] * o, r.a[1] + r.u[1] * d + r.u[0] * o];
const slab = (r: { a: XZ; u: XZ }, w: number, d0: number, d1: number) => [runAt(r, d0, -w), runAt(r, d1, -w), runAt(r, d1, w), runAt(r, d0, w)];
const run = (a: XZ, u: XZ, len: number, half: number): Run => ({ a, u, len, half, ring: slab({ a, u }, half, 0, len) });

function hull(pts: XZ[]): XZ[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), h: XZ[] = [];
  for (const pass of [s, [...s].reverse()]) {
    const k = h.length + 1;
    for (const v of pass) { while (h.length > k && side(h[h.length - 2], h[h.length - 1], v) <= 1e-9) h.pop(); h.push(v); }
    h.pop();
  }
  return h;
}

function onEdge(r: XZ[], p: XZ) {
  let best = { d: Infinity, at: p, u: [1, 0] as XZ, room: 0 };
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], l = dist(a, b);
    if (l < 1e-6) return;
    const ex = (b[0] - a[0]) / l, ez = (b[1] - a[1]) / l, s = Math.max(0, Math.min(l, (p[0] - a[0]) * ex + (p[1] - a[1]) * ez)), at: XZ = [a[0] + ex * s, a[1] + ez * s], d = dist(at, p);
    if (d >= best.d) return;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, k = inside(r, mx - ez * 0.05, mz + ex * 0.05) ? 1 : -1;
    best = { d, at, u: [-ez * k, ex * k], room: Math.min(s, l - s) };
  });
  return best;
}

function depth(r: XZ[], a: XZ, u: XZ, most = 60) {
  let d = 0;
  while (d < most && inside(r, a[0] + u[0] * (d + 0.1), a[1] + u[1] * (d + 0.1))) d += 0.1;
  return d;
}

export interface TerraceSite {
  G: ResolvedGrounds; key: string; b: Building; data: WorldData; prefix: string;
  attempt: (label: string, fn: () => string | void) => void;
  no: (why: string) => never;
  outline: (v: unknown) => { ring: XZ[]; b: Bounds };
  ways: (q: Bounds) => { r: Road }[];
  shells: (q: Bounds) => { b: Building }[];
  kept: (q: Bounds) => { a: Area }[];
}

const FLAT = /^(crossing|crosswalk|manhole|level_crossing|mural|power_line|tree|tree_row|shrub|bush|flowerbed|flower_bed)$/;

export function offTerrace(G: ResolvedGrounds, x: number, z: number, keep: number) {
  for (const t of G.terraces) {
    const m = 0.25 + keep * 0.5, q = t.b;
    if (x < q.minX - m || x > q.maxX + m || z < q.minZ - m || z > q.maxZ + m) continue;
    if (edgeDist(t.ring, x, z) < m) return 'is on the wall of a terrace';
    if (t.steps.some((s) => inside(s.ring, x, z) || edgeDist(s.ring, x, z) < m) || t.climbs.some((c) => c.parts.some((s) => inside(s.ring, x, z) || edgeDist(s.ring, x, z) < m))) return 'is on the steps or ramp of a terrace';
  }
  return '';
}

export function bareByTerrace(G: ResolvedGrounds, x: number, z: number, r: number) {
  for (const t of G.terraces) {
    const q = t.b, m = r + 0.3;
    if (x < q.minX - m || x > q.maxX + m || z < q.minZ - m || z > q.maxZ + m) continue;
    if (edgeDist(t.ring, x, z) < m) return true;
    for (const s of [...t.walks, ...t.steps.map((o) => o.ring), ...t.climbs.flatMap((c) => c.parts.map((o) => o.ring))]) if (inside(s, x, z) || edgeDist(s, x, z) < m) return true;
  }
  return false;
}

export function layTerraces(list: unknown, S: TerraceSite) {
  const { G, key, b, data, no } = S;
  if (!Array.isArray(list)) return no('"terraces" must be a list');
  if (list.length > MAX_TERRACES) no(`"terraces" has more than ${MAX_TERRACES} entries`);
  const only = (o: Record<string, unknown>, keys: string[]) => { for (const k of Object.keys(o)) if (!keys.includes(k)) no(`unknown field "${k}"`); };
  const num = (v: unknown, name: string, lo: number, hi: number, or: number) => (v === undefined ? or : typeof v === 'number' && v >= lo && v <= hi ? v : no(`"${name}" is ${lo} to ${hi} m`));
  const flag = (v: unknown, name: string, or: boolean) => (v === undefined ? or : typeof v === 'boolean' ? v : no(`"${name}" is true or false`));
  const many = (v: unknown, name: string, most: number) => (v === undefined ? [] : !Array.isArray(v) ? no(`"${name}" must be a list`) : v.length > most ? no(`"${name}" has more than ${most} entries`) : v as unknown[]);
  let total = 0;

  list.forEach((v, i) => S.attempt(`terraces[${i}]`, () => {
    if (!isObj(v)) return no('expected {"ring": [[x, z], ...], "height": ...}');
    only(v, ['ring', 'height', 'surface', 'wall', 'lip', 'piers', 'rail', 'keepTrees', 'steps', 'ramps']);
    const q = S.outline(v.ring), ring = q.ring, size = Math.abs(ringArea(ring));
    if (size > MAX_AREA) no(`a terrace covers at most ${MAX_AREA} m²`);
    if (total + size > MAX_TOTAL) no(`terraces around one building are limited to ${MAX_TOTAL} m²`);
    if (v.height === undefined) no(`give "height", ${MIN_H} to ${MAX_H} m`);
    const height = num(v.height, 'height', MIN_H, MAX_H, 0), name = v.surface ?? 'lawn', wall = v.wall ?? 'concrete';
    if (typeof name !== 'string' || !Object.hasOwn(TERRACE_SURFACES, name)) return no(`"surface" is one of ${Object.keys(TERRACE_SURFACES).join(', ')}`);
    if (typeof wall !== 'string' || !TERRACE_WALLS.includes(wall)) return no(`"wall" is one of ${TERRACE_WALLS.join(', ')}`);
    const surface = TERRACE_SURFACES[name], soft = surface === 'grass' || surface === 'mulch' || surface === 'gravel';
    const lip = num(v.lip, 'lip', 0, 0.6, soft ? 0.05 : 0), piers = flag(v.piers, 'piers', false), rail = flag(v.rail, 'rail', false), trees = flag(v.keepTrees, 'keepTrees', true);

    let on: LaidTerrace | undefined;
    for (const o of G.terraces) {
      if (!meet(o.b, q.b) || !overlaps(o.ring, ring)) continue;
      if (o.of !== b.id || !within(ring, o.ring, 0.3)) no('overlaps another terrace; a higher one must stand wholly inside an earlier one of the same building');
      if (height < o.height + 0.1) no(`stands on a terrace ${o.height} m high and must be at least 0.1 m higher`);
      if (!on || o.height > on.height) on = o;
    }
    const rise = height - (on?.height ?? 0);

    const steps: LaidSteps[] = [], climbs: LaidClimb[] = [], walks: XZ[][] = [];
    const taken: XZ[][] = [];
    for (const o of G.terraces) if (meet(o.b, q.b, 40)) taken.push(...o.steps.map((s) => s.ring), ...o.climbs.flatMap((c) => c.parts.map((p) => p.ring)));
    for (const t of taken) if (overlaps(t, ring)) no('overlaps steps or a ramp of another terrace');
    const claim = (r: XZ[], what: string) => { if (taken.some((t) => overlaps(t, r))) no(`${what} overlaps other steps or a ramp`); taken.push(r); };

    for (const s of many(v.steps, 'steps', 4)) {
      if (!isObj(s) || !isPt(s.at)) return no('steps are {"at": [x, z], "width": ...}');
      only(s, ['at', 'width', 'outside', 'rail', 'walk']);
      const half = num(s.width, 'width', 0.9, 12, 2) / 2, outside = flag(s.outside, 'outside', false), e = onEdge(ring, s.at);
      if (e.d > 1) no(`steps at ${fmt(s.at)} are ${e.d.toFixed(1)} m from the terrace edge`);
      if (e.room < half - 0.01) no(`steps at ${fmt(s.at)} reach past the end of that edge`);
      const n = Math.max(1, Math.ceil(rise / RISER - 1e-6)), len = n * TREAD, f = { a: e.at, u: e.u };
      const r = run(runAt(f, outside ? -len : 0, 0), e.u, len, half);
      const deep = Math.min(depth(ring, runAt(f, 0, -half + 0.05), e.u), depth(ring, runAt(f, 0, half - 0.05), e.u));
      if (deep < (outside ? 0 : len) + 0.8) no(`the terrace is too shallow behind the steps at ${fmt(s.at)}`);
      if (outside && on && !within(r.ring, on.ring, 0)) no('these steps reach off the terrace below');
      claim(r.ring, `steps at ${fmt(s.at)}`);
      steps.push({ ...r, n, outside, rail: flag(s.rail, 'rail', false) });
      const walk = Math.min(num(s.walk, 'walk', 0, 40, 0), deep - (outside ? 0 : len));
      if (walk > 0.1 && soft) walks.push(slab(r, half, len, len + walk));
    }

    for (const c of many(v.ramps, 'ramps', 2)) {
      if (!isObj(c) || !Array.isArray(c.path) || c.path.length < 2 || c.path.length > 8 || !c.path.every(isPt)) return no('a ramp is {"path": [[x, z], ...]} with 2 to 8 points from foot to head');
      only(c, ['path', 'width', 'rail']);
      const half = num(c.width, 'width', 1, 3, 1.5) / 2, P: XZ[] = (c.path as XZ[]).map(([x, z]) => [x, z]), last = P.length - 1;
      const e = onEdge(ring, P[last]);
      if (e.d > 1) no(`the ramp ends ${e.d.toFixed(1)} m from the terrace edge; end its path on the edge`);
      P[last] = e.at;
      const U = P.slice(1).map((p, k): XZ => { const l = dist(P[k], p); if (l < 0.5) no('points of a ramp path lie too close'); return [(p[0] - P[k][0]) / l, (p[1] - P[k][1]) / l]; });
      if (U[last - 1][0] * e.u[0] + U[last - 1][1] * e.u[1] < 0.85) no('the last leg of a ramp must meet the terrace edge squarely');
      const cut = P.map((_, k) => {
        if (!k || k === last) return 0;
        const turn = Math.acos(Math.max(-1, Math.min(1, U[k - 1][0] * U[k][0] + U[k - 1][1] * U[k][1])));
        if (turn > 2.2) no(`the ramp turns back on itself at ${fmt(P[k])}; use two right-angle bends`);
        return turn < 0.02 ? 0 : half * Math.max(1, Math.tan(turn / 2));
      });
      const parts: LaidClimb['parts'] = [];
      let climb = 0;
      U.forEach((u, k) => {
        const l = dist(P[k], P[k + 1]), len = l - cut[k] - cut[k + 1];
        if (len < 0.3) no(`the ramp leg from ${fmt(P[k])} is too short between its landings; space parallel legs at least ${(half * 2 + 0.3).toFixed(1)} m apart`);
        const r = run(runAt({ a: P[k], u }, cut[k], 0), u, len, half);
        parts.push(r); climb += len;
        if (cut[k + 1]) {
          const next = { a: runAt({ a: P[k + 1], u: U[k + 1] }, cut[k + 1], 0), u: U[k + 1] }, end = { a: runAt(r, len, 0), u };
          const pts = [runAt(end, 0, -half), runAt(end, 0, half), runAt(next, 0, -half), runAt(next, 0, half)];
          const sg = u[0] * U[k + 1][1] - u[1] * U[k + 1][0] > 0 ? -1 : 1, turn = Math.acos(Math.max(-1, Math.min(1, u[0] * U[k + 1][0] + u[1] * U[k + 1][1])));
          pts.push(runAt({ a: P[k + 1], u }, half * Math.tan(turn / 2), sg * half));
          parts.push({ a: end.a, u, len: 0, half, ring: hull(pts), flat: true });
        }
      });
      if (rise / climb > STEEPEST) no(`the ramp climbs ${rise.toFixed(2)} m in ${climb.toFixed(1)} m; it needs at least ${(rise / STEEPEST).toFixed(1)} m of slope (12 m per metre is usual)`);
      parts.forEach((p, k) => {
        if (overlaps(p.ring, ring)) no('the ramp must lie outside the terrace');
        if (on && !within(p.ring, on.ring, 0)) no('this ramp reaches off the terrace below');
        if (parts.some((o, j) => j < k - 1 && overlaps(o.ring, p.ring))) no('the ramp runs over itself');
        if (G.terraces.some((o) => o !== on && o.height > (on?.height ?? 0) && overlaps(o.ring, p.ring))) no('the ramp runs over another terrace');
        claim(p.ring, 'the ramp');
      });
      climbs.push({ parts, rail: flag(c.rail, 'rail', true) });
    }

    const ways = [...steps.map((s) => s.ring), ...climbs.flatMap((c) => c.parts.map((p) => p.ring))], all = [ring, ...ways], box = boundsOf(all.flat());
    for (const r of ways) S.outline(r.length && Math.abs(ringArea(r)) < 1.01 ? grow(r) : r);
    const access = ways.length > 0;
    for (const { a } of S.kept(box)) if (all.some((r) => overlaps(r, a.polygon[0]))) no(`reaches onto ${a.name || `${a.kind} ${a.id}`}`);
    for (const o of G.mouths) if (meet(o.b, box) && all.some((r) => overlaps(o.ring, r))) no('overlaps an apron or a sunken ramp');

    for (const { b: o } of S.shells(box)) {
      const mine = o.id === b.id, shells = (o.parts ?? []).filter((p) => p?.polygon?.[0]?.length >= 3 && (p.minHeight ?? 0) < 2).map((p) => p.polygon[0]);
      for (const sh of mine && shells.length ? shells : [o.polygon[0]]) {
        if (!mine && all.some((r) => overlaps(r, sh) || r.some((p, k) => lineGap(sh, p, r[(k + 1) % r.length]) < 0.3))) no(`too close to ${o.name || o.id}`);
        if (mine && all.some((r) => r.some(([x, z]) => inside(sh, x, z) && edgeDist(sh, x, z) > 0.6) || sh.some(([x, z]) => inside(r, x, z) && edgeDist(r, x, z) > 0.6))) no('reaches more than 0.6 m into the building');
      }
      for (const e of o.entrances ?? []) {
        if (!isPt(e?.at)) continue;
        const [fx, fz] = yawForward(e.yaw ?? 0), out: XZ = [e.at[0] + fx * 4, e.at[1] + fz * 4];
        if (all.some((r) => lineGap(r, e.at, out) < 1) && !(mine && access)) no(`blocks the door at ${fmt(e.at)}${mine ? '; give the terrace "steps" or "ramps"' : ''}`);
      }
    }

    const carried: XZ[][] = [];
    for (const { r } of S.ways(box)) {
      const drive = isDrivable(r) || r.kind === 'rail', w = Math.max(drive ? 1.25 : 0.4, (r.width || (drive ? 7 : 2)) / 2);
      const walk = !drive && (r.kind === 'footway' || r.kind === 'path') && !/sidewalk|crossing/.test(r.tags?.footway ?? '');
      for (let j = 1; j < r.points.length; j++) {
        const a = r.points[j - 1], c = r.points[j], gap = lineGap(ring, a, c);
        if (walk && gap < w) {
          if (!access) no(`blocks ${r.kind} ${r.id}; give the terrace "steps" or "ramps"`);
          const l = dist(a, c);
          if (soft && l > 0.1 && !walks.length) { const k = spanIn(ring, a, c); if (k) carried.push(slab({ a, u: [(c[0] - a[0]) / l, (c[1] - a[1]) / l] }, w, k[0], k[1])); }
        } else if (!walk && gap < w - (drive ? -0.3 : 0.2)) no(`runs into ${r.name || `${r.kind} ${r.id}`}`);
        if (!walk) for (const t of ways) if (lineGap(t, a, c) < w - (drive ? -0.3 : 0.2)) no(`steps or a ramp run into ${r.name || `${r.kind} ${r.id}`}`);
      }
    }
    walks.push(...carried);
    for (const p of data.props ?? []) {
      if (!p || FLAT.test(p.kind) || !isPt(p.at) || (G.edits.has(p.id) && !G.edits.get(p.id)!.to)) continue;
      const pts = (p.points?.length ?? 0) > 1 ? p.points! : [p.at, p.at];
      if (!meet(box, boundsOf(pts), 1)) continue;
      for (let j = 1; j < pts.length; j++) if (all.some((r) => lineGap(r, pts[j - 1], pts[j]) < 0.2)) no(`runs into ${p.kind} ${p.id}`);
    }
    for (const s of data.transit?.stops ?? []) if (isPt(s?.at) && all.some((r) => inside(r, s.at[0], s.at[1]) || edgeDist(r, s.at[0], s.at[1]) < 2)) no('too close to a transit stop');
    for (const [t, [x, z]] of G.moved) if (all.some((r) => inside(r, x, z))) no(`${t} was moved onto it`);

    const id = `${S.prefix}${key}/t${i}`;
    G.terraces.push({ id, of: b.id, ring, b: box, height, surface, wall, lip, piers, rail, steps, climbs, walks, ...(on && { on: on.id }) });
    total += size;
    G.addCover({ id, ring, holes: [], surface, border: 0, order: 4, of: b.id });
    [...walks, ...ways].forEach((r, k) => G.addCover({ id: `${id}.${k}`, ring: r, holes: [], surface: 'concrete', border: 0, order: 5, of: b.id }));
    for (const r of all) {
      const z = { ring: grow(r, 0.6), b: boundsOf(grow(r, 0.6)) };
      G.addClearing(z);
      if (!trees || r !== ring) G.treeRings.push({ ring: r, b: boundsOf(r) });
    }
    return `raises ${Math.round(size)} m² of ${name} ${height} m behind ${wall}${steps.length ? `, ${steps.length} flight(s) of ${steps[0].n} steps` : ''}${climbs.length ? `, ${climbs.length} ramp(s)` : ''}`;
  }));
}

function spanIn(r: XZ[], a: XZ, c: XZ): [number, number] | undefined {
  const l = dist(a, c), n = Math.ceil(l / 0.2);
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k <= n; k++) if (inside(r, a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n)) { lo = Math.min(lo, (k / n) * l); hi = Math.max(hi, (k / n) * l); }
  return hi - lo > 0.3 ? [Math.max(0, lo - 0.2), Math.min(l, hi + 0.2)] : undefined;
}

function grow(r: XZ[], m = 0.5): XZ[] {
  const cx = r.reduce((s, p) => s + p[0], 0) / r.length, cz = r.reduce((s, p) => s + p[1], 0) / r.length;
  return r.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / l) * m, z + ((z - cz) / l) * m]; });
}
