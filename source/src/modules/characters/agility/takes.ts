import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked, Clip } from '../anims.ts';
import { clamp, mix } from '../jumpb/curves.ts';
import { HIPS, NB, Rig, foot, hand, toe } from '../rig.ts';
import type { AgileMove } from './api.ts';
import { type AgileClip, AgileClips } from './clips.ts';
import { mirrorPose } from './figure.ts';
import { LANDINGS } from './landings.ts';
import { type Made, SLIDES } from './slides.ts';

export interface Manner {
  low?: boolean;
  air?: boolean;
  into: number; out: number;
  then?: AgileMove;
  stands?: boolean;
  leaves?: boolean;
  either?: boolean;
  absorbs?: boolean;
  springs?: boolean;
}

export const MANNERS: Partial<Record<AgileMove, Manner>> = {
  slide_enter: { low: true, into: 0.15, out: 0.2, then: 'slide_loop' },
  slide_loop: { low: true, into: 0.16, out: 0.3 },
  slide_exit_run: { low: true, leaves: true, into: 0.12, out: 0.18 },
  slide_exit_idle: { low: true, leaves: true, stands: true, into: 0.12, out: 0.2 },
  slide_jump: { low: true, air: true, springs: true, leaves: true, into: 0.1, out: 0.16 },
  slide_bonk: { low: true, leaves: true, stands: true, into: 0.1, out: 0.2 },
  land_hard: { absorbs: true, stands: true, into: 0.08, out: 0.2 },
  land_hard_run: { absorbs: true, either: true, into: 0.08, out: 0.18 },
  land_sprint: { either: true, into: 0.08, out: 0.15 },
  fall_long: { air: true, into: 0.3, out: 0.2 },
  leap_sprint_left: { air: true, into: 0.14, out: 0.16 },
  leap_sprint_right: { air: true, into: 0.14, out: 0.16 },
  wall_bump: { stands: true, into: 0.1, out: 0.18 },
};
const PLAIN: Manner = { into: 0.15, out: 0.2 };
export const mannerOf = (m: AgileMove) => MANNERS[m] ?? PLAIN;

const made = new Map<AgileMove, AgileClip>();
function clipOf(m: Made): AgileClip {
  const clip: Clip = { name: m.name, dur: m.dur, loop: !!m.loop, fade: m.fade, impact: m.impact, pose: m.pose };
  return { clip, recorded: false, impact: m.impact, takeoff: m.takeoff, land: m.land, speedIn: m.speedIn, speedOut: m.speedOut, meta: m.meta };
}
export function offer(into: AgileClips) {
  if (!made.size) for (const m of [...SLIDES, ...LANDINGS]) made.set(m.name as AgileMove, clipOf(m));
  for (const [n, c] of made) if (!into.get(n)) into.set(n, c);
}

const W = NB * 4 + 3, qa = new Quaternion(), qb = new Quaternion();
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
export { mirrorPose };

export class Take {
  readonly src: AgileClip; readonly dur: number; readonly loop: boolean;
  private n: number; private d: Float32Array;
  exit: number | undefined;
  footIn = -1;
  leads = 0;
  plants: [number, number][][] | null = null;
  skim = [0, 0];
  private feet: Float32Array;

