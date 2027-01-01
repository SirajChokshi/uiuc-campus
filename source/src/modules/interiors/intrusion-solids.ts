

import { PROPS, type Cell } from '../../core/intrusion.ts';
import { GROUP, RAPIER, refreshQueries, type Physics, type Tag } from '../../core/physics.ts';
import { carve, carving, prisms, type Carve, type Prism } from './carve.ts';
import { goBelow } from './hillclimb/walkin-dh-ground-body.ts';
import { edgeDist, inPoly, inRect, rectOf, segDist, type Rect } from './geom.ts';
import { fittingOf } from './hero-site.ts';
import type { HeroSpec } from './hero-spec.ts';

const DEEP = 0.3, BITE = 0.3;
const BODY = 2.4;
const DOOR = 1.2;
const CELL = 8, STEP = 0.4;
const SMALL = 1.5;
const OWN = /^(interior|home|walkin|steps$|door)/, OWN_ID = /^(stoop:|walkin|interior|int_)/;
const THRESHOLD = /building|landmark|rail|step|stoop|ramp|stair|ground|bridge|wall|door|infra|static|sill|curb/;
const BARRIER = /fence|construction|scaffold|hedge|chain|tree|bush|shrub|net/;

interface Room { cell: Cell; box: Rect; clear: boolean; well: boolean; tall: boolean }
interface Way { a: [number, number]; b: [number, number]; y: number; r: number }
interface Taken { c: RAPIER.Collider; rest: RAPIER.Collider[]; want: boolean; undo: () => void }
type Box = [number, number, number, number, number, number];
type Keep = 'door' | '';

const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
const turn = (q: { x: number; y: number; z: number; w: number }, x: number, y: number, z: number, o: number[]) => {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  o[0] = x + q.w * tx + q.y * tz - q.z * ty; o[1] = y + q.w * ty + q.z * tx - q.x * tz; o[2] = z + q.w * tz + q.x * ty - q.y * tx;
  return o;
};
const meshes = new WeakMap<object, Box>();

function boxOf(c: RAPIER.Collider): Box | null {
  const t = c.shapeType(), p = c.translation(), q = c.rotation(), o = [0, 0, 0];
  if (t === RAPIER.ShapeType.Cuboid) {
    const e = c.halfExtents()!, b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      turn(q, i & 1 ? e.x : -e.x, i & 2 ? e.y : -e.y, i & 4 ? e.z : -e.z, o);
      for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], o[k]); b[k + 3] = Math.max(b[k + 3], o[k]); }
    }
    return [b[0] + p.x, b[1] + p.y, b[2] + p.z, b[3] + p.x, b[4] + p.y, b[5] + p.z];
  }
  if (t === RAPIER.ShapeType.Cylinder) {
    const r = c.radius(), h = c.halfHeight(), w = Math.hypot(r, h);
    return [p.x - w, p.y - w, p.z - w, p.x + w, p.y + w, p.z + w];
  }
  if (t !== RAPIER.ShapeType.TriMesh) return null;
  let b = meshes.get(c.shape);
  if (!b) {
    b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const V = c.vertices();
    for (let i = 0; i < V.length; i += 3) {
      turn(q, V[i], V[i + 1], V[i + 2], o);
      for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], o[k]); b[k + 3] = Math.max(b[k + 3], o[k]); }
    }
    meshes.set(c.shape, b);
  }
  return [b[0] + p.x, b[1] + p.y, b[2] + p.z, b[3] + p.x, b[4] + p.y, b[5] + p.z];
}

export function stairsIn(spec: HeroSpec) {
  return new Set(spec.levels.flatMap((l) => l.rooms.filter((r) => /stair/i.test(r.room.kind)).map((r) => r.room.polygon)));
}

export function wellsIn(spec: HeroSpec, cells: readonly Cell[]) {
  const rooms = new Set(spec.levels.flatMap((l) => l.rooms.map((r) => r.room.polygon)));
  return new Set(cells.filter((c) => !rooms.has(c.polygon)));
}

