import * as TSL from 'three/tsl';
import type { Body } from '../shading.ts';
import { SLOT } from '../state.ts';
import { DEEPEST, FURTHEST, type Frame, type Ops } from './field.ts';
import { SPAN } from './heavy.ts';
import { MOST_IN, stiff } from './stiff.ts';

type N = any;
const { cos, float, floor, If, int, Loop, sin, vec3 } = TSL as N;

export function stiffSums(ops: Ops<N>, cap: (v: N, most: number) => N, un3: (v: N) => [N, N, N], b: Body, F: Frame<N>, n: N, at: N, sums: N[], step: number) {
  const S = stiff(ops), body = b.extra.read(SLOT.more + 1).toVar();
  const [top, rail, beam] = un3(body.x), [nose, lid] = un3(body.y);
  const H = { hw: F.hw, hl: F.hl, seed: F.seed, fore: F.fore, aft: F.aft, r: F.r,
    top: top.mul(SPAN.y).toVar(), rail: rail.mul(SPAN.size).toVar(), beam: beam.div(255).mul(SPAN.size).toVar(), nose: nose.mul(SPAN.nose).toVar(), lid: lid.mul(SPAN.y).toVar() };
  const code = b.extra.read(SLOT.dents).toVar(), more = b.extra.read(SLOT.more).toVar();
  Loop({ start: int(0), end: n, type: 'int', condition: '<', name: 'dish' }, ({ dish }: N) => {
    const t = (b.extra.read as (k: N) => N)(float(dish).add(SLOT.blows)).toVar(), [, d, re] = un3(code.x), [y, w, h] = un3(more.x);
    code.assign(code.yzwx); more.assign(more.yzwx);
    const nx = floor(sin(t.w).add(0.5)).toVar(), nz = floor(cos(t.w).add(0.5)).toVar();
    const D = S.prepare(H, { nx, nz, u: t.x.mul(nz.abs()).add(t.y.mul(nx.abs())).toVar(), y: y.mul(SPAN.y).toVar(), wide: w.mul(SPAN.size).toVar(), tall: h.div(255).mul(SPAN.size).toVar(), depth: d.mul(DEEPEST).toVar(), reach: re.div(255).mul(FURTHEST).toVar() });
    If(S.near(H, D, at.x, at.y, at.z).greaterThan(-step), () => {
      if (sums.length === 1) { sums[0].addAssign(vec3(...S.move(H, D, at.x, at.y, at.z))); return; }
      const dir = vec3(0).toVar();
      Loop({ start: int(0), end: int(4), type: 'int', condition: '<', name: 'tap' }, () => {
        const q = at.add(dir.mul(step)).toVar();
        const m = vec3(...S.move(H, D, q.x, q.y, q.z)).toVar();
        const first = sums[0].add(m).toVar();
        sums[0].assign(sums[1]); sums[1].assign(sums[2]); sums[2].assign(sums[3]); sums[3].assign(first);
        dir.assign(vec3(float(1).sub(dir.x).sub(dir.y).sub(dir.z), dir.x, dir.y));
      });
    });
  });
  for (const m of sums) m.assign(vec3(cap(m.x, MOST_IN), m.y, cap(m.z, MOST_IN)));
}
