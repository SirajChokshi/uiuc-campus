import * as TSL from 'three/tsl';
import { FINISH, FINISH_STEP } from '../../finish.ts';

type N = any;
const { abs, attribute, cameraWorldMatrix, clearcoatNormalView, dot, float, floor, luminance, max, min, mix, normalView, positionViewDirection, reflect, saturate, smoothstep, step, vec3, vec4 } = TSL as N;

const surf: N = attribute('surf', 'vec4');
const kind = () => floor(surf.w.add(0.5).div(FINISH_STEP));
const is = (k: N, f: number) => step(abs(k.sub(f)), 0.5);

interface Graph { colorNode: N; roughnessNode: N; metalnessNode: N; aoNode: N; emissiveNode: N; clearcoatNode?: N; clearcoatRoughnessNode?: N }

export function lacquer<G extends Graph>(g: G, detail: boolean): G {
  const k = kind().toVar();
  const paint = is(k, FINISH.paint).toVar(), wheel = is(k, FINISH.wheel).toVar(), cabin = is(k, FINISH.cabin).toVar();
  const metal = g.metalnessNode.toVar(), rough = g.roughnessNode.toVar();
  let c = g.colorNode.rgb.toVar();
  const lum = luminance(c).toVar();
  const guess = wheel.mul(smoothstep(0.3, 0.1, metal)).mul(smoothstep(0.12, 0.05, lum)), split = g as { tyre?: (guess: N) => N }, tyre = (split.tyre ? split.tyre(guess) : guess).toVar();
  delete split.tyre;
  const alloy = wheel.mul(smoothstep(0.5, 0.8, metal)).toVar();
  const nv = saturate(abs(dot(normalView, positionViewDirection))).toVar();

  const deep = max(mix(vec3(lum), c, 1.2), vec3(0)).mul(mix(float(0.62), float(0.86), smoothstep(0.15, 0.85, nv)));
  const white = smoothstep(0.45, 0.75, lum);
  c = mix(c, mix(deep, c, white.mul(0.6)), paint.mul(detail || g.clearcoatNode ? 1 : 0.4));
  c = mix(c, c.mul(0.55), tyre);
  c = mix(c, min(c.mul(1.2), vec3(1)), alloy);
  c = mix(c, c.mul(1.4), cabin);

  const r = mix(mix(rough, min(rough, 0.28), paint.mul(smoothstep(0.6, 0.45, rough))), max(rough, 0.85), tyre);
  const ao = mix(g.aoNode, saturate(g.aoNode.mul(1.5)), cabin);
  return {
    ...g,
    colorNode: vec4(c, g.colorNode.a),
    roughnessNode: r,
    aoNode: ao,
    ...(detail && g.clearcoatRoughnessNode ? { clearcoatRoughnessNode: mix(g.clearcoatRoughnessNode, float(0.015), paint) } : {}),
  };
}

export function gloss(model: N, light: N, normal: N = clearcoatNormalView) {
  if (!model.clearcoat) return;
  const paint = is(kind(), FINISH.paint).toVar();
  const nv = saturate(dot(normal, positionViewDirection));
  const r = cameraWorldMatrix.transformDirection(reflect(positionViewDirection.negate(), normal)).toVar();
  const sky = smoothstep(-0.03, 0.06, r.y);
  const band = smoothstep(0.0, 0.08, r.y).mul(smoothstep(0.45, 0.12, r.y));
  const horizon = mix(float(0.45), float(1.4), sky).add(band.mul(0.5));
  const gain = mix(float(3.0), float(1.7), nv.oneMinus().pow(2)).mul(horizon);
  model.clearcoatSpecularIndirect.mulAssign(mix(float(1), gain, paint));
  light.indirectSpecular.mulAssign(mix(float(1), mix(float(0.7), float(1.2), sky), paint));
}
