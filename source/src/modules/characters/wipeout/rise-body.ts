import { Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, SPINE, type Rig } from '../rig.ts';
import { spare } from '../tumble/track.ts';
import { GIRTH, LIMBS, UP, bendOf, bump, carryBody, clamp, ease, isLeg, mix, place } from './rise-limb.ts';
import { Clearance, type Face } from './rise-room.ts';
import type { Entry, Take } from './rise-take.ts';

const v = () => new Vector3(), Q = () => new Quaternion();
const a = v(), b = v(), c = v(), goal = v(), pole = v(), mid = v(), q = Q(), q2 = Q(), NONE = Q();

export class Floor {
  private n = 9; private gap = 0.45; private x0: number; private z0: number;
  private h = new Float64Array(81);
  y = 0; gx = 0; gz = 0;
  constructor(cx: number, cz: number, probe: (x: number, z: number) => number) {
    const n = this.n, half = ((n - 1) / 2) * this.gap;
    this.x0 = cx - half; this.z0 = cz - half;
    let sx = 0, sz = 0, sy = 0, sxx = 0, szz = 0, sxy = 0, szy = 0, m = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = this.x0 + i * this.gap, z = this.z0 + j * this.gap;
      let y = probe(x, z);
      y = Number.isFinite(y) ? clamp(y, -0.6, 0.5) : 0;
      this.h[i * n + j] = y;
      if (Math.abs(x - cx) < 1 && Math.abs(z - cz) < 1) { sx += x; sz += z; sy += y; sxx += x * x; szz += z * z; sxy += x * y; szy += z * y; m++; }
    }
    const vx = sxx - (sx * sx) / m, vz = szz - (sz * sz) / m;
    let gx = (sxy - (sx * sy) / m) / vx, gz = (szy - (sz * sy) / m) / vz;
    const g = Math.hypot(gx, gz);
    if (g > 0.6) { gx *= 0.6 / g; gz *= 0.6 / g; }
    this.gx = gx; this.gz = gz;
    this.y = (sy - gx * sx - gz * sz) / m;
  }
  plane(x: number, z: number) { return this.y + this.gx * x + this.gz * z; }
  at(x: number, z: number) {
    const n = this.n, fx = clamp((x - this.x0) / this.gap, 0, n - 1.001), fz = clamp((z - this.z0) / this.gap, 0, n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j, o = i * n + j, h = this.h;
    return mix(mix(h[o], h[o + 1], w), mix(h[o + n], h[o + n + 1], w), u);
  }
}

const centre = (r: Rig, out: Vector3) => out.set(0, 0, 0).add(r.at[16]).add(r.at[20]).add(r.at[7]).add(r.at[12]).multiplyScalar(0.25);
const TRUNK = [HIPS, SPINE, CHEST, NECK, HEAD, 7, 12, 16, 20];

export interface Lay { take: Take; entry: Entry; x: number; z: number; faces?: Face[]; off?: boolean }

export class Recovery {
  readonly seconds: number;
  t = 0;
  private take: Take; private entry: number;
  private floor: Floor;
  private from: Rig; private to: Rig; private out: Rig;
  private lay: Vector3; private tilt = Q(); private pivot: Vector3;
  private gather: number; private begin: number; private soft: number;
  private roll: number;
  private win: [number, number][] = [];
  private trunkWin: [number, number];
  private ends: Vector3[]; private lifts: number[];
  private c0: Vector3;
  private hand: number;
  private leave = -1; private leaveFor = 0.2;
  private lift = 0;
  private adj = [0, 0, 0, 0];
  private room: Clearance; private off: boolean; private early: number;
  done = false;

