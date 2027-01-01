import * as THREE from 'three/webgpu';
import type { Host } from '../../features.ts';
import { T, Fn, vec2, vec3, vec4, mix, max, min, exp, smoothstep, normalize, texture, uv, uf, type N } from '../../tsl.ts';
import { FAIR, fairAir } from './fair.ts';
import { Reach } from './reach.ts';

const W = 128, H = 24;
const TURN = Math.PI * 2, QUARTER = Math.PI / 2;

export class AirLight {
  private target = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  private map = texture(this.target.texture);
  private quad: THREE.QuadMesh;
  readonly deck = uf(0);
  readonly eye = uf(2);
  readonly reach = new Reach();
  private age = 10;
  private host: Host;
  private fair = uf(0);

  constructor(h: Host) {
    this.host = h;
    const sky = h.sky as N, u = h.sky.u;
    const mat = new THREE.NodeMaterial();
    mat.name = 'env.airlight';
    mat.depthTest = mat.depthWrite = false;
    mat.blending = THREE.NoBlending;
    mat.fragmentNode = Fn(() => {
      const st = uv(), az = st.x.sub(0.5).mul(TURN), v = st.y.mul(H).sub(0.5).div(H - 1), el = v.mul(v).mul(QUARTER);
      const d = vec3(T.cos(az).mul(T.cos(el)), max(T.sin(el), 0.001), T.sin(az).mul(T.cos(el)));
      const dir = normalize(d).toVar();
      const air: N = (typeof sky.air === 'function' ? vec3(sky.air(dir, false)) : vec3(u.fogColor)).toVar();
      const tint: N = (typeof sky.fogTint === 'function' ? vec3(sky.fogTint(dir)) : vec3(u.fogColor)).toVar();
      const haze = exp(dir.y.mul(-9));
      const sky0 = mix(air, mix(u.cloudAmbient, air, haze.mul(0.7)), this.deck).toVar();
      const path = min(u.fogHeight, 120).div(dir.y.add(0.03));
      const f = T.saturate(exp(u.fogDensity.mul(path).mul(exp(max(this.eye, 0).div(u.fogHeight).negate())).negate()).oneMinus());
      const thick = smoothstep(0.001, 0.008, u.fogDensity);
      const col = mix(sky0, mix(mix(air, tint, 0.35), tint, thick), f);
      const c = min(max(mix(col, tint, smoothstep(0, 0.012, dir.y).oneMinus().mul(0.6)), 0), 8).toVar();
      const cool = max(c.b.sub(c.r), 0).div(max(T.luminance(c), 1e-4)).toVar();
      return vec4(c, cool.div(cool.add(FAIR.cast)).mul(this.fair));
    })();
    this.quad = new THREE.QuadMesh(mat);
  }

  sample(d: N, dist?: N): N {
    const az = T.atan(d.z, d.x.add(1e-6)).div(TURN).add(0.5);
    const el = T.sqrt(T.asin(T.saturate(d.y)).mul(1 / QUARTER));
    const s = this.map.sample(vec2(az, el.mul((H - 1) / H).add(0.5 / H))).level(0);
    if (!dist) return s.rgb;
    const c = s.toVar(), near = smoothstep(FAIR.from, FAIR.to, dist).oneMinus();
    return mix(c.rgb, vec3(T.luminance(c.rgb)), c.a.mul(near));
  }

  bake(renderer: THREE.WebGPURenderer, now: boolean) {
    const fair = fairAir(this.host.state.weather, this.host.env.sunDirection.y);
    this.reach.update(fair, this.host.sky.u.fogDensity.value);
    if (!now && ++this.age < 10 && Math.abs(fair - this.fair.value) < 0.05) return;
    this.age = 0;
    this.fair.value = fair;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    renderer.setRenderTarget(prev);
  }
}
