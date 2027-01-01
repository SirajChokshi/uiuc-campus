import { GROUP, groups, RAPIER, type Physics, type V3 } from './physics.ts';

export interface DrawnDoor { at: V3; reach: ReachOpts }
export const drawnDoors = new WeakMap<V3, () => DrawnDoor | null>();

export interface ReachOpts {
  own?: number;
  face?: readonly [number, number];
  half?: number;
  also?: readonly V3[];
  loose?: number;
  walk?: boolean;
}

const WALLS = new Set(['building', 'landmark', 'interior', 'interior_floor', 'interior_prop', 'home', 'wall', 'wood', 'fence', 'static', 'storefront']);
const SHELLS = new Set(['building', 'landmark', 'interior', 'home', 'wall', 'static']);
const EYE = 1.55, LOW = 1.25;
const HIP = 0.8;
const OWN = 0.45;
const BURIED = 1.2;
const DRAWN = 3;
const FRONT = 0.6, PROUD = 1.8;
const ASIDE = 0.45;
const STOREY = 1.6;

const MASK = groups(GROUP.all, GROUP.static), WALK_MASK = groups(GROUP.all, GROUP.static | GROUP.prop);
const FLAGS = RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export class Reach {
  private ph: Physics;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  private end = { x: 0, y: 0, z: 0 };
  private hit: RAPIER.Collider | null = null;
  private mask = MASK;
  private fronts = new WeakMap<ReachOpts, number>();
  private walls = (c: RAPIER.Collider) => { const k = this.ph.tagOf(c)?.kind; return k === undefined || WALLS.has(k); };
  private shells = (c: RAPIER.Collider) => { const k = this.ph.tagOf(c)?.kind; return k === undefined || SHELLS.has(k); };
  private solids = (c: RAPIER.Collider) => { const k = this.ph.tagOf(c)?.kind; return k !== 'ground'; };
  private only: (c: RAPIER.Collider) => boolean = this.walls;
  rays = 0;

  constructor(ph: Physics) { this.ph = ph; }

  private cast(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cut = 0) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len - cut < 0.02) return Infinity;
    dx /= len; dy /= len; dz /= len;
    const o = this.ray.origin, v = this.ray.dir;
    o.x = ax; o.y = ay; o.z = az; v.x = dx; v.y = dy; v.z = dz;
    this.rays++;
    const h = this.ph.world.castRay(this.ray, len - cut, true, FLAGS, this.mask, undefined, undefined, this.only);
    if (!h) return Infinity;
    this.hit = h.collider;
    return h.timeOfImpact;
  }

  clear(from: V3, to: V3, o: ReachOpts = NONE): boolean {
    this.mask = o.walk ? WALK_MASK : MASK;
    this.only = o.walk ? this.solids : o.loose ? this.shells : this.walls;
    if (o.loose) return this.site(from, to, o.loose, o.own ?? 1);
    if (this.one(from, to, o)) return true;
    const d = o.face && drawnDoors.get(to)?.();
    if (d?.reach.face && Math.hypot(from.x - d.at.x, from.z - d.at.z) <= DRAWN && (from.x - d.at.x) * d.reach.face[0] + (from.z - d.at.z) * d.reach.face[1] > -0.3 && this.one(from, d.at, d.reach)) return true;
    if (o.also) for (const q of o.also) if (this.one(from, q, o.walk ? WALK : NONE)) return true;
    return false;
  }

  private site(a: V3, b: V3, r: number, own: number) {
    const y = a.y + EYE;
    LEVEL.x = b.x; LEVEL.y = a.y; LEVEL.z = b.z;
    if (this.line(a, LEVEL, EYE, own, true)) return true;
    let open = 0;
    for (let i = 0; i < 8 && open < 2; i++) {
      const t = (i * Math.PI) / 4, k = Math.max(1.5, r - 0.5);
      if (this.cast(b.x, y, b.z, b.x + Math.cos(t) * k, y, b.z + Math.sin(t) * k) === Infinity) open++;
    }
    return open < 2;
  }

  private one(a: V3, b: V3, o: ReachOpts) {
    const rise = b.y - a.y;
    if (Math.abs(rise) > STOREY && this.parted(rise > 0 ? a : b, Math.abs(rise))) return false;
    if (o.walk) return this.line(a, b, HIP, o.own ?? 0.1, false) && this.line(a, b, EYE, o.own ?? 0.1, false);
    const own = o.own ?? OWN;
    if (o.face) return this.door(a, b, o.face[0], o.face[1], o.half ?? 0.6, o);
    if (this.line(a, b, EYE, own, true)) return true;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const sx = (-dz / d) * ASIDE, sz = (dx / d) * ASIDE, yb = b.y + EYE;
    for (let s = -1; s <= 1; s += 2) {
      const qx = b.x + sx * s, qz = b.z + sz * s;
      if (this.cast(b.x, yb, b.z, qx, yb, qz) < Infinity) continue;
      if (this.cast(a.x, a.y + EYE, a.z, qx, yb, qz, own * 0.5) === Infinity) return true;
    }
    return this.line(a, b, LOW, own, true);
  }

  private parted(lo: V3, rise: number) {
    const m = this.mask, f = this.only;
    this.mask = groups(GROUP.all, GROUP.static | GROUP.ground); this.only = ANY;
    const t = this.cast(lo.x, lo.y + 1.2, lo.z, lo.x, lo.y + rise + 0.3, lo.z);
    this.mask = m; this.only = f;
    return t < Infinity;
  }

  private line(a: V3, b: V3, h: number, own: number, buried: boolean) {
    const t = this.cast(a.x, a.y + h, a.z, b.x, b.y + h, b.z, own);
    if (t === Infinity) return true;
    if (t <= 0) return true;
    if (!buried) return false;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len - t > Math.max(BURIED, own)) return false;
    this.end.x = b.x; this.end.y = b.y + h; this.end.z = b.z;
    return this.hit!.containsPoint(this.end);
  }

  private proud(b: V3, fx: number, fz: number, o: ReachOpts) {
    const known = this.fronts.get(o);
    if (known !== undefined) return known;
    let k = 0;
    const y = b.y + EYE;
    let seen = false;
    for (let i = 0; i < 8 && k < PROUD; i++) {
      const gap = seen ? 0.5 : 1.2, t = this.cast(b.x + fx * (k + gap), y, b.z + fz * (k + gap), b.x + fx * k, y, b.z + fz * k);
      if (t === Infinity) break;
      seen = true;
      k += t <= 0 ? 0.3 : gap - t + 0.02;
    }
    const f = Math.max(FRONT, Math.min(PROUD, k + 0.25));
    if (seen) this.fronts.set(o, f);
    return f;
  }

  private door(a: V3, b: V3, fx: number, fz: number, half: number, o: ReachOpts) {
    const out = (a.x - b.x) * fx + (a.z - b.z) * fz;
    if (out < -0.3) return this.line(a, b, EYE, 0.05, false);
    const front = this.proud(b, fx, fz, o), ya = a.y + EYE, yb = b.y + EYE, cx = b.x + fx * front, cz = b.z + fz * front;
    if (this.cast(a.x, ya, a.z, cx, yb, cz) === Infinity) return true;
    for (let s = -1; s <= 1; s += 2) {
      const w = s * Math.min(half, 1.5) * 0.7, tx = cx - fz * w, tz = cz + fx * w;
      if (this.cast(a.x, ya, a.z, tx, yb, tz) === Infinity && this.cast(tx, yb, tz, cx, yb, cz) === Infinity) return true;
    }
    if (this.cast(a.x, a.y + LOW, a.z, cx, b.y + LOW, cz) === Infinity) return true;
    return out > 0 && this.line(a, b, EYE, 0.5, false);
  }
}

