import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { Hang } from '../animdeform/hang.ts';
import { tuning } from '../climb/pose/authored.ts';
import type { ExpressionState, HandShape } from '../express/driver.ts';
import { JAW, NB, PARENT, fing, fore, hand, sx } from '../rig.ts';
import type { DetailRig, Digit, Hand } from './bind.ts';
import type { Grip } from './grip.ts';
import { REST_SPREAD, REST_THUMB, bendOf, closure, toward, CLIP_JAW, RANGES, jawCap, BROW_IN, BROW_OUT, CHAINS, CORNER, COUNT, EYE, FAN, LID_LOW, LID_UP, LINKS, MOODS, MOUTH, SWAY, THUMB, TWIST, TWIST_SHARE, digit } from './joints.ts';
import { Swing, type Stance } from './sway.ts';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const one = (x: number | undefined) => (x === undefined || !(x > 0) ? 0 : x > 1 ? 1 : x);
const finite = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x : 0);
const ID = new Quaternion(), AX = new Vector3(1, 0, 0), AY = new Vector3(0, 1, 0), E = new Euler(0, 0, 0, 'YXZ');
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), clipQ = new Quaternion(), full = new Quaternion(), loc = new Quaternion();
const va = new Vector3(), vb = new Vector3(), vc = new Vector3(), clipT = new Vector3();
const MOOD_LIST = [MOODS.smile, MOODS.frown, MOODS.surprise];
const SHIFTS = [BROW_IN, BROW_OUT, CORNER];

function roll(q: Quaternion, axis: Vector3) {
  const s = q.w < 0 ? -1 : 1;
  return 2 * Math.atan2(s * (q.x * axis.x + q.y * axis.y + q.z * axis.z), s * q.w);
}

export class Poser {
  readonly q = Array.from({ length: COUNT }, () => new Quaternion());
  readonly t = Array.from({ length: COUNT }, () => new Vector3());
  readonly swings = Array.from({ length: CHAINS }, () => new Swing());
  private hangs = Array.from({ length: CHAINS }, () => new Hang());
  readonly stance: Stance = { x: 0, y: 0, z: 0, yaw: 0, size: 1, flip: 1 };
  private mood = new Float64Array(3);
  grip: Grip | null = null;
  private took = 0;
  private src: Float32Array = new Float32Array(8); private o = 0;

  reset() { for (const s of this.swings) s.reset(); for (const h of this.hangs) h.reset(); }
  carry(g: Grip | null, dt: number, now = false) {
    if (g && g !== this.grip) { this.grip = g; this.took = 0; }
    this.took = clamp(now ? (g ? 1 : 0) : this.took + (g ? 8 : -8) * dt, 0, 1);
    if (!this.took && !g) this.grip = null;
  }
  get sway() { let m = 0; for (const s of this.swings) m = Math.max(m, s.bend); return m; }

  private rel(out: Quaternion, b: number) { return out.fromArray(this.src, this.o + PARENT[b] * 8).invert().multiply(qc.fromArray(this.src, this.o + b * 8)); }
  private folded(b: number) {
    this.rel(clipQ, b);
    clipT.fromArray(this.src, this.o + b * 8 + 4).sub(va.fromArray(this.src, this.o + PARENT[b] * 8 + 4)).applyQuaternion(qc.fromArray(this.src, this.o + PARENT[b] * 8).invert());
  }

  private link(k: number, parent: number, r: Quaternion, p: Vector3) {
    const q = this.q[k], t = this.t[k];
    if (parent < 0) { q.copy(r); t.copy(p).applyQuaternion(r).negate().add(p); return; }
    q.multiplyQuaternions(this.q[parent], r);
    t.copy(p).applyQuaternion(r).negate().add(p).applyQuaternion(this.q[parent]).add(this.t[parent]);
  }

