import * as THREE from 'three/webgpu';
import { wrapAngle } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { jacking } from '../../vehicles/carin/state.ts';
import { cabSeat, cabSeated, tallCab, type Boarder } from '../../vehicles/entry-jackfeel/cab.ts';
import { ascent, ascentAt, pairAt, truckStepsAt, type Pair } from '../../vehicles/entry-jackfeel/staged.ts';
import type { PlayerService } from '../api.ts';
import { clamp, damp, ease, lerp, ramp } from '../camrig/math.ts';

export type Room = (from: V3, dir: V3, dist: number, v: Vehicle) => number;

export interface CabFrame { dt: number; v: Vehicle | null; driving: boolean; cut: boolean; gliding: boolean; look: number; taken: boolean; focused?: boolean }

const GAP = 0.7;
const SQUARE = 5;
const SAMPLES = 14;
const IN = [0.75, 0.55, 0.95, 0.4, 1.1], OUT = [1.0, 0.85, 1.15, 0.65];
const PAIR = [0.5, 0.65, 0.35, 0.8, 0.95];
const LEAST = 2.6;
const LEAVE_IN = 0.72, LEAVE_OUT = 0.12;
const STEPPED_IN = 0.88, STEPPED_OUT = 0.2;
const PATIENCE = 6, PATIENCE_PAIR = 9;
const OVERRIDE = 0.1;
const FOV = 55;
const SETTLE = 0.45;

const staged = (v: Vehicle) => { const j = jacking(); return j && (j.v as Vehicle) === v && j.plan.style !== 'scramble' ? j : null; };

const outline = (x: number, z: number) => Math.pow(Math.abs(x) ** SQUARE + Math.abs(z) ** SQUARE, 1 / SQUARE);

interface Pose { at: THREE.Vector3; yaw: number; pitch: number; fov: number }
const pose = (): Pose => ({ at: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60 });
const copy = (a: Pose, b: Pose) => { a.at.copy(b.at); a.yaw = b.yaw; a.pitch = b.pitch; a.fov = b.fov; return a; };

interface Leg { t: number; time: number;   turn: number; a0: number;   wide: number; lift: number;   spin: number; from: Pose }
const leg = (): Leg => ({ t: 0, time: 1, turn: 0, a0: 0, wide: 0, lift: 0, spin: 0, from: pose() });

export class CabCam {
  private ctx: Ctx;
  private room: Room;
  due: { v: Vehicle; entering: boolean; at: number } | null = null;
  private v: Vehicle | null = null;
  private entering = true;
  private side = -1;
  private age = 0;
  private looked = 0;
  private hw = 1;
  private hl = 1;
  private hurry = 1;
  private into = leg();
  private home = leg();
  private leaving = false;
  private pair: Pair | null = null;
  private shot = pose();
  private live = pose();
  private mid = pose();
  private aim = new THREE.Vector3();
  private follow = new THREE.Vector3();
  private p = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private d = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private end = new THREE.Quaternion();

  constructor(ctx: Ctx, room: Room) {
    this.ctx = ctx; this.room = room;
    ctx.events?.on?.('player:board', (e) => {
      if (e.done) { if (this.due?.v === e.vehicle) this.due = null; return; }
      this.due = tallCab(e.vehicle) ? { v: e.vehicle, entering: e.entering, at: ctx.time } : null;
    });
  }

  get on() { return !!this.v; }

  heading(yaw: number, at: V3) {
    const due = this.due, v = due?.v;
    if (!due || !v || due.entering || v.articulated || v.trailer) return yaw;
    const side = Math.sign(this.me?.climbSide || 0), off = wrapAngle(yaw - v.yaw);
    if (!side || Math.abs(off) > 0.6 || off * side >= SETTLE) return yaw;
    const to = wrapAngle(v.yaw + side * SETTLE), o = { x: at.x, y: at.y + 1.5, z: at.z };
    return this.room(o, { x: Math.sin(to), y: 0.1, z: Math.cos(to) }, 3.5, v) < 3 ? yaw : to;
  }

  private get me() { return this.ctx.services.player as (PlayerService & Boarder) | undefined; }

