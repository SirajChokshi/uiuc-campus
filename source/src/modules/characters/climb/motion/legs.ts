import { Quaternion, Vector3 } from 'three/webgpu';
import { bearing, type Contacts } from '../../motionfx/footing.ts';
import { clamp, damp, ease, mix } from '../../motionfx/pose.ts';
import { type Rig, foot, shin, sx, thigh, toe } from '../../rig.ts';

const X = new Vector3(1, 0, 0);
const q = new Quaternion(), q2 = new Quaternion(), sole = new Quaternion(), tq = new Quaternion(), piv = new Vector3();
const A = new Vector3(), B = new Vector3(), dir = new Vector3(), side = new Vector3(), pole = new Vector3(), u = new Vector3(), l = new Vector3(), p = new Vector3(), axis = new Vector3();
const targets = [new Vector3(), new Vector3()], soles = [new Quaternion(), new Quaternion()];
export interface Floor { readonly drop: number; readonly nx: number; readonly nz: number }
const cyc = (x: number) => ((x % 1) + 1) % 1;

class Leg {
  ox = 0; oz = 0; fx = 0; fz = 0; tx = 0; tz = 0; down = true;
  knee = new Vector3(0, 0, -1); known = false;
  floor = 0; nx = 0; nz = 0; roll = 0; free = 0; tuck = 0; fold = 0; lift = 0; reach = 0;
}

export class Legs {
  private L = [new Leg(), new Leg()];
  private len: number;
  private drop = 0;
  private rough = 0;
  soften = 0;
  extend = 0;
  private off = [new Vector3(), new Vector3()];

  constructor(R: Rig) {
    this.len = R.len(thigh(0), shin(0)) + R.len(shin(0), foot(0));
    for (let s = 0; s < 2; s++) this.off[s].subVectors(R.rest[foot(s)], R.rest[toe(s)]);
  }

  reset() { this.L = [new Leg(), new Leg()]; this.drop = 0; }
  unplan(ankle: Vector3[], ball: Vector3[], dt: number) {
    const m = damp(15, Math.max(dt, 0));
    for (let s = 0; s < 2; s++) {
      const F = this.L[s];
      F.ox -= F.ox * m; F.oz -= F.oz * m; F.tuck -= F.tuck * m; F.roll -= F.roll * m;
      F.tx = F.ox; F.tz = F.oz; F.down = true;
      ball[s].x += F.ox; ball[s].z += F.oz + F.tuck; ankle[s].x += F.ox; ankle[s].z += F.oz + F.tuck;
    }
  }
  rest() { this.drop = this.rough = 0; for (const F of this.L) { F.known = false; F.free = 0; } }

  plan(ankle: Vector3[], ball: Vector3[], c: Contacts | null, phase: number, back: boolean, px: number, pz: number, tuck: number, wide: number, dt: number, k: number) {
    for (let s = 0; s < 2; s++) {
      const F = this.L[s];
      if (c) {
        const into = cyc(phase - c.start[s]), len = c.len[s], down = bearing(c, s, phase);
        if (down) {
          F.down = true;
        } else {
          if (F.down) { F.fx = F.ox; F.fz = F.oz; F.down = false; }
          const sw = clamp((into - len) / Math.max(1e-3, 1 - len)), prog = back ? 1 - sw : sw;
          if (prog < 0.6) { F.tx = (px + sx(s) * wide) * k; F.tz = pz * k; }
          const e = ease(0.05, 0.9, prog);
          const m = damp(30, Math.max(dt, 0));
          F.ox += (F.fx + (F.tx - F.fx) * e - F.ox) * m; F.oz += (F.fz + (F.tz - F.fz) * e - F.oz) * m;
        }
      } else {
        const m = damp(10, Math.max(dt, 0));
        F.ox -= F.ox * m; F.oz -= F.oz * m; F.tx = F.ox; F.tz = F.oz; F.down = true;
      }
      const near = !c ? 0 : -Math.min(0, ball[s].z) * tuck * k;
      F.tuck += (near - F.tuck) * (F.down ? 0 : damp(near < F.tuck ? 6 : 20, Math.max(dt, 0)));
      if (!c) F.tuck -= F.tuck * damp(10, Math.max(dt, 0));
      ball[s].x += F.ox; ball[s].z += F.oz + F.tuck; ankle[s].x += F.ox; ankle[s].z += F.oz + F.tuck;
    }
  }

