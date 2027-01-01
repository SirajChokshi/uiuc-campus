
import { Quaternion, Vector3 } from 'three';
import type { Physics, RAPIER } from '../../../../core/physics.ts';
import { clamp, meet, type Slab } from '../../impact/boxes.ts';

type Vec = { x: number; y: number; z: number };
export interface Struck {
  body?: RAPIER.RigidBody | null; position: Vec; yaw: number; spec: { w: number; l: number; h?: number };
  chassis?: { preVel: Vec } | null; speed?: number;
  trailer?: { bend: number; joint: { z: number } } | null;
}
export interface Spot { x: number; z: number; nx: number; nz: number; spread: number }

interface Section extends Slab { mid: number; open: number }

const HARD = 2 | 8 | 32;
const q = new Quaternion(), t = new Vector3();

const live = (v: Struck) => (v.body && v.body.isValid?.() !== false ? v.body : null);
function poseOf(v: Struck) {
  const b = live(v);
  if (!b) return { x: v.position.x, z: v.position.z, yaw: v.yaw };
  const p = b.translation();
  t.set(0, 0, -1).applyQuaternion(q.copy(b.rotation()));
  return { x: p.x, z: p.z, yaw: Math.hypot(t.x, t.z) > 0.2 ? Math.atan2(-t.x, -t.z) : v.yaw };
}

function section(ox: number, oz: number, yaw: number, from: number, z0: number, z1: number, hw: number, open: number): Section {
  const mid = (z0 + z1) / 2, fx = -Math.sin(yaw), fz = -Math.cos(yaw), d = mid - from;
  return { x: ox - fx * d, z: oz - fz * d, fx, fz, hw, hl: (z1 - z0) / 2, mid, open };
}

export function sectionsOf(v: Struck): Section[] {
  const p = poseOf(v), hw = v.spec.w / 2, hl = v.spec.l / 2, T = v.trailer;
  if (!T) return [section(p.x, p.z, p.yaw, 0, -hl, hl, hw, 0)];
  const j = T.joint.z, hx = p.x + Math.sin(p.yaw) * j, hz = p.z + Math.cos(p.yaw) * j;
  return [section(hx, hz, p.yaw, j, -hl, j, hw, -1), section(hx, hz, p.yaw + T.bend, j, j, hl, hw, 1)];
}

const lx = (s: Slab, x: number, z: number) => -x * s.fz + z * s.fx;
const lz = (s: Slab, x: number, z: number) => -(x * s.fx + z * s.fz);
function gap(s: Slab, x: number, z: number) {
  const a = Math.abs(lx(s, x - s.x, z - s.z)) - s.hw, b = Math.abs(lz(s, x - s.x, z - s.z)) - s.hl;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
}
const extent = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(-s.fz * ax + s.fx * az);
function apart(a: Slab, b: Slab) {
  let most = -Infinity;
  for (const [ax, az] of [[a.fx, a.fz], [-a.fz, a.fx], [b.fx, b.fz], [-b.fz, b.fx]]) most = Math.max(most, Math.abs((a.x - b.x) * ax + (a.z - b.z) * az) - extent(a, ax, az) - extent(b, ax, az));
  return most;
}

function motionOf(v: Struck) {
  if (v.chassis?.preVel) return { x: v.chassis.preVel.x, z: v.chassis.preVel.z };
  const s = v.speed ?? 0;
  return { x: -Math.sin(v.yaw) * s, z: -Math.cos(v.yaw) * s };
}
function pushOf(v: Struck) {
  const b = live(v);
  if (!v.chassis?.preVel || !b) return { x: 0, z: 0 };
  const l = b.linvel(), p = v.chassis.preVel;
  return { x: l.x - p.x, z: l.z - p.z };
}

interface Touch { sec: number; c: RAPIER.Collider; x: number; z: number; nx: number; nz: number; spread: number }