  private local(p: V3, out: THREE.Vector3) {
    const v = this.v!, c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = p.x - v.position.x, dz = p.z - v.position.z;
    return out.set(dx * c - dz * s, p.y - v.position.y, dx * s + dz * c);
  }
  private world(p: V3, out: THREE.Vector3) {
    const v = this.v!, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    return out.set(v.position.x + p.x * c + p.z * s, v.position.y + p.y, v.position.z - p.x * s + p.z * c);
  }
  private read(cam: THREE.PerspectiveCamera, fov: number, out: Pose) {
    this.local(cam.position, out.at);
    this.euler.setFromQuaternion(cam.quaternion, 'YXZ');
    out.yaw = this.euler.y - this.v!.yaw; out.pitch = this.euler.x; out.fov = fov;
    return out;
  }
  private clear(p: V3, q: V3) {
    const from = this.world(p, this.a), d = this.world(q, this.d).sub(from), l = d.length();
    return l < 1e-3 ? 0 : this.room(from, d.divideScalar(l), l, this.v!);
  }
  private screened(q: V3) {
    const P = this.ctx.physics;
    if (!P?.raycast) return false;
    const from = this.world(this.aim, this.a), d = this.world(q, this.d).sub(from), l = d.length();
    if (l < 0.5) return false;
    d.divideScalar(l);
    const o = { x: from.x, y: from.y, z: from.z };
    for (const k of [-0.35, 0, 0.35]) {
      o.x = from.x - d.z * k; o.z = from.z + d.x * k;
      if (P.raycast(o, d, l, GROUP.static)) return true;
    }
    return false;
  }
  private inside(p: V3, m: number) {
    const s = this.v!.size;
    return p.y < s.y + m && Math.abs(p.x) < s.x / 2 + m && Math.abs(p.z) < s.z / 2 + m;
  }

  private along(L: Leg, to: V3, e: number, out: THREE.Vector3) {
    const f = L.from.at, y = lerp(f.y, to.y, e) + L.lift * Math.sin(Math.PI * e);
    if (!L.turn) return out.set(lerp(f.x, to.x, e), y, lerp(f.z, to.z, e));
    const x0 = f.x / this.hw, z0 = f.z / this.hl, x1 = to.x / this.hw, z1 = to.z / this.hl;
    const a = L.a0 + (L.turn + wrapAngle(Math.atan2(x1, z1) - L.a0 - L.turn)) * e;
    const plain = lerp(outline(x0, z0), outline(x1, z1), e);
    const r = Math.max(plain, lerp(plain, L.wide, ramp(0, 0.35, e) * ramp(1, 0.65, e)));
    const ux = Math.sin(a), uz = Math.cos(a), k = r / outline(ux, uz);
    return out.set(ux * k * this.hw, y, uz * k * this.hl);
  }

  private measure(L: Leg, to: V3) {
    const p = this.p.copy(L.from.at), q = this.b;
    const loose = this.inside(p, 0.15) || this.inside(to, 0.15);
    let len = 0;
    for (let i = 1; i <= SAMPLES; i++) {
      this.along(L, to, i / SAMPLES, q);
      if (this.inside(q, loose ? -0.1 : 0.15)) return Infinity;
      const l = p.distanceTo(q);
      if (l > 1e-3 && this.clear(p, q) < l - 1e-3) return Infinity;
      len += l; p.copy(q);
    }
    return len;
  }

  private plan(L: Leg, to: Pose, least: number, most: number) {
    const f = L.from.at, t = to.at;
    L.t = 0; L.turn = 0; L.lift = 0; L.wide = 1;
    L.a0 = Math.atan2(f.x / this.hw, f.z / this.hl);
    let len = this.measure(L, t);
    if (len === Infinity) {
      const short = wrapAngle(Math.atan2(t.x / this.hw, t.z / this.hl) - L.a0) || 1e-3, long = short - Math.sign(short) * 2 * Math.PI;
      const ways = Math.abs(short) > 2.6 && Math.sign(short) === this.side ? [long, short] : [short, long];
      search: for (const [wide, lift] of [[1, 0], [1.25, 0.6], [1, 2.5]]) for (const w of ways) {
        L.turn = w; L.wide = wide; L.lift = lift;
        if ((len = this.measure(L, t)) < Infinity) break search;
      }
      if (len === Infinity) return false;
    }
    const spin = wrapAngle(to.yaw - L.from.yaw);
    L.spin = L.turn ? L.turn + wrapAngle(spin - L.turn) : spin;
    L.time = clamp(0.55 + len * 0.05 + Math.abs(L.spin) * 0.2, least, most + Math.max(0, Math.abs(L.spin) - 1.5) * 0.2);
    return true;
  }

