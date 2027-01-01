import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { SEATS } from '../anims.ts';
import type { Character } from '../api.ts';
import { depth, restore, type Seated } from '../cabinfit/fit.ts';
import type { CabinCarrier, CabinHold, CabinSpace, DepthGrid } from '../cabinfit/types.ts';
import type { Animator } from '../motion.ts';
import { CHEST, HEAD, NECK, SPINE, clav, foot, hand, thigh, upper, type Rig } from '../rig.ts';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const FORE = 0.36, AFT = 0.07, ASIDE = 0.2;
const SWAY_FORE = 0.28, SWAY_AFT = 0.6, SWAY_ASIDE = 0.45;
const W = 14, BACK = 7, ZETA = 0.5, KICK = W / 0.52;

interface Blow { id: number; x: number; z: number; k: number; at: number }
const blows = new WeakMap<object, Blow>();
let count = 0, clock = () => 0;

type Ridden = Vehicle & { rider?: Character | null };

export function feelCrashes(ctx: Pick<Ctx, 'events' | 'time'>) {
  clock = () => ctx.time;
  const tell = (v: Ridden | undefined, x: number, z: number, k: number, call: boolean) => {
    if (!v?.cabin || v.kind === 'bike' || v.kind === 'scooter') return;
    const p = v.position, dx = x - p.x, dz = z - p.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    let lx = (dx * c - dz * s) / Math.max(0.5, v.size.x / 2), lz = (dx * s + dz * c) / Math.max(0.5, v.size.z / 2);
    const n = Math.hypot(lx, lz);
    if (n < 0.2 || !Number.isFinite(n)) { lx = 0; lz = -1; } else { lx /= n; lz /= n; }
    const wx = lx * c + lz * s, wz = -lx * s + lz * c;
    const was = blows.get(v);
    if (was && ctx.time - was.at < 0.3 && was.k >= k) return;
    blows.set(v, { id: ++count, x: wx, z: wz, k, at: ctx.time });
    if (call) v.rider?.impact?.({ x: p.x + wx * 5, y: p.y + 1, z: p.z + wz * 5 }, k);
  };
  ctx.events.on('vehicle:crash', (e) => {
    const k = clamp(0.2 + (e.force - 2.5) / 16);
    tell(e.vehicle, e.x, e.z, k, true); tell(e.other, e.x, e.z, k, true);
  });
  ctx.events.on('vehicle:land', (e) => {
    if (e.force > 4 && e.vehicle) tell(e.vehicle, e.vehicle.position.x, e.vehicle.position.z, 0.15 + 0.3 * ease(4, 14, e.force), false);
  });
}

const q = new Quaternion(), axis = new Vector3(), M = new Matrix4(), d = new Vector3(), pt = new Vector3();
const wrists = [new Vector3(), new Vector3()], grips = [new Quaternion(), new Quaternion()];
const ankles = [new Vector3(), new Vector3()], soles = [new Quaternion(), new Quaternion()];
const crown = (r: Rig) => r.carry(HEAD, 0, r.rest[HEAD].y + 0.18, r.rest[HEAD].z - 0.02, pt).y;

function tip(r: Rig, b: number, fore: number, aside: number) {
  const a = Math.hypot(fore, aside);
  r.fk1(b);
  if (a < 1e-6) return;
  r.setWorld(b, q.setFromAxisAngle(axis.set(-fore / a, 0, -aside / a), a).multiply(r.world[b]));
}

function lean(r: Rig, fore: number, aside: number, nod: number, roll: number, duck = 0) {
  const F = fore * (fore > 0 ? FORE : AFT), A = aside * ASIDE;
  const N = nod * (nod > 0 ? FORE : AFT * 2), L = roll * ASIDE, top = crown(r);
  tip(r, SPINE, F * 0.45, A * 0.5);
  tip(r, CHEST, F * 0.55, A * 0.5);
  tip(r, NECK, N * (nod > 0 ? 0.75 : 0.4), L * 0.35);
  tip(r, HEAD, N * 0.3, L * 0.25);
  const sink = clamp(crown(r) - top, 0, 0.07) + duck * Math.max(0, fore);
  if (sink > 1e-4) {
    for (let s = 0; s < 2; s++) { ankles[s].copy(r.at[foot(s)]); soles[s].copy(r.world[foot(s)]); }
    r.root.y -= sink; r.fk();
    for (let s = 0; s < 2; s++) { r.reach(thigh(s), ankles[s], 0); r.turnTo(foot(s), soles[s]); }
  } else r.fk(clav(0));
}

