

import * as TSL from 'three/tsl';
import { MARK } from '../../dooranim/mark.ts';
import { RIG } from '../../mesh.ts';
import type { Shading } from '../shading.ts';
import { SLOT } from '../state.ts';
import { LID } from './code.ts';

type N = any;
const { abs, cos, float, floor, If, max, mix, positionGeometry: p, saturate, select, sin, step, vec3 } = TSL as N;

const digit = (v: N, base: number): [N, N] => { const hi = floor(v.add(0.5).div(base)).toVar(); return [v.sub(hi.mul(base)), hi]; };
const pair = (v: N) => { const [a, b] = digit(v, 4096); return [a.mul(0.001).sub(1.5), b.mul(0.001).sub(1.5)]; };
const yaw = (v: N, c: N, s: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
const roll = (v: N, c: N, s: N): N => vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z);

export const shading: Shading = {
  pose(at, _n, b) {
    const move = vec3(0).toVar().toStack(), rig = b.rig;
    const P = vec3(at).toVar().toStack();
    const fixed = step(rig.w, 0.5), hinged = step(abs(rig.w.sub(RIG.door)), 0.5);
    If(b.extra.slot.mul(max(fixed, hinged)).greaterThan(0.5), () => {
      const A = b.extra.read(SLOT.panels).toVar();
      If(rig.y.greaterThan(LID - 0.5), () => {
        const back = step(0, rig.z), K = b.extra.read(SLOT.panels + 2).toVar();
        const rise = mix(A.x, A.y, back).add(mix(K.x, K.y, back).mul(p.x));
        move.assign(vec3(0, max(P.z.sub(rig.z).mul(back.mul(2).sub(1)).mul(rise), 0), 0));
      }).Else(() => {
        If(A.w.greaterThan(0.5), () => {
          const id = mix(rig.y.sub(MARK), step(0, rig.x), hinged);
          If(abs(id.add(1).sub(A.w)).lessThan(0.25), () => {
            const c = cos(A.z), s = sin(A.z), r = vec3(P.x.sub(rig.x), 0, P.z.sub(rig.z));
            move.assign(yaw(r, c, s).sub(r));
          });
        });
        const M = b.extra.read(SLOT.panels + 1).toVar(), side = select(p.x.lessThan(0), float(-1), float(1)), turn = mix(M.z, M.w, step(0, p.x)).toVar();
        If(turn.greaterThan(0.5), () => {
          const [r0, hi] = digit(M.x, 256), [y0, hi2] = digit(hi, 256), [h0, d0] = digit(hi2, 16);
          const root = r0.mul(0.01), cy = y0.mul(0.01), out = abs(p.x).sub(root);
          const inside = step(abs(p.y.sub(cy)), h0.mul(0.02)).mul(step(abs(p.z.sub(M.y)), d0.mul(0.02))).mul(step(0, out));
          If(inside.greaterThan(0.5), () => {
            const [fold, droop] = pair(turn), k = saturate(out.div(0.035));
            const f = fold.mul(side).negate().mul(k), d = droop.mul(side).negate().mul(k);
            const cf = cos(f), sf = sin(f), cd = cos(d), sd = sin(d);
            const bend = (v: N) => yaw(roll(v, cd, sd), cf, sf);
            const r = vec3(P.x.sub(root.mul(side)), P.y.sub(cy), P.z.sub(M.y));
            move.addAssign(bend(r).sub(r).sub(vec3(0, max(droop.sub(0.5), 0).mul(k).mul(0.08), 0)));
          });
        });
      });
    });
    return { move, tilt: vec3(0) };
  },
};
