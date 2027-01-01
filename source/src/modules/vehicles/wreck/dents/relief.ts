
import * as TSL from 'three/tsl';
import { readSheet, SHEET } from '../../damage-sheets.ts';
import { FINISH_STEP } from '../../finish.ts';
import { RIG } from '../../mesh.ts';
import type { Marks, Wound } from '../shading.ts';
import { SLOT } from '../state.ts';
import { DEEPEST, FURTHEST } from './field.ts';
import { SKIN } from './stiff.ts';
import { SPAN } from './heavy.ts';

type N = any;
const { abs, attribute, cos, float, floor, If, int, Loop, max, min, mix, normalGeometry, positionGeometry: p, saturate, sin, smoothstep, step, vec2, vec3 } = TSL as N;
const rig: N = attribute('rig', 'vec4'), surf: N = attribute('surf', 'vec4');
const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();
const un3 = (v: N): [N, N, N] => { const hi = floor(v.div(65536)).toVar(), rest = v.sub(hi.mul(65536)).toVar(), mid = floor(rest.div(256)).toVar(); return [rest.sub(mid.mul(256)), mid, hi]; };
const signed = (v: N) => v.mul(255 / 127.5).sub(128 / 127.5);

export function relief(m: Marks, w: Wound, gx: N, gy: N, view: ((t: N) => N) | null, bend: N): Marks {
  const fold = float(m.fold).toVar(), hollow = float(m.hollow).toVar();
  const ch = max(surf.w, 0);
  const sheet = max(step(rig.w, RIG.roll - 0.5), step(RIG.steer + 0.5, rig.w)).mul(step(ch.sub(floor(ch.add(0.5).div(FINISH_STEP)).mul(FINISH_STEP)), 0.5));
  If(w.extra.slot.mul(sheet).greaterThan(0.5), () => {
    const car = w.extra.read(SLOT.dents + 1).x.toVar(), [, heavy, count] = un3(car);
    If(heavy.greaterThan(0.5), () => {
      const code = w.extra.read(SLOT.dents).toVar(), more = w.extra.read(SLOT.more).toVar();
      const [, rail, beam] = un3(w.extra.read(SLOT.more + 1).x.toVar());
      const n = abs(normalGeometry).toVar();
      const tilt = vec3(0).toVar(), acc = vec2(0).toVar();
      Loop({ start: int(0), end: int(count.sub(0.5)), type: 'int', condition: '<', name: 'dish' }, ({ dish }: N) => {
        const t = (w.extra.read as (k: N) => N)(float(dish).add(SLOT.blows)).toVar();
        const [, deep, far] = un3(code.x), depth = deep.mul(DEEPEST / 255).toVar(), back = max(far.mul(FURTHEST / 255).sub(SKIN + 0.6), 0).toVar(), [y, wd, h] = un3(more.x);
        const cy = y.mul(SPAN.y / 255).toVar(), A = wd.mul(SPAN.size / 255).toVar(), B = h.mul(SPAN.size / 255).toVar();
        code.assign(code.yzwx); more.assign(more.yzwx);
        const nx = floor(sin(t.w).add(0.5)).toVar(), nz = floor(cos(t.w).add(0.5)).toVar(), end = abs(nz).toVar();
        const u = mix(p.z.sub(t.y), p.x.sub(t.x), end).toVar(), du = u.div(A).toVar(), dv = p.y.sub(cy).div(B).toVar();
        const d = mix(w.hw, w.hl, end).sub(p.x.mul(nx).add(p.z.mul(nz))).toVar();
        If(du.mul(du).add(dv.mul(dv)).lessThan(1.3).and(d.lessThan(back.add(0.8))), () => {
          const phase = w.seed.mul(6.3).add(mix(t.y, t.x, end).mul(2.3)).add(cy.mul(3.1)).toVar();
          const wob = sin(du.mul(3.1).add(dv.mul(2.3)).add(phase)).mul(0.1).add(sin(du.mul(5.3).sub(dv.mul(4.1)).add(phase.mul(2))).mul(0.12)).add(0.08);
          const q = saturate(float(1).sub(du.mul(du)).sub(dv.mul(dv)).sub(wob)).toVar();
          const low = mix(rail, beam, end).mul(SPAN.size / 255).toVar();
          const k = smoothstep(0.01, 0.16, depth).mul(fall(back.add(0.45), back.add(0.8), d)).mul(mix(0.35, 1, smoothstep(low.sub(0.15), low.add(0.3), p.y)))
            .mul(smoothstep(0.3, 0.7, mix(n.x, n.z, end))).toVar();
          const off = dv.sub(du.mul(sin(phase).mul(0.3))).toVar();
          const slope = depth.mul(1.9).mul(smoothstep(0, 0.6, q)).mul(k).toVar();
          const side = smoothstep(-0.08, 0.08, off).mul(2).sub(1).mul(fall(0.2, 0.7, abs(off))).mul(saturate(float(1).sub(du.mul(du))));
          const tu = du.negate().mul(slope).div(A), tv = dv.negate().mul(slope).div(B).sub(side.mul(depth).mul(1.0).mul(k));
          tilt.addAssign(vec3(tu.mul(end), tv, tu.mul(end.oneMinus())));
          const line = fall(0.0, 0.12, abs(off)).mul(fall(0.3, 0.9, abs(du)));
          const rim = smoothstep(0.0, 0.12, q).mul(fall(0.12, 0.35, q));
          acc.assign(vec2(max(acc.x, smoothstep(0.0, 0.6, q).mul(k)), max(acc.y, max(max(line.mul(0.5), rim.mul(0.12)), q.mul(0.25)).mul(k))));
        });
      });
      If(acc.x.greaterThan(0.01), () => {
        const onSide = step(0.6, n.x), lay = (v: N) => mix(vec2(v.x, v.y), vec2(v.z, v.y), onSide).mul(1 / 2.2);
        const r = signed(readSheet(SHEET.relief, lay(p).add(w.seed.mul(3.1)), lay(gx), lay(gy))).toVar();
        const c = acc.x;
        if (view) bend.addAssign(view(tilt.add(mix(vec3(r.x, r.y, 0), vec3(0, r.y, r.x), onSide).mul(c).mul(0.45))));
        fold.assign(max(fold, c.mul(0.8)));
        hollow.assign(min(hollow, acc.y.sub(min(r.z, 0).mul(c).mul(0.8)).mul(-0.4)));
      });
    });
  });
  return { ...m, fold, hollow };
}
