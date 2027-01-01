
import * as TSL from 'three/tsl';
import { INV_PI, lum, sat, sq } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, dot, smoothstep } = T;

export const nightfall = T.uniform(0).setGroup(T.renderGroup) as N & { value: number };
export function followNight(env: { night?: number } | null | undefined) { nightfall.value = env?.night ?? 0; }

export function nightTerms(builder: N, n: N, V: N) {
  const inside = builder.context.envInside ?? float(0);
  const on = float(nightfall).mul(float(inside).oneMinus()).toVar();
  const up = T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.toVar();
  const rel = T.positionWorld.sub(T.modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz);
  const rooted = smoothstep(1.5, 2.5, T.length(rel)).oneMinus();
  const fall = mix(float(1), mix(0.6, float(1.05), smoothstep(0.5, 1.7, rel.y)), rooted).toVar();
  return { on, up, n, V, fall, lamps: vec3(0).toVar(), shine: vec3(0).toVar() };
}

export function lampOn(t: Dusk, L: N, C: N, open: N): N {
  const l = lum(C);
  const eased = float(1).div(l.div(3).add(1));
  const calm = mix(C, vec3(l).mul(vec3(1.1, 1.0, 0.9)), 0.12);
  const cone = mix(0.7, float(1.1), smoothstep(0.1, 0.8, dot(L, t.up)));
  const side = smoothstep(0.4, 1, dot(L, t.V)).mul(-0.2).add(1);
  const firm = mix(0.55, float(1.1), smoothstep(0, 0.8, dot(t.n, L)));
  const occ = mix(float(1), sq(sat(open)), 0.7);
  return mix(C, calm.mul(eased.mul(cone).mul(side).mul(firm).mul(occ).mul(t.fall).mul(1.2)), t.on);
}

type Dusk = ReturnType<typeof nightTerms>;

export function gatherLamp(t: Dusk, input: N, open: N, draw: (input: N) => void) {
  draw({ ...input, lightColor: lampOn(t, input.lightDirection, input.lightColor, open).toVar(), reflectedLight: { ...input.reflectedLight, directDiffuse: t.lamps, directSpecular: t.shine } });
}

export function settleNight(t: Dusk, R: N, irr: N, ao: N, alb: N) {
  const held = float(1).div(lum(t.lamps).div(0.7).add(1));
  R.directDiffuse.addAssign(t.lamps.mul(mix(float(1), held, t.on)));
  R.directSpecular.addAssign(t.shine);
  T.If(t.on.greaterThan(0.001), () => {
    const up = dot(t.n, t.up);
    const f = vec3(R.indirectDiffuse).toVar(), fl = lum(f);
    const cool = mix(f, vec3(fl).mul(vec3(0.93, 1.0, 1.12)), 0.15);
    const shape = max(up.mul(0.4).add(0.95), 0.55).mul(0.85);
    const edge = sq(sq(sat(dot(t.n, t.V)).oneMinus())).mul(smoothstep(-0.2, 0.6, up));
    const rim = vec3(lum(irr)).mul(vec3(0.8, 0.95, 1.3)).mul(max(alb, 0.002).sqrt()).mul(edge.mul(ao).mul(0.6 * INV_PI));
    R.indirectDiffuse.assign(mix(f, cool.mul(shape).add(rim), t.on));
  });
}
