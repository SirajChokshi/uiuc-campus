
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { LAP, LAP_COURSE, LAP_LOSS } from './mf-palette-level.ts';

const T: N = TSL;
const { If, float, vec3, vec4, mix, max, min, abs, fract, floor, select, smoothstep, saturate } = T;

const over = (sum: (x: N) => N, x: N, f: N): N => saturate(sum(x.add(f.mul(0.5))).sub(sum(x.sub(f.mul(0.5)))).div(f));
const pulse = (d: number) => (x: N): N => floor(x).mul(d).add(min(fract(x), d));
const ramp = (x: N): N => { const t = fract(x); return floor(x).mul(0.5).add(t.mul(float(1).sub(t.mul(0.5)))); };

export function lapCourses(mine: N) {
  const h = T.positionWorld.y.toVar(), f = abs(T.dFdx(h)).add(abs(T.dFdy(h))).div(LAP_COURSE).max(0.004).toVar();
  const on = mine.and(abs(T.normalize(T.normalWorldGeometry).y).lessThan(0.3)).toVar();
  const alb = vec4(0).toVar();
  If(on, () => {
    const y = h.div(LAP_COURSE).toVar(), hold = smoothstep(LAP.fadeTo, LAP.fadeFrom, f).mul(smoothstep(LAP.carryFrom, LAP.carryTo, f).mul(LAP.carry).add(1)).toVar(), w = f.mul(1.2).clamp(0.04, 1).toVar();
    const below = fract(y).oneMinus().add(1).toVar();
    const line = mix(float(LAP.line), over(pulse(LAP.line), below, w), hold);
    const soft = mix(float(LAP.soft), over(pulse(LAP.soft), below, max(w, 0.12)), hold).toVar();
    const fall = mix(float(0.5), over(ramp, below, w), hold);
    const vary = fract(T.sin(fract(floor(y).div(97)).mul(1260.01)).mul(4375.85)).sub(0.5).mul(LAP.vary).mul(hold);
    const tone = float(1).sub(line.mul(LAP.lineDepth)).sub(soft.mul(LAP.softDepth)).sub(fall.mul(LAP.fall)).div(1 - LAP_LOSS).mul(vary.add(1));
    alb.assign(vec4(vec3(T.sqrt(tone.div(2.5))), soft.mul(LAP.occl).oneMinus()));
  });
  return {
    albedo: (a: N): N => select(on, alb, a),
    detail: (d: N): N => select(on, vec4(0.5, 0.5 + LAP.lean / 2, LAP.rough, 0), d),
  };
}
