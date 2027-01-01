import * as THREE from 'three/webgpu';
import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { Follow, railed } from '../../propphys/move-green/resting.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { boxesOf, slotOf, type Fixture, type FixtureType, type Spot } from '../fixtures.ts';
import { solidOf } from '../ncol1/seating.ts';
import { carryLettering, lift, type Batches, type Lifted } from './lift.ts';

interface Give {
  from: number; take: number; lift: number; drag: number;
  tips: boolean;
  sound: string;
}
const g = (from: number, take: number, lift: number, drag: number, tips: boolean, sound: string): Give => ({ from, take, lift, drag, tips, sound });
const GIVE: Partial<Record<FixtureType, Give>> = {
  sandwich_board: g(1, 0.8, 0.14, 9, true, 'impact_wood'),
  trash_can: g(1.5, 0.7, 0.1, 9, true, 'hit_hollow'),
  patio_heater: g(2, 0.65, 0.08, 10, true, 'impact_metal'),
  display_rack: g(2, 0.6, 0.06, 10, true, 'impact_wood'),
  bench: g(3, 0.55, 0.05, 11, false, 'impact_wood'),
  patio_set: g(2, 0.65, 0.06, 10, false, 'impact_metal'),
  patio_set_umbrella: g(2, 0.6, 0.05, 10, false, 'impact_metal'),
  picnic_table: g(3, 0.55, 0.04, 11, false, 'impact_wood'),
};

export function gives(fx: Fixture) {
  if (!GIVE[fx.type] || fx.wall || fx.oneOff || fx.kit || fx.board || fx.module || fx.lights.length || fx.slots.some((s) => s !== slotOf(fx.type))) return false;
  const fixing = (fx.entry.extra?.physics as { fixing?: unknown } | undefined)?.fixing;
  return fixing !== 'solid' && fixing !== 'fixed' && !/concrete|stone|granite/.test(fx.id);
}

const REST = 20, NEAR = 35, FAR = 150, MOST = 12, REACH = 60;
const UP = new THREE.Vector3(0, 1, 0), SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
const a = new THREE.Vector3(), b = new THREE.Vector3(), dq = new THREE.Quaternion(), goal = new THREE.Quaternion(), m4 = new THREE.Matrix4();
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

interface Stood {
  s: Spot; set: Spot[]; give: Give; cols: RAPIER.Collider[]; meshes: readonly THREE.Mesh[];
  x: number; z: number; h: THREE.Vector3; r: number; down: boolean;
}
interface Piece { of: Stood; look: Lifted; undo(): void; c: THREE.Vector3; vel: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3; off: THREE.Vector3; rise: number; floor: number; age: number; still: boolean }
interface Hull { x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; vx: number; vz: number; speed: number }

export interface KnockHost {
  physics: Pick<Physics, 'raycast' | 'beforeStep'>;
  vehicles(): readonly Vehicle[];
  eye(): { x: number; z: number };
  groundY(x: number, z: number, y: number): number;
  sound(name: string, at: THREE.Vector3, volume: number): void;
  shake(v: Vehicle, amount: number): void;
  seen(x: number, y: number, z: number): boolean;
}

export function knockHost(ctx: Ctx): KnockHost {
  const S = ctx.services, frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), ball = new THREE.Sphere(undefined, 2);
  return {
    physics: ctx.physics,
    vehicles: () => S.vehicles?.all ?? [],
    eye: () => S.player?.position ?? ctx.chunks.focus,
    groundY: (x, z, y) => S.world?.groundY(x, z, y) ?? ctx.geo.height(x, z),
    sound: (name, at, volume) => S.audio?.play(name, { at: { x: at.x, y: at.y, z: at.z }, volume }),
    shake: (v, k) => { if (v.driver === 'player') S.player?.shake(k); },
    seen(x, y, z) {
      const cam = ctx.camera;
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
      ball.center.set(x, y, z);
      return frustum.intersectsSphere(ball);
    },
  };
}

export class Knocks {
  private host: KnockHost;
  private B: Batches;
  private all = new Set<Stood>();
  private down: Piece[] = [];
  private hulls: Hull[] = [];
  private check = 0;
  private resting: Follow<Piece>;

  constructor(host: KnockHost, batches: Batches) {
    this.host = host; this.B = batches;
    this.resting = new Follow(host.physics, (p) => (p.of.s.fx.type === 'sandwich_board' || p.of.s.fx.type === 'patio_heater' ? null : p.of.h));
  }

  get count() { return this.down.length; }

