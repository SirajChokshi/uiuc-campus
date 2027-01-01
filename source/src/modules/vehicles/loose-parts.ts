import * as THREE from 'three/webgpu';
import { GROUP, type Physics } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { Batch, INSTANCE } from './batch.ts';
import { Sheds, shove, type Lender, type Shed } from './bugdrive/shed.ts';
import type { DentBook } from './dents.ts';
import type { Part } from './model.ts';
import { M, MeshBuilder, type Mat, type P3 } from './mesh.ts';
import type { Car } from './vehicle.ts';
import { debris } from './wreck/debris/link.ts';

export const SHEDS = 23, TEARS_OFF = 34;
const BETWEEN = 0.55;
export const WORN_SHEDS = 0.5, WORN_TEARS_OFF = 0.8;
const MOST = 12, LIFE = 45, SHRINK = 1.5, SEEN = 90;

function shell(b: MeshBuilder, rows: P3[][], out: (i: number, j: number) => Mat, thick: P3) {
  b.grid(rows, out);
  b.grid(rows.map((r) => r.map(([x, y, z]): P3 => [x + thick[0], y + thick[1], z + thick[2]])), M.black, { flip: true });
}

function bumperGeo() {
  const b = new MeshBuilder(), profile: [number, number][] = [[0.2, 0.08], [0.185, 0.015], [0.11, -0.02], [0.07, -0.03], [-0.09, -0.03], [-0.12, -0.04], [-0.17, -0.02], [-0.18, 0.06]];
  const rows: P3[][] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 8 - 1, sweep = 0.42 * Math.abs(u) ** 4, kink = Math.max(0, u - 0.2) * 0.35;
    rows.push(profile.map(([y, z]): P3 => [u * 0.88, y * (1 - 0.3 * Math.abs(u) ** 3) + kink * 0.3, z + sweep + kink]));
  }
  shell(b, rows, (i, j) => (j === 3 ? (i > 3 && i < 12 ? M.under : i === 2 || i === 13 ? M.lens : M.paint) : j >= 5 ? M.black : M.paint), [0, 0, 0.02]);
  b.box(0, 0.145, -0.022, 0.3, 0.13, 0.012, M.white);
  return b.build();
}

function coverGeo() {
  const b = new MeshBuilder();
  b.with(new THREE.Matrix4().makeRotationZ(Math.PI / 2), () => {
    b.lathe([[0, 0], [0, 0.24], [0.04, 0.24], [0.045, 0.21], [0.035, 0.2], [0.035, 0.07]], (i) => (i === 0 ? M.under : i < 3 ? M.alloy : M.black), 20);
    for (let k = 0; k < 5; k++) b.with(new THREE.Matrix4().makeRotationX((k * Math.PI * 2) / 5), () => b.box(0.045, 0.135, 0, 0.025, 0.15, 0.06, M.alloy));
    b.lathe([[0.035, 0.07], [0.06, 0.07], [0.065, 0]], M.chrome, 10);
  });
  return b.build();
}

interface Kind { batch: Batch;   rest: number; tilt: number }
interface Piece {
  kind: Kind; car: Car; at: THREE.Vector3; vel: THREE.Vector3; turn: THREE.Quaternion; spin: THREE.Vector3; flat: THREE.Quaternion;
  tint: THREE.Color; floor: number; age: number; still: boolean; shed: Shed | null; rest: number;
}

const m4 = new THREE.Matrix4(), axis = new THREE.Vector3(), one = new THREE.Vector3(), dq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), DOWN = { x: 0, y: -1, z: 0 };
const data = new Float32Array(INSTANCE);

export class LooseParts {
  readonly batches: Batch[];
  private kinds: Kind[];
  private pieces: Piece[] = [];
  private physics: Physics;
  private book: DentBook;
  private eye: THREE.Object3D;
  private lost = new WeakMap<object, number>();
  private warm = 30;
  private n = 1;
  private sheds: Sheds;

