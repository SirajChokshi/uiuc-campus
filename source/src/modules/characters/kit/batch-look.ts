import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CHEST, HIPS, NECK, SPINE, clav, upper } from '../rig.ts';
import { luminance } from '../tint.ts';
import type { Channel } from './format.ts';

type N = any;
const T: N = TSL;

export interface KitVertex { pos: N; normal: N; bone0: N; bone1: N;   weight: N }

export interface BatchLook {
  colour(out: Float32Array, at: number, channel: Channel, target: string | undefined, base: string): void;
  paint(albedo: N, tint: N, strength: N): N;
  shape(v: KitVertex, shape: N): N;
  face?(albedo: N, skin: N, hair: N, share: N, faceL: N): N;
}

export const FACE_CH = 6;


const want = new THREE.Color(), was = new THREE.Color();
const on = (bone: N, i: number): N => T.float(1).sub(T.step(0.5, T.abs(bone.sub(i))));
const band = (y: N, mid: number, half: number): N => T.float(1).sub(T.smoothstep(0, half, T.abs(y.sub(mid))));

export const PLAIN_LOOK: BatchLook = {
  colour(out, at, _channel, target, base) {
    out[at] = out[at + 1] = out[at + 2] = 0; out[at + 3] = -1;
    if (!target) return;
    want.set(target); was.set(base);
    if (Math.abs(want.r - was.r) + Math.abs(want.g - was.g) + Math.abs(want.b - was.b) < 0.003) return;
    const lum = Math.max(luminance(was), 0.004);
    out[at] = want.r / lum; out[at + 1] = want.g / lum; out[at + 2] = want.b / lum; out[at + 3] = 3 * lum;
  },
  paint(albedo, tint, strength) {
    const lum = T.dot(albedo, T.vec3(0.2126, 0.7152, 0.0722));
    return T.mix(albedo, tint.xyz.mul(T.min(lum, T.max(tint.w, 0))), strength.mul(T.step(0, tint.w)));
  },
  shape({ pos, normal, bone0, bone1, weight }, shape) {
    const share = (...bones: number[]) => bones.reduce((s: N, b) => s.add(T.mix(on(bone1, b), on(bone0, b), weight)), T.float(0));
    const trunk = share(HIPS, SPINE, CHEST), limbs = T.step(NECK + 2.5, bone0);
    const shoulders = share(clav(0), clav(1), upper(0), upper(1));
    const front = T.float(1).sub(T.smoothstep(-0.6, 0.1, normal.z));
    const girth = shape.x.mul(0.022).mul(T.max(trunk, limbs.mul(0.6)));
    const belly = shape.y.mul(0.05).mul(trunk).mul(front).mul(band(pos.y, 1.02, 0.2));
    const moved = pos.add(normal.mul(girth.add(belly)));
    return moved.add(T.vec3(T.sign(pos.x).mul(shape.z).mul(0.025).mul(shoulders), 0, 0));
  },
};

let joined: BatchLook = PLAIN_LOOK;
export const batchLook = () => joined;
export function joinBatchLook(look: Partial<BatchLook>) { joined = { ...PLAIN_LOOK, ...look }; }
