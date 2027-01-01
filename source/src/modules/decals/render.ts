import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { EnvUniforms } from '../render/api.ts';
import type { Atlas } from './atlas.ts';
import { STRIDE } from './library.ts';

type N = any;
const T: N = TSL;
const { Fn, vec2, vec3, vec4, float, mix, max, min, length, normalize, smoothstep, varying, positionGeometry, cameraPosition, cameraViewMatrix } = T;

class MultiplyMaterial extends THREE.MeshBasicNodeMaterial {
  override setupOutput(builder: THREE.NodeBuilder, out: N) {
    const fog = (builder as N).fogNode;
    if (!fog) return vec4(out.rgb, 1);
    return Fn(() => {
      const o = vec4(out).toVar();
      const through = (v: number) => { T.output.assign(vec4(v, v, v, 1)); return vec4(T.isolate(fog)).g.toVar(); };
      const clear = through(1).sub(through(0)).saturate();
      return vec4(mix(vec3(1), o.rgb, clear), 1);
    })();
  }
}

interface Batch { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; buf: THREE.InstancedInterleavedBuffer; data: Float32Array }

function batch(name: string, mat: THREE.Material, cap: number, order: number): Batch {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const data = new Float32Array(cap * STRIDE), buf = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  for (let i = 0; i < STRIDE / 4; i++) geo.setAttribute(`decal${i}`, new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = mat.name = name; mesh.renderOrder = order; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  mesh.castShadow = false; mesh.receiveShadow = true; mesh.visible = false;
  return { mesh, geo, buf, data };
}

export class DecalView {
  readonly batches: { multiply: Batch; cover: Batch };
  readonly arrays: { multiply: Float32Array; cover: Float32Array };

  constructor(scene: THREE.Scene, atlas: Atlas, cap: number, env?: EnvUniforms) {
    const A = T.attribute('decal0', 'vec4'), R = T.attribute('decal1', 'vec4'), U = T.attribute('decal2', 'vec4');
    const Q = T.attribute('decal3', 'vec4'), C = T.attribute('decal4', 'vec4'), K = T.attribute('decal5', 'vec4');
    const q = positionGeometry.xy;
    const pos = A.xyz.add(R.xyz.mul(q.x)).add(U.xyz.mul(q.y)).add(K.xyz.mul(q.x.mul(q.y)));
    const nrm = normalize(T.cross(R.xyz, U.xyz));
    const wet: N = env ? env.wetness.mul(U.w.oneMinus()) : float(0), snow: N = env ? env.snow.mul(U.w.oneMinus()).mul(smoothstep(0.4, 0.8, nrm.y)) : float(0);
    const fade = smoothstep(A.w.mul(0.7), A.w, length(pos.sub(cameraPosition))).oneMinus().mul(snow.oneMinus());

    const view = cameraViewMatrix.mul(vec4(T.positionLocal, 1)).xyz, dist = max(length(view), 0.01);
    const facing = max(T.abs(T.dot(nrm, cameraPosition.sub(T.positionLocal))).div(dist), 0.3);
    const pull = min(R.w.div(facing).add(dist.mul(R.w).mul(0.1)), dist.mul(0.3));
    const clip = T.cameraProjectionMatrix.mul(vec4(view.mul(float(1).sub(pull.div(dist))), 1));

    const uv = varying(vec2(Q.x.add(Q.z.mul(q.x)), Q.y.add(Q.w.mul(q.y.oneMinus()))));
    const tint = varying(vec4(C.rgb, C.a.mul(fade)));
    const vWet = varying(wet);
    const [W, H] = atlas.size, lim = (atlas.pad * 1.5), sc = vec2(W, H);
    const limit = (g: N) => g.mul(min(float(1), float(lim).div(max(length(g.mul(sc)), 1e-4))));
    const sample = (tex: THREE.Texture) => T.texture(tex, uv).grad(limit(uv.dFdx()), limit(uv.dFdy()));
    const color = sample(atlas.view.map).toVar();
    const cover = color.a.mul(tint.a).toVar();

    const place = (m: THREE.NodeMaterial, src: N, dst: N) => {
      m.positionNode = Fn(() => { T.normalLocal.assign(nrm); return pos; })();
      m.vertexNode = clip;
      m.userData.weather = false;
      Object.assign(m, { transparent: true, depthWrite: false, forceSinglePass: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: src, blendDst: dst, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
      m.maskNode = cover.greaterThan(0.004);
    };

    const mul = new MultiplyMaterial();
    place(mul, THREE.DstColorFactor, THREE.ZeroFactor);
    mul.colorNode = mix(vec3(1), color.rgb.mul(tint.rgb).min(1), cover);

    const lit = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
    place(lit, THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor);
    const albedo = color.rgb.mul(tint.rgb);
    let rough: N = float(0.85), shade: N = T.normalViewGeometry;
    if (atlas.view.surface) {
      const s = sample(atlas.view.surface).toVar();
      const right = varying(normalize(R.xyz).mul(T.sign(Q.z))), up = varying(normalize(U.xyz).mul(T.sign(Q.w)));
      const xy = s.rg.mul(255 / 127.5).sub(1);
      const z = T.sqrt(max(float(1).sub(T.dot(xy, xy)), 0.05));
      const base = cameraViewMatrix.mul(vec4(right.mul(xy.x).add(up.mul(xy.y)).mul(vWet.mul(-0.4).add(1)), 0)).xyz;
      shade = normalize(base.add(T.normalViewGeometry.mul(z)));
      rough = s.b; lit.metalnessNode = s.a;
    }
    lit.normalNode = shade;
    lit.colorNode = albedo.mul(mix(1, 0.62, vWet.mul(smoothstep(0.3, 0.8, rough))));
    lit.roughnessNode = mix(rough, min(rough, 0.38), vWet.mul(0.85));
    lit.opacityNode = cover;

    this.batches = { multiply: batch('decals.multiply', mul, cap, -0.5), cover: batch('decals.cover', lit, cap, -0.4) };
    this.arrays = { multiply: this.batches.multiply.data, cover: this.batches.cover.data };
    scene.add(this.batches.multiply.mesh, this.batches.cover.mesh);
  }

  commit(n: { multiply: number; cover: number }) {
    for (const k of ['multiply', 'cover'] as const) {
      const b = this.batches[k], c = n[k];
      b.geo.instanceCount = c; b.mesh.visible = c > 0;
      if (c) { b.buf.clearUpdateRanges(); b.buf.addUpdateRange(0, c * STRIDE); b.buf.needsUpdate = true; }
    }
  }
  get drawn() { return this.batches.multiply.geo.instanceCount + this.batches.cover.geo.instanceCount; }
  get calls() { return +this.batches.multiply.mesh.visible + +this.batches.cover.mesh.visible; }
}
