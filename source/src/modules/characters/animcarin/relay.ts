import { Quaternion, Vector3, type Matrix4 } from 'three/webgpu';
import type { Baked } from '../anims.ts';
import { NB, Rig } from '../rig.ts';

const W = NB * 8;
const EASE = 0.3;
const NEAR = 0.8;
const FOLLOW = 26;
const KEPT = 64;
const WAIT = 0.6;

interface Frame { x: number; y: number; z: number; yaw: number; lift: number; size: number }
interface Body { parent: unknown }
interface Seen { by: Body; left: Body | null; grace: number; stood: number; door: boolean; row: Float32Array; f: Frame; from: { row: Float32Array; f: Frame; t: number } | null }

const UP = new Vector3(0, 1, 0), q = new Quaternion(), v = new Vector3(), w = new Vector3();
const frame = (): Frame => ({ x: 0, y: 0, z: 0, yaw: 0, lift: 0, size: 1 });
const inCar = (c: Baked) => !!c.clip.door || c.clip.name === 'drive';

function toWorld(p: Vector3, f: Frame) { p.multiplyScalar(f.size).applyAxisAngle(UP, f.yaw); p.x += f.x; p.y += f.y + f.lift; p.z += f.z; return p; }
function toRow(p: Vector3, f: Frame) { p.x -= f.x; p.y -= f.y + f.lift; p.z -= f.z; return p.applyAxisAngle(UP, -f.yaw).divideScalar(f.size); }

export class Relay {
  private seen = new Map<string, Seen>();
  private a: Rig; private b: Rig; private now = frame();
  constructor(joints: ArrayLike<number>) { this.a = new Rig(joints); this.b = new Rig(joints); }

  follow(key: string, by: Body, clip: Baked, world: Matrix4, poses: Float32Array, row: number, data: Float32Array, o: number, dt: number, dist = 0) {
    const e = world.elements, door = !!clip.clip.door, at = row * W;
    let s = this.seen.get(key);
    if (dist >= FOLLOW) { if (s?.by === by) this.seen.delete(key); return; }
    let first = false;
    if (!s) {
      if (this.seen.size >= KEPT) this.seen.delete(this.seen.keys().next().value!);
      this.seen.set(key, (s = { by, left: null, grace: 0, stood: 0, door, row: new Float32Array(W), f: frame(), from: null }));
    } else if (s.by !== by) {
      if (by === s.left && s.by.parent) return;
      first = true;
      s.from = s.door !== door && (door || !inCar(clip)) ? { row: s.row.slice(), f: { ...s.f }, t: 0 } : null;
      s.left = s.by.parent ? s.by : null; s.grace = 1; s.stood = 0; s.by = by;
    } else if (s.left && (!s.left.parent || (s.grace -= Math.min(dt, 0.1)) < 0)) s.left = null;
    const f = this.now;
    f.x = e[12]; f.y = e[13]; f.z = e[14]; f.yaw = Math.atan2(e[8], e[10]) + data[o + 3]; f.lift = data[o + 1]; f.size = data[o + 7] || 1;

    if (s.door && !inCar(clip) && !s.from) {
      if (!alone.delete(by) && (s.stood += Math.min(dt, 0.1)) < WAIT) { this.mix(s.row, s.f, f, poses, row, 0); return; }
      s.from = { row: s.row.slice(), f: { ...s.f }, t: 0 }; first = true;
    }
    s.stood = 0;
    const g = s.f; g.x = f.x; g.y = f.y; g.z = f.z; g.yaw = f.yaw; g.lift = f.lift; g.size = f.size;
    if (s.from) this.ease(s, poses, row, first ? 0 : dt);
    s.door = door;
    for (let i = 0; i < W; i++) s.row[i] = poses[at + i];
  }

  private ease(s: Seen, poses: Float32Array, row: number, dt: number) {
    const from = s.from!, t = from.t / EASE, fresh = from.t === 0;
    if ((from.t += Math.min(dt, 0.1)) >= EASE || !this.mix(from.row, from.f, s.f, poses, row, t * t * (3 - 2 * t), fresh ? NEAR : Infinity)) s.from = null;
  }

  private mix(kept: Float32Array, was: Frame, f: Frame, poses: Float32Array, row: number, k: number, near = NEAR) {
    const a = this.a.read(kept, 0), b = this.b.read(poses, row);
    toWorld(v.copy(a.at[0]), was); toWorld(w.copy(b.at[0]), f);
    if (v.distanceTo(w) > near) return false;
    a.root.copy(toRow(v, f)).sub(a.rest[0]);
    a.local[0].premultiply(q.setFromAxisAngle(UP, was.yaw - f.yaw));
    a.blend(b, k).fk().write(poses, row * W);
    return true;
  }
}

const alone = new WeakSet<Body>();
export const standsAlone = (by: Body) => { alone.add(by); };

const relays = new WeakMap<object, Relay>();
export function relayOf(R: { joints: ArrayLike<number> }) {
  let r = relays.get(R);
  if (!r) relays.set(R, (r = new Relay(R.joints)));
  return r;
}
