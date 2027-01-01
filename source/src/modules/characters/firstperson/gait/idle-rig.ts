
import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { orient } from '../arms/solve.ts';
import { Posed, bend, setBend, type Bend, type Form } from './idle-form.ts';
import { clamp, lerp } from './kit.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const a = V(), b = V(), c = V(), d = V(), e = V(), inv = Q(), turn = Q(), part = Q(), none = Q();

const LOWER = 0.03;

export const go = (t0: number, t1: number, t: number) => { const u = clamp((t - t0) / (t1 - t0), 0, 1); return u * u * u * (10 + u * (6 * u - 15)); };
export const span = (a0: number, b0: number, c0: number, d0: number, t: number) => go(a0, b0, t) * (1 - go(c0, d0, t));

export function square(v: THREE.Vector3, n: THREE.Vector3) { return v.addScaledVector(n, -v.dot(n)).normalize(); }

const FLEX = 0.75, EXTEND = 0.72, RADIAL = 0.24, ULNAR = 0.38;

export function strain(P: Posed, fore: THREE.Vector3) {
  e.copy(fore).applyQuaternion(inv.copy(P.q).invert());
  const z = Math.max(-e.z, 0.05), flex = Math.atan2(e.y, z), ulnar = Math.atan2(-e.x * P.x, z);
  return Math.hypot(flex / (flex > 0 ? FLEX : EXTEND), ulnar / (ulnar > 0 ? ULNAR : RADIAL));
}

export class Ask {
  f = V(); p = V();
  fore = V();
  back = V();
  up = 0;
  off = V();
  grip = 1;
}

class Ease { k = new Float32Array(9); live = false; }

const tmp = bend(), probe = V(), n0 = V();

export class Pair {
  F!: Form;
  A = [new Posed(), new Posed()];
  ask = [new Ask(), new Ask()];
  bend: Bend[] = [bend(), bend()];
  drift = V();
  dt = 1 / 30;
  private ease = [new Ease(), new Ease()];
  private sunk = [0, 0]; private sunkLive = [false, false];
  k = 1;

  init(F: Form) { this.F = F; this.k = (F.upper + F.fore) / 0.538; this.A[0].init(F, 0); this.A[1].init(F, 1); this.reset(); return this; }
  reset() { for (let i = 0; i < 2; i++) { this.ease[i].live = false; this.sunkLive[i] = false; this.ask[i].grip = 1; } }

  at(x: number, y: number, z: number, o: THREE.Vector3) { return o.set(x * this.k, (y - LOWER) * this.k, -z * this.k).add(this.drift); }

  face(i: number) { orient(this.ask[i].f, this.ask[i].p, this.A[i].q); return this.A[i].place(); }

  along(i: number, palm: THREE.Vector3, flex: number, ulnar = 0) {
    const K = this.ask[i];
    K.fore.normalize();
    square(K.p.copy(palm), K.fore);
    c.crossVectors(K.fore, K.p).multiplyScalar(this.A[i].x);
    K.f.copy(K.fore).addScaledVector(K.p, Math.tan(flex)).addScaledVector(c, Math.tan(ulnar)).normalize();
    return this.face(i);
  }

  lay(i: number, edge = 0.85) {
    const P = this.A[i], K = this.ask[i], F = this.F;
    P.dir(0, 0, -1, a);
    b.copy(K.fore).normalize();
    const st = strain(P, b);
    if (st > edge) {
      turn.setFromUnitVectors(a, b);
      let lo = 0, hi = 1;
      for (let n = 0; n < 7; n++) { const m = (lo + hi) / 2; c.copy(a).applyQuaternion(part.slerpQuaternions(none, turn, m)); if (strain(P, c) > edge) hi = m; else lo = m; }
      b.copy(a).applyQuaternion(part.slerpQuaternions(none, turn, lo));
    }
    P.E.copy(P.W).addScaledVector(b, -F.fore);
    P.arm();
    c.copy(K.back).normalize();
    const along = clamp(c.dot(b), -0.5, 0.1);
    square(d.copy(c), b);
    square(P.dir(-1, 0.2, 0, a), b);
    const tw = Math.atan2(e.crossVectors(a, d).dot(b), a.dot(d));
    if (Math.abs(tw) > 1.0) d.applyAxisAngle(b, -clamp((tw - Math.sign(tw) * 1.0) * 0.8, -0.8, 0.8));
    c.copy(d).multiplyScalar(Math.sqrt(1 - along * along)).addScaledVector(b, along);
    P.S.copy(P.E).addScaledVector(c, F.upper);
    return P;
  }

