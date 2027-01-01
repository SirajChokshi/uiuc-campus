import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked } from '../anims.ts';
import { NB, type Rig, foot, toe } from '../rig.ts';
import { clamp, damp, ease, wrap } from './pose.ts';

export interface Contacts { start: [number, number]; len: [number, number] }

const q = new Quaternion();
function joint(rig: Rig, data: Float32Array, row: number, b: number) {
  const o = (row * NB + b) * 8, p = new Vector3().copy(rig.rest[b]).applyQuaternion(q.fromArray(data, o));
  p.x += data[o + 4]; p.y += data[o + 5]; p.z += data[o + 6];
  return p;
}

export function contacts(rig: Rig, data: Float32Array, g: Baked): Contacts | undefined {
  const n = g.frames, per = g.clip.stride! / n, c: Contacts = { start: [0, 0], len: [0, 0] };
  for (const s of [0, 1]) {
    const T = Array.from({ length: n }, (_, f) => joint(rig, data, g.start + f, toe(s))), F = T.map((_, f) => joint(rig, data, g.start + f, foot(s)));
    const lo = Math.min(...T.map((p) => p.y)), low = Math.min(...F.map((p) => p.y));
    const on = T.map((p, f) => (T[(f + 1) % n].z - p.z) / per > 0.55 && (p.y < lo + 0.035 || F[f].y < low + 0.05));
    let best = 0;
    for (let f = 0; f < n; f++) {
      if (!on[f] || on[(f + n - 1) % n]) continue;
      let k = 0;
      while (k < n && on[(f + k) % n]) k++;
      if (k > best) { best = k; c.start[s] = f / n; }
    }
    if (best < 2) return undefined;
    c.len[s] = best / n;
  }
  return c;
}

export const bearing = (c: Contacts, s: number, phase: number) => (phase - c.start[s] + 1) % 1 < c.len[s];

export function mixed(out: Contacts, a: Baked, b: Baked, k: number) {
  const A = a.feet, B = b.feet;
  if (!A || !B || k < 0.01) return A ?? null;
  for (let s = 0; s < 2; s++) {
    const d = ((B.start[s] - A.start[s] + 1.5) % 1) - 0.5;
    out.start[s] = (A.start[s] + d * k + 1) % 1; out.len[s] = A.len[s] + (B.len[s] - A.len[s]) * k;
  }
  return out;
}

interface Lock {
  on: boolean; spent: boolean; wx: number; wz: number; yaw: number;
  ox: number; oz: number; oy: number; oyaw: number; lift: number;
  step: number; fx: number; fz: number; fy: number; fyaw: number; dur: number; high: number;
  sx: number; sy: number; sz: number; syaw: number;
}

const hold = (l: Lock, wx: number, wz: number, face: number) => { l.on = true; l.wx = wx + l.ox; l.wz = wz + l.oz; l.yaw = face + l.oyaw; };
const relax = (l: Lock, k: number) => { l.ox *= k; l.oz *= k; l.oyaw *= k; };

export class Footing {
  protected L: Lock[] = [0, 1].map(() => ({ on: false, spent: false, wx: 0, wz: 0, yaw: 0, ox: 0, oz: 0, oy: 0, oyaw: 0, lift: 0, step: 1, fx: 0, fz: 0, fy: 0, fyaw: 0, dur: 0.2, high: 0, sx: 0, sy: 0, sz: 0, syaw: 0 }));
  protected grip = 0; protected pace = 0;
  protected settle = 0;
  protected x = 0; protected z = 0; protected cs = 1; protected sn = 0; protected face = 0; protected S = 1;
  active = false;
  crisp = false;
  spin = 0;

  reset() {
    for (const l of this.L) { relax(l, 0); l.oy = 0; l.on = l.spent = false; l.lift = 0; l.step = 1; }
    this.grip = this.pace = this.settle = 0; this.active = false;
  }
  get engaged() { return this.settle > 0; }
  start(real: boolean) { if (real && this.settle <= 0) { this.grip = this.pace = 1; this.settle = 1.5; } }
  frame(x: number, z: number, face: number, S: number) { this.x = x; this.z = z; this.face = face; this.cs = Math.cos(face); this.sn = Math.sin(face); this.S = S; }
  protected wx(p: Vector3) { return this.x + (p.x * this.cs + p.z * this.sn) * this.S; }
  protected wz(p: Vector3) { return this.z + (p.z * this.cs - p.x * this.sn) * this.S; }

  carry(ball: Vector3[]) {
    for (let s = 0; s < 2; s++) {
      const l = this.L[s], was = l.on ? l.syaw - this.face : 0;
      l.ox = l.sx - this.wx(ball[s]); l.oz = l.sz - this.wz(ball[s]); l.oy = clamp(l.sy - ball[s].y - l.lift, -0.4, 0.5); l.oyaw = clamp(wrap(was), -0.6, 0.6);
      const d = Math.hypot(l.ox, l.oz);
      const most = this.crisp ? 0.4 : 0.8;
      if (d > most) { l.ox *= most / d; l.oz *= most / d; }
      l.step = 1; l.spent = false;
      if (l.on) hold(l, this.wx(ball[s]), this.wz(ball[s]), this.face);
    }
  }

  off(ball: Vector3[]) {
    this.reset();
    for (let s = 0; s < 2; s++) { this.L[s].sx = this.wx(ball[s]); this.L[s].sz = this.wz(ball[s]); this.L[s].sy = ball[s].y; }
  }