export function waysOf(spec: HeroSpec, wells: ReadonlySet<Cell> = new Set()) {
  const F = fittingOf(spec), ways: Way[] = [];
  const walked = (h: HeroSpec['hops'][number]) => [...wells].some((w) => Math.abs(w.bottom - h.at.y) < 6 && (inPoly(w.polygon, ...h.at.at) || edgeDist(w.polygon, ...h.at.at) < 2));
  for (const e of spec.exits) ways.push({ a: [e.at.at[0], e.at.at[1]], b: [e.inside.at[0], e.inside.at[1]], y: e.inside.y, r: Math.max(DOOR, e.width / 2 + 0.5) });
  for (const h of spec.hops) if (h.leave && !walked(h)) ways.push({ a: [h.at.at[0], h.at.at[1]], b: [h.at.at[0], h.at.at[1]], y: h.at.y, r: DOOR });
  for (const l of F?.links ?? []) ways.push({ a: [l.at.at[0], l.at.at[1]], b: [l.at.at[0], l.at.at[1]], y: l.at.y, r: DOOR });
  for (const w of spec.behind?.ways ?? []) ways.push({ a: [w.at.at[0], w.at.at[1]], b: [w.at.at[0], w.at.at[1]], y: w.at.y, r: DOOR });
  return { ways, hosts: new Set([spec.b.id, ...(F?.joined ?? [])].flatMap((id) => [id, `grounds:cut:${id}`])) };
}

export class SolidRooms {
  readonly box: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  private grid = new Map<number, Room[]>();
  private rooms: Room[];
  private ways: Way[];
  private cuts = new Map<Keep, Carve | null>();
  private floor: (x: number, y: number, z: number, up: number) => number | undefined;

