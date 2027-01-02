import { playBounds } from '../../../cutover/build-bounds.ts';
import type { Road } from '../../../core/data.ts';
import { isDrivable, type RoadHit } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { memberOf, type Body } from '../body.ts';
import type { Placement } from '../placement.ts';
import { onBandTower } from './band-tower.ts';
import { escapeIndoors } from './indoors-out.ts';

const CELL = 0.5;
const RISE = 0.45;
const DROP = 4;
const LOW = 0.5, HIGH = 1.7, R = 0.24;
const BUDGET = 4000;
const TOTAL = 6000;
const FAR = 150;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const rooted = (c: RAPIER.Collider) => !c.parent() || c.parent()!.isFixed();

const street = (r: Road) => isDrivable(r) && r.kind !== 'service' && !r.tunnel && !r.bridge && r.tags?.access !== 'private' && r.tags?.access !== 'no';
const anyWay = (r: Road) => r.kind !== 'rail' && !r.tunnel && !r.bridge && r.tags?.indoor !== 'yes' && r.tags?.access !== 'private';

interface Cell { i: number; j: number; y: number; k: number }

export class WayOut {
  private w: Physics['world'];
  private ctx: Ctx;
  private shape = new RAPIER.Capsule((HIGH - LOW) / 2 - R, R);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private ox: number;
  private oz: number;
  private goals: RoadHit[];
  private isGoal: (r: Road) => boolean;
  private shut = new Map<number, number>();
  private free = new Map<number, number>();
  private spent = 0;

  constructor(ctx: Ctx, x: number, z: number) {
    this.ctx = ctx; this.w = ctx.physics.world;
    this.ox = x + 0.0037; this.oz = z + 0.0029;
    this.isGoal = street;
    this.goals = ctx.geo.roadsNear(x, z, FAR, street).slice(0, 6);
    if (!this.goals.length) { this.isGoal = anyWay; this.goals = ctx.geo.roadsNear(x, z, FAR, anyWay).slice(0, 6); }
  }

  get usable() { return this.goals.length > 0; }

  heading(p: V3) { const g = this.goals[0]; return g ? Math.atan2(g.z - p.z, g.x - p.x) : 0; }
  known(p: V3) {
    const v = this.shut.get((Math.round((p.x - this.ox) / CELL) + 4096) * 8192 + Math.round((p.z - this.oz) / CELL) + 4096);
    return v !== undefined && Math.abs(v - p.y) < 0.5;
  }

  private X(i: number) { return this.ox + i * CELL; }
  private Z(j: number) { return this.oz + j * CELL; }

  private onGoal(x: number, y: number, z: number) {
    if (Math.abs(y - this.ctx.geo.height(x, z)) > 1.5) return false;
    const h = this.ctx.geo.nearestRoad(x, z, 12, this.isGoal);
    return !!h && h.dist <= Math.max(1, (h.road.width || 3) / 2);
  }

  private floor(x: number, top: number, z: number, depth: number) {
    this.ray.origin.x = x; this.ray.origin.y = top; this.ray.origin.z = z;
    const hit = this.w.castRay(this.ray, depth, true, FLAGS, MASK, undefined, undefined, rooted);
    return !hit ? -Infinity : hit.timeOfImpact <= 0 ? NaN : top - hit.timeOfImpact;
  }

  private move(x: number, y: number, z: number, nx: number, nz: number) {
    const dx = nx - x, dz = nz - z, d = Math.hypot(dx, dz), mid = (LOW + HIGH) / 2;
    if (d > 1e-3 && this.w.castShape({ x, y: y + mid, z }, ID, { x: dx / d, y: 0, z: dz / d }, this.shape, 0, d, true, FLAGS, MASK, undefined, undefined, rooted)) return NaN;
    const f = this.floor(nx, y + RISE, nz, RISE + DROP);
    if (!(f > -Infinity)) return NaN;
    if (Math.abs(f - y) > 0.02 && this.w.intersectionWithShape({ x: nx, y: f + mid, z: nz }, ID, this.shape, FLAGS, MASK, undefined, undefined, rooted)) return NaN;
    return f;
  }

