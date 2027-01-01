import type { Building, Polygon, Prop, WorldData } from '../../core/data.ts';
import type { Courts } from './courts.ts';
import { Floors } from './floors.ts';
import { Rails } from './nbridge1/rails.ts';
import { FootprintList, Footprints, coversHalf } from './people-pdata/footprints.ts';
import { Grid, Shape, cellKey, type Line, crosses, dist, segT } from './util.ts';

export interface Block { ax: number; az: number; bx: number; bz: number; r: number; wall: boolean; owner?: string;   mapped?: boolean }

const SHAPES: [RegExp, number, number?][] = [
  [/bench|^seat$/, 0.3, 0.6], [/picnic/, 0.6, 0.4], [/rack|bicycle_parking|bike_parking|bike_share/, 0.4, 1.2],
  [/lamp|light|flagpole|pole/, 0.18], [/hydrant/, 0.2], [/bin|trash|waste|recycl/, 0.32], [/bollard/, 0.12],
  [/mailbox|post_box/, 0.3], [/emergency|call_box/, 0.25], [/drinking/, 0.25], [/fountain/, 3],
  [/statue|memorial|artwork|monument|sculpt|obelisk/, 0.7], [/cabinet|utility_box|transformer/, 0.4, 0.3], [/planter/, 0.7],
  [/sign|meter|crossbuck|give_way/, 0.08],
];
const LINEAR = /fence|wall|hedge|guard|railing|handrail|barrier/;

export const isSeat = (p: Prop) => /^(bench|seat|picnic|picnic_table)$/.test(p.kind);

function solidOf(b: Building): Polygon[] {
  if (b.landmark) return [b.polygon];
  const parts = (b.parts ?? []).filter((q) => q.polygon?.[0]?.length && q.height > Math.max(0, q.minHeight || 0) + 0.3);
  if (!parts.length) return [b.polygon];
  if (!parts.every((q) => q.minHeight > 2.2) && !coversHalf(b.polygon, parts.map((q) => q.polygon))) return [b.polygon];
  return parts.filter((q) => !(q.minHeight > 2.2)).map((q) => q.polygon);
}

const ZONE = 2.2;

export class Obstacles {
  readonly rails = new Rails();
  private live = new Grid<Block>(8);
  private buildings: Footprints;
  private water = new Grid<Shape>(64);
  private walledK = -1;
  private walledIn = new Set<number>();

  constructor(data: WorldData, deferProps = false, deferTrees = false) {
    const solids = new FootprintList();
    for (const b of data.buildings) {
      if (!b.polygon?.[0]?.length) continue;
      if (/canopy|^roof$|carport|shelter|gazebo/i.test(b.kind ?? '') || (b.parts?.length && b.parts.every((q) => q.minHeight > 2.2))) continue;
      for (const poly of solidOf(b)) solids.add(b, poly);
    }
    this.buildings = new Footprints(solids);
    for (const a of data.areas ?? []) {
      if (a.kind !== 'water' || !a.polygon?.[0]?.length) continue;
      const s = new Shape(a.polygon);
      this.water.insert(s, s.x0, s.z0, s.x1, s.z1);
    }
    for (const p of data.props ?? []) {
      if (p.landmark) continue;
      if (p.points && p.points.length > 1) {
        if (!LINEAR.test(p.kind) || (p.height ?? 1) < 0.4) continue;
        for (let i = 1; i < p.points.length; i++) this.add(p.points[i - 1][0], p.points[i - 1][1], p.points[i][0], p.points[i][1], /hedge/.test(p.kind) ? 0.4 : 0.15, true, p.id);
        continue;
      }
      if (!p.at) continue;
      if (p.kind === 'tree') { if (!deferTrees) this.add(p.at[0], p.at[1], p.at[0], p.at[1], Math.min(0.6, 0.2 + (p.height ?? 10) * 0.012), false, p.id); }
      else if (!deferProps) this.addProp(p);
    }
  }

  private grounds = new Grid<{ x: number; z: number; r: number; id: string }>(32);
  addSite(p: Prop, solid: boolean) {
    const [x, z] = p.at, r = p.radius!;
    if (!(r > 0.05) || (p.height ?? 1) < 0.3) return;
    this.grounds.insert({ x, z, r, id: p.id }, x - r - 2, z - r - 2, x + r + 2, z + r + 2);
    if (solid) this.add(x, z, x, z, r, false, p.id);
  }
  onSite(x: number, z: number, m: number, ignore?: string) {
    const c = this.grounds.at(x, z);
    if (c) for (const g of c) if (g.id !== ignore && dist(g.x - x, g.z - z) < g.r + m) return true;
    return false;
  }