  constructor(from: Rig, lay: Lay, floor: Floor, seconds: number, lead?: number) {
    this.take = lay.take; this.entry = lay.entry.at; this.floor = floor;
    this.from = spare(from).copy(from).fk(); this.to = spare(from); this.out = spare(from);
    this.lay = new Vector3(lay.x, 0, lay.z);
    this.room = new Clearance(lay.faces ?? []); this.off = !!lay.off;
    this.early = this.take.speed ? 0 : ease(0.1, 0.5, this.lay.length());
    this.tilt.setFromUnitVectors(UP, a.set(-floor.gx, 1, -floor.gz).normalize());
    this.pivot = new Vector3(lay.x + lay.entry.c.x, 0, lay.z + lay.entry.c.z);
    this.sample(this.entry);
    const F = this.from, T = this.to;
    this.c0 = centre(F, v());
    const angle = q.slerpQuaternions(F.world[HIPS], F.world[CHEST], 0.5).angleTo(q2.slerpQuaternions(T.world[HIPS], T.world[CHEST], 0.5));
    this.roll = ease(0.5, 1.3, angle);
    this.ends = LIMBS.map((l) => F.at[l + 2].clone());
    const far = LIMBS.map((l, i) => this.ends[i].distanceTo(T.at[l + 2]));
    const most = Math.max(...far);
    const need = clamp(0.24 + most * 0.22 + this.roll * 0.16 + Math.max(0, angle - 1.6) * 0.1, 0.26, 0.62);
    this.seconds = seconds;
    this.gather = Math.min(need, this.seconds * (this.take.speed ? 0.4 : 0.45));
    this.begin = lead ?? this.gather * mix(0.4, 0.7, this.roll);
    if (this.off) { this.gather = Math.min(0.65, this.seconds * 0.5); this.begin = this.gather * (this.take.speed ? 0.5 : 0.8); }
    this.soft = lead === undefined ? 0.15 : 0.08;
    this.hand = Math.min(this.take.speed ? 0.14 : 0.22, this.seconds * 0.2);
    this.lifts = far.map((d, i) => clamp(d * 0.3, 0, isLeg(i) ? 0.12 : 0.14));

    const bears = (i: number) => T.at[LIMBS[i] + 2].y - floor.at(T.at[LIMBS[i] + 2].x, T.at[LIMBS[i] + 2].z) < 0.2;
    const rank = (i: number) => (this.roll > 0.5 ? -this.ends[i].y : (bears(i) ? 0 : 1) + (isLeg(i) ? 0.3 : 0) - far[i] * 0.2);
    const order = [0, 1, 2, 3].sort((i, j) => rank(i) - rank(j));
    order.forEach((i, k) => { const s = (this.roll > 0.5 ? 0.02 : 0.04) + k * 0.1; this.win[i] = [s, s + 0.62]; });
    this.trunkWin = this.off ? [0, 1] : this.roll > 0.5 ? [0.1, 0.95] : [0.15, 0.9];
  }

  get speed() { return this.take.speed; }
  get left() { return this.seconds - this.t; }
  get leaving() { return this.leave >= 0; }

  private sample(u: number) {
    const r = this.to, fl = this.floor;
    this.take.frames.get(r, u); r.fk();
    const done = (u - this.entry) / (1 - this.entry), shift = mix(0.8 * ease(0.4, 1, done) + 0.2 * ease(0, 1, done), ease(0, 0.45, done), this.early);
    const lx = this.lay.x * (1 - shift), lz = this.lay.z * (1 - shift);
    const hx = r.at[HIPS].x + lx, hz = r.at[HIPS].z + lz;
    const flat = 1 - ease(0.3, 0.8, r.at[HIPS].y);
    q.slerpQuaternions(NONE, this.tilt, flat);
    const P = this.pivot, base = mix(fl.at(hx, hz), fl.plane(P.x, P.z), flat);
    a.set(lx - P.x, 0, lz - P.z).applyQuaternion(q);
    carryBody(r, q, P.x + a.x, base + a.y, P.z + a.z);
    let drop = 0;
    for (let i = 0; i < 4; i++) {
      const e = r.at[LIMBS[i] + 2], laid = mix(base, fl.plane(e.x, e.z), flat);
      this.adj[i] = clamp(fl.at(e.x, e.z) - laid, -0.3, 0.3) * (i < 2 ? 1 - ease(0.25, 0.6, e.y - laid) : 1);
      if (i >= 2) drop = Math.min(drop, this.adj[i] * (1 - flat) * 0.7);
    }
    if (drop < -0.004) { r.root.y += drop; r.fk(); } else drop = 0;
    for (let i = 0; i < 4; i++) {
      const dy = this.adj[i] - (i >= 2 ? drop : 0);
      if (Math.abs(dy) < 0.004) continue;
      const l = LIMBS[i];
      goal.copy(r.at[l + 2]); goal.y += dy;
      place(r, l, goal, bendOf(r, l, pole));
    }
    return r;
  }

  quit(s: number) { if (this.leave < 0) { this.leave = 0; this.leaveFor = Math.max(0.05, s); } }

  step(dt: number, live: Rig, lag = 0) {
    this.t += dt;
    if (this.leave >= 0) this.leave += dt;
    let back = ease(this.seconds - this.hand, this.seconds + 0.06, this.t);
    if (this.leave >= 0) back = Math.max(back, ease(0, this.leaveFor, this.leave));
    if (back >= 1) { this.done = true; return; }
    const p = clamp((this.t - this.begin) / (this.seconds - this.begin));
    const soft = this.soft, w = p < soft ? (p * p) / (2 * soft) / (1 - soft / 2) : (p - soft / 2) / (1 - soft / 2);
    const T = this.sample(mix(this.entry, 1, w)), r = this.out;
    const g = this.t / this.gather;
    if (g < 1) this.join(g); else r.copy(T).fk();
    this.room.apply(r, this.off ? ease(0.6, 1, g) : ease(0, 0.3, this.t), ease(0.75, 1, p), dt);
    this.ground(r, ease(0, 0.12, this.t), dt);
    if (back > 0) {
      if (lag) {
        q.setFromAxisAngle(UP, lag); carryBody(live, q, 0, 0, 0);
      }
      for (let i = 0; i < NB; i++) r.local[i].slerp(live.local[i], back);
      r.root.lerp(live.root, back);
    }
    live.copy(r).fk();
  }

