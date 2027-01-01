
import { Quaternion, Vector3 } from 'three';
import type { Physics, RAPIER } from '../../../../core/physics.ts';
import { clamp, meet, type Slab } from '../../impact/boxes.ts';

type Vec = { x: number; y: number; z: number };

export interface Struck {
  body?: RAPIER.RigidBody | null; position: Vec; yaw: number; spec: { w: number; l: number; h?: number };
  chassis?: { preVel: Vec } | null; speed?: number;
}

export interface Footprint { x: number; z: number; nx: number; nz: number; spread: number }

const STATIC = 2, PROP = 32, VEHICLE = 8, WALLS = STATIC | PROP;
const only = (mask: number) => ((0xffff << 16) | mask) >>> 0;
const rot = new Quaternion(), inv = new Quaternion(), tmp = new Vector3(), o = new Vector3();
const ray = { origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 0 } } as RAPIER.Ray;

const CUT = 0.12;
const STEPS = 40;
const gaps = new Float64Array(STEPS + 1);

const span = [0, 0];
function through(px: number, pz: number, dx: number, dz: number, hw: number, hl: number, cut: number) {
  let lo = -Infinity, hi = Infinity;
  const slab = (p: number, d: number, r: number) => {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > r) lo = Infinity; return; }
    const a = (-r - p) / d, b = (r - p) / d;
    lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
  };
  slab(px, dx, hw); slab(pz, dz, hl);
  if (cut > 0) { const r = hw + hl - cut; slab(px + pz, dx + dz, r); slab(px - pz, dx - dz, r); }
  span[0] = lo; span[1] = hi;
  return lo <= hi;
}

function footprint(hw: number, hl: number, nx: number, nz: number, near: number, slack: number, begin: (px: number, pz: number) => number, out: Footprint) {
  const tx = -nz, tz = nx, half = Math.abs(tx) * hw + Math.abs(tz) * hl - 0.01, mid = clamp(near, -half, half);
  const reach = Math.min(half, 2.8), c0 = clamp(mid, -half + reach, half - reach), from = c0 - reach, step = (2 * reach) / STEPS;
  const gap = (s: number) => {
    const px = tx * s, pz = tz * s;
    if (!through(px, pz, nx, nz, hw, hl, CUT)) return Infinity;
    const e = span[1];
    return begin(px, pz) - e;
  };
  let best = -1, least = Infinity;
  for (let i = 0; i <= STEPS; i++) {
    const g = (gaps[i] = gap(from + i * step));
    const score = g + Math.abs(from + i * step - mid) * 0.01;
    if (score < least) { least = score; best = i; }
  }
  if (best < 0 || gaps[best] > 0.8) return false;
  const limit = gaps[best] + slack;
  let a = best, b = best;
  const skip = Math.max(1, Math.round(0.2 / step));
  for (let i = a - 1; i >= 0 && a - i <= skip; i--) if (gaps[i] <= limit) a = i;
  for (let i = b + 1; i <= STEPS && i - b <= skip; i++) if (gaps[i] <= limit) b = i;
  const edge = (i: number, way: number) => {
    let inside = from + i * step, outside = inside + way * step;
    if (i + way < 0 || i + way > STEPS) return inside;
    for (let k = 0; k < 4; k++) { const m = (inside + outside) / 2; if (gap(m) <= limit) inside = m; else outside = m; }
    return (inside + outside) / 2;
  };
  const lo = edge(a, -1), hi = edge(b, 1), c = (lo + hi) / 2;
  through(tx * c, tz * c, nx, nz, hw, hl, CUT);
  out.x = tx * c + nx * span[1]; out.z = tz * c + nz * span[1];
  out.nx = nx; out.nz = nz; out.spread = Math.max(0.1, (hi - lo) / 2);
  return true;
}

function square(f: Footprint) {
  if (Math.abs(f.nx) < 0.1) { f.nx = 0; f.nz = Math.sign(f.nz); } else if (Math.abs(f.nz) < 0.1) { f.nz = 0; f.nx = Math.sign(f.nx); }
}