  private move(L: Leg, to: Pose, e: number, out: Pose) {
    this.along(L, to.at, e, out.at);
    out.yaw = L.from.yaw + L.spin * e + wrapAngle(to.yaw - L.from.yaw - L.spin) * e;
    out.pitch = lerp(L.from.pitch, to.pitch, e);
    out.fov = lerp(L.from.fov, to.fov, e);
    return out;
  }

  private toward(p: Pose, at: V3, k: number) {
    const dx = at.x - p.at.x, dz = at.z - p.at.z, w = k * ramp(1, 3, Math.hypot(dx, dz));
    if (w > 0) p.yaw += wrapAngle(Math.atan2(-dx, -dz) - p.yaw) * w;
  }

  private face(p: Pose, at: V3) {
    const dx = at.x - p.at.x, dy = at.y - p.at.y, dz = at.z - p.at.z;
    p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    return p;
  }

  private choose(v: Vehicle) {
    const seat = v.cabin?.seats[0]?.at ?? v.seat, hip = clamp(cabSeat(v), 0.8, 2.2), half = v.size.x / 2;
    const door = v.doors?.near?.(this.side * half, seat?.z ?? 0);
    const z = (door && !door.row ? door.center.z : seat?.z ?? -v.size.z / 4) + 0.25;
    this.aim.set(this.side * (half + 0.35), clamp(0.75 + hip * 0.55, 1.2, 1.9), z);
    let want = (this.entering ? 4.2 : 3.6) + hip * 0.9;
    const pair = this.pair;
    if (pair) {
      this.aim.x = this.side * Math.max(half + 0.35, lerp(half + 0.35, Math.abs(pair.away.x), 0.3));
      this.aim.z = lerp(pair.away.z, pair.wait.z, 0.4);
      this.aim.y -= 0.15;
      want += 0.2;
    }
    const now = Math.atan2(this.into.from.at.z - z, (this.into.from.at.x - this.aim.x) * this.side);
    const list = pair ? PAIR : !this.entering ? OUT : now < 0.2 ? [0.5, ...IN] : IN;
    let best = 0;
    for (const back of list) {
      const q = this.b.set(this.aim.x + this.side * Math.cos(back) * want, this.aim.y + (pair ? 0.5 : 0.35), this.aim.z + Math.sin(back) * want);
      const free = this.clear(this.aim, q), len = free < want ? free - 0.3 : want;
      if (len < LEAST) continue;
      q.lerpVectors(this.aim, q, len / want);
      const score = len - (this.screened(q) ? want * 0.6 : 0);
      if (score <= best && best) continue;
      best = score;
      this.shot.at.copy(q);
      if (score >= want * 0.85) break;
    }
    if (!best) return false;
    this.shot.fov = FOV + (pair ? 5 : 0) + (1 - this.shot.at.distanceTo(this.aim) / want) * 25;
    this.face(this.shot, this.aim);
    return true;
  }

  private begin(f: CabFrame, cam: THREE.PerspectiveCamera, from: V3, rot: THREE.Quaternion, fov: number) {
    const due = this.due, me = this.me;
    this.due = null; this.v = null;
    if (!due || !me || f.taken || this.ctx.time - due.at > 0.25) return false;
    const { v, entering } = due;
    if (entering ? f.v !== v || !f.driving : !!f.v) return false;
    if (f.focused && !staged(v)) return false;
    if (v.articulated || v.trailer || cabSeated(me, entering) === null) return false;
    this.v = v; this.entering = entering;
    this.hw = (v.size.x / 2 + GAP) * 1.1; this.hl = (v.size.z / 2 + GAP) * 1.1;
    const body = me.character?.object?.position ?? me.position;
    this.side = Math.sign(me.climbSide || 0) || Math.sign(body ? this.local(body, this.b).x : 0) || Math.sign(v.seat?.x || -1);
    this.local(from, this.into.from.at);
    this.euler.setFromQuaternion(rot, 'YXZ');
    this.into.from.yaw = this.euler.y - v.yaw; this.into.from.pitch = this.euler.x; this.into.from.fov = fov;
    this.read(cam, cam.fov, this.live);
    this.pair = entering ? pairAt(v) : null;
    if (!this.choose(v) || !this.plan(this.into, this.shot, entering ? 0.6 : 0.75, entering ? 1.1 : 1.0)) { this.v = null; return false; }
    copy(this.home.from, this.shot);
    if (!this.plan(this.home, this.live, 0.8, 1.5)) { this.v = null; return false; }
    this.follow.copy(this.aim);
    this.age = this.looked = 0; this.hurry = 1; this.leaving = false;
    return true;
  }

