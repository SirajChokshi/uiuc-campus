import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { mountPose } from '../../vehicles/entry-hands/mount.ts';
import { duckUnder } from '../animcarin/duck.ts';
import { reflectOut } from '../../player/entry-turnback/stepout.ts';
import { Jolt } from '../animseat/jolt.ts';
import { SEATS, type Baked } from '../anims.ts';
import type { Model } from '../authored.ts';
import { carrySeat } from '../animcarinb/across.ts';
import type { Body } from '../body.ts';
import { seatShare } from '../../vehicles/entry-cover/underseat.ts';
import { idleArmsOf } from '../entry-cover/arms.ts';
import { fitCar, tickCar } from '../climb/carin/fit.ts';
import { seat } from '../climb/player/thrift.ts';
import type { Look } from '../looks.ts';
import type { MeshData } from '../mesh.ts';
import type { Animator } from '../motion.ts';
import { NB, Rig, mixRow } from '../rig.ts';
import { varietyOf, type Ahead } from './ahead.ts';
import { Seating } from './bodies.ts';
import { mannerFor, reflect, restore, steerHands, turnHead, type Seated } from './fit.ts';
import type { CabinHold, CabinSpace, SeatFinder } from './types.ts';

const W = NB * 8, SEAT = SEATS.drive;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const inCabin = (c: Baked | null) => !!c && (c.clip.name === 'drive' || !!c.clip.door);

export class Cabins {
  find: SeatFinder | null = null;
  private seating: Seating | null = null;
  private body: Body; private mesh: () => MeshData;
  private rigs: Rig[] = [];
  private weights = new WeakMap<Baked, Float32Array>();
  private since = 0; private spent = 0;

  ahead: Ahead | null = null;
  lent = false;

  constructor(body: Body, mesh: () => MeshData) { this.body = body; this.mesh = mesh; }
  get seats() { return (this.seating ??= new Seating(this.body, this.mesh)); }
  rig(i: number) { return (this.rigs[i] ??= new Rig(this.body.meta.joints)); }

  solve(c: CabinSpace, model: Model | null, look: Look, scale: number, manner: number, urgent: boolean, kept = false) {
    this.lent = false;
    if (this.unfit.has(c)) return null;
    if (model?.summons?.waiting) return null;
    try { return this.fitted(c, model, look, scale, manner, urgent, kept); } catch (e) {
      console.warn('characters: cannot fit this seat', e); this.unfit.add(c);
      return null;
    }
  }
  private unfit = new WeakSet<CabinSpace>();
  broken(c: CabinSpace) { return this.unfit.has(c); }
  private fitted(c: CabinSpace, model: Model | null, look: Look, scale: number, manner: number, urgent: boolean, kept: boolean) {
    if (this.ahead && !this.ahead.lost) {
      const got = this.ahead.get(c, { model, look, scale }, !kept, urgent, manner);
      if (!this.ahead.lost) { this.lent = !!got && !got.final; return got?.fit ?? null; }
    }
    const now = performance.now(), S = this.seats;
    if (now - this.since > 12) { this.since = now; this.spent = 0; }
    const f = S.fit(c, S.figure(model, look), scale, manner, !urgent && this.spent > 3);
    this.spent += performance.now() - now;
    return f;
  }

  weight(c: Baked, row: number, poses: Float32Array) {
    if (c.clip.name === 'drive') return 1;
    if (!c.clip.door) return 0;
    let w = this.weights.get(c);
    if (!w) {
      const n = c.frames, r = this.rig(0), H = r.rest[0], x = (f: number) => hips.copy(H).applyQuaternion(qa.fromArray(poses, (c.start + f) * W)).x + poses[(c.start + f) * W + 4];
      const inward = Math.abs(x(n)) < Math.abs(x(0)), home = x(inward ? n : 0), far = Math.abs(x(inward ? 0 : n) - home) || 0.9;
      this.weights.set(c, (w = new Float32Array(n + 1)));
      let most = 0;
      for (let i = 0; i <= n; i++) {
        const f = inward ? i : n - i, u = i / n;
        w[f] = most = Math.max(most, ease(0.65, 0.97, 1 - Math.abs(x(f) - home) / far) * ease(0.4, inward ? 0.72 : 0.85, u), inward ? ease(0.55, 0.76, u) : ease(0.7, 0.93, u));
      }
    }
    const f = clamp(row - c.start, 0, c.frames), i = Math.min(Math.floor(f), c.frames - 1);
    return w[i] + (w[i + 1] - w[i]) * (f - i);
  }
}