  held(p: V3, strict = false): boolean {
    if (!this.usable || onBandTower(this.ctx.physics, p.x, p.y, p.z)) return false;
    const under = this.floor(p.x + 0.003, p.y + 0.3, p.z + 0.002, 3);
    const y0 = under > -Infinity ? under : p.y;
    if (this.onGoal(p.x, y0, p.z)) return false;
    const i0 = Math.round((p.x - this.ox) / CELL), j0 = Math.round((p.z - this.oz) / CELL);
    const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
    const known = (m: Map<number, number>, k: number, y: number) => { const v = m.get(k); return v !== undefined && Math.abs(v - y) < 0.5; };
    if (known(this.shut, key(i0, j0), y0)) return true;
    if (known(this.free, key(i0, j0), y0)) return false;

    const goals = this.goals;
    const guess = (i: number, j: number) => { let g = Infinity; const x = this.X(i), z = this.Z(j); for (const q of goals) g = Math.min(g, Math.hypot(q.x - x, q.z - z)); return g; };
    const heap: Cell[] = [], seen = new Set<number>(), found: Cell[] = [];
    const push = (c: Cell) => {
      let k = heap.push(c) - 1;
      while (k > 0) { const u = (k - 1) >> 1; if (heap[u].k <= c.k) break; heap[k] = heap[u]; k = u; }
      heap[k] = c;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1].k < heap[c].k) c++;
          if (heap[c].k >= last.k) break;
          heap[k] = heap[c]; k = c;
        }
        heap[k] = last;
      }
      return top;
    };
    let out = false, cut = false;
    const limit = Math.min(strict ? 1500 : BUDGET, TOTAL - this.spent);
    const visit = (x: number, y: number, z: number, i: number, j: number) => {
      const k = key(i, j);
      if (out || seen.has(k)) return;
      const f = this.move(x, y, z, this.X(i), this.Z(j));
      if (Number.isNaN(f)) return;
      seen.add(k);
      if (known(this.free, k, f)) { out = true; return; }
      if (known(this.shut, k, f)) return;
      const c = { i, j, y: f, k: guess(i, j) };
      found.push(c); push(c);
    };
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) visit(p.x, y0, p.z, i0 + a, j0 + b);
    while (heap.length && !out) {
      if (found.length >= limit) { out = cut = true; break; }
      const c = pop(), x = this.X(c.i), z = this.Z(c.j);
      if (((c.i | c.j) & 1) === 0 && this.onGoal(x, c.y, z)) { out = true; break; }
      for (const [a, b] of SIDES) visit(x, c.y, z, c.i + a, c.j + b);
    }
    this.spent += found.length;
    if (cut && strict) return true;
    if (out) this.free.set(key(i0, j0), y0);
    else { this.shut.set(key(i0, j0), y0); for (const c of found) this.shut.set(key(c.i, c.j), c.y); }
    return !out;
  }
}

function plain(ctx: Ctx, body: Body, x: number, y: number, z: number, g: number) {
  const c = body.floorAt(x, y + 0.1, z, 0.2)?.collider;
  if (c && (memberOf(c, GROUP.vehicle | GROUP.resting) || !rooted(c) || (y - g > 0.3 && memberOf(c, GROUP.prop)))) return false;
  return ctx.services.world?.surfaceAt?.(x, z, y) !== 'water';
}

function wayOut(ctx: Ctx, body: Body, where: Placement, way: WayOut, p: V3): V3 | null {
  const b = playBounds(ctx.data.manifest.bounds);
  let tries = 0;
  const ok = (x: number, y: number, z: number, g: number) => {
    if (x < b.minX + 2 || x > b.maxX - 2 || z < b.minZ + 2 || z > b.maxZ - 2) return false;
    if (way.known({ x, y, z }) || !plain(ctx, body, x, y, z, g) || where.enclosure(x, y, z)) return false;
    return ++tries <= 40 && !way.held({ x, y, z }, true);
  };
  const toward = way.heading(p);
  for (let r = 2; r <= 30 && tries <= 40; r += r < 10 ? 1.5 : 3) {
    const n = Math.min(16, Math.round(r * 1.5));
    for (let i = 0; i < n && tries <= 40; i++) {
      const k = i % 2 ? (i + 1) / 2 : -i / 2, a = toward + (k / n) * Math.PI * 2, x = p.x + Math.cos(a) * r + 0.011, z = p.z + Math.sin(a) * r + 0.013;
      const g = where.groundY(x, z), f = body.floorAt(x, g + 1.2, z, 3);
      if (f && f.ny > 0.7 && body.free(x, f.y, z) && ok(x, f.y, z, g)) return { x, y: f.y, z };
    }
  }
  for (const h of ctx.geo.roadsNear(p.x, p.z, FAR, street).slice(0, 8)) {
    const edge = Math.max(0, (h.road.width || 4) / 2 - 0.5), d = h.dist || 1;
    const x = h.x + ((p.x - h.x) / d) * edge, z = h.z + ((p.z - h.z) / d) * edge;
    const s = body.findSpot(x, where.groundY(x, z), z, { max: 6, up: 1.5, down: 3, accept: (px, py, pz) => !where.enclosure(px, py, pz) });
    if (s) return s;
  }
  return null;
}

export function escape(ctx: Ctx, body: Body, where: Placement, p: V3): V3 | null {
  const way = new WayOut(ctx, p.x, p.z);
  return way.held(p) ? wayOut(ctx, body, where, way, p) : null;
}

export function freeFrom(ctx: Ctx, body: Body, where: Placement, p: V3): V3 | null {
  const S = ctx.services;
  if (S.interiors?.inside || S.homes?.current) return escapeIndoors(ctx, body, p);
  if (body.underground || body.ghost || where.enclosure(p.x, p.y, p.z)) return null;
  return escape(ctx, body, where, p);
}
