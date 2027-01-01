import { Quaternion, Vector3 } from 'three/webgpu';
import type { Recorded as Clip, Touch } from './course.ts';
import { clamp, ease } from '../motionfx/pose.ts';
import { Rig, foot, hand, shin, thigh, toe, upper } from '../rig.ts';
import type { Crossing } from './api.ts';

interface V3 { x: number; y: number; z: number }
interface Spot extends Touch { u: number; at: Vector3; on: Vector3 }
interface Plan { over: boolean; height: number; near: number; depth: number; k: number; ahead: number[]; rise: number[]; spots: Spot[] }

const SIDES = [0, 1], N = 32;
const plans = [new WeakMap<Clip, Plan>(), new WeakMap<Clip, Plan>()];
const goal = new Vector3(), aim = new Vector3(), shift = new Vector3(), d = new Vector3(), turn = new Quaternion();

function sample(a: ArrayLike<number>, u: number) {
  const n = a.length - 1, x = clamp(u) * n, i = Math.min(n - 1, Math.floor(x));
  return a[i] + (a[i + 1] - a[i]) * (x - i);
}
const joint = (t: Touch) => (t.arm ? hand(t.side) : foot(t.side));

export function statedHeight(c: Clip | undefined, over: boolean) {
  const o = c?.course?.obstacle;
  return o && c?.course?.rise && o.over === over ? o.height / o.scale : 0;
}

function planOf(c: Clip, r: Rig, flipped: boolean): Plan {
  const memo = plans[+flipped], known = memo.get(c), sx = flipped ? -1 : 1;
  if (known) return known;
  const o = c.course!.obstacle!, k = o.scale, m = (v: number) => v / k;
  const P: Plan = { over: o.over, height: m(o.height), near: m(o.near), depth: m(o.depth), k, ahead: o.ahead.map(m), rise: c.course!.rise!.map(m), spots: [] };
  for (const t of o.touches) {
    const u = t.arm ? (t.from + t.to) / 2 : t.to;
    c.pose(r.reset(), u); r.fk();
    const at = r.at[joint(t)].clone();
    at.x *= sx;
    P.spots.push({ ...t, side: flipped ? 1 - t.side : t.side, u, at, on: new Vector3(0, sample(P.rise, u) + at.y / k, sample(P.ahead, u) - at.z / k) });
  }
  memo.set(c, P);
  return P;
}

function place(R: Rig, arm: boolean, s: number, to: Vector3) {
  const j = arm ? hand(s) : foot(s);
  turn.copy(R.world[j]);
  R.reach(arm ? upper(s) : thigh(s), to, arm ? 0.005 : 0.02);
  R.turnTo(j, turn);
}

const soft = (x: number, most: number) => most * Math.tanh(x / most);
const axis = new Vector3(), off = new Vector3(), high = new Vector3(), spin = new Quaternion(), UP = new Vector3(0, 1, 0);

function swivel(R: Rig, s: number, lift: number) {
  const hip = R.at[thigh(s)];
  axis.subVectors(R.at[foot(s)], hip).normalize();
  off.subVectors(R.at[shin(s)], hip); off.addScaledVector(axis, -off.dot(axis));
  high.copy(UP).addScaledVector(axis, -axis.y);
  const r = off.length(), lean = high.length();
  if (r < 0.03 || lean < 0.3 || lift <= 0) return 0;
  high.divideScalar(lean);
  const now = Math.atan2(d.crossVectors(high, off).dot(axis), high.dot(off)), c = (off.y + lift) / (r * lean);
  const want = Math.acos(clamp(c, -1, 1));
  return -Math.sign(now) * clamp(Math.abs(now) - want, 0, 0.9) * (1 - ease(2.4, 3.0, Math.abs(now)));
}

export class StatedFit {
  private c: Crossing | null = null;
  private P: Plan | null = null;
  private from: V3 = { x: 0, y: 0, z: 0 };
  private anchors: Vector3[] = [];
  private H = 0; private near = 0; private deep = 0;
  private fwd = new Float32Array(N + 1); private up = new Float32Array(N + 1);
  private tuck = SIDES.map(() => new Float32Array(N + 1));
  private twist = SIDES.map(() => new Float32Array(N + 1));
  private spare: Rig; private arm: number; private leg: number;
  u = 0; private flipped = false;
  private fade = 1;

