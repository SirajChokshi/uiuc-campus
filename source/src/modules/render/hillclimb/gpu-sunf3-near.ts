import { shaderTrait } from '../../../core/seamless/uber.ts';
import { T, If, vec2, max, min, dot, saturate, step, type N } from '../tsl.ts';

type Pt = [number, number];
const GOLDEN = 2.399963;
const disc = (n: number, turn: number, scale: number): Pt[] => Array.from({ length: n }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / n) * scale, a = i * GOLDEN + turn;
  return [r * Math.cos(a), r * Math.sin(a)];
});

const TIGHT = 0.8, WIDE = 4;
const SEEK = 2.4;
const FEW = 1.8;
const RING: Pt[] = [[0.92, 0.37], [-0.92, -0.37], [-0.37, 0.92], [0.37, -0.92]];
const EDGE: Pt[] = [[0, 0], ...RING];
const SMALL = disc(4, 0.4, 1.2), MANY = disc(9, 0.3, 1.1);

export function keepsFixed(o: N, geo: N = o?.geometry): boolean {
  const a = geo?.attributes;
  if (o?.isSkinnedMesh || o?.name === 'nature:grass' || (a && (a.aBones || a.aSkin || a.aCrowd))) return true;
  for (let p = o; p; p = p.parent) if (p.name === 'character' || p.name === 'crowd') return true;
  return false;
}
shaderTrait((_m, o) => (keepsFixed(o) ? 'softshade' : ''));

export const spread = (angle: number, range: number, texel: number) => (angle * range) / texel;

export function nearShade(cmp: N, size: number, st: N, z: N, layer: N, k: N, g: N, perTexel: N): N {
  const at = (o: N): N => z.add(dot(g, o));
  const tap = (o: N): N => cmp.sample(st.add(o)).depth(layer).compare(at(o));
  const mean = (K: Pt[], r: N): N => T.add(...K.map(([x, y]) => tap(vec2(x / size, y / size).mul(r)))).mul(1 / K.length);
  const found = mean(EDGE, SEEK).toVar();
  const v = step(0.5, found).toVar();
  If(found.greaterThan(0.001).and(found.lessThan(0.999)), () => {
    const acc = vec2(0).toVar(), margin = perTexel.mul(1.5).reciprocal().toVar();
    for (const [x, y] of EDGE) {
      const o = vec2((x * SEEK) / size, (y * SEEK) / size);
      const d = cmp.load(T.ivec2(min(max(st.add(o).mul(size), vec2(0)), vec2(size - 1)))).depth(layer);
      const gap = at(o).sub(d).toVar(), w = saturate(gap.mul(margin)).toVar();
      acc.addAssign(vec2(gap.mul(w), w));
    }
    const r = acc.x.div(max(acc.y, 0.05)).mul(k).clamp(TIGHT, WIDE).toVar();
    If(r.lessThan(FEW), () => { v.assign(mean(SMALL, r)); }).Else(() => { v.assign(mean(MANY, r)); });
  });
  return v;
}
