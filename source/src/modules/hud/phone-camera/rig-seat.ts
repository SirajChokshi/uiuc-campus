import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { CabinSpace, Character, DepthGrid } from '../../characters/api.ts';
import { fitSeat, type Seat } from '../../player/firstperson/drive-seat.ts';
import { Shell } from '../../player/firstperson/shell.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { INSIDE } from '../../vehicles/shell/inside.ts';
import { clamp } from './rig-lens.ts';
import type { Host } from './rig-world.ts';

export type Berth = 'cabin' | 'bars';
interface Car extends Vehicle { rider?: Character | null; pitch?: number; roll?: number; heave?: number }

const PIVOT = 0.4;
const CLEAR = 0.82;
const turn = new THREE.Quaternion(), way = new THREE.Vector3(), rel = new THREE.Vector3();
let shell: Shell | null = null;
const shellOf = (ctx: Ctx) => (shell ??= new Shell(ctx));

export function berthOf(ctx: Ctx, P: Host, v: Vehicle): Berth | null {
  if (P.mode !== 'drive') return null;
  if (v.kind === 'bike' || v.kind === 'scooter') return v.seat ? 'bars' : null;
  try { return shellOf(ctx).has(v) ? 'cabin' : null; } catch { return null; }
}

function depth(g: DepthGrid, u: number, w: number) {
  const i = clamp(Math.round((u - g.u0) / g.step), 0, g.nu - 1), j = clamp(Math.round((w - g.v0) / g.step), 0, g.nv - 1);
  return g.d[j * g.nu + i];
}

export class Aboard {
  readonly v: Car;
  readonly kind: Berth;
  readonly eye = new THREE.Vector3();
  readonly cushion = new THREE.Vector3();
  down = 0.05;
  inward = 1;
  private fit: Seat | null = null;
  private key: unknown = null;
  private space: CabinSpace | null = null;
  private wheel: { at: readonly number[]; r: number } | null = null;
  private frame = new THREE.Matrix4();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private marked = false;
  private tmp = new THREE.Vector3();

  constructor(v: Vehicle, kind: Berth) {
    this.v = v; this.kind = kind;
    this.measure();
  }

  get body(): Character | null { return this.v.rider ?? null; }
  private get gameInside() { return !!this.v.object.userData[INSIDE] && !this.marked; }

  measure() {
    const v = this.v, s = v.seat ?? { x: -0.37, y: v.size.y * 0.35, z: 0 };
    if (this.kind === 'bars') { this.cushion.set(s.x, s.y, s.z); this.eye.set(0, s.y + 0.72, s.z - 0.3); this.down = 0.2; return; }
    const D = v.cabin?.driver?.(), key = D?.sight ?? D?.space ?? D?.seat ?? v;
    if (key === this.key && this.fit && (D?.wheel ?? null) === this.wheel) return;
    this.key = key;
    const spot = D ?? { eye: [s.x, s.y + 0.65, s.z + 0.05] as const, turned: 0 };
    const F = (this.fit = fitSeat(spot, { x: s.x, y: s.y + 0.7, z: s.z }, v.size));
    this.eye.set(F.x, F.y, F.z); this.down = Math.min(F.down, 0.12);
    this.inward = Math.abs(F.x) < 0.1 ? 1 : -Math.sign(F.x);
    if (D?.seat) this.cushion.set(D.seat[0], D.seat[1], D.seat[2]); else this.cushion.set(s.x, s.y, s.z);
    this.space = D?.space ?? null; this.wheel = D?.wheel ?? null;
  }

  open() {
    if (this.kind !== 'cabin' || this.v.object.userData[INSIDE]) return;
    this.v.object.userData[INSIDE] = true; this.marked = true;
  }
  close() {
    if (this.marked) delete this.v.object.userData[INSIDE];
    this.marked = false;
  }

  seenFrom(cam: THREE.Vector3) {
    if (this.gameInside) return false;
    if (this.kind === 'bars') return true;
    const s = this.v.seat ?? this.cushion;
    return this.tmp.set(s.x, s.y + 0.7, s.z).applyMatrix4(this.v.object.matrixWorld).distanceTo(cam) > 0.7;
  }

  keep(p: THREE.Vector3) {
    const c = this.cushion, v = this.v;
    if (this.kind !== 'cabin') return p;
    const S = this.space, gap = 0.1;
    let x = p.x - c.x, y = p.y - c.y, z = p.z - c.z;
    if (S) {
      z = Math.max(z, depth(S.front, x, y) + gap + 0.05);
      y = Math.min(y, depth(S.top, x, z) - gap, depth(S.top, x, z - 0.08) - gap);
      const l = depth(S.left, z, y) + gap - (this.inward < 0 ? 0.3 : 0), r = depth(S.right, z, y) - gap + (this.inward > 0 ? 0.3 : 0);
      x = l < r ? clamp(x, l, r) : 0;
      y = Math.max(y, 0.45);
    } else {
      y = Math.min(y, v.size.y - 0.18 - c.y);
      x = clamp(x, -0.25, 0.25);
    }
    p.set(c.x + x, c.y + y, c.z + z);
    const W = this.wheel;
    if (W && Math.abs(p.x - W.at[0]) < W.r + 0.08 && p.z < W.at[2] + 0.14) p.y = Math.max(p.y, Math.min(W.at[1] + W.r + 0.08, c.y + 0.85));
    return p;
  }

  outside(face: THREE.Vector3, p: THREE.Vector3) {
    const c = this.cushion, o = this.tmp.set(c.x, c.y + 0.7, c.z);
    if (this.kind !== 'bars' || p.distanceTo(o) >= CLEAR) return p;
    const d = way.subVectors(p, face).normalize(), f = rel.subVectors(face, o);
    const b = f.dot(d), k = f.lengthSq() - CLEAR * CLEAR;
    return p.copy(face).addScaledVector(d, -b + Math.sqrt(Math.max(0, b * b - k)));
  }
  draws(cam: THREE.Vector3) {
    const c = this.cushion;
    return this.kind !== 'bars' || this.tmp.set(c.x, c.y + 0.7, c.z).applyMatrix4(this.v.object.matrixWorld).distanceTo(cam) > 0.72;
  }

  toWorld(p: THREE.Vector3, out: THREE.Vector3) {
    const v = this.v;
    v.object.updateWorldMatrix(true, false);
    if (this.kind === 'bars') return out.set(p.x, p.y, p.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, v.yaw).add(v.object.position);
    const L = v.cabin?.driver?.()?.lean;
    const pitch = L?.pitch ?? v.pitch ?? 0, roll = L?.roll ?? v.roll ?? 0, heave = L?.heave ?? v.heave ?? 0, h = p.y - PIVOT;
    return out.set(p.x - h * roll, p.y + p.x * roll - p.z * pitch + heave, p.z + h * pitch).applyMatrix4(v.object.matrixWorld);
  }

  orient(yaw: number, pitch: number, out: THREE.Quaternion) {
    const v = this.v;
    if (this.kind === 'bars') return out.setFromEuler(this.e.set(pitch, v.yaw + yaw, 0));
    out.setFromRotationMatrix(this.frame.extractRotation(v.object.matrixWorld));
    return out.multiply(turn.setFromEuler(this.e.set(pitch, yaw, 0)));
  }
}