const NONE: ReachOpts = {}, WALK: ReachOpts = { walk: true };
const ANY = () => true, LEVEL = { x: 0, y: 0, z: 0 };

export interface Doorway { ax: number; az: number; bx: number; bz: number; y: number }

const SPOT = { x: 0, y: 0, z: 0 }, BEND = { x: 0, y: 0, z: 0 };

export function approach(r: Reach, from: V3, w: Doorway): boolean {
  const ux = w.bx - w.ax, uz = w.bz - w.az, len = Math.hypot(ux, uz) || 1, ex = ux / len, ez = uz / len;
  const cx = w.ax + ux / 2, cz = w.az + uz / 2, off = (from.x - cx) * -ez + (from.z - cz) * ex, side = off < 0 ? -1 : 1;
  const nx = -ez * side, nz = ex * side;
  if (Math.abs(off) < 0.35 && Math.abs((from.x - cx) * ex + (from.z - cz) * ez) < len / 2) return true;
  SPOT.y = w.y;
  for (let i = 0; i < 3; i++) {
    const k = i === 0 ? 0.5 : i === 1 ? 0.28 : 0.72, out = Math.min(0.3, Math.abs(off));
    SPOT.x = w.ax + ux * k + nx * out; SPOT.z = w.az + uz * k + nz * out;
    if (r.clear(from, SPOT, WALK)) return true;
  }
  SPOT.x = cx + nx * 0.3; SPOT.z = cz + nz * 0.3;
  if (!r.clear(from, SPOT, NONE)) return false;
  const dx = SPOT.x - from.x, dz = SPOT.z - from.z, d = Math.hypot(dx, dz) || 1;
  BEND.y = (from.y + w.y) / 2;
  for (let s = -1; s <= 1; s += 2) {
    BEND.x = from.x + dx / 2 - (dz / d) * 0.7 * s; BEND.z = from.z + dz / 2 + (dx / d) * 0.7 * s;
    if (r.clear(from, BEND, WALK) && r.clear(BEND, SPOT, WALK)) return true;
  }
  return false;
}