  constructor(ctx: Pick<Ctx, 'events' | 'physics' | 'camera'>, book: DentBook, mat: THREE.Material, parent: THREE.Object3D, lent: Lender | null = null) {
    this.sheds = new Sheds(lent);
    this.physics = ctx.physics; this.book = book; this.eye = ctx.camera;
    this.kinds = [{ batch: new Batch(bumperGeo(), mat, parent), rest: 0.2, tilt: Math.PI / 2 - 0.12 }, { batch: new Batch(coverGeo(), mat, parent), rest: 0.01, tilt: 0 }];
    this.batches = this.kinds.map((k) => k.batch);
    for (const b of this.batches) b.mesh.name = 'loose part';
    data[5] = 2; data[15] = 1;
    if (lent && book.watch) { this.handed = true; return; }
    ctx.events.on('vehicle:crash', (e) => {
      const force = e.other ? e.force / BETWEEN : e.force;
      this.tear(e.vehicle as Car, e.x, e.z, force);
      if (e.other) this.tear(e.other as Car, e.x, e.z, force);
    });
    ctx.events.on('vehicle:repaired', (e) => { this.lost.delete(e.vehicle); const d = this.book.get(e.vehicle as Car); if (d) d.bare = 0; this.pieces = this.pieces.filter((q) => q.car !== e.vehicle); });
  }

  private handed = false;

  private rnd() { this.n = (this.n * 16807) % 2147483647; return this.n / 2147483647; }