  fold(s: number, ankle: Vector3, ball: Vector3, swing: number, k: number, dt: number) {
    const F = this.L[s];
    const want = swing > 0 && swing < 1 ? ease(0, 0.18, swing) * (1 - ease(0.36, 0.64, swing)) * k : 0;
    F.fold += (want - F.fold) * damp(k <= 0 && swing > 0 ? 8 : 25, Math.max(dt, 0));
    if (F.fold < 1e-3) return;
    if (swing > 0) F.lift = 0.05 * (1 - ease(0.15, 0.35, swing)) - 0.06 * ease(0.25, 0.45, swing);
    const up = F.lift * F.fold;
    ankle.z -= 0.3 * F.fold; ankle.y += up; ball.z -= 0.3 * F.fold; ball.y += up;
  }

  heel(R: Rig, s: number, ankle: Vector3, soleQ: Quaternion, held: boolean, rest: number, dt: number) {
    const F = this.L[s], h = R.at[thigh(s)];
    let want = rest;
    if (held) {
      const d = h.distanceTo(ankle), over = d - this.len * 0.975;
      if (over > 0 && ankle.z > h.z) want = clamp(over * 5, 0, 0.35);
    }
    F.roll += (want - F.roll) * damp(want > F.roll ? 20 : 14, Math.max(dt, 0));
    if (F.roll < 1e-3) return;
    B.copy(this.off[s]).applyQuaternion(soleQ).negate().add(ankle);
    axis.set(1, 0, 0).applyQuaternion(soleQ); axis.y = 0; axis.normalize();
    soleQ.premultiply(q.setFromAxisAngle(axis, -F.roll));
    ankle.copy(this.off[s]).applyQuaternion(soleQ).add(B);
    R.local[toe(s)].multiply(q.setFromAxisAngle(X, F.roll));
  }

  solve(R: Rig, dt: number, floor: readonly Floor[], held0: boolean, held1: boolean, k: number) {
    const t = Math.max(dt, 0);
    let need = 0;
    for (let s = 0; s < 2; s++) {
      const F = this.L[s], f = foot(s), T = toe(s), a = R.at[f], G = floor[s];
      F.floor = G.drop; F.nx = G.nx; F.nz = G.nz;
      R.fk1(T);
      targets[s].copy(a); soles[s].copy(R.world[f]);
      this.clear(R, s, F, targets[s], soles[s], k);
      if (s ? held1 : held0) {
        const h = R.at[thigh(s)], P = targets[s], hd = Math.hypot(P.x - h.x, P.z - h.z), L = this.len * 0.985;
        need = Math.max(need, h.y - (P.y + Math.sqrt(Math.max(0.05, L * L - hd * hd))));
      }
    }
    need = clamp(need, 0, 0.08) * k;
    this.drop += (need - this.drop) * (dt < 0 ? 1 : damp(need > this.drop ? 14 : 5, t));
    if (this.drop > 1e-4) { R.root.y -= this.drop; R.fk(); }
    let rough = 0;
    for (const G of floor) if (Math.abs(G.nx) + Math.abs(G.nz) < 0.1) rough = Math.max(rough, ease(0.04, 0.12, Math.abs(G.drop)));
    this.rough += (rough - this.rough) * damp(rough > this.rough ? 12 : 3, t);
    for (let s = 0; s < 2; s++) this.leg(R, s, targets[s], soles[s], t, k, s ? held1 : held0);
  }

  private depth(F: Leg, a: Vector3, o: Vector3) {
    return F.floor - ((o.x - a.x) * F.nx + (o.z - a.z) * F.nz) - o.y;
  }

