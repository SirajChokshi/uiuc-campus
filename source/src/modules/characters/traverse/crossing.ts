import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import { Steady, overBarrier } from '../animplayer/steady.ts';
import { clamp, ease } from '../motionfx/pose.ts';
import { Rig, fing, foot, hand, thigh, toe, upper } from '../rig.ts';
import type { Crossing } from './api.ts';

export interface Hold { hands: number[]; from: number; to: number }

const N = 30, SIDES = [0, 1];
const holds = new WeakMap<Clip, Hold | null>();
const v = new Vector3(), w = new Vector3(), aim = new Vector3(), sole = new Quaternion();
const palm = (r: Rig, s: number, out: Vector3) => out.lerpVectors(r.at[hand(s)], r.at[fing(s)], 0.5);

export function holdOf(c: Clip, over: boolean, rig: Rig): Hold | null {
  const known = holds.get(c);
  if (known !== undefined) return known;
  const rel: number[][] = [[], []], fwd: number[][] = [[], []];
  for (let i = 0; i <= N; i++) {
    c.pose(rig.reset(), i / N); rig.fk();
    for (const s of SIDES) { palm(rig, s, v); rel[s].push(v.y - rig.at[0].y); fwd[s].push(rig.at[0].z - v.z); }
  }
  const range = (a: number, b: number) => Array.from({ length: Math.round((b - a) * N) + 1 }, (_, i) => Math.round(a * N) + i);
  const least = (s: number, a: number, b: number) => range(a, b).reduce((m, i) => (rel[s][i] < rel[s][m] ? i : m));
  let h: Hold | null = null;
  if (over) {
    const at = SIDES.map((s) => least(s, 0.1, 0.9)), low = Math.min(rel[0][at[0]], rel[1][at[1]]);
    if (low < -0.2) {
      const s = rel[0][at[0]] <= rel[1][at[1]] ? 0 : 1, ok = (i: number) => i >= 0.2 * N && i <= 0.7 * N && rel[s][i] < low + 0.16;
      let a = at[s], b = a;
      while (ok(a - 1)) a--;
      while (ok(b + 1)) b++;
      if (b - a >= 4) h = { hands: rel[1 - s][at[1 - s]] < low + 0.1 ? SIDES : [s], from: a / N, to: b / N };
    }
  } else {
    const top = range(0.03, 0.4).reduce((m, i) => (rel[0][i] > rel[0][m] + 0.005 ? i : m)), end = least(0, 0.3, 0.8);
    if (end - top >= 5 && rel[0][top] - rel[0][end] > 0.45 && Math.max(...range(0.03, 0.5).map((i) => fwd[0][i])) > 0.15) {
      let b = end;
      while (b < 0.7 * N && rel[0][b + 1] < rel[0][end] + 0.08) b++;
      h = { hands: Math.abs(rel[0][top] - rel[1][top]) < 0.25 ? SIDES : [0], from: top / N, to: b / N };
    }
  }
  holds.set(c, h);
  return h;
}

const M = 24;

export class Fit {
  private c: Crossing | null = null;
  private hold: Hold | null = null;
  private curve = new Float32Array((M + 1) * 3);
  private spot = [new Vector3(), new Vector3()];
  private spare: Rig; private edge = new Vector3();
  private arm: number;
  u = 0;
  private fade = 1;
  private leaving = false;
  private steady = new Steady();

  constructor(joints: ArrayLike<number>) {
    this.spare = new Rig(joints);
    this.arm = this.spare.len(upper(0), upper(0) + 1) + this.spare.len(upper(0) + 1, hand(0));
  }
  get on() { return !!this.c; }
  get holding() { return !!this.c && !!this.hold && this.u >= this.hold.from && this.u <= this.hold.to; }

