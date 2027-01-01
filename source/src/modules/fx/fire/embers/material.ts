import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { PREMULTIPLIED } from '../batch.ts';
import type { FireWorld } from '../layer.ts';
import { softEdge } from './view.ts';

type N = any;

export function emberMaterial(w: FireWorld) {
  const T: N = TSL, A = T.attribute('fx0', 'vec4'), V = T.attribute('fx1', 'vec4'), C = T.attribute('fx2', 'vec4'), K = T.attribute('fx3', 'vec4');
  const q = T.positionGeometry.xy, m = new THREE.MeshBasicNodeMaterial();
  const toCam = T.cameraPosition.sub(A.xyz), dist = T.max(T.length(toCam), 0.01), view = toCam.div(dist);
  const right = T.cameraWorldMatrix.mul(T.vec4(1, 0, 0, 0)).xyz, up = T.cameraWorldMatrix.mul(T.vec4(0, 1, 0, 0)).xyz;
  const flat = V.xyz.sub(view.mul(T.dot(V.xyz, view))), speed = T.length(flat);
  const along = T.select(speed.greaterThan(0.01), flat.div(T.max(speed, 0.01)), up);
  const side = T.cross(along, view);
  const glow = K.x;
  const pixel = T.float(2).div(T.max(T.cameraProjectionMatrix.mul(T.vec4(0, 1, 0, 0)).y.mul(T.screenSize.y), 1));
  const wide = T.max(A.w.mul(2.5), dist.mul(pixel).mul(3)).mul(T.step(1e-5, A.w));
  const long = T.max(wide, T.min(speed.mul(V.w), 0.5).add(wide)).mul(T.step(1e-5, A.w));
  const streak = along.mul(q.x.sub(0.5).mul(long).add(wide.mul(0.5))).add(side.mul(q.y.mul(wide)));
  const round = right.mul(q.x).add(up.mul(q.y)).mul(A.w);
  m.positionNode = A.xyz.add(T.mix(streak, round, glow));
  const kept = T.mix(T.clamp(A.w.mul(2.5).div(T.max(wide, 1e-5)), 0.6, 1), 1, glow);
  const near = T.smoothstep(0.15, 0.8, dist);
  const bright = C.a.mul(kept).mul(near).mul(T.step(1e-5, A.w));
  const col = T.varying(T.vec4(C.rgb.mul(bright).mul(w.uniforms.glow), T.float(1).sub(glow).mul(T.float(0.5).sub(w.uniforms.night.mul(0.4))).mul(bright.clamp(0, 1))));
  const kind = T.varying(glow);
  const across = q.y.mul(2), core = T.exp(across.mul(across).mul(-4)).mul(T.float(1).sub(T.abs(across)).mul(3).clamp(0, 1));
  const u = q.x.add(0.5), tail = T.smoothstep(0, 0.75, u).mul(T.float(1).sub(T.smoothstep(0.82, 1, u)));
  const r2 = T.dot(q, q).mul(4), disc = T.exp(r2.mul(-7)).add(T.exp(r2.mul(-3)).mul(0.25)).mul(T.float(1).sub(r2).clamp(0, 1));
  const shape = T.select(kind.greaterThan(0.5), disc, core.mul(tail)).mul(softEdge(T.mix(0.08, 0.8, kind), w.softDepth)).toVar();
  m.colorNode = T.vec4(col.rgb.mul(shape).mul(w.uniforms.shade), col.a.mul(shape));
  m.fog = false;
  Object.assign(m, PREMULTIPLIED);
  return m;
}
