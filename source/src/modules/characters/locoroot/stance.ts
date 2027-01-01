import { Quaternion, Vector3 } from 'three/webgpu';
import { bearing, type Contacts } from '../motionfx/footing.ts';
import { clamp, damp, ease, mix, wrap } from '../motionfx/pose.ts';
import { type Rig, foot, shin, thigh, toe } from '../rig.ts';

interface Foot {
  held: boolean;
  spent: boolean;
  early: number;
  fix: boolean;
  x: number; z: number; yaw: number; hy: number;
  o: Vector3; oyaw: number; t: number; dur: number; arc: number; lift: number; air: number;
  m: Vector3; mv: Vector3; sx: number; sz: number; syaw: number; face: number; rot: Quaternion; ro: Quaternion; rt: number;
}

const UP = new Vector3(0, 1, 0), q = new Quaternion(), ref = new Vector3(), P = new Vector3(), dir = new Vector3(), dv = new Vector3(), qq = new Quaternion();
const make = (): Foot => ({ held: false, spent: false, early: 0, fix: false, x: 0, z: 0, yaw: 0, hy: 0, o: new Vector3(), oyaw: 0, t: 1, dur: 1, arc: 0, lift: 0, air: 1, m: new Vector3(), mv: new Vector3(), sx: 0, sz: 0, syaw: 0, face: 0, rot: new Quaternion(), ro: new Quaternion(), rt: 1 });
const smax = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const cyc = (p: number) => ((p % 1) + 1) % 1;

function headingOf(r: Quaternion) { dir.set(1, 0, 0).applyQuaternion(r); return Math.atan2(-dir.z, dir.x); }

export class Stance {
  private F = [make(), make()];
  private x = 0; private z = 0; private cs = 1; private sn = 0; private S = 1;
  private floor: number; private leg: number; private drop = 0; private soft = [0, 0];
  private on = false; private known = false; private off = [new Vector3(), new Vector3()]; private own = [0, 0];
  private lent = [new Vector3(), new Vector3()];
  outward = 0;
  grip = 1;
  clear = 0;
  private gone = 9;

