import { Quaternion, Vector3 } from 'three/webgpu';
import type { Chain, Part } from '../detail/bind.ts';
import { LINKS } from '../detail/joints.ts';
import { CHEST, HEAD, NECK } from '../rig.ts';

const floors = new WeakMap<Chain, Float32Array>();
const ID = new Quaternion(), DOWN = new Vector3(0, -1, 0);
const lean = new Vector3(), g = new Vector3(), u = new Vector3(), want = new Vector3(), at = new Vector3(), end = new Vector3(), inv = new Quaternion(), all = new Quaternion(), shift = new Vector3(), one = new Quaternion(), off = new Vector3();

export function measureHang(chains: readonly Chain[], parts: readonly Part[]) {
  for (const c of chains) {
    if ((c.on !== CHEST && c.on !== NECK && c.on !== HEAD) || c.away.z < 0.7) continue;
    const n = c.at.length, back = new Float32Array(n).fill(-1);
    for (const p of parts) {
      if (p.kind !== 'body') continue;
      for (let i = 0; i < p.n; i++) {
        const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
        for (let l = 1; l < n; l++) {
          const a = c.at[l];
          if (z <= back[l] || Math.abs(x - a.x) > 0.04 || Math.abs(y - a.y) > 0.03) continue;
          let torso = 0;
          for (let k = i * 4; k < i * 4 + 4; k++) if (p.B[k] <= HEAD) torso += p.W[k];
          if (torso > 0.5) back[l] = z;
        }
      }
    }
    for (let l = 1; l < n; l++) back[l] = back[l] < 0 ? c.at[l].z : Math.min(c.at[l].z, back[l] + 0.025);
    floors.set(c, back);
  }
}

export class Hang {
  private pull = new Vector3(0, -1, 0);
  private seen = false;
  private out = Array.from({ length: LINKS }, () => new Quaternion());

  reset() { this.seen = false; }

  apply(c: Chain, q: Quaternion, turns: Quaternion[], dt: number): Quaternion[] {
    const back = floors.get(c);
    if (!back) return turns;
    g.copy(DOWN).applyQuaternion(inv.copy(q).invert());
    if (!this.seen || dt > 0.5) { this.pull.copy(g); this.seen = true; } else if (dt > 0) this.pull.lerp(g, 1 - Math.exp(-8 * dt)).normalize();
    const tilt = Math.acos(Math.min(1, Math.max(-1, -this.pull.y))), k = Math.min(1, Math.max(0, (tilt - 0.12) / 0.4));
    if (k <= 0) return turns;
    lean.copy(DOWN).lerp(this.pull, k * k * (3 - 2 * k)).normalize();
    const n = c.at.length - 1;
    all.identity(); shift.set(0, 0, 0);
    for (let l = 0; l < n; l++) {
      const p = c.at[l];
      u.subVectors(c.at[l + 1], p);
      const len = u.length();
      u.divideScalar(len);
      want.copy(lean).add(u).sub(DOWN).normalize();
      at.copy(p).applyQuaternion(all).add(shift);
      end.copy(at).addScaledVector(want, len);
      if (end.z < back[l + 1]) {
        const dz = Math.min(1, Math.max(-1, (back[l + 1] - at.z) / len)), h = Math.hypot(want.x, want.y) || 1, k = Math.sqrt(1 - dz * dz) / h;
        want.set(want.x * k, want.y * k, dz);
      }
      want.applyQuaternion(inv.copy(all).invert());
      one.setFromUnitVectors(u, want);
      const ang = 2 * Math.acos(Math.min(1, Math.abs(one.w)));
      if (ang > 0.5) one.slerp(ID, 1 - 0.5 / ang);
      off.copy(p).applyQuaternion(one).negate().add(p);
      shift.add(off.applyQuaternion(all));
      all.multiply(one);
      this.out[l].multiplyQuaternions(one, turns[l]);
    }
    return this.out;
  }
}
