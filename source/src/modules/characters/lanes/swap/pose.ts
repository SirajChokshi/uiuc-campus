
import { Quaternion, Vector3 } from 'three/webgpu';
import { frameNow, timeNow } from './clock.ts';
import { NB, Rig, fing } from '../../rig.ts';
import { swapStats } from './stats.ts';
import { lay, type Offsets } from './lanes.ts';

const W = NB * 8;
export const EASE = 0.4;
const KEPT = 0.5, FRAMES = 4;
const NEAR = 2.5;
export const FOLLOW = 45;

export const BATCH = 0, STANDIN = 1, MIXED = 2, LIVE = 3, BATCH_FAR = 4, BATCH_EXACT = 5;

interface Kept {
  row: Float32Array; by: object; by2: { parent: unknown } | null; how: number; frame: number; at: number;
  x: number; y: number; z: number; yaw: number; lift: number; size: number;
  off: Quaternion[] | null; root: Vector3; t: number; dur: number; at2: number;
}

const bent = new Float32Array(W), UP = new Vector3(0, 1, 0), q = new Quaternion(), ID = new Quaternion();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export { swapStats };

const left = new WeakSet<object>();
export const letGo = (m: object) => left.add(m), gone = (m: object) => left.has(m);

export class PoseCarry {
  private kept = new WeakMap<object, Kept>();
  private a: Rig; private b: Rig;
  get frame() { return frameNow(); }
  get now() { return timeNow(); }
  curl = new WeakMap<object, { q: Quaternion[]; at: number; off?: Offsets }>();
  private curled = false;
  private rows = new WeakMap<object, { table: Float32Array; o: number; frame: number; yaw: number; x: number; y: number; z: number; size: number }>();
  batched(who: object, table: Float32Array, o: number, x: number, y: number, z: number, yaw: number, size: number) {
    let r = this.rows.get(who);
    if (!r) this.rows.set(who, (r = { table, o, frame: 0, yaw, x, y, z, size }));
    r.table = table; r.o = o; r.frame = this.frame; r.yaw = yaw; r.x = x; r.y = y; r.z = z; r.size = size;
  }
  drop(who: object, curl: Quaternion[], live: Float32Array, row: number, off?: Offsets) {
    this.curl.set(who, { q: curl, at: this.now, off });
    this.curled = true;
    swapStats.fingers++;
    if (row >= 0) this.uncurl(who, live, row * W);
    const r = this.rows.get(who), k = this.kept.get(who);
    if (!r || r.frame !== this.frame || !k || k.frame !== this.frame) return;
    for (let i = 0; i < W; i++) bent[i] = row >= 0 ? live[row * W + i] : k.row[i];
    if (row < 0) this.uncurl(who, bent, 0);
    const cs = Math.sin(r.yaw / 2), cw = Math.cos(r.yaw / 2);
    for (let n = 0; n < NB; n++) {
      const i = n * 8, j = r.o + i, ax = bent[i], ay = bent[i + 1], az = bent[i + 2], aw = bent[i + 3];
      const vx = bent[i + 4] * r.size, vy = bent[i + 5] * r.size, vz = bent[i + 6] * r.size;
      r.table[j] = cw * ax + cs * az; r.table[j + 1] = cw * ay + cs * aw; r.table[j + 2] = cw * az - cs * ax; r.table[j + 3] = cw * aw - cs * ay;
      r.table[j + 4] = r.x + vx * Math.cos(r.yaw) + vz * Math.sin(r.yaw); r.table[j + 5] = r.y + vy; r.table[j + 6] = r.z - vx * Math.sin(r.yaw) + vz * Math.cos(r.yaw);
    }
  }

  constructor(joints: ArrayLike<number>) { this.a = new Rig(joints); this.b = new Rig(joints); }


  busy(who: object, by: object, how: number) {
    const k = this.kept.get(who);
    const c = this.curled ? this.curl.get(who) : undefined;
    if (c) { if (this.now - c.at < 0.3) return true; this.curl.delete(who); }
    return !!k && this.recent(k) && (!!k.off || k.by !== by || k.how !== how);
  }
  drawnBy(who: object) { const k = this.kept.get(who); return k && k.frame === this.frame ? k : null; }
  stale(who: object | undefined, by: object) { const k = who && this.kept.get(who); return !!k && k.by !== by; }
  keepOn(who: object, by: object, how: number, table: Float32Array, x: number, y: number, z: number, yaw: number, lift: number, size: number, live: number) {
    const k = this.kept.get(who);
    if (!k || k.by !== by || k.how !== how || k.off || (this.curled && this.curl.has(who))) return false;
    k.frame = this.frame; k.at = this.now; k.x = x; k.y = y; k.z = z; k.yaw = yaw; k.lift = lift; k.size = size; k.at2 = live;
    k.row.set(table);
    return true;
  }
  private recent(k: Kept) { return this.frame - k.frame <= FRAMES && this.now - k.at <= KEPT && this.now >= k.at; }
  forget(who: object, by: object) { const k = this.kept.get(who); if (k?.by === by) this.kept.delete(who); }
  clear(who: object) { this.kept.delete(who); this.curl.delete(who); this.rows.delete(who); }