  private fingers(H: Hand, s: number, st: HandShape, w: number, G: Grip | null) {
    this.folded(fing(s));
    const curl = st.curl, on = G ? this.took * this.took * (3 - 2 * this.took) : 0;
    const spread = Math.max(0, (one(st.spread) - REST_SPREAD) / (1 - REST_SPREAD)) * (1 - on) * w;
    for (let f = 0; f < THUMB; f++) {
      const d = H.digits[f], k = digit(s, f, 0);
      if (w <= 0) {
        for (let j = 0; j < 3; j++) { this.q[k + j].copy(clipQ); this.t[k + j].copy(clipT); }
        continue;
      }
      let u = closure(f, one(curl[f]));
      if (G) u += (G.fit + u * G.keep - u) * on;
      const c = u > 0 ? toward(u) : 0;
      full.setFromAxisAngle(H.fan, d.gather * c * c + FAN[f] * spread * (1 - c)).multiply(loc.setFromAxisAngle(d.axis[0], this.bend(G, on, d, 0, u)));
      this.q[k].slerpQuaternions(clipQ, full, w);
      vb.copy(d.at[0]).applyQuaternion(clipQ).add(clipT).lerp(d.at[0], w);
      this.t[k].copy(d.at[0]).applyQuaternion(this.q[k]).negate().add(vb);
      for (let j = 1; j < 3; j++) this.link(k + j, k + j - 1, loc.setFromAxisAngle(d.axis[j], this.bend(G, on, d, j, u) * w), d.at[j]);
    }
    const d = H.digits[THUMB], k = digit(s, THUMB, 0);
    let c = clamp((one(st.thumb) - REST_THUMB) / (1 - REST_THUMB), 0, 1);
    const closed = (closure(0, one(curl[0])) + closure(1, one(curl[1]))) / 2;
    let wrap = clamp((closed - 0.6) / 0.35, 0, 1);
    if (G) { c *= 1 + (G.thumb - 1) * on; wrap *= 1 - on; }
    for (let j = 0; j < 3; j++) {
      full.slerpQuaternions(H.hold[j], H.wrap[j], wrap);
      this.link(k + j, j ? k + j - 1 : -1, loc.slerpQuaternions(ID, full, c * w), d.at[j]);
    }
  }
  private bend(G: Grip | null, on: number, d: Digit, j: number, u: number) {
    const a = bendOf(d, j, u);
    return G ? a + G.more[j] * on : a;
  }

  private face(D: DetailRig, st: ExpressionState | null, w: number) {
    const F = D.range, R = RANGES, m = this.mood, L = D.lids;
    m[0] = one(st?.smile); m[1] = one(st?.frown); m[2] = one(st?.surprise);
    let up = 0, low = 0, jaw = one(st?.jaw);
    for (let i = 0; i < 3; i++) { const M = MOOD_LIST[i]; up += M.up * m[i]; low += M.low * m[i]; jaw += M.jaw * m[i]; }
    const blink = one(st?.blink), g = st?.gaze;
    up = Math.max(up - blink * R.lidUpper, Math.min(up, 0));
    const side = D.gaze ? D.gaze[0] : R.gazeYaw * F.gaze, high = D.gaze ? D.gaze[1] : R.gazeUp * F.gaze, deep = D.gaze ? D.gaze[2] : R.gazeDown * F.gaze;
    const yaw = clamp(finite(g?.[0]), -side, side) * w, pitch = clamp(finite(g?.[1]), -deep, high) * w;
    let open = 0;
    if (D.has[MOUTH]) {
      const cap = jawCap(F), given = (clamp(-roll(this.rel(qb, JAW), AX), 0, CLIP_JAW) / CLIP_JAW) * cap;
      open = given + (Math.max(given, Math.min(1, jaw) * cap) - given) * w;
      this.link(MOUTH, -1, loc.setFromAxisAngle(AX, -open), vc.fromArray(D.pivot, MOUTH * 3));
    }
    if (D.living && !tuning(D)?.asked) up -= clamp(pitch * 0.4, -0.04, 0.07) * Math.min(1, D.living);
    up = Math.max(up, -R.lidLift);
    for (let s = 0; s < 2; s++) {
      if (D.has[EYE + s]) {
        this.link(EYE + s, -1, loc.setFromEuler(E.set(pitch, yaw, 0, 'YXZ')), vc.fromArray(D.pivot, (EYE + s) * 3));
        if (L) this.t[EYE + s].z += L.r[s] * 0.3 * Math.min(1, F.blink) * blink * blink * w;
      }
      if (L) {
        const a = Math.max(0, up) / R.lidUpper, b = (low / R.lidLower) * 0.6, u = (a + (1 - a) * blink) * w, l = (b + (1 - b) * blink) * w;
        this.slide(LID_UP + s, D, -L.up[s] * u, L.r[s], u); this.slide(LID_LOW + s, D, L.low[s] * l, L.r[s], l);
      } else {
        const k = F.blink * w;
        if (D.has[LID_UP + s]) this.link(LID_UP + s, -1, loc.setFromAxisAngle(AX, -(up + (R.lidUpper - up) * blink) * k), vc.fromArray(D.pivot, (LID_UP + s) * 3));
        if (D.has[LID_LOW + s]) this.link(LID_LOW + s, -1, loc.setFromAxisAngle(AX, (low + (R.lidLower - low) * blink) * k), vc.fromArray(D.pivot, (LID_LOW + s) * 3));
      }
      for (let n = 0; n < 3; n++) {
        const k = SHIFTS[n] + s;
        if (!D.has[k]) continue;
        vb.set(0, 0, 0);
        for (let i = 0; i < 3; i++) { const M = MOOD_LIST[i], o = n === 0 ? M.inner : n === 1 ? M.outer : M.corner; vb.x += o[0] * m[i]; vb.y += o[1] * m[i]; vb.z += o[2] * m[i]; }
        vb.x *= sx(s); vb.clampLength(0, R.reach).multiplyScalar((n === 2 ? F.mouth : F.brow) * w);
        if (n === 2 && D.has[MOUTH]) {
          this.link(k, -1, loc.setFromAxisAngle(AX, (-open / 2) * w), va.fromArray(D.pivot, MOUTH * 3));
          this.t[k].add(vb);
        } else { this.q[k].identity(); this.t[k].copy(vb); }
      }
    }
  }

