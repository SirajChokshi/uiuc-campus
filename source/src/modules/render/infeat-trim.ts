import type { Feature } from './features.ts';
import { sideAlpha } from './shading.ts';
import { Fn, T, vec4, type N } from './tsl.ts';


export function clearFog(fx: { features: Feature[]; names: string[] }, fog: N, side: boolean): N | null {
  const fogs = fx.names.filter((_, i) => fx.features[i].fog);
  if (fogs.length !== 1 || fogs[0] !== 'volumetric') return null;
  return Fn((b: N) => (b.context.infeatLit ? vec4(T.output.rgb, side ? sideAlpha(b, T.output.a) : T.output.a) : fog))();
}

export function dropHeadlamps(inside: N) {
  const all = inside.setupLightsNode;
  if (typeof all !== 'function') return;
  inside.setupLightsNode = function (b: N) { return (all.call(this, b) as N[]).filter((l) => l.type !== 'SpotLightDataNode'); };
}

export function markLit(model: { light(b: N): { diffuse: N; specular: N } }) {
  const light = model.light;
  model.light = (b) => { b.context.infeatLit = true; return light(b); };
}
