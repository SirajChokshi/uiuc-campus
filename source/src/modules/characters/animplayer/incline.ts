import { Quaternion, Vector3 } from 'three/webgpu';
import type { Contact, Ground } from '../live.ts';
import type { Locomotion } from '../locoroot/locomotion.ts';
import type { Animator } from '../motion.ts';
import { mixed, type Contacts } from '../motionfx/footing.ts';
import { addBend, clamp, damp, ease, mix } from '../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, foot, fore, shin, sx, thigh, toe, upper } from '../rig.ts';

interface Underfoot { drop: number; nx: number; nz: number; cx: number; cz: number; c: Contact; found: boolean }

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), q = new Quaternion(), off = new Vector3(), turned = new Vector3(), probe: Contact = { y: 0, nx: 0, ny: 1, nz: 0 };
const cyc = (p: number) => ((p % 1) + 1) % 1;
const GAP = 0.45, RISER = 0.16;
const seg = [0, 0, 0];
const toward = (v: number, to: number, dt: number) => { v += (to - v) * damp(to > v ? 9 : 7, dt); return to === 0 && v < 0.005 ? 0 : v; };

const treadOf = (grade: number) => clamp(RISER / Math.max(Math.abs(grade), 0.2), 0.26, 0.42);
function treadsFor(step: number, grade: number, had: number) {
  const want = (step * (grade > 0 ? 0.76 : 0.82)) / treadOf(grade);
  return had && Math.abs(want - had) < 0.7 ? had : Math.max(1, Math.round(want));
}
function treadShare(step: number, rate: number, grade: number, n: number) {
  const least = clamp(rate / mix(2.9, 4.4, ease(2.2, 3.4, rate)), 0.7, 1);
  return clamp((n * treadOf(grade)) / step, least, Math.max(least, 0.92));
}

export class Incline {
  share = 1;
  private climb = 0; private descend = 0;
  private grade = 0; private read = 0; private wait = 0; private treads = 0;
  private legs = 0; private run = 0; private arms = 1;
  private ux = 0; private uz = -1; private dt = 0; private x = 0; private y = 0; private z = 0; private cs = 1; private sn = 0; private S = 1;
  private last = [NaN, NaN]; private lift = [0, 0]; private swing = [-1, -1]; private held = [true, true];
  private low = 0; private len = 0; private pace = 0; private free = [0, 0];
  private c: Contacts = { start: [0, 0], len: [0, 0] };
  private loco: Locomotion | null = null;

  private get on() { return Math.max(this.climb, this.descend); }

  private reset() {
    this.climb = this.descend = this.grade = this.read = this.wait = this.treads = this.legs = this.low = 0; this.share = 1;
    this.last[0] = this.last[1] = NaN; this.lift[0] = this.lift[1] = 0;
  }

  private measure(ground: Ground, x: number, y: number, z: number, lead: number) {
    let at = lead - 1.5 * GAP, h = y, tilted = false;
    if (ground(x + this.ux * at, y, z + this.uz * at, probe)) { h = probe.y; tilted = probe.ny < 0.97; }
    for (let i = 0; i < 3; i++) {
      at += GAP;
      const was = h;
      if (ground(x + this.ux * at, h, z + this.uz * at, probe) && Math.abs(probe.y - h) < 0.42) { h = probe.y; tilted ||= probe.ny < 0.97; }
      seg[i] = (h - was) / GAP;
    }
    const a = seg[0], b = seg[1], c = seg[2], mid = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
    if (Math.abs(mid) < 0.16) return tilted && Math.abs(b) > 0.2 && b * (a + c) > 0.01 ? b : 0;
    return tilted ? mid : (mid + (a + b + c) / 3) / 2;
  }

