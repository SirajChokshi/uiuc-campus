import * as TSL from 'three/tsl';
import { MARK } from '../../dooranim/mark.ts';
import { RIG } from '../../mesh.ts';
import type { Shading } from '../shading.ts';
import { SLOT } from '../state.ts';
import { BUMPER_F, COUNT, GONE, RACK, SPAN, TAG } from './code.ts';

type N = any;
const { abs, cos, float, floor, If, max, mix, positionGeometry: p, select, sign, sin, step, vec3, vec4 } = TSL as N;

const digit = (v: N, base: number): [N, N] => { const hi = floor(v.add(0.5).div(base)).toVar(); return [v.sub(hi.mul(base)), hi]; };
const roll = (v: N, c: N, s: N): N => vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z);
const yaw = (v: N, c: N, s: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
const pitch = (v: N, c: N, s: N): N => vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c)));

export const shading: Shading = {
  pose(at, n, b) {
    const move = vec3(0).toVar().toStack(), tilt = vec3(0).toVar().toStack(), rig = b.rig;
    const P = vec3(at).toVar().toStack(), Nn = vec3(n).toVar().toStack();
    const tagged = step(TAG - 0.5, rig.y).mul(step(rig.y, TAG + SPAN * COUNT - 0.25)).mul(step(rig.w, 0.5)).toVar().toStack();
    const door = max(step(abs(rig.w.sub(RIG.door)), 0.5), step(MARK - 0.5, rig.y).mul(step(rig.y, MARK + 3.5)).mul(step(rig.w, 0.5))).toVar().toStack();
    If(b.extra.slot.mul(max(tagged, door)).greaterThan(0.5), () => {
      const K = b.extra.read(SLOT.heavy + 3).toVar();
      const id = float(-1).toVar(), pivot = vec3(0).toVar();
      If(tagged.greaterThan(0.5), () => {
        const k = floor(rig.y.sub(TAG - 0.01).div(SPAN)).toVar();
        id.assign(k); pivot.assign(vec3(rig.x, rig.y.sub(k.mul(SPAN).add(TAG)), rig.z));
      }).ElseIf(K.x.greaterThan(0.5), () => {
        const [x0, a1] = digit(K.x, 256), [y0, h0] = digit(a1, 512), [z0, b1] = digit(K.y, 2048), [d0, o0] = digit(b1, 64);
        const x = x0.mul(0.01).toVar(), low = y0.mul(0.01).toVar(), hh = h0.mul(0.02).toVar(), hd = d0.mul(0.02).toVar();
        const cz = z0.mul(0.01).sub(10).add(hd).toVar();
        const inside = step(x, abs(p.x)).mul(step(abs(p.y.sub(low.add(hh))), hh)).mul(step(abs(p.z.sub(cz)), hd));
        If(inside.greaterThan(0.5), () => { id.assign(step(0, p.x)); pivot.assign(vec3(x.mul(sign(p.x)), low.add(o0.mul(0.02)), cz)); });
      });
      If(id.greaterThan(-0.5), () => {
        const bar = step(BUMPER_F - 0.5, id).toVar(), second = step(0.5, id.sub(bar.mul(BUMPER_F))).mul(step(id, RACK - 0.5)).toVar();
        const A = vec4(0).toVar(), C = vec4(0).toVar();
        If(bar.greaterThan(0.5), () => { A.assign(b.extra.read(SLOT.heavy + 1)); C.assign(b.extra.read(SLOT.heavy + 2)); }).Else(() => { A.assign(b.extra.read(SLOT.heavy)); });
        const u = mix(A.x, A.z, second).toVar(), v = mix(A.y, A.w, second).toVar();
        If(max(max(abs(u), abs(v)), max(abs(C.x), abs(C.y)).mul(step(RACK - 0.5, id))).greaterThan(0.0001), () => {
          If(u.greaterThan(GONE - 1), () => { move.assign(pivot.sub(P)); }).Else(() => {
            pivot.x.assign(select(bar.greaterThan(0.5), mix(C.z, C.w, second), pivot.x));
            const r = mix(v, u, bar).toVar(), t = mix(u, v, bar).toVar();
            const cr = cos(r).toVar(), sr = sin(r).toVar(), ct = cos(t).toVar(), st = sin(t).toVar();
            const q = vec3(p).toVar(), m = vec3(Nn).toVar();
            If(id.greaterThan(RACK - 0.5), () => {
              const o = vec3(0, K.z, K.w).toVar(), cp = cos(C.x).toVar(), sp = sin(C.x).toVar(), c2 = cos(C.y).toVar(), s2 = sin(C.y).toVar();
              q.assign(roll(pitch(q.sub(o), cp, sp), c2, s2).add(o));
              m.assign(roll(pitch(m, cp, sp), c2, s2));
            });
            const rel = q.sub(pivot);
            move.assign(yaw(roll(rel, cr, sr), ct, st).add(pivot).sub(p));
            tilt.assign(yaw(roll(m, cr, sr), ct, st).sub(Nn));
          });
        });
      });
    });
    return { move, tilt };
  },
};
