import type * as THREE from 'three/webgpu';
import { LENGTH, SHORT, type Beams } from './beams.ts';
import type { Car } from './vehicle.ts';

const BEAM = 160, BEAM_FADE = 40;
const POOL = 60, POOL_FADE = 15;

const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const beamShare = (night: number, dist: number) => ramp(0.2, 0.35, night) * (1 - ramp(BEAM, BEAM + BEAM_FADE, dist));
export const poolShare = (night: number, dist: number) => ramp(0.3, 0.45, night) * (1 - ramp(POOL, POOL + POOL_FADE, dist));
export const haloShare = (facing: number) => ramp(0.1, 0.3, facing);

export function paintBeam(beams: Pick<Beams, 'add'>, v: Car, base: THREE.Matrix4, night: number, dist: number, k: number) {
  const a = night * k * beamShare(night, dist), s = v.spec;
  if (a > 0) beams.add(v, base, -v.model.head[2], s.two ? 0.7 : s.w * 0.75, s.two ? SHORT : LENGTH, a, dist);
}
