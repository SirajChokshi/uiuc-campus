import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked, Clip } from '../anims.ts';
import { foot, hand, shin, sx, thigh, toe, upper, type Rig } from '../rig.ts';

const SIDES = [0, 1];
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

type Modest = Baked & { modest?: Baked };
const WEARERS = new WeakSet<object>();
const SEATED = (c: Clip) => c.loop && (c.name === 'sit' || c.name.startsWith('sit_'));

function kneesTogether(r: Rig, name: string) {
  r.fk();
  const hip = r.at[thigh(0)].clone().lerp(r.at[thigh(1)], 0.5);
  const right = r.at[thigh(1)].clone().sub(r.at[thigh(0)]).setY(0).normalize();
  const ahead = V(right.z, 0, -right.x);
  const at = (x: number, y: number, z: number) => hip.clone().addScaledVector(right, x).addScaledVector(ahead, z).setY(y);
  const side = (p: Vector3) => p.clone().sub(hip).dot(right);
  const fore = (p: Vector3) => p.clone().sub(hip).dot(ahead);
  const knees = SIDES.map((s) => r.at[shin(s)].clone()), ankles = SIDES.map((s) => r.at[foot(s)].clone());
  const soles = SIDES.map((s) => r.world[foot(s)].clone());
  const floor = name.startsWith('sit_ground'), crossed = side(ankles[0]) > side(ankles[1]);
  if (!floor && crossed) return;
  const split = Math.abs(fore(ankles[0]) - fore(ankles[1])) > 0.15, lead = fore(ankles[0]) > fore(ankles[1]) ? 0 : 1;
  const hands = SIDES.map((s) => {
    const h = r.at[hand(s)].clone(), hq = r.world[hand(s)].clone();
    let best = 9, on = 0, u = 0;
    for (const l of SIDES) {
      const a = r.at[thigh(l)], d = knees[l].clone().sub(a), t = Math.min(1.3, Math.max(0, h.clone().sub(a).dot(d) / d.lengthSq()));
      const gap = a.clone().addScaledVector(d, t).distanceTo(h);
      if (gap < best) { best = gap; on = l; u = t; }
    }
    return { h, hq, on, u, w: ease(0.32, 0.18, best) };
  });
  const L = r.len(thigh(0), shin(0));
  for (const s of SIDES) {
    const k = sx(s), a = thigh(s), b = shin(s), c = foot(s);
    let knee: Vector3, ankle: Vector3, sole = soles[s];
    if (floor && crossed) {
      knee = at(0.06 + k * 0.075, hip.y + L * 0.62, L * 0.7);
      ankle = at(0.1 + k * 0.065, r.rest[c].y, 0.52);
      sole = new Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(-ahead.x, -ahead.z) - k * 0.1);
    } else {
      const i = floor && split ? lead : s;
      knee = at(k * 0.075, knees[i].y, fore(knees[i]));
      ankle = at(k * 0.07, ankles[i].y, fore(ankles[i]));
      if (i !== s) sole = soles[i];
    }
    const o = r.at[a].clone(), dir = ankle.clone().sub(o).normalize(), pole = knee.clone().sub(o);
    pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.length() < 0.03) pole.copy(floor ? V(0, 1, 0) : ahead);
    r.ik(a, b, c, ankle, pole, V(0, 0, -1));
    r.setWorld(c, sole); r.fk1(toe(s));
  }
  for (const s of SIDES) {
    const H = hands[s];
    if (H.w <= 0) continue;
    const moved = r.at[shin(H.on)].clone().sub(knees[H.on]).multiplyScalar(H.u * H.w);
    r.reach(upper(s), H.h.add(moved), -0.02);
    r.turnTo(hand(s), H.hq);
  }
  r.fk();
}

export function modestRows(table: readonly Baked[]) {
  const seen = new Set<number>();
  let n = 0;
  for (const b of table) if (SEATED(b.clip) && !seen.has(b.start)) { seen.add(b.start); n += b.frames + 1; }
  return n;
}

export function bakeModest(table: readonly Baked[], at: number, write: (b: Baked) => void) {
  const made = new Map<number, Baked>();
  for (const b of table) {
    const c = b.clip;
    if (!SEATED(c)) continue;
    let m = made.get(b.start);
    if (!m) {
      m = { clip: { ...c, frames: b.frames, pose: (r, t) => { c.pose(r, t); kneesTogether(r, c.name); } }, start: at, frames: b.frames };
      at += b.frames + 1; write(m); made.set(b.start, m);
    }
    (b as Modest).modest = m;
  }
}

export function wearSkirt(animator: { cur: Baked }, skirted: boolean) {
  if (!skirted) { WEARERS.delete(animator); return; }
  WEARERS.add(animator); animator.cur = modestOf(animator, animator.cur);
}

export const modestOf = (animator: object, b: Baked): Baked => { const m = (b as Modest).modest; return m && WEARERS.has(animator) ? m : b; };
