import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Character } from '../characters/api.ts';
import { DeckFrame, footing, type DeckPose, type Footing } from './deck.ts';
import { clamp, DRIVE_FROM, DRIVE_TO, mix, smooth } from './ride.ts';

const NB = 24;
const PARENT = [-1, 0, 1, 2, 3, 4, 2, 6, 7, 8, 9, 2, 11, 12, 13, 14, 0, 16, 17, 18, 0, 20, 21, 22];
const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
const upper = (s: number) => 7 + s * 5, fore = (s: number) => 8 + s * 5, hand = (s: number) => 9 + s * 5;
const thigh = (s: number) => 16 + s * 4, shin = (s: number) => 17 + s * 4, foot = (s: number) => 18 + s * 4;

interface Skeleton {
  rest: Vector3[]; local: Quaternion[]; world: Quaternion[]; at: Vector3[]; root: Vector3;
  fk(): unknown;
  write(out: Float32Array, o: number): void;
}
interface Inner { live?: { rig: Skeleton; yaw: number }; m?: { anim: { size: number } }; sync?: (...a: never[]) => void }

const V = () => new Vector3(), A = V(), B = V(), C = V(), D = V(), E = V(), F = V(), G = V(), T = V(), P = V(), W = V();
const q = new Quaternion(), e = new Euler(), m1 = new Matrix4(), m2 = new Matrix4();
const DOWN = new Vector3(0, -1, 0), FWD = new Vector3(0, 0, -1), BACK = new Vector3(0, 0, 1), UP = new Vector3(0, 1, 0);
const fx = V(), fy = V(), fz = V();

function frame(out: Matrix4, d: Vector3, h: Vector3) {
  fy.copy(d).normalize();
  fz.copy(h).addScaledVector(fy, -h.dot(fy)).normalize();
  fx.crossVectors(fy, fz);
  return out.makeBasis(fx, fy, fz);
}
const basis = (out: Quaternion, d0: Vector3, h0: Vector3, d1: Vector3, h1: Vector3) => out.setFromRotationMatrix(frame(m2, d1, h1).multiply(frame(m1, d0, h0).transpose()));
const bend = (out: Quaternion, lean: number, turn = 0, tilt = 0) => out.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ'));

class Figure {
  rest: Vector3[];
  local = Array.from({ length: NB }, () => new Quaternion());
  world = Array.from({ length: NB }, () => new Quaternion());
  at = Array.from({ length: NB }, V);
  root = V();
  constructor(rest: Vector3[]) { this.rest = rest; }
  fk1(i: number) {
    const p = PARENT[i];
    if (p < 0) { this.world[i].copy(this.local[i]); this.at[i].copy(this.rest[i]).add(this.root); return; }
    this.world[i].multiplyQuaternions(this.world[p], this.local[i]);
    this.at[i].subVectors(this.rest[i], this.rest[p]).applyQuaternion(this.world[p]).add(this.at[p]);
  }
  fk(from = 0, to = NB) { for (let i = from; i < to; i++) this.fk1(i); }
  setWorld(i: number, w: Quaternion) { this.local[i].copy(this.world[PARENT[i]]).invert().multiply(w); this.fk1(i); }
  len(a: number, b: number) { return this.rest[a].distanceTo(this.rest[b]); }
  ik(a: number, target: Vector3, pole: Vector3, hint: Vector3) {
    const b = a + 1, c = a + 2, o = this.at[a], l1 = this.len(a, b), l2 = this.len(b, c);
    const dir = A.subVectors(target, o), d = clamp(dir.length(), 0.12, (l1 + l2) * 0.995);
    dir.normalize();
    const side = B.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const mid = C.copy(o).addScaledVector(dir, along).addScaledVector(side, h);
    const u = D.subVectors(mid, o).normalize(), l = E.copy(o).addScaledVector(dir, d).sub(mid).normalize();
    const hinge = F.crossVectors(dir, side);
    this.setWorld(a, basis(q, DOWN, hint, u, G.crossVectors(hinge, u)));
    this.setWorld(b, basis(q, DOWN, hint, l, G.crossVectors(hinge, l)));
    this.fk1(c);
  }
}

