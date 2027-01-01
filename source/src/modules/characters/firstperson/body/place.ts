import * as THREE from 'three/webgpu';
import { CHEST, HIPS, NB, NECK, SPINE, Rig, clav, fing, foot, fore, hand, shin, thigh, upper } from '../../rig.ts';
import { HIGH, LOW, ROWS } from './cut.ts';
import type { Footing } from './footing.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const eyeAt = V(), a = V(), b = V(), c = V(), d = V(), e = V(), g = V(), qa = Q(), qb = Q(), feet = [V(), V()], turns = [Q(), Q(), Q(), Q()];
const RIGHT = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
const beyond = (v: number, lo: number, hi: number) => v - clamp(v, lo, hi);
export const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

export interface Stance {
  eye: THREE.Vector3;
  turn: number;
  down: number;
  clear: number;
  mode: 'stand' | 'sit' | 'ride' | 'astride';
  stride?: number;
  settled?: number;
  held?: number;
  fold?: number;
  settling?: number;
  steps?: { turn: Float64Array; lift: Float64Array };
  footing?: Footing;
  plant?: Plant;
  rim?: number;
  lap?: number;
  edge?: number;
}

function leg(R: Rig, t: number, to: THREE.Vector3, ahead: number) {
  const H = R.at[t], K = R.at[t + 1], A = R.at[t + 2], l1 = R.len(t, t + 1), l2 = R.len(t + 1, t + 2);
  a.subVectors(A, H).normalize();
  b.subVectors(K, H); b.addScaledVector(a, -b.dot(a)); b.z -= 0.03;
  if (ahead > 0) b.lerp(d.set(Math.sign(H.x - R.at[HIPS].x) * 0.02, 0, -0.3), ahead);
  c.subVectors(to, H);
  const dist = clamp(c.length(), 0.1, (l1 + l2) * 0.999);
  c.normalize(); b.addScaledVector(c, -b.dot(c)).normalize();
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  g.copy(H).addScaledVector(c, along).addScaledVector(b, Math.sqrt(Math.max(l1 * l1 - along * along, 0)));
  e.copy(H).addScaledVector(c, dist);
  a.subVectors(K, H).normalize(); d.subVectors(g, H).normalize();
  qa.setFromUnitVectors(a, d); R.world[t].premultiply(qa);
  a.subVectors(A, K).normalize(); d.subVectors(e, g).normalize();
  R.world[t + 1].premultiply(qa.setFromUnitVectors(a, d));
  K.copy(g); A.copy(e);
}

const AHEAD = 0.32, TIP = 0.08;
const LEAN = 0.1;

export interface Plant { k: number; twist: number; gather: number; turn: Float64Array; lift: Float64Array;   eye: THREE.Vector3 }

export class Placer {
  readonly shift = V();
  readonly lean = V();
  private live = false;
  private sink = 0;
  private gone = 0;
  private pinned = [V(), V()]; private pinQ = [Q(), Q(), Q(), Q()]; private pin = 0; private pinAt = 0; private calm = 0;
  private was: Stance['mode'] | '' = '';
  private other: Rig | null = null;
  private twin: Placer | null = null;
  private alt: Stance = { eye: V(), turn: 0, down: 0, clear: 0, mode: 'stand' };
  reset() { this.live = false; this.twin?.reset(); }

