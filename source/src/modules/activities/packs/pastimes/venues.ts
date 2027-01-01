import type { Area, Building, Road, XZ } from '../../../../core/data.ts';
import { boundsOf, centroid, inPolygon, isDrivable, ringArea } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import { LANDMARK_IDS, LANDMARKS, SOLEMN, UNSUITABLE, recordId } from '../../landmarks.ts';
import type { Sites } from '../../sites.ts';

export interface Surroundings {
  obstacles?(p: XZ, r: number): Obstacle[];
  furnished?(p: XZ): boolean;
}
export interface Obstacle { x: number; z: number; r: number; crown?: number }

export interface Frame { at: XZ; fwd: XZ }
export const toWorld = (f: Frame, side: number, out: number): XZ => [f.at[0] + f.fwd[0] * out + f.fwd[1] * side, f.at[1] + f.fwd[1] * out - f.fwd[0] * side];
export const toLocal = (f: Frame, p: XZ): [number, number] => {
  const dx = p[0] - f.at[0], dz = p[1] - f.at[1];
  return [dx * f.fwd[1] - dz * f.fwd[0], dx * f.fwd[0] + dz * f.fwd[1]];
};
export const frameYaw = (f: Frame) => Math.atan2(f.fwd[0], f.fwd[1]);

interface Venue { id: string; place: string; frame: Frame;   marker: XZ;   start: XZ }
export interface Court extends Venue { kind: 'hoops'; arc: number; spots: XZ[]; base: XZ; own: boolean; half: number }
export interface Field extends Venue { kind: 'kicks'; kicks: XZ[]; base: XZ; own: boolean; width: number }
export interface Lawn extends Venue { kind: 'disc'; thrower: XZ; radius: number; obstacles: Obstacle[]; cells: XZ[] }
export interface NetCourt extends Venue { kind: 'volley'; hl: number; hw: number;   span: number; own: boolean; sand: boolean;   eye: [number, number, number] }

export interface Box { c: XZ; u: XZ; hl: number; hw: number }
export function cleanRing(r: XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const q of r ?? []) if (Number.isFinite(q[0]) && Number.isFinite(q[1]) && (!out.length || dist(out[out.length - 1], q) > 0.05)) out.push(q);
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= 0.05) out.pop();
  return out;
}
export function boxOf(r: XZ[]): Box {
  let best: Box = { c: r[0], u: [1, 0], hl: 0, hw: 0 }, bestA = Infinity;
  const edges = r.map((a, i) => { const b = r[(i + 1) % r.length]; return [dist(a, b), Math.atan2(b[1] - a[1], b[0] - a[0])]; }).sort((a, b) => b[0] - a[0]).slice(0, 12);
  for (const [, ang] of edges) {
    const ux = Math.cos(ang), uz = Math.sin(ang);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of r) { const u = x * ux + z * uz, v = -x * uz + z * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (A < bestA - 1e-6) {
      bestA = A;
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2, c: XZ = [u * ux - v * uz, u * uz + v * ux], hl = (u1 - u0) / 2, hw = (v1 - v0) / 2;
      best = hl >= hw ? { c, u: [ux, uz], hl, hw } : { c, u: [-uz, ux], hl: hw, hw: hl };
    }
  }
  return best;
}
const boxPt = (b: Box, u: number, v: number): XZ => [b.c[0] + b.u[0] * u - b.u[1] * v, b.c[1] + b.u[1] * u + b.u[0] * v];
const sportOf = (a: Area) => (a.sport ?? a.tags?.sport ?? '').split(';')[0];

const AVOID = /\bschool\b|academy|tigers|church|temple|chabad|synagogue|mosque|parish|ministr|playground|daycare|kindergarten|varsity|practice/i;
const unsuitable = (name?: string) => !!name && (UNSUITABLE.test(name) || SOLEMN.test(name) || AVOID.test(name));
const rankOf = (a: Area) => LANDMARK_IDS.get(recordId(a.id)) ?? (a.landmark ? LANDMARK_IDS.get(a.landmark) : undefined) ?? LANDMARKS.findIndex((l) => l.match.test(a.name ?? ''));

