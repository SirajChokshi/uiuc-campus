import { Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, SPINE, type Rig } from '../rig.ts';
import { spare } from '../tumble/track.ts';
import type { Hull, Surround } from './doll.ts';
import { GIRTH, LIMBS, clamp } from './rise-limb.ts';
import type { Take } from './rise-take.ts';

export interface Face { x: number; z: number; nx: number; nz: number; wide: number; top: number }

export interface Near {
  S?: Surround;
  solid?(x: number, y: number, z: number, dx: number, dz: number, far: number): { timeOfImpact: number; normal: { x: number; y: number; z: number } } | null;
}

const REACH = 2.4, RAYS = 12;
const carsOf = (A: Near) => A.S?.hulls ?? [];

export const before = (f: Face, x: number, z: number) => (x - f.x) * f.nx + (z - f.z) * f.nz;
const beside = (f: Face, x: number, z: number) => Math.abs((x - f.x) * f.nz - (z - f.z) * f.nx);

export function within(B: Hull, x: number, z: number, pad = 0) {
  const px = x - B.x, pz = z - B.z, f = px * B.fx + pz * B.fz;
  return Math.abs(-px * B.fz + pz * B.fx) < B.hw + pad && f < B.ahead + pad && f > -B.behind - pad;
}

export function facesAround(A: Near, x: number, y: number, z: number): Face[] {
  const out: Face[] = [];
  const add = (f: Face) => {
    const d = before(f, x, z);
    if (d < -0.05 || d > REACH) return;
    const same = out.find((o) => o.nx * f.nx + o.nz * f.nz > 0.95 && Math.abs(before(o, f.x, f.z)) < 0.15);
    if (!same) out.push(f);
    else if (same.wide > 1) same.wide = Math.max(same.wide, 2.5);
  };
  if (A.solid) for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    const h = A.solid(x, y + 0.75, z, dx, dz, REACH);
    if (!h || Math.abs(h.normal.y) > 0.5) continue;
    let nx = h.normal.x, nz = h.normal.z;
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }
    const px = x + dx * h.timeOfImpact, pz = z + dz * h.timeOfImpact;
    if (out.some((o) => o.nx * nx + o.nz * nz > 0.95 && Math.abs(before(o, px, pz)) < 0.15)) continue;
    if (!A.solid(px + nx * 0.3, y + 1.25, pz + nz * 0.3, -nx, -nz, 0.8)) continue;
    const on = (k: number) => !!A.solid!(px + nx * 0.3 + nz * k, y + 0.75, pz + nz * 0.3 - nx * k, -nx, -nz, 0.6);
    const sides = +on(0.9) + +on(-0.9);
    add({ x: px, z: pz, nx, nz, wide: sides === 2 ? 3 : sides ? 1.2 : 0.35, top: y + 6 });
  }
  for (const w of A.S?.walls ?? []) {
    const l = Math.hypot(w.nx, w.nz);
    if (Math.abs(w.ny) < 0.5 && w.top > y + 1.1) add({ x: w.x, z: w.z, nx: w.nx / l, nz: w.nz / l, wide: w.wide, top: w.top });
  }
  for (const B of carsOf(A)) {
    if (B.y0 > 0.5 || Math.hypot(B.x - x, B.z - z) > B.ahead + B.behind + REACH || Math.abs(B.y - y) > 1.5) continue;
    const mid = (B.ahead - B.behind) / 2, half = (B.ahead + B.behind) / 2, cx = B.x + B.fx * mid, cz = B.z + B.fz * mid;
    const f = (x - cx) * B.fx + (z - cz) * B.fz, s = -(x - cx) * B.fz + (z - cz) * B.fx;
    const of = Math.abs(f) - half, os = Math.abs(s) - B.hw;
    if ((of > 0.6 && os > 0.6) || Math.max(of, os) > REACH) continue;
    const top = B.y + B.y1 + 0.3;
    if (os >= of) { const k = Math.sign(s) || 1, nx = -B.fz * k, nz = B.fx * k; out.push({ x: cx + nx * B.hw, z: cz + nz * B.hw, nx, nz, wide: half, top }); }
    else { const k = Math.sign(f) || 1, nx = B.fx * k, nz = B.fz * k; out.push({ x: cx + nx * half, z: cz + nz * half, nx, nz, wide: B.hw, top }); }
  }
  return out;
}

export function intrusion(faces: Face[], x: number, y: number, z: number, r: number) {
  let d = 0;
  for (const f of faces) if (y < f.top && beside(f, x, z) < f.wide) d += Math.max(0, r - before(f, x, z));
  return d;
}

export function keepOut(faces: Face[], p: Vector3, r: number, k = 1) {
  for (const f of faces) { const w = depth(f, p, r) * k; p.x += f.nx * w; p.z += f.nz * w; }
  return p;
}
function depth(f: Face, p: Vector3, r: number) {
  const d = r - before(f, p.x, p.z);
  return d <= 0 ? 0 : d * clamp((f.wide + 0.3 - beside(f, p.x, p.z)) / 0.3) * clamp((f.top - p.y) / 0.2);
}

const MOMENTS = 6, POINTS = [HEAD, 9, 14, 17, 21, 18, 22];
const reaches = new WeakMap<Take, Float32Array>();
function reachOf(t: Take, like: Rig) {
  let out = reaches.get(t);
  if (out) return out;
  const r = spare(like);
  out = new Float32Array(MOMENTS * POINTS.length * 3);
  for (let m = 0; m < MOMENTS; m++) {
    t.frames.get(r, 0.1 + (0.8 * m) / (MOMENTS - 1)); r.fk();
    POINTS.forEach((j, k) => r.at[j].toArray(out!, (m * POINTS.length + k) * 3));
  }
  reaches.set(t, out);
  return out;
}