  settle(i: number, n: THREE.Vector3, sink = 0.001, back = false, rate = 30) {
    const P = this.A[i], O = this.A[1 - i];
    n0.copy(n).normalize();
    probe.copy(P.W);
    const at = (x: number) => { P.W.copy(probe).addScaledVector(n0, x); const g = P.gap(O); return (back ? Math.min(g, P.gap(O, true)) : g) + sink; };
    let hi = 0.08, lo = hi, s = hi;
    for (let it = 0; it < 50; it++) {
      const g = at(s);
      lo = s;
      if (g < 0.0005 || s <= -0.05) break;
      hi = s;
      s = Math.max(-0.05, s - clamp(g * 0.8, 0.003, 0.008));
    }
    for (let it = 0; it < 7 && hi - lo > 0.0004; it++) { const m = (lo + hi) / 2; if (at(m) < 0) lo = m; else hi = m; }
    s = hi;
    if (this.sunkLive[i] && rate > 0) s = Math.max(s - 0.0015, lerp(this.sunk[i], s, 1 - Math.exp(-rate * this.dt)));
    this.sunk[i] = s; this.sunkLive[i] = true;
    P.W.copy(probe).addScaledVector(n0, s);
    return s;
  }

  private eased(i: number, slot: number, v: number, rate: number, over = 9) {
    const E = this.ease[i];
    E.k[slot] = E.live ? Math.min(v + over, lerp(E.k[slot], v, 1 - Math.exp(-rate * this.dt))) : v;
    return E.k[slot];
  }
  done() { this.ease[0].live = this.ease[1].live = true; }

  close(i: number, f: number, open: Bend, shut: Bend, most = 1, give = 0.0008, rate = 22, lead = 0.35) {
    const P = this.A[i], O = this.A[1 - i], o = f * 4, out = this.bend[i];
    const set = (u: number, w: number) => {
      const c = u * lead + w * (1 - lead);
      setBend(tmp, f, lerp(open[o], shut[o], u), lerp(open[o + 1], shut[o + 1], u), lerp(open[o + 2], shut[o + 2], c), lerp(open[o + 3], shut[o + 3], c));
      P.finger(tmp, f);
    };
    const seek = (second: boolean, u: number, top: number) => {
      const at = (x: number) => { if (second) set(u, x); else set(x, 0); return P.room(f, O, second ? 1 : 0) + give; };
      if (top <= 0 || at(0) < 0) return 0;
      const N = 6;
      let prev = 0;
      for (let n = 1; n <= N; n++) {
        const x = (n / N) * top;
        if (at(x) < 0) {
          let lo = prev, hi = x;
          for (let m = 0; m < 5; m++) { const mid = (lo + hi) / 2; if (at(mid) < 0) hi = mid; else lo = mid; }
          return lo;
        }
        prev = x;
      }
      return top;
    };
    const u0 = seek(false, 0, most), u = this.eased(i, f * 2, u0, rate, 0.08);
    const w = this.eased(i, f * 2 + 1, seek(true, u, most), rate, 0.12);
    set(u, w);
    for (let k = 0; k < 4; k++) out[o + k] = tmp[o + k];
  }

  rest(i: number, base: Shape, to: THREE.Vector3, n: THREE.Vector3, curl: number, most = 0.7, give = 0.001, rate = 20) {
    const P = this.A[i], O = this.A[1 - i];
    let lift = 0;
    for (let it = 0; it < 6; it++) {
      P.aim(base, probe.copy(to).addScaledVector(n, lift), curl, most);
      const g = P.room(4, O, 1) + give;
      if (g > -0.0005) break;
      lift = Math.min(0.06, lift - g * 1.2);
    }
    const l = this.eased(i, 8, lift, rate);
    P.aim(base, probe.copy(to).addScaledVector(n, Math.max(l, lift - 0.002)), curl, most);
  }

  free(i: number) { this.A[i].bendAll(this.bend[i]); }
}
