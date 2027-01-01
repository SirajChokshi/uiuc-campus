import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Grid } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { RANGE, TALL, bakeGlow } from './glow-field.ts';

type N = any;
const T: N = TSL;
const ONE = Math.round(255 / RANGE);

function texture(data: Uint8Array, w: number, h: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function attachGlow(map: THREE.Texture, plan: Plan, G: Grid) {
  const data = bakeGlow(plan, G);
  if (data) map.userData.glow = texture(data, G.w, G.h);
}

export class GlowShade {
  private blank = texture(new Uint8Array([ONE, ONE, ONE, 0]), 1, 1);
  private map: N = T.texture(this.blank);

  set(light: THREE.Texture) {
    const was = this.map.value as THREE.Texture, next = (light.userData.glow as THREE.Texture | undefined) ?? this.blank;
    if (was !== next && was !== this.blank) was.dispose();
    this.map.value = next;
  }

  at(col: N, uv: N, y: N): N {
    const S = this.map.sample(uv).level(0), ny = T.normalWorldGeometry.y, H = T.max(S.a.mul(TALL), 2.2);
    const up = T.smoothstep(0.5, 0.85, ny), down = T.smoothstep(0.5, 0.85, ny.negate());
    const rise = T.mix(T.float(0.93), T.float(1.07), T.smoothstep(0, T.min(H.mul(0.75), 3), y)).sub(T.smoothstep(H.sub(0.6), H, y).mul(0.1));
    const wall = S.g.mul(rise), flat = T.mix(wall, S.r, up);
    const k = T.mix(flat, S.b, down).mul(RANGE);
    return col.mul(T.mix(T.float(1), k, T.smoothstep(0, 0.03, S.a)));
  }
}