  constructor(joints: ArrayLike<number>) {
    const r = (this.spare = new Rig(joints));
    this.arm = r.len(upper(0), upper(0) + 1) + r.len(upper(0) + 1, hand(0));
    this.leg = r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0));
  }
  get on() { return !!this.c; }
  get holding() { return !!this.c && this.fade === 1 && this.P!.spots.some((s) => s.arm && this.u >= s.from && this.u <= s.to); }

  begin(c: Crossing, clip: Clip, S: number, flipped = false) {
    this.c = null;
    if (!statedHeight(clip, c.over)) return false;
    const P = (this.P = planOf(clip, this.spare, flipped)), from = (this.from = { ...c.path(0, { x: 0, y: 0, z: 0 }) }), o = { x: 0, y: 0, z: 0 };
    const ahead = (p: V3) => (p.x - from.x) * c.dx + (p.z - from.z) * c.dz;
    const L = ahead(c.path(1, o)), endY = o.y - from.y, L0 = P.ahead[P.ahead.length - 1], endY0 = P.rise[P.rise.length - 1];
    const H = (this.H = c.edge.y - from.y), near = (this.near = ahead(c.edge)), deep = (this.deep = c.depth);
    this.c = c; this.u = 0; this.flipped = flipped; this.fade = 1;
    const ref = P.over ? clamp(near + (deep - 0.05) / 2, 0.1, Math.max(0.1, L - 0.3)) : near, ref0 = P.over ? P.near + (P.depth - 0.05) / 2 : P.near;

    this.anchors = P.spots.map((s) => {
      const x = s.at.x * S;
      if (!s.arm) return new Vector3(x, endY + (s.on.y - endY0) * S, L + (s.on.z - L0) * S);
      let f = near + (s.on.z - P.near) * S;
      if (P.over) {
        const inset = Math.min(0.08, deep / 2);
        f = deep < P.depth ? near + clamp((s.on.z - P.near) / P.depth) * deep : clamp(ref + (s.on.z - ref0) * S, near + inset, near + deep - inset);
      }
      return new Vector3(x, H + (s.on.y - P.height) * S, f);
    });

    const share = P.over ? 0.8 : 0.6;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      c.path(u, o);
      const live = P.over ? ease(0.02, 0.28, u) * (1 - ease(0.58, 0.92, u)) : ease(0.02, 0.3, u) * (1 - ease(0.62, 0.95, u));
      const f0 = sample(P.ahead, u), y0 = sample(P.rise, u);
      this.fwd[i] = clamp(((ref - ahead(o)) - (ref0 - f0)) * share, -0.4, 0.4) * live;
      const y = o.y - from.y;
      this.up[i] = (clamp(((H - y) - (P.height - y0)) * share * (P.over ? 1 : 0.8), -0.4, 0.4) + (P.height - y0) * (1 - S / P.k) * share) * live;
      if (P.over) {
        const land = ease(0.6, 0.88, u);
        this.up[i] += clamp(endY + y0 - endY0 - y, -0.3, 0.3) * land;
        this.fwd[i] += clamp(L + f0 - L0 - ahead(o), -0.3, 0.3) * land * 0.7;
      }
    }
    this.planLegs(c, clip, S);
    return true;
  }

  private planLegs(c: Crossing, clip: Clip, S: number) {
    const curves = [...this.tuck, ...this.twist], P = this.P!, r = this.spare;
    for (const l of curves) l.fill(0);
    if (!P.over || this.deep < P.depth + 0.05) return;
    const o = { x: 0, y: 0, z: 0 }, land = Math.min(0.95, ...P.spots.filter((s) => !s.arm).map((s) => s.from));
    const inside = (f: number) => f > this.near - 0.05 && f < this.near + this.deep + 0.05;
    for (let i = 1; i / N < land; i++) {
      c.path(i / N, o); clip.pose(r.reset(), i / N); r.fk();
      const f = (o.x - this.from.x) * c.dx + (o.z - this.from.z) * c.dz + this.fwd[i], top = (this.H - (o.y - this.from.y + this.up[i])) / S;
      for (const s of SIDES) {
        const to = this.flipped ? 1 - s : s, knee = r.at[shin(s)], end = r.at[foot(s)];
        let lift = 0;
        for (let j = 2; j <= 4; j++) {
          d.lerpVectors(knee, end, j / 4);
          if (inside(f - d.z * S)) lift = Math.max(lift, Math.min(0.5, (top + 0.1 - d.y) / (j / 4 + 0.2 * (1 - j / 4))));
        }
        this.tuck[to][i] = lift;
        if (knee.y < top + 0.07 && inside(f - knee.z * S)) {
          if (lift > 0) place(r, false, s, aim.copy(end).setY(end.y + lift));
          this.twist[to][i] = swivel(r, s, top + 0.07 - knee.y) * (this.flipped ? -1 : 1);
        }
      }
    }
    const W = 5;
    for (const l of curves) {
      const raw = l.slice();
      for (let i = 0; i <= N; i++) {
        let v = 0;
        for (let j = -W; j <= W; j++) { const e = raw[clamp(i + j, 0, N)] * (1 - ease(0, W + 1, Math.abs(j))); if (Math.abs(e) > Math.abs(v)) v = e; }
        l[i] = v * ease(0, 0.2, i / N) * (1 - ease(land - 0.15, land, i / N));
      }
    }
  }

  drop() { this.c = null; }

  apply(R: Rig, u: number | null, dt: number, x: number, y: number, z: number, face: number, S: number) {
    const c = this.c, P = this.P;
    if (!c || !P) return;
    if (u === null || this.fade < 1) { if (this.u > 0.9 || (this.fade -= dt / 0.15) <= 0) { this.c = null; return; } }
    else this.u = clamp(u);
    const k = this.u, live = ease(0, 1, this.fade), cs = Math.cos(face), sn = Math.sin(face);
    const oy = y - this.from.y, of = (x - this.from.x) * c.dx + (z - this.from.z) * c.dz, or = (z - this.from.z) * c.dx - (x - this.from.x) * c.dz;
    const fx = c.dx * cs - c.dz * sn, fz = c.dx * sn + c.dz * cs;
    const toRig = (r: number, h: number, f: number, out: Vector3) => out.set((f * fx - r * fz) / S, h / S, (f * fz + r * fx) / S);
    const fwdOf = (p: Vector3) => of + (p.x * fx + p.z * fz) * S, upOf = (p: Vector3) => oy + p.y * S;

    toRig(0, sample(this.up, k) * live, sample(this.fwd, k) * live, shift);
    R.root.add(shift); R.fk();

    const rise = sample(P.rise, k), ahead = sample(P.ahead, k);
    for (let i = 0; i < P.spots.length; i++) {
      const s = P.spots[i], A = this.anchors[i], lead = s.arm ? 0.12 : 0.16, lag = s.arm ? 0.16 : 0.15;
      let w = ease(Math.max(0, s.from - lead), s.from, k) * (s.to > 0.99 ? 1 : 1 - ease(s.to, s.to + lag, k)) * live;
      if (w <= 0.001) continue;
      const now = R.at[joint(s)];
      toRig(A.x - or, A.y - oy, A.z - of, goal);
      d.copy(goal).sub(s.at).sub(shift);
      d.y -= (sample(P.rise, s.u) - rise) / P.k; d.z += (sample(P.ahead, s.u) - ahead) / P.k;
      if (s.arm) d.lerp(goal.sub(now), ease(s.from - 0.04, s.from + 0.04, k) * (1 - ease(s.to - 0.04, s.to + 0.04, k)) * 0.85);
      const sh = R.at[s.arm ? upper(s.side) : thigh(s.side)];
      w *= (1 - ease(1.12, 1.7, sh.distanceTo(aim.addVectors(now, d)) / (s.arm ? this.arm : this.leg))) * (1 - ease(0.6, 1.1, d.length()));
      if (w > 0.001) place(R, s.arm, s.side, aim.copy(now).addScaledVector(d, w));
    }

    const clear = ease(0.05, 0.2, k) * (1 - ease(0.85, 0.98, k)) * live;
    if (clear <= 0) return;
    const squat = P.over ? 0 : ease(P.height * 0.6, P.height * 0.35, this.H);
    for (const s of SIDES) {
      if (P.spots.some((t) => !t.arm && t.side === s && k > t.from)) continue;
      const p = R.at[foot(s)], t = R.at[toe(s)], tuck = sample(this.tuck[s], k) * live;
      if (tuck > 0.002) place(R, false, s, aim.copy(p).setY(p.y + tuck));
      const a = fwdOf(p), b = fwdOf(t), low = Math.min(upOf(p) - 0.07 * S, upOf(t) - 0.02 * S), H = this.H;
      if (P.over) {
        const over = ease(this.near - 0.45, this.near, Math.max(a, b)) * (1 - ease(this.near + this.deep, this.near + this.deep + 0.35, Math.min(a, b))) * clear;
        if (over > 0 && H > low) place(R, false, s, aim.copy(p).setY(p.y + soft((H - low) / S, 0.4) * over));
        const by = sample(this.twist[s], k) * live;
        if (Math.abs(by) > 0.005) {
          axis.subVectors(p, R.at[thigh(s)]).normalize();
          turn.copy(R.world[foot(s)]);
          R.setWorld(thigh(s), spin.setFromAxisAngle(axis, by).multiply(R.world[thigh(s)]));
          R.fk1(shin(s)); R.fk1(foot(s)); R.turnTo(foot(s), turn);
        }
      } else {
        const under = (1 - ease(H - 0.12, H + 0.02, low)) * clear * (1 - squat), push = Math.max(a + 0.08, b + 0.04) - this.near;
        const back = under > 0 && push > 0 ? soft(push / S, 0.3) * under * S : 0, rise = squat > 0 && low < 0 ? -low * squat * clear : 0;
        if (back > 0 || rise > 0) place(R, false, s, aim.copy(p).add(toRig(0, rise, -back, d)));
      }
    }
  }
}
