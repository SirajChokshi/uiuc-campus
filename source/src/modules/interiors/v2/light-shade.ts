import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GAIN_RANGE, HEIGHT_RANGE } from './light-field.ts';

type N = any;
const T: N = TSL;
const ONE = Math.round(255 / GAIN_RANGE);

function texture(data: Uint8Array, w: number, h: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function attachGain(map: THREE.Texture, gain: Uint8Array | undefined, w: number, h: number): THREE.Texture | undefined {
  if (!gain) return undefined;
  return (map.userData.gain = texture(gain, w, h * 2));
}

export class Gain {
  private blank = texture(new Uint8Array([ONE, ONE, 0, 0, 128, 128, 0, ONE]), 1, 2);
  private map: N = T.texture(this.blank);

  set(light: THREE.Texture) {
    const was = this.map.value as THREE.Texture, next = (light.userData.gain as THREE.Texture | undefined) ?? this.blank;
    if (was !== next && was !== this.blank) was.dispose();
    this.map.value = next;
  }

  at(col: N, at: N, y: N, xf: N): N {
    const uv = T.clamp(at, T.vec2(0), T.vec2(1)).mul(T.vec2(1, 0.5));
    const S = this.map.sample(uv).level(0), D = this.map.sample(uv.add(T.vec2(0, 0.5))).level(0), ng = T.normalWorldGeometry, ny = ng.y;
    const adapt = T.saturate(S.b.sub(0.5).mul(2)), c = T.vec3(col);
    const lum = T.max(T.max(T.dot(c, T.vec3(0.2126, 0.7152, 0.0722)), T.max(c.r, T.max(c.g, c.b)).mul(0.6)), 0.004);
    const lift = T.min(adapt.mul(0.12).mul(T.smoothstep(0.08, 0.3, lum).oneMinus()).div(lum).add(1), 12);
    const down = T.smoothstep(0.3, 0.8, ny.negate()), side = T.smoothstep(0.3, 0.8, T.abs(ny)).oneMinus();
    const H = T.max(S.a.mul(HEIGHT_RANGE), 2.2);
    const wash = T.mix(T.float(0.9), T.float(1.08), T.smoothstep(0, T.min(H.mul(0.6), 2), y)).sub(T.smoothstep(H.sub(0.6), H, y).mul(0.1));
    const flat = T.mix(S.r, S.g, down).mul(GAIN_RANGE);
    const gh = T.vec2(ng.x.mul(xf.z).sub(ng.z.mul(xf.w)), ng.x.mul(xf.w).add(ng.z.mul(xf.z)));
    const face = T.clamp(T.dot(gh, D.rg.sub(0.5).mul(2)).mul(1.1), -0.3, 0.35).add(1.02);
    const up = T.smoothstep(0.6, 0.9, ny), low = T.smoothstep(0.05, 0.3, y).oneMinus();
    const shaped = flat.mul(T.mix(T.float(1), wash.mul(face), side)).mul(T.mix(T.float(1), D.a.mul(GAIN_RANGE), up.mul(low))).mul(lift);
    const sun = T.smoothstep(0.25, 0.75, D.b).mul(low).mul(up);
    const lit = T.vec3(shaped).add(T.vec3(1.3, 1.1, 0.85).mul(sun).mul(T.mix(T.float(1), T.float(0.4), T.smoothstep(0.2, 0.7, lum))));
    return col.mul(T.mix(T.vec3(1), lit, T.saturate(S.b.mul(2))));
  }
}
