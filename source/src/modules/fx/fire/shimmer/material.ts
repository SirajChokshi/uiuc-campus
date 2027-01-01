import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { PREMULTIPLIED } from '../batch.ts';
import type { FireWorld } from '../layer.ts';

type N = any;

export function shimmerMaterial(w: FireWorld) {
  const T: N = TSL, A = T.attribute('fx0', 'vec4'), B = T.attribute('fx1', 'vec4'), C = T.attribute('fx2', 'vec4');
  const q = T.positionGeometry.xy, m = new THREE.MeshBasicNodeMaterial();
  const toCam = T.cameraPosition.sub(A.xyz), flat = T.vec3(toCam.x, 0, toCam.z);
  const camRight = T.cameraWorldMatrix.mul(T.vec4(1, 0, 0, 0)).xyz;
  const right = T.select(T.length(flat).greaterThan(0.05), T.vec3(flat.z, 0, flat.x.negate()).div(T.max(T.length(flat), 0.05)), camRight);
  const v = q.y.add(0.5);
  m.positionNode = A.xyz.add(right.mul(q.x.mul(A.w))).add(T.vec3(0, q.y.mul(B.w), 0)).add(B.xyz.mul(v));

  const info = T.varying(T.vec4(A.w, B.w, C.x, C.y)), rise = T.varying(C.z);
  const t = w.uniforms.time;
  const at = T.vec2(q.x.mul(info.x), v.mul(info.y));
  const a = T.texture(w.noise, T.vec2(at.x.mul(0.25).add(info.w), at.y.mul(0.35).sub(t.mul(rise).mul(0.6)))).level(2);
  const b = T.texture(w.noise, T.vec2(at.x.mul(0.5).sub(info.w).add(t.mul(0.05)), at.y.mul(0.6).sub(t.mul(rise).mul(1.1)).add(info.w))).level(2);
  const edge = a.r;

  const ex = q.x.mul(2), ey = v.mul(2).sub(1), r2 = ex.mul(ex).add(ey.mul(ey));
  const mask = T.float(1).sub(T.smoothstep(0.1, 0.85, r2.add(edge.sub(0.5).mul(0.4)))).mul(T.float(1).sub(T.smoothstep(0.7, 1, r2)));

  const view = T.positionView, depth = view.z.negate();
  const scene = (uv: N) => T.Fn(({ camera }: N) => T.depthToViewZ(T.viewportDepthTexture(uv).r, T.cameraNear, T.cameraFar, camera))().negate();
  const here = T.screenUV;
  const behind = scene(here).sub(depth).div(0.8).clamp(0, 1);
  const bend = T.vec2(a.b.sub(0.5).add(b.a.sub(0.5).mul(0.6)), a.a.sub(0.5).add(b.b.sub(0.5).mul(0.4)).mul(0.6)).mul(0.3).mul(info.z).mul(mask).mul(behind).clamp(-0.08, 0.08);
  const perMetre = T.varying(T.vec2(T.cameraProjectionMatrix.mul(T.vec4(1, 0, 0, 0)).x, T.cameraProjectionMatrix.mul(T.vec4(0, 1, 0, 0)).y.negate()).mul(0.5));
  const shift = bend.mul(perMetre).div(T.max(depth, 0.1));
  const safe = scene(here.add(shift).clamp(0.001, 0.999)).sub(depth).div(0.5).clamp(0, 1);
  const seen = T.viewportSharedTexture(here.add(shift.mul(safe)).clamp(0.001, 0.999)).rgb.clamp(0, 64);
  const alpha = T.smoothstep(0.02, 0.5, mask).mul(0.8).mul(behind).mul(T.smoothstep(0.01, 0.1, info.z));
  m.colorNode = T.vec4(seen.mul(alpha), alpha);
  m.fog = false;
  Object.assign(m, PREMULTIPLIED);
  return m;
}
