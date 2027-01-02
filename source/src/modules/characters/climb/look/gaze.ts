import { Quaternion, Vector3 } from 'three/webgpu';
import { cuesOf } from '../../express/driver.ts';
import type { Locomotion } from '../../locoroot/locomotion.ts';
import type { Animator } from '../../motion.ts';
import { turnBy } from '../../motionfx/additive.ts';
import { WORLD, type V3 } from '../../motionfx/controls.ts';
import { clamp, damp, ease, mix, wrap } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, clav, sx, upper } from '../../rig.ts';
import { Mass, about, soft, tip, yaw as twist } from '../motion/spring.ts';
import { AROUND, Interest } from './interest.ts';
import { LOOK as T } from './tune.ts';

const UP = new Vector3(0, 1, 0), f = new Vector3(), ax = new Vector3(), q = new Quaternion(), q2 = new Quaternion();

const FREE = /^(idle\d?$|idle_(?!texting|loosen)|gait|sit$|sit_ground|hands_on_hips|turn_|start_walk|stop_walk)/;
const BUSY = /text|swim|carry/;
const ABOARD = /^(drive|ride|car_)/;
const STIFF = /^(swim|climb|punch|kick|guard|dodge)/;

const yawOf = (R: Rig, b: number) => { f.set(0, 0, -1).applyQuaternion(R.world[b]); return Math.atan2(-f.x, -f.z); };
const pitchOf = (R: Rig, b: number) => { f.set(0, 0, -1).applyQuaternion(R.world[b]); return Math.asin(clamp(f.y, -1, 1)); };
const shoulders = (R: Rig) => { const l = R.at[upper(0)], r = R.at[upper(1)]; return Math.atan2(-(r.z - l.z), r.x - l.x); };

function nod(R: Rig, b: number, by: number) {
  if (Math.abs(by) < 1e-5) return;
  f.set(0, 0, -1).applyQuaternion(R.world[b]);
  ax.crossVectors(f, UP);
  if (ax.lengthSq() < 1e-6) return;
  turnBy(R, b, q.setFromAxisAngle(ax.normalize(), by));
}

const beyond = (a: number, eyes: number) => a - eyes * Math.tanh(a / Math.max(eyes, 1e-3));

function swing(m: Mass, to: number, w: number, zeta: number, top: number, dt: number) {
  const was = m.x;
  m.step(to, w, zeta, dt);
  if (Math.abs(m.v) > top) { m.v = Math.sign(m.v) * top; m.x = was + m.v * dt; }
  return m.x;
}

class Late {
  goal = 0; private wait = 0; private last = 0;
  clear(g: number) { this.goal = this.last = g; this.wait = 0; }
  step(g: number, wait: number, dt: number) {
    if (Math.abs(g - this.last) > 0.3 && this.wait <= 0) this.wait = wait;
    this.last = g;
    if ((this.wait -= dt) <= 0) { this.wait = 0; this.goal = g; }
    return this.goal;
  }
}

export class Gaze {
  readonly mind: Interest;
  eyes: V3 | null = null;
  head = 0; trunk = 0;

  private hy = new Mass(); private hp = new Mass();
  private ty = new Mass(); private wy = new Mass(); private tp = new Mass();
  private ly = new Mass();
  private sway = new Mass(); private drag = new Mass();
  private lateH = new Late(); private lateT = new Late();
  private w = 0; private baseY = 0; private baseP = 0;
  private life = 0; private hard = 0; private face = NaN; private spin = 0; private side = 1; private locked = false; private leadOn = false;
  private leadAt = { x: 0, y: 0, z: 0 };
  private still = 1; private arms = 1; private body = 1;

  constructor(seed: number) { this.mind = new Interest(seed); }

  reset() {
    for (const m of [this.hy, this.hp, this.ty, this.wy, this.tp, this.ly, this.sway, this.drag]) m.clear();
    this.w = this.spin = this.head = this.trunk = 0; this.face = NaN; this.life = this.hard = 0; this.locked = this.leadOn = false; this.eyes = null;
    this.mind.reset();
  }

