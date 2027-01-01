import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { faceCarry, lidCarry } from '../climb/pose/carry.ts';
import type { Plan } from '../climb/pose/plan.ts';
import { poseStart, poseVertex } from '../climb/pose/shader.ts';
import { leftOut } from '../climb/shade/lean.ts';
import { NB } from '../rig.ts';
import { BLOCK, LID_UP } from './joints.ts';

type N = any;
const T: N = TSL;
const { If, abs, attribute, clamp, float, floor, int, ivec2, max, min, mix, normalize, select, smoothstep, step, textureLoad, vec2, vec3, vec4, positionGeometry, normalGeometry, cross } = T;
const qrot = (q: N, v: N) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

const shutOf = (q: N, inv: N): N => clamp(T.atan(q.x, q.w).mul(-2).mul(inv), 0, 1);

function lidFacing(turned: N, shut: N): N {
  const part = mix(normalGeometry, turned, 0.3);
  const out = normalize(vec3(part.x.mul(0.6), max(part.y, -0.1).add(0.15), min(part.z, -0.5)));
  const front = smoothstep(-0.2, 0.3, normalGeometry.z.negate());
  return normalize(mix(turned, mix(part, out, 0.65), smoothstep(0.05, 0.6, shut).mul(front)));
}

export function detailSkin(poses: THREE.Texture, start: number, anim: N, shared = false, plan: Plan | null = null) {
  const row = anim.x.toVar(), p = vec3(positionGeometry).toVar(), n = vec3(normalGeometry).toVar(), lead = vec4(0, 0, 0, 1).toVar();
  const lashes = !shared && leftOut({ bodyOnly: true }) && !!plan?.lids;
  const spare = poseStart(shared, plan), lid = shared && !!plan?.lids ? lidCarry() : null, face = faceCarry();
  If(anim.z.lessThan(0), () => {
    const d = attribute('aDetail', 'vec4'), code = floor(anim.z.negate().sub(0.5)).toVar();
    const tag = floor(d.x.div(256)).toVar(), first = d.x.sub(tag.mul(256)).toVar();
    const mine = floor(code.div(16)).toVar();
    If(abs(tag.sub(mine)).lessThan(0.5), () => {
      row.assign(code.sub(mine.mul(16)).mul(BLOCK).add(start));
      const acc = vec3(0).toVar(), accN = vec3(0).toVar(), left = float(1).toVar();
      const at = (k: N) => {
        const y = floor(k.add(0.5).div(NB)).toVar(), x = k.sub(y.mul(NB)).mul(2).toVar(), yy = int(row.add(y));
        return [textureLoad(poses, ivec2(int(x), yy)).toVar(), textureLoad(poses, ivec2(int(x.add(1)), yy)).toVar()];
      };
      const follow = lid ? float(0).toVar() : null;
      const one = (v: N, i: number) => {
        const j = floor(v.div(2)).toVar(), w = v.sub(j.mul(2)).toVar();
        const [q, t] = at(j.add(NB));
        acc.addAssign(qrot(q, positionGeometry).add(t.xyz).mul(w)); left.subAssign(w);
        const turned = qrot(q, normalGeometry);
        if (lid) {
          const upper = step(abs(j.sub(LID_UP + 0.5)), 1).toVar();
          accN.addAssign(select(upper.greaterThan(0.5), lidFacing(turned, shutOf(q, t.w)), turned).mul(w));
          follow.addAssign(w.mul(upper));
        } else {
          if (lashes) {
            const tuck = shutOf(q, t.w).mul(step(abs(j.sub(LID_UP + 0.5)), 1)).mul(w);
            acc.y.addAssign(tuck.mul(0.0008)); acc.z.subAssign(tuck.mul(0.0004));
          }
          accN.addAssign(turned.mul(w));
        }
        if (!i) lead.assign(q);
      };
      const chain = (list: N[], i: number) => { if (i < list.length) If(list[i].greaterThan(0), () => { one(list[i], i); chain(list, i + 1); }); };
      If(first.greaterThan(0), () => {
        chain([first, d.y, d.z, d.w], 0);
        p.assign(acc.add(positionGeometry.mul(left))); n.assign(accN.add(normalGeometry.mul(left)));
      });
      if (lid) {
        If(positionGeometry.y.greaterThan(1.2), () => {
          const [q, t] = at(step(0, positionGeometry.x).add(NB + LID_UP));
          lid.assign(vec2(shutOf(q, t.w), follow));
        });
      }
      poseVertex(poses, row, p, n, spare, plan, face);
    });
  });
  return { anim: vec4(row, anim.yzw), p, n, turn: (dir: N) => qrot(lead, dir) };
}