const PROBES: [number, number, number, number][] = [
  [HEAD, 0, 0.2, -0.02], [HEAD, 0, 0.16, -0.11], [HEAD, 0, 0.16, 0.08], [HEAD, -0.1, 0.1, -0.02], [HEAD, 0.1, 0.1, -0.02], [HEAD, 0, 0.04, -0.14],
  [upper(0), -0.08, 0.03, 0], [upper(1), 0.08, 0.03, 0],
  [HEAD, -0.11, 0.19, -0.02], [HEAD, 0.11, 0.19, -0.02], [HEAD, 0, 0.25, -0.02],
];
const HAIR = 8;
const rest = new Float32Array(PROBES.length * 5), now = new Float32Array(5);
const room = (g: DepthGrid, u: number, v: number, x: number, dir: number) => Math.min(1, dir * (depth(g, u, v) - x));

function clear(r: Rig, i: number, c: CabinSpace, k: number, out: Float32Array, o: number) {
  const [b, x, y, z] = PROBES[i], j = r.rest[b];
  r.carry(b, j.x + x, j.y + y, j.z + z, pt); pt.y -= SEATS.drive; pt.multiplyScalar(k);
  out[o] = c.open ? 1 : room(c.top, pt.x, pt.z, pt.y, 1);
  out[o + 1] = room(c.left, pt.z, pt.y, pt.x, -1);
  out[o + 2] = room(c.right, pt.z, pt.y, pt.x, 1);
  out[o + 3] = room(c.front, pt.x, pt.y, pt.z, -1);
  out[o + 4] = room(c.back, pt.x, pt.y, pt.z, 1);
}

type Room = [number, number, number, number, number];
const rooms = new WeakMap<Seated, Room>();
const WAYS = [[1, 0], [-1, 0], [0, -1], [0, 1]];

function roomFor(r: Rig, f: Seated, space: CabinSpace): Room {
  let got = rooms.get(f);
  if (got) return got;
  const c = f.tight && space.spare ? space.spare : space;
  restore(r, f);
  for (let i = 0; i < PROBES.length; i++) clear(r, i, c, f.k, rest, i * 5);
  const fits = (fore: number, aside: number, duck = 0) => {
    restore(r, f); lean(r, fore, aside, fore, aside, duck);
    for (let i = 0; i < PROBES.length; i++) {
      clear(r, i, c, f.k, now, 0);
      const hair = i >= HAIR;
      for (let n = 0; n < (hair ? 3 : 5); n++) {
        const was = rest[i * 5 + n];
        if (now[n] < Math.min(0, was) - (hair ? 0.035 : n === 4 ? 0.04 : 0.005)) return false;
      }
    }
    return true;
  };
  const most = (fore: number, aside: number, duck = 0) => {
    if (fits(fore, aside, duck)) return 1;
    let lo = 0, hi = 1;
    for (let n = 0; n < 4; n++) { const m = (lo + hi) / 2; if (fits(fore * m, aside * m, duck)) lo = m; else hi = m; }
    return lo;
  };
  got = [...WAYS.map(([fore, aside]) => most(fore, aside)), 0] as Room;
  for (const duck of [0.05, 0.1]) {
    if (got[0] >= 0.6) break;
    const m = most(1, 0, duck);
    if (m > got[0] + 0.1) { got[0] = m; got[4] = duck; }
  }
  rooms.set(f, got);
  return got;
}

export class Jolt {
  private x = 0; private z = 0; private vx = 0; private vz = 0;
  private hx = 0; private hz = 0;
  private sx = 0; private sz = 0;
  private seen = count; private age = 0;
  private of: Seated | null = null;
  private room: Room = [1, 1, 1, 1, 0];
  moving = false;

