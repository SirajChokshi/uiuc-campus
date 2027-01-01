import { Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD as SKULL, HIPS, NECK, NB, Rig, SPINE, foot, fore, hand, shin, sx, thigh, toe, upper } from '../rig.ts';
import { ANKLE, Doll, ELBOW, HAND, HEAD, HIP, KNEE, PARTS, SHOULDER, type Measures } from './doll.ts';

const V = () => new Vector3(), Q = () => new Quaternion();
const a = V(), b = V(), c = V(), d = V();
const q = Q(), q2 = Q(), inv = Q();
const DOWN = new Vector3(0, -1, 0), XAX = new Vector3(1, 0, 0), ZAX = new Vector3(0, 0, 1);
const ARR = [0, 0, 0, 1];

export interface Frame { x: number; y: number; z: number; turn: Quaternion; s: number }
const back = Q();
export const toWorld = (f: Frame, p: Vector3, out: Vector3) => { out.copy(p).multiplyScalar(f.s).applyQuaternion(f.turn); out.x += f.x; out.y += f.y; out.z += f.z; return out; };
export const toModel = (f: Frame, x: number, y: number, z: number, out: Vector3) => out.set(x - f.x, y - f.y, z - f.z).applyQuaternion(back.copy(f.turn).invert()).divideScalar(f.s);

const JOINTS = [[HIP, 16], [SHOULDER, 7], [ELBOW, 8], [HAND, 9], [KNEE, 17], [ANKLE, 18]] as const;
const mirror = (i: number) => i + (i >= 16 ? 4 : 5);
export const jointOf = (i: number) => { for (const [p, j] of JOINTS) { if (i === p) return j; if (i === p + 1) return mirror(j); } return SKULL; };
const CROWN = 0.07;
const BONE = [HIPS, CHEST, SKULL, upper(0), upper(1), fore(0), fore(1), thigh(0), thigh(1), shin(0), shin(1)];
const POINT = [HIP, SHOULDER, HEAD, ELBOW, ELBOW + 1, HAND, HAND + 1, KNEE, KNEE + 1, ANKLE, ANKLE + 1];

export function measure(r: Rig, s: number): Measures {
  const lo = V().lerpVectors(r.rest[thigh(0)], r.rest[thigh(1)], 0.5), hi = V().lerpVectors(r.rest[upper(0)], r.rest[upper(1)], 0.5);
  const from = (p: Vector3): [number, number] => [(p.y - lo.y) * s, (p.z - lo.z) * s];
  return {
    hip: r.len(thigh(0), thigh(1)) * 0.5 * s, shoulder: r.len(upper(0), upper(1)) * 0.5 * s, torso: lo.distanceTo(hi) * s,
    neck: (r.rest[SKULL].y + CROWN - hi.y) * s,
    upper: r.len(upper(0), fore(0)) * s, fore: r.len(fore(0), hand(0)) * s, thigh: r.len(thigh(0), shin(0)) * s, shin: r.len(shin(0), foot(0)) * s,
    depth: 0.2 * s,
    waist: from(V().lerpVectors(r.rest[SPINE], r.rest[CHEST], 0.5)), chest: from(hi),
    throat: from(V().lerpVectors(r.rest[NECK], r.rest[SKULL], 0.5)), skull: from(V().copy(r.rest[SKULL]).setY(r.rest[SKULL].y + CROWN)),
  };
}

export function pointOf(r: Rig, f: Frame, i: number, out: Vector3) {
  if (i === HEAD) return toWorld(f, c.set(0, CROWN, 0).applyQuaternion(r.world[SKULL]).add(r.at[SKULL]), out);
  return toWorld(f, r.at[jointOf(i)], out);
}

export function readDoll(doll: Doll, r: Rig, f: Frame) {
  for (let i = 0; i < PARTS; i++) {
    const bone = BONE[i];
    q.copy(r.world[bone]);
    if (i >= 3) {
      b.subVectors(r.at[bone + 1], r.at[bone]).normalize();
      q.premultiply(q2.setFromUnitVectors(d.copy(DOWN).applyQuaternion(q), b));
      if (i === 3 || i === 4 || i === 7 || i === 8) {
        d.subVectors(r.at[bone + 2], r.at[bone + 1]).normalize();
        a.crossVectors(b, d);
        const bent = a.length();
        if (bent > 0.15) {
          a.multiplyScalar((i < 7 ? 1 : -1) / bent);
          c.copy(XAX).applyQuaternion(q);
          q.premultiply(q2.setFromUnitVectors(c, a));
        }
      }
    }
    q.premultiply(f.turn).toArray(ARR);
    pointOf(r, f, POINT[i], a);
    doll.place(POINT[i], ARR, a.x, a.y, a.z);
  }
  doll.assemble();
}

