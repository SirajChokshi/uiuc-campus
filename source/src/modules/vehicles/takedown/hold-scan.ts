import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';
import '../../world/api.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { bodyOf, type Body, type Bout } from './core.ts';
import { fenceHolds, fenceOf } from './hard-td-hold/fences.ts';

export const REACH = 7;
const TURN = 5.5;

export type Stuff = 'foe' | 'wall' | 'parked' | 'traffic' | 'block';

export interface Slab { x: number; z: number; fx: number; fz: number; hw: number; hl: number }

export interface Near extends Body {
  stuff: Stuff;
  gap: number; nx: number; nz: number;
  f: number; r: number;
  ef: number; er: number;
}

export interface Exit { dir: number; side: number; room: number; by: Near | null; wall: number; stuff: Stuff | null }

export interface Flank { room: number; by: Near | null; wall: number; stuff: Stuff | null; broad: boolean }

const SOLID = groups(GROUP.all, GROUP.static | GROUP.prop);
const MASK = GROUP.static | GROUP.prop;
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
const O = { x: 0, y: 0, z: 0 }, D = { x: 0, y: 0, z: 0 }, N = { x: 0, y: 0, z: 0 };
const BACKED = 2.2;

const SLIGHT = /lamp|light|pole|signal|(^|_)sign|bollard|hydrant|post|meter|phone|rack|bench|chair|table|(^|_)bin|trash|recycl|mailbox|cone|hedge|shrub|bush|fountain|crossbuck|tree(?!t)|curb|kerb|picnic|umbrella/i;
const FIRM = /build|landmark|storefront|wall|structure|home|interior/i;

const known = new WeakMap<object, boolean>();

export function firm(ctx: Ctx, c: RAPIER.Collider | undefined, kind?: string) {
  if (!c || typeof c.shapeType !== 'function') return !kind || !SLIGHT.test(kind);
  const was = known.get(c);
  if (was !== undefined) return was;
  const ok = judge(ctx, c, kind ?? ctx.physics.tagOf?.(c)?.kind ?? '');
  known.set(c, ok);
  return ok;
}

function judge(ctx: Ctx, c: RAPIER.Collider, kind: string) {
  const parent = c.parent();
  if (parent?.isDynamic()) return parent.mass() > 600;
  if (ctx.services.world?.breakables?.of(c)) return false;
  if (!FIRM.test(kind) && SLIGHT.test(kind)) return false;
  if (/sign/i.test(kind)) return false;
  const t = c.shapeType(), S = RAPIER.ShapeType;
  if (t === S.Cylinder || t === S.Capsule || t === S.Cone || t === S.Ball) return c.radius() >= 0.7;
  if (t === S.Cuboid || t === S.RoundCuboid) {
    const h = c.halfExtents();
    if (h && Math.max(h.x, h.z) < 0.65) return false;
    if (h && h.y < 0.22 && !FIRM.test(kind)) return false;
  }
  return true;
}

export const reachOf = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(s.fx * az - s.fz * ax);

const G = { gap: 0, nx: 0, nz: 0 };
export function between(a: Slab, b: Slab) {
  const dx = b.x - a.x, dz = b.z - a.z;
  G.gap = -Infinity;
  for (let i = 0; i < 4; i++) {
    const s = i < 2 ? a : b, ax = i & 1 ? -s.fz : s.fx, az = i & 1 ? s.fx : s.fz;
    const d = dx * ax + dz * az, g = Math.abs(d) - reachOf(a, ax, az) - reachOf(b, ax, az);
    if (g > G.gap) { G.gap = g; const k = d < 0 ? -1 : 1; G.nx = ax * k; G.nz = az * k; }
  }
  return G;
}

export function apart(a: Slab, b: Slab) {
  const g = between(a, b).gap;
  if (g <= 0) return g;
  let best = Infinity;
  for (let i = 0; i < 2; i++) {
    const p = i ? b : a, q = i ? a : b;
    for (let k = 0; k < 4; k++) {
      const u = k & 1 ? p.hl : -p.hl, w = k & 2 ? p.hw : -p.hw;
      const x = p.x + p.fx * u - p.fz * w - q.x, z = p.z + p.fz * u + p.fx * w - q.z;
      const ef = Math.max(0, Math.abs(x * q.fx + z * q.fz) - q.hl), er = Math.max(0, Math.abs(z * q.fx - x * q.fz) - q.hw);
      best = Math.min(best, Math.hypot(ef, er));
    }
  }
  return Math.max(g, best);
}