const toLocal = (x: number, y: number, z: number) => tmp.set(x - o.x, y - o.y, z - o.z).applyQuaternion(inv);
const dirLocal = (x: number, z: number) => tmp.set(x, 0, z).applyQuaternion(inv);
const live = (v: Struck) => (v.body && v.body.isValid?.() !== false ? v.body : null);
const poseOf = (v: Struck) => live(v)?.translation() ?? v.position;
function headingOf(v: Struck) {
  const b = live(v);
  if (!b) return v.yaw;
  tmp.set(0, 0, -1).applyQuaternion(rot.copy(b.rotation()));
  return Math.hypot(tmp.x, tmp.z) > 0.2 ? Math.atan2(-tmp.x, -tmp.z) : v.yaw;
}
function slabOf(v: Struck): Slab {
  const p = poseOf(v), yaw = headingOf(v);
  return { x: p.x, z: p.z, fx: -Math.sin(yaw), fz: -Math.cos(yaw), hw: v.spec.w / 2, hl: v.spec.l / 2 };
}
function motionOf(v: Struck) {
  if (v.chassis) return { x: v.chassis.preVel.x, z: v.chassis.preVel.z };
  const s = v.speed ?? 0;
  return { x: -Math.sin(v.yaw) * s, z: -Math.cos(v.yaw) * s };
}
function pushOf(v: Struck) {
  const b = live(v);
  if (!v.chassis || !b) return { x: 0, z: 0 };
  const l = b.linvel(), p = v.chassis.preVel;
  return { x: l.x - p.x, z: l.z - p.z };
}

interface Found { c: RAPIER.Collider; x: number; y: number; z: number; nx: number; nz: number }

function strongest(physics: Physics, body: RAPIER.RigidBody, other: RAPIER.RigidBody | null | undefined, px: number, pz: number): Found | null {
  let found: Found | null = null, best = -Infinity;
  const pl = Math.hypot(px, pz), q = new Quaternion(), at = new Vector3();
  for (let i = 0; i < body.numColliders(); i++) {
    const c = body.collider(i);
    physics.world.contactPairsWith(c, (k) => {
      const kb = k.parent(), kind = physics.tagOf(k)?.kind;
      if (other ? kb?.handle !== other.handle : (kind ?? 'ground') === 'ground' || kind === 'vehicle') return;
      if (!((k.collisionGroups() >>> 16) & (WALLS | VEHICLE))) return;
      physics.world.contactPair(c, k, (m, flipped) => {
        const n = m.normal(), l = Math.hypot(n.x, n.z);
        if (Math.abs(n.y) > 0.6 || l < 0.5) return;
        const s = (flipped ? 1 : -1) / l, nx = n.x * s, nz = n.z * s;
        const src = flipped ? k : c, t = src.translation();
        q.copy(src.rotation());
        let push = 0, gap = Infinity, sx = 0, sy = 0, sz = 0, count = 0;
        for (let j = 0; j < m.numContacts(); j++) {
          const d = m.contactDist(j);
          if (d > 0.4) continue;
          const p = m.localContactPoint1(j);
          if (!p) continue;
          at.set(p.x, p.y, p.z).applyQuaternion(q);
          sx += at.x + t.x; sy += at.y + t.y; sz += at.z + t.z; count++;
          push += m.contactImpulse(j); gap = Math.min(gap, d);
        }
        if (!count) return;
        const agree = pl > 1 ? (nx * px + nz * pz) / pl : 0;
        const score = Math.log1p(Math.max(0, push) / 50) - gap * 4 + agree * 4;
        if (score > best) { best = score; found = { c: k, x: sx / count, y: sy / count, z: sz / count, nx, nz }; }
      });
    });
  }
  return found;
}

function smallOf(T: typeof RAPIER.ShapeType, c: RAPIER.Collider, nx: number, nz: number) {
  const t = c.shapeType();
  if (t === T.Cylinder || t === T.Capsule || t === T.Ball) return c.radius();
  if (t === T.Cuboid || t === T.RoundCuboid) {
    const h = c.halfExtents()!, q = new Quaternion().copy(c.rotation());
    const ax = new Vector3(1, 0, 0).applyQuaternion(q), az = new Vector3(0, 0, 1).applyQuaternion(q);
    return Math.abs(-nz * ax.x + nx * ax.z) * h.x + Math.abs(-nz * az.x + nx * az.z) * h.z;
  }
  return Infinity;
}

function faceFor(x: number, z: number, hw: number, hl: number, ax: number, az: number): [number, number] {
  const ox = Math.abs(x) - hw, oz = Math.abs(z) - hl;
  const end = oz - ox + 0.5 * (Math.abs(az) - Math.abs(ax));
  return end >= 0 ? [0, Math.sign(z) || -1] : [Math.sign(x) || 1, 0];
}

