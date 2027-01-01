import { T, type N } from '../../hifi-reflect.ts';

const { vec3, vec4, float, int, ivec2, max, mix, dot, saturate, smoothstep, If, Loop } = T;

export interface Listed {
  node: N; wide: number;
  lists: [number, number]; table: number;
  beams: N;
}

export function gatherLight({ node, wide, lists, table, beams }: Listed, cx: N, cy: N, p: N, n: N): N {
  const e = float(0).toVar(), left = node.load(ivec2(cx, cy.add(lists[0]))).toVar();
  Loop(8, ({ i }: N) => {
    If(i.equal(4), () => { left.assign(node.load(ivec2(cx, cy.add(lists[1])))); });
    const id = left.x.toVar();
    If(id.lessThan(0.5), () => { T.Break(); });
    left.assign(vec4(left.yzw, 0));
    const at = int(id.add(0.5)).sub(1).mul(2).toVar(), ty = at.div(wide).toVar(), tx = at.sub(ty.mul(wide)).toVar();
    const wraps = tx.equal(wide - 1).toVar();
    const A = node.load(ivec2(tx, ty.add(table))).toVar();
    const B = node.load(ivec2(T.select(wraps, int(0), tx.add(1)), ty.add(table).add(int(wraps)))).toVar();
    const kind = int(B.z.add(0.5)).mul(2).toVar(), D = beams.element(kind.add(1)).toVar();
    const d = A.xyz.sub(p).toVar(), d2 = dot(d, d).toVar(), q = d2.mul(D.y).toVar(), flat = dot(d.xz, d.xz).toVar();
    const inv = T.inverseSqrt(max(d2, 1e-6)).toVar(), facing = saturate(dot(n, d).mul(inv).add(D.z).div(D.z.add(1))).toVar();
    If(q.lessThan(1).and(flat.lessThan(B.w.mul(B.w))).and(facing.greaterThan(0)), () => {
      const C = beams.element(kind).toVar();
      const win = q.mul(q).oneMinus().toVar();
      const keep = smoothstep(B.w.mul(0.7), B.w, T.sqrt(flat)).oneMinus();
      const axis = vec3(B.x, T.sqrt(saturate(dot(B.xy, B.xy).oneMinus())).negate(), B.y);
      const c = dot(d, axis).mul(inv).negate().toVar();
      const beam = mix(C.z, 1, smoothstep(C.x, C.y, c)).add(C.w.mul(smoothstep(0.3, 0.75, c.negate())));
      e.addAssign(A.w.mul(win).mul(win).mul(keep).mul(beam).mul(facing).div(d2.mul(D.x).add(1)));
    });
  });
  return e;
}

export function eitherGain(baked: boolean | N, gainOf: (maps: boolean) => N): N {
  if (typeof baked === 'boolean') return gainOf(baked).toVar();
  const g = float(0).toVar();
  If(baked.greaterThan(0.5), () => { g.assign(gainOf(true)); }).Else(() => { g.assign(gainOf(false)); });
  return g;
}