  takes(a: Animator) {
    const c = a.cur.clip;
    const yes = !c.door && !a.alighting && !ABOARD.test(c.name) && !AROUND.now?.aboard;
    if (!yes && !Number.isNaN(this.face)) this.reset();
    return yes;
  }

  apply(a: Animator, R: Rig, asked: V3 | null, can: number, dt: number, x: number, y: number, z: number, face: number, lag: number, loco: Locomotion | null, aloft: boolean) {
    dt = clamp(dt, 0, 0.1);
    const S = a.size, oy = y + a.pivot * (1 - S), name = a.cur.clip.name, C = cuesOf(a);
    const speed = a.moving ? a.speed : 0;
    const turned = Number.isNaN(this.face) ? 0 : wrap(face - this.face);
    this.face = face;
    if (dt > 0) this.spin += (clamp(turned / dt, -10, 10) - this.spin) * damp(10, dt);

    const I = a.ctl?.intent, steered = !!loco?.on && !loco.yielding && !!I && I.left > 0;
    const left = steered && I!.speed > 0 ? clamp(I!.turn - lag, -3.2, 3.2) : 0;
    const chop = steered ? 1 - 0.7 * loco!.carriage.gate.chop : 0;

    const free = FREE.test(name) && !BUSY.test(name) && !aloft && !a.layer && !a.clock && !C.fighting && !C.loose && !a.reverse && a.crossing < 0;
    this.mind.update(dt, x, y, z, face, speed, left, free && !asked);
    const t = asked ? (can > 0 ? asked : null) : this.mind.on ? this.mind.at : null;

    const h = R.at[HEAD], by = yawOf(R, HEAD), bp = pitchOf(R, HEAD);
    let gy = 0, gp = 0, lock = 0;
    if (t) {
      const cs = Math.cos(face), sn = Math.sin(face), dx = (t.x - x) / S, dz = (t.z - z) / S;
      const lx = dx * cs - dz * sn - h.x, lz = dx * sn + dz * cs - h.z, up = (t.y - oy) / S - h.y - 0.08;
      const dist = Math.hypot(lx, lz);
      if (dist > 0.05) {
        gy = Math.atan2(-lx, -lz); gp = Math.atan2(up, dist);
        if (this.locked && Math.abs(gy) > 2.3 && Math.sign(gy) !== this.side) gy = this.side * Math.PI;
        else if (Math.abs(gy) > 0.05) this.side = Math.sign(gy);
        lock = asked ? can * (1 - ease(2.2, 2.9, Math.abs(Math.atan2(-lx, -lz))) * 0.6) : 1 - 0.25 * ease(2.5, 5, speed);
      }
    }
    this.eyes = lock > 0 ? t : null;

    const seated = a.pivot > 0 || name.startsWith('sit');
    const loose = a.held || a.layer || a.clock || STIFF.test(name) ? 0 : 1;
    const cut = !free || (!asked && !this.mind.free);
    const k = damp(cut || !loose ? 20 : 8, dt);
    this.arms += (loose - this.arms) * k;
    this.body += ((loose ? (seated ? 0.45 : !FREE.test(name) || WORLD.scripted ? 0.4 : 1 - 0.4 * ease(0.3, 1.5, speed) - 0.3 * ease(1.5, 5, speed)) : 0) - this.body) * k;
    this.still += ((a.moving || seated || aloft || !steered ? 0 : 1) - this.still) * damp(6, dt);

    let lead = 0;
    if (steered && free && lock <= 0) {
      const run = ease(1.5, 4.5, Math.max(speed, I!.speed));
      const come = left * (0.4 + 0.6 * ease(0.03, 0.35, Math.abs(left)));
      this.hard = Math.max(ease(0.3, 0.8, Math.abs(left)), this.hard - dt);
      const curve = clamp(this.spin * T.ahead, -0.35, 0.35) * ease(0.3, 1.2, speed) * ease(0.3, 0.8, Math.abs(this.spin)) * (I!.speed > 0 ? 1 - this.hard : 0);
      lead = soft((come + curve) * T.leadGain * mix(1, 0.8, run), T.lead) * chop;
    }
    const more = Math.abs(lead) > 1e-3 ? Math.sign(lead) * Math.max(0, Math.abs(lead) - Math.sign(lead) * by) : 0;
    const ly = swing(this.ly, more, Math.abs(more) > Math.abs(this.ly.x) ? T.leadRate : T.leadRate * 0.6, 1, 2.2, dt);
    if (Math.abs(ly) > 1e-3) {
      twist(R, NECK, ly * 0.4); twist(R, HEAD, ly * 0.6);
      nod(R, HEAD, -Math.min(0.05, Math.abs(ly) * 0.07));
    }
    this.leadOn = Math.abs(lead) > (this.leadOn ? 0.08 : 0.18);
    if (this.leadOn && lock <= 0) this.aim(x, oy + (h.y + 0.08) * S, z, face + by + ly + clamp(lead - by - ly + ly * 0.4, -0.3, 0.3), bp - 0.05);

    const ny = yawOf(R, HEAD), np = pitchOf(R, HEAD);
    if (lock <= 0 && this.w <= 0) { this.head = ly; this.trunk = 0; this.locked = false; return; }
    if (this.w <= 0) {
      this.hy.clear(ny); this.hp.clear(np); this.ty.clear(); this.wy.clear(); this.tp.clear(); this.drag.clear(0);
      this.lateH.clear(ny); this.lateT.clear(0);
      this.baseY = ny; this.baseP = np;
    }
    this.baseY += (ny - this.baseY) * damp(3, dt); this.baseP += (np - this.baseP) * damp(3, dt);

    let toY = ny, toP = np, toT = 0, toB = 0;
    if (lock > 0) {
      if (this.locked) { this.hy.x -= turned; this.lateH.goal -= turned; }
      const rel = clamp(gy, -2.4, 2.4), off = rel - this.baseY;
      const most = asked ? T.reach : mix(T.reach, 1.0, ease(0.3, 1.5, speed));
      const reach = clamp(this.baseY + beyond(off, asked ? T.eyesAsked : T.eyes), -most, most);
      toY = mix(ny, reach, lock);
      const wide = Math.max(0, Math.abs(rel) - T.trunkFrom) * T.trunkShare;
      toT = Math.sign(rel) * soft(wide, T.trunk) * this.body * lock;
      toY = clamp(toY, -T.neck - Math.abs(toT), T.neck + Math.abs(toT));
      const pr = clamp(gp, -1.2, 1.0);
      const po = pr - this.baseP;
      toP = mix(np, clamp(this.baseP + beyond(po, asked ? 0.04 : mix(0.1, 0.02, ease(0.05, 0.2, -po))), -T.down, T.up), lock);
      toB = clamp(pr * (pr < 0 ? 0.3 : 0.18) - 0.03 * this.still, -0.2, 0.08) * this.body * lock * (seated ? 0.3 : 1);
    }
    if (lock <= 0 && !this.eyes && free && Math.abs(this.hy.x - ny) > 0.15) this.aim(x, oy + (h.y + 0.08) * S, z, face + mix(this.hy.x, ny, 0.6), np);
    this.locked = lock > 0;
    const keen = asked ? 0.6 : this.mind.keen;
    const gH = this.lateH.step(toY, asked || cut ? 0 : lock > 0 ? T.headWait : 0.04, dt), gT = this.lateT.step(toT, cut ? 0 : lock > 0 ? T.trunkWait : 0.08, dt);
    const hy = swing(this.hy, gH, lock > 0 ? T.headRate * (asked ? 1.4 : 0.9 + 0.3 * keen) : cut ? 16 : T.headBack, 0.85, lock > 0 ? T.headTop * (asked ? 1.6 : 0.85 + 0.35 * keen) : cut ? 8 : T.backTop, dt);
    const hp = this.hp.step(toP, lock > 0 ? T.headRate * (asked ? 1.2 : 0.85) : cut ? 16 : T.headBack, 0.85, dt);
    const ty = this.ty.step(gT, cut ? 16 : lock > 0 ? T.trunkRate : T.trunkBack, cut ? 1 : 0.72, dt);
    const wy = this.wy.step(ty, cut ? 16 : T.waistRate, 0.75, dt);
    const tp = this.tp.step(toB, cut ? 16 : T.trunkRate * 0.8, 0.85, dt);

    const off2 = Math.abs(hy - ny) + Math.abs(hp - np);
    if (lock > 0) this.w = Math.min(1, this.w + dt * 8);
    else if (off2 < 0.25) this.w = Math.max(0, this.w - dt * 2.5);
    if (lock <= 0 && this.w <= 0 && Math.abs(ty) + Math.abs(wy) + Math.abs(tp) + Math.abs(this.sway.x) > 0.004) this.w = 1e-4;
    this.life += ((lock > 0 ? 0.3 : 0) - this.life) * damp(6, dt);
    const w = ease(0, 1, this.w);

    const hip = wy * 0.22 * this.still, waist = wy * 0.4 - hip, chest = ty - waist - hip;
    const sh = shoulders(R);
    twist(R, HIPS, hip); twist(R, SPINE, waist); twist(R, CHEST, chest);
    tip(R, SPINE, 0, -tp * 0.45); tip(R, CHEST, 0, -tp * 0.55);
    const lean = this.sway.step(clamp(ty, -0.5, 0.5) * this.still * this.body, cut ? 14 : 4, 0.9, dt);
    if (Math.abs(lean) > 1e-3) {
      R.root.x -= lean * 0.07;
      R.fk();
      tip(R, SPINE, -lean * 0.08, 0);
    }
    const lagA = clamp(this.drag.lag(ty, 9, 0.45, dt), -0.25, 0.25) * this.arms;
    if (Math.abs(lagA) + Math.abs(ty) > 1e-3 && this.arms > 0.01) for (let s = 0; s < 2; s++) {
      const near = -sx(s) * ty;
      R.local[clav(s)].multiply(q2.setFromAxisAngle(UP, sx(s) * -near * 0.12 * this.arms));
      R.fk1(clav(s)); R.fk1(upper(s));
      about(R, upper(s), Math.cos(sh + ty), 0, -Math.sin(sh + ty), -sx(s) * lagA * 0.6);
      twist(R, upper(s), lagA * 0.5);
    }

    const life = this.life;
    const wantY = mix(ny, hy + clamp(ny - this.baseY, -0.15, 0.15) * life, w);
    const sweep = Math.min(1, Math.abs(this.hy.v) / 4);
    const wantP = mix(np, hp + clamp(np - this.baseP, -0.1, 0.1) * life - 0.035 * sweep, w);
    const dy = clamp(wantY - yawOf(R, HEAD), -T.neck - 0.1, T.neck + 0.1);
    twist(R, NECK, dy * 0.42); twist(R, HEAD, dy * 0.58);
    const dp = clamp(wantP - pitchOf(R, HEAD), -0.8, 0.8);
    nod(R, NECK, dp * (dp < 0 ? 0.5 : 0.4)); nod(R, HEAD, wantP - pitchOf(R, HEAD));
    const roll = clamp(ty + dy, -1.2, 1.2) * 0.08;
    if (Math.abs(roll) > 1e-3) { f.set(0, 0, -1).applyQuaternion(R.world[HEAD]); turnBy(R, HEAD, q.setFromAxisAngle(f, roll * 0.5)); }
    R.fk(HIPS);
    this.head = wrap(yawOf(R, HEAD) - by); this.trunk = ty;
  }

  private aim(x: number, y: number, z: number, yaw: number, pitch: number) {
    this.leadAt.x = x - Math.sin(yaw) * 8; this.leadAt.z = z - Math.cos(yaw) * 8; this.leadAt.y = y + Math.tan(pitch) * 8;
    this.eyes = this.leadAt;
  }
}
