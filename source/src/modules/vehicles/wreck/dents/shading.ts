import * as TSL from 'three/tsl';
import { skipUnless } from '../../drive-shader/loops.ts';
import { TILTS } from '../../drive-shader/tilt.ts';
import type { Body, Shading } from '../shading.ts';
import { SLOT } from '../state.ts';
import { MOST, RANGE } from './book.ts';
import { DEEPEST, field, FURTHEST, WIDEST, type Frame, type Ops } from './field.ts';
import { stiffSums } from './stiff-shading.ts';

type N = any;
const { abs, cos, float, floor, If, int, Loop, max, min, mix, positionGeometry: p, saturate, sin, smoothstep, step, vec3 } = TSL as N;

const f = (x: N): N => (typeof x === 'number' ? float(x) : x);
const ops: Ops<N> = {
  add: (a, b) => f(a).add(b), sub: (a, b) => f(a).sub(b), mul: (a, b) => f(a).mul(b), div: (a, b) => f(a).div(b),
  max: (a, b) => max(f(a), f(b)), min: (a, b) => min(f(a), f(b)), abs, sin, cos, sat: saturate,
  smooth: (a, b, x) => smoothstep(f(a), f(b), x), mix: (a, b, t) => mix(f(a), f(b), f(t)), keep: (x) => f(x).toVar(),
};
const S = field(ops);

function un3(v: N): [N, N, N] {
  const hi = floor(v.div(65536)).toVar(), rest = v.sub(hi.mul(65536)).toVar(), mid = floor(rest.div(256)).toVar();
  return [rest.sub(mid.mul(256)).div(255), mid.div(255), hi];
}

export const active = (b: Body): N => step(0.5, b.extra.read(SLOT.dents + 1).x);

export const STEP = 0.04;

function shape(b: Body) {
  const car = b.extra.read(SLOT.dents + 1).toVar();
  const at = vec3(p).toVar(), offs = TILTS ? [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]] : [[0, 0, 0]];
  const sums = offs.map(() => vec3(0).toVar());
  If(car.x.greaterThan(0.5), () => {
    const [belt, heavy, count] = un3(car.x), [fore, aft, r] = un3(car.y);
    const F: Frame<N> = {
      hw: b.hw, hl: b.hl, seed: b.seed, belt: belt.mul(RANGE.tall).toVar(),
      fore: fore.mul(-RANGE.axle).toVar(), aft: aft.mul(RANGE.axle).toVar(), r: r.div(255).mul(RANGE.wheel).toVar(),
    };
    const n = int(count.sub(0.5));
    If(heavy.greaterThan(0.5 / 255), () => stiffSums(ops, S.cap, un3, b, F, n, at, sums, STEP)).Else(() => {
      const code = b.extra.read(SLOT.dents).toVar();
      Loop({ start: int(0), end: n, type: 'int', condition: '<', name: 'dent' }, ({ dent }: N) => {
        const t = (b.extra.read as (k: N) => N)(float(dent).add(SLOT.blows)).toVar(), [s, d, re] = un3(code.x);
        code.assign(code.yzwx);
        const reach = re.div(255).mul(FURTHEST).toVar();
        skipUnless(reach.mul(1.2).add(0.45).add(at.x.sub(t.x).mul(sin(t.w))).add(at.z.sub(t.y).mul(cos(t.w))).greaterThan(-STEP - 0.01));
        const D = S.prepare(F, { x: t.x, z: t.y, heading: t.w, spread: s.mul(WIDEST).toVar(), depth: d.mul(DEEPEST).toVar(), reach });
        If(S.near(D, at.x, at.z).greaterThan(-STEP), () => {
          if (!TILTS) { sums[0].addAssign(vec3(...S.move(F, D, at.x, at.y, at.z, S.wheelAt(F, at.x, at.y, at.z).toVar()))); return; }
          const dir = vec3(0).toVar();
          Loop({ start: int(0), end: int(4), type: 'int', condition: '<', name: 'tap' }, () => {
            const q = at.add(dir.mul(STEP)).toVar();
            const m = vec3(...S.move(F, D, q.x, q.y, q.z, S.wheelAt(F, q.x, q.y, q.z).toVar())).toVar();
            const first = sums[0].add(m).toVar();
            sums[0].assign(sums[1]); sums[1].assign(sums[2]); sums[2].assign(sums[3]); sums[3].assign(first);
            dir.assign(vec3(float(1).sub(dir.x).sub(dir.y).sub(dir.z), dir.x, dir.y));
          });
        });
      });
      for (const m of sums) m.assign(vec3(S.cap(m.x, MOST[0]), S.cap(m.y, MOST[1]), S.cap(m.z, MOST[2])));
    });
  });
  return (q: N, move: N): N => {
    if (!TILTS) return vec3(move).add(sums[0]);
    const o = step(STEP / 2, vec3(q).sub(at)).toVar();
    return vec3(move).add(mix(mix(mix(sums[0], sums[1], o.x), sums[2], o.y), sums[3], o.z));
  };
}

export const shading: Shading = { shape };