  private join(g: number) {
    const F = this.from, T = this.to, r = this.out;
    const k = ease(this.trunkWin[0], this.trunkWin[1], g), look = ease(0, 0.6, g);
    r.copy(F);
    r.local[HIPS].slerp(T.local[HIPS], k);
    const kc = mix(k, ease(this.trunkWin[0] - 0.1, this.trunkWin[1] - 0.15, g), this.roll);
    r.local[SPINE].slerp(T.local[SPINE], mix(k, kc, 0.5));
    r.local[CHEST].slerp(T.local[CHEST], kc);
    r.local[NECK].slerp(T.local[NECK], look); r.local[HEAD].slerp(T.local[HEAD], look); r.local[JAW].slerp(T.local[JAW], look);
    for (let i = 0; i < 4; i++) {
      const l = LIMBS[i], s = ease(this.win[i][0], this.win[i][1], g);
      for (let j = i < 2 ? l - 1 : l; j <= l + 3; j++) r.local[j].slerp(T.local[j], s);
    }
    r.fk();
    centre(r, a); centre(T, b);
    if (this.off) { const y = mix(this.c0.y, b.y, ease(0.3, 1, g)); b.lerp(this.c0, 1 - ease(0, 0.85, g)).y = y; } else b.lerp(this.c0, 1 - k);
    r.root.add(b.sub(a));
    const stir = bump(g / 0.7) * (1 - this.roll);
    r.fk();
    if (stir > 0) {
      a.set(0, 0, -1).applyQuaternion(r.world[CHEST]);
      q.setFromAxisAngle(c.set(1, 0, 0), -0.18 * stir * clamp(a.y * 2, -1, 1));
      r.local[NECK].multiply(q); r.fk();
    }
    for (let i = 0; i < 4; i++) {
      const l = LIMBS[i], [s0, s1] = this.win[i], u = clamp((g - s0) / (s1 - s0)), s = ease(0, 1, u);
      if (u <= 0 && k <= 0 && kc <= 0) continue;
      const o = r.at[l];
      a.subVectors(this.ends[i], o); b.subVectors(T.at[l + 2], o);
      const la = a.length(), lb = b.length();
      a.divideScalar(la || 1); b.divideScalar(lb || 1);
      c.subVectors(r.at[l + 2], o);
      const lc = c.length(); c.divideScalar(lc || 1);
      goal.copy(a).multiplyScalar(1 - s).addScaledVector(b, s).addScaledVector(c, 0.25 + this.roll * 2).normalize();
      goal.multiplyScalar(mix(mix(la, lb, s), lc, this.roll * 0.7)).add(o);
      goal.y += this.lifts[i] * bump(u);
      place(r, l, goal, bendOf(r, l, pole));
    }
  }

  private ground(r: Rig, k: number, dt: number) {
    if (k <= 0) return;
    const fl = this.floor, over = (i: number) => r.at[i].y - fl.at(r.at[i].x, r.at[i].z) - GIRTH[i];
    let need = 0;
    for (const i of TRUNK) need = Math.max(need, -over(i));
    this.lift = Math.max(need, this.lift - dt * 0.8);
    if (this.lift > 1e-4) { r.root.y += this.lift * k; r.fk(); }
    for (let i = 0; i < 4; i++) {
      const l = LIMBS[i], e = r.at[l + 2];
      let sink = -over(l + 2);
      const tip = -over(l + 3);
      if (isLeg(i)) sink = Math.max(sink, tip - 0.03);
      const knee = -over(l + 1);
      if (sink > 0 || knee > 0) {
        goal.copy(e); goal.y += Math.max(0, sink) * k;
        bendOf(r, l, pole);
        if (knee > 0) {
          mid.subVectors(goal, r.at[l]).normalize();
          const lift = clamp(knee * 10, 0, 1.5) * k;
          c.set(pole.x, 0, pole.z);
          b.subVectors(r.at[l + 1], r.at[CHEST]).setY(0).normalize();
          c.addScaledVector(b, 0.5).setY(1);
          pole.addScaledVector(c.normalize(), lift);
        }
        place(r, l, goal, pole);
      }
      const dip = -over(l + 3);
      if (dip > 0) {
        a.subVectors(r.at[l + 3], r.at[l + 2]);
        const len = a.length();
        b.copy(a); b.y = Math.min(len * 0.95, a.y + dip * k);
        const hz = Math.hypot(a.x, a.z) || 1e-3, want = Math.sqrt(Math.max(0, len * len - b.y * b.y)) / hz;
        b.x *= want; b.z *= want;
        r.setWorld(l + 2, q.setFromUnitVectors(a.normalize(), b.normalize()).multiply(r.world[l + 2]));
        r.fk1(l + 3);
      }
    }
  }
}