  frame(f: CabFrame, cam: THREE.PerspectiveCamera, fov: number, from: V3, rot: THREE.Quaternion, was: number) {
    let fresh = false;
    if (f.gliding) fresh = this.begin(f, cam, from, rot, was);
    else if (f.cut) this.v = null;
    const v = this.v;
    if (!v) return fov;
    if (this.entering ? f.v !== v : !!f.v) { this.v = null; return fov; }
    const dt = Math.max(0, f.dt), me = this.me!, I = this.into, H = this.home;
    this.age += dt; this.looked += f.look;
    this.read(cam, fov, this.live);

    const body = me.character?.object;
    if (this.entering && body?.visible && (me.climbAt ?? 0) < 0) {
      this.local(body.position, this.b); this.b.y = this.aim.y;
      this.b.lerp(this.aim, 0.35);
    } else this.b.copy(this.aim);
    this.follow.lerp(this.b, fresh ? 1 : damp(5, dt));
    this.face(this.shot, this.follow);

    const m = ascentAt(v), s = me.boarding ? truckStepsAt(v, me.character?.object) : null;
    const steps = s && s.entering === this.entering ? (s.entering ? s.u : 1 - s.u) : m && m.up === this.entering && me.boarding ? ascent(m, !!m.way) : null;
    const seated = steps ?? cabSeated(me, this.entering), j = this.entering ? staged(v) : null, jacked = !!j;
    const held = jacked && !this.pair;
    const gas = this.entering && Math.abs(this.ctx.input?.axis?.('back', 'forward') ?? 0) > 0.1 && (me.climbAt ?? 1) > 0.3;
    const urgent = this.looked > OVERRIDE || f.taken || (!!f.focused && !jacked) || Math.abs(v.speed) > (jacked ? 3.5 : 2.5) || !!me.dead;
    const up = s ? s.course.sit[0] + 0.04 : steps !== null ? STEPPED_IN : LEAVE_IN, down = s ? 1 - s.course.land - 0.04 : steps !== null ? STEPPED_OUT : LEAVE_OUT;
    const done = held ? j!.t > 1.1 && !(me.doors?.seq as { watched?: boolean } | null)?.watched : seated === null || (this.entering ? seated >= up : seated <= down);
    if (!this.leaving && (urgent || gas || this.age > (this.pair ? PATIENCE_PAIR : PATIENCE) || (done && (I.t > 0.7 || seated === null && !this.entering)))) {
      this.leaving = true;
      copy(H.from, this.move(I, this.shot, ease(I.t), this.mid));
      if (!this.plan(H, this.live, this.entering ? 0.9 : 0.6, this.entering ? 1.5 : 0.9)) { H.turn = 0; H.lift = 0; H.spin = wrapAngle(this.live.yaw - H.from.yaw); H.time = 0.8; }
    }
    if (urgent || gas) this.hurry = Math.min(1.5, this.hurry + dt * 2.5);

    I.t = Math.min(1, I.t + (dt * this.hurry) / I.time);
    const now = this.move(I, this.shot, ease(I.t), this.mid);
    let e = 0;
    if (this.leaving) {
      H.t = Math.min(1, H.t + (dt * this.hurry) / H.time);
      if (H.t >= 1) { this.v = null; return fov; }
      e = ease(H.t);
      copy(H.from, now);
      this.move(H, this.live, e, now);
      this.toward(now, this.entering ? this.d.set(0, v.size.y * 0.5, 0) : this.aim, Math.sin(Math.PI * e) * (H.turn ? 0.7 : 0.3));
    }
    this.end.copy(cam.quaternion);
    this.world(now.at, cam.position);
    cam.quaternion.setFromEuler(this.euler.set(now.pitch, now.yaw + v.yaw, 0, 'YXZ'));
    if (e > 0.7) cam.quaternion.slerp(this.end, ramp(0.7, 1, e));
    return now.fov;
  }
}