  begin(c: Crossing, clip: Clip, S: number) {
    this.c = c; this.u = 0; this.fade = 1; this.leaving = false; this.curve.fill(0); this.steady.reset();
    const found = (this.hold = holdOf(clip, c.over, this.spare));
    if (!found) {
      if (!c.over) return;
      const mid = c.path(0.5, { x: 0, y: 0, z: 0 }), dip = clamp(c.edge.y - 0.3 * S - mid.y, -0.15, 0);
      for (let i = 0; i <= M; i++) this.curve[i * 3 + 1] = dip * Math.sin((Math.PI * i) / M);
      return;
    }
    const H = (this.hold = { ...found });
    const r = this.spare, cs = -c.dz, sn = -c.dx, rx = -c.dz, rz = c.dx;
    const mean = (u: number) => {
      clip.pose(r.reset(), u); r.fk(); w.set(0, 0, 0);
      for (const s of H.hands) w.add(palm(r, s, v));
      return w.multiplyScalar(S / H.hands.length);
    };
    const world = (o: { x: number; y: number; z: number }, p: Vector3, out: Vector3) => out.set(o.x + p.x * cs + p.z * sn, o.y + p.y, o.z + p.z * cs - p.x * sn);
    const along = (p: { x: number; z: number }) => (p.x - c.edge.x) * c.dx + (p.z - c.edge.z) * c.dz;
    const mid = c.over ? (H.from + H.to) / 2 : H.to, P = { x: 0, y: 0, z: 0 };
    const hand0 = mean(mid).clone(), o = c.path(mid, P), got = world(o, hand0, new Vector3());
    const depth = c.over ? clamp(along(got), 0.06, Math.max(0.06, Math.min(c.depth - 0.04, 0.7))) : 0.1;
    const side = c.over ? clamp(hand0.x, -0.4, 0.4) : 0;
    const cx = c.edge.x + c.dx * depth + rx * side, cz = c.edge.z + c.dz * depth + rz * side, cy = c.edge.y + 0.03;
    if (!c.over) {
      const high = c.edge.y - c.ground;
      let u = H.from;
      while (u < H.to - 0.25 && mean(u).y > high + 0.15) u += 1 / N;
      H.from = u; H.to = Math.min(H.to, Math.max(0.6, u + 0.2));
      mean(mid);
    }
    for (const s of H.hands) {
      palm(r, s, v).multiplyScalar(S).sub(hand0);
      const spread = H.hands.length > 1 ? v.x : 0, ahead = H.hands.length > 1 ? clamp(-v.z, -0.04, 0.04) : 0;
      this.spot[s].set(cx + rx * spread + c.dx * ahead, cy, cz + rz * spread + c.dz * ahead);
    }
    const need = (u: number, out: Vector3) => {
      world(c.path(u, P), mean(u), out);
      let d = (cx - out.x) * c.dx + (cz - out.z) * c.dz, y = cy - out.y;
      const floor = Math.min(0, c.ground - P.y);
      if (c.over) { d = clamp(d, -0.2, 0.2) * 0.5; y = clamp(y, -0.15, 0.2) * 0.7; }
      else { d = clamp(d, -0.12, 0.2) * 0.7; y = clamp(y, -0.48, 0) * 0.95; }
      return out.set(c.dx * d, Math.max(y, floor), c.dz * d);
    };
    const first = need(H.from, new Vector3()), last = need(H.to, new Vector3()), now = new Vector3();
    for (let i = 0; i <= M; i++) {
      const u = i / M;
      if (u < H.from) now.copy(first).multiplyScalar(ease(0, H.from, u));
      else if (u > H.to) now.copy(last).multiplyScalar(1 - ease(H.to - 0.08, 0.97, u));
      else { need(u, now); if (!c.over) now.multiplyScalar((1 - ease(H.to - 0.08, 0.97, u)) * ease(0, 0.15, u)); }
      c.path(u, P);
      now.y = Math.max(now.y, Math.min(0, c.ground - P.y));
      now.toArray(this.curve, i * 3);
    }
  }

