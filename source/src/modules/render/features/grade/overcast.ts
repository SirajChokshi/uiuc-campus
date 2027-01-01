import { T, If, max, smoothstep, mix, vec3, type N } from '../../tsl.ts';
import { blend, type Cover } from '../dayovercast/light.ts';
import { curveFor, type Grade } from './model.ts';

export const OVERCAST_GRADE = {
  prior: 1.05, exposure: 0.07,
  close: -0.25,
  contrast: -0.32, sat: -0.25, vignette: -0.05,
  cine: 0.1,
  lift: -0.06,
  green: -0.16,
};
export const CLOUDY_GRADE: typeof OVERCAST_GRADE = { prior: 0.05, exposure: 0.1, close: 0, contrast: -0.12, sat: -0.05, vignette: 0, cine: 0, lift: 0, green: -0.12 };

const offset = (k: keyof typeof OVERCAST_GRADE, c: Cover) => blend(0, CLOUDY_GRADE[k], OVERCAST_GRADE[k], c);

export function withOvercast(g: Grade, c: Cover): Grade {
  if (c.overcast + c.cloudy <= 0) return g;
  const o = (k: keyof typeof OVERCAST_GRADE) => offset(k, c), contrast = g.contrast + o('contrast');
  return {
    ...g, prior: g.prior + o('prior'), base: g.base + o('exposure'), contrast, curve: curveFor(contrast),
    adapt: [Math.max(0.1, g.adapt[0] + o('close')), g.adapt[1]],
    lift: Math.max(0, g.lift + o('lift')), sat: g.sat + o('sat'), vignette: Math.max(0, g.vignette + o('vignette')),
    cine: g.cine > 0 ? Math.min(1, Math.max(0, g.cine + o('cine'))) : 0,
  };
}

export interface OvercastShare {
  cover: Cover;
  green: N;
}

export class OvercastLook {
  private from: OvercastShare | undefined;
  constructor(from: OvercastShare | undefined) { this.from = from; }

  grade(g: Grade, inside: number): Grade {
    if (!this.from) return g;
    const open = 1 - inside * inside * (3 - 2 * inside), { overcast, cloudy } = this.from.cover;
    const c = { overcast: overcast * open, cloudy: cloudy * open };
    this.from.green.value = offset('green', c);
    return withOvercast(g, c);
  }
}

export function calmGreens(lit: N, amount: N) {
  If(amount.notEqual(0), () => {
    const c = max(lit, 0).toVar(), inv = max(c.g, 1e-4).reciprocal().toVar();
    const green = smoothstep(-0.12, 0.05, c.g.sub(c.r).mul(inv)).mul(smoothstep(0.25, 0.5, c.g.sub(c.b).mul(inv)));
    lit.assign(max(mix(vec3(T.luminance(c)), c, green.mul(amount).add(1)), 0));
  });
}
