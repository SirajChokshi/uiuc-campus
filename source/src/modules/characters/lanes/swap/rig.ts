import { Quaternion, Vector3 } from 'three/webgpu';
import { Hang } from '../../animdeform/hang.ts';
import type { Chain, DetailRig } from '../../detail/bind.ts';
import { CHAINS, LINKS, SWAY, THUMB, digit } from '../../detail/joints.ts';
import type { Poser } from '../../detail/pose.ts';
import { Swing } from '../../detail/sway.ts';
import { NB, fing, hand } from '../../rig.ts';
import type { Member } from '../../roster.ts';

const EASE = 0.3, REACH = 0.2, armed = new WeakSet<object>();
const q = new Quaternion(), r = new Quaternion(), v = new Vector3(), u = new Vector3(), w = new Vector3(), r2 = new Vector3(), ID = new Quaternion();
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return 1 - k * k * (3 - 2 * k); };

export function samePerson(was: Member, next: Member) {
  if (was === next) return true;
  if (!was.id || !next.id || was.model !== next.model) return false;
  return was.id === next.id || was.id.who === next.id.who;
}

function match(was: readonly Chain[], c: Chain) {
  let best = -1, d = REACH;
  for (let i = 0; i < was.length; i++) {
    const o = was[i];
    if (o.on !== c.on && !(o.on <= 4 && c.on <= 4 && o.on >= 2 && c.on >= 2)) continue;
    const e = o.at[0].distanceTo(c.at[0]) + 0.5 * o.at[o.at.length - 1].distanceTo(c.at[c.at.length - 1]);
    if (e < d) { d = e; best = i; }
  }
  return best;
}

function write(P: Poser, i: number, out: Float32Array, b: number) {
  const o = b + (NB + i) * 8, a = P.q[i], t = P.t[i];
  out[o] = a.x; out[o + 1] = a.y; out[o + 2] = a.z; out[o + 3] = a.w; out[o + 4] = t.x; out[o + 5] = t.y; out[o + 6] = t.z;
}

export function knuckleOf(P: Poser, D: DetailRig, s: number, pivot: Vector3, out: Quaternion, table?: Float32Array, b = -1) {
  const H = D.hands[s];
  if (!H) return false;
  u.set(0, 0, 0); v.set(0, 0, 0);
  for (let f = 0; f < THUMB; f++) {
    const tip = H.digits[f].at[3], k = digit(s, f, 2);
    u.add(tip);
    if (table && b >= 0) { const o = b + (NB + k) * 8; v.add(w.copy(tip).applyQuaternion(q.fromArray(table, o)).add(r2.fromArray(table, o + 4))); }
    else v.add(w.copy(tip).applyQuaternion(P.q[k]).add(P.t[k]));
  }
  u.divideScalar(THUMB).sub(pivot).normalize(); v.divideScalar(THUMB).sub(pivot).normalize();
  out.setFromUnitVectors(u, v);
  return true;
}

export class RigCarry {
  private t = 1;
  private due: DetailRig | null = null;
  private owed = false;
  private fingers = Array.from({ length: 30 }, () => new Quaternion());
  private had = [false, false];
  private sway = new Float32Array(CHAINS);
  private links = Array.from({ length: LINKS }, () => new Quaternion());

  reset() { this.t = 1; this.owed = false; }

  swap(P: Poser, was: DetailRig, next: DetailRig) {
    for (let i = 0; i < 30; i++) this.fingers[i].copy(P.q[i]);
    for (let s = 0; s < 2; s++) this.had[s] = !!was.hands[s];
    const swings = P.swings.map((s) => s.copy(new Swing())), hangs = P.hangs.map((h) => h.copy(new Hang()));
    const left = ease(this.t), before = this.sway.slice();
    for (let c = 0; c < CHAINS; c++) {
      const i = c < next.chains.length ? match(was.chains, next.chains[c]) : -1;
      if (i < 0) { P.swings[c].reset(); P.hangs[c].reset(); this.sway[c] = 1; continue; }
      swings[i].copy(P.swings[c], was.chains[i].at.length - 1, next.chains[c].at.length - 1);
      hangs[i].copy(P.hangs[c]);
      this.sway[c] = before[i] * left;
    }
    this.t = 0; this.owed = true;
  }

  arm(P: Poser, D: DetailRig) {
    if (!armed.has(P)) {
      armed.add(P);
      const pose = P.pose;
      (P as { pose: (...a: never[]) => unknown }).pose = (...a: never[]) => {
        const r = (pose as (...a: never[]) => unknown).apply(P, a);
        const [d, t, o, , , , b, dt] = a as unknown as [DetailRig, Float32Array, number, unknown, number, unknown, number, number];
        if (d === this.due) { this.due = null; this.apply(P, d, t, o, b, dt); }
        return r;
      };
    }
    this.due = this.t < 1 ? D : null;
  }

  apply(P: Poser, D: DetailRig, table: Float32Array, o: number, b: number, dt: number) {
    if (this.t >= 1) return;
    if (this.owed) {
      this.owed = false;
      for (let s = 0; s < 2; s++) {
        if (!D.hands[s]) continue;
        const k = s * 15;
        r.fromArray(table, o + hand(s) * 8).invert().multiply(q.fromArray(table, o + fing(s) * 8));
        for (let i = 0; i < 15; i++) {
          if (!this.had[s]) this.fingers[k + i].copy(i < THUMB * 3 ? r : ID);
          this.fingers[k + i].multiply(q.copy(P.q[k + i]).invert());
        }
      }
    }
    this.t += Math.max(0, dt) / EASE;
    const w = ease(this.t);
    for (let s = 0; s < 2; s++) {
      const H = D.hands[s];
      if (!H) continue;
      for (let f = 0; f <= THUMB; f++) {
        const d = H.digits[f], k = digit(s, f, 0);
        v.copy(d.at[0]).applyQuaternion(P.q[k]).add(P.t[k]);
        for (let j = 0; j < 3; j++) {
          const i = k + j;
          if (j) v.copy(d.at[j]).applyQuaternion(P.q[i - 1]).add(P.t[i - 1]);
          P.q[i].premultiply(q.copy(ID).slerp(this.fingers[i], w));
          P.t[i].copy(d.at[j]).applyQuaternion(P.q[i]).negate().add(v);
          write(P, i, table, b);
        }
      }
    }
    for (let c = 0; c < D.chains.length; c++) {
      const k = 1 - this.sway[c] * w;
      if (k >= 1) continue;
      const ch = D.chains[c], n = ch.at.length - 1, at = SWAY + c * LINKS;
      for (let l = 0; l < n; l++) this.links[l].copy(P.q[at + l]).slerp(ID, 1 - k);
      for (let l = 0; l < n; l++) {
        const i = at + l;
        if (l) v.copy(ch.at[l]).applyQuaternion(P.q[i - 1]).add(P.t[i - 1]); else v.copy(ch.at[0]);
        P.q[i].copy(this.links[l]);
        P.t[i].copy(ch.at[l]).applyQuaternion(P.q[i]).negate().add(v);
        write(P, i, table, b);
      }
    }
  }
}