  place(src: Rig, R: Rig, st: Stance, front: Float32Array, dt: number) {
    const k = st.mode === 'sit' ? st.settled ?? 1 : 1, now = k < 1 ? 'stand' : st.mode;
    if (now !== this.was) {
      this.live = now === 'sit' && !!this.twin?.live; this.was = now;
      if (this.live) { this.shift.copy(this.twin!.shift); this.lean.copy(this.twin!.lean); }
      this.twin?.reset();
    }
    if (k >= 1) return this.put(src, R, st, front, dt);
    this.other ??= new Rig(R.rest.flatMap((r) => [r.x, r.y, r.z]));
    const O = this.other, A = this.alt, T = (this.twin ??= new Placer());
    A.eye = st.eye; A.turn = st.turn; A.down = st.down; A.clear = st.clear; A.stride = st.stride; A.held = st.held; A.footing = st.footing; A.rim = st.rim; A.fold = st.fold; A.settling = st.settling; A.steps = st.steps;
    A.mode = 'stand';
    this.put(src, R, A, front, dt);
    if (k <= 0) { T.reset(); return R; }
    A.mode = 'sit';
    T.put(src, O, A, front, dt);
    for (let i = 0; i < NB; i++) { R.at[i].lerp(O.at[i], k); R.world[i].slerp(O.world[i], k); }
    const square = (st.held ?? 0) * smooth(1, 0.6, k);
    if (square > 0) for (let s = 0; s < 2; s++) {
      const f = foot(s);
      qb.setFromAxisAngle(UP, s ? -0.15 : 0.15);
      R.world[f].slerp(qb, square); R.world[f + 1].slerp(qb, square);
      R.at[f + 1].subVectors(R.rest[f + 1], R.rest[f]).applyQuaternion(R.world[f]).add(R.at[f]);
    }
    return R;
  }

