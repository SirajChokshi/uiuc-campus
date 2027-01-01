import * as THREE from 'three/webgpu';
import { LENGTH, SHORT, type Beams } from '../beams.ts';
import type { Dents } from '../dents.ts';
import { beamShare } from '../lightfade.ts';
import type { Car } from '../vehicle.ts';
import { litMask } from '../wreck/bike/lights.ts';

const ball = new THREE.Sphere();
const SPREAD = 0.2;

export function beamInView(view: THREE.Frustum, base: THREE.Matrix4, nose: number, width: number, length: number) {
  const e = base.elements, fl = Math.hypot(e[8], e[10]);
  if (fl < 0.5) return false;
  const fx = -e[8] / fl, fz = -e[10] / fl;
  for (let i = 0; i < 3; i++) {
    const d = (length * (i + 0.5)) / 3;
    ball.center.set(e[12] + fx * (nose + d), e[13], e[14] + fz * (nose + d));
    ball.radius = Math.hypot(length / 6, width + d * SPREAD) + 1 + d * 0.1;
    if (view.intersectsSphere(ball)) return true;
  }
  return false;
}

export function offscreenBeam(beams: Beams, view: THREE.Frustum, v: Car, night: number, dist: number, dents: Dents | null) {
  const lit = dents ? dents.share(true) : litMask(v, 1);
  if (!lit) return false;
  const s = v.spec, o = v.object, nose = -v.model.head[2], width = s.two ? 0.7 : s.w * 0.75, length = s.two ? SHORT : LENGTH;
  o.updateMatrix();
  if (!beamInView(view, o.matrix, nose, width, length)) return false;
  return beams.add(v, o.matrix, nose, width, length, night * lit * beamShare(night, dist), dist);
}