class Finder {
  sites: Sites; env: Surroundings; areas: Area[]; taken: XZ[] = [];
  private all: { a: Area; ring: XZ[]; box: Box }[] = [];
  private parks: { a: Area; b: ReturnType<typeof boundsOf> }[] = [];
  private mapped?: Map<number, Obstacle[]>;
  private campuses = new Map<string, Building | undefined>();
  constructor(sites: Sites, env: Surroundings) {
    this.sites = sites; this.env = env;
    this.areas = (sites.data.areas ?? []).filter((a) => a?.polygon?.[0]?.length >= 3 && a.tags?.indoor !== 'yes');
    for (const a of this.areas) {
      if (a.kind === 'pitch' && sportOf(a)) { const ring = cleanRing(a.polygon[0]); if (ring.length >= 3) this.all.push({ a, ring, box: boxOf(ring) }); }
      else if (a.name && /^(park|grass|plaza)$/.test(a.kind)) this.parks.push({ a, b: boundsOf(a.polygon[0]) });
    }
  }
  open(p: XZ, m = 0.8) { return !this.sites.onRoadway(p) && !this.sites.blocked(p, m); }
  patch(c: XZ, R: number, m: number): (p: XZ) => boolean {
    const { sites } = this, walls = sites.geo.buildingsNear(c[0], c[1], R + m + 2).map((b) => boundsOf(b.polygon[0])).filter((b) => b && Math.hypot(Math.max(b.minX - c[0], 0, c[0] - b.maxX), Math.max(b.minZ - c[1], 0, c[1] - b.maxZ)) < R + m);
    const fence = sites.fenceNear(c, R + m) - m, roads = this.ways(c, R + 12, isDrivable, 0.8);
    const K = 8, known = new Map<number, boolean>();
    const shut = (i: number, j: number) => {
      const k = i * 4096 + j;
      let v = known.get(k);
      if (v === undefined) known.set(k, (v = sites.blocked([i * K, j * K])));
      return v;
    };
    return (p) => {
      const [x, z] = p;
      if (roads.length && waysGap(roads, p) < 0) return false;
      if (Math.hypot(x - c[0], z - c[1]) > fence || walls.some((b) => x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m)) return !sites.blocked(p, m);
      const i = Math.floor(x / K), j = Math.floor(z / K), a = shut(i, j);
      return a === shut(i + 1, j) && a === shut(i, j + 1) && a === shut(i + 1, j + 1) ? !a : !sites.blocked(p);
    };
  }
  ways(c: XZ, R: number, ok: (r: Road) => boolean, pad = 0): Way[] {
    const out: Way[] = [], seen = new Set<Road>();
    for (const { road } of this.sites.geo.roadsNear(c[0], c[1], R, ok)) {
      if (seen.has(road)) continue;
      seen.add(road);
      const w = (road.width || 2) / 2 + pad, q = road.points, lim = R + w;
      for (let i = 1; i < q.length; i++) {
        const a = q[i - 1], b = q[i];
        if (Math.min(a[0], b[0]) > c[0] + lim || Math.max(a[0], b[0]) < c[0] - lim || Math.min(a[1], b[1]) > c[1] + lim || Math.max(a[1], b[1]) < c[1] - lim) continue;
        out.push({ a, b, w });
      }
    }
    return out;
  }
  clear(a: XZ, b: XZ) {
    if (this.sites.fenced(a, b)) return false;
    const n = Math.max(1, Math.ceil(dist(a, b) / 2.5));
    for (let i = 0; i <= n; i++) if (!this.open([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], 0.5)) return false;
    return true;
  }
  obstacles(p: XZ, r: number): Obstacle[] {
    if (this.env.obstacles) return this.env.obstacles(p, r);
    const cell = (v: number) => Math.floor(v / 64), key = (i: number, j: number) => i * 65536 + j;
    if (!this.mapped) {
      this.mapped = new Map();
      for (const q of this.sites.data.props ?? []) {
        if (!q.at || q.points || q.kind === 'crossing') continue;
        const k = key(cell(q.at[0]), cell(q.at[1])), o = { x: q.at[0], z: q.at[1], r: Math.min(6, q.radius || (/statue|fountain|sculpt|monument/.test(q.kind) ? 3 : 0.8)) };
        const l = this.mapped.get(k);
        if (l) l.push(o); else this.mapped.set(k, [o]);
      }
    }
    const out: Obstacle[] = [];
    for (let i = cell(p[0] - r); i <= cell(p[0] + r); i++) for (let j = cell(p[1] - r); j <= cell(p[1] + r); j++) {
      for (const o of this.mapped.get(key(i, j)) ?? []) if ((o.x - p[0]) ** 2 + (o.z - p[1]) ** 2 < r * r) out.push(o);
    }
    return out;
  }
  private nearestBuilding(p: XZ, r: number, ok: (b: Building) => boolean) {
    let best: Building | undefined, d = r;
    for (const b of this.sites.geo.buildingsNear(p[0], p[1], r)) {
      if (!b.name || !b.polygon?.[0] || !ok(b)) continue;
      let e = Infinity;
      for (const q of b.polygon[0]) e = Math.min(e, dist(q, p));
      if (e < d) { d = e; best = b; }
    }
    return best;
  }
  park(p: XZ) { const [x, z] = p; return this.parks.find(({ a, b }) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(a.polygon, x, z))?.a; }
  campus(p: XZ, r = 160) {
    const k = `${p[0]},${p[1]},${r}`;
    if (!this.campuses.has(k)) this.campuses.set(k, this.campusNear(p, r));
    return this.campuses.get(k);
  }
  private campusNear(p: XZ, r: number) { return this.nearestBuilding(p, r, (b) => /dorm|academic|university|stadium|arena|athlet|recreation/.test(b.kind) && /hall|center|centre|stadium|building|arena/i.test(b.name!) && !/scoreboard|press box|storage|lab|shed|concession/i.test(b.name!)); }
  label(a: Area, p: XZ) {
    if (a.name) return a.name;
    const park = this.park(p);
    if (park && !unsuitable(park.name)) return park.name!;
    const b = this.campus(p, 140);
    if (b) return `near ${b.name!.split(',')[0]}`;
    const st = this.sites.streetAt(p);
    return st ? `off ${st}` : '';
  }
  usable(a: Area, c: XZ, chapel = 60) {
    if (unsuitable(a.name)) return false;
    if (/private|no/.test(a.tags?.access ?? '') || this.sites.blocked(c) || this.env.furnished?.(c)) return false;
    if (this.nearestBuilding(c, 60, (b) => /elementary|school|daycare|child/i.test(b.name!))) return false;
    if (this.nearestBuilding(c, chapel, (b) => b.kind === 'religious')) return false;
    return true;
  }
  pitches(sport: RegExp) {
    return this.all.filter((q) => sport.test(sportOf(q.a)) && !this.used.has(q.a.id));
  }
  marker(options: XZ[]) {
    const ok = options.filter((q) => this.open(q, 2) && this.taken.every((t) => dist(t, q) > 20));
    return (ok.sort((a, b) => dist(a, this.sites.spawn) - dist(b, this.sites.spawn))[0]) ?? options[0];
  }
  used = new Set<string>();
  private greens?: { a: Area; ring: XZ[]; size: number; box?: Box }[];
  *fallback(need: number) {
    this.greens ??= this.areas.filter((a) => /^(park|grass|field)$/.test(a.kind) && Math.abs(ringArea(a.polygon[0])) > 16 * 16 && !unsuitable(a.name) && !LANDMARKS[rankOf(a)]?.keepOut)
      .map((a) => { const ring = cleanRing(a.polygon[0]); return { a, ring, size: Math.abs(ringArea(ring)) }; }).filter((q) => q.ring.length >= 3);
    const greens = this.greens.filter((q) => q.size > need * need).map((q) => ({ a: q.a, box: (q.box ??= boxOf(q.ring)) })).sort((m, n) => dist(m.box.c, this.sites.spawn) - dist(n.box.c, this.sites.spawn)).slice(0, 6);
    for (const g of greens) yield* this.scan(g.a, g.box, 8);
    const hub: Box = { c: this.sites.spawn, u: [1, 0], hl: 160, hw: 160 };
    yield* this.scan({ id: 'open', kind: 'grass', polygon: [[]] }, hub, 12);
  }
  *scan(a: Area, box: Box, step: number) {
    const pts: XZ[] = [];
    const L = Math.min(box.hl, 180), W = Math.min(box.hw, 180), st = Math.max(step, (L + W) / 24);
    for (let u = -L + st / 2; u < L; u += st) for (let v = -W + st / 2; v < W; v += st) {
      const p = boxPt(box, u, v);
      if ((!a.polygon[0].length || inPolygon(a.polygon, p[0], p[1])) && dist(p, this.sites.spawn) > 22) pts.push(p);
    }
    pts.sort((m, n) => dist(m, this.sites.spawn) - dist(n, this.sites.spawn));
    let tried = 0;
    for (const p of pts) {
      if (tried > 120) break;
      if (this.taken.some((t) => dist(t, p) < 45) || !this.open(p, 2)) continue;
      tried++;
      for (let k = 0; k < 4; k++) {
        const [x, z] = box.u, fwd = ([[x, z], [-x, -z], [-z, x], [z, -x]] as XZ[])[k];
        yield { a, frame: { at: p, fwd } as Frame };
      }
    }
  }
}