  constructor(cells: readonly Cell[], ways: Way[], floor: (x: number, y: number, z: number, up: number) => number | undefined, wells: ReadonlySet<Cell> = new Set(), stairs: ReadonlySet<Cell['polygon']> = new Set()) {
    this.ways = ways; this.floor = floor;
    this.rooms = cells.map((cell) => ({ cell, box: rectOf(cell.polygon[0]), clear: ((cell.keeps ?? 0) & PROPS) === 0, well: wells.has(cell), tall: wells.has(cell) || stairs.has(cell.polygon) }));
    this.rooms.sort((a, b) => +a.clear - +b.clear || +b.well - +a.well);
    for (const r of this.rooms) {
      const b = r.box, B = this.box;
      B[0] = Math.min(B[0], b.x0); B[1] = Math.min(B[1], r.cell.bottom); B[2] = Math.min(B[2], b.z0);
      B[3] = Math.max(B[3], b.x1); B[4] = Math.max(B[4], r.cell.top); B[5] = Math.max(B[5], b.z1);
      for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) {
        const k = key(i, j), l = this.grid.get(k);
        if (l) l.push(r); else this.grid.set(k, [r]);
      }
    }
  }

  private at(x: number, y0: number, y1: number, z: number) {
    const l = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return undefined;
    for (const r of l) {
      const c = r.cell;
      if (y1 < c.bottom + BITE || y0 > (r.tall ? c.top : Math.min(c.top, c.bottom + BODY)) || !inRect(r.box, x, z) || !inPoly(c.polygon, x, z)) continue;
      return r;
    }
    return undefined;
  }

  private byDoor(x: number, y: number, z: number) {
    for (const w of this.ways) if (Math.abs(w.y - y) < 2.5 && segDist(x, z, w.a, w.b).d < w.r) return true;
    return false;
  }

  private under(r: Room, x: number, z: number) { return r.well ? r.cell.bottom : this.floor(x, r.cell.bottom, z, r.tall ? r.cell.top - r.cell.bottom - 1 : 1); }

  intrudes(x: number, y0: number, y1: number, z: number, doors: Keep) {
    const r = this.at(x, y0, y1, z);
    if (!r?.clear) return false;
    if (doors && this.byDoor(x, r.cell.bottom, z)) return false;
    if (edgeDist(r.cell.polygon, x, z) < DEEP) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        if (!this.at(x + Math.cos(a) * DEEP, y0, y1, z + Math.sin(a) * DEEP)?.clear) return false;
      }
    }
    const f = this.under(r, x, z);
    return f !== undefined && y1 >= f + BITE;
  }

  keeps(x: number, y0: number, y1: number, z: number, doors: Keep) {
    const r = this.at(x, y0, y1, z);
    return !r?.clear || (!!doors && this.byDoor(x, r.cell.bottom, z)) || this.under(r, x, z) === undefined;
  }

  holds(x: number, y: number, z: number) {
    const r = this.at(x, y, y + BITE + 0.1, z);
    return !!r?.clear && !this.byDoor(x, r.cell.bottom, z) && this.under(r, x, z) !== undefined;
  }

  span(x: number, y0: number, y1: number, z: number, doors: Keep) {
    let lo = Infinity, hi = -Infinity;
    for (const r of this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const c = r.cell;
      if (!r.clear || y1 < c.bottom + BITE || y0 > c.top || !inRect(r.box, x, z) || !inPoly(c.polygon, x, z)) continue;
      if (doors === 'door' && this.byDoor(x, c.bottom, z)) continue;
      lo = Math.min(lo, c.bottom - 0.05); hi = Math.max(hi, c.top);
    }
    return [Math.max(lo, y0), Math.min(hi, y1)];
  }

  refloor() { this.cuts.clear(); }

  carve(doors: Keep) {
    let C = this.cuts.get(doors);
    if (C !== undefined) return C;
    const list: Prism[] = [], zones: Carve['zones'] = [];
    for (const r of this.rooms) {
      if (!r.clear) { for (const zone of prisms(r.cell.polygon, r.cell.bottom - 1, r.cell.top + 1)) zones.push({ zone, prisms: [] }); continue; }
      const P = prisms(r.cell.polygon, r.cell.bottom + 0.05, r.cell.top);
      list.push(...P);
      if (r.well) continue;
      const b = r.box, g = Math.max(0.5, Math.sqrt(((b.x1 - b.x0) * (b.z1 - b.z0)) / 4000));
      for (let z = b.z0; z < b.z1; z += g) {
        let from = NaN;
        for (let x = b.x0; ; x += g) {
          const bare = x < b.x1 && inPoly(r.cell.polygon, x + g / 2, z + g / 2) && this.under(r, x + g / 2, z + g / 2) === undefined;
          if (bare && from !== from) from = x;
          if (!bare && from === from) { for (const zone of prisms([[[from, z], [x, z], [x, z + g], [from, z + g]]], r.cell.bottom - 1, r.cell.top + 1)) zones.push({ zone, prisms: [] }); from = NaN; }
          if (x >= b.x1) break;
        }
      }
    }
    if (doors) for (const w of this.ways) {
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l = Math.hypot(dx, dz), ux = l > 0.01 ? dx / l : 1, uz = l > 0.01 ? dz / l : 0, r = w.r;
      const ring: [number, number][] = [[w.a[0] - (ux + uz) * r, w.a[1] - (uz - ux) * r], [w.b[0] + (ux - uz) * r, w.b[1] + (uz + ux) * r], [w.b[0] + (ux + uz) * r, w.b[1] + (uz - ux) * r], [w.a[0] - (ux - uz) * r, w.a[1] - (uz + ux) * r]];
      for (const zone of prisms([ring], w.y - 1, w.y + 3)) zones.push({ zone, prisms: [] });
    }
    this.cuts.set(doors, (C = carving(list, zones)));
    return C;
  }
}

export function openGround(ph: Physics, R: SolidRooms) {
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  return goBelow(ph, (x, y, z) => {
    if (!R.holds(x, y, z)) return false;
    ray.origin.x = x; ray.origin.y = y + BODY; ray.origin.z = z;
    const d = ph.ground.castRay(ray, BODY - 0.05, true);
    return d >= 0;
  });
}

export class OutdoorSolids {
  private ph: Physics;
  private R: SolidRooms;
  private hosts: ReadonlySet<string>;
  private own: () => readonly RAPIER.Collider[];
  private judged = new WeakMap<RAPIER.Collider, boolean>();
  private taken = new Map<RAPIER.Collider, Taken>();
  private made = new WeakSet<RAPIER.Collider>();
  private count = -1;
  private held = -1;
  private age = 0;
  readonly log: { kind: string; id?: string; at: number[] }[] = [];

