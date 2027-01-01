import { Quaternion, Vector3 } from 'three/webgpu';
import type { PoseHook } from '../motionfx/registry.ts';
import { HEAD, NECK, foot, hand, thigh, upper } from '../rig.ts';
import { HARD, HARD_LANDS, HARD_STOPS } from './hard.ts';
import { ease } from './poser.ts';
import { bendOf, girth, reach } from './track.ts';

const POINTS = [
  { root: upper(0), end: hand(0), k: 150, play: 0.24, bend: 1 },
  { root: upper(1), end: hand(1), k: 125, play: 0.24, bend: 1 },
  { root: thigh(0), end: foot(0), k: 260, play: 0.18, bend: -1 },
  { root: thigh(1), end: foot(1), k: 300, play: 0.18, bend: -1 },
  { root: NECK, end: HEAD, k: 400, play: 0.05, bend: 0 },
];
const aim = new Vector3(), to = new Vector3(), hint = new Vector3(), a = new Vector3(), b = new Vector3(), q = new Quaternion();

export function slack(hard: boolean, t: number, lands: number, dur: number) {
  return hard ? ease(0, 0.08, t) * (1 - ease(HARD_STOPS - 0.35, HARD - 0.05, t)) : 0.6 * ease(0, 0.06, t) * (1 - ease(lands + 0.05, dur, t));
}

export function looseHook(): PoseHook {
  const pts = POINTS.map((p) => ({ ...p, damp: 1.1 * Math.sqrt(p.k), off: new Vector3(), vel: new Vector3(), last: new Vector3(), pace: new Vector3() }));
  let name = '', seen = 0;
  return (r, f) => {
    const an = f.animator, c = an.cur, n0 = c.clip.name;
    if (!n0.startsWith('tumble_') || n0.endsWith('_up')) { name = ''; return; }
    const hard = n0.endsWith('_hard'), t = ((an.rowB - c.start) / c.frames) * c.clip.dur;
    if (!(t >= 0 && t < c.clip.dur)) { name = ''; return; }
    const w = slack(hard, t, c.clip.impact ?? (hard ? HARD_LANDS : 0.45), c.clip.dur);
    if (name !== n0) { name = n0; seen = 0; for (const p of pts) { p.off.set(0, 0, 0); p.vel.set(0, 0, 0); } }
    const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw), S = f.scale || 1, dt = Math.min(f.dt, 0.1), n = Math.ceil(dt * 90), h = n ? dt / n : 0;
    for (const p of pts) {
      const e = r.at[p.end], o = p.off, v = p.vel;
      if (n > 0) {
        aim.set(f.x + (e.x * cs + e.z * sn) * S, f.y + e.y * S, f.z + (e.z * cs - e.x * sn) * S);
        a.subVectors(aim, p.last).divideScalar(f.dt).clampLength(0, 25);
        if (seen > 1) v.addScaledVector(b.subVectors(a, p.pace).clampLength(0, 6), -0.5);
        if (seen > 0) p.pace.copy(a);
        p.last.copy(aim);
        const floor = Math.min(0, f.y + girth(p.end) * S - aim.y);
        for (let s = 0; s < n; s++) {
          v.addScaledVector(o, -p.k * h).addScaledVector(v, -p.damp * h);
          v.y -= 8 * h;
          o.addScaledVector(v, h);
          if (o.lengthSq() > p.play * p.play) { o.setLength(p.play); v.multiplyScalar(0.85); }
          if (o.y < floor) { o.y = floor; if (v.y < 0) v.y *= -0.2; v.x *= 0.9; v.z *= 0.9; }
        }
      }
      const x = (o.x * w) / S, y = (o.y * w) / S, z = (o.z * w) / S;
      to.set(e.x + x * cs - z * sn, Math.max(Math.min(e.y, girth(p.end)), e.y + y), e.z + x * sn + z * cs);
      if (p.end === HEAD) {
        a.subVectors(e, r.at[NECK]).normalize(); b.subVectors(to, r.at[NECK]).normalize();
        r.setWorld(NECK, q.setFromUnitVectors(a, b).multiply(r.world[NECK]));
        r.fk(HEAD);
      } else reach(r, p.root, to, bendOf(r, p.root, hint, p.bend));
    }
    if (n > 0) seen++;
  };
}