export const light = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter' || v.size.x < 1.2;

const P: Slab = { x: 0, z: 0, fx: 0, fz: -1, hw: 1, hl: 2 };

export function along(t: Slab, dir: number, side: number, s: number, out: Slab = P) {
  out.hw = t.hw; out.hl = t.hl;
  if (!side) { out.x = t.x + t.fx * s * dir; out.z = t.z + t.fz * s * dir; out.fx = t.fx; out.fz = t.fz; return out; }
  const back = t.hl * 0.6, R = Math.max(TURN, t.hl * 2.2), a = s / R;
  const u = R * Math.sin(a), w = R * (1 - Math.cos(a));
  const tx = t.fx * dir, tz = t.fz * dir, rx = -t.fz * side, rz = t.fx * side;
  const px = t.x - t.fx * back, pz = t.z - t.fz * back;
  const hx = tx * Math.cos(a) + rx * Math.sin(a), hz = tz * Math.cos(a) + rz * Math.sin(a);
  out.fx = hx * dir; out.fz = hz * dir;
  out.x = px + tx * u + rx * w + out.fx * back; out.z = pz + tz * u + rz * w + out.fz * back;
  return out;
}

const exit = (dir: number, side: number): Exit => ({ dir, side, room: REACH, by: null, wall: REACH, stuff: null });
const flank = (): Flank => ({ room: REACH, by: null, wall: Infinity, stuff: null, broad: false });

