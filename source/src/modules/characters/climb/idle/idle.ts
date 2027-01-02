import { Quaternion, Vector3 } from 'three/webgpu';
import { cuesOf, type Moving } from '../../express/driver.ts';
import { graspWatched } from '../../gameplay/extend.ts';
import type { Locomotion } from '../../locoroot/locomotion.ts';
import type { Animator } from '../../motion.ts';
import { turnBy } from '../../motionfx/additive.ts';
import { WORLD } from '../../motionfx/controls.ts';
import { clamp, damp, ease, mix } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, clav, foot, fore, sx, thigh, toe, upper } from '../../rig.ts';
import { AROUND } from '../look/interest.ts';
import { Mass, about, tip, yaw } from '../motion/spring.ts';
import { calmFor, hangOf } from './ahead.ts';
import { type Take, sample, takeArm, takesOf, wearArm } from './arms.ts';
import { carries } from './carried.ts';
import { Link, link } from './link.ts';
import { Plan } from './plan.ts';
import { Postures } from './posture.ts';
import { isRecorded } from './recorded.ts';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const q = new Quaternion(), q2 = new Quaternion(), headWas = new Quaternion(), v = new Vector3(), w = new Vector3(), p = new Vector3();

class Moved { x = 0; z = 0; turn = 0; lift = 0; heel = 0; gone = 0; clear() { this.x = this.z = this.turn = this.lift = this.heel = this.gone = 0; } }

interface Floor { readonly drop: number; readonly nx: number; readonly nz: number }

function swivel(R: Rig, a: number, by: number) {
  if (Math.abs(by) < 1e-4) return;
  q2.copy(R.world[a + 2]);
  v.subVectors(R.at[a + 2], R.at[a]).normalize();
  turnBy(R, a, q.setFromAxisAngle(v, by));
  R.turnTo(a + 2, q2);
}

function roll(R: Rig, s: number, ankle: Vector3, sole: Quaternion, by: number) {
  if (by < 1e-3) return;
  w.subVectors(R.rest[foot(s)], R.rest[toe(s)]);
  p.copy(w).applyQuaternion(sole).negate().add(ankle);
  v.set(1, 0, 0).applyQuaternion(sole); v.y = 0; v.normalize();
  sole.premultiply(q.setFromAxisAngle(v, -by));
  ankle.copy(w).applyQuaternion(sole).add(p);
  R.local[toe(s)].multiply(q.setFromAxisAngle(X, by));
}

export class Idler {
  readonly plan: Plan;
  readonly postures: Postures;
  readonly link = new Link();
  private of: Animator | null = null;
  private takes: Map<string, Take> | null = null;
  private on = false; private begun = false; private kept = false; private taped = false;
  private k = 0; private calm = 0; private free = 1; private roomy = true; private look = 0;
  private dt = 0; private cs = 1; private sn = 0; private S = 1;
  private moved = [new Moved(), new Moved()];
  private trail = new Mass(); private drag = new Mass();
  private base = [new Vector3(), new Vector3()];
  private off = [new Vector3(), new Vector3()];

  constructor(R: Rig, seed: number) {
    this.plan = new Plan(seed); this.postures = new Postures(seed);
    this.link.feet = (r, ankle, sole, loco) => this.feet(r, ankle, sole, loco);
    for (let s = 0; s < 2; s++) this.off[s].subVectors(R.rest[foot(s)], R.rest[toe(s)]);
  }

  reset() {
    this.on = this.begun = this.kept = this.taped = false; this.postures.begin(); this.k = this.calm = this.look = 0; this.free = 1;
    this.link.own = 0; for (const A of this.link.arms) A.clear();
    for (const m of this.moved) m.clear();
    this.trail.clear(); this.drag.clear();
  }