export interface Stance extends DeckPose {
  roll: number;
  speed: number;
  push: number;
  pushW: number;
  brake: number;
  crouch: number;
  air: number;
  tuck: number;
  balance: number;
  wobble: number;
  lean: number;
  cheer: number;
  flick: number;
  grab: number;
  grabSide: number;
  turned: number;
  stepping: boolean;
  fakie: boolean;
}

const AX = new Vector3(0, 0, 1), AX_X = new Vector3(1, 0, 0);
const q3 = new Quaternion(), q4 = new Quaternion(), inv = new Quaternion(), S1 = V(), S2 = V(), fwd = V(), up3 = V();
const MIDFOOT = 0.5;

export class Poser {
  weight = 0;
  readonly character: Character;
  private inner: Inner;
  private fig: Figure | null = null;
  private mixFig: Figure | null = null;
  private hooked: Skeleton | null = null;
  private orig: Skeleton['write'] | null = null;
  private failed = false;
  private clock = 0;
  private s: Stance | null = null;
  touch: ((rig: Skeleton, lag: number, size: number) => void) | null = null;
  private feet = [V(), V()];
  private soles = [new Quaternion(), new Quaternion()];
  private toes = [0, 0];
  private yaws = [0, 0];
  private marks: [Footing, Footing] = [{ along: 0, yaw: 0 }, { along: 0, yaw: 0 }];
  private frame = new DeckFrame();
  private turn = new Quaternion();
  private stance = new Quaternion();
  private deckTurn = new Quaternion();
  private animFeet = [V(), V()];
  private animSoles = [new Quaternion(), new Quaternion()];
  private animKnees = [V(), V()];

  constructor(c: Character) { this.character = c; this.inner = c as unknown as Inner; }

  get active() { return !!this.hooked || this.weight > 0; }
  get ok() { return !this.failed && typeof this.inner.sync === 'function' && !!this.inner.m && 'live' in this.inner; }

  update(dt: number, s: Stance) {
    this.s = s;
    this.clock += dt;
    const rig = this.inner.live?.rig;
    if (rig && rig !== this.hooked && !this.failed) this.hook(rig);
  }

  private hook(rig: Skeleton) {
    this.unhook();
    if (rig.rest?.length !== NB || rig.local?.length !== NB || !rig.root || !rig.at || typeof rig.write !== 'function' || typeof rig.fk !== 'function'
      || rig.rest[foot(0)].x > 0 || !(rig.rest[0].y > 0.6 && rig.rest[0].y < 1.3) || rig.rest[foot(0) + 1].z > rig.rest[foot(0)].z) { this.failed = true; return; }
    this.fig = new Figure(rig.rest); this.mixFig = new Figure(rig.rest);
    const write = rig.write;
    this.hooked = rig; this.orig = write;
    rig.write = (out, o) => {
      if (this.weight > 0.001 && this.s) {
        try { this.apply(rig, this.s); } catch (err) { console.warn('[skate] pose', err); this.unhook(); this.failed = true; }
      }
      this.touch?.(rig, this.inner.live!.yaw, this.inner.m?.anim.size || 1);
      write.call(rig, out, o);
    };
  }

  unhook() {
    if (this.hooked && this.orig) this.hooked.write = this.orig;
    this.hooked = this.orig = null;
  }

  private apply(rig: Skeleton, s: Stance) {
    const k = this.fig!, w = smooth(0, 1, this.weight), size = this.inner.m?.anim.size || 1;
    this.build(k, s, 1 / size);
    this.turn.setFromAxisAngle(UP, -this.inner.live!.yaw).multiply(this.stance);
    k.local[HIPS].premultiply(this.turn);
    W.copy(k.at[HIPS]).applyQuaternion(this.turn);
    if (w >= 0.999) {
      for (let i = 0; i < NB; i++) rig.local[i].copy(k.local[i]);
      rig.root.subVectors(W, rig.rest[HIPS]);
    } else {
      for (let i = 0; i < 2; i++) {
        this.animFeet[i].copy(rig.at[foot(i)]); this.animSoles[i].copy(rig.world[foot(i)]);
        this.animKnees[i].subVectors(rig.at[shin(i)], S1.addVectors(rig.at[thigh(i)], rig.at[foot(i)]).multiplyScalar(0.5));
      }
      for (let i = 0; i < NB; i++) rig.local[i].slerp(k.local[i], w);
      rig.root.lerp(W.sub(rig.rest[HIPS]), w);
      if (s.stepping) this.stepThrough(rig, k, w);
    }
    rig.fk();
  }