  constructor(ph: Physics, R: SolidRooms, hosts: ReadonlySet<string>, own: () => readonly RAPIER.Collider[]) {
    this.ph = ph; this.R = R; this.hosts = hosts; this.own = own;
  }

  private outdoor(c: RAPIER.Collider) {
    const ph = this.ph;
    if (c === ph.ground || c.isSensor() || this.made.has(c) || c.parent()) return false;
    if (!((c.collisionGroups() >>> 16) & (GROUP.ground | GROUP.static | GROUP.prop))) return false;
    const t = ph.tagOf(c);
    return !(t && (OWN.test(t.kind) || (t.id && (this.hosts.has(t.id) || OWN_ID.test(t.id)))));
  }

  sweep(all = false) {
    const ph = this.ph, n = ph.world.colliders.len();
    let changed = false;
    for (const [c, t] of this.taken) {
      if (c.isValid()) continue;
      for (const r of t.rest) ph.remove(r);
      this.taken.delete(c); changed = true;
    }
    const mine = this.own();
    if (mine.length !== this.held) {
      const grew = this.held > 0;
      this.held = mine.length; this.judged = new WeakMap(); this.R.refloor(); all = true;
      if (grew && this.taken.size) { this.give(); this.log.length = 0; }
    }
    if (!mine.length) return 0;
    if (all || n !== this.count || ++this.age > 3) {
      this.age = 0;
      const B = this.R.box, own = new Set(mine), found: RAPIER.Collider[] = [];
      ph.world.forEachCollider((c) => {
        if (this.judged.get(c) === false || this.taken.has(c) || !c.isEnabled()) return;
        if (own.has(c) || !this.outdoor(c)) { this.judged.set(c, false); return; }
        const b = boxOf(c);
        if (!b || b[3] < B[0] || b[0] > B[3] || b[4] < B[1] || b[1] > B[4] || b[5] < B[2] || b[2] > B[5] || !this.intrudes(c, b)) { this.judged.set(c, false); return; }
        found.push(c);
      });
      for (const c of found) { this.take(c); changed = true; }
    }
    if (changed) refreshQueries(ph);
    this.count = ph.world.colliders.len();
    return this.taken.size;
  }

  private doors(c: RAPIER.Collider): Keep {
    const k = this.ph.tagOf(c)?.kind ?? 'static';
    if ((c.collisionGroups() >>> 16) & GROUP.ground) return 'door';
    return THRESHOLD.test(k) && !BARRIER.test(k) ? 'door' : '';
  }