  reset() { this.x = this.z = this.vx = this.vz = this.hx = this.hz = this.sx = this.sz = 0; this.seen = count; this.moving = false; }

  private throw(x: number, z: number, k: number) {
    this.age = 0; this.vx = x * k * KICK; this.vz = z * k * KICK;
  }

  update(a: Animator, body: Object3D, h: CabinHold, f: Seated, dt: number, spare: () => Rig) {
    const car: CabinCarrier | undefined = h.carrier, ctl = a.ctl, own = ctl?.blow;
    const blow = car ? blows.get(car) : undefined, fresh = !!blow && blow.id > this.seen;
    if (dt > 0.5) this.reset();
    else if (fresh || own) {
      M.copy(h.toBody).premultiply(body.matrixWorld).invert();
      if (fresh) {
        this.seen = blow!.id;
        if (clock() - blow!.at < 0.5) { d.set(blow!.x, 0, blow!.z).transformDirection(M); this.throw(d.x, -d.z, blow!.k); }
      } else {
        d.set(own!.x, body.matrixWorld.elements[13], own!.z).applyMatrix4(M);
        const n = Math.hypot(d.x, d.z);
        if (n < 0.05) this.throw(0, 1, own!.k); else this.throw(d.x / n, -d.z / n, own!.k);
      }
    }
    if (own) ctl!.blow = null;

    const H = car?.handling;
    let tx = 0, tz = 0;
    if (H && !H.airborne && (Math.abs(H.accel) > 3 || Math.abs(H.lateral) > 3)) {
      const push = -Math.sign(H.accel) * ease(3, 11, Math.abs(H.accel)), out = Math.sign(H.lateral) * ease(3, 12, Math.abs(H.lateral));
      const e = car!.object.matrixWorld.elements;
      M.copy(h.toBody).premultiply(body.matrixWorld).invert();
      d.set(e[0] * out - e[8] * push, 0, e[2] * out - e[10] * push).transformDirection(M).multiplyScalar(Math.min(1, Math.hypot(out, push)));
      tx = d.x * SWAY_ASIDE; tz = -d.z * (d.z < 0 ? SWAY_FORE : SWAY_AFT);
    }
    if (!this.moving && !tx && !tz && !this.vx && !this.vz) return;
    if (this.of !== f && h.space) { this.of = f; this.room = roomFor(spare(), f, h.space); }

    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const s = Math.min(left, 1 / 120);
      this.age += s;
      const w = this.age < 0.1 ? W : BACK;
      this.vx += (-w * w * this.x - 2 * ZETA * w * this.vx) * s; this.x += this.vx * s;
      this.vz += (-w * w * this.z - 2 * ZETA * w * this.vz) * s; this.z += this.vz * s;
      const lag = 1 - Math.exp(-s * 22), soft = 1 - Math.exp(-s * 6);
      this.sx += (tx - this.sx) * soft; this.sz += (tz - this.sz) * soft;
      this.hx += (this.x + this.sx - this.hx) * lag; this.hz += (this.z + this.sz - this.hz) * lag;
    }
    const most = Math.max(Math.abs(this.x), Math.abs(this.z), Math.abs(this.hx), Math.abs(this.hz), Math.abs(this.sx), Math.abs(this.sz), Math.abs(this.vx) / BACK, Math.abs(this.vz) / BACK);
    if (!tx && !tz && most < 0.01) { this.reset(); return; }
    this.moving = true;
  }

  private fore(v: number) { return clamp(v, -1, 1) * this.room[v > 0 ? 0 : 1]; }
  private aside(v: number) { return clamp(v, -1, 1) * this.room[v < 0 ? 2 : 3]; }

  apply(r: Rig) {
    for (let s = 0; s < 2; s++) { wrists[s].copy(r.at[hand(s)]); grips[s].copy(r.world[hand(s)]); }
    lean(r, this.fore(this.z + this.sz), this.aside(this.x + this.sx), this.fore(this.hz), this.aside(this.hx), this.room[4]);
    for (let s = 0; s < 2; s++) { r.reach(upper(s), wrists[s], 0); r.turnTo(hand(s), grips[s]); }
  }
}