function touchOf(physics: Physics, body: RAPIER.RigidBody, other: RAPIER.RigidBody | null, px: number, pz: number): Touch | null {
  let found: Touch | null = null, best = -Infinity;
  const pl = Math.hypot(px, pz);
  for (let i = 0; i < body.numColliders(); i++) {
    const c = body.collider(i);
    physics.world.contactPairsWith(c, (k) => {
      const kind = physics.tagOf(k)?.kind;
      if (other ? k.parent()?.handle !== other.handle : (kind ?? 'ground') === 'ground' || kind === 'vehicle') return;
      if (!((k.collisionGroups() >>> 16) & HARD)) return;
      physics.world.contactPair(c, k, (m, flipped) => {
        const n = m.normal(), l = Math.hypot(n.x, n.z);
        if (Math.abs(n.y) > 0.6 || l < 0.5) return;
        const s = (flipped ? 1 : -1) / l, nx = n.x * s, nz = n.z * s;
        const src = flipped ? k : c, o = src.translation(), ox = o.x, oz = o.z;
        q.copy(src.rotation());
        let push = 0, near = Infinity, sx = 0, sz = 0, count = 0, lo = Infinity, hi = -Infinity;
        for (let j = 0; j < m.numContacts(); j++) {
          const d = m.contactDist(j), p = d > 0.4 ? null : m.localContactPoint1(j);
          if (!p) continue;
          t.set(p.x, p.y, p.z).applyQuaternion(q);
          const x = t.x + ox, z = t.z + oz, u = z * nx - x * nz;
          sx += x; sz += z; count++; lo = Math.min(lo, u); hi = Math.max(hi, u);
          push += m.contactImpulse(j); near = Math.min(near, d);
        }
        if (!count) return;
        const score = Math.log1p(Math.max(0, push) / 50) - near * 4 + (pl > 1 ? ((nx * px + nz * pz) / pl) * 4 : 0);
        if (score > best) { best = score; found = { sec: i === 1 ? 1 : 0, c: k, x: sx / count, z: sz / count, nx, nz, spread: (hi - lo) / 2 }; }
      });
    });
  }
  return found;
}

function on(s: Section, x: number, z: number, nx: number, nz: number, spread: number): Spot {
  if (s.open && nz * s.open < -0.3) { nx = Math.sign(x || nx) || 1; nz = 0; }
  if (Math.abs(nx) < 0.15) { nx = 0; nz = Math.sign(nz) || 1; } else if (Math.abs(nz) < 0.15) { nz = 0; nx = Math.sign(nx); }
  x = clamp(x, -s.hw, s.hw); z = clamp(z, -s.hl, s.hl);
  const a = Math.abs(nx) > 1e-6 ? (Math.sign(nx) * s.hw - x) / nx : Infinity, b = Math.abs(nz) > 1e-6 ? (Math.sign(nz) * s.hl - z) / nz : Infinity;
  const d = Math.min(a, b);
  return { x: x + nx * d, z: z + nz * d + s.mid, nx, nz, spread: clamp(spread, 0.12, 2) };
}

export function spotAt(v: Struck, x: number, z: number, wide = 0.45): Spot {
  const S = sectionsOf(v);
  let s = S[0];
  for (const o of S) if (gap(o, x, z) < gap(s, x, z)) s = o;
  const cx = lx(s, x - s.x, z - s.z), cz = lz(s, x - s.x, z - s.z);
  const end = (cz + s.mid) / (v.spec.l / 2), ends = Math.abs(end) >= Math.abs(cx) / s.hw && (!s.open || Math.sign(end) === s.open);
  return ends ? on(s, cx, cz, 0, Math.sign(end), wide) : on(s, cx, cz, Math.sign(cx) || 1, 0, wide);
}

function pairOf(A: Section[], B: Section[], touch: Touch | null) {
  let best = Infinity, a = A[0], b = B[0];
  A.forEach((s, i) => {
    for (const o of B) {
      const score = apart(s, o) + (touch && A.length > 1 && i !== touch.sec ? 1 : 0) + (touch ? Math.max(0, gap(o, touch.x, touch.z)) : 0);
      if (score < best) { best = score; a = s; b = o; }
    }
  });
  return { a, b, gap: apart(a, b) };
}