function seek(physics: Physics, body: RAPIER.RigidBody, hw: number, hl: number, dx: number, dz: number): Found | null {
  const l = Math.hypot(dx, dz);
  if (l < 1e-3) return null;
  dx /= l; dz /= l;
  const tx = -dz, tz = dx, reach = Math.abs(tx) * hw + Math.abs(tz) * hl;
  let found: Found | null = null, least = 0.7;
  for (let i = -6; i <= 6; i++) {
    const s = (i / 6) * (reach - 0.02);
    if (!through(tx * s, tz * s, dx, dz, hw, hl, CUT)) continue;
    const e = span[1], back = 0.6;
    aim(tx * s + dx * (e - back), 0.75, tz * s + dz * (e - back), dx, dz);
    const hit = physics.world.castRayAndGetNormal(ray, back + 0.7, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, only(WALLS), undefined, body);
    if (!hit || hit.timeOfImpact - back >= least) continue;
    const n = hit.normal, nl = Math.hypot(n.x, n.z);
    if (nl < 0.5) continue;
    least = hit.timeOfImpact - back;
    found = { c: hit.collider, x: ray.origin.x + ray.dir.x * hit.timeOfImpact, y: ray.origin.y, z: ray.origin.z + ray.dir.z * hit.timeOfImpact, nx: n.x / nl, nz: n.z / nl };
  }
  return found;
}

function aim(x: number, y: number, z: number, dx: number, dz: number) {
  tmp.set(x, y, z).applyQuaternion(rot).add(o);
  ray.origin.x = tmp.x; ray.origin.y = tmp.y; ray.origin.z = tmp.z;
  tmp.set(dx, 0, dz).applyQuaternion(rot);
  ray.dir.x = tmp.x; ray.dir.y = tmp.y; ray.dir.z = tmp.z;
}

export function locate(physics: Physics, v: Struck, other: Struck | undefined, amount: number): Footprint | null {
  const hw = v.spec.w / 2, hl = v.spec.l / 2, body = live(v);
  const push = pushOf(v), mine = motionOf(v);
  const slack = 0.1 + 0.3 * clamp(amount, 0, 1);
  const out: Footprint = { x: 0, z: 0, nx: 0, nz: 0, spread: 0 };
  const found = body && (!other || live(other)) ? strongest(physics, body, other && live(other), push.x, push.z) : null;

  let A: Slab | null = null, B: Slab | null = null;
  if (other) { A = slabOf(v); B = slabOf(other); }
  const p = poseOf(v);
  o.set(p.x, p.y, p.z);
  if (body) rot.copy(body.rotation()); else rot.setFromAxisAngle(tmp.set(0, 1, 0), v.yaw);
  inv.copy(rot).invert();
  const up = 1 - 2 * (rot.x * rot.x + rot.z * rot.z);

  if (A && B && other) {
    if (up < 0.7) return null;
    const theirs = motionOf(other);
    let px = push.x, pz = push.z;
    if (Math.hypot(px, pz) < 1) { const q = pushOf(other); px = -q.x; pz = -q.z; }
    if (Math.hypot(px, pz) < 1) { if (found) { px = found.nx; pz = found.nz; } else { px = theirs.x - mine.x; pz = theirs.z - mine.z; } }
    const M = meet(A, B, px, pz);
    const rx = -A.fz, rz = A.fx;
    const lx = (wx: number, wz: number) => wx * rx + wz * rz, lz = (wx: number, wz: number) => -(wx * A!.fx + wz * A!.fz);
    const nx = -lx(M.nx, M.nz), nz = -lz(M.nx, M.nz);
    const bx = lx(B.x - A.x, B.z - A.z), bz = lz(B.x - A.x, B.z - A.z), fx = lx(B.fx, B.fz), fz = lz(B.fx, B.fz);
    const into = (wx: number, wz: number) => -wx * fz + wz * fx, along = (wx: number, wz: number) => -(wx * fx + wz * fz);
    const cx = lx(M.x - A.x, M.z - A.z), cz = lz(M.x - A.x, M.z - A.z);
    const ok = footprint(hw, hl, nx, nz, -nz * cx + nx * cz, slack, (qx, qz) => (through(into(qx - bx, qz - bz), along(qx - bx, qz - bz), into(nx, nz), along(nx, nz), B!.hw, B!.hl, CUT) ? span[0] : Infinity), out);
    if (!ok) return null;
    square(out);
    out.spread = Math.max(0.15, out.spread * 0.92);
    return out;
  }

  if (!body) return null;
  const mv = dirLocal(mine.x, mine.z), mx = mv.x, mz = mv.z, speed = Math.hypot(mx, mz);
  const pv = dirLocal(push.x, push.z), qx = -pv.x, qz = -pv.z;
  if (up < 0.7) return null;
  let F = found;
  if (!F) F = speed > 2 ? seek(physics, body, hw, hl, mx, mz) : seek(physics, body, hw, hl, qx, qz);
  if (!F) return null;

  const at = toLocal(F.x, F.y, F.z), cx = at.x, cy = clamp(at.y, 0.3, Math.max(0.4, (v.spec.h ?? 1.5) - 0.1)), cz = at.z;
  const nv = dirLocal(-F.nx, -F.nz), nl = Math.hypot(nv.x, nv.z) || 1;
  let nx = nv.x / nl, nz = nv.z / nl, near = -nz * cx + nx * cz;
  const c = F.c, T = physics.R.ShapeType, kind = c.shapeType();
  const round = kind === T.Cylinder || kind === T.Capsule || kind === T.Ball;
  const small = smallOf(T, c, F.nx, F.nz);
  let ox = 0, oz = 0;
  if (small < 0.6) {
    const t = c.translation(), m = toLocal(t.x, t.y, t.z);
    ox = m.x; oz = m.z;
    const go = speed > 2 ? speed : Math.hypot(qx, qz) || 1, ax = speed > 2 ? mx : qx, az = speed > 2 ? mz : qz;
    [nx, nz] = faceFor(ox, oz, hw + small, hl + small, ax / go, az / go);
    near = -nz * ox + nx * oz;
  } else {
    const sx = -nz, sz = nx;
    for (const off of [0, 0.15, -0.15, 0.4, -0.4]) {
      aim(cx + sx * off - nx * 0.8, cy, cz + sz * off - nz * 0.8, nx, nz);
      const hit = c.castRayAndGetNormal(ray, 1.6, true);
      if (!hit || hit.timeOfImpact <= 0) continue;
      tmp.set(hit.normal.x, hit.normal.y, hit.normal.z).applyQuaternion(inv);
      const l = Math.hypot(tmp.x, tmp.z);
      if (l < 0.7) continue;
      const hx = -tmp.x / l, hz = -tmp.z / l;
      if (hx * nx + hz * nz > 0.8) { nx = hx; nz = hz; near = -nz * cx + nx * cz; break; }
    }
  }
  if (nx * cx + nz * cz < 0) return null;

  let begin: (px: number, pz: number) => number;
  let give = slack;
  if (round) {
    const r = c.radius();
    give = Math.max(slack, Math.min(r, 0.5) * 0.6);
    begin = (px, pz) => {
      const s = (ox - px) * -nz + (oz - pz) * nx;
      return Math.abs(s) >= r ? Infinity : (ox - px) * nx + (oz - pz) * nz - Math.sqrt(r * r - s * s);
    };
  } else {
    const deep = Math.abs(nx) * hw + Math.abs(nz) * hl, start = (cx * nx + cz * nz) - 1.2, far = deep + 1 - start;
    const fixed = !c.parent()?.isDynamic();
    begin = (px, pz) => {
      aim(px + nx * start, cy, pz + nz * start, nx, nz);
      let d = c.castRay(ray, far, true);
      if (fixed && small >= 0.6) {
        const hit = physics.world.castRay(ray, d < 0 ? far : d, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, only(STATIC));
        if (hit && (d < 0 || hit.timeOfImpact < d)) d = hit.timeOfImpact;
      }
      return d < 0 ? Infinity : start + d;
    };
  }
  if (!footprint(hw, hl, nx, nz, near, give, begin, out)) {
    out.x = clamp(cx, -hw, hw); out.z = clamp(cz, -hl, hl); out.nx = nx; out.nz = nz; out.spread = small < 0.6 ? Math.max(0.1, small) : 0.4;
  }
  square(out);
  return out;
}

