import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { BrawlPose } from '../../characters/api.ts';
import { turnBy } from '../../characters/motionfx/additive.ts';
import { CHEST, HEAD, NECK, SPINE, fing, foot, fore, hand, thigh, upper, type Rig } from '../../characters/rig.ts';
import type { Layer } from '../brawl/layers.ts';
import { idleOf, shown } from '../entry-tactics/idles.ts';
import { signalLayer } from '../entry-tactics/signals.ts';

const q = new Quaternion(), e = new Euler(), v = new Vector3(), w = new Vector3();
const elbow = new Vector3(), palm = new Vector3(), point = new Vector3();
const at = [new Vector3(), new Vector3()], rot = [new Quaternion(), new Quaternion()];
const kept = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bend = (r: Rig, b: number, lean: number, turn = 0, tilt = 0) => turnBy(r, b, q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ')));

export const gangPose: Layer = (r, f) => { idlePose(r, f); signalLayer(r, f); };

const idlePose: Layer = (r, f) => {
  const i = idleOf(f.who);
  if (!i) return;
  const on = i.on && f.stance === 'guard' && !f.move;
  i.k += ((on ? 1 : 0) - i.k) * (1 - Math.exp(-(on ? 4 : 12) * f.dt));
  if (i.k < 0.01) return;
  i.t += f.dt;
  i.still += (1 - ease(0.2, 0.9, Math.hypot(f.vx, f.vz)) - i.still) * (1 - Math.exp(-5 * f.dt));
  const k = i.k, s = k * i.still, t = i.t, u = i.at / i.len, g = k * shown(i);
  const sway = Math.sin(t * 1.7) * 0.7 + Math.sin(t * 0.63 + 1) * 0.3, bob = Math.sin(t * 4.2);

  for (let n = 0; n < 2; n++) { at[n].copy(r.at[foot(n)]); rot[n].copy(r.world[foot(n)]); }
  r.root.x += 0.05 * sway * s; r.root.y -= (0.015 + 0.012 * bob) * s;
  r.fk();
  for (let n = 0; n < 2; n++) { r.reach(thigh(n), at[n], 0.05); r.turnTo(foot(n), rot[n]); }
  bend(r, SPINE, -0.08 * k, 0.08 * sway * s, 0.05 * sway * s);
  for (let n = 0; n < 2; n++) {
    v.copy(r.at[hand(n)]); v.y -= (0.1 + 0.015 * Math.sin(t * 4.2 + n)) * k; v.x += (n ? 0.03 : -0.03) * k;
    r.reach(upper(n), v, 0);
  }
  if (g > 0.001) {
    switch (i.gesture) {
      case 'glance': {
        const want = 1.0 * g, more = (f.who as Partial<BrawlPose>).look ? Math.min(0.48, want * 1.5) : 0, y = i.way * (want + more);
        bend(r, CHEST, 0, y * 0.18);
        bend(r, NECK, 0, y * 0.36);
        bend(r, HEAD, 0.04 * g, y * 0.46);
        break;
      }
      case 'roll': {
        const c = u * Math.PI * 2;
        bend(r, CHEST, 0.06 * Math.sin(c) * g, 0.22 * Math.sin(c) * g, 0.08 * Math.cos(c) * g);
        bend(r, HEAD, 0, -0.15 * Math.sin(c) * g, -0.16 * Math.cos(c) * g);
        break;
      }
      case 'beckon': {
        const n = (i.hand ??= r.at[hand(0)].z < r.at[hand(1)].z ? 0 : 1), sx = n ? 1 : -1, wave = 0.5 - 0.5 * Math.cos(Math.min(1, Math.max(0, (u - 0.2) / 0.6)) * Math.PI * 4);
        bend(r, CHEST, -0.05 * g, sx * 0.15 * g);
        bend(r, HEAD, -0.12 * g, -sx * 0.12 * g);
        for (let b = 0; b < 4; b++) kept[b].copy(r.local[upper(n) + b]);
        const arm = r.len(upper(n), fore(n)) + r.len(fore(n), hand(n));
        w.copy(r.at[upper(n)]);
        w.x -= sx * 0.04; w.y += -0.12 + 0.12 * wave; w.z -= arm * (0.88 - 0.3 * wave);
        r.arm(n, w, elbow.set(sx * 0.5, -1, 0.1), palm.set(0, 1, 0.6 * wave), point.set(0, 0.25 + wave, -1 + 0.9 * wave));
        r.grip(n, -0.1 + 1.0 * wave);
        for (let b = 0; b < 4; b++) r.local[upper(n) + b].copy(kept[b].slerp(r.local[upper(n) + b], g));
        r.fk1(upper(n)); r.fk1(fore(n)); r.fk1(hand(n)); r.fk1(fing(n));
        break;
      }
      case 'none': break;
      default: { const never: never = i.gesture; void never; }
    }
  }
  r.fk();
};