  private stepThrough(rig: Skeleton, k: Figure, w: number) {
    const f = this.mixFig!;
    for (let i = 0; i < NB; i++) f.local[i].copy(rig.local[i]);
    f.root.copy(rig.root); f.fk(0, NB);
    k.root.subVectors(S1.copy(k.at[HIPS]).applyQuaternion(this.turn), k.rest[HIPS]); k.fk();
    for (let i = 0; i < 2; i++) {
      const goal = k.at[foot(i)];
      const lead = i === (this.s!.fakie ? 1 : 0), g = lead ? smooth(0, 0.75, w) : smooth(0.2, 1, w);
      const far = this.animFeet[i].distanceTo(goal);
      S2.lerpVectors(this.animFeet[i], goal, g);
      S2.y += Math.sin(g * Math.PI) * Math.min(0.1, far * 0.4);
      P.subVectors(k.at[shin(i)], S1.addVectors(k.at[thigh(i)], goal).multiplyScalar(0.5)).normalize();
      if (this.animKnees[i].lengthSq() > 1e-4) P.lerp(this.animKnees[i].normalize(), 0.8 * (1 - w));
      f.ik(thigh(i), S2, P, FWD);
      f.setWorld(foot(i), q3.slerpQuaternions(this.animSoles[i], k.world[foot(i)], g));
      const keep = Math.min(1, Math.min(w, 1 - w) * 8);
      for (let j = thigh(i); j <= foot(i); j++) rig.local[j].slerp(f.local[j], keep);
    }
  }

