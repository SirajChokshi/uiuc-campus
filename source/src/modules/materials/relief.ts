import * as TSL from 'three/tsl';
import type { DisplaceOpts, ParallaxOpts } from './surface-api.ts';

type N = any;
const { Fn, If, Loop, Break, float, vec2, smoothstep, uv, max, clamp, vec4, log2, textureSize, positionLocal, normalLocal, parallaxDirection, positionView, modelWorldMatrix, cameraPosition } = TSL as N;

export interface Relief { orm: N; tile: readonly [number, number]; depth: number; mean: number }

export function vertexOffset(r: Relief, o: DisplaceOpts = {}): N {
  const st = (o.uv ?? uv()).mul(vec2(1 / r.tile[0], 1 / r.tile[1]));
  const texels = float(textureSize(r.orm, 0).x).mul((o.spacing ?? 0.01) / Math.max(r.tile[0], r.tile[1]));
  const level = max(log2(max(texels, 1e-3)), 0);
  let off: N = r.orm.sample(st).level(level).a.sub(r.mean).mul(r.depth);
  if (o.scale !== undefined && o.scale !== 1) off = off.mul(o.scale);
  const fade = o.fade === undefined ? [8, 14] : o.fade;
  if (fade) off = off.mul(float(1).sub(smoothstep(fade[0], fade[1], modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz.distance(cameraPosition))));
  return off;
}

export const displace = (r: Relief, o?: DisplaceOpts): N => positionLocal.add(normalLocal.normalize().mul(vertexOffset(r, o)));

export function parallax(r: Relief, at: N = uv(), o: ParallaxOpts = {}): N {
  const steps = Math.max(2, Math.round(o.steps ?? 12)), [near, far] = o.fade ?? [6, 10], depth = r.depth * (o.scale ?? 1);
  if (depth <= 0) return at;
  return Fn(() => {
    const k = vec2(1 / r.tile[0], 1 / r.tile[1]), start = vec2(at).toVar(), out = start.toVar();
    const dx = start.mul(k).dFdx().toVar(), dy = start.mul(k).dFdy().toVar(), dir = parallaxDirection.toVar();
    const strength = float(1).sub(smoothstep(near, far, positionView.length())).toVar();
    const height = (p: N) => r.orm.sample(p.mul(k)).grad(dx, dy).a;
    If(strength.greaterThan(0.01), () => {
      const span = dir.xy.div(max(dir.z, 0.35)).mul(strength.mul(depth)).toVar();
      const top = start.add(span.mul(1 - r.mean)).toVar(), stride = 1 / steps;
      const layer = float(1).toVar(), gap = float(1).sub(height(top)).toVar(), before = gap.toVar();
      Loop(steps, () => {
        If(gap.lessThanEqual(0), () => { Break(); });
        before.assign(gap); layer.subAssign(stride);
        gap.assign(layer.sub(height(top.sub(span.mul(float(1).sub(layer))))));
      });
      const t = gap.lessThan(0).select(clamp(gap.negate().div(max(before.sub(gap), 1e-4)), 0, 1), float(0));
      out.assign(top.sub(span.mul(float(1).sub(layer.add(t.mul(stride))))));
    });
    return out;
  })();
}
