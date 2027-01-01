import { Quaternion, Vector3 } from 'three/webgpu';
import type { Held } from '../anims.ts';
import type { Animator } from '../motion.ts';
import { turnBy } from '../motionfx/additive.ts';
import { clamp, ease, wrap } from '../motionfx/pose.ts';
import { CHEST, HEAD, NECK, SPINE, type Rig, fing, fore, hand, sx, upper } from '../rig.ts';

const SHARE = 0.55, MOST = 0.6;
const AWAY = 0.55, TOWARD = 0.35, TIP = 0.3;

interface Hold { side: number; k: number; tail: number; head: Quaternion; at: Vector3; grip: Quaternion }
const holds = new WeakMap<Rig, Hold>();
const UP = new Vector3(0, 1, 0);
const inv = new Quaternion(), now = new Quaternion(), d = new Quaternion(), q = new Quaternion(), none = new Quaternion();
const f0 = new Vector3(), f1 = new Vector3(), to = new Vector3(), ax = new Vector3(), tw = new Vector3();

const phone = (h: Held | null | undefined) => (h && h.item.includes('phone') && !('parade' in h) ? h : null);
const yawOf = (v: Vector3) => Math.atan2(-v.x, -v.z);
const pitchOf = (v: Vector3) => Math.asin(clamp(v.y, -1, 1));
function soft(x: number, max: number) {
  const m = Math.abs(x), knee = max * 0.5, room = max - knee;
  return m <= knee ? x : Math.sign(x) * (knee + room * Math.tanh((m - knee) / room));
}

export function noteEar(R: Rig, a: Animator, dt: number) {
  const held = phone(a.layer?.clip.clip.held) ?? phone(a.held);
  let h = holds.get(R);
  if (!h) {
    if (!held) return;
    holds.set(R, (h = { side: held.side, k: 0, tail: 0, head: new Quaternion(), at: new Vector3(), grip: new Quaternion() }));
  }
  if (held) { h.side = held.side; h.tail = 0.5; } else if ((h.tail -= dt) <= 0) { h.k = 0; return; }
  const H = hand(h.side);
  inv.copy(R.world[HEAD]).invert();
  h.at.subVectors(R.at[H], R.at[HEAD]).applyQuaternion(inv);
  h.k = (1 - ease(0.26, 0.36, h.at.length())) * ease(0, 0.3, h.tail);
  if (h.k <= 0) return;
  h.grip.multiplyQuaternions(inv, R.world[H]);
  h.head.copy(R.world[CHEST]).invert().multiply(R.world[HEAD]);
}

export function keepEar(R: Rig) {
  const h = holds.get(R);
  if (!h || h.k <= 0) return;
  const { side: s, k } = h;
  now.copy(R.world[CHEST]).invert().multiply(R.world[HEAD]);
  if (Math.abs(now.dot(h.head)) > 0.999999) return;
  const U = upper(s), F = fore(s), H = hand(s);

  f0.set(0, 0, -1).applyQuaternion(h.head); f1.set(0, 0, -1).applyQuaternion(now);
  const yaw = wrap(yawOf(f1) - yawOf(f0)), tip = pitchOf(f1) - pitchOf(f0);
  const share = soft(yaw * SHARE, MOST) * k, keep = soft(yaw - share, yaw * sx(s) > 0 ? AWAY : TOWARD);
  const back = (keep - yaw) * k, level = (soft(tip, TIP) - tip) * k;
  d.multiplyQuaternions(R.world[CHEST], h.head);
  f0.set(0, 0, -1).applyQuaternion(d).applyAxisAngle(UP, yaw + back);
  ax.crossVectors(f0, UP).normalize();
  q.setFromAxisAngle(ax, level).premultiply(d.setFromAxisAngle(UP, back));
  turnBy(R, NECK, d.slerpQuaternions(none, q, 0.45));
  turnBy(R, HEAD, d.slerpQuaternions(none, q, 0.55));
  if (Math.abs(share) > 1e-4) { d.setFromAxisAngle(UP, share / 2); turnBy(R, SPINE, d); turnBy(R, CHEST, d); }

  const swing = (yaw + back) * 0.5 * k;
  if (Math.abs(swing) > 1e-4) turnBy(R, U, d.setFromAxisAngle(UP, swing));
  to.copy(h.at).applyQuaternion(R.world[HEAD]).add(R.at[HEAD]);
  if (k < 1) to.lerpVectors(R.at[H], to, k);
  R.reach(U, to, 0);
  now.multiplyQuaternions(R.world[HEAD], h.grip);
  if (k < 1) now.slerpQuaternions(R.world[H], now, k);

  d.copy(R.world[H]).invert().premultiply(now);
  ax.subVectors(R.at[H], R.at[F]).normalize();
  const along = tw.set(d.x, d.y, d.z).dot(ax), twist = 2 * Math.atan2(along, d.w);
  R.setWorld(F, q.setFromAxisAngle(ax, 0.7 * wrap(twist)).multiply(R.world[F]));
  R.fk1(H);
  R.setWorld(H, now);
  R.fk1(fing(s));
}