  private clear(R: Rig, s: number, F: Leg, ankle: Vector3, rot: Quaternion, k: number) {
    const f = foot(s), T = toe(s), off = this.off[s];
    const ball = piv.copy(off).applyQuaternion(rot).negate().add(ankle);
    const lift = clamp(this.depth(F, ankle, p.set(0, -R.rest[T].y, 0).applyQuaternion(rot).add(ball)) - 0.006, 0, 0.06) * k;
    ankle.y += lift; ball.y += lift;
    const heel = this.depth(F, ankle, p.set(0, -R.rest[f].y, 0.045).applyQuaternion(rot).add(ankle));
    if (heel > 0.004) {
      const arm = Math.hypot(p.x - ball.x, p.z - ball.z) + 1e-3;
      axis.set(1, 0, 0).applyQuaternion(rot); axis.y = 0; axis.normalize();
      rot.premultiply(q.setFromAxisAngle(axis, -Math.min(0.4, (heel - 0.004) / arm) * k));
      ankle.copy(off).applyQuaternion(rot).add(ball);
    }
    tq.multiplyQuaternions(rot, R.local[T]);
    const tip = this.depth(F, ankle, p.set(0, -R.rest[T].y, -0.055).applyQuaternion(tq).add(ball));
    if (tip > 0.004) R.local[T].multiply(q.setFromAxisAngle(X, Math.min(0.6, (tip - 0.004) / 0.055) * k));
  }

  private leg(R: Rig, s: number, target: Vector3, rot: Quaternion, dt: number, k: number, held: boolean) {
    const F = this.L[s], a = thigh(s), b = shin(s), c = foot(s), o = R.at[a];
    F.free += ((held ? 0 : 1) - F.free) * damp(held ? 30 : 20, dt);
    const l1 = R.len(a, b), l2 = R.len(b, c);
    dir.subVectors(R.at[c], o).normalize();
    side.subVectors(R.at[b], o); side.addScaledVector(dir, -side.dot(dir));
    const bend = side.length();
    A.subVectors(target, o);
    const full = l1 + l2;
    let d = clamp(A.length(), 0.15, full * 0.998);
    const knee = full * 0.955, room = full * 0.995 - knee;
    if (d > knee) d = mix(d, knee + room * (1 - Math.exp(-(d - knee) / room)), Math.max(F.free, 0.6) * k * (1 - 0.7 * this.extend));
    const bendMost = full * mix(1, 0.95, this.soften * k * F.free * ease(0.1, 0.4, target.z - o.z));
    if (this.soften > 1e-3 && d > bendMost - 0.04) d = mix(d, bendMost - 0.04 + 0.04 * (1 - Math.exp(-(d - bendMost + 0.04) / 0.04)), ease(0, 0.3, this.soften));
    if (F.known && dt > 0 && this.rough > 0.01) {
      const most = (held ? 0.5 : 0.35) * dt + 2.5 * dt * (1 - ease(0.85, 0.95, d / full));
      d = mix(d, clamp(d, F.reach - most, F.reach + most), this.rough * k);
    }
    F.reach = d;
    A.normalize();
    pole.set(sx(s) * 0.12, 0, -1).applyQuaternion(rot); pole.y *= 0.3;
    pole.addScaledVector(A, -pole.dot(A)).normalize();
    side.addScaledVector(A, -side.dot(A));
    if (bend > 1e-4) side.normalize(); else side.copy(pole);
    side.lerp(pole, (1 - ease(0.01, 0.06, bend)) * 0.8 * k).normalize();
    if (!F.known || dt <= 0) { if (!F.known) F.knee.copy(side); F.known = true; }
    else {
      F.knee.addScaledVector(A, -F.knee.dot(A));
      if (F.knee.lengthSq() < 1e-6) F.knee.copy(side);
      F.knee.normalize();
      const gap = F.knee.angleTo(side);
      F.knee.lerp(side, 1 - (1 - damp(40, dt)) * ease(0.08, 0.4, gap) * k).normalize();
    }
    B.copy(F.knee).addScaledVector(A, -F.knee.dot(A)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    u.copy(A).multiplyScalar(along).addScaledVector(B, h).normalize();
    l.copy(A).multiplyScalar(d - along).addScaledVector(B, -h).normalize();
    p.subVectors(R.at[b], o).normalize();
    R.setWorld(a, q.setFromUnitVectors(p, u).multiply(R.world[a]));
    R.fk1(b); R.fk1(c);
    p.subVectors(R.at[c], R.at[b]).normalize();
    R.setWorld(b, q2.setFromUnitVectors(p, l).multiply(R.world[b]));
    R.fk1(c);
    R.setWorld(c, sole.copy(rot));
    R.fk1(toe(s));
  }
}
