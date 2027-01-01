import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { env, type N } from '../../../nature/shading.ts';
import { Leaves } from '../../../nature/realism/planting-shading.ts';
import type { SharedAtlas } from './atlas-share.ts';

const { attribute, varying, vec3, vec4, float, mix, max, smoothstep, normalize, texture, positionWorld, positionView, uv, cameraViewMatrix, normalGeometry, dot, cross, dFdx, dFdy } = TSL as N;

export function floraMaterial(a: SharedAtlas) {
  const follow = (k: 'color' | 'detail'): N => { const t = texture(a.maps[k], uv()); t.mergeable = false; return t.onObjectUpdate(() => a.maps[k]); };
  const m = new Leaves({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  m.shadowSide = THREE.DoubleSide;
  const tex = follow('color'), det = follow('detail');
  const C = attribute('color', 'vec3'), S = attribute('srf', 'vec3');
  const nV = varying(normalize(normalGeometry)), n0 = normalize(nV);
  const pass = smoothstep(-0.7, 0.6, dot(nV, env.sun)).mul(0.9).add(0.1).mul(mix(float(0.65), float(1), S.z));
  const toEye = normalize(env.eye.sub(positionWorld));
  const rim = dot(nV, toEye).abs().oneMinus().mul(S.z);
  const v = { c: varying(C), s: varying(S), look: varying(vec3(pass, rim, S.z)) };

  const paint = max(v.s.y, 0), gain = v.s.x.mul(1.1), tint = mix(v.c, vec3(1), paint);
  const base = tex.rgb.mul(tint).mul(gain);
  const lum = dot(base, vec3(0.3, 0.59, 0.11));
  const painted = mix(base, v.c.mul(lum), paint.mul(det.b));

  const nv = cameraViewMatrix.mul(vec4(n0, 0)).xyz;
  const d = det.xy.mul(2).sub(1).mul(smoothstep(8, 30, positionView.z.negate()).oneMinus());
  const q1 = dFdx(positionView), q2 = dFdy(positionView), st = uv(), t1 = dFdx(st), t2 = dFdy(st);
  const face = normalize(cross(q1, q2).add(vec3(0, 0, 1e-12)));
  const facing = smoothstep(0.08, 0.26, dot(face, normalize(positionView)).abs());
  const alpha = tex.a.mul(mix(float(1), facing, smoothstep(-0.5, -0.1, v.s.y)));
  m.colorNode = vec4(painted.mul(mix(float(1), float(0.75), env.wet)), alpha);
  m.alphaTest = 0.5;
  const a1 = cross(q2, face), b1 = cross(face, q1);
  const tg = a1.mul(t1.x).add(b1.mul(t2.x)), bt = a1.mul(t1.y).add(b1.mul(t2.y));
  const k = max(max(dot(tg, tg), dot(bt, bt)), 1e-30).inverseSqrt();
  m.normalNode = normalize(nv.add(tg.mul(k).mul(d.x).mul(0.8)).sub(bt.mul(k).mul(d.y).mul(0.8)));
  m.roughnessNode = mix(float(0.72), float(0.4), env.wet);
  m.aoNode = mix(float(0.6), float(1), v.look.z);
  m.gloss = float(0.2);
  m.light = v.look.xy;
  (m as N).receivedShadowPositionNode = positionWorld.add(env.sun.mul(0.35));
  return m;
}