export class Fitter {
  private doll: Doll;
  private mid = V();
  private was = new Float64Array(PARTS * 4);
  private qs = Array.from({ length: PARTS }, Q);
  private off: Quaternion[] | null = null;
  private offRoot = V();
  private ends = [Q(), Q(), Q(), Q()];
  private age = 1;
  floor = -Infinity;
  private pitch = [0, 0];

  constructor(r: Rig, doll: Doll) {
    this.doll = doll;
    this.mid.subVectors(r.rest[HIPS], a.lerpVectors(r.rest[thigh(0)], r.rest[thigh(1)], 0.5));
    this.reset();
  }
  reset() { this.keep(); }
  keep() { this.was.set(this.doll.body.q); }

  begin(src: Rig, scratch: Rig, f: Frame) {
    this.ends[0].copy(src.local[hand(0)]); this.ends[1].copy(src.local[hand(1)]);
    this.ends[2].copy(src.local[foot(0)]); this.ends[3].copy(src.local[foot(1)]);
    this.off = null; this.age = 0;
    this.write(scratch, this.doll.x, f);
    this.off = scratch.local.map((l, i) => src.local[i].clone().multiply(q.copy(l).invert()));
    this.offRoot.subVectors(src.root, scratch.root);
    if (this.offRoot.length() > 0.5) this.offRoot.set(0, 0, 0);
  }
  advance(dt: number) { this.age += dt; }

  write(r: Rig, P: Float64Array, f: Frame, k = 1) {
    const Qs = this.qs, now = this.doll.body.q;
    inv.copy(f.turn).invert();
    for (let i = 0; i < PARTS; i++) {
      Qs[i].fromArray(now, i * 4);
      if (k < 1) Qs[i].copy(q.fromArray(this.was, i * 4).slerp(Qs[i], k));
      Qs[i].premultiply(inv);
    }
    r.reset();
    r.local[HIPS].copy(Qs[0]);
    toModel(f, (P[0] + P[3]) / 2, (P[1] + P[4]) / 2, (P[2] + P[5]) / 2, a).add(c.copy(this.mid).applyQuaternion(Qs[0]));
    r.root.subVectors(a, r.rest[HIPS]);
    r.fk1(HIPS);
    r.turnTo(SPINE, q.slerpQuaternions(Qs[0], Qs[1], 0.5));
    r.turnTo(CHEST, Qs[1]);
    r.turnTo(NECK, q.slerpQuaternions(Qs[1], Qs[2], 0.5));
    r.turnTo(SKULL, Qs[2]);
    const ease = this.age < 0.5 ? 1 - this.age / 0.5 : 0;
    for (let s = 0; s < 2; s++) {
      r.fk1(upper(s) - 1);
      r.turnTo(upper(s), Qs[3 + s]); r.turnTo(fore(s), Qs[5 + s]);
      r.turnTo(thigh(s), Qs[7 + s]); r.turnTo(shin(s), Qs[9 + s]);
      r.local[hand(s)].setFromAxisAngle(ZAX, -sx(s) * 0.15);
      r.grip(s, 0.3);
      r.rot(foot(s), -0.6, -sx(s) * 0.1, 0);
      if (ease > 0) { r.local[hand(s)].slerp(this.ends[s], ease); r.local[foot(s)].slerp(this.ends[2 + s], ease); }
      this.unbury(r, s, f);
    }
    if (this.off && this.age < 0.25) {
      const u = 1 - this.age / 0.25, w = u * u;
      for (let i = 0; i < NB; i++) r.local[i].premultiply(q.identity().slerp(this.off[i], w));
      r.root.addScaledVector(this.offRoot, w);
    }
    r.fk();
  }

  private unbury(r: Rig, s: number, f: Frame) {
    if (!(this.floor > -1e8)) return;
    const F = foot(s), low = (this.floor - f.y) / f.s + 0.03;
    r.fk1(F);
    if (r.at[F].y > low + 0.25) { this.pitch[s] = 0; return; }
    b.subVectors(r.rest[toe(s)], r.rest[F]).multiplyScalar(1.3);
    q.copy(r.local[F]);
    const height = (p: number) => {
      q2.setFromAxisAngle(XAX, p).premultiply(q);
      return r.at[F].y + d.copy(b).applyQuaternion(q2).applyQuaternion(r.world[F - 1]).y;
    };
    let want = 0;
    if (height(0) < low) {
      let best = height(0);
      for (let n = 1; n <= 7 && best < low; n++) for (let sg = 1; sg >= -1; sg -= 2) {
        const p = sg * n * 0.15;
        if (p < -0.5) continue;
        const y = height(p);
        if (y > best + 1e-3) { best = y; want = p; }
      }
    }
    this.pitch[s] += (want - this.pitch[s]) * 0.35;
    if (Math.abs(this.pitch[s]) > 1e-3) r.local[F].multiply(q2.setFromAxisAngle(XAX, this.pitch[s]));
  }
}