  end() { this.leaving = true; }
  drop() { this.c = null; }

  apply(R: Rig, u: number | null, dt: number, x: number, y: number, z: number, face: number, S: number) {
    const c = this.c;
    if (!c) return;
    if (u === null || this.leaving) { this.leaving = true; this.fade -= dt / 0.15; } else this.u = u;
    if (this.fade <= 0) { this.c = null; return; }
    const cs = Math.cos(face), sn = Math.sin(face), H = this.hold, k = this.u, live = ease(0, 1, this.fade);
    const X = clamp(k) * M, i = Math.min(M - 1, Math.floor(X)), f = X - i, C = this.curve;
    const at = (j: number) => C[i * 3 + j] + (C[i * 3 + 3 + j] - C[i * 3 + j]) * f;
    const dx = at(0) * live, dy = at(1) * live, dz = at(2) * live;
    R.root.x += (dx * cs - dz * sn) / S; R.root.y += dy / S; R.root.z += (dx * sn + dz * cs) / S;
    R.fk();
    const local = (p: Vector3, out: Vector3) => { const a = (p.x - x) / S, b = (p.z - z) / S; return out.set(a * cs - b * sn, (p.y - y) / S, a * sn + b * cs); };

    const edge = local(v.set(c.edge.x, c.edge.y, c.edge.z), this.edge), fx = c.dx * cs - c.dz * sn, fz = c.dx * sn + c.dz * cs;
    const clear = (c.over ? ease(0.05, 0.2, k) * (1 - ease(0.8, 0.95, k)) : ease(0.05, 0.2, k)) * live;
    if (clear > 0.01 || dt > 0) for (const s of SIDES) this.clearFoot(R, s, c, edge, fx, fz, S, clear, dt);

    if (!H) return;
    const hold = ease(Math.max(0, H.from - 0.18), H.from + 0.04, k) * (1 - ease(H.to - 0.08, H.to + (c.over ? 0.2 : 0.16), k)) * live;
    if (hold <= 0.01 && dt <= 0) return;
    for (const s of H.hands) {
      local(this.spot[s], aim);
      const sh = R.at[upper(s)], d = sh.distanceTo(aim), g = this.steady.hold(s, hold * (1 - ease(this.arm * 1.25, this.arm * 1.7, d)), dt);
      if (g <= 0.01) continue;
      sole.copy(R.world[hand(s)]);
      palm(R, s, v).sub(R.at[hand(s)]);
      aim.sub(v).sub(sh);
      const len = Math.min(aim.length(), this.arm * 0.98);
      aim.normalize().multiplyScalar(len).add(sh).lerp(R.at[hand(s)], 1 - g);
      R.reach(upper(s), aim, 0);
      R.turnTo(hand(s), sole);
    }
  }

  private clearFoot(R: Rig, s: number, c: Crossing, edge: Vector3, fx: number, fz: number, S: number, k: number, dt: number) {
    const p = R.at[foot(s)], t = R.at[toe(s)], deep = c.depth / S;
    const d = (t.x - edge.x) * fx + (t.z - edge.z) * fz, back = (p.x - edge.x) * fx + (p.z - edge.z) * fz;
    const under = Math.max(0, edge.y + 0.05 - t.y);
    aim.copy(p); sole.copy(R.world[foot(s)]);
    const rise = c.over ? overBarrier(d, back, deep) : 1 - ease(0.2, 0.45, under);
    aim.y += Math.min(under, 0.35) * rise * k;
    const push = c.over ? 0 : (Math.max(0, d + 0.06)) * (1 - rise) * k;
    aim.addScaledVector(w.set(fx, 0, fz), -push);
    this.steady.foot(s, p, aim, dt);
    if (aim.distanceToSquared(p) < 1e-6) return;
    R.reach(thigh(s), aim, 0.03); R.turnTo(foot(s), sole);
  }
}