  apply(a: Animator, R: Rig, dt: number, face: number, loco: Locomotion | null, busy: boolean, looking: boolean) {
    if (this.of !== a) { this.of = a; link(a, this.link); }
    const t = (this.dt = clamp(dt, 0, 0.1));
    this.cs = Math.cos(face); this.sn = Math.sin(face); this.S = a.size;
    const C = cuesOf(a), I = a.ctl?.intent, m = a as unknown as Moving;
    const able = WORLD.alive && !busy && !a.clock && !C.fighting && !C.loose && !a.alighting && a.crossing < 0;
    const stand = able && a.cur.clip.name === 'idle' && !a.shotLength && !WORLD.scripted && !!loco?.on && !loco.yielding && !!I && I.left > 0 && I.speed < 0.3;
    const W = AROUND.now;
    const taken = !!a.held || !!a.layer || !!m.poise || !!m.ctl?.grip || graspWatched() || carries() || (!!W && (!W.free || !!W.busy || !!W.aboard));
    if (isRecorded(a.cur)) this.taped = true;
    else if (this.taped && (stand || (this.k <= 0 && this.postures.now === 'hang'))) { this.taped = false; this.postures.forget(); for (const A of this.link.arms) A.clear(); }
    this.kept = stand;
    const want = stand && !taken;
    if (want && !this.on) {
      if (this.k < 0.05) {
        this.plan.begin(); this.postures.begin(); this.trail.clear(); this.drag.clear(); this.calm = 0; this.free = 1;
        for (let s = 0; s < 2; s++) {
          this.base[s].copy(R.at[foot(s)]);
          const M = this.moved[s];
          M.gone = 0;
          this.plan.feet[s].set((sx(s) * (M.x * this.cs - M.z * this.sn)) / this.S, -(M.x * this.sn + M.z * this.cs) / this.S, -sx(s) * M.turn);
        }
      }
      this.begun = true;
    }
    this.on = want;
    if (!this.begun) return false;
    this.k = clamp(this.k + (this.on ? t / 0.4 : -t / (taken ? 0.45 : 0.25)));
    const k = ease(0, 1, this.k), P = this.plan;
    this.link.own = k;
    const idleArms = this.taped ? this.postures.now === 'hang' : P.arms === 'hang';
    if (k <= 0 && idleArms) { for (const A of this.link.arms) A.clear(); return false; }
    const settled = !loco!.shift.busy && loco!.carriage.stance.held(0) && loco!.carriage.stance.held(1);
    this.calm = settled ? this.calm + t : this.on ? Math.max(0, this.calm - t) : this.calm;
    if (!this.on) { this.free = Math.max(0, this.free - t / (taken ? 0.45 : 0.35)); if (this.free <= 0) { P.forget(); this.postures.forget(); } }
    else this.free = idleArms ? 1 : Math.min(1, this.free + t / 0.6);
    this.look += ((looking ? 1 : 0) - this.look) * damp(3, t);
    if (this.on && this.calm > 0.1 && this.taped) {
      P.lively = true; P.update(t, false, this.roomy, a.breakDue);
      this.postures.update(t, P.weight.to, a.breakDue);
    } else if (this.on && this.calm > 0.1) {
      P.lively = false;
      const T = takesOf(a, R);
      if (T !== this.takes) { this.takes = T; P.offer = new Map([...T].map(([n, x]) => [n, x.whole ? x.to - x.from : 0])); }
      P.update(t, hangOf(R) > 0.88, this.roomy, a.breakDue, calmFor(a, R, 8));
    }

    headWas.copy(R.world[HEAD]);
    if (k > 0) this.stand(R, k);
    if (this.taped) {
      this.postures.ask(a, R, this.link, k, ease(0, 1, this.free));
      return k > 0;
    }
    const T = this.takes?.get(P.arms), w = T ? P.held.x : 0;
    const S = w > 0.001 ? sample(R, T!, P.age) : null;
    for (let s = 0; s < 2; s++) {
      if (S) takeArm(S, this.link, s, T!, w, P.lead, ease(0, 1, this.free)); else this.link.arms[s].clear();
    }
    return k > 0;
  }

  arms(R: Rig) { for (let s = 0; s < 2; s++) wearArm(R, this.link, s); }

  private steady(R: Rig, share: number) {
    q2.copy(R.world[HEAD]).invert().premultiply(headWas);
    turnBy(R, NECK, qa.identity().slerp(q2, share * 0.45));
    q2.copy(R.world[HEAD]).invert().premultiply(headWas);
    turnBy(R, HEAD, qa.identity().slerp(q2, (share * 0.55) / (1 - share * 0.45)));
  }