interface Way { a: XZ; b: XZ; w: number }
const waysGap = (ways: Way[], p: XZ) => {
  let g = Infinity;
  for (let i = 0; i < ways.length; i++) {
    const { a, b, w } = ways[i], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
    const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
    const ex = a[0] + dx * t - p[0], ez = a[1] + dz * t - p[1], d = Math.sqrt(ex * ex + ez * ez) - w;
    if (d < g) g = d;
  }
  return g;
};
const within = (all: Obstacle[], p: XZ, r: number) => all.filter((o) => { const dx = o.x - p[0], dz = o.z - p[1]; return dx * dx + dz * dz < r * r; });
const walked = (r: Road) => r.kind !== 'rail' && !r.tunnel;

function* ranked<T extends { cost: number }>(list: T[], most: number, extra: (q: T) => number, ok: (q: T) => boolean) {
  const rest = list.map((q) => ({ q, c: q.cost, done: most <= 0 })).sort((m, n) => m.c - n.c);
  while (rest.length) {
    const h = rest.shift()!;
    if (!h.done) {
      h.done = true;
      if (!ok(h.q)) continue;
      h.c += extra(h.q);
      let i = 0;
      while (i < rest.length && rest[i].c < h.c) i++;
      rest.splice(i, 0, h);
    } else if (most > 0 || ok(h.q)) yield h.q;
  }
}
export const HOOP = { rim: 3.05, board: 0.4, pole: 2.4 };
const SPOT_ANGLES = [-1.42, -0.72, 0, 0.72, 1.42];