const qa = new Quaternion(), turn = new Quaternion(), rot = new Quaternion(), at = new Vector3(), sc = new Vector3(), pos = new Vector3(), aim = new Vector3(), v = new Vector3(), hips = new Vector3(), UP = new Vector3(0, 1, 0);
const M = new Matrix4(), mixed = new Float32Array(W * 2);

interface Person { anim: Animator; model: Model | null; look: Look }

export class Occupant {
  private C: Cabins;
  private hold: CabinHold | null = null;
  private fit: Seated | null = null;
  private old: Seated | null = null;
  private blend = 1;
  private lent = false;
  private space: CabinSpace | null = null;
  private who: Person | null = null;
  private levels = 0;
  private mirror = false;
  private variety = 0;
  private glance = 0; private steer = 0;
  private jolt = new Jolt();
  w = 0;

  constructor(C: Cabins) { this.C = C; }

  get active() { return !!this.hold; }
  get fitted() { const h = this.hold; return !!h && (!h.space || !this.C.broken(h.space)); }
  static concerns(a: Animator) { return inCabin(a.cur) || inCabin(a.leaving); }
  get full() { return this.w >= 0.999 && !!this.fit; }
  get own() { return this.full || (this.mirror && !!this.fit); }

  private forget() { this.hold = null; this.fit = this.old = null; this.space = null; this.who = null; this.w = 0; this.jolt.reset(); }

  update(p: Person, body: Object3D, poses: Float32Array, dt: number, urgent: boolean): boolean {
    const shown = this.follow(p, body, poses, dt, urgent);
    if (p.model?.role === 'player') seat(body, p.model, p.anim, this.full && !!this.space && !this.space.open);
    return shown;
  }