  addProp(p: Prop) {
    const shape = SHAPES.find(([re]) => re.test(p.kind));
    if (!shape) return;
    const [, base, half = 0] = shape, r = base === 3 ? Math.min(12, Math.max(1.2, p.radius ?? p.height ?? 3)) : base;
    const y = p.yaw ?? 0, rx = Math.cos(y) * half, rz = -Math.sin(y) * half, [x, z] = p.at;
    this.add(x - rx, z - rz, x + rx, z + rz, r, false, p.id);
  }

  add(ax: number, az: number, bx: number, bz: number, r: number, wall: boolean, owner?: string) {
    const m = r + 1.5, b: Block = { ax, az, bx, bz, r, wall, owner };
    this.buildings.add(b, Math.min(ax, bx) - m, Math.min(az, bz) - m, Math.max(ax, bx) + m, Math.max(az, bz) + m);
    return b;
  }

  readonly floors = new Floors();
  courts?: Courts;
  private liveSeen = new Set<Block>();
  private liveBlocks: Block[] = [];
  private fresh: Block[] = [];
  setLive(blocks: Block[], keep?: (b: Block) => boolean) {
    if (keep) for (const b of this.liveBlocks) if (keep(b)) blocks.push(b);
    if (blocks.length === this.liveBlocks.length && blocks.every((b) => this.liveSeen.has(b))) return;
    this.liveBlocks = blocks;
    this.live = new Grid<Block>(8);
    for (const b of blocks) {
      const m = b.r + 1.5;
      this.live.insert(b, Math.min(b.ax, b.bx) - m, Math.min(b.az, b.bz) - m, Math.max(b.ax, b.bx) + m, Math.max(b.az, b.bz) + m);
      if (!this.liveSeen.has(b)) this.fresh.push(b);
    }
    this.liveSeen = new Set(blocks);
  }
  changes() { const f = this.fresh; this.fresh = []; return f; }

  private hosts = new Map<string, { built: boolean; ways: Line[] }>();
  private zones = new Grid<number[]>(8);
  expect(b: Building, way: Line) {
    let h = this.hosts.get(b.id);
    if (!h) this.hosts.set(b.id, (h = { built: false, ways: [] }));
    h.ways.push(way);
  }
  built(id: string) { return !!this.hosts.get(id)?.built; }
  open(line: Line) {
    const n = Math.max(1, Math.ceil(line.len / 0.4)), q = line.sample(0);
    let px = q.x, pz = q.z;
    for (let i = 0; i <= n; i++) {
      line.sample((line.len * i) / n, q);
      for (const w of this.fixed(q.x, q.z) ?? []) {
        if (!w.wall || (w.mapped && this.built(w.owner!))) continue;
        const t = segT(q.x, q.z, w.ax, w.az, w.bx, w.bz);
        if (dist(w.ax + (w.bx - w.ax) * t - q.x, w.az + (w.bz - w.az) * t - q.z) < w.r + 0.36 || crosses(px, pz, q.x, q.z, w.ax, w.az, w.bx, w.bz)) return false;
      }
      px = q.x; pz = q.z;
    }
    const p = line.p, walls = new Set<Block>();
    for (let i = 2; i < p.length; i += 2) {
      const seg = p.slice(i - 2, i + 2), [ax, az, bx, bz] = seg;
      const x0 = Math.min(ax, bx), z0 = Math.min(az, bz), x1 = Math.max(ax, bx), z1 = Math.max(az, bz);
      this.zones.insert(seg, x0 - ZONE, z0 - ZONE, x1 + ZONE, z1 + ZONE);
      for (let x = x0 - 4; x < x1 + 20; x += 16) for (let z = z0 - 4; z < z1 + 20; z += 16) this.fixed(x, z);
      this.buildings.visit(x0 - ZONE, z0 - ZONE, x1 + ZONE, z1 + ZONE, (w) => { if (w.mapped && this.built(w.owner!)) walls.add(w); });
    }
    for (const w of walls) {
      const { ax, az, bx, bz } = w, k = Math.max(1, Math.ceil(dist(bx - ax, bz - az) / 0.2)), runs: number[] = [];
      const X = (t: number) => ax + ((bx - ax) * t) / k, Z = (t: number) => az + ((bz - az) * t) / k;
      for (let i = 0, from = 0; i <= k; i++) {
        if (i < k && !this.opened(X(i + 0.5), Z(i + 0.5))) continue;
        if (i > from) runs.push(X(from), Z(from), X(i), Z(i));
        from = i + 1;
      }
      if (runs.length === 4 && runs[0] === ax && runs[1] === az && runs[2] === bx && runs[3] === bz) continue;
      this.buildings.remove(w);
      for (let i = 0; i < runs.length; i += 4) this.wall(runs[i], runs[i + 1], runs[i + 2], runs[i + 3], w.owner!);
      for (let i = 0; i <= k; i += 20) if (this.opened(X(i), Z(i))) { this.fresh.push({ ax: X(i), az: Z(i), bx: X(i), bz: Z(i), r: 0, wall: true }); break; }
    }
    return true;
  }
  private opened(x: number, z: number) {
    const c = this.zones.at(x, z);
    if (c) for (const s of c) { const t = segT(x, z, s[0], s[1], s[2], s[3]); if (dist(s[0] + (s[2] - s[0]) * t - x, s[1] + (s[3] - s[1]) * t - z) < ZONE) return true; }
    return false;
  }
  private wall(ax: number, az: number, bx: number, bz: number, owner: string) {
    const m = 0.05 + 1.5;
    this.buildings.add({ ax, az, bx, bz, r: 0.05, wall: true, owner, mapped: true }, Math.min(ax, bx) - m, Math.min(az, bz) - m, Math.max(ax, bx) + m, Math.max(az, bz) + m);
  }