  constructor(src: AgileClip, r: Rig) {
    const c = src.clip, m = src.meta ?? {};
    this.src = src; this.dur = Math.max(0.05, c.dur); this.loop = c.loop;
    const n = (this.n = Math.round(clamp(this.dur * (c.loop ? 30 : 60), 12, 120))), d = (this.d = new Float32Array((n + 1) * W));
    this.feet = new Float32Array((n + 1) * 6);
    for (let f = 0; f <= n; f++) {
      c.pose(r.reset(), f / n);
      for (let i = 0; i < NB; i++) r.local[i].toArray(d, f * W + i * 4);
      r.root.toArray(d, f * W + NB * 4);
    }
    if (src.recorded) this.settle(r);
    for (let f = 0; f <= n; f++) {
      this.pose(r, f / n).fk();
      for (let s = 0; s < 2; s++) { const p = r.at[foot(s)], o = f * 6 + s * 3; this.feet[o] = p.x - r.at[HIPS].x; this.feet[o + 1] = p.y; this.feet[o + 2] = p.z - r.at[HIPS].z; }
    }
    const e = num(m.phase_out);
    this.exit = e === undefined ? undefined : clamp(e);
    const fo = m.foot_out;
    this.leads = typeof fo === 'string' && /^[lr]/i.test(fo) ? (/^r/i.test(fo) ? 1 : 0) : this.footAt(0.6, 0, p0).z < this.footAt(0.6, 1, p1).z ? 0 : 1;
    const fi = m.foot_in;
    if (typeof fi === 'string' && /^[lr]/i.test(fi)) this.footIn = /^r/i.test(fi) ? 1 : 0;
    else if (Math.abs(this.feet[1] - this.feet[4]) > 0.1) this.footIn = this.feet[1] < this.feet[4] ? 0 : 1;
    if (m.plants && typeof m.plants === 'object') {
      const P = m.plants as Record<string, unknown>;
      this.plants = [P.l, P.r].map((l) => (Array.isArray(l) ? l : []).filter((w): w is number[] => Array.isArray(w) && num(w[0]) !== undefined && num(w[1]) !== undefined && w[1] > w[0]).map(([a, b]): [number, number] => [clamp(a / this.dur), clamp(b / this.dur)]));
      this.sift(r, m.root_path);
      if (!this.plants[0].length && !this.plants[1].length) this.plants = null;
    }
    if (this.loop) {
      const sum = [0, 0]; let n2 = 0;
      for (let f = 0; f < n; f += 2, n2++) { this.pose(r, f / n).fk(); for (let s = 0; s < 2; s++) sum[s] += r.at[hand(s)].y; }
      for (let s = 0; s < 2; s++) if (sum[s] / n2 < 0.14) this.skim[s] = clamp(sum[s] / n2, 0.05, 0.075);
    }
  }

  private settle(r: Rig) {
    const n = this.n, d = this.d, o = NB * 4;
    const x0 = d[o], z0 = d[o + 2], dx = d[n * W + o] - x0, dz = d[n * W + o + 2] - z0;
    if (Math.hypot(dx, dz) > 0.45 || Math.hypot(x0, z0) > 0.8) {
      const far = Math.hypot(x0, z0) > 0.8, X: number[] = [], Z: number[] = [], w = Math.max(2, Math.round(n / 6));
      for (let f = 0; f <= n; f++) {
        let sx = 0, sz = 0; const h = Math.min(w, f, n - f);
        for (let j = -h; j <= h; j++) { sx += d[(f + j) * W + o]; sz += d[(f + j) * W + o + 2]; }
        X.push(sx / (2 * h + 1) - (far ? 0 : x0)); Z.push(sz / (2 * h + 1) - (far ? 0 : z0));
      }
      for (let f = 0; f <= n; f++) { d[f * W + o] -= X[f]; d[f * W + o + 2] -= Z[f]; }
    }
    const lows: number[] = [];
    for (let f = 0; f <= n; f += 2) {
      this.pose(r, f / n).fk();
      let lo = r.at[HIPS].y - 0.1;
      for (let s = 0; s < 2; s++) lo = Math.min(lo, r.at[foot(s)].y - 0.05, r.at[toe(s)].y - 0.02);
      lows.push(lo);
    }
    const mid = lows.sort((a, b) => a - b)[lows.length >> 1];
    if (mid < -0.05) for (let f = 0; f <= n; f++) d[f * W + o + 1] -= mid;
  }

  private sift(r: Rig, path: unknown) {
    if (!this.plants || !Array.isArray(path) || path.length < 2 || !path.every((p) => Array.isArray(p) && num(p[0]) !== undefined && num(p[1]) !== undefined)) return;
    const P = path as number[][], last = P.length - 1;
    const spot = (u: number, s: number) => {
      this.pose(r, u).fk();
      const x = u * last, i = Math.min(last - 1, Math.floor(x)), k = x - i, t = r.at[toe(s)];
      return [t.x + mix(P[i][0], P[i + 1][0], k), t.z + mix(P[i][1], P[i + 1][1], k), Math.hypot(mix(P[i][0], P[i + 1][0], k), mix(P[i][1], P[i + 1][1], k))];
    };
    this.plants = this.plants.map((W, s) => W.filter(([a, b]) => {
      const A = spot(a, s), B = spot(b, s);
      return Math.hypot(B[0] - A[0], B[1] - A[1]) < 0.1 + 0.3 * Math.abs(B[2] - A[2]);
    }));
  }

