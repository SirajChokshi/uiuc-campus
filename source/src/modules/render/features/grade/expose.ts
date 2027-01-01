import type { Graph } from '../../features.ts';
import { T, If, float, max, mix, uv, vec3, type N } from '../../tsl.ts';
import { depthFor } from './depthpass.ts';

export const HOOK_EV = 0.3;

export function exposeHooks(lit: N, c: N, k: N, src: N, g: Graph) {
  if (!g.expose) return;
  const before = c.mul(g.u.exposure).toVar(), seen = vec3(before).toVar(), share = float(0).toVar();
  g.expose(seen, src, share);
  const moved = T.abs(seen.sub(before)).toVar();
  If(share.add(moved.x).add(moved.y).add(moved.z).greaterThan(0), () => {
    lit.assign(seen.mul(T.exp2(mix(T.log2(k.div(max(g.u.exposure, 1e-3))), float(HOOK_EV), share))));
  });
  const depth = depthFor(g);
  if (depth?.deepen) lit.mulAssign(T.exp2(depth.deepen(lit, uv())));
}