  constructor(r: Rig) {
    this.floor = r.rest[toe(0)].y; this.leg = r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0));
    for (let s = 0; s < 2; s++) this.off[s].subVectors(r.rest[foot(s)], r.rest[toe(s)]);
  }
  get engaged() { return this.on; }
  held(s: number) { return this.F[s].held; }
  at(s: number) { return this.F[s].m; }
  sunk(d: number) { if (d > 0) this.drop = d; }

  private frame(x: number, z: number, face: number, S: number) { this.x = x; this.z = z; this.cs = Math.cos(face); this.sn = Math.sin(face); this.S = S; }
  private wx(p: Vector3) { return this.x + (p.x * this.cs + p.z * this.sn) * this.S; }
  private wz(p: Vector3) { return this.z + (p.z * this.cs - p.x * this.sn) * this.S; }
  private local(wx: number, y: number, wz: number, o: Vector3) { const dx = (wx - this.x) / this.S, dz = (wz - this.z) / this.S; return o.set(dx * this.cs - dz * this.sn, y, dx * this.sn + dz * this.cs); }
  private mark(f: Foot, p: Vector3, yaw: number) { f.m.copy(p); f.sx = this.wx(p); f.sz = this.wz(p); f.syaw = yaw; }

  private settle = 0; private adrift = false;
  get lost() { return !this.known; }
  letGo() { if (!this.adrift) { this.reset(); this.settle = 0.25; this.adrift = true; } }

  reset() { this.F = [make(), make()]; this.on = this.known = false; this.drop = 0; this.soft = [0, 0]; this.gone = 9; this.settle = 0; this.adrift = false; }

  private hold(f: Foot, y: number) {
    f.held = true; f.fix = f.spent = false; f.x = f.sx; f.z = f.sz; f.yaw = f.syaw; f.hy = f.m.y - y;
    f.o.set(0, 0, 0); f.oyaw = f.air = f.lift = 0; f.mv.set(0, 0, 0);
  }
  private swing(f: Foot, from: Vector3, b: Vector3, y: number, yaw: number, dur: number, fix = false) {
    f.o.set(from.x - b.x, from.y - y, from.z - b.z); f.oyaw = clamp(wrap(yaw), -1.4, 1.4);
    const far = Math.hypot(f.o.x, f.o.z);
    f.held = f.spent = false; f.fix = fix; f.t = 0;
    f.dur = clamp(dur, clamp(0.08 + far * 0.3, 0.09, 0.2), 0.5);
    f.arc = fix ? clamp(0.05 + far * 0.15, 0.055, 0.1) * (1 - 0.75 * ease(0.06, 0.2, f.o.y)) : clamp((far - 0.1) * 0.1, 0, 0.03);
    f.lift = 0;
  }

  see(spots: Vector3[], sole: Quaternion[], keep0: boolean, keep1: boolean, x: number, z: number, face: number, S: number, dt: number) {
    this.frame(x, z, face, S);
    for (let s = 0; s < 2; s++) {
      const f = this.F[s], p = spots[s], keep = s ? keep1 : keep0;
      if (dt > 0 && this.known) f.mv.subVectors(p, f.m).divideScalar(dt).clampLength(0, 8); else f.mv.set(0, 0, 0);
      this.mark(f, p, face + headingOf(sole[s])); f.rot.copy(sole[s]); f.face = face; f.rt = 1;
      f.held = keep; f.fix = f.spent = false; f.x = f.sx; f.z = f.sz; f.yaw = f.syaw; f.hy = 0; f.air = keep ? 0 : 0.06; f.o.set(0, 0, 0);
    }
    this.known = true; this.on = false; this.drop = 0; this.soft[0] = this.soft[1] = 0; this.gone = 9;
  }

  release(ankle: Vector3[], dt: number) {
    if (this.on) { this.on = false; this.gone = 0; }
    this.known = false;
    if (this.gone > 0.2) return false;
    this.gone += Math.max(dt, 0);
    const k = 1 - ease(0, 0.15, this.gone);
    for (let s = 0; s < 2; s++) ankle[s].addScaledVector(this.lent[s], k);
    return k > 0;
  }

  update(R: Rig, ankle: Vector3[], ball: Vector3[], sole: Quaternion[], c: Contacts | null, phase: number, back: boolean, period: number, dt: number, x: number, z: number, face: number, S: number, joined: boolean, ahead: number, hot: number) {
    const first = !this.known, took = !this.on && this.known;
    this.on = this.known = true;
    this.frame(x, z, face, S);
    const per = clamp(period, 0.3, 2.5);
    if (took) joined = true;
    const eased = 1 - ease(0, 0.25, this.settle);
    this.settle = Math.max(0, this.settle - Math.max(dt, 0)); this.adrift = false;
    if (first) joined = false;
    const still = !c, floor = this.floor;
    if (!still && this.outward) for (let s = 0; s < 2; s++) { ball[s].x += this.outward; ankle[s].x += this.outward; }
    if (Math.abs(ahead) > 1e-3) for (let s = 0; s < 2; s++) {
      q.setFromAxisAngle(UP, ahead); ball[s].applyQuaternion(q); ankle[s].applyQuaternion(q);
      sole[s].premultiply(q.setFromAxisAngle(UP, ahead * 0.8));
    }
    let need = 0;
    const err = (s: number) => Math.hypot(this.F[s].sx - this.wx(ball[s]), this.F[s].sz - this.wz(ball[s])) / S;
    const lead = still && !first && err(1) > err(0) + 0.02 ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      const s = (lead + i) % 2, f = this.F[s], o = this.F[1 - s], b = ball[s], rel = headingOf(sole[s]);
      const ay = Math.max(b.y, floor * 0.75), low = still ? b.y : clamp(b.y, floor * 0.75, floor + 0.07);
      let down = true, left = 1;
      if (c) {
        const into = cyc(phase - c.start[s]), L = c.len[s];
        down = bearing(c, s, phase);
        const rem = down ? (back ? into : L - into) : back ? into - L : 1 - into;
        left = rem * per;
        if (f.held && !down && f.early > 0 && !joined) { f.early -= dt; down = true; left += L * per; } else f.early = 0;
      } else f.early = 0;
      if (first) { f.held = f.fix = f.spent = false; f.o.set(0, 0, 0); f.mv.set(0, 0, 0); f.oyaw = f.arc = f.lift = f.early = 0; f.t = f.dur = f.air = f.rt = 1; }
      if (first) { this.mark(f, b, face + rel); f.rot.copy(sole[s]); f.face = face; if (down) this.hold(f, low); }
      const own = R.at[thigh(s)].distanceTo(ankle[s]);

      if (took) f.hy = f.m.y - low;
      const turned = f.held ? wrap(f.face - face) : 0;
      if (!f.held && joined) {
        ref.copy(f.m).addScaledVector(f.mv, Math.min(dt, 0.03) * 0.6); ref.y = Math.max(ref.y, floor * 0.75);
        const off = Math.hypot(ref.x - b.x, ref.z - b.z), dy = f.syaw - f.face - rel, air = f.air;
        if (down && off < (still ? 0.06 : 0.14) && ref.y < low + 0.05) { this.mark(f, ref, f.syaw + wrap(face - f.face)); this.hold(f, low); }
        else {
          if (down && !still && left < 0.16) { this.swing(f, ref, b, ay, dy, Math.min(0.35, left + 0.2)); f.spent = true; f.lift = 0.05; }
          else if (down) this.swing(f, ref, b, low, dy, clamp(0.09 + off * 0.35 + Math.max(0, ref.y - 0.1) * 0.25, 0.1, clamp(left * 0.8, 0.13, 0.22)), true);
          else this.swing(f, ref, b, ay, dy, left);
          f.air = Math.max(air, ref.y > floor + 0.04 ? 0.08 : 0);
          f.t = -dt * 0.5;
        }
      } else if (f.fix && !down) {
        ref.copy(f.m).addScaledVector(f.mv, Math.min(dt, 0.03) * 0.6);
        const air = f.air;
        this.swing(f, ref, b, ay, f.syaw - f.face - rel, left); f.air = air + dt; f.t = -dt * 0.5;
      }
      if (f.held) {
        this.local(f.x, f.m.y, f.z, ref);
        const off = Math.hypot(ref.x - b.x, ref.z - b.z), dy = wrap(f.yaw - face - rel);
        if (!down) this.swing(f, ref, b, ay, dy, left * 0.95);
        else if (still) { if ((off > 0.06 || Math.abs(dy) > 0.35) && !o.fix) this.swing(f, ref, b, low, dy, clamp(0.15 + off * 0.25, 0.16, 0.24), true); }
        else {
          const h = R.at[thigh(s)];
          dv.copy(this.off[s]).applyQuaternion(sole[s]).add(ref);
          const reach = dv.distanceTo(h);
          if (off > mix(0.3, 0.24, hot) * this.grip || Math.hypot(ref.x, ref.z) > 0.66 || reach > Math.max(own + 0.06, this.leg * 1.08) || Math.abs(dy) > 1.6) {
            if (left > 0.24) this.swing(f, ref, b, low, dy, clamp(0.12 + off * 0.2, 0.13, 0.2), true);
            else if (per < 0.8 && hot < 0.3 && left < 0.08) this.swing(f, ref, b, ay, dy, 0.14);
            else { this.swing(f, ref, b, ay, dy, Math.min(0.4, left + 0.22)); f.spent = true; f.lift = 0.055; }
          }
        }
      } else if (!down && !joined) {
        f.spent = false;
        if (!f.fix && hot > 0.3 && left < 0.04 && b.y < floor + 0.035 && f.t >= f.dur * 0.8) { down = true; f.early = 0.08; }
      }

      let ryaw = 0;
      if (!f.held) {
        f.t += dt; f.air += dt;
        const u = clamp(f.t / f.dur), k = 1 - ease(0, 1, u), kh = f.fix || f.spent ? 1 - ease(0.08, 0.92, u) : k;
        const ky = 1 - (f.o.y < 0 && !f.fix ? ease(0, Math.min(0.12, f.dur), f.t) : ease(0, 1, u));
        const togo = f.fix ? f.dur - f.t : f.spent ? 1 : down ? 0 : left;
        const wander = Math.hypot(f.o.x, f.o.z);
        P.set(b.x + f.o.x * kh, (f.fix ? low : ay) + f.o.y * ky + f.arc * Math.sin(Math.PI * u), b.z + f.o.z * kh);
        ryaw = f.oyaw * k;
        const room = f.fix ? 0.045 : Math.max(f.lift, mix(0.042, 0.055, Math.max(hot, ease(0.05, 0.2, wander)))) + this.clear * ease(0.03, 0.12, togo) * ease(0.02, 0.1, f.air);
        const env = ease(0, f.spent ? 0.045 : 0.05, f.air + 0.01) * ease(0, hot > 0.5 ? 0.02 : 0.035, togo);
        if (env > 0) P.y += (smax(P.y, floor + room, 0.025) - P.y) * env * eased;
        if (down && !f.spent && (!f.fix || f.t >= f.dur)) { this.mark(f, P, face + rel + ryaw); this.hold(f, low); }
        else if (dt > 0) f.mv.subVectors(P, f.m).divideScalar(dt).clampLength(0, 10);
      }
      if (f.held) {
        f.hy *= Math.exp(-dt * 22);
        if (!still) { f.yaw += wrap(face + rel - f.yaw) * damp(9, dt); f.yaw = face + rel + clamp(wrap(f.yaw - face - rel), -1.1, 1.1); }
        this.local(f.x, low + f.hy, f.z, P); ryaw = wrap(f.yaw - face - rel);
      }
      if (dt <= 0 && !first && !f.held) P.copy(f.m);
      this.mark(f, P, face + rel + ryaw);
      f.face = face;
      sole[s].premultiply(q.setFromAxisAngle(UP, ryaw));
      if (joined) {
        f.ro.copy(sole[s]).invert().premultiply(q.copy(f.rot).premultiply(qq.setFromAxisAngle(UP, turned)));
        f.rt = 0;
      }
      if (f.rt < 1) {
        if (dt > 0) f.rt = Math.min(1, f.rt + dt / 0.14);
        sole[s].premultiply(q.identity().slerp(f.ro, 1 - ease(0, 1, f.rt)));
      }
      f.rot.copy(sole[s]);
      const A = ankle[s].copy(this.off[s]).applyQuaternion(sole[s]).add(P);
      this.own[s] = own; this.lent[s].subVectors(P, b);
      if (f.held) {
        const h = R.at[thigh(s)], hd = Math.hypot(A.x - h.x, A.z - h.z), L = clamp(Math.max(this.leg * 0.975, own), 0, this.leg * 0.998);
        need = Math.max(need, h.y - (A.y + Math.sqrt(Math.max(0.04, L * L - hd * hd))));
      }
    }
    need = Math.min(Math.max(need, 0), 0.1) * ease(0, 0.02, need);
    this.drop += (need - this.drop) * (first ? 1 : damp(need > this.drop ? 16 : 9, Math.max(dt, 0)));
    if (this.drop > 5e-4) { R.root.y -= this.drop; R.fk(); }
    for (let s = 0; s < 2; s++) {
      const f = this.F[s], A = ankle[s], h = R.at[thigh(s)];
      this.soft[s] += ((f.held ? 0 : ease(0.01, 0.08, f.m.distanceTo(ball[s]))) - this.soft[s]) * (first ? 1 : damp(20, Math.max(dt, 0)));
      if (this.soft[s] > 0.01) {
        const L = clamp(Math.max(this.leg * 0.965, this.own[s]), 0, this.leg * 0.998), knee = L - 0.05, d = dv.subVectors(A, h).length();
        if (d > knee) A.addScaledVector(dv.normalize(), (knee + 0.05 * (1 - Math.exp(-(d - knee) / 0.05)) - d) * this.soft[s] * (f.held ? 0 : 1));
      }
    }
  }
}