  lift(x: number, z: number, y: number) { if (!this.floors.any) return y; const t = this.floors.at(x, z); return t > y ? t : y; }

  addOutline(segs: number[], owner?: string) {
    if (owner !== undefined) this.outlined.add(owner);
    const host = owner === undefined ? undefined : this.hosts.get(owner);
    if (host) host.built = true;
    const ways = host?.ways.map((w) => ({ w, b: w.box() })), m = ZONE + 1;
    const beside = (ax: number, az: number, bx: number, bz: number) => ways?.some(({ w, b }) => {
      if (Math.max(ax, bx) < b[0] - m || Math.min(ax, bx) > b[2] + m || Math.max(az, bz) < b[1] - m || Math.min(az, bz) > b[3] + m) return false;
      const n = Math.max(1, Math.ceil(dist(bx - ax, bz - az)));
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, q = w.sample(w.project(x, z));
        if (dist(q.x - x, q.z - z) < m) return true;
      }
      return false;
    });
    const kept: number[] = [];
    for (let i = 0; i < segs.length; i += 4) {
      const ax = segs[i], az = segs[i + 1], bx = segs[i + 2], bz = segs[i + 3];
      const known = (x: number, z: number) => this.hits(x, z, 0.1, undefined, true) || !!this.buildingAt(x, z);
      if (beside(ax, az, bx, bz) || !known((ax + bx) / 2, (az + bz) / 2) || !known(ax + (bx - ax) * 0.1, az + (bz - az) * 0.1) || !known(ax + (bx - ax) * 0.9, az + (bz - az) * 0.9)) kept.push(ax, az, bx, bz);
    }
    for (let i = 0; i < kept.length; i += 4) {
      this.add(kept[i], kept[i + 1], kept[i + 2], kept[i + 3], 0.05, true, owner);
      this.fresh.push({ ax: kept[i], az: kept[i + 1], bx: kept[i + 2], bz: kept[i + 3], r: 0.05, wall: true });
    }
  }
  private file(x: number, z: number) {
    const k = cellKey(Math.floor(x / 32), Math.floor(z / 32));
    if (k !== this.walledK) {
      this.walledK = k;
      if (!this.walledIn.has(k)) {
        this.walledIn.add(k);
        this.buildings.file(x, z);
      }
    }
  }
  private fixed(x: number, z: number) { this.file(x, z); return this.buildings.list(x, z); }

  busy(x: number, z: number) { this.file(x, z); this.buildings.seek(x, z); return !!(this.buildings.any() || this.live.at(x, z) || this.buildings.near.at(x, z) >= 0 || this.water.at(x, z)); }

  fixedAt(x: number, z: number) { return this.fixed(x, z); }
  liveAt(x: number, z: number) { return this.live.at(x, z); }
  readonly outlined = new Set<string>();
  realAt(x: number, z: number) {
    const c = this.fixed(x, z);
    let r = this.real.get(c!);
    if (!c) return this.live.at(x, z);
    if (!r || r.n !== c.length) this.real.set(c, (r = { n: c.length, list: c.filter((b) => !b.mapped) }));
    const l = this.live.at(x, z);
    return l ? r.list.concat(l) : r.list;
  }
  private real = new WeakMap<Block[], { n: number; list: Block[] }>();

  near(x: number, z: number) {
    const a = this.fixed(x, z), b = this.live.at(x, z);
    return a && b ? a.concat(b) : a ?? b;
  }


  buildingAt(x: number, z: number): Building | undefined {
    const f = this.buildings, c = f.near, q = c.at(x, z);
    if (q >= 0) for (let i = c.start[q], e = c.start[q + 1]; i < e; i++) {
      const s = c.items[i];
      if (f.has(s, x, z) && !(this.zones.cells.size && this.built(f.b[s].id) && this.opened(x, z))) return f.b[s];
    }
    return undefined;
  }
  inWater(x: number, z: number) {
    const c = this.water.at(x, z);
    if (c) for (let i = 0; i < c.length; i++) if (c[i].has(x, z)) return true;
    return false;
  }
  anyNear(x0: number, z0: number, x1: number, z1: number) {
    return this.buildings.overlaps(x0, z0, x1, z1) || this.water.touches(x0, z0, x1, z1, (s) => s.x0 <= x1 && s.x1 >= x0 && s.z0 <= z1 && s.z1 >= z0);
  }

  hits(x: number, z: number, r: number, ignore?: string, wallsOnly = false) {
    if (!wallsOnly && this.hitsIn(this.live.at(x, z), x, z, r, ignore, false)) return true;
    this.file(x, z);
    const f = this.buildings;
    f.seek(x, z);
    return f.hits(x, z, r, ignore) || (!!f.here && this.hitsIn(f.here, x, z, r, ignore, wallsOnly));
  }
  private hitsIn(c: Block[] | undefined, x: number, z: number, r: number, ignore: string | undefined, wallsOnly: boolean) {
    if (!c) return false;
    for (let i = 0; i < c.length; i++) {
      const b = c[i], ax = b.ax, bx = b.bx, az = b.az, bz = b.bz, m = r + b.r;
      if (ax < bx ? x < ax - m || x > bx + m : x < bx - m || x > ax + m) continue;
      if (az < bz ? z < az - m || z > bz + m : z < bz - m || z > az + m) continue;
      if ((ignore !== undefined && b.owner === ignore) || (wallsOnly && !b.wall)) continue;
      const t = segT(x, z, ax, az, bx, bz), dx = ax + (bx - ax) * t - x, dz = az + (bz - az) * t - z;
      if (dx * dx + dz * dz < m * m) return true;
    }
    return false;
  }

  free(x: number, z: number, r = 0.4) { return !this.hits(x, z, r) && !this.buildingAt(x, z) && !this.inWater(x, z); }

  push(p: { x: number; z: number }, r: number, ignore?: string, skipLive = false) {
    const l = !skipLive && this.pushIn(this.live.at(p.x, p.z), p, r, ignore);
    return this.pushIn(this.fixed(p.x, p.z), p, r, ignore) || l;
  }
  private pushIn(c: Block[] | undefined, p: { x: number; z: number }, r: number, ignore?: string) {
    if (!c) return false;
    let moved = false;
    for (let i = 0; i < c.length; i++) {
      const b = c[i], ax = b.ax, bx = b.bx, e = r + b.r;
      if (ax < bx ? p.x < ax - e || p.x > bx + e : p.x < bx - e || p.x > ax + e) continue;
      if (ignore !== undefined && b.owner === ignore) continue;
      const t = segT(p.x, p.z, b.ax, b.az, b.bx, b.bz);
      let dx = p.x - (b.ax + (b.bx - b.ax) * t), dz = p.z - (b.az + (b.bz - b.az) * t);
      const m = r + b.r, d2 = dx * dx + dz * dz;
      if (d2 >= m * m) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-5) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
      p.x += dx * (m - d); p.z += dz * (m - d);
      moved = true;
    }
    return moved;
  }

  crossesWall(ax: number, az: number, bx: number, bz: number, ignore?: string) {
    const steps = Math.max(1, Math.ceil(dist(bx - ax, bz - az) / 2.5));
    let seen = -1;
    for (let i = 0; i <= steps; i++) {
      const x = ax + ((bx - ax) * i) / steps, z = az + ((bz - az) * i) / steps;
      this.file(x, z);
      const k = cellKey(Math.floor(x / 8), Math.floor(z / 8));
      if (k === seen) continue;
      seen = k;
      const f = this.buildings;
      f.seek(x, z);
      if (f.crosses(ax, az, bx, bz, ignore)) return true;
      const c = f.here;
      if (c) for (const b of c) if (b.wall && (ignore === undefined || b.owner !== ignore) && crosses(ax, az, bx, bz, b.ax, b.az, b.bx, b.bz)) return true;
    }
    return false;
  }

  clearLine(ax: number, az: number, bx: number, bz: number, r = 0.3, ignore?: string) {
    if (this.crossesWall(ax, az, bx, bz, ignore)) return false;
    const len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 0.6));
    for (let i = 1; i <= steps; i++) {
      const x = ax + ((bx - ax) * i) / steps, z = az + ((bz - az) * i) / steps;
      if (this.hits(x, z, r, ignore) || this.inWater(x, z)) return false;
    }
    return true;
  }
}