function court(f: Finder, id: string, place: string, frame: Frame, arc: number, half: number, base: XZ, own: boolean, margin: number): Court | null {
  const spots = SPOT_ANGLES.map((t) => toWorld(frame, Math.sin(t) * arc, Math.cos(t) * arc));
  if (!spots.every((q) => f.open(q, margin) && f.clear(q, frame.at))) return null;
  for (let i = 1; i < spots.length; i++) if (!f.clear(spots[i - 1], spots[i])) return null;
  const marker = f.marker([toWorld(frame, -half - 1.5, 9), toWorld(frame, half + 1.5, 9), toWorld(frame, 0, arc + 4)]);
  return { kind: 'hoops', id, place, frame, arc, spots, base, own, half, start: spots[0], marker };
}

function findCourt(f: Finder): Court | null {
  const cands = f.pitches(/^basketball$/).map((q) => ({ ...q, k: Math.min(1, (q.box.hl - 0.5) / 14, (q.box.hw - 0.5) / 7.5) }))
    .filter((q) => q.k >= 0.8)
    .map((q) => ({ ...q, cost: dist(q.box.c, f.sites.spawn) + (1 - q.k) * 1500 }));
  for (const { a, box, k } of ranked(cands, 500, (q) => (q.a.name || f.campus(q.box.c) ? 0 : 500), (q) => f.usable(q.a, q.box.c))) {
    const hl = 14 * k, hw = 7.5 * k, arc = Math.min(6.75, hw - 0.5) + 0.1;
    for (const d of [1, -1].sort((m, n) => dist(boxPt(box, m * hl, 0), f.sites.spawn) - dist(boxPt(box, n * hl, 0), f.sites.spawn))) {
      const c = court(f, a.id, f.label(a, box.c), { at: boxPt(box, d * (hl - 1.6), 0), fwd: [-d * box.u[0], -d * box.u[1]] }, Math.min(arc, hw - 0.35), hw, boxPt(box, d * (hl + 0.8), 0), false, 0.6);
      if (c) return c;
    }
  }
  for (const { a, frame } of f.fallback(16)) {
    const corners = [[-7, -3], [7, -3], [-7, 10], [7, 10], [0, 10]].map(([s, o]) => toWorld(frame, s, o));
    if (!corners.every((q) => f.clear(frame.at, q)) || (!f.open(toWorld(frame, 0, -2.4), 1))) continue;
    if (a.polygon[0].length && !corners.every((q) => inPolygon(a.polygon, q[0], q[1]))) continue;
    if (f.obstacles(toWorld(frame, 0, 4), 6).length) continue;
    const c = court(f, a.id, f.label(a, frame.at), frame, 6.5, 7, toWorld(frame, 0, -HOOP.pole), true, 1);
    if (c) return c;
  }
  return null;
}

