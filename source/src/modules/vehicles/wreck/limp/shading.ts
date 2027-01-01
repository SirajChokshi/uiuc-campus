import * as TSL from 'three/tsl';
import type { Shading } from '../shading.ts';
import { SLOT } from '../state.ts';
import { COARSE, LEVELS, RIM, SAG, SWINGS } from './pack.ts';

type N = any;
const { abs, cos, exp, float, floor, If, length, max, mix, saturate, select, sin, smoothstep, step, vec2, vec3 } = TSL as N;

export const shading: Shading = {
  pose(at, n, b) {
    const move = vec3(0).toVar(), tilt = vec3(0).toVar(), rig = b.rig;
    If(step(0.5, rig.w).mul(step(rig.w, 2.5)).mul(step(0.3, abs(rig.x))).mul(b.extra.slot).greaterThan(0.5), () => {
      const q = b.extra.read(SLOT.limp).toVar();
      const code = mix(mix(q.x, q.y, step(0, rig.x)), mix(q.z, q.w, step(0, rig.x)), step(1.5, rig.w).oneMinus()).toVar();
      If(code.greaterThan(0.5), () => {
        const coarse = step(COARSE - 0.5, code).toVar(), fine = code.sub(coarse.mul(COARSE)).toVar();
        const hi = floor(fine.div(16384).add(0.00001)).toVar(), rest = fine.sub(hi.mul(16384)).toVar();
        const fl = floor(rest.div(128).add(0.001)).toVar();
        const bend = rest.sub(fl.mul(128)).div(LEVELS).toVar(), flat = fl.div(LEVELS).toVar();
        const swing = select(hi.greaterThan(31.5), hi.sub(64), hi).mul(1 / SWINGS).toVar();
        const sx = rig.x.sign(), sz = select(rig.w.greaterThan(1.5), float(-1), float(1));
        const rel = vec3(at).sub(rig.xyz).toVar(), R = max(rig.y, 0.15);

        const camber = bend.mul(0.2).mul(sx).add(swing.mul(bend).mul(0.025)).toVar();
        const toe = bend.mul(0.24).mul(sx).mul(sz).add(swing.mul(max(bend, flat.mul(0.6))).mul(0.04)).toVar();
        const c1 = cos(camber).toVar(), s1 = sin(camber).toVar(), c2 = cos(toe).toVar(), s2 = sin(toe).toVar();
        const turn = (v: N) => {
          const x = v.x.mul(c1).sub(v.y.mul(s1)), y = v.x.mul(s1).add(v.y.mul(c1));
          return vec3(x.mul(c2).add(v.z.mul(s2)), y, v.z.mul(c2).sub(x.mul(s2)));
        };
        const t = turn(rel).toVar();

        const q3 = t.div(R).toVar(), drop = flat.mul(SAG).toVar();
        const rubber = saturate(length(vec2(rel.y, rel.z)).div(R).sub(RIM).div(1 - RIM));
        const give = rubber.mul(smoothstep(0.25, 0.8, q3.y.negate())).mul(flat).toVar();
        const y = q3.y.sub(drop).sub(give.mul(0.1)).toVar();
        const under = max(y.negate().sub(0.91), 0).toVar();
        const pressed = max(y, exp(under.mul(-8)).oneMinus().mul(-0.08).sub(0.91));
        const spread = give.mul(smoothstep(0.1, 0.32, under).mul(-0.45).add(1)).mul(mix(float(1), float(0.4), coarse)).toVar();
        const side = q3.x.div(max(abs(q3.x), 0.3)), outward = mix(float(0.4), float(1), step(0, q3.x.mul(sx)));
        const out = vec3(q3.x.add(side.mul(spread).mul(outward).mul(0.18)), mix(y, pressed, smoothstep(0, 0.3, flat)), q3.z.mul(spread.mul(0.65).add(1))).mul(R);
        move.assign(out.sub(rel).add(vec3(sx.mul(0.03), -0.01, sz.mul(-0.07)).mul(bend)));
        tilt.assign(turn(vec3(n)).sub(n).add(vec3(0, spread.mul(0.6), 0)));
      });
    });
    return { move, tilt };
  },
};
