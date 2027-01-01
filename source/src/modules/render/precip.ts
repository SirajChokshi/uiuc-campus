import * as THREE from 'three/webgpu';
import type { V3 } from '../../core/physics.ts';
import type { InteriorVolume } from './interior.ts';
import { T, float, vec3, vec4, max, smoothstep, fract, sin, abs, length, normalize, uf, u3, unbounded, type N } from './tsl.ts';

const { cross, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, positionGeometry, varying, instancedBufferAttribute } = T;

function quads(count: number, rng: () => number, build: (seed: N, corner: N) => { world: N; fade: N }, shade: (c: N, fade: N) => N, name: string) {
  const g = unbounded(new THREE.InstancedBufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rng), 4);
  const mat = new THREE.NodeMaterial();
  mat.name = name;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;
  mat.fog = false;
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.SrcAlphaFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
  const corner = positionGeometry.xy;
  const { world, fade } = build(instancedBufferAttribute(seeds, 'vec4'), corner);
  mat.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  mat.fragmentNode = shade(varying(corner), varying(fade));
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 10;
  return mesh;
}

const wrap = (p: N, box: number): N => cameraPosition.add(fract(p.sub(cameraPosition).div(box).add(0.5)).sub(0.5).mul(box));
const edgeFade = (p: N, box: number): N => {
  const d = length(p.sub(cameraPosition));
  return smoothstep(0.4, 1.5, d).mul(smoothstep(box * 0.3, box * 0.5, d).oneMinus());
};

export class Precipitation {
  readonly u = { rain: uf(0), snow: uf(0), time: uf(0), drift: u3(), vel: u3(0, -9, 0), color: u3(0.5, 0.5, 0.5), pixel: uf(0.001) };
  private rain: THREE.Mesh;
  private snow: THREE.Mesh;
  private counts: [number, number];

  constructor(scene: THREE.Scene, rng: () => number, scale: number, room: Pick<InteriorVolume, 'mask'>) {
    const u = this.u;
    this.counts = [Math.round(9000 * scale), Math.round(7000 * scale)];

    const RB = 28;
    this.rain = quads(this.counts[0], rng, (s, c) => {
      const speed = s.w.mul(0.4).add(0.8);
      const p = wrap(s.xyz.mul(RB).add(u.drift.mul(speed)), RB);
      const toCam = cameraPosition.sub(p), d = length(toCam);
      const axis = normalize(u.vel);
      const side = normalize(cross(axis, toCam));
      const w0 = float(0.005), w = max(w0, d.mul(u.pixel).mul(0.7));
      const world = p.add(side.mul(c.x.mul(w))).add(axis.mul(c.y.mul(0.32).mul(speed)));
      return { world, fade: edgeFade(p, RB).mul(w0.div(w).sqrt()).mul(u.rain).mul(room.mask(p).oneMinus()) };
    }, (c, f) => vec4(u.color, abs(c.x).oneMinus().mul(abs(c.y).oneMinus()).mul(f).mul(0.4)), 'env.rain');

    const SB = 24;
    this.snow = quads(this.counts[1], rng, (s, c) => {
      const ph = s.w.mul(60);
      const sway = vec3(sin(u.time.mul(0.9).add(ph)), 0, sin(u.time.mul(0.7).add(ph.mul(1.7)))).mul(0.35);
      const p = wrap(s.xyz.mul(SB).add(u.drift.mul(s.w.mul(0.5).add(0.75))).add(sway), SB);
      const d = length(cameraPosition.sub(p));
      const r0 = s.x.mul(0.018).add(0.012), r = max(r0, d.mul(u.pixel).mul(1.1));
      const right = vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x);
      const up = vec3(cameraViewMatrix.element(0).y, cameraViewMatrix.element(1).y, cameraViewMatrix.element(2).y);
      return { world: p.add(right.mul(c.x.mul(r))).add(up.mul(c.y.mul(r))), fade: edgeFade(p, SB).mul(r0.div(r)).mul(u.snow).mul(room.mask(p).oneMinus()) };
    }, (c, f) => vec4(u.color.mul(1.5), smoothstep(0.3, 1, length(c)).oneMinus().mul(f).mul(0.9)), 'env.snow');
    scene.add(this.rain, this.snow);
  }

  update(dt: number, rain: number, snow: number, windX: number, windZ: number) {
    const u = this.u;
    u.rain.value = Math.min(1, rain * 4); u.snow.value = Math.min(1, snow * 4);
    const show = (m: THREE.Mesh | null, a: number, n: number) => {
      if (!m) return;
      m.visible = a > 0.01;
      (m.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(n * Math.min(1, a));
    };
    show(this.rain, rain, this.counts[0]);
    show(this.snow, snow, this.counts[1]);
    if (rain <= 0.01 && snow <= 0.01) return;
    const snowy = snow > rain;
    const v = u.vel.value.set(windX * (snowy ? 0.5 : 0.35), snowy ? -1.3 : -10, windZ * (snowy ? 0.5 : 0.35));
    const d = u.drift.value.addScaledVector(v, dt), W = 168 * 20;
    d.set(d.x % W, d.y % W, d.z % W);
    u.time.value = (u.time.value + dt) % 3600;
  }
}

export { Lightning } from './lightning.ts';