  private intrudes(c: RAPIER.Collider, b: Box) {
    const R = this.R, t = c.shapeType(), p = c.translation(), q = c.rotation(), o = [0, 0, 0], doors = this.doors(c);
    if (t === RAPIER.ShapeType.Cuboid) {
      const e = c.halfExtents()!, nx = Math.min(100, Math.max(1, Math.ceil((2 * e.x) / STEP))), nz = Math.min(100, Math.max(1, Math.ceil((2 * e.z) / STEP)));
      const flat = Math.abs(q.x) < 0.01 && Math.abs(q.z) < 0.01, ny = flat ? 1 : Math.min(20, Math.max(1, Math.ceil((2 * e.y) / STEP)));
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) for (let k = 0; k < ny; k++) {
        turn(q, -e.x + (2 * e.x * i) / nx, flat ? 0 : -e.y + (2 * e.y * k) / ny, -e.z + (2 * e.z * j) / nz, o);
        const y0 = flat ? b[1] : p.y + o[1], y1 = flat ? b[4] : y0 + (2 * e.y) / ny;
        if (R.intrudes(p.x + o[0], y0, y1, p.z + o[2], doors)) return true;
      }
      return false;
    }
    if (t === RAPIER.ShapeType.Cylinder) {
      const r = c.radius() * 0.8, h = c.halfHeight();
      if (R.intrudes(p.x, p.y - h, p.y + h, p.z, doors)) return true;
      for (let i = 0; i < 8; i++) if (R.intrudes(p.x + Math.cos(i * 0.785) * r, p.y - h, p.y + h, p.z + Math.sin(i * 0.785) * r, doors)) return true;
      return false;
    }
    const V = c.vertices(), I = c.indices()!, B = R.box, W = new Float64Array(9);
    for (let i = 0; i + 2 < I.length; i += 3) {
      for (let k = 0; k < 3; k++) { const v = I[i + k] * 3; turn(q, V[v], V[v + 1], V[v + 2], o); W[k * 3] = o[0] + p.x; W[k * 3 + 1] = o[1] + p.y; W[k * 3 + 2] = o[2] + p.z; }
      if (Math.max(W[0], W[3], W[6]) < B[0] || Math.min(W[0], W[3], W[6]) > B[3] || Math.max(W[2], W[5], W[8]) < B[2] || Math.min(W[2], W[5], W[8]) > B[5]) continue;
      if (Math.max(W[1], W[4], W[7]) < B[1] || Math.min(W[1], W[4], W[7]) > B[4]) continue;
      const n = Math.min(60, Math.max(1, Math.ceil(Math.max(Math.hypot(W[3] - W[0], W[4] - W[1], W[5] - W[2]), Math.hypot(W[6] - W[0], W[7] - W[1], W[8] - W[2]), Math.hypot(W[6] - W[3], W[7] - W[4], W[8] - W[5])) / STEP)));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
        const x = W[0] + ((W[3] - W[0]) * u + (W[6] - W[0]) * v) / n, y = W[1] + ((W[4] - W[1]) * u + (W[7] - W[4]) * v) / n, z = W[2] + ((W[5] - W[2]) * u + (W[8] - W[5]) * v) / n;
        if (R.intrudes(x, y, y, z, doors)) return true;
      }
    }
    return false;
  }

  private add(c: RAPIER.Collider, d: RAPIER.ColliderDesc, tag: Tag | undefined) {
    d.setCollisionGroups(c.collisionGroups()).setSolverGroups(c.solverGroups()).setFriction(c.friction()).setRestitution(c.restitution());
    const r = this.ph.tag(this.ph.world.createCollider(d), tag ?? { kind: 'static' });
    this.made.add(r);
    return r;
  }

  private rest(c: RAPIER.Collider, tag: Tag | undefined): RAPIER.Collider[] {
    const t = c.shapeType(), p = c.translation(), q = c.rotation(), doors = this.doors(c), o = [0, 0, 0];
    if (t === RAPIER.ShapeType.Cylinder) return [];
    if (t === RAPIER.ShapeType.Cuboid) {
      const e = c.halfExtents()!, long = Math.max(e.x, e.z) * 2;
      if (long <= SMALL && e.y < 2 && !doors) return [];
      const alongX = e.x >= e.z, n = Math.min(200, Math.ceil(long / 0.25)), m = Math.min(40, Math.max(1, Math.ceil((2 * (alongX ? e.z : e.x)) / 0.25)));
      const flat = Math.abs(q.x) < 0.01 && Math.abs(q.z) < 0.01;
      if (flat) {
        const out: RAPIER.Collider[] = [], gone = new Uint8Array(n * m), stay = new Uint8Array(n * m), lo = p.y - e.y, hi = p.y + e.y;
        let y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
          const a = -1 + (2 * i + 1) / n, b = -1 + (2 * j + 1) / m;
          turn(q, (alongX ? a : b) * e.x, 0, (alongX ? b : a) * e.z, o);
          if (this.R.keeps(p.x + o[0], lo, hi, p.z + o[2], doors)) { stay[i * m + j] = 1; continue; }
          if (!this.R.intrudes(p.x + o[0], lo, hi, p.z + o[2], doors)) continue;
          const [u, v] = this.R.span(p.x + o[0], lo, hi, p.z + o[2], doors);
          y0 = Math.min(y0, u); y1 = Math.max(y1, v);
          for (let k = Math.max(0, i - 1); k <= Math.min(n - 1, i + 1); k++) for (let l = Math.max(0, j - 1); l <= Math.min(m - 1, j + 1); l++) gone[k * m + l] = 1;
        }
        for (let i = 0; i < gone.length; i++) if (stay[i]) gone[i] = 0;
        const put = (i0: number, i1: number, j0: number, j1: number, b0: number, b1: number) => {
          const a = -1 + (i0 + i1) / n, b = -1 + (j0 + j1) / m, ha = (i1 - i0) / n, hb = (j1 - j0) / m;
          turn(q, (alongX ? a : b) * e.x, 0, (alongX ? b : a) * e.z, o);
          out.push(this.add(c, RAPIER.ColliderDesc.cuboid((alongX ? ha : hb) * e.x, (b1 - b0) / 2, (alongX ? hb : ha) * e.z).setTranslation(p.x + o[0], (b0 + b1) / 2, p.z + o[2]).setRotation(q), tag));
        };
        if (y0 - lo > 0.1) put(0, n, 0, m, lo, y0);
        if (hi - y1 > 0.1) put(0, n, 0, m, y1, hi);
        const done = gone.slice();
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
          if (done[i * m + j]) continue;
          let j1 = j + 1, i1 = i + 1;
          while (j1 < m && !done[i * m + j1]) j1++;
          while (i1 < n && done.subarray(i1 * m + j, i1 * m + j1).every((v) => !v)) i1++;
          for (let k = i; k < i1; k++) done.fill(1, k * m + j, k * m + j1);
          put(i, i1, j, j1, Math.max(lo, y0), Math.min(hi, y1));
        }
        return out;
      }
    }
    const C = this.R.carve(doors);
    if (!C) return [];
    let V: Float32Array, I: Uint32Array;
    if (t === RAPIER.ShapeType.Cuboid) {
      const e = c.halfExtents()!;
      V = new Float32Array(24);
      for (let i = 0; i < 8; i++) V.set([i & 1 ? e.x : -e.x, i & 2 ? e.y : -e.y, i & 4 ? e.z : -e.z], i * 3);
      I = Uint32Array.from([0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]);
    } else { V = c.vertices(); I = c.indices()!; }
    const W = new Float64Array(V.length);
    for (let i = 0; i < V.length; i += 3) { turn(q, V[i], V[i + 1], V[i + 2], o); W[i] = o[0] + p.x; W[i + 1] = o[1] + p.y; W[i + 2] = o[2] + p.z; }
    const v: number[] = [], ix: number[] = [], map = new Int32Array(V.length / 3).fill(-1);
    const put = (i: number) => { if (map[i] < 0) { map[i] = v.length / 3; v.push(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]); } return map[i]; };
    for (let i = 0; i + 2 < I.length; i += 3) {
      const a = I[i], b = I[i + 1], d = I[i + 2], F = carve(C, W, a, b, d);
      if (!F) { ix.push(put(a), put(b), put(d)); continue; }
      for (const f of F) {
        const s = v.length / 3;
        for (const k of f) v.push(k[0], k[1], k[2]);
        for (let k = 1; k + 1 < f.length; k++) ix.push(s, s + k, s + k + 1);
      }
    }
    return ix.length ? [this.add(c, RAPIER.ColliderDesc.trimesh(Float32Array.from(v), Uint32Array.from(ix)), tag)] : [];
  }

  private take(c: RAPIER.Collider) {
    const tag = this.ph.tagOf(c), set = c.setEnabled, is = c.isEnabled, rest = this.rest(c, tag);
    const ownSet = Object.hasOwn(c, 'setEnabled'), ownIs = Object.hasOwn(c, 'isEnabled');
    const undo = () => {
      const x = c as { setEnabled?: unknown; isEnabled?: unknown };
      if (ownSet) c.setEnabled = set; else delete x.setEnabled;
      if (ownIs) c.isEnabled = is; else delete x.isEnabled;
    };
    const t: Taken = { c, rest, want: true, undo };
    set.call(c, false);
    c.setEnabled = (on: boolean) => { t.want = on; for (const r of t.rest) if (r.isValid()) r.setEnabled(on); };
    c.isEnabled = () => t.want;
    this.taken.set(c, t);
    const p = c.translation();
    this.log.push({ kind: tag?.kind ?? 'static', id: tag?.id, at: [p.x, p.y, p.z] });
  }

  give() {
    for (const [c, t] of this.taken) {
      for (const r of t.rest) this.ph.remove(r);
      t.undo();
      if (c.isValid()) c.setEnabled(t.want);
    }
    if (this.taken.size) refreshQueries(this.ph);
    this.taken.clear();
  }
}