export function locate(physics: Physics | undefined, v: Struck, other: Struck | undefined, x: number, z: number, amount: number, wide?: number): Spot {
  const A = sectionsOf(v), body = live(v), ob = other ? live(other) : null;
  let push = pushOf(v);
  if (other && Math.hypot(push.x, push.z) < 1) { const o = pushOf(other); push = { x: -o.x, z: -o.z }; }
  const touch = physics?.world && body && (!other || ob) ? touchOf(physics, body, ob, push.x, push.z) : null;

  if (other) {
    const { a, b, gap: g } = pairOf(A, sectionsOf(other), touch);
    if (g > 1.2 && !touch) return spotAt(v, x, z, wide);
    let px = push.x, pz = push.z;
    if (Math.hypot(px, pz) < 1) {
      if (touch) { px = touch.nx; pz = touch.nz; } else { const m = motionOf(v), o = motionOf(other); px = o.x - m.x; pz = o.z - m.z; }
    }
    const M = meet(a, b, px, pz);
    const nx = -lx(a, M.nx, M.nz), nz = -lz(a, M.nx, M.nz);
    const tx = -M.nz, tz = M.nx, half = Math.min(extent(b, tx, tz), extent(a, tx, tz));
    const square = Math.abs(lx(b, M.nx, M.nz)), flat = Math.max(square, Math.abs(lz(b, M.nx, M.nz)));
    const spread = wide ?? half * (0.45 + 0.45 * clamp((flat - 0.8) / 0.2, 0, 1) + 0.1 * amount) * 0.9;
    return on(a, lx(a, M.x - a.x, M.z - a.z), lz(a, M.x - a.x, M.z - a.z), nx, nz, spread);
  }
  if (!touch) return spotAt(v, x, z, wide);
  const s = A[Math.min(touch.sec, A.length - 1)], T = physics!.R.ShapeType, kind = touch.c.shapeType();
  let cx = lx(s, touch.x - s.x, touch.z - s.z), cz = lz(s, touch.x - s.x, touch.z - s.z);
  let nx = -lx(s, touch.nx, touch.nz), nz = -lz(s, touch.nx, touch.nz), spread = Math.max(0.3, touch.spread + 0.15);
  if (kind === T.Cylinder || kind === T.Capsule || kind === T.Ball) {
    const o = touch.c.translation();
    cx = lx(s, o.x - s.x, o.z - s.z); cz = lz(s, o.x - s.x, o.z - s.z);
    spread = Math.max(0.15, touch.c.radius());
    if (Math.abs(cz) - s.hl + 0.5 * (Math.abs(nz) - Math.abs(nx)) >= Math.abs(cx) - s.hw) { nx = 0; nz = Math.sign(cz); } else { nx = Math.sign(cx) || 1; nz = 0; }
  }
  return on(s, cx, cz, nx, nz, wide ?? spread);
}

type Placed = (x: number, z: number, nx: number, nz: number, spread: number) => void;
interface Marked { hit(x: number, z: number, nx: number, nz: number, spread: number, amount: number, w: number, l: number): void }

export function placeBent(dents: Marked, physics: Physics | undefined, v: Struck, other: Struck | undefined, x: number, z: number, amount: number, placed: Placed | undefined, wide?: number) {
  if (!placed || !(v.trailer?.joint || (physics && Math.abs(other?.trailer?.bend ?? 0) > 0.05))) return false;
  if (!(amount > 0)) return true;
  const F = locate(physics, v, other, x, z, amount, wide);
  dents.hit(F.x, F.z, F.nx, F.nz, Math.max(0.15, F.spread), amount, v.spec.w, v.spec.l);
  placed(F.x, F.z, F.nx, F.nz, F.spread);
  return true;
}