  private put(src: Rig, R: Rig, st: Stance, front: Float32Array, dt: number) {
    for (let i = 0; i < NB; i++) { R.world[i].copy(src.world[i]); R.at[i].copy(src.at[i]); }
    for (let s = 0; s < 2; s++) {
      const k = clav(s);
      a.subVectors(R.rest[k], R.rest[CHEST]).applyQuaternion(R.world[CHEST]).add(R.at[CHEST]);
      if (a.distanceToSquared(R.at[k]) > 0.01) { R.at[k].copy(a); R.world[k].copy(R.world[CHEST]); }
    }
    if (st.mode === 'ride') return this.seat(R, st, dt);
    if (st.mode === 'astride') return this.astride(R, st, dt);
    const stand = st.mode === 'stand', neck = R.at[NECK], hips = R.at[HIPS];
    let deep = 0;
    if (stand && (st.held ?? 0) > 0) {
      a.subVectors(R.at[thigh(1)], R.at[thigh(0)]);
      qa.setFromAxisAngle(UP, Math.atan2(a.z, a.x) * st.held!);
      c.copy(hips);
      for (let i = 0; i < NB; i++) { R.at[i].sub(c).applyQuaternion(qa).add(c); R.world[i].premultiply(qa); }
    }
    if (stand) {

      const over = hips.z - neck.z, tall = neck.y - hips.y, h = st.held ?? 0, most = LEAN * (1 - h);
      deep = smooth(0.02, LEAN + 0.04, over) * (1 - h) * smooth(0, 0.1, st.stride ?? 0);
      if (over > most && tall > 0.2) {
        qa.setFromAxisAngle(RIGHT, Math.atan2(over, tall) - Math.atan2(most, tall));
        c.copy(hips);
        for (let i = 0; i < thigh(0); i++) { R.at[i].sub(c).applyQuaternion(qa).add(c); R.world[i].premultiply(qa); }
      }
    }
    const back = stand ? 0.13 + 0.14 * st.down : 0.08 + 0.08 * st.down;
    const low = stand ? clamp(0.16 - (st.eye.y - neck.y), 0, 0.06) * (1 - (st.held ?? 0)) * (1 - st.down) : 0;
    const P = stand ? st.plant : undefined, pk = P ? P.k : 0;
    const E = P ? eyeAt.lerpVectors(st.eye, P.eye, pk * (1 - deep)) : st.eye, tx = E.x, tz = E.z + back;
    if (stand) {
      const w = 0.5 + 0.5 * deep;
      c.set(tx - (neck.x + hips.x) / 2, 0, tz - (hips.z + (neck.z - hips.z) * w));
      d.copy(c); c.set(0, 0, 0);
    } else {
      const x = st.eye.x - neck.x, y = st.eye.y - neck.y, z = st.eye.z - neck.z;
      d.set(clamp(beyond(x, -0.15, 0.15), -0.2, 0.2), clamp(beyond(y, 0, 0.3), -0.3, 0.3), clamp(beyond(z, -0.25, 0.06), -0.2, 0.25));
      c.set(clamp(tx - neck.x - d.x, -0.06, 0.06), 0, clamp(tz - neck.z - d.z, -0.04, 0.16));
    }
    const held = stand ? st.held ?? 0 : 0;
    if (held > 0) {

      const near = 0.06 * st.down + 0.06 * (st.settling ?? 0) * (st.fold ?? 0);
      d.x += (tx - neck.x - d.x) * held; d.z += (tz - neck.z - near - d.z) * held;
      d.y = clamp(st.eye.y - neck.y - 0.1, -Math.max(0, hips.y - 0.5), 0) * held;
    }
    const fresh = !this.live;
    const calm = !fresh && pk > 0.9 && P!.lift[0] <= 0 && P!.lift[1] <= 0 && (st.stride ?? 0) <= 0.01 && Math.abs(st.down - this.pinAt) < 0.01;
    if (fresh) this.pin = 0;
    if (calm) this.calm += dt; else { this.calm = 0; this.pinAt = st.down; }
    const hold = this.calm > 0.4;
    if (!this.live) { this.shift.copy(d); this.lean.copy(c); } else { const k = 1 - Math.exp(-dt * (stand ? 10 - 5 * st.down : 10)); this.shift.lerp(d, stand ? k + (1 - k) * Math.max(held * 0.8, deep * 0.5) : 1 - Math.exp(-dt * 20)); this.lean.lerp(c, k); }
    this.live = true;
    for (let i = 0; i < NB; i++) R.at[i].add(this.shift);

    for (let s = 0; s < 2; s++) { feet[s].copy(R.at[foot(s)]); if (held > 0) feet[s].y -= this.shift.y; turns[s * 2].copy(R.world[foot(s)]); turns[s * 2 + 1].copy(R.world[foot(s) + 1]); }

    const hipShare = stand ? 1 : 0, stride = st.stride ?? 0;
    const open = stand ? smooth(0.1, 0.75, st.down) : 0, G = open > 0 && held < 0.01 ? st.footing : undefined, go = this.lead(R, st, open, stride, dt, fresh), free = AHEAD * open * (1 - stride) + go * stride;
    const reach = G ? Math.min(free, Math.max(0, hips.z - TIP * open - G.limit)) : free, tip = TIP * open * (1 - 0.5 * stride) * (free > 1e-3 ? 0.4 + 0.6 * (reach / free) : 1);
    let lx = this.lean.x, lz = this.lean.z, drop = low * (1 - 0.5 * stride) + (stand ? 0 : -this.lean.y);
    for (let pass = 0; pass < 3; pass++) {
      let push = 0, sink = 0;
      for (let r = 0; r < ROWS; r++) {
        if (front[r] > 0.5) continue;
        const y = LOW + ((r + 0.5) / ROWS) * (HIGH - LOW), bone = y > R.rest[CHEST].y ? CHEST : y > R.rest[SPINE].y ? SPINE : HIPS;
        if (bone === HIPS) continue;
        const k = bone === CHEST ? 1 : 0.5 + hipShare * 0.5;
        for (let e = -1; e <= 1; e++) {
          b.set(e * 0.1, y, front[r] + Math.abs(e) * 0.02).sub(R.rest[bone]).applyQuaternion(R.world[bone]).add(R.at[bone]);
          b.x += lx * k; b.z += lz * k; b.y -= drop * k; b.sub(E);
          const dist = b.length();
          if (dist < st.clear) { push = Math.max(push, ((st.clear - dist) / k) * 1.1); if (b.y < -0.05) sink = Math.max(sink, (st.clear - dist) * 0.4); }
        }
      }
      b.copy(neck); b.x += lx; b.z += lz; b.y -= drop; b.sub(E);
      const nd = b.length(), need = st.clear + 0.02;
      if (nd < need) push = Math.max(push, need - nd);
      if (b.z < 0.06 && b.y > -0.45) push = Math.max(push, 0.06 - b.z);
      if (push <= 1e-4 && sink <= 1e-4) break;
      lz += Math.min(push, 0.2); drop = Math.max(drop, Math.min(0.1, drop + sink));
    }
    lz = clamp(lz, -0.2, stand ? 0.35 : 0.25);

    if (stand) {
      const still = open * (1 - stride);
      const full = G ? Math.min(AHEAD * open, Math.max(0, hips.z - TIP * open - G.limit)) : AHEAD * open, lean = TIP * open;
      let set = full * 0.1;
      let rise = 0;
      if (open > 0) {
        rise = 1;
        for (let s = 0; s < 2; s++) {
          const t = thigh(s), F = feet[s], L = (R.len(t, t + 1) + R.len(t + 1, t + 2)) * 0.995;
          const dx = F.x - R.at[t].x, dz = F.z - R.at[t].z;
          rise = Math.min(rise, F.y + Math.sqrt(Math.max(0, L * L - dx * dx - dz * dz)) - R.at[t].y);
        }
        rise = clamp(rise, 0, 0.06) * open;
      }
      set -= rise;
      if (G) {
        let need = 0;
        for (let s = 0; s < 2; s++) {
          const t = thigh(s), T = R.at[t], L = (R.len(t, t + 1) + R.len(t + 1, t + 2)) * (s ? 0.99 : 0.985);
          const z = Math.max(T.z - lean - full - (s ? 0.04 : -0.03), Math.min(G.limit, feet[s].z)), dz = T.z - lean - z;
          need = Math.max(need, T.y - drop - set - (G.at(s, T.x, z, 1) + R.rest[t + 2].y) - Math.sqrt(Math.max(0.1, L * L - dz * dz)));
        }
        set += Math.min(need, 0.15) * open * G.on;
      }
      if (fresh || open <= 0) this.sink = set;
      else if (stride < 0.5) this.sink += (set - this.sink) * (1 - Math.exp(-dt * 8));
      drop += this.sink * (1 - stride) + go * 0.1 * stride;
      for (let i = 0; i < thigh(0); i++) { R.at[i].x += lx; R.at[i].z += lz; R.at[i].y -= drop; }
      for (let s = 0; s < 2; s++) { const t = thigh(s); R.at[t].x += lx; R.at[t].z += lz; R.at[t].y -= drop; }
      if (tip > 1e-3) {
        const tall = Math.max(0.3, neck.y - hips.y);
        qa.setFromAxisAngle(RIGHT, Math.atan2(tip, tall));
        c.copy(hips); c.z -= tip;
        for (let i = 0; i < thigh(0); i++) { R.at[i].z -= tip; R.at[i].sub(c).applyQuaternion(qa).add(c); R.world[i].premultiply(qa); }
        for (let s = 0; s < 2; s++) R.at[thigh(s)].z -= tip;
      }
      if (P && Math.abs(P.twist) > 1e-3) {
        c.copy(hips); qb.setFromAxisAngle(UP, P.twist);
        for (let i = 0; i < thigh(0); i++) { R.at[i].sub(c).applyQuaternion(qb).add(c); R.world[i].premultiply(qb); }
        for (let s = 0; s < 2; s++) R.at[thigh(s)].sub(c).applyQuaternion(qb).add(c);
      }
      const fold = st.fold ?? 1, tall = held * (1 - fold);
      if (tall > 0 && this.shift.y < 0) {
        const up = Math.min(-this.shift.y * 0.65, 0.18) * tall;
        for (let i = 0; i < thigh(0); i++) R.at[i].y += i === HIPS ? up : i === SPINE ? up * 0.5 : 0;
        for (let s = 0; s < 2; s++) R.at[thigh(s)].y += up;
      }
      for (let s = 0; s < 2; s++) {
        const t = thigh(s), f = foot(s), F = feet[s], x = s ? 1 : -1;
        const z0 = F.z, y0 = F.y, low0 = Math.min(feet[0].y, feet[1].y);
        F.x += lx * 0.5; F.z += lz * 0.3 - reach;
        if (open > 0 && stride > 0) {
          const mid = R.at[t].z - reach, k = Math.min(1, open * 2) * stride;
          F.z += (mid - F.z) * 0.25 * k;
          if (F.z > mid) F.z += (F.z - mid) * 0.6 * k;
        }
        if (still > 0) {
          F.x += (hips.x + x * 0.13 - F.x) * still * 0.8; F.z += (R.at[t].z - reach - (s ? 0.04 : -0.03) - F.z) * still;
          if (!G) F.y += (low0 - y0) * still;
          qb.setFromAxisAngle(UP, -x * 0.2 * still);
          turns[s * 2].premultiply(qb); turns[s * 2 + 1].premultiply(qb);
        }
        const on = G ? G.on : 0, edge = G ? Math.min(G.limit, z0) : -9;
        if (open > 0) {
          const L = (R.len(t, t + 1) + R.len(t + 1, f)) * (s ? 0.99 : 0.985), dx = F.x - R.at[t].x;
          const dy = R.at[t].y - (on > 0 ? F.y + (G!.at(s, F.x, F.z, 1) + R.rest[f].y - F.y) * still * on : F.y);
          const out = Math.sqrt(Math.max(0, L * L - dy * dy - dx * dx));
          F.z -= Math.max(0, F.z - (R.at[t].z - out)) * still;
          if (on > 0) F.z += Math.max(0, R.at[t].z - out - 0.01 - F.z) * still * on;
        }
        if (held > 0 && st.rim !== undefined) {
          const want = st.eye.z - (st.eye.y - F.y) / Math.tan(clamp(st.rim - 0.22, 0.5, 1.5)) - (s ? 0.02 : 0);
          const seen = held * smooth(0.1, 0.4, st.down), L = (R.len(t, t + 1) + R.len(t + 1, f)) * 0.99, dy = R.at[t].y - F.y, dx = F.x - R.at[t].x;
          const sit = (st.settling ?? 0) * fold;
          const most = Math.min(Math.sqrt(Math.max(0, L * L - dy * dy - dx * dx)), 0.32 + 0.06 * sit + (s ? 0.02 : 0));
          const far = R.at[t].z - most;
          F.z -= Math.max(0, F.z - Math.max(want, far)) * seen;
          F.z += Math.max(0, far - F.z) * held;
          F.x += (R.at[t].x + x * (0.03 + 0.04 * sit) - F.x) * held * (0.7 + 0.3 * sit);
          if (tall > 0) {
            const H = R.at[t], ahead = 0.34 + (s ? 0.03 : -0.02), l1 = R.len(t, t + 1), l2 = R.len(t + 1, f);
            const bent = 0.25 + 1.3 * fold, span = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(bent));
            const low = Math.max(F.y - 0.08, H.y - Math.sqrt(Math.max(0.04, span * span - ahead * ahead)));
            const w = held * smooth(1, 0.6, fold);
            F.z += (H.z - ahead - F.z) * w; F.y += (low - F.y) * w;
          }
        }
        if (held > 0) {
          qb.setFromAxisAngle(UP, -x * 0.15);
          turns[s * 2].slerp(qb, held); turns[s * 2 + 1].slerp(qb, held);
          const W = st.steps;
          if (W && tall > 0) {
            F.y += W.lift[s] * tall;
            qb.setFromAxisAngle(UP, W.turn[s] * tall);
            F.sub(hips).applyQuaternion(qb).add(hips);
            turns[s * 2].premultiply(qb); turns[s * 2 + 1].premultiply(qb);
          }
        }
        if (G && on > 0) {
          if (F.z < edge) F.z += (edge - F.z) * on;
          const was = G.at(s, F.x, z0, 0), now = G.at(s, F.x, F.z, 1);
          F.y += (now - was) * on;
          F.y += (now + R.rest[f].y - F.y) * still * on;
          if (Math.abs(G.grade) > 0.03) {
            qb.setFromAxisAngle(RIGHT, Math.atan(G.grade));
            turns[s * 2].slerp(qb, still * on * 0.8); turns[s * 2 + 1].slerp(qb, still * on * 0.8);
          }
        }
        if (P && pk > 0) {
          const yaw = P.turn[s] * pk;
          F.z += (hips.z - F.z) * 0.35 * P.gather * pk; F.x += (hips.x + (s ? 0.17 : -0.17) - F.x) * 0.5 * P.gather * pk;
          F.y += P.lift[s] * pk;
          if (Math.abs(yaw) > 1e-4) {
            qb.setFromAxisAngle(UP, yaw);
            F.sub(hips).applyQuaternion(qb).add(hips);
            turns[s * 2].premultiply(qb); turns[s * 2 + 1].premultiply(qb);
          }
        }
        if (P) {
          const w = hold ? this.pin : this.pin > 0 ? Math.exp(-dt * 12) : 0;
          if (w > 0) { F.lerp(this.pinned[s], w); turns[s * 2].slerp(this.pinQ[s * 2], w); turns[s * 2 + 1].slerp(this.pinQ[s * 2 + 1], w); }
          this.pinned[s].copy(F); this.pinQ[s * 2].copy(turns[s * 2]); this.pinQ[s * 2 + 1].copy(turns[s * 2 + 1]);
        }
        leg(R, t, F, Math.max(still, open * 0.8, held));
        R.world[f].copy(turns[s * 2]); R.world[f + 1].copy(turns[s * 2 + 1]);
        R.at[f + 1].subVectors(R.rest[f + 1], R.rest[f]).applyQuaternion(R.world[f]).add(R.at[f]);
      }
      this.pin = hold && still > 0.05 ? Math.min(1, this.pin + dt * 1.5) : P ? Math.max(0, this.pin - dt * 3) : 0;
      if (st.down > 0.01) for (let s = 0; s < 2; s++) this.hang(R, s, st, stride);
      return R;
    }
    const h = Math.max(0.2, neck.y - hips.y);
    a.set(0, h, 0).normalize(); b.set(lx, h - drop, lz).normalize();
    qa.setFromUnitVectors(a, b);
    qa.premultiply(qb.setFromAxisAngle(UP, clamp(st.turn, -0.6, 0.6) * 0.4));
    c.copy(hips);
    for (let i = 0; i < thigh(0); i++) {
      const k = i === HIPS ? 0 : i === SPINE ? 0.6 : 1, p = R.at[i];
      qb.identity().slerp(qa, k);
      if (k > 0) { p.sub(c).applyQuaternion(qb).add(c); R.world[i].premultiply(qb); }
    }
    for (let s = 0; s < 2; s++) {
      const t = thigh(s), f = foot(s), H = R.at[t], K = R.at[t + 1], F = feet[s], x = s ? 1 : -1;
      const inward = (K.x - F.x) * x;
      const w = smooth(0.15, 0.25, H.z - K.z) * smooth(0.2, 0.12, inward);
      if (inward <= 0 || w <= 0) continue;
      F.x += x * (inward + Math.min(0.02, inward)) * w;
      leg(R, t, F, 0);
      R.world[f].copy(turns[s * 2]); R.world[f + 1].copy(turns[s * 2 + 1]);
      R.at[f + 1].subVectors(R.rest[f + 1], R.rest[f]).applyQuaternion(R.world[f]).add(R.at[f]);
    }
    return R;
  }

  private lead(R: Rig, st: Stance, open: number, stride: number, dt: number, fresh: boolean) {
    let want = 0.11 * open;
    if (st.rim !== undefined && open > 0) {
      const hip = R.at[thigh(0)], drop = st.eye.y - R.rest[foot(0)].y;
      const rim = Math.min(st.rim - 0.12, 1.5), need = drop / Math.tan(Math.max(rim, 0.5));
      const seen = smooth(1.75, 1.55, st.rim) * smooth(0.05, 0.3, open);
      want = Math.max(want, clamp(hip.z - st.eye.z + need, 0, 0.34) * seen);
    }
    if (fresh || stride <= 0) this.gone = want; else this.gone += (want - this.gone) * (1 - Math.exp(-dt * 6));
    return this.gone;
  }

  private seat(R: Rig, st: Stance, dt: number) {
    const neck = R.at[NECK], hips = R.at[HIPS], E = st.eye;
    d.set(clamp(E.x - hips.x, -0.08, 0.08), clamp(E.y - 0.66 - hips.y, -0.06, 0.04), clamp(E.z + 0.1 - hips.z, -0.06, 0.12));
    const h = Math.max(0.2, neck.y - hips.y);
    c.set(0, clamp(E.y - 0.22 - (hips.y + d.y), h * 0.6, h * 1.02), clamp(E.z + 0.22 - (hips.z + d.z), 0.02, 0.28));
    if (!this.live) { this.shift.copy(d); this.lean.copy(c); } else { const k = 1 - Math.exp(-dt * 6); this.shift.lerp(d, k); this.lean.lerp(c, k); }
    this.live = true;
    const S = this.shift, L = this.lean;
    a.subVectors(neck, hips);
    const tall = a.length(); a.normalize();
    b.copy(L); const fold = clamp(b.length() / tall, 0.6, 1.05); b.normalize();
    qa.setFromUnitVectors(a, b);
    qa.premultiply(qb.setFromAxisAngle(UP, clamp(st.turn, -0.6, 0.6) * 0.3));
    const slope = Math.tan(clamp(st.edge ?? 0.8, 0.3, 1.3));
    let sink = 0.1;
    for (let s = 0; s < 2; s++) { const k = R.at[shin(s)]; sink = Math.max(sink, (E.z - (k.z + S.z) + 0.08) * slope - (E.y - (k.y + S.y) - 0.12)); }
    sink = Math.min(0.6, sink + 0.04) * (1 - (st.lap ?? 1));
    for (let s = 0; s < 2; s++) { feet[s].copy(R.at[foot(s)]); turns[s * 2].copy(R.world[foot(s)]); turns[s * 2 + 1].copy(R.world[foot(s) + 1]); }
    g.copy(hips);
    for (let i = 0; i < thigh(0); i++) {
      const k = i === HIPS ? 0 : i === SPINE ? 0.6 : 1, p = R.at[i];
      if (k > 0) { qb.identity().slerp(qa, k); p.sub(g).multiplyScalar(fold).applyQuaternion(qb).add(g); R.world[i].premultiply(qb); }
      p.add(S); p.y -= sink;
    }
    for (let s = 0; s < 2; s++) {
      const t = thigh(s), f = foot(s);
      R.at[t].add(S); R.at[t].y -= sink;
      feet[s].y -= sink;
      R.reach(t, feet[s], 0.03);
      R.world[f].copy(turns[s * 2]); R.world[f + 1].copy(turns[s * 2 + 1]);
      R.at[f + 1].subVectors(R.rest[f + 1], R.rest[f]).applyQuaternion(R.world[f]).add(R.at[f]);
    }
    return R;
  }

  private astride(R: Rig, st: Stance, dt: number) {
    const neck = R.at[NECK], hips = R.at[HIPS], E = st.eye;
    d.set(clamp(E.x - hips.x, -0.12, 0.12), clamp(E.y - 0.55 - hips.y, -0.12, 0.04), clamp(E.z + 0.2 - hips.z, -0.06, 0.08));
    c.set(clamp(E.x - hips.x - d.x, -0.06, 0.06), clamp(E.y - 0.2 - hips.y - d.y, 0.28, 0.6), clamp(E.z + 0.2 - hips.z - d.z, -0.1, 0.25));
    if (!this.live) { this.shift.copy(d); this.lean.copy(c); } else { const k = 1 - Math.exp(-dt * 10); this.shift.lerp(d, k); this.lean.lerp(c, k); }
    this.live = true;
    a.subVectors(neck, hips);
    const tall = a.length(); a.normalize();
    b.copy(this.lean);
    const fold = clamp(b.length() / tall, 0.7, 1.05); b.normalize();
    qa.setFromUnitVectors(a, b);
    for (let s = 0; s < 2; s++) { feet[s].copy(R.at[foot(s)]); turns[s * 2].copy(R.world[foot(s)]); turns[s * 2 + 1].copy(R.world[foot(s) + 1]); }
    g.copy(hips);
    for (let i = 0; i < thigh(0); i++) {
      const k = i === HIPS ? 0 : i === SPINE ? 0.6 : 1, p = R.at[i];
      if (k > 0) { qb.identity().slerp(qa, k); p.sub(g).multiplyScalar(fold).applyQuaternion(qb).add(g); R.world[i].premultiply(qb); }
      p.add(this.shift);
    }
    for (let s = 0; s < 2; s++) {
      const t = thigh(s), f = foot(s);
      R.at[t].add(this.shift);
      leg(R, t, feet[s], 0);
      R.world[f].copy(turns[s * 2]); R.world[f + 1].copy(turns[s * 2 + 1]);
      R.at[f + 1].subVectors(R.rest[f + 1], R.rest[f]).applyQuaternion(R.world[f]).add(R.at[f]);
    }
    return R;
  }

  private hang(R: Rig, s: number, st: Stance, stride: number) {
    const u = upper(s), f = fore(s), h = hand(s), x = s ? 1 : -1, S = R.at[u], W = R.at[h];
    const free = smooth(0.2, 0.35, S.y - W.y) * smooth(0.4, 0.25, S.z - W.z) * smooth(0.4, 0.9, st.down);
    if (free <= 0.01) return;
    const swing = (R.at[HIPS].z - W.z) * 0.6;
    const side = Math.max(Math.abs(W.x - R.at[HIPS].x), 0.25);
    e.set(R.at[HIPS].x + x * side, W.y + 0.02, Math.min(W.z, st.eye.z + 0.2 - swing * (0.3 + 0.7 * stride)));
    e.lerp(W, 1 - free);
    const l1 = R.len(u, f), l2 = R.len(f, h);
    a.subVectors(e, S);
    const dist = clamp(a.length(), 0.2, (l1 + l2) * 0.985);
    a.normalize(); e.copy(S).addScaledVector(a, dist);
    b.set(x * 0.5, 0, 1); b.addScaledVector(a, -b.dot(a)).normalize();
    const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    g.copy(S).addScaledVector(a, along).addScaledVector(b, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    c.subVectors(R.at[f], S).normalize(); d.subVectors(g, S).normalize();
    R.world[u].premultiply(qa.setFromUnitVectors(c, d));
    c.subVectors(W, R.at[f]).normalize(); d.subVectors(e, g).normalize();
    qa.setFromUnitVectors(c, d);
    R.world[f].premultiply(qa); R.world[h].premultiply(qa);
    c.copy(DOWN).applyQuaternion(R.world[h]);
    R.world[h].premultiply(qb.identity().slerp(qa.setFromUnitVectors(c, d), 0.7 * free));
    R.at[f].copy(g); W.copy(e);
    R.world[fing(s)].copy(R.world[h]);
    R.at[fing(s)].subVectors(R.rest[fing(s)], R.rest[h]).applyQuaternion(R.world[h]).add(W);
  }
}