  follow(who: object, by: object, how: number, table: Float32Array, o: number, x: number, y: number, z: number, yaw: number, lift: number, size: number, by2: { parent: unknown } | null = null, live = -1) {
    let k = this.kept.get(who);
    if (!k) {
      k = { row: new Float32Array(W), by, by2, how, frame: this.frame, at: this.now, x, y, z, yaw, lift, size, off: null, root: new Vector3(), t: 0, dur: EASE, at2: live };
      this.kept.set(who, k);
      return this.keep(k, table, o, who);
    }
    const frame = frameNow(), now = timeNow();
    if (k.frame === frame && k.by !== by && !left.has(k.by) && (!k.by2 || k.by2.parent)) return false;
    const same = k.by === by && k.how === how;
    if (same && !k.off) {
      k.by2 = by2; k.at2 = live; k.frame = frame; k.at = now;
      k.x = x; k.y = y; k.z = z; k.yaw = yaw; k.lift = lift; k.size = size;
      return this.keep(k, table, o, who);
    }
    let changed = false;
    const step = Math.min(Math.max(now - k.at, 0), 0.05);
    if (!this.recent(k) || Math.hypot(x - k.x, y - k.y, z - k.z) > NEAR) { k.off = null; }
    else if (!same) {
      const A = this.a.read(k.row, 0), B = this.b.read(table, o / W);
      const turn = wrap(k.yaw - yaw), s = k.size / (size || 1);
      q.setFromAxisAngle(UP, turn);
      A.local[0].premultiply(q);
      A.root.add(A.rest[0]).multiplyScalar(s).applyQuaternion(q).sub(A.rest[0]);
      A.root.y += (k.lift - lift) / (size || 1);
      A.fk();
      let most = 0;
      for (let i = 0; i < NB; i++) most = Math.max(most, A.at[i].distanceTo(B.at[i]));
      if (most > 0.003) {
        k.off ??= Array.from({ length: NB }, () => new Quaternion());
        for (let i = 0; i < NB; i++) k.off[i].copy(A.local[i]).multiply(q.copy(B.local[i]).invert());
        k.root.subVectors(A.root, B.root);
        k.t = 0; k.dur = EASE * Math.min(1.4, Math.max(0.6, 0.5 + most * 2));
        swapStats.eased++;
      } else k.off = null;
    }
    if (k.off) {
      k.t += step / k.dur;
      if (k.t >= 1) k.off = null;
      else {
        const w = 1 - k.t * k.t * (3 - 2 * k.t), B = this.b.read(table, o / W);
        for (let i = 0; i < NB; i++) B.local[i].premultiply(q.copy(ID).slerp(k.off[i], w));
        B.root.addScaledVector(k.root, w);
        B.fk().write(table, o);
        changed = true;
      }
    }
    k.by = by; k.by2 = by2; k.at2 = live; k.how = how; k.frame = this.frame; k.at = this.now;
    k.x = x; k.y = y; k.z = z; k.yaw = yaw; k.lift = lift; k.size = size;
    return this.keep(k, table, o, who) || changed;
  }
  private keep(k: Kept, table: Float32Array, o: number, who: object) {
    const r = k.row;
    for (let i = 0; i < W; i++) r[i] = table[o + i];
    return this.curled && this.uncurl(who, table, o);
  }

  uncurl(who: object, table: Float32Array, o: number) {
    const c = this.curl.get(who);
    if (!c) return false;
    const u = Math.max(0, this.now - c.at) / 0.3;
    if (u >= 1) { this.curl.delete(who); return false; }
    const w = 1 - u * u * (3 - 2 * u), B = this.b.read(table, o / W);
    for (let s = 0; s < 2; s++) if (c.q[s].lengthSq() > 0) B.local[fing(s)].slerp(c.q[s], w);
    B.fk().write(table, o);
    if (c.off) lay(table, o, c.off, w);
    return true;
  }
}

const carries = new WeakMap<object, PoseCarry>();
export function carryOf(R: { joints: ArrayLike<number> }) {
  let c = carries.get(R);
  if (!c) carries.set(R, (c = new PoseCarry(R.joints)));
  return c;
}
