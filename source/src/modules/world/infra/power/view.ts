import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { PartView } from '../view.ts';
import { FABRIC, WIRE } from './geom.ts';

type N = any;
const T = TSL as N;

const blend = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

export const view: PartView = (h) => {
  const { ctx } = h;
  const U = ctx.services.env?.uniforms as N;
  const amb: N = U?.ambientColor ?? T.vec3(0.3, 0.32, 0.36), key: N = U?.lightColor ?? T.vec3(3), sun: N = U?.sunDirection ?? T.vec3(0.5, 0.7, 0.4), haze: N = U?.fogColor ?? T.vec3(0.6, 0.7, 0.8);
  const col: N = T.attribute('wcol', 'vec4');
  const pixel = T.uniform(0.0016), size = new THREE.Vector2();
  h.onView(() => {
    ctx.renderer.getDrawingBufferSize(size);
    pixel.value = 2 / Math.max(1e-6, ctx.camera.projectionMatrix.elements[5] * Math.max(size.y, 64));
  });

  {
    const m = new THREE.MeshBasicNodeMaterial(blend);
    m.name = 'world.infra.wire';
    const p: N = T.positionGeometry, t: N = T.normalGeometry.normalize(), uv: N = T.uv();
    const toEye = T.cameraPosition.sub(p), dist = T.max(T.length(toEye), 0.05), eye = toEye.div(dist);
    const side = T.cross(t, eye).add(T.vec3(1e-5, 2e-5, 3e-5)).normalize();
    const px = T.max(T.cameraViewMatrix.mul(T.vec4(toEye, 0)).z, 0.1).mul(pixel);
    const r = T.abs(uv.x), core = T.max(r, px.mul(0.6));
    m.positionNode = p.add(side.mul(T.sign(uv.x).mul(core.add(px))));
    const reach = uv.y.mul(h.scale);
    const cover = T.pow(T.min(r.div(core), 1), 0.45);
    const fade = T.smoothstep(reach.mul(0.65), reach, dist).oneMinus();
    const v = T.varying(T.vec3(T.sign(uv.x).mul(core.div(px).add(1)), core.div(px), cover.mul(fade)));
    const x = T.abs(v.x), w = v.y;
    m.opacityNode = T.clamp(T.min(x.add(0.5), w).sub(T.max(x.sub(0.5), w.negate())), 0, 1).mul(v.z);

    const face = T.cross(side, t).normalize(), L = sun.normalize();
    const lit = T.varying(T.vec2(T.dot(side, L), T.dot(face, L)));
    const round = T.smoothstep(1, 4, w), b = T.clamp(v.x.div(w), -1, 1);
    const direct = T.max(lit.x.mul(b).add(lit.y.mul(T.sqrt(T.max(T.oneMinus(b.mul(b)), 0)))), 0).mul(round);
    const under = T.clamp(T.varying(eye.y), -1, 1);
    const light = amb.mul(T.mix(0.9, 1.3, under.mul(0.5).add(0.5))).add(key.mul(direct.mul(0.12).add(T.mix(0.02, 0.05, under.mul(0.5).add(0.5)))));
    m.colorNode = T.min(T.varying(col.rgb).mul(light), haze.mul(T.mix(0.28, 0.7, T.smoothstep(0.1, 0.6, under))).add(0.004));
    h.material(WIRE, m);
  }

  {
    const m = new THREE.MeshStandardNodeMaterial(blend);
    m.name = 'world.infra.fence'; m.userData.weather = false;
    const uv: N = T.uv(), q = T.vec2(uv.x.add(uv.y), uv.x.sub(uv.y)).mul(1 / 0.08);
    const fw = T.max(T.fwidth(q), T.vec2(0.0005));
    const wire = 0.13;
    const bar = (c: N, f: N): N => {
      const d = T.abs(T.fract(c).sub(0.5)), hw = T.float(wire / 2);
      return T.clamp(T.min(d.add(f.mul(0.5)), hw).sub(T.max(d.sub(f.mul(0.5)), hw.negate())).div(f), 0, 1);
    };
    const a = bar(q.x, fw.x), b = bar(q.y, fw.y), sharp = a.add(b).sub(a.mul(b)), avg = 1 - (1 - wire) ** 2;
    const graze = T.abs(T.dot(T.normalView, T.positionViewDirection));
    const cover = T.mix(sharp, T.float(avg), T.smoothstep(0.2, 0.6, T.max(fw.x, fw.y)));
    m.opacityNode = T.clamp(cover.add(T.smoothstep(0.05, 0.5, graze).oneMinus().mul(0.3)), 0, 0.95);
    m.colorNode = col.rgb;
    m.roughnessNode = T.float(0.6); m.metalnessNode = T.float(0.2);
    h.material(FABRIC, m);
  }
};
