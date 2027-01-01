import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { addBend, bump, sin } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, foot, hand, sx, thigh, upper } from '../../rig.ts';

const copyOf = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));
const Q = () => new Quaternion(), P = () => new Vector3();

function travel(c: Clip, rig: Rig) {
  const o = copyOf(rig), lo = [HEAD, hand(0), hand(1)].map(() => P().setScalar(Infinity)), hi = lo.map(() => P().setScalar(-Infinity));
  for (let i = 0; i < 16; i++) {
    c.pose(o.reset(), i / 16); o.fk();
    [HEAD, hand(0), hand(1)].forEach((b, j) => { lo[j].min(o.at[b]); hi[j].max(o.at[b]); });
  }
  return Math.max(...lo.map((l, j) => l.distanceTo(hi[j])));
}

export function stir(c: Clip, rig: Rig, i: number, frames = 34): Clip {
  const k = Math.min(1.3, Math.max(0.6, 1.5 - travel(c, rig) * 4));
  const dir = i % 2 ? -1 : 1, side = i % 2;
  const hands = [P(), P()], hq = [Q(), Q()], feet = [P(), P()], fq = [Q(), Q()];
  return {
    ...c, frames,
    pose(r, t) {
      c.pose(r, t); r.fk();
      for (const s of [0, 1]) { hands[s].copy(r.at[hand(s)]); hq[s].copy(r.world[hand(s)]); feet[s].copy(r.at[foot(s)]); fq[s].copy(r.world[foot(s)]); }
      const w = bump(0.1, 0.25, 0.45, 0.6, t), v = bump(0.62, 0.72, 0.82, 0.95, t);
      const g = bump(0.15, 0.25, 0.38, 0.48, t) - 0.8 * bump(0.6, 0.7, 0.8, 0.92, t);
      const lean = (0.1 * w - 0.05 * v) * k;
      addBend(r, HIPS, lean * 0.4);
      addBend(r, SPINE, lean * 0.6, 0.1 * g * dir * k);
      addBend(r, CHEST, lean * 0.4 + 0.018 * sin(t, Math.max(1, Math.round(c.dur / 3.5))), 0.12 * g * dir * k);
      const down = (0.1 * v - 0.05 * w) * k;
      addBend(r, NECK, down * 0.4, 0.1 * g * dir * k); addBend(r, HEAD, down * 0.6, 0.18 * g * dir * k);
      r.fk();
      for (const s of [0, 1]) {
        const f = feet[s];
        if (s !== side && f.y < 0.12) { f.z -= 0.06 * w * k; f.y += 0.025 * (bump(0.1, 0.17, 0.17, 0.25, t) + bump(0.45, 0.52, 0.52, 0.6, t)) * k; }
        r.reach(thigh(s), f, 0.02); r.turnTo(foot(s), fq[s]);
        const h = hands[s];
        if (h.y < 0.8) { const m = (s === side ? v : w) * k; h.z -= 0.06 * m; h.y += 0.02 * m; h.x -= sx(s) * 0.03 * m; }
        r.reach(upper(s), h, 0); r.turnTo(hand(s), hq[s]);
      }
      r.fk();
    },
  };
}

export function settle(c: Clip): Clip {
  const dur = 18, reps = Math.max(1, Math.round(dur / c.dur));
  const hands = [P(), P()], hq = [Q(), Q()], feet = [P(), P()], fq = [Q(), Q()];
  return {
    ...c, dur, frames: 72,
    pose(r, t) {
      c.pose(r, (t * reps) % 1); r.fk();
      const k = bump(0.02, 0.12, 0.88, 0.99, t);
      if (k <= 0) return;
      for (const s of [0, 1]) { hands[s].copy(r.at[hand(s)]); hq[s].copy(r.world[hand(s)]); feet[s].copy(r.at[foot(s)]); fq[s].copy(r.world[foot(s)]); }
      const w = bump(0.3, 0.4, 0.55, 0.65, t), g = bump(0.2, 0.26, 0.36, 0.42, t) - bump(0.6, 0.66, 0.76, 0.82, t);
      addBend(r, HIPS, 0.06 * k + 0.04 * w, 0.06 * k);
      addBend(r, SPINE, 0.08 * k + 0.04 * w, 0.06 * k + 0.06 * g);
      addBend(r, CHEST, 0.05 * k + 0.015 * sin(t, 5) * k, 0.08 * g);
      addBend(r, NECK, -0.04 * k, 0.1 * g); addBend(r, HEAD, -0.06 * k + 0.08 * w, 0.18 * g);
      r.fk();
      feet[1].z -= 0.08 * k; feet[1].x += 0.03 * k;
      for (const s of [0, 1]) {
        r.reach(thigh(s), feet[s], 0.02); r.turnTo(foot(s), fq[s]);
        const h = hands[s];
        if (s === 0) { h.z -= 0.06 * k; h.x += 0.04 * k; h.y += 0.01 * k; } else { h.z += 0.03 * k; h.x -= 0.03 * k; }
        r.reach(upper(s), h, 0); r.turnTo(hand(s), hq[s]);
      }
      r.fk();
    },
  };
}