export const YARD = 0.9144;
export const KICKS: readonly (readonly [number, number])[] = [[22, 0], [27, 5], [32, -5], [37, 3], [42, -3]];

function field(f: Finder, id: string, place: string, frame: Frame, room: number, width: number, base: XZ, own: boolean): Field | null {
  const far = KICKS[KICKS.length - 1][0] * YARD, k = Math.min(1, (room - 4) / far);
  if (k < 0.75) return null;
  const kicks = KICKS.map(([yd, s]) => toWorld(frame, s * Math.min(1, width / 20), yd * YARD * k));
  if (!kicks.every((q) => f.open(q, 1) && f.clear(q, frame.at))) return null;
  for (let i = 1; i < kicks.length; i++) if (!f.clear(kicks[i - 1], kicks[i])) return null;
  if (f.sites.fenced(toWorld(frame, -3, 0), toWorld(frame, 3, 0))) return null;
  const [s, o] = toLocal(frame, kicks[0]);
  const marker = f.marker([toWorld(frame, s - 6, o + 2), toWorld(frame, s + 6, o + 2)]);
  return { kind: 'kicks', id, place, frame, kicks, base, own, width, start: kicks[0], marker };
}

function findField(f: Finder): Field | null {
  const cands = f.pitches(/football|soccer/).map((q) => ({ ...q, football: /^(american|canadian)_football$/.test(sportOf(q.a)) }))
    .filter((q) => (q.football ? Math.min(1, (q.box.hl - 1) / 54.86, (q.box.hw - 1) / 24.4) >= 0.6 : q.box.hl >= 30 && q.box.hw >= 15) && Math.abs(ringArea(q.ring)) >= q.box.hl * q.box.hw * 3.4)
    .map((q) => ({ ...q, cost: dist(q.box.c, f.sites.spawn) + (q.football ? 0 : 900) }));
  for (const { a, box, football } of ranked(cands, 1500, (q) => (f.campus(q.box.c, 220) ? 0 : 1500), (q) => f.usable(q.a, q.box.c))) {
    let hl: number, hw: number, inset = 0;
    if (football) {
      const k = Math.min(1, (box.hl - 1) / 54.86, (box.hw - 1) / 24.4);
      if (k < 0.6) continue;
      hl = 54.86 * k; hw = 24.4 * k;
    } else {
      if (box.hl < 30 || box.hw < 15) continue;
      hl = Math.min(box.hl - 1.5, 55); hw = Math.min(box.hw - 1.5, 25); inset = 18;
    }
    for (const d of [1, -1].sort((m, n) => dist(boxPt(box, m * hl, 0), f.sites.spawn) - dist(boxPt(box, n * hl, 0), f.sites.spawn))) {
      const at = boxPt(box, d * (hl - inset), 0);
      const c = field(f, a.id, f.label(a, box.c), { at, fwd: [-d * box.u[0], -d * box.u[1]] }, hl * 2 - inset, hw, at, !football);
      if (c) return c;
    }
  }
  for (const { a, frame } of f.fallback(30)) {
    const ends = [[-8, 40], [8, 40], [0, 40], [-5, -6], [5, -6]].map(([s, o]) => toWorld(frame, s, o));
    if (a.polygon[0].length && !ends.every((q) => inPolygon(a.polygon, q[0], q[1]))) continue;
    if (!ends.every((q) => f.clear(frame.at, q))) continue;
    if (f.obstacles(toWorld(frame, 0, 18), 12).length) continue;
    const c = field(f, a.id, f.label(a, frame.at), frame, 40, 15, frame.at, true);
    if (c) return c;
  }
  return null;
}