  add(spots: readonly Spot[], cols: readonly { c: RAPIER.Collider }[], meshes: readonly THREE.Mesh[]) {
    const mine: Stood[] = [];
    let set: Spot[] | undefined;
    for (const q of this.B.sets) if (q === spots || (q.length && spots.includes(q[0]))) { set = q; break; }
    for (const s of set ?? []) {
      if (s.far || !gives(s.fx)) continue;
      const [sx, sy, sz] = s.scale, co = Math.cos(s.yaw), si = Math.sin(s.yaw), own: RAPIER.Collider[] = [];
      const boxes = boxesOf(s.fx), solid = solidOf(s.fx);
      for (const k of solid) {
        const lx = k.c[0] * sx, lz = k.c[2] * sz, x = s.x + lx * co + lz * si, y = s.y + k.c[1] * sy, z = s.z - lx * si + lz * co;
        const hit = cols.find(({ c }) => { const t = c.translation(); return Math.abs(t.x - x) < 0.02 && Math.abs(t.z - z) < 0.02 && Math.abs(t.y - y) < 0.02; });
        if (hit) own.push(hit.c);
      }
      if (!own.length || own.length < solid.length) continue;
      const low = boxes.filter((k) => (k.c[1] + k.s[1] / 2) * sy < 1.6 || s.fx.type !== 'patio_set_umbrella');
      const body = new THREE.Box3();
      for (const k of low) body.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(k.c[0] * sx, k.c[1] * sy, k.c[2] * sz), new THREE.Vector3(k.s[0] * sx, k.s[1] * sy, k.s[2] * sz)));
      if (body.isEmpty()) body.set(new THREE.Vector3(-0.8, 0, -0.5), new THREE.Vector3(0.8, 0.85, 0.5));
      const mid = body.getCenter(new THREE.Vector3()), h = body.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      h.y = Math.max(0.2, body.max.y / 2); h.x = Math.max(0.1, h.x); h.z = Math.max(0.1, h.z);
      const o: Stood = { s, set: set!, give: GIVE[s.fx.type]!, cols: own, meshes, x: s.x + mid.x * co + mid.z * si, z: s.z - mid.x * si + mid.z * co, h, r: Math.min(0.8, (h.x + h.z) / 2), down: false };
      mine.push(o); this.all.add(o);
    }
    if (mine.length) this.host.physics.beforeStep.add(this.step);
    return () => {
      for (const p of [...this.down]) if (p.of.set === set) this.back(p, false);
      for (const o of mine) this.all.delete(o);
      if (!this.all.size) this.host.physics.beforeStep.delete(this.step);
    };
  }

  private step = (dt: number) => {
    const eye = this.host.eye();
    let n = 0;
    for (const v of this.host.vehicles()) {
      const body = v.body, p = v.position;
      const rail = this.down.length && Math.abs(p.x - eye.x) <= REACH && Math.abs(p.z - eye.z) <= REACH ? railed(v) : null;
      if (rail) {
        const H = (this.hulls[n++] ??= {} as Hull);
        H.x = p.x; H.y = p.y; H.z = p.z; H.fx = -Math.sin(v.yaw); H.fz = -Math.cos(v.yaw); H.hw = v.size.x / 2; H.hl = v.size.z / 2; H.vx = rail.x; H.vz = rail.z; H.speed = Math.abs(v.speed);
        continue;
      }
      if (!body || v.kinematic || v.kind === 'bike' || v.kind === 'scooter' || Math.abs(p.x - eye.x) > REACH || Math.abs(p.z - eye.z) > REACH) continue;
      if (!body.isValid() || !body.isDynamic()) continue;
      const l = body.linvel(), speed = Math.hypot(l.x, l.z);
      if (speed < 1 && !this.down.length) continue;
      const H = (this.hulls[n] ??= {} as Hull);
      n++;
      H.x = p.x; H.y = p.y; H.z = p.z; H.fx = -Math.sin(v.yaw); H.fz = -Math.cos(v.yaw); H.hw = v.size.x / 2; H.hl = v.size.z / 2; H.vx = l.x; H.vz = l.z; H.speed = speed;
      if (speed < 1) continue;
      const lead = speed * dt * 2 + 0.15, cx = H.x + (l.x / speed) * lead, cz = H.z + (l.z / speed) * lead, reach = H.hl + 3 + lead;
      for (const o of this.all) {
        if (o.down || Math.abs(o.x - cx) > reach || Math.abs(o.z - cz) > reach || speed < o.give.from || Math.abs(o.s.y - H.y) > 1.5) continue;
        const dx = o.x - cx, dz = o.z - cz, along = dx * H.fx + dz * H.fz, across = dz * H.fx - dx * H.fz;
        const co = Math.cos(o.s.yaw), si = Math.sin(o.s.yaw), k = Math.abs(si * H.fx + co * H.fz), m = Math.abs(co * H.fx - si * H.fz);
        if (Math.abs(along) > H.hl + o.h.z * k + o.h.x * m + 0.05 || Math.abs(across) > H.hw + o.h.x * k + o.h.z * m + 0.05) continue;
        if ((o.x - H.x) * l.x + (o.z - H.z) * l.z < 0) continue;
        this.knock(o, H, (l.x * H.fx + l.z * H.fz < 0 ? -1 : 1) * across, v);
      }
    }
    this.hulls.length = n;
    if (!this.down.length) return;
    for (const p of this.down) {
      p.age += dt;
      for (const H of this.hulls) this.shove(p, H);
      if (!p.still) this.move(p, dt);
      this.resting.track(p, p.still && p.look.view.visible);
    }
    this.resting.settle();
    if ((this.check -= dt) > 0) return;
    this.check = 0.5;
    let over = this.down.length - MOST;
    for (const p of [...this.down]) {
      const { of, c } = p, crowded = over-- > 0;
      for (const k of of.cols) if (k.isValid()) k.setEnabled(false);
      p.look.view.visible = this.B.shown(of.s);
      p.look.keep();
      const d = Math.min(Math.hypot(of.x - eye.x, of.z - eye.z), Math.hypot(c.x - eye.x, c.z - eye.z));
      if (d > FAR) { this.back(p, true); continue; }
      if ((p.age < REST && !crowded) || d < (crowded ? 12 : NEAR)) continue;
      if (!this.host.seen(of.x, of.s.y + 0.5, of.z) && !this.host.seen(c.x, c.y, c.z)) this.back(p, true);
    }
  };

  private knock(o: Stood, H: Hull, off: number, by: Vehicle) {
    if (!o.cols.every((c) => c.isValid() && c.isEnabled())) return;
    const look = lift(this.B, o.set, o.s);
    if (!look) return;
    const text = o.s.fx.faces.length ? carryLettering(o.meshes, o.s, look.view) : null;
    if (text && !text.found) { look.drop(true); o.down = true; return; }
    o.down = true;
    for (const c of o.cols) c.setEnabled(false);
    const q = new THREE.Quaternion().setFromAxisAngle(UP, o.s.yaw), c = new THREE.Vector3(o.x, o.s.y + o.h.y, o.z);
    const p: Piece = { of: o, look, undo: text?.undo ?? (() => {}), c, q, vel: new THREE.Vector3(), spin: new THREE.Vector3(),
      off: new THREE.Vector3(o.s.x, o.s.y, o.s.z).sub(c).applyQuaternion(dq.copy(q).invert()),
      rise: clamp(o.s.y - this.host.groundY(o.x, o.z, o.s.y + 0.5), -0.3, 0.6), floor: o.s.y, age: 0, still: false };
    const f = Math.sin(o.x * 12.9898 + o.z * 78.233) * 43758.5453, r = f - Math.floor(f);
    const dx = H.vx / H.speed, dz = H.vz / H.speed, side = Math.abs(off) > 0.1 ? Math.sign(off) : r < 0.5 ? -1 : 1;
    const go = Math.min(10, Math.max(1.5, H.speed * o.give.take)), out = Math.min(5, go * (0.4 + 0.25 * r)) + 0.8;
    p.vel.set(dx * go - dz * side * out, H.speed > 4 ? Math.min(2, H.speed * o.give.lift) : 0, dz * go + dx * side * out);
    const k = o.give.tips ? clamp(3 + H.speed * 0.4, 3, 10) : 0;
    p.spin.set(dz * k, side * -(1 + H.speed * 0.25), -dx * k);
    this.down.push(p);
    look.keep();
    this.pose(p);
    const loud = clamp(H.speed / 14, 0.25, 1);
    this.host.sound(/metal|steel|iron/.test(o.s.fx.id) ? 'impact_metal' : /wood/.test(o.s.fx.id) ? 'impact_wood' : o.give.sound, c, 0.35 + 0.5 * loud);
    if (H.speed > 5) this.host.shake(by, 0.06 + 0.1 * loud);
  }

  private back(p: Piece, again: boolean) {
    this.down.splice(this.down.indexOf(p), 1);
    this.resting.drop(p);
    p.of.down = false;
    p.look.drop(again);
    if (!again) return;
    p.undo();
    if (this.B.shown(p.of.s)) for (const c of p.of.cols) if (c.isValid()) c.setEnabled(true);
  }

  private half(p: Piece) {
    const e = m4.makeRotationFromQuaternion(p.q).elements, h = p.of.h;
    return Math.abs(e[1]) * h.x + Math.abs(e[5]) * h.y + Math.abs(e[9]) * h.z;
  }

  private room(p: Piece, dx: number, dz: number, far: number) {
    const pad = Math.min(p.of.r, 0.35);
    a.set(p.c.x, Math.max(p.c.y, p.floor + 0.45), p.c.z); b.set(dx, 0, dz);
    const hit = this.host.physics.raycast(a, b, far + pad, GROUP.static);
    return hit ? { free: Math.max(0, hit.dist - pad), nx: hit.normal.x, nz: hit.normal.z } : null;
  }

  private shove(p: Piece, H: Hull) {
    const ox = p.c.x - H.x, oz = p.c.z - H.z, r = p.of.r;
    if (Math.abs(ox) > H.hl + 2 || Math.abs(oz) > H.hl + 2 || Math.abs(p.floor - H.y) > 1.5) return;
    const rx = -H.fz, rz = H.fx, along = ox * H.fx + oz * H.fz, across = ox * rx + oz * rz;
    const inA = H.hl + r - Math.abs(along), inC = H.hw + r - Math.abs(across);
    if (inA <= 0 || inC <= 0) return;
    const sa = along < 0 ? -1 : 1, sc = across < 0 ? -1 : 1;
    const ways: [number, number, number, boolean][] = [[rx * sc, rz * sc, inC, false], [H.fx * sa, H.fz * sa, inA, true]];
    if (inA < inC * 0.4) ways.reverse();
    ways.push([-rx * sc, -rz * sc, 2 * (H.hw + r) - inC, false]);
    for (const [nx, nz, deep, end] of ways) {
      if (this.room(p, nx, nz, deep)) continue;
      const go = Math.min(deep, 0.5);
      p.c.x += nx * go; p.c.z += nz * go;
      const lack = Math.max(0, H.vx * nx + H.vz * nz) * 1.05 + (H.speed > 0.4 ? 0.8 + H.speed * 0.1 : 0.3) - (p.vel.x * nx + p.vel.z * nz);
      if (lack > 0) {
        p.vel.x += nx * lack; p.vel.z += nz * lack;
        if (end) { const slip = Math.min(6, 1 + H.speed * 0.6) - (p.vel.x * rx + p.vel.z * rz) * sc; if (slip > 0) { p.vel.x += rx * sc * slip; p.vel.z += rz * sc * slip; } }
      }
      p.still = false;
      return;
    }
  }

  private move(p: Piece, dt: number) {
    const { c, vel, spin, of } = p;
    vel.y -= 9.8 * dt;
    const sp = Math.hypot(vel.x, vel.z);
    if (sp > 1e-3) {
      const dx = vel.x / sp, dz = vel.z / sp, wall = this.room(p, dx, dz, sp * dt);
      if (wall) {
        c.x += dx * wall.free; c.z += dz * wall.free;
        const n = Math.hypot(wall.nx, wall.nz) || 1, nx = wall.nx / n, nz = wall.nz / n, into = vel.x * nx + vel.z * nz;
        if (into < 0) { vel.x -= 1.25 * into * nx; vel.z -= 1.25 * into * nz; } else { vel.x *= -0.25; vel.z *= -0.25; }
      } else { c.x += vel.x * dt; c.z += vel.z * dt; }
    }
    c.y += vel.y * dt;
    const w = spin.length();
    if (w > 1e-3) p.q.premultiply(dq.setFromAxisAngle(a.copy(spin).divideScalar(w), w * dt)).normalize();
    const gy = this.host.groundY(c.x, c.z, p.floor + 0.6) + p.rise;
    if (Math.abs(gy - p.floor) < 0.8) p.floor = gy;
    const low = p.floor + this.half(p);
    if (c.y <= low + 0.01) {
      c.y = low;
      if (vel.y < 0) vel.y = vel.y < -2.5 ? -vel.y * 0.2 : 0;
      const now = Math.hypot(vel.x, vel.z), keep = now > 0 ? Math.max(0, now - of.give.drag * dt) / now : 0;
      vel.x *= keep; vel.z *= keep;
      if (now * keep < 3) {
        spin.multiplyScalar(Math.max(0, 1 - 8 * dt));
        let best = UP, top = -2;
        if (of.give.tips) for (const s of SIDES) { const y = a.copy(s).applyQuaternion(p.q).y; if (y > top) { top = y; best = s; } }
        goal.setFromUnitVectors(a.copy(best).applyQuaternion(p.q), UP).multiply(p.q);
        p.q.slerp(goal, Math.min(1, 9 * dt));
        if (now * keep < 0.05 && p.q.angleTo(goal) < 0.02) { p.q.copy(goal); vel.set(0, 0, 0); spin.set(0, 0, 0); p.still = true; }
        c.y = p.floor + this.half(p);
      } else spin.multiplyScalar(1 - 2 * dt);
    }
    this.pose(p);
  }

  private pose(p: Piece) {
    p.look.view.quaternion.copy(p.q);
    p.look.view.position.copy(p.off).applyQuaternion(p.q).add(p.c);
  }
}

const made = new WeakMap<object, Knocks>();
export function knocksOf(ctx: Ctx, of: { lend(): Batches }) {
  let k = made.get(of);
  if (!k) made.set(of, (k = new Knocks(knockHost(ctx), of.lend())));
  return k;
}