  update(dt: number, ball: Vector3[], c: Contacts | null, phase: number, stride: number, speed: number, moved: number, braking: boolean, stand: boolean, up0: boolean, up1: boolean) {
    if (dt <= 0) { if (!this.active && this.settle <= 0) for (let s = 0; s < 2; s++) { this.L[s].sx = this.wx(ball[s]); this.L[s].sz = this.wz(ball[s]); this.L[s].sy = ball[s].y; } return; }
    if (c) {
      this.pace += (Math.min(4, moved / Math.max(speed * dt, 1e-4)) - this.pace) * damp(25, dt);
      this.grip = this.pace > 0.3 && this.pace < 3.5 ? Math.min(1, this.grip + dt * 20) : Math.max(0, this.grip - dt * 3);
      this.settle = this.grip > 0.5 ? 1.5 : Math.max(0, this.settle - dt * 5);
    } else this.settle = stand ? Math.max(0, this.settle - dt) : 0;
    const first = Math.hypot(this.L[1].ox, this.L[1].oz) > Math.hypot(this.L[0].ox, this.L[0].oz) + 0.04 ? 1 : 0;
    let sum = 0;
    for (let i = 0; i < 2; i++) {
      const s = (first + i) % 2, l = this.L[s], o = this.L[1 - s], wx = this.wx(ball[s]), wz = this.wz(ball[s]);
      if (l.on) { l.ox = l.wx - wx; l.oz = l.wz - wz; l.oyaw = clamp(wrap(l.yaw - this.face), -0.6, 0.6); }
      const off = Math.hypot(l.ox, l.oz);
      if (c) {
        l.step = 1;
        const skim = braking && (l.on || ball[s].y < 0.06);
        const whirl = this.crisp && this.spin > 8;
        const down = this.grip > 0.5 && !whirl && ((skim && !this.crisp) || bearing(c, s, phase));
        if (!down) l.spent = false;
        if (down && !l.on && !l.spent) hold(l, wx, wz, this.face);
        else if (l.on && (!down || off > (this.crisp ? 0.2 : 0.3) || Math.hypot(wx + l.ox - this.x, wz + l.oz - this.z) > (this.crisp ? 0.6 : 0.72) * this.S)) { l.on = false; l.spent = down; }
        if (!l.on) { relax(l, Math.exp(-dt * (this.crisp ? 22 : clamp((5 * speed) / (stride * this.S) + 4, 7, 15)))); l.lift += (Math.min(0.07, off * 0.35) - l.lift) * damp(20, dt); }
        else l.lift *= Math.exp(-dt * 25);
        l.oy *= Math.exp(-dt * (l.on ? 25 : 16));
      } else if (this.settle > 0) {
        l.spent = false;
        if (l.step < 1) {
          l.step = Math.min(1, l.step + dt / l.dur);
          const k = 1 - ease(0, 1, l.step);
          l.oy = l.fy * (1 - ease(0, 0.95, l.step));
          l.ox = l.fx * k; l.oz = l.fz * k; l.oyaw = l.fyaw * k;
          l.lift = l.step < 1 ? Math.sin(Math.PI * l.step) * l.high : 0;
          if (l.step >= 1) hold(l, wx, wz, this.face);
        } else if (l.oy > 0.1 && o.step >= 1) this.stepHome(l, off);
        else if ((s ? up1 : up0) || off > 0.85 || (l.oy > 0.05 && !l.on)) { l.on = false; relax(l, Math.exp(-dt * 12)); l.oy *= Math.exp(-dt * 12); l.lift *= Math.exp(-dt * 15); }
        else {
          l.lift = 0; l.oy *= Math.exp(-dt * 15);
          if (!l.on) hold(l, wx, wz, this.face);
          if (off > 0.06 && o.step >= 1) this.stepHome(l, off);
        }
        if (off > 0.06 || l.step < 1 || !l.on) this.settle = Math.max(this.settle, 0.3);
      } else { l.on = l.spent = false; l.step = 1; const k = Math.exp(-dt * 12); relax(l, k); l.oy *= k; l.lift *= k; }
      l.sx = wx + l.ox; l.sz = wz + l.oz; l.sy = ball[s].y + l.oy + l.lift; l.syaw = this.face + l.oyaw;
      sum += Math.abs(l.ox) + Math.abs(l.oz) + Math.abs(l.oy) + Math.abs(l.oyaw) * 0.1 + l.lift;
    }
    this.active = sum > 0.002;
  }

  private stepHome(l: Lock, off: number) {
    l.on = false; l.step = 0; l.fx = l.ox; l.fz = l.oz; l.fy = l.oy; l.fyaw = l.oyaw; l.lift = 0;
    l.dur = this.crisp ? clamp(0.13 + off * 0.15, 0.14, 0.19) : clamp(0.15 + off * 0.3, 0.17, 0.28); l.high = clamp(off * 0.35, 0.04, 0.09) * (1 - 0.6 * ease(0.05, 0.2, l.oy));
  }

  apply(s: number, ankle: Vector3, ball: Vector3) {
    const l = this.L[s];
    if (l.oyaw) {
      const dx = ankle.x - ball.x, dz = ankle.z - ball.z, c = Math.cos(l.oyaw), n = Math.sin(l.oyaw);
      ankle.x = ball.x + dx * c + dz * n; ankle.z = ball.z + dz * c - dx * n;
    }
    ankle.x += (l.ox * this.cs - l.oz * this.sn) / this.S; ankle.z += (l.ox * this.sn + l.oz * this.cs) / this.S; ankle.y += l.lift + Math.max(l.oy, -Math.max(0, Math.min(ball.y - 0.035, ankle.y - 0.08)));
    return l.oyaw;
  }
}