export const CELL = 2;

interface Ground { things: Obstacle[]; ways: Way[] }

function lawn(f: Finder, a: Area, centre: XZ, radius: number, g?: Ground): (Lawn & { score: number; trodden: number }) | null {
  if (f.sites.fenceNear(centre, radius) < radius * 0.8) return null;
  const R = radius + 30, obstacles = g ? within(g.things, centre, R) : f.obstacles(centre, R), open = f.patch(centre, radius, 1.5);
  const near = within(obstacles, centre, radius + 8);
  const free = (p: XZ) => near.every((o) => Math.hypot(o.x - p[0], o.z - p[1]) > o.r + 1.6)
    && (!a.polygon[0].length || inPolygon(a.polygon, p[0], p[1])) && open(p);
  if (!free(centre)) return null;
  const spots: XZ[] = [];
  for (let x = -radius; x <= radius; x += CELL) for (let z = -radius; z <= radius; z += CELL) if (Math.hypot(x, z) <= radius) spots.push([centre[0] + x, centre[1] + z]);
  const cells: XZ[] = [], need = spots.length * 0.8;
  for (let i = 0; i < spots.length; i++) {
    if (free(spots[i])) cells.push(spots[i]);
    else if (i + 1 - cells.length > spots.length - need) return null;
  }
  let thrower: XZ | undefined, fwd: XZ = [1, 0];
  const ways = g ? g.ways.filter((w) => waysGap([w], centre) < radius + 12) : f.ways(centre, radius + 12, walked);
  for (let i = 0; i < 16; i++) {
    const t = 0.2 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 8), dx = Math.cos(t), dz = Math.sin(t);
    const q: XZ = [centre[0] - dx * (radius + 8), centre[1] - dz * (radius + 8)];
    if (obstacles.some((o) => Math.hypot(o.x - q[0], o.z - q[1]) < o.r + 3 || segDist(o, q, centre) < o.r + 3)) continue;
    if (i < 8 && waysGap(ways, q) < 2) continue;
    if (f.sites.fenced(q, centre) || !f.open(q, 1.5) || !f.sites.clearLine(q, centre)) continue;
    thrower = q; fwd = [dx, dz]; break;
  }
  if (!thrower) return null;
  const frame = { at: centre, fwd }, across = ways.filter((w) => waysGap([w], centre) < radius + 2), trodden = across.length ? cells.filter((p) => waysGap(across, p) < 1.5).length / cells.length : 0;
  return { kind: 'disc', id: a.id, place: f.label(a, centre), frame, thrower, radius, obstacles, cells, start: centre, marker: toWorld(frame, 0, radius + 3), score: cells.length / spots.length, trodden };
}
export function segDist(o: { x: number; z: number }, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? Math.min(1, Math.max(0, ((o.x - a[0]) * dx + (o.z - a[1]) * dz) / l)) : 0;
  return Math.hypot(a[0] + dx * t - o.x, a[1] + dz * t - o.z);
}