  sense(a: Animator, loco: Locomotion | null, dt: number, jump: boolean, x: number, y: number, z: number, dx: number, dz: number, face: number, ground: Ground | null, free: boolean) {
    this.loco = loco;
    if (jump) this.reset();
    this.dt = jump ? 0 : Math.max(dt, 0);
    const t = this.dt;
    if (t <= 0) return;
    const g = a.moving ? a.gaits : null, moved = Math.hypot(dx, dz);
    if (moved > 1e-3) { this.ux = dx / moved; this.uz = dz / moved; }
    const going = !!g && !!ground && free && !a.reverse && !loco?.yielding && -(this.ux * Math.sin(face) + this.uz * Math.cos(face)) > 0.6;
    if (going) {
      if ((this.wait -= t) <= 0) { this.wait = 0.06; this.read = clamp(this.measure(ground!, x, y, z, clamp(a.speed * 0.15, 0.15, 0.6)), -0.8, 0.8); }
    } else this.read = this.wait = 0;
    if (this.on === 0 && this.legs === 0 && this.share === 1 && this.read === 0) return;
    const steep = ease(0.16, 0.4, Math.abs(this.read));
    if (steep > 0) {
      if (this.read * this.grade <= 0) { this.grade = this.read; this.treads = 0; } else this.grade += (this.read - this.grade) * damp(6, t);
    }
    const c0 = this.read > 0 ? steep : 0, d0 = this.read < 0 ? steep : 0;
    this.climb = toward(this.climb, c0, t); this.descend = toward(this.descend, d0, t);
    const busy = !!loco?.shift.busy, want = going && !busy ? this.on : 0;
    this.legs += (want - this.legs) * damp(busy || !g ? 14 : 6, t);
    if (want === 0 && this.legs < 0.005) this.legs = 0;
    let share = 1;
    if (g) {
      this.run += (ease(2.1, 3.2, a.vel / a.scale) - this.run) * damp(8, t);
      if (this.legs > 0 && !busy) {
        const step = (g.stride * a.scale) / 2;
        this.treads = treadsFor(step, this.grade, this.treads);
        share = mix(1, treadShare(step, Math.max(a.vel, 0.5) / step, this.grade, this.treads), this.legs);
      }
    }
    this.share += (share - this.share) * damp(12, t);
    if (share === 1 && this.share > 0.998) this.share = 1;
    if (this.on === 0) this.grade = this.treads = 0;
    if (g && this.share < 1 && !busy && !a.reverse) a.phase = cyc(a.phase + ((Math.min(a.speed, 12) / a.scale) * t / g.stride) * (1 / this.share - 1));
  }

  stride(a: Animator, R: Rig, ankle: Vector3[], ball: Vector3[], x: number, y: number, z: number, face: number, loose: boolean) {
    this.pace = Math.min(a.speed, 8) / a.size;
    this.x = x; this.y = y; this.z = z; this.cs = Math.cos(face); this.sn = Math.sin(face); this.S = a.size;
    const g = a.moving && !loose ? a.gaits : null, c = g && !a.reverse ? mixed(this.c, g.a, g.b, g.k) : null;
    for (let s = 0; s < 2; s++) {
      const into = c ? cyc(a.phase - c.start[s]) : 0;
      this.held[s] = !c || into < c.len[s];
      this.swing[s] = this.held[s] ? -1 : (into - c!.len[s]) / (1 - c!.len[s]);
    }
    const on = this.on;
    if (on === 0 && this.share === 1) return false;
    if (!this.len) this.len = R.len(thigh(0), shin(0)) + R.len(shin(0), foot(0));
    const k = on > 0 ? this.legs / on : 0, up = this.climb, dn = this.descend;
    if (g) {
      const ahead = (mix(0.1, 0.08, this.run) * up - 0.03 * dn) * k;
      for (let s = 0; s < 2; s++) {
        const d = ball[s].z * (this.share - 1) - ahead;
        const high = Math.max(0, ball[s].y - 0.2) * (0.55 * up + 0.3 * dn) * k;
        ball[s].z += d; ankle[s].z += d; ball[s].y -= high; ankle[s].y -= high;
      }
    }
    if (on > 0) {
      const lean = mix(0.15, 0.1, this.run) * up - 0.05 * dn, gaze = 0.02 * up + 0.2 * dn;
      R.root.z -= 0.02 * up - 0.01 * dn;
      addBend(R, HIPS, lean * 0.4); addBend(R, SPINE, lean * 0.35); addBend(R, CHEST, lean * 0.3);
      addBend(R, NECK, gaze * 0.4 - lean * 0.3); addBend(R, HEAD, gaze * 0.6 - lean * 0.3);
      this.arms += ((a.held || a.layer ? 0 : 1) - this.arms) * damp(10, this.dt);
      const ar = this.arms;
      if (ar > 0.01) for (let s = 0; s < 2; s++) {
        addBend(R, upper(s), (-lean * 0.7 - (0.06 * up + 0.08 * dn) * (1 - this.run)) * ar, 0, -sx(s) * (0.03 * up + 0.1 * dn) * ar);
        R.local[fore(s)].multiply(q.setFromAxisAngle(X, (0.18 * up + 0.12 * dn) * ar * (1 - this.run)));
      }
      R.fk();
    }
    return true;
  }

