import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { ease } from '../../motionfx/pose.ts';
import { CHEST, HEAD, NB, NECK, PARENT, Rig, foot, fore, hand, thigh, upper } from '../../rig.ts';

const FPS = 30;
const ARMS = [0, 1].flatMap((s) => [upper(s), fore(s), hand(s)]);

const OFFSET: [number, number][] = [[NECK, -0.08], [HEAD, -0.12], [CHEST, 0.07], [upper(0), 0.08], [fore(0), 0.12], [hand(0), 0.16]];
const FOLLOW: [number, number][] = [[CHEST, 0.03], [HEAD, 0.04], [upper(0), 0.06], [fore(0), 0.05], [hand(0), 0.08], [hand(1), 0.06]];

const qa = new Quaternion(), qb = new Quaternion(), v = new Vector3();
const deg = (a: Quaternion, b: Quaternion) => (a.angleTo(b) * 180) / Math.PI;

function blur(src: Quaternion[], sigma: number) {
  const R = Math.ceil(sigma * 3), n = src.length;
  return src.map((c, i) => {
    let x = 0, y = 0, z = 0, w = 0;
    for (let k = -R; k <= R; k++) {
      const q = src[Math.min(n - 1, Math.max(0, i + k))], g = Math.exp(-(k * k) / (2 * sigma * sigma)) * (q.dot(c) < 0 ? -1 : 1);
      x += q.x * g; y += q.y * g; z += q.z * g; w += q.w * g;
    }
    return new Quaternion(x, y, z, w).normalize();
  });
}

function spring(x: Vector3[], freq: number, damp: number) {
  const k = (2 * Math.PI * freq) ** 2, c = 2 * damp * 2 * Math.PI * freq, dt = 1 / FPS / 4;
  const y = x[0].clone(), vel = new Vector3();
  return x.map((t) => {
    for (let s = 0; s < 4; s++) { vel.addScaledVector(v.subVectors(t, y), k * dt).multiplyScalar(1 - c * dt); y.addScaledVector(vel, dt); }
    return y.clone();
  });
}

export function polish(c: Clip, rig: Rig, sway = true): Clip {
  const r = new Rig(rig.rest.flatMap((p) => p.toArray())), n = Math.max(8, Math.round(c.dur * FPS));
  const L: Quaternion[][] = Array.from({ length: NB }, () => []), root: Vector3[] = [];
  for (let f = 0; f <= n; f++) {
    c.pose(r.reset(), f / n);
    for (let i = 0; i < NB; i++) L[i].push(r.local[i].clone());
    root.push(r.root.clone());
  }
  const put = (f: number) => { for (let i = 0; i < NB; i++) r.local[i].copy(L[i][f]); r.root.copy(root[f]); return r.fk(); };
  const feet = root.map((_, f) => { put(f); return [0, 1].map((s) => [r.at[foot(s)].clone(), r.world[foot(s)].clone()] as const); });

  for (let pass = 0; pass < 5; pass++) for (const i of ARMS) {
    const hot = L[i].map((q, f) => (f ? Math.min(1, Math.max(0, (deg(L[i][f - 1], q) - 15) / 10)) : 0));
    if (!hot.some((h) => h > 0)) continue;
    const S = blur(L[i], 3);
    L[i] = L[i].map((q, f) => {
      let w = 0;
      for (let k = -6; k <= 6; k++) w = Math.max(w, (hot[f + k] ?? 0) * (1 - Math.abs(k) / 7));
      return q.clone().slerp(S[f], Math.min(1, w * 1.5));
    });
  }

  const edge = (f: number, e: number) => ease(0, e * FPS, f) * ease(0, e * FPS, n - f);
  for (const [i, s] of sway ? OFFSET : []) {
    const src = L[i];
    L[i] = src.map((_, f) => {
      const x = Math.min(n, Math.max(0, f - s * FPS * edge(f, 0.25))), a = Math.min(n - 1, Math.floor(x));
      return new Quaternion().slerpQuaternions(src[a], src[a + 1], x - a);
    });
  }

  for (const [i, g] of sway ? FOLLOW : []) {
    const W = root.map((_, f) => put(f).world[PARENT[i]].clone());
    const vel = W.map((q, f) => {
      if (!f) return new Vector3();
      qa.copy(W[f - 1]).invert().premultiply(q);
      if (qa.w < 0) qa.set(-qa.x, -qa.y, -qa.z, -qa.w);
      const s = Math.hypot(qa.x, qa.y, qa.z), a = 2 * Math.atan2(s, qa.w);
      return s > 1e-9 ? new Vector3(qa.x, qa.y, qa.z).multiplyScalar((a / s) * FPS) : new Vector3();
    });
    const S = spring(vel, 3, 0.45), lim = (12 * Math.PI) / 180;
    for (let f = 0; f <= n; f++) {
      const d = S[f].clone().sub(vel[f]).multiplyScalar(g * edge(f, 0.2)), m = d.length();
      if (m < 1e-6) continue;
      qb.setFromAxisAngle(d.divideScalar(m), lim * Math.tanh(m / lim));
      qa.copy(W[f]).invert().multiply(qb).multiply(W[f]);
      L[i][f].premultiply(qa);
    }
  }

  for (let f = 1; sway && f < n; f++) {
    put(f);
    for (const s of [0, 1]) { r.reach(thigh(s), feet[f][s][0], 0); r.turnTo(foot(s), feet[f][s][1]); }
    for (let i = thigh(0); i < NB; i++) L[i][f].copy(r.local[i]);
  }

  return {
    ...c, frames: n,
    pose(o, t) {
      const x = Math.min(n, Math.max(0, t * n)), a = Math.min(n - 1, Math.floor(x)), u = x - a;
      for (let i = 0; i < NB; i++) o.local[i].slerpQuaternions(L[i][a], L[i][a + 1], u);
      o.root.lerpVectors(root[a], root[a + 1], u);
    },
  };
}