  private stand(R: Rig, k: number) {
    const P = this.plan, t = this.dt, wt = P.weight.x * k, mag = Math.abs(wt);
    const L = this.base[0], Rt = this.base[1];
    const mid = (L.x + Rt.x) / 2, half = clamp((Rt.x - L.x) / 2, 0.08, 0.2);
    const lag = clamp(this.trail.lag(wt, 7, 0.8, t), -0.6, 0.6);
    const going = Math.min(1, Math.abs(lag) * 2.5);
    const drift = (Math.sin(P.t * 0.7) * 0.6 + Math.sin(P.t * 1.3 + 1) * 0.4) * k;

    const had = R.at[HIPS].x - mid;
    R.root.x += clamp(P.weight.x * half * (this.taped ? 0.6 : 0.5) - had * (this.taped ? 0.8 : 0.5), -0.1, 0.1) * k + drift * 0.003;
    const deep = (L.z + Rt.z) / 2 + (P.weight.x > 0 ? Rt.z - L.z : L.z - Rt.z) * 0.5 * Math.abs(P.weight.x) * 0.5;
    R.root.z += clamp(deep - (L.z + Rt.z) / 2, -0.05, 0.05) * k + Math.sin(P.t * 0.53 + 2) * 0.005 * k;
    R.root.y -= 0.004 * mag + 0.006 * going;
    R.fk();

    const turnBy2 = P.turn.x * k * (1 - 0.6 * this.look), lean = P.lean.x * k, sl = P.slouch.x * k;
    tip(R, HIPS, -wt * 0.08, -0.02 * sl);
    yaw(R, HIPS, turnBy2 * 0.6);
    tip(R, SPINE, wt * 0.08 + lag * 0.05, lean * 0.5);
    tip(R, CHEST, wt * 0.04 + lag * 0.04, lean * 0.5 + sl * 0.05);
    yaw(R, SPINE, turnBy2 * 0.25); yaw(R, CHEST, turnBy2 * 0.25);
    for (let s = 0; s < 2; s++) {
      R.local[clav(s)].multiply(q.setFromAxisAngle(Z, -sx(s) * (0.03 * sl + 0.02 * wt * sx(s))));
      R.local[clav(s)].multiply(q.setFromAxisAngle(Y, sx(s) * 0.05 * sl));
    }
    R.fk(clav(0));
    this.steady(R, 0.75);

    const drag = clamp(this.drag.lag(wt, 6, 0.5, t), -0.6, 0.6);
    for (let s = 0; s < 2; s++) {
      const sg = sx(s), loaded = Math.max(0, wt * sg);
      about(R, upper(s), 0, 0, 1, wt * 0.05 + sg * loaded * 0.06 - drag * 0.12);
      about(R, upper(s), 1, 0, 0, lean + sl * 0.05 + Math.max(0, -wt * sg) * 0.05);
      R.local[fore(s)].multiply(q.setFromAxisAngle(X, Math.max(0, -wt * sg) * 0.12));
    }
    R.fk(clav(0));
    for (let s = 0; s < 2; s++) swivel(R, thigh(s), -sx(s) * Math.max(0, -wt * sx(s)) * 0.1);
  }

  feet(R: Rig, ankle: Vector3[], sole: Quaternion[], loco: Locomotion) {
    if (!this.begun) return;
    const t = this.dt, S = this.S, cs = this.cs, sn = this.sn, P = this.plan, k = ease(0, 1, this.k);
    const st = loco.carriage.stance, sh = loco.shift;
    for (let s = 0; s < 2; s++) {
      const M = this.moved[s], F = P.feet[s], sg = sx(s);
      const held = sh.busy ? sh.planted(s) || sh.keeps(s) : loco.on && st.held(s);
      this.base[s].copy(ankle[s]);
      if (this.on && held && !sh.busy && M.gone === 0) {
        const lx = sg * F.out, lz = -F.ahead;
        M.x = (lx * cs + lz * sn) * S; M.z = (lz * cs - lx * sn) * S; M.turn = -sg * F.turn; M.lift = F.lift;
      } else if (M.x || M.z || M.turn || M.lift || M.gone) {
        if (!M.gone && (!held || !loco.on || (!this.on && !this.kept && this.k <= 0))) M.gone = 1;
        if (this.on && M.gone) F.clear();
        const e = M.gone ? damp(12, t) : 0;
        M.x -= M.x * e; M.z -= M.z * e; M.turn -= M.turn * e; M.lift -= M.lift * damp(20, t);
        if (Math.abs(M.x) + Math.abs(M.z) + Math.abs(M.turn) + M.lift < 0.002) { M.x = M.z = M.turn = M.lift = M.gone = 0; }
      }
      const lx = (M.x * cs - M.z * sn) / S, lz = (M.x * sn + M.z * cs) / S;
      if (lx || lz || M.turn || M.lift) {
        p.copy(this.off[s]).applyQuaternion(sole[s]).negate().add(ankle[s]);
        p.x += lx; p.z += lz; p.y += M.lift;
        if (M.turn) sole[s].premultiply(q.setFromAxisAngle(Y, M.turn));
        ankle[s].copy(this.off[s]).applyQuaternion(sole[s]).add(p);
        this.base[s].x += lx; this.base[s].z += lz;
      }
      const want = this.on && held ? P.heel[s].x * mix(0.13, 0.04, ease(0, 0.1, F.ahead)) * k : 0;
      M.heel += (want - M.heel) * damp(12, t);
      roll(R, s, ankle[s], sole[s], M.heel);
    }
  }

  ground(floor: readonly Floor[]) {
    this.roomy = Math.abs(floor[0].drop - floor[1].drop) < 0.04 && Math.abs(floor[0].drop) < 0.05 && Math.abs(floor[1].drop) < 0.05;
  }
}
const qa = new Quaternion();
