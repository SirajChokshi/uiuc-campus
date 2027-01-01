import { T, If, float, vec2, mix, max, min, dot, smoothstep, type N } from '../../tsl.ts';

export interface CascadeMaps {
  count: number;
  size: number;
  params: N;
  strength: N;
  row(i: N, k: number): N;
  lit(st: N, i: N, z: N, inv: N): N;
}

const LIFT = 1.2, PAD = 0.12, SOFT = 2.4, OPEN = 0.035;
const GAP = 6;
const WIDEST = 4;
const SQUARE = [[0.66, -0.27], [-0.66, 0.27], [0.27, 0.66], [-0.27, -0.66]];

export function leafShadow(M: CascadeMaps): N {
  const n = M.count, last = T.int(n - 1);
  const depth = T.positionView.z.negate().toVar();
  const pos = T.shadowPositionWorld.toVar();
  const out = float(1).toVar('shadowValue');
  let pick: N = T.int(n);
  for (let i = n - 1; i >= 0; i--) pick = depth.lessThan(M.row(i, 3).x).select(T.int(i), pick);
  const first = pick.toVar();

  const next = (i: N): N => min(i.add(T.int(1)), last);
  const read = (i: N, D: N, grow: boolean): N => {
    const A = M.row(i, 0).toVar(), B = M.row(i, 1).toVar(), C = M.row(i, 2).toVar();
    const texel = D.z, inv = D.w.reciprocal().toVar();
    const p = pos.sub(C.xyz.mul(texel.mul(LIFT).add(PAD))).toVar();
    const st = vec2(dot(A.xyz, p).add(A.w), dot(B.xyz, p).add(B.w)).toVar();
    const z = dot(C.xyz, p).add(C.w).toVar();
    let lo: N = texel.mul(SOFT);
    if (grow) lo = mix(lo, max(lo, M.row(next(i), 3).z.mul(SOFT * 0.85)), smoothstep(D.y.mul(0.65), D.y, depth));
    lo = max(max(lo, min(depth.mul(M.params.y).mul(0.5), texel.mul(3))), min(float(OPEN), texel.mul(5))).toVar();
    const r = M.params.x.mul(GAP).clamp(lo, max(lo, texel.mul(WIDEST))).div(texel).mul(1 / M.size).toVar();
    return T.add(...SQUARE.map(([x, y]) => M.lit(st.add(vec2(x, y).mul(r)), i, z, inv))).mul(0.25);
  };

  If(first.lessThan(n), () => {
    const D = M.row(first, 3).toVar();
    out.assign(read(first, D, true));
    const blend = smoothstep(D.y, D.x, depth).toVar();
    If(blend.greaterThan(0), () => {
      const i = next(first).toVar(), E = M.row(i, 3).toVar(), beyond = float(1).toVar();
      If(E.x.greaterThan(D.x), () => { beyond.assign(read(i, E, false)); });
      out.assign(mix(out, beyond, blend));
    });
  });
  return mix(1, out, M.strength);
}
