import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Take } from '../../characters/melee/clips.ts';
import { travelled, type Library } from '../../characters/melee/library.ts';
import { clamp, damp, ease, mix } from '../../characters/motionfx/pose.ts';
import { HEAD, Rig, toe } from '../../characters/rig.ts';
import type { Spot } from '../entry-stance/feet.ts';

export interface Glide { far: number; over: number }
export type Carried = BrawlMove & { glide?: Glide };

const N = 48;
const sample = (a: Float32Array, u: number) => {
  const x = clamp(u) * N, i = Math.min(N - 1, Math.floor(x));
  return a[i] + (a[i + 1] - a[i]) * (x - i);
};
const track = () => new Float32Array(N + 1);

interface Evasion {
  meet: number;
  steps?: { gone: Float32Array; up: Float32Array }[];
}
const evasions = new WeakMap<Take, Evasion>();

function evasionOf(k: Take, joints: ArrayLike<number>, side: number): Evasion {
  let e = evasions.get(k);
  if (e) return e;
  const r = new Rig(joints), off = track(), tr = side ? k.travel : undefined;
  k.pose(r, 0);
  const h0 = r.at[HEAD].clone(), f0 = [r.at[toe(0)].clone(), r.at[toe(1)].clone()];
  const steps = [0, 1].map(() => ({ gone: track(), up: track() }));
  let top = 0, best = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    k.pose(r, u);
    off[i] = r.at[HEAD].distanceTo(h0);
    if (off[i] > best) { best = off[i]; top = i; }
    if (tr) for (let s = 0; s < 2; s++) {
      const b = r.at[toe(s)];
      steps[s].gone[i] = ((b.x - f0[s].x) * side) / tr.dist + travelled(tr.from, tr.to, u * k.dur);
      steps[s].up[i] = Math.max(0, b.y - f0[s].y);
    }
  }
  let at = top;
  if (tr) while (at < N && off[at + 1] > best * 0.9) at++;
  e = { meet: clamp((at / N) * k.dur, k.dur * 0.15, k.dur * 0.7) };
  if (tr) {
    for (const st of steps) {
      let g = 0;
      for (let i = 0; i <= N; i++) {
        g = Math.max(g, clamp((st.gone[i] - 0.02) / 0.96));
        st.gone[i] = i === N ? 1 : g;
        if (st.up[i] < 0.006) st.up[i] = 0;
      }
    }
    e.steps = steps;
  }
  evasions.set(k, e);
  return e;
}

export interface Evasive { src: Take; steps: NonNullable<Evasion['steps']>; glide: Glide; clock(t: number): number }
const evasive = new WeakMap<BrawlMove, Evasive>();
export const evasiveOf = (m: BrawlMove | null) => (m ? evasive.get(m) : undefined);

export function evade(lib: Library, m: Carried, k: Take, name: string, peak: number): Take {
  evasive.delete(m);
  if (m.impact === undefined || k.loop || k.dur <= 0) return k;
  const side = name === 'slip_left' ? -1 : name === 'slip_right' ? 1 : 0;
  const e = evasionOf(k, lib.joints, side), D = Math.max(0.05, m.seconds), I = clamp(peak, 0.02, D - 0.02), P = e.meet;
  const clock = (t: number) => (t < I ? (clamp(t / I) * P) : P + clamp((t - I) / (D - I)) * (k.dur - P));
  const take: Take = { ...k, dur: D, windup: 0, impact: I, travel: undefined, pose: (r, u) => k.pose(r, clock(u * D) / k.dur) };
  if (e.steps && m.glide) evasive.set(m, { src: k, steps: e.steps, glide: m.glide, clock });
  return take;
}

export class Bound {
  on: Evasive | null = null;
  private gx = 0; private gz = 0; private tx = 0; private tz = 0;
  private fx = [0, 0]; private fz = [0, 0]; private u0 = [0, 0];
  x = [0, 0]; z = [0, 0]; up = [0, 0];
  hx = 0; hz = 0;