  pose(r: Rig, u: number) {
    const x = clamp(u) * this.n, i = Math.min(Math.floor(x), this.n - 1), k = x - i, a = i * W, b = a + W, d = this.d, o = NB * 4;
    for (let j = 0; j < NB; j++) r.local[j].slerpQuaternions(qa.fromArray(d, a + j * 4), qb.fromArray(d, b + j * 4), k);
    r.root.set(mix(d[a + o], d[b + o], k), mix(d[a + o + 1], d[b + o + 1], k), mix(d[a + o + 2], d[b + o + 2], k));
    return r;
  }

  footAt(u: number, s: number, out: Vector3) {
    const x = clamp(u) * this.n, i = Math.min(Math.floor(x), this.n - 1), k = x - i, a = i * 6 + s * 3, b = a + 6, F = this.feet;
    return out.set(mix(F[a], F[b], k), mix(F[a + 1], F[b + 1], k), mix(F[a + 2], F[b + 2], k));
  }
  planted(u: number, s: number) { const P = this.plants?.[s]; if (P) for (const w of P) if (u >= w[0] && u <= w[1]) return true; return false; }
}

const takes = new WeakMap<AgileClip, Take>();
export function takeOf(c: AgileClip, r: Rig) {
  let t = takes.get(c);
  if (!t) takes.set(c, (t = new Take(c, r)));
  return t;
}

export function warm(lib: AgileClips, joints: ArrayLike<number>) {
  if (typeof requestIdleCallback !== 'function') return;
  const left = Object.keys(MANNERS) as AgileMove[], r = new Rig(joints);
  const next = () => {
    const m = left.shift(), c = m && lib.get(m);
    if (c) takeOf(c, r);
    if (left.length) requestIdleCallback(next, { timeout: 4000 });
  };
  requestIdleCallback(next, { timeout: 4000 });
}

const gaits = new WeakMap<Baked, Float32Array>();
const G = 32;
export function gaitFeet(b: Baked, r: Rig) {
  let F = gaits.get(b);
  if (F) return F;
  F = new Float32Array(G * 6);
  for (let f = 0; f < G; f++) {
    b.clip.pose(r.reset(), f / G); r.fk();
    for (let s = 0; s < 2; s++) { const p = r.at[foot(s)], o = f * 6 + s * 3; F[o] = p.x - r.at[HIPS].x; F[o + 1] = p.y; F[o + 2] = p.z - r.at[HIPS].z; }
  }
  gaits.set(b, F);
  return F;
}

const p0 = new Vector3(), p1 = new Vector3();
export function meet(t: Take, b: Baked, r: Rig, u0: number, u1: number, ahead: number, span: number, flipped: boolean) {
  const F = gaitFeet(b, r);
  const cost = (g: number) => {
    let sum = 0;
    for (let k = 0; k <= 3; k++) {
      const u = mix(u0, u1, k / 3), row = (g + Math.round((span * G * k) / 3)) % G;
      t.footAt(u, flipped ? 1 : 0, p0); t.footAt(u, flipped ? 0 : 1, p1);
      for (let s = 0; s < 2; s++) {
        const p = s ? p1 : p0, dy = p.y - F[row * 6 + s * 3 + 1], dz = p.z - F[row * 6 + s * 3 + 2];
        sum += (dy * dy * 1.5 + dz * dz) * (1 + k);
      }
    }
    return sum;
  };
  let best = 0, low = Infinity;
  for (let g = 0; g < G; g++) { const c = cost(g); if (c < low) { low = c; best = g / G; } }
  if (t.exit !== undefined) {
    const said = (t.exit + (flipped ? 0.5 : 0)) % 1, g = ((Math.round((said - span) * G) % G) + G) % G;
    if (cost(g) < low * 2 + 1) return (((said - ahead - span) % 1) + 1) % 1;
  }
  return (((best - ahead) % 1) + 1) % 1;
}