export function place(x: number, z: number, w: number, l: number, wide: number | undefined): Footprint {
  const hw = w / 2, hl = l / 2;
  const ends = Math.abs(z) / hl >= Math.abs(x) / hw;
  const nx = ends ? 0 : Math.sign(x), nz = ends ? Math.sign(z) : 0;
  const on = (a: number, h: number) => (Math.abs(Math.abs(a) - h) < 0.35 ? clamp(a, -h, h) : Math.sign(a) * h);
  return { x: ends ? clamp(x, -hw, hw) : on(x, hw), z: ends ? on(z, hl) : clamp(z, -hl, hl), nx, nz, spread: wide !== undefined && Number.isFinite(wide) ? Math.max(0.05, wide) : 0.45 };
}

export function placeBlow(dents: { hit(x: number, z: number, nx: number, nz: number, spread: number, amount: number, w: number, l: number): void },
  physics: Physics | undefined, v: Struck, other: Struck | undefined, x: number, z: number, amount: number,
  placed: (x: number, z: number, nx: number, nz: number, spread: number) => void, wide?: number) {
  if (!(amount > 0)) return true;
  const { w, l } = v.spec;
  let F = physics ? locate(physics, v, other, amount) : null;
  if (!F) {
    const p = poseOf(v), yaw = headingOf(v), c = Math.cos(yaw), s = Math.sin(yaw), dx = x - p.x, dz = z - p.z;
    F = place(dx * c - dz * s, dx * s + dz * c, w, l, wide);
  }
  const spread = wide ?? F.spread;
  dents.hit(F.x, F.z, F.nx, F.nz, wide ?? Math.max(0.15, spread), amount, w, l);
  placed(F.x, F.z, F.nx, F.nz, spread);
  return true;
}