export class Scan {
  exits = [exit(1, 0), exit(1, -1), exit(1, 1), exit(-1, 0), exit(-1, -1), exit(-1, 1)];
  flanks = [flank(), flank()];
  near: Near[] = [];
  foes: Near[] = [];
  rays = 0;
  private pool: Near[] = [];
  private at = { x: 1e9, z: 0, fx: 0, fz: 0, t: -9 };
  private y = 0; private slope = 0; private tilt = 0;
  private t!: Body;
  private ctx!: Ctx;
  private fenced = false;
  private fence = (c: RAPIER.Collider | undefined) => fenceHolds(fenceOf(this.ctx, c), this.t.v.driver === 'player');
  private keep = (c: RAPIER.Collider) => {
    if (firm(this.ctx, c)) return true;
    if (!this.fence(c)) return false;
    return (this.fenced = true);
  };
  private touch = [false, false, false, false];
  private hull!: RAPIER.Collider;
  private pair = (c: RAPIER.Collider) => {
    if (!((c.collisionGroups() >>> 16) & MASK) || c.parent()?.isDynamic() || (fenceOf(this.ctx, c) && !this.fence(c))) return;
    this.ctx.physics.world.contactPair(this.hull, c, this.felt);
  };
  private felt = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const n = m.normal(N), l = Math.hypot(n.x, n.z);
    if (Math.abs(n.y) > 0.6 || l < 0.5) return;
    let on = false;
    for (let i = 0; i < m.numContacts() && !on; i++) on = m.contactDist(i) < 0.1;
    if (!on) return;
    const k = (flipped ? -1 : 1) / l, t = this.t, f = (n.x * t.fx + n.z * t.fz) * k, r = (n.z * t.fx - n.x * t.fz) * k;
    if (f > 0.6) this.touch[0] = true; else if (f < -0.6) this.touch[1] = true;
    if (r < -0.6) this.touch[2] = true; else if (r > 0.6) this.touch[3] = true;
  };

  private feelTouch() {
    this.touch.fill(false);
    const rb = this.t.v.body, w = this.ctx.physics?.world;
    if (!w?.contactPairsWith || !rb?.isValid() || !rb.isDynamic()) return;
    for (let i = 0; i < rb.numColliders(); i++) w.contactPairsWith((this.hull = rb.collider(i)), this.pair);
  }

  get fore() { return this.exits[0]; }
  get aft() { return this.exits[3]; }
  most(dir: number) { const i = dir > 0 ? 0 : 3, e = this.exits; return Math.max(e[i].room, e[i + 1].room, e[i + 2].room); }

  look(b: Bout, walls = true) {
    const t = (this.t = b.me), y = b.target.position.y;
    this.ctx = b.ctx;
    this.near.length = this.foes.length = 0;
    for (const a of b.foes) if (this.close(a.v, y) && !light(a.v)) this.foes.push(this.add(a, 'foe'));
    const all = b.ctx.services.vehicles?.all ?? [];
    const police = this.foes.some((f) => f.v.owner === 'police');
    for (let i = 0; i < all.length; i++) {
      const v = all[i];
      if (v === b.target || !this.close(v, y) || light(v) || this.foes.some((f) => f.v === v)) continue;
      const n = this.add(v, v.driver === 'none' || v.unoccupied ? 'parked' : 'traffic');
      if (police && v.owner === 'police' && n.speed < 1.5 && Math.abs(n.fx * t.fx + n.fz * t.fz) < 0.85) n.stuff = 'block';
    }
    this.mark();
    const A = this.at, moved = Math.hypot(t.x - A.x, t.z - A.z), turned = 1 - (t.fx * A.fx + t.fz * A.fz);
    if (!walls) {
      if (A.t > -9) { A.t = -9; A.x = 1e9; for (const e of this.exits) e.wall = REACH; for (const F of this.flanks) F.wall = Infinity; }
    } else if (moved > 0.3 || turned > 0.002 || b.t - A.t > (this.fenced ? 0.3 : 1.2)) { this.fenced = false; this.probe(b); }
    if (walls) this.feelTouch(); else this.touch.fill(false);
    for (const e of this.exits) this.follow(e);
    for (let i = 0; i < 2; i++) this.beside(this.flanks[i], i ? 1 : -1);
  }

  private close(v: Vehicle, y: number) {
    const p = v.position, r = REACH + this.t.hl + v.size.z / 2;
    return Math.abs(p.x - this.t.x) < r && Math.abs(p.z - this.t.z) < r && Math.abs(p.y - y) < 2.5;
  }

  private add(src: Body | Vehicle, stuff: Stuff) {
    const i = this.near.length, n = (this.pool[i] ??= {} as Near), t = this.t;
    if ('v' in src) Object.assign(n, src); else bodyOf(src, n);
    n.stuff = stuff;
    const g = between(n, t);
    n.nx = g.nx; n.nz = g.nz; n.gap = apart(n, t);
    const dx = n.x - t.x, dz = n.z - t.z;
    n.f = dx * t.fx + dz * t.fz; n.r = dz * t.fx - dx * t.fz;
    n.ef = reachOf(n, t.fx, t.fz); n.er = reachOf(n, -t.fz, t.fx);
    this.near.push(n);
    return n;
  }

  private mark() {
    const t = this.t;
    for (const n of this.near) {
      if (n.stuff !== 'parked' || n.speed > 1.5 || n.f < t.hl) continue;
      const set = n.v.owner && n.v.owner !== 'vehicles' && n.v.owner !== 'traffic' && (n.v.owner === 'police' || n.v.kind === 'police' || this.foes.some((f) => f.v.owner === n.v.owner));
      if (set && Math.abs(n.fx * t.fx + n.fz * t.fz) < 0.8) n.stuff = 'block';
    }
  }

  private cast(x: number, z: number, dx: number, dz: number, far: number) {
    const ph = this.ctx.physics as Physics | undefined;
    if (!ph?.raycast) return Infinity;
    this.rays++;
    const t = this.t, ox = x - t.x, oz = z - t.z;
    const y = this.y + (ox * t.fx + oz * t.fz) * this.slope + (oz * t.fx - ox * t.fz) * this.tilt;
    const dy = (dx * t.fx + dz * t.fz) * this.slope + (dz * t.fx - dx * t.fz) * this.tilt, l = Math.hypot(1, dy);
    if (ph.world?.castRayAndGetNormal) {
      ray.origin.x = x; ray.origin.y = y; ray.origin.z = z; ray.dir.x = dx / l; ray.dir.y = dy / l; ray.dir.z = dz / l;
      const h = ph.world.castRayAndGetNormal(ray, far * l, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID, undefined, undefined, this.keep);
      return !h || Math.abs(h.normal.y) > 0.65 ? Infinity : h.timeOfImpact / l;
    }
    O.x = x; O.y = y; O.z = z; D.x = dx; D.y = 0; D.z = dz;
    const h = ph.raycast(O, D, far, MASK, t.v.body ?? undefined);
    if (!h || Math.abs(h.normal?.y ?? 0) > 0.65 || h.tag?.kind === 'vehicle' || !(firm(this.ctx, h.collider, h.tag?.kind) || this.fence(h.collider))) return Infinity;
    return h.dist;
  }

  private feel(f: number, r: number, df: number, dr: number, far: number) {
    const t = this.t, l = Math.hypot(df, dr);
    df /= l; dr /= l;
    return this.cast(t.x + t.fx * f - t.fz * r, t.z + t.fz * f + t.fx * r, t.fx * df - t.fz * dr, t.fz * df + t.fx * dr, far);
  }

  private probe(b: Bout) {
    const t = this.t, A = this.at, inset = 0.5;
    A.x = t.x; A.z = t.z; A.fx = t.fx; A.fz = t.fz; A.t = b.t;
    this.y = b.target.position.y + 0.75;
    const q = b.target.object?.quaternion;
    this.slope = this.tilt = 0;
    if (q) {
      const fy = -2 * (q.y * q.z + q.w * q.x), ry = 2 * (q.x * q.y + q.w * q.z);
      if (Math.abs(fy) < 0.3 && Math.abs(ry) < 0.3) { this.slope = fy; this.tilt = ry; }
    }
    for (const e of this.exits) {
      if (!e.side) {
        const w = t.hw * 0.72, f0 = (t.hl - inset) * e.dir;
        const a = this.feel(f0, -w, e.dir, 0, REACH + inset), m = this.feel(f0, 0, e.dir, 0, REACH + inset), c = this.feel(f0, w, e.dir, 0, REACH + inset);
        const second = Math.max(Math.min(a, m), Math.min(Math.max(a, m), c));
        e.wall = Math.min(REACH, Math.max(0, second - inset));
        continue;
      }
      const straight = this.exits[e.dir > 0 ? 0 : 3].wall;
      if (straight < 0.6) { e.wall = straight; continue; }
      const s = 4.5, q = along(t, e.dir, e.side, s);
      const qx = q.x + q.fx * t.hl * e.dir, qz = q.z + q.fz * t.hl * e.dir, sx = -q.fz * e.side, sz = q.fx * e.side;
      let room = REACH;
      for (let k = 0; k < 2; k++) {
        const off = k ? 0 : t.hw * 0.8, f0 = (t.hl - inset) * e.dir, r0 = off * e.side;
        const x0 = t.x + t.fx * f0 - t.fz * r0, z0 = t.z + t.fz * f0 + t.fx * r0;
        const dx = qx + sx * off - x0, dz = qz + sz * off - z0, l = Math.hypot(dx, dz);
        const d = this.cast(x0, z0, dx / l, dz / l, l + 2);
        if (d < Infinity) room = Math.min(room, Math.max(0, ((d - inset) / (l - inset)) * s));
      }
      e.wall = Math.min(REACH, room);
    }
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, F = this.flanks[i], r0 = (t.hw - inset) * side, far = 4 + inset;
      const a = this.feel(t.hl * 0.6, r0, 0, side, far), c = this.feel(-t.hl * 0.6, r0, 0, side, far);
      let d = Math.max(a, c);
      if (Math.abs(a - c) > 1.5 || (a === Infinity) !== (c === Infinity)) {
        const m = this.feel(0, r0, 0, side, far);
        d = Math.max(Math.min(a, c), m);
      }
      F.wall = Math.max(0, d - inset);
    }
  }

  private follow(e: Exit) {
    const t = this.t;
    const i = e.dir > 0 ? 0 : 3, backed = this.touch[i / 3] && this.exits[i].wall < BACKED;
    e.room = backed ? 0 : e.wall; e.by = null; e.stuff = e.room < REACH ? 'wall' : null;
    for (const n of this.near) {
      if ((n.f * e.dir) + n.ef < -t.hl * 0.2 || n.gap > e.room + 0.5) continue;
      let d: number;
      if (!e.side) {
        if (Math.abs(n.r) > t.hw + n.er - 0.35) continue;
        d = this.slide(n, e.dir);
      } else d = this.bend(n, e);
      if (d < e.room) { e.room = d; e.by = n; e.stuff = n.stuff; }
    }
  }

  private slide(n: Near, dir: number) {
    const t = this.t;
    if (n.f * dir < 0) return Infinity;
    const rough = n.f * dir - t.hl - n.ef;
    if (Math.abs(n.fx * t.fx + n.fz * t.fz) > 0.97 || Math.abs(n.fx * t.fx + n.fz * t.fz) < 0.2) return Math.max(0, rough);
    return this.march(n, dir, 0, Math.max(0, rough), Math.min(REACH, rough + 3));
  }

  private bend(n: Near, e: Exit) { return this.march(n, e.dir, e.side, 0, e.room); }

  private march(n: Near, dir: number, side: number, from: number, to: number) {
    const t = this.t, start = between(t, n).gap, lim = Math.min(-0.12, start - 0.08);
    const hit = (s: number) => { const q = along(t, dir, side, s); q.hw -= 0.2; return between(q, n).gap < lim; };
    let prev = from;
    for (let s = from + 0.5; prev < to; s += 0.6) {
      s = Math.min(s, to);
      if (hit(s)) {
        let lo = prev, hi = s;
        for (let i = 0; i < 3; i++) { const m = (lo + hi) / 2; if (hit(m)) hi = m; else lo = m; }
        return lo;
      }
      prev = s;
    }
    return Infinity;
  }

  private beside(F: Flank, side: number) {
    const t = this.t;
    F.room = this.touch[side < 0 ? 2 : 3] && F.wall < BACKED ? 0 : F.wall; F.by = null; F.stuff = F.wall < REACH ? 'wall' : null; F.broad = F.wall < REACH;
    for (const n of this.near) {
      const r = n.r * side;
      if (r <= 0) continue;
      const span = Math.min(t.hl, n.f + n.ef) - Math.max(-t.hl, n.f - n.ef);
      if (span < t.hl * 0.7) continue;
      const d = Math.max(0, r - t.hw - n.er, n.gap);
      if (d < F.room) { F.room = d; F.by = n; F.stuff = n.stuff; F.broad = span > t.hl; }
    }
  }

  beyond(dx: number, dz: number, far: number, skip: Near) {
    const t = this.t, edge = reachOf(t, dx, dz), wide = reachOf(t, -dz, dx) * 0.55;
    let best = Infinity, by: Near | null = null;
    for (const n of this.near) {
      if (n === skip || (n.x - t.x) * dx + (n.z - t.z) * dz <= 0 || n.gap > far) continue;
      for (let s = 0.25; s <= Math.min(far, best) + 0.01; s += 0.25) {
        P.x = t.x + dx * s; P.z = t.z + dz * s; P.fx = t.fx; P.fz = t.fz; P.hw = t.hw - 0.15; P.hl = t.hl - 0.15;
        if (between(P, n).gap < 0) { best = Math.max(0, s - 0.25); by = n; break; }
      }
    }
    const k = edge * 0.5;
    const a = this.cast(t.x + dx * k - dz * wide, t.z + dz * k + dx * wide, dx, dz, edge - k + far);
    const c = this.cast(t.x + dx * k + dz * wide, t.z + dz * k - dx * wide, dx, dz, edge - k + far);
    let w = Math.max(0, Math.max(a, c) - (edge - k) * 0.8);
    const f = dx * t.fx + dz * t.fz, r = dz * t.fx - dx * t.fz;
    if (w < BACKED && ((f > 0.4 && this.touch[0]) || (f < -0.4 && this.touch[1]) || (r < -0.4 && this.touch[2]) || (r > 0.4 && this.touch[3]))) w = 0;
    return w < best && w <= far ? { room: w, by: null } : { room: best, by };
  }
}