  begin(e: Evasive, f: readonly { x: number; z: number; up: number }[]) {
    this.on = e; this.gx = this.gz = this.tx = this.tz = this.hx = this.hz = 0;
    for (let s = 0; s < 2; s++) { this.fx[s] = this.x[s] = f[s].x; this.fz[s] = this.z[s] = f[s].z; this.u0[s] = this.up[s] = f[s].up; }
  }

  run(t: number, dx: number, dz: number) {
    const e = this.on!, G = e.glide, c = e.clock(Math.max(0, t)), u = c / e.src.dur;
    if (t <= G.over + 0.02) {
      this.gx += dx; this.gz += dz;
      const v = 1 - clamp(t / G.over), share = 1 - v * v;
      if (share > 0.05) {
        const all = Math.hypot(this.gx, this.gz) / share, k = (Math.min(all, G.far * 1.1) / (all || 1)) / share;
        this.tx = this.gx * k; this.tz = this.gz * k;
      }
    }
    for (let s = 0; s < 2; s++) {
      const st = e.steps[s], g = sample(st.gone, u);
      this.x[s] = this.fx[s] + this.tx * g; this.z[s] = this.fz[s] + this.tz * g;
      this.up[s] = sample(st.up, u) + this.u0[s] * (1 - ease(0, 0.12, t));
    }
    const tr = e.src.travel!, w = travelled(tr.from, tr.to, c);
    this.hx = this.tx * w - this.gx; this.hz = this.tz * w - this.gz;
    const l = Math.hypot(this.hx, this.hz), most = 0.16;
    if (l > most) { this.hx *= most / l; this.hz *= most / l; }
  }
}

interface Loop { x: number[]; z: number[]; along: Float32Array[]; up: Float32Array[]; lifts: number[]; stride: number; root: number; swing: boolean }
const loops = new WeakMap<Take, Loop>();
const WAYS: [string, number, number][] = [['step_left', -1, 0], ['step_right', 1, 0], ['step_forward', 0, -1], ['step_back', 0, 1]];

function loopOf(k: Take, joints: ArrayLike<number>, dx: number, dz: number): Loop {
  let L = loops.get(k);
  if (L) return L;
  const r = new Rig(joints), M = 96;
  L = { x: [0, 0], z: [0, 0], along: [new Float32Array(M), new Float32Array(M)], up: [new Float32Array(M), new Float32Array(M)], lifts: [0, 0], stride: (k.speed ?? 1.2) * k.dur, root: 0, swing: false };
  const low = [9, 9];
  for (let i = 0; i < M; i++) {
    k.pose(r, i / M); L.root += r.root.y / M;
    for (let s = 0; s < 2; s++) {
      const b = r.at[toe(s)];
      L.x[s] += b.x / M; L.z[s] += b.z / M; L.along[s][i] = b.x * dx + b.z * dz; L.up[s][i] = b.y; low[s] = Math.min(low[s], b.y);
    }
  }
  for (let s = 0; s < 2; s++) for (let i = 0; i < M; i++) {
    L.along[s][i] -= L.x[s] * dx + L.z[s] * dz;
    L.up[s][i] -= low[s];
    if (L.up[s][i] > 0.03) L.swing = true;
  }
  for (let s = 0; s < 2; s++) {
    const u = L.up[s], i = u.findIndex((v, j) => v <= 0.01 && u[(j + 1) % M] > 0.01);
    L.lifts[s] = Math.max(0, i) / M;
  }
  loops.set(k, L);
  return L;
}
const cyc = (a: Float32Array, u: number) => {
  const M = a.length, x = (((u % 1) + 1) % 1) * M, i = Math.floor(x) % M;
  return mix(a[i], a[(i + 1) % M], x - Math.floor(x));
};