function findLawn(f: Finder, big: boolean): Lawn | null {
  const grounds = f.areas.filter((a) => a.name && /^(park|grass)$/.test(a.kind) && !unsuitable(a.name) && Math.abs(ringArea(a.polygon[0])) > 4000 && !LANDMARKS[rankOf(a)]?.keepOut)
    .map((a) => {
      const c = centroid(a.polygon[0]), r = rankOf(a);
      return { a, c, cost: dist(c, f.sites.spawn) + (/quad/i.test(a.name!) ? 0 : 2000) + (r >= 0 ? r * 10 : 300) + (f.sites.inVista(c) ? 1500 : 0) };
    }).sort((m, n) => m.cost - n.cost).slice(0, big ? 5 : 2);
  let best: (Lawn & { score: number }) | undefined;
  for (const [n, { a, c: mid }] of grounds.entries()) {
    if (best && (n > 1 || best.score > 1.25)) break;
    const b = boundsOf(a.polygon[0]), W = b.maxX - b.minX, H = b.maxZ - b.minZ, st = Math.max(10, Math.max(W, H) / 14);
    const c: XZ = W > 600 || H > 600 ? mid : [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2], reach = Math.min(300, Math.hypot(W, H) / 2);
    const g: Ground = { things: f.obstacles(c, reach + 50), ways: f.ways(c, reach + 30, walked) };
    const seeds: { p: XZ; cost: number }[] = [];
    for (let x = b.minX + 12; x < b.maxX - 12; x += st) for (let z = b.minZ + 12; z < b.maxZ - 12; z += st) {
      const p: XZ = [x, z];
      if (Math.hypot(x - c[0], z - c[1]) > reach || !inPolygon(a.polygon, x, z) || f.taken.some((t) => dist(t, p) < 60)) continue;
      let cost = dist(p, f.sites.spawn) * 0.1;
      for (const o of g.things) { const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < 22 * 22) cost += 15; else if (d < 34 * 34) cost += 3; }
      seeds.push({ p, cost });
    }
    seeds.sort((x, y) => x.cost - y.cost);
    const short = seeds.slice(0, 24);
    for (const s of short) s.cost += Math.max(0, 18 - waysGap(g.ways, s.p)) * 5;
    let tried = 0;
    for (const { p } of short.sort((x, y) => x.cost - y.cost)) {
      if (tried >= 5 || (best && best.id === a.id && tried >= 4)) break;
      if (f.sites.blocked(p) || f.sites.onRoadway(p)) continue;
      tried++;
      const l = lawn(f, a, p, 16, g);
      if (!l) continue;
      const shade = l.obstacles.filter((o) => Math.hypot(o.x - p[0], o.z - p[1]) < 26 + (o.crown ?? 0)).length;
      l.score += 0.3 - shade * 0.06 - n * 0.25 - l.trodden * 1.5;
      if (!best || l.score > best.score) best = l;
    }
  }
  if (best) {
    if (f.sites.inVista(best.marker)) best.marker = f.sites.outsideVista(best.frame.at);
    return best;
  }
  for (const r of [14, 10]) for (const { a, frame } of f.fallback(r * 2)) {
    if (f.sites.geo.nearestRoad(frame.at[0], frame.at[1], r, isDrivable)) continue;
    const l = lawn(f, a, frame.at, r);
    if (l) return l;
  }
  return null;
}