export function slice(v: ArrayLike<number>, idx: ArrayLike<number>, ground: (x: number, z: number) => number, height = 1, ox = 0, oy = 0, oz = 0, floors?: Floors) {
  const out: number[] = [], cache = new Map<number, number>(), P = new Float64Array(9), cut: number[] = [];
  let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i + 2 < v.length; i += 3) {
    if (v[i] < x0) x0 = v[i]; if (v[i] > x1) x1 = v[i];
    if (v[i + 2] < z0) z0 = v[i + 2]; if (v[i + 2] > z1) z1 = v[i + 2];
  }
  if (x0 > x1) return out;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const g = ground(ox + x0 + ((x1 - x0) * i) / 4, oz + z0 + ((z1 - z0) * j) / 4) + height - oy;
    if (g < lo) lo = g; if (g > hi) hi = g;
  }
  lo -= 2; hi += floors ? 4 : 2;
  const at = (x: number, z: number) => {
    const i = Math.round(x / 3), j = Math.round(z / 3), k = cellKey(i, j);
    let g = cache.get(k);
    if (g === undefined) cache.set(k, (g = ground(i * 3, j * 3) + height));
    return g;
  };
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    if ((v[a + 1] > hi && v[b + 1] > hi && v[c + 1] > hi) || (v[a + 1] < lo && v[b + 1] < lo && v[c + 1] < lo)) continue;
    for (let k = 0; k < 3; k++) { const n = idx[t + k] * 3; P[k * 3] = v[n] + ox; P[k * 3 + 1] = v[n + 1] + oy; P[k * 3 + 2] = v[n + 2] + oz; }
    const cx = (P[0] + P[3] + P[6]) / 3, cz = (P[2] + P[5] + P[8]) / 3;
    let y = at(cx, cz);
    if (floors) {
      for (let k = 0; k < 5; k++) {
        const t = floors.at(cx + (k === 1 ? 0.6 : k === 2 ? -0.6 : 0), cz + (k === 3 ? 0.6 : k === 4 ? -0.6 : 0)) + height;
        if (t > y) y = t;
      }
    }
    cut.length = 0;
    for (let k = 0; k < 3; k++) {
      const i = k * 3, j = ((k + 1) % 3) * 3, u = P[i + 1] - y, w = P[j + 1] - y;
      if ((u > 0) === (w > 0)) continue;
      const f = u / (u - w);
      cut.push(P[i] + (P[j] - P[i]) * f, P[i + 2] + (P[j + 2] - P[i + 2]) * f);
    }
    if (cut.length !== 4 || dist(cut[2] - cut[0], cut[3] - cut[1]) < 0.02) continue;
    const n = out.length;
    if (n && join(out, n - 4, cut)) continue;
    out.push(cut[0], cut[1], cut[2], cut[3]);
  }
  return out;
}
function join(o: number[], i: number, c: number[]) {
  const dx = o[i + 2] - o[i], dz = o[i + 3] - o[i + 1], l = dist(dx, dz), ux = dx / l, uz = dz / l;
  for (let e = 0; e < 4; e += 2) {
    const px = c[e] - o[i], pz = c[e + 1] - o[i + 1];
    if (Math.abs(pz * ux - px * uz) > 0.04) return false;
  }
  const s0 = (c[0] - o[i]) * ux + (c[1] - o[i + 1]) * uz, s1 = (c[2] - o[i]) * ux + (c[3] - o[i + 1]) * uz;
  const a = Math.min(s0, s1), b = Math.max(s0, s1);
  if (a > l + 0.05 || b < -0.05) return false;
  const x = o[i], z = o[i + 1], m0 = Math.min(0, a), m1 = Math.max(l, b);
  o[i] = x + ux * m0; o[i + 1] = z + uz * m0; o[i + 2] = x + ux * m1; o[i + 3] = z + uz * m1;
  return true;
}
