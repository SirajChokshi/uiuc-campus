import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Held } from '../../anims.ts';
import { body, chestPt, feet, sin, V } from '../../motionfx/pose.ts';
import { Rig, fing, hand, sx } from '../../rig.ts';

const HALF = 0.075;
const DOWN = new Vector3(0, -1, 0);

function handTurn(s: number, point: Vector3, palm: Vector3) {
  const frame = (d: Vector3, p: Vector3) => {
    const y = d.clone().normalize(), x = p.clone().addScaledVector(y, -p.dot(y)).normalize(), z = new Vector3().crossVectors(x, y);
    return new Matrix4().makeBasis(x, y, z);
  };
  const from = frame(DOWN, new Vector3(-sx(s), 0, 0)), to = frame(point, palm);
  return new Quaternion().setFromRotationMatrix(to.multiply(from.invert()));
}

const POINT = (s: number) => V(-sx(s) * 0.05, 0.7, -0.7), PALM = (s: number) => V(-sx(s), 0, 0.2);
const TURN = [0, 1].map((s) => handTurn(s, POINT(s), PALM(s)));

function centre(r: Rig, t: number) { return chestPt(r, 0, 1.5 + 0.008 * sin(t, 2), -0.36); }

export function film(r: Rig, t: number) {
  const w = sin(t);
  body(r, 0.012 * w, 0, 0.01, -0.02, 0.05 * w, 0, -0.02, 0);
  feet(r, 0.13);
  const c = centre(r, t);
  for (const s of [0, 1]) {
    const at = c.clone().add(V(sx(s) * (HALF + 0.035), -0.1, 0.045));
    r.arm(s, at, V(sx(s) * 0.8, -1, 0.2), PALM(s), POINT(s));
    r.setWorld(hand(s), TURN[s]);
    r.grip(s, 0.5); r.fk1(fing(s));
  }
  r.fk();
}

export const FILMING: Held = {
  item: 'phone', side: 1,
  flat(rig: Rig) {
    const r = new Rig(rig.rest.flatMap((p) => p.toArray()));
    film(r, 0);
    const h = hand(1), inv = r.world[h].clone().invert();
    const at = centre(r, 0).sub(r.at[h]).applyQuaternion(inv).add(r.rest[h]);
    return { at, along: V(1, 0, 0).applyQuaternion(inv), screen: V(0, 0, 1).applyQuaternion(inv) };
  },
};