function netCourt(f: Finder, id: string, place: string, frame: Frame, hl: number, hw: number, span: number, own: boolean, sand: boolean, eye?: NetCourt['eye']): NetCourt | null {
  for (const x of [-hw + 0.8, 0, hw - 0.8]) for (const z of [-hl + 0.6, -hl / 2, -0.8, 0.8, hl / 2, hl - 0.6]) if (!f.open(toWorld(frame, x, z), 0.3)) return null;
  if (f.sites.fenced(toWorld(frame, 0, -hl), toWorld(frame, 0, hl)) || [-1, 1].some((k) => f.sites.fenced(toWorld(frame, -hw, k * hl / 2), toWorld(frame, hw, k * hl / 2)))) return null;
  const start = toWorld(frame, 0, hl * 0.65);
  const near = [[1, 3.5], [-1, 3.5], [1, 1.5], [-1, 1.5]].map(([s, o]) => toWorld(frame, s * (hw + 2), o)).concat([toWorld(frame, 0, hl + 2)]);
  const marker = near.find((q) => f.open(q, 1.5) && f.taken.every((t) => dist(t, q) > 16)) ?? toWorld(frame, 1.2, hl * 0.85);
  return { kind: 'volley', id, place, frame, hl, hw, span, own, sand, start, marker, eye: eye ?? vantage(f, frame, hl, hw).eye };
}
function vantage(f: Finder, frame: Frame, hl: number, hw: number): { eye: [number, number, number]; cost: number } {
  const trees = f.obstacles(frame.at, 24).filter((o) => o.crown), D = hl * 1.35 + 1.5;
  let best: [number, number, number] = [-D, 6.5, 0], cost = Infinity;
  for (const z of [0, 2.5, -2.5, 5]) for (const [k, y, pen] of [[1, 6.5, 0], [0.82, 7.5, 1.5], [0.66, 8.5, 3]]) {
    const eye = toWorld(frame, -D * k, z);
    let c = pen + Math.abs(z) * 0.15;
    if (f.sites.blocked(eye, 1)) c += 20;
    for (let i = 0; i < 8 && c < cost; i++) {
      const t = toWorld(frame, (i % 2 ? 0.6 : -0.6) * hw, [-0.8, -0.3, 0.3, 0.8][i >> 1] * hl);
      if (!f.sites.clearLine(eye, t)) c += 4;
      const mid: XZ = [eye[0] + (t[0] - eye[0]) * 0.6, eye[1] + (t[1] - eye[1]) * 0.6];
      for (const o of trees) if (segDist(o, eye, mid) < o.crown! * 0.8) c += 0.8;
    }
    if (c < cost) { cost = c; best = [-D * k, y, z]; }
  }
  return { eye: best, cost };
}
function findNet(f: Finder): NetCourt | null {
  const cands = f.pitches(/volley/).map((q) => ({ ...q, cost: dist(q.box.c, f.sites.spawn) })).filter((q) => q.box.hl >= 6.3 && q.box.hw >= 3.6 && Math.abs(ringArea(q.ring)) > q.box.hl * q.box.hw * 3.2);
  for (const { a, box } of ranked(cands, 0, () => 0, (q) => f.usable(q.a, q.box.c, 20))) {
    const hl = Math.min(9, box.hl - 0.5), hw = Math.min(4.5, box.hw - 0.5);
    const ends = [1, -1].map((d): Frame => ({ at: box.c, fwd: [d * box.u[0], d * box.u[1]] }))
      .map((fr) => { const v = vantage(f, fr, hl, hw); return { fr, eye: v.eye, cost: v.cost * 50 + dist(toWorld(fr, 0, hl), f.sites.spawn) * 0.1 }; }).sort((m, n) => m.cost - n.cost);
    for (const cut of [0, 0.6]) for (const { fr, eye } of ends) {
      const c = netCourt(f, a.id, f.label(a, box.c), fr, hl - cut, hw - cut / 2, hw + 0.8, false, sportOf(a) === 'beachvolleyball' || a.tags?.surface === 'sand', eye);
      if (c) return c;
    }
  }
  for (const { a, frame } of f.fallback(18)) {
    const corners = [[-6, -10], [6, -10], [-6, 10], [6, 10], [0, -10], [0, 10]].map(([s, o]) => toWorld(frame, s, o));
    if (a.polygon[0].length && !corners.every((q) => inPolygon(a.polygon, q[0], q[1]))) continue;
    if (f.obstacles(frame.at, 9).length || !corners.every((q) => f.clear(frame.at, q))) continue;
    const c = netCourt(f, a.id, f.label(a, frame.at), frame, 8, 4, 4.8, true, false);
    if (c) return c;
  }
  return null;
}

export function findVenues(sites: Sites, big: boolean, env: Surroundings = {}) {
  const f = new Finder(sites, env);
  const keep = <T extends Venue | null>(v: T) => { if (v) { f.taken.push(v.frame.at, v.start); f.used.add(v.id); } return v; };
  const hoops = keep(findCourt(f));
  const disc = keep(findLawn(f, big));
  const kicks = keep(findField(f));
  const volley = keep(findNet(f));
  return { hoops, kicks, disc, volley };
}