export const TWISTS = [0, 0.35, -0.35, 0.7, -0.7], STRAIGHT = [0];

export interface Room {
  faces: Face[];
  c: { x: number; y: number; z: number };
  off: boolean;
}

export function roomFor(A: Near, C: { x: number; y: number; z: number }, g: number, at?: { x: number; y: number; z: number }, moved = 0): Room {
  const o = at ?? { x: C.x, y: g, z: C.z };
  const off = !!at && (C.y - at.y > 1 || moved > 0.7 || Math.hypot(at.x - C.x, at.z - C.z) > 1.6 || carsOf(A).some((B) => B.y0 < 0.5 && within(B, C.x, C.z, C.y > B.y + 0.4 ? 0.3 : 0) && !within(B, at.x, at.z)));
  const faces = facesAround(A, o.x, o.y, o.z).filter((f) => before(f, o.x, o.z) > -0.05);
  return { faces, off, c: { x: C.x, y: C.y, z: C.z } };
}

const spot = new Vector3();
export function crowd(room: Room, t: Take, r: Rig, o: { x: number; z: number }, g: number, yaw: number, s: number, twist: number, at?: { x: number; z: number }) {
  const { faces } = room, c = Math.cos(yaw), n = Math.sin(yaw);
  if (!at) keepOut(faces, spot.set(o.x, g, o.z), 0.45);
  const ex = at?.x ?? spot.x, ez = at?.z ?? spot.z, Q = reachOf(t, r), moved = Math.hypot(ex - o.x, ez - o.z);
  let deep = 0;
  for (let m = 0; m < MOMENTS; m++) {
    const u = 0.1 + (0.8 * m) / (MOMENTS - 1), bx = o.x + (ex - o.x) * u, bz = o.z + (ez - o.z) * u;
    for (let k = 0; k < POINTS.length; k++) {
      const i = (m * POINTS.length + k) * 3, px = Q[i] * s, pz = Q[i + 2] * s;
      deep += intrusion(faces, bx + c * px + n * pz, g + Q[i + 1] * s, bz + c * pz - n * px, k ? 0.08 : 0.18);
    }
  }
  if (!at) { o.x = ex; o.z = ez; }
  return deep * 1.2 + Math.abs(twist) * 1.5 + (at ? 0 : moved * moved * 3 + (t.speed ? moved * 4 : 0));
}

export const SHUT = 6;

export const shutIn = (room: Room, x: number, y: number, z: number, yaw: number) =>
  intrusion(room.faces, x - Math.sin(yaw) * 1.2, y + 0.5, z - Math.cos(yaw) * 1.2, 0.3) > 0;

export function facesFrom(faces: Face[], at: { x: number; y: number; z: number }, yaw: number, s: number): Face[] {
  const c = Math.cos(yaw), n = Math.sin(yaw);
  return faces.map((f) => {
    const dx = (f.x - at.x) / s, dz = (f.z - at.z) / s;
    return { x: c * dx - n * dz, z: n * dx + c * dz, nx: c * f.nx - n * f.nz, nz: n * f.nx + c * f.nz, wide: f.wide / s, top: (f.top - at.y) / s };
  });
}

const TRUNK = [HIPS, SPINE, CHEST, HEAD, 7, 12, 16, 20];
const push = new Vector3(), p = new Vector3(), from = new Vector3(), to = new Vector3(), turn = new Quaternion();

export class Clearance {
  private faces: Face[];
  private held = new Vector3();
  private offs = LIMBS.map(() => new Vector3());
  constructor(faces: Face[]) {
    this.faces = faces.filter((f) => before(f, 0, 0) > 0.1);
  }

  apply(r: Rig, k: number, free: number, dt: number) {
    if (!this.faces.length || k <= 0) return;
    push.set(0, 0, 0);
    for (const f of this.faces) {
      let need = 0;
      for (const i of TRUNK) need = Math.max(need, depth(f, p.copy(r.at[i]).add(push), GIRTH[i] + 0.04));
      for (const l of LIMBS) for (let j = 1; j < 3; j++) need = Math.max(need, depth(f, p.copy(r.at[l + j]).add(push), 0.08) - 0.1);
      need = Math.min(need, 0.7);
      push.x += f.nx * need; push.z += f.nz * need;
    }
    this.held.lerp(push, 1 - Math.exp(-16 * dt));
    if (this.held.lengthSq() > 1e-8) { r.root.addScaledVector(this.held, k * (1 - free)); r.fk(); }
    for (let i = 0; i < 4; i++) {
      const l = LIMBS[i], o = r.at[l], off = this.offs[i];
      let j = 2, most = 0;
      for (let n = 1; n < 4; n++) {
        const d = keepOut(this.faces, p.copy(r.at[l + n]), n === 3 ? 0.05 : 0.1).distanceTo(r.at[l + n]);
        if (d > most) { most = d; j = n; push.subVectors(p, r.at[l + n]); }
      }
      if (!most) push.set(0, 0, 0);
      else push.multiplyScalar(Math.min(2, o.distanceTo(r.at[l + 2]) / Math.max(0.1, o.distanceTo(r.at[l + j]))));
      push.clampLength(0, 0.6);
      off.lerp(push, 1 - Math.exp(-(push.lengthSq() > off.lengthSq() ? 30 : 14) * dt));
      if (off.lengthSq() < 1e-8) continue;
      from.subVectors(r.at[l + 2], o);
      const len = from.length();
      if (len < 0.05) continue;
      to.copy(from).addScaledVector(off, k * clamp((len - 0.1) / 0.2));
      turn.setFromUnitVectors(from.normalize(), to.normalize());
      r.setWorld(l, turn.multiply(r.world[l]));
      for (let n = 1; n < 4; n++) r.fk1(l + n);
    }
  }
}