  private follow(p: Person, body: Object3D, poses: Float32Array, dt: number, urgent: boolean): boolean {
    const a = p.anim, from = a.leaving;
    if (!inCabin(a.cur) && !inCabin(from)) { if (this.hold || this.fit) this.forget(); return true; }
    let w = this.C.weight(a.cur, a.rowB, poses);
    if (from) {
      const was = this.C.weight(from, a.rowA, poses);
      const through = (from.clip.door && a.cur.clip.name === 'drive' && was > 0.5) || (a.cur.clip.door && from.clip.name === 'drive');
      if (!through) w += (was - w) * (1 - a.mix);
    }
    const h = this.C.find ? this.C.find(body, this.hold) : null;
    if (!h) { if (this.hold || this.fit) this.forget(); return true; }
    if (!this.hold) {
      const o = body.parent?.name === 'body_rear' ? body.parent.parent : body.parent;
      this.variety = varietyOf(o); this.glance = this.steer = 0;
    }
    carrySeat(body, h); this.hold = h; this.mirror = !!h.mirror && !!(a.cur.clip.door || from?.clip.door);
    this.w = w;
    if (h.wait) { this.fit = null; return w < 0.05; }
    if (!h.space) { this.fit = null; return false; }

    const c = h.space, levels = p.model?.lods.size ?? 0;
    if (!this.fit || this.lent || c !== this.space || p !== this.who || levels !== this.levels) {
      const same = !!this.fit && p === this.who;
      const next = this.C.solve(c, p.model, p.look, a.scale, mannerFor(c.index, this.variety), urgent || !!a.cur.clip.door, same);
      if (!next) { if (!same) { this.fit = null; this.lent = false; return w < 0.05 || this.C.broken(c); } } else {
        this.lent = this.C.lent;
        this.old = same && next !== this.fit && w > 0.5 ? this.fit : null; this.blend = this.old ? 0 : 1;
        this.fit = next; this.space = c; this.who = p; this.levels = levels;
      }
    }
    this.w = seatShare(body, w);
    if (this.old && (this.blend = Math.min(1, this.blend + dt / 0.6)) >= 1) this.old = null;
    const f = this.fit!, step = 1 - Math.exp(-dt * 3);
    let want = 0;
    const target = f.glance && a.ctl?.look ? a.ctl.target() : null;
    if (target) {
      M.copy(h.toBody).premultiply(body.matrixWorld).invert();
      aim.set(target.x, target.y, target.z).applyMatrix4(M);
      want = clamp(Math.atan2(-aim.x, -aim.z), -f.glance, f.glance);
    } else if (f.glance) {
      const t = a.time + a.whim * 40, swing = Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1.3);
      want = f.wheel ? f.glance * clamp(h.steer * 2.5, -0.8, 0.8) + f.glance * 0.2 * swing : f.glance * clamp(swing * 1.8, -1, 1);
      want = clamp(want, -f.glance, f.glance);
    }
    this.glance = clamp(this.glance + (want - this.glance) * step, -f.glance, f.glance); tickCar(a, dt);
    if (h.helm && f.wheel) { h.helm.range = f.wheel.range; this.steer = h.helm.turned; }
    else if (f.wheel?.range) this.steer += (clamp(h.steer * 2, -f.wheel.range, f.wheel.range) - this.steer) * (1 - Math.exp(-dt * 10));
    if (this.w >= 0.999) this.jolt.update(a, body, h, f, dt, () => this.C.rig(4));
    return true;
  }

  write(a: Animator, poses: Float32Array, out: Float32Array, row: number, live: Rig | null, yaw: number, near: boolean): boolean {
    if (near && mountPose(a, poses, out, row, this.hold, this.fit, this.C.rig(0))) return true;
    if (near && this.fit && fitCar(a, poses, out, row, live, yaw, this.hold, this.fit, this.C.rig(0))) return true;
    const f = this.fit, h = this.hold;
    if (!f || !h || (this.w <= 0.001 && !this.mirror && (!near || this.space?.open))) return false;
    M.copy(h.toBody).decompose(pos, rot, sc);

    const s0 = a.scale > 0 ? a.scale : a.size || 1, y0 = a.pivot * (1 - s0), s1 = f.k * sc.y, k = this.w >= 0.999 ? 1 : this.w;
    const size = s0 + (s1 - s0) * k, lift = y0 * (1 - k), o = row * W;
    const moves = near && (this.jolt.moving || Math.abs(this.glance) > 0.004 || (!!f.wheel?.range && Math.abs(this.steer) > 0.004));
    a.size = size; a.pivot = Math.abs(1 - size) > 1e-5 ? lift / (1 - size) : 0;
    if (k < 1 || moves || this.old) {
      const r = restore(this.C.rig(0), f);
      if (this.old) {
        const b = restore(this.C.rig(1), this.old);
        b.root.add(b.rest[0]); b.root.y -= SEAT; b.root.multiplyScalar(this.old.k / f.k); b.root.y += SEAT; b.root.sub(b.rest[0]);
        r.blend(b, 1 - ease(0, 1, this.blend)).fk();
      }
      if (moves && Math.abs(this.glance) > 0.004) turnHead(r, this.glance);
      if (moves && f.wheel?.range && Math.abs(this.steer) > 0.004) steerHands(r, f, clamp(this.steer, -f.wheel.range, f.wheel.range));
      if (moves && this.jolt.moving) this.jolt.apply(r);
      carry(r, rot, s1 / size, SEAT, at.set(pos.x, pos.y - lift, pos.z).divideScalar(size));
      if (k < 1) {
        const b = this.C.rig(2), src = this.mirror ? this.C.rig(3) : b;
        if (live) src.copy(live); else { mixRow(poses, a.rowA, a.rowB, a.mix, mixed, 0); src.read(mixed, 0); }
        if (this.mirror && (live || !reflectOut(a, poses, src, b))) reflect(src, b);
        if (near) idleArmsOf(a, b, h, this.mirror);
        carry(b, turn.setFromAxisAngle(UP, this.mirror ? -yaw : yaw), s0 / size, 0, at.set(0, (y0 - lift) / size, 0));
        b.blend(r, k).fk();
        if (this.space) duckUnder(b, this.space, rot, at.set(pos.x, pos.y - lift, pos.z).divideScalar(size), size, k);
        b.write(out, o);
      } else r.fk().write(out, o);
      return true;
    }
    at.set(pos.x, pos.y - lift, pos.z).divideScalar(size);
    for (let i = 0; i < W; i += 8) {
      qa.fromArray(f.row, i).premultiply(rot).toArray(out, o + i);
      v.set(f.row[i + 4], f.row[i + 5] - SEAT, f.row[i + 6]).applyQuaternion(rot).add(at).toArray(out, o + i + 4);
      out[o + i + 7] = 1;
    }
    return true;
  }
}

function carry(r: Rig, turn: Quaternion, scale: number, drop: number, shift: Vector3) {
  r.root.add(r.rest[0]); r.root.y -= drop; r.root.multiplyScalar(scale).applyQuaternion(turn).add(shift).sub(r.rest[0]);
  r.local[0].premultiply(turn);
}