export class Pins {
  private x = [0, 0]; private z = [0, 0]; private ox = [0, 0]; private oz = [0, 0];
  private down = [false, false];
  begin(o: Spot, s: number, x: number, z: number, wx: number, wz: number) {
    this.x[s] = o.wx(x, z); this.z[s] = o.wz(x, z); this.down[s] = true;
    this.ox[s] = x - wx; this.oz[s] = z - wz;
  }
  hold(o: Spot, s: number, x: number, z: number, up: number, dt: number, out: { x: number; z: number }, most = 0.22) {
    const down = up < (this.down[s] ? 0.016 : 0.01);
    if (down && !this.down[s]) { this.x[s] = o.wx(x + this.ox[s], z + this.oz[s]); this.z[s] = o.wz(x + this.ox[s], z + this.oz[s]); }
    this.down[s] = down;
    if (down) {
      let ox = o.lx(this.x[s], this.z[s]) - x, oz = o.lz(this.x[s], this.z[s]) - z;
      const l = Math.hypot(ox, oz);
      if (l > most) { ox *= most / l; oz *= most / l; this.x[s] = o.wx(x + ox, z + oz); this.z[s] = o.wz(x + ox, z + oz); }
      this.ox[s] = ox; this.oz[s] = oz;
    } else {
      const d = 1 - damp(Math.min(18, 400 * (up - 0.01)), dt);
      this.ox[s] *= d; this.oz[s] *= d;
    }
    out.x = this.ox[s]; out.z = this.oz[s];
  }
}

export class Stride {
  phase = 0;
  x = [0, 0]; z = [0, 0]; up = [0, 0];
  root = 0;
  private dx = 0; private dz = -1; private len = 1; private age = 0;

  static has(lib: Library, k: Take | undefined) {
    if (!k?.speed || !k.recorded) return false;
    const w = WAYS.find(([n]) => lib.get(n) === k);
    return !!w && loopOf(k, lib.joints, w[1], w[2]).swing;
  }

  run(lib: Library, one: Take, vx: number, vz: number, moved: number, dt: number, fresh: boolean) {
    const get = (i: number) => {
      const k = lib.get(WAYS[i][0]) ?? one, w = WAYS.find(([n]) => lib.get(n) === k) ?? WAYS[i];
      return loopOf(k, lib.joints, w[1], w[2]);
    };
    const A = get(vx < 0 ? 0 : 1), B = get(vz < 0 ? 2 : 3), sp = Math.hypot(vx, vz) || 1;
    const ahead = Math.abs(vz) / (Math.abs(vx) + Math.abs(vz) || 1);
    const k = fresh ? 1 : damp(14, dt);
    this.dx += (vx / sp - this.dx) * k; this.dz += (vz / sp - this.dz) * k;
    const l = Math.hypot(this.dx, this.dz);
    if (l < 0.2) { this.dx = vx / sp; this.dz = vz / sp; } else { this.dx /= l; this.dz /= l; }
    this.len += (clamp(0.45 + 0.55 * (sp / 1.2), 0.6, 1.25) - this.len) * (fresh ? 1 : damp(8, dt));
    const stride = mix(A.stride, B.stride, ahead) * this.len;
    if (fresh) {
      const lead = (A.x[0] - A.x[1]) * this.dx + (A.z[0] - A.z[1]) * this.dz > 0 ? 0 : 1;
      this.phase = (ahead < 0.5 ? A : B).lifts[lead]; this.age = 0;
    }
    this.age += dt;
    this.phase = (this.phase + Math.min(moved, 0.2) / stride) % 1;
    this.root = mix(A.root, B.root, ahead);
    for (let s = 0; s < 2; s++) {
      const a = mix(cyc(A.along[s], this.phase), cyc(B.along[s], this.phase), ahead) * this.len;
      this.x[s] = mix(A.x[s], B.x[s], ahead) + this.dx * a;
      this.z[s] = mix(A.z[s], B.z[s], ahead) + this.dz * a;
      this.up[s] = mix(cyc(A.up[s], this.phase), cyc(B.up[s], this.phase), ahead) * Math.min(1, this.len + 0.2) * ease(0, 0.08, this.age);
    }
  }
}