  follow(s: number, f: Underfoot, drop: number, p: Vector3, dt: number, live: boolean) {
    const c = f.c, sloped = live && f.found && c.ny < 0.98 && Math.abs(drop) < 0.4;
    if (sloped) {
      const wx = this.x + (p.x * this.cs + p.z * this.sn) * this.S, wz = this.z + (p.z * this.cs - p.x * this.sn) * this.S;
      drop = clamp((c.y - ((wx - f.cx) * c.nx + (wz - f.cz) * c.nz) / c.ny - this.y) / this.S, -0.4, 0.4);
      const d = drop - this.last[s];
      if (dt > 0 && Math.abs(d) < 0.04 + dt * 8) f.drop += d * ease(0.02, 0.08, 1 - c.ny);
    }
    this.last[s] = sloped ? drop : NaN;
    return drop;
  }

  hips(R: Rig, feet: Underfoot[], ankle: Vector3[], sink: number, dt: number) {
    const k = this.on;
    let need = 0;
    if (k > 0) {
      const L = this.loco, S = L?.on && !L.shift.busy && L.carriage.stance.engaged ? L.carriage.stance : null;
      for (let s = 0; s < 2; s++) {
        if (S) this.held[s] = S.held(s);
        if (!this.held[s]) continue;
        const h = R.at[thigh(s)], p = ankle[s], len = this.len * 0.96, go = this.pace * 0.08, f = feet[s];
        const hd = Math.hypot(p.x - h.x, p.z + go - h.z), at = p.y + f.drop - go * (f.nz / Math.sqrt(Math.max(0.3, 1 - f.nx * f.nx - f.nz * f.nz)));
        need = Math.max(need, h.y + sink - (at + Math.sqrt(Math.max(0.05, len * len - hd * hd))));
      }
      need = Math.min(Math.max(need, 0.02 * this.climb + 0.03 * this.descend), 0.1) * this.legs;
    }
    this.low += (need - this.low) * (dt < 0 ? 1 : damp(need > this.low ? 16 : 7, dt));
    if (this.low < 1e-3 && need === 0) this.low = 0;
    return Math.max(sink - this.low, -0.34);
  }

  height(s: number, R: Rig, f: Underfoot, p: Vector3, sole: Quaternion, up: number, w: number, was: number) {
    const k = ease(0.05, 0.2, Math.hypot(f.nx, f.nz));
    let extra = 0;
    const u = this.swing[s];
    let pivot = 0;
    if (k > 0) {
      off.subVectors(R.rest[toe(s)], R.rest[foot(s)]).applyQuaternion(sole);
      const toes = -(off.x * f.nx + off.z * f.nz) / Math.sqrt(Math.max(0.3, 1 - f.nx * f.nx - f.nz * f.nz));
      const hold = (1 - ease(0.03, 0.16, up)) * w;
      q.setFromUnitVectors(Y, turned.set(clamp(f.nx, -0.5, 0.5) * hold, 1, clamp(f.nz, -0.5, 0.5) * hold).normalize());
      turned.copy(off).applyQuaternion(q).sub(off).multiplyScalar(k);
      p.x -= turned.x; p.z -= turned.z; pivot = -turned.y + toes * k * w;
    }
    if (this.on > 0 && u >= 0 && !this.held[s]) {
      const arc = Math.sin(Math.PI * Math.pow(u, 0.75)) * mix(0.08, 0.03, this.run) * this.climb + Math.sin(Math.PI * Math.pow(u, 0.9)) * mix(0.05, 0.02, this.run) * this.descend;
      extra = (arc * this.legs * clamp(Math.abs(this.grade) / 0.5, 0.8, 1.3) / this.on) * (1 - 0.8 * ease(0.12, 0.35, up));
    }
    this.lift[s] += (extra - this.lift[s]) * (this.dt > 0 ? damp(extra > this.lift[s] ? 40 : 30, this.dt) : 0);
    this.free[s] += ((this.held[s] ? 0 : 1) - this.free[s]) * damp(this.held[s] ? 30 : 25, this.dt);
    const soft = this.free[s] * this.legs;
    if (k <= 0 && this.lift[s] < 1e-4 && soft <= 0.01) { this.lift[s] = 0; return was; }
    let out = mix(was, f.drop * w, k * (f.drop > 0 ? 1 - 0.7 * ease(0.2, 0.45, up) : 1)) + pivot + this.lift[s] * w;
    if (soft > 0.01) {
      const h = R.at[thigh(s)], d = Math.hypot(p.x - h.x, p.y + out - h.y, p.z - h.z), knee = this.len * 0.93, room = this.len * 0.06;
      if (d > knee) {
        const m = ((knee + room * (1 - Math.exp(-(d - knee) / room))) / d - 1) * soft;
        p.x += (p.x - h.x) * m; p.z += (p.z - h.z) * m; out += (p.y + out - h.y) * m;
      }
    }
    return out;
  }
}