  private build(k: Figure, s: Stance, u: number) {
    const lead = s.fakie ? 1 : 0, back = 1 - lead, L = s.fakie ? -1 : 1;
    const t = this.clock, ankle = k.rest[foot(0)].y, hipH = k.rest[thigh(0)].y;
    const carve = -s.lean * L;
    const push = s.pushW, open = Math.max(push, s.brake * 0.7);
    const low = clamp(s.crouch + s.tuck * 0.8 * (1 - s.grab * 0.3) + s.grab * 0.5, 0, 1.2);
    const fast = smooth(7, 12, s.speed);
    const breathe = Math.sin(t * 2.1) * 0.006;

    const hipTurn = clamp(s.across, -1.4, 1.4) * 0.6;
    const facing = -L * Math.PI / 2 + hipTurn;
    this.stance.setFromAxisAngle(UP, s.turned).multiply(q.setFromAxisAngle(AX, s.roll)).multiply(q.setFromAxisAngle(UP, facing));
    const D2 = this.frame.set(s);
    this.deckTurn.copy(inv.setFromAxisAngle(UP, -facing)).multiply(D2.turn);
    const deckAt = (out: Vector3, along: number, across = 0) => D2.at(out, along, across).applyQuaternion(inv).multiplyScalar(u);

    let pu = 0, pv = 0, ph = 0, drive = 0;
    if (s.push >= 0) {
      const a = s.push, span = mix(0.6, 1.2, smooth(1, 6, s.speed)), front = 0.22 * span, rear = -0.36 * span;
      if (a < DRIVE_FROM) { const g = smooth(0, DRIVE_FROM, a); pu = mix(0.02, front, g); pv = mix(0.8, 1, g); ph = (1 - g) * 0.1; drive = -g * 0.4; }
      else if (a < DRIVE_TO) { const g = (a - DRIVE_FROM) / (DRIVE_TO - DRIVE_FROM); pu = mix(front, rear, g); pv = 1; drive = mix(-0.4, 1, smooth(0, 1, g)); }
      else { const g = smooth(DRIVE_TO, 1, a); pu = mix(rear, 0.02, g); pv = 1 - g * 0.2; ph = Math.sin(g * Math.PI) * 0.08 + g * 0.1; drive = mix(1, -0.4, g); }
    }

    const fl = s.flick;
    const [ml, mb] = this.marks;
    footing(ml, mb, s.tilt, low, s.balance, open, s.grab);
    const half = Math.hypot(k.rest[foot(0) + 1].x - k.rest[foot(0)].x, k.rest[foot(0) + 1].z - k.rest[foot(0)].z) * MIDFOOT;

    for (let i = 0; i < 2; i++) {
      const isLead = i === lead, mk = isLead ? ml : mb, f = this.feet[i];
      const deckYaw = (mk.yaw - Math.PI / 2) * L;
      q3.setFromAxisAngle(AX_X, Math.atan(D2.slope(mk.along)) * 0.8).multiply(q4.setFromAxisAngle(UP, deckYaw));
      const sole = this.soles[i].copy(this.deckTurn).multiply(q3);
      fwd.copy(FWD).applyQuaternion(sole);
      up3.copy(UP).applyQuaternion(sole);
      deckAt(f, mk.along).addScaledVector(up3, ankle).addScaledVector(fwd, -half);
      if (fl > 0) {
        f.x -= L * (isLead ? 0.13 : -0.02) * fl * u; f.y += (isLead ? 0.16 : 0.14) * fl * u; if (isLead) f.z -= 0.1 * fl * u;
        sole.multiply(q4.setFromAxisAngle(AX_X, -(isLead ? 0.5 : 0.25) * fl));
      }
      fwd.copy(FWD).applyQuaternion(sole);
      this.yaws[i] = Math.atan2(-fwd.x, -fwd.z);
      this.toes[i] = 0;
    }

    let backOn = 1;
    const plant = (g: number, x: number, y: number, z: number, pitch: number) => {
      g = smooth(0, 1, g);
      if (g <= 0.001) return;
      const f = this.feet[back];
      W.set(x, y, z);
      f.lerp(W, g); f.y += Math.sin(g * Math.PI) * 0.04;
      const yaw = L * 1.37;
      this.soles[back].slerp(q3.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')), g);
      this.yaws[back] = mix(this.yaws[back], yaw, g);
      this.toes[back] = Math.max(0, -pitch) * g;
      backOn = Math.min(backOn, 1 - g);
    };
    if (push > 0.001) plant(push, -L * pu * u, ankle + ph * u - 0.004, -0.24 * pv * u, -0.35 * pv * Math.max(drive, 0));
    if (s.brake > 0.001) plant(s.brake, L * 0.12 * u, ankle + 0.01, -0.21 * u, 0.15);

    const drop = 0.1 + low * 0.22 + fast * 0.04 + push * (0.1 + Math.max(0, drive) * 0.05) + s.brake * 0.1 + s.balance * 0.05 + s.grab * 0.27 + breathe;
    const shift = (ml.along + mb.along) / 2;
    const along = shift + push * 0.14 + s.brake * 0.05 + s.balance * s.wobble * 0.03;
    deckAt(S1, along);
    const deckY = S1.y;
    const hx = S1.x, hz = S1.z * 0.8 + 0.07 + low * 0.1 - s.grab * 0.1 - carve * 0.05 - push * 0.03;
    let hy = mix(deckY, 0.03 * u, (1 - backOn) * 0.5 * Math.max(push, 0.4)) + hipH - drop;

    for (let i = 0; i < NB; i++) k.local[i].identity();
    const twist = L * (0.28 + open * 0.55 - s.balance * 0.1) * (1 - s.grab * 0.6) - L * s.grabSide * s.grab * 0.15;
    const hipLean = 0.12 + low * 0.28 + push * 0.08 + carve * 0.06 + s.grab * 0.1;
    bend(k.local[HIPS], hipLean, twist, -L * (push * drive * 0.12 + -s.brake * 0.08));

    const over = k.rest[HIPS].y - hipH;
    for (let i = 0; i < 2; i++) {
      W.subVectors(k.rest[thigh(i)], k.rest[HIPS]).applyQuaternion(k.local[HIPS]);
      const f = this.feet[i], dx = f.x - (hx + W.x), dz = f.z - (hz + W.z), r = (k.len(thigh(i), shin(i)) + k.len(shin(i), foot(i))) * 0.965;
      hy = Math.min(hy, f.y + Math.sqrt(Math.max(0.05, r * r - dx * dx - dz * dz)) - W.y - over);
    }
    k.root.set(hx - k.rest[HIPS].x, hy - hipH, hz - k.rest[HIPS].z);
    const spine = 0.1 + low * 0.3 + fast * 0.12 + carve * 0.14 + push * 0.12 + s.grab * 0.55;
    const chestTurn = L * (0.22 + open * 0.25) * (1 - s.grab) - hipTurn * 0.45;
    const side = L * (-push * Math.max(drive, 0) * 0.15 + s.wobble * s.balance * 0.14 - s.tilt * 0.5 - s.grabSide * s.grab * 0.2);
    bend(k.local[SPINE], spine * 0.5, chestTurn * 0.5, side * 0.5);
    bend(k.local[CHEST], spine * 0.5, chestTurn * 0.5, side * 0.5);
    const gaze = L * clamp(1.35 - L * (hipTurn + twist + chestTurn), 0, 1.15) * Math.max(0, 1 - fl * 0.5 - low * 0.2);
    const nod = -(hipLean + spine) * 0.8 + 0.1 + (fl + s.balance * 0.6 + s.air * 0.3) * 0.3 + (s.speed < 0.5 ? 0.05 : 0);
    const idleLook = s.speed < 0.4 ? Math.sin(t * 0.6) * 0.25 : 0;
    bend(k.local[NECK], nod * 0.4, (gaze + idleLook) * 0.45, -side * 0.3);
    bend(k.local[HEAD], nod * 0.6, (gaze + idleLook) * 0.55, -side * 0.3);
    k.fk();

    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1, fy = this.yaws[i];
      P.set(-Math.sin(fy) + sg * 0.18, 0.05, -Math.cos(fy));
      k.ik(thigh(i), this.feet[i], P, FWD);
      k.setWorld(foot(i), this.soles[i]);
      k.local[foot(i) + 1].setFromAxisAngle(AX_X, this.toes[i]);
      k.fk1(foot(i) + 1);
    }

    const out = clamp(0.1 + Math.abs(carve) * 0.18 + fast * 0.08 + s.air * 0.6 + s.balance * 0.75 + fl * 0.4 + s.crouch * 0.15);
    const armLen = k.len(upper(0), fore(0)) + k.len(fore(0), hand(0));
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1, isLead = i === lead, sh = k.at[upper(i)];
      const swing = push * (isLead ? drive : -drive) * 0.35;
      const wob = s.balance * s.wobble * sg * 0.14 + Math.sin(t * 1.7 + i) * 0.012;
      const lift = mix(-0.86, -0.38, out) + wob + (isLead ? 0.06 : -0.04) * out;
      const reachOut = mix(0.15, 0.74, out);
      const ahead = 0.1 + low * 0.25 + swing + (isLead ? 0.1 : 0);
      T.set(sg * reachOut, lift, -ahead).applyAxisAngle(UP, twist * 0.7 + chestTurn * 0.5).multiplyScalar(armLen).add(sh);
      if (isLead && s.cheer > 0.001) T.lerp(W.set(-L * 0.45, 0.62, -0.45).multiplyScalar(armLen).add(sh), s.cheer);
      const grabbing = s.grab > 0.001 && (s.grabSide > 0) === isLead;
      if (grabbing) {
        deckAt(W, isLead ? 0.06 : -0.08, L * 0.12); W.y += 0.07 * u; W.z += 0.01; T.lerp(W, s.grab);
      }
      else if (s.grab > 0.001) T.y += s.grab * 0.2;
      P.set(sg * 0.7, -0.2, 0.8).applyQuaternion(k.world[CHEST]);
      if (grabbing) P.lerp(W.set(sg * 0.8, 0.3, -0.5), s.grab * 0.8);
      k.ik(upper(i), T, P, BACK);
      k.local[hand(i)].setFromEuler(e.set(0.15, 0, 0));
      k.local[hand(i) + 1].setFromEuler(e.set(0, 0, -sg * (grabbing ? mix(0.3, 1, s.grab) : 0.3)));
      k.fk(hand(i), hand(i) + 2);
    }
    k.fk();
  }
}