  private tear(v: Car, x: number, z: number, force: number) {
    if (v.spec.two || v.spec.l > 7 || v.trailer) return;
    const d = this.book.get(v), worn = d?.charged ?? (v.driver === 'player' ? 0 : null);
    if (worn !== null) force = worn >= WORN_TEARS_OFF ? Math.max(force, TEARS_OFF) : worn >= WORN_SHEDS ? SHEDS : 0;
    const had = this.lost.get(v) ?? 0, now = force >= TEARS_OFF ? 3 : 2;
    if (force < SHEDS || (now & ~had) === 0) return;
    if (v.position.distanceTo(this.eye.position) > SEEN) return;
    if (!d || !d.zones.some((q) => q > 0.2)) return;
    this.lost.set(v, now);
    this.n = (Math.abs(v.id * 7919 + Math.round(x * 3 + z)) % 2147483646) + 1;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = -fz, rz = fx;
    const ox = x - v.position.x, oz = z - v.position.z, ahead = ox * fx + oz * fz, across = ox * rx + oz * rz;
    const end = Math.abs(ahead) < v.spec.l * 0.25 ? 0 : ahead < 0 ? -1 : 1;
    const first = Math.abs(across) > 0.3 ? Math.sign(across) : this.rnd() < 0.5 ? -1 : 1;
    const power = THREE.MathUtils.clamp(force / 40, 0.85, 1.15);
    this.kinds.forEach((kind, i) => {
      if (!(now & ~had & (1 << i))) return;
      const away = -(end || 1), along = end ? end * (v.spec.l / 2 - (i ? 1.2 : 0.6)) : 0;
      const from = (sd: number) => new THREE.Vector3(v.position.x + fx * along + rx * sd * (v.spec.w / 2 + 0.25), v.position.y + 0.6, v.position.z + fz * along + rz * sd * (v.spec.w / 2 + 0.25));
      const out = (i ? 1.9 : 1.5) + this.rnd() * 0.8, back = (end ? (i ? 2.6 : 2.2) : 1) * power + this.rnd() * 0.8;
      const way = (sd: number) => {
        const o = from(sd), dir = new THREE.Vector3(rx * sd * out + fx * away * back, 0, rz * sd * out + fz * away * back), len = dir.length();
        dir.divideScalar(len);
        return { o, dir, len, free: this.physics.raycast(o, dir, len + 1, GROUP.static)?.dist ?? len + 1 };
      };
      const side = i ? -first : first;
      let w = way(side);
      if (w.free < w.len + 1) { const alt = way(-side); if (alt.free > w.free) w = alt; }
      const reach = Math.max(0.2, Math.min(w.len, w.free - 1)) * 0.85, up = (i ? 3.8 : 3.2) + this.rnd();
      const flight = (up + Math.sqrt(up * up + 2 * 9.8 * 0.4)) / 9.8, vel = w.dir.multiplyScalar(reach / flight), at = w.o;
      vel.y = up;
      const ground = this.physics.raycast({ x: at.x + vel.x * flight, y: at.y + 1, z: at.z + vel.z * flight }, DOWN, 6, GROUP.ground | GROUP.static);
      const heading = new THREE.Quaternion().setFromAxisAngle(UP, v.yaw + side * 0.9 + (this.rnd() - 0.5) * 1.2);
      const shed = i ? null : this.sheds.tear(v, d, end || (ahead < 0 ? -1 : 1)), rest = shed ? shed.cut.size[2] * 0.42 : kind.rest;
      if (!i && !shed && this.sheds.on) return;
      this.pieces.push({
        kind, car: v, at, vel, shed, rest, floor: (ground?.point.y ?? v.position.y) + rest, age: 0, still: false, tint: v.color.clone(),
        turn: new THREE.Quaternion().setFromAxisAngle(UP, v.yaw + (!i && end < 0 ? Math.PI : 0)),
        spin: new THREE.Vector3(this.rnd() - 0.5, this.rnd() - 0.3, this.rnd() - 0.5).normalize().multiplyScalar(7 + this.rnd() * 6),
        flat: heading.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), kind.tilt)),
      });
      if (this.pieces.length > MOST) this.pieces.shift();
    });
  }

  release(parts: Part[]) { if (this.sheds.release(parts)) this.pieces = this.pieces.filter((q) => q.shed?.cut.from !== parts); }

  draw(dt: number, cars: readonly Car[] = []) {
    if (this.handed) { const d = debris(); if (d) this.pieces = d.pieces as unknown as Piece[]; return; }
    if (this.warm > 0) {
      this.warm--;
      m4.makeScale(0, 0, 0).setPosition(this.eye.position);
      for (const k of this.kinds) k.batch.add(m4, data);
    }
    if (!this.pieces.length) return;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const q = this.pieces[i];
      if ((q.age += dt) >= LIFE || !q.car.alive || q.car.health >= 99.5) { this.pieces.splice(i, 1); continue; }
      shove(q, cars, q.shed ? q.shed.cut.size[0] / 2 : q.kind === this.kinds[0] ? 0.9 : 0.25);
      if (!q.still) this.step(q, Math.min(dt, 0.05));
      if (q.at.distanceTo(this.eye.position) > SEEN) continue;
      const k = Math.min(1, (LIFE - q.age) / SHRINK);
      if (q.shed) { axis.set(1, 0, 0).applyQuaternion(q.turn); this.sheds.draw(q.shed, m4.compose(q.at, q.turn, one.setScalar(k)), q.at, q.floor - q.rest, Math.atan2(-axis.z, axis.x), k); continue; }
      data[0] = q.tint.r; data[1] = q.tint.g; data[2] = q.tint.b;
      q.kind.batch.add(m4.compose(q.at, q.turn, one.setScalar(k)), data);
    }
  }

  private step(q: Piece, dt: number) {
    q.vel.y -= 9.8 * dt;
    q.at.addScaledVector(q.vel, dt);
    if (q.age > 1.2 && q.vel.x * q.vel.x + q.vel.z * q.vel.z > 1) {
      const g = this.physics.raycast(axis.set(q.at.x, q.floor + 0.6, q.at.z), DOWN, 2, GROUP.ground | GROUP.static);
      if (g) q.floor = g.point.y + q.rest;
    }
    const w = q.spin.length();
    if (w > 1e-3) q.turn.premultiply(dq.setFromAxisAngle(one.copy(q.spin).divideScalar(w), w * dt));
    if (q.at.y > q.floor) return;
    q.at.y = q.floor;
    if (q.vel.y < -2.5) { q.vel.set(q.vel.x * 0.35, -q.vel.y * 0.25, q.vel.z * 0.35); q.spin.multiplyScalar(0.3); return; }
    const k = Math.exp(-7 * dt);
    q.vel.multiplyScalar(k); q.vel.y = 0; q.spin.set(0, 0, 0);
    q.turn.slerp(q.flat, 1 - Math.exp(-12 * dt));
    if (q.vel.lengthSq() < 0.01 && q.turn.angleTo(q.flat) < 0.02) { q.turn.copy(q.flat); q.still = true; }
  }
}