  private slide(k: number, D: DetailRig, dy: number, r: number, u: number) {
    const tip = (dy / r) * 0.4;
    this.link(k, -1, loc.setFromAxisAngle(AX, tip), vc.fromArray(D.pivot, k * 3));
    this.t[k].y += dy - Math.sin(tip) * r; this.t[k].z -= (1 - Math.cos(tip)) * r + 0.05 * r * u;
  }

  pose(D: DetailRig, src: Float32Array, o: number, st: ExpressionState, w: number, out: Float32Array, b: number, dt: number, gripOnly = false) {
    this.src = src; this.o = o;
    for (let i = 0; i < NB * 8; i++) out[b + i] = src[o + i];
    for (let i = 0; i < D.freed.length; i++) {
      const f = D.freed[i], p = PARENT[f];
      for (let c = 0; c < 8; c++) out[b + f * 8 + c] = src[o + p * 8 + c];
    }
    for (let s = 0; s < 2; s++) {
      const H = D.hands[s];
      if (H) this.fingers(H, s, st.hands[s], w, this.grip?.side === s ? this.grip : null);
      if (D.has[TWIST + s]) {
        const r = gripOnly ? 0 : roll(this.rel(qb, hand(s)), AY), keep = 1 - clamp((Math.abs(r) - 2) / 0.8, 0, 1);
        this.link(TWIST + s, -1, loc.setFromAxisAngle(AY, clamp(r, -1.8, 1.8) * keep * TWIST_SHARE * w), va.fromArray(D.pivot, (TWIST + s) * 3));
      }
    }
    this.face(D, gripOnly ? null : st, gripOnly ? 0 : w);
    for (let c = 0; c < D.chains.length; c++) {
      const ch = D.chains[c], S = this.swings[c], n = ch.at.length - 1, at = o + ch.on * 8;
      if (gripOnly) S.reset(); else S.step(ch, qa.fromArray(src, at), va.fromArray(src, at + 4), this.stance, dt);
      const turn = gripOnly ? S.turn : this.hangs[c].apply(ch, qa, S.turn, dt);
      for (let l = 0; l < n; l++) { const k = SWAY + c * LINKS + l; this.link(k, l ? k - 1 : -1, loc.slerpQuaternions(ID, turn[l], w), ch.at[l]); }
    }
    for (let j = 0; j < COUNT; j++) {
      const i = b + (NB + j) * 8;
      if (D.has[j]) {
        const q = this.q[j], t = this.t[j];
        out[i] = q.x; out[i + 1] = q.y; out[i + 2] = q.z; out[i + 3] = q.w; out[i + 4] = t.x; out[i + 5] = t.y; out[i + 6] = t.z;
      } else { out[i] = out[i + 1] = out[i + 2] = out[i + 4] = out[i + 5] = out[i + 6] = 0; out[i + 3] = 1; }
    }
    for (let s = 0; s < 2; s++) {
      const L = D.lids, full = L ? (L.up[s] / L.r[s]) * 0.4 : RANGES.lidUpper * D.range.blink;
      out[b + (NB + LID_UP + s) * 8 + 7] = D.has[LID_UP + s] && full > 1e-3 ? 1 / full : 0;
    }
  }
}
