
import { T, Fn, float, vec2, min, smoothstep, uv, type N } from '../tsl.ts';
import { smooth } from '../weather.ts';

export const EDGE_BAND = 0.15;

export function edgeShare(u: number, v: number, aspect: number, night = 1) {
  const d = Math.min(Math.min(u, 1 - u) * aspect, Math.min(v, 1 - v));
  return 1 - (1 - smooth(0, EDGE_BAND, d)) * night;
}

export function easeBloomEdges(b: N, night: N) {
  const bright = b.highPassFn;
  if (typeof bright !== 'function') return;
  b.highPassFn = (o: N) => {
    const lit = bright(o);
    return Fn(() => {
      const c = lit.toVar(), st = uv();
      const d = min(st, st.oneMinus()).mul(vec2(T.screenSize.x.div(T.screenSize.y), 1)).toVar();
      return c.mul(float(1).sub(smoothstep(0, EDGE_BAND, min(d.x, d.y)).oneMinus().mul(night)));
    })();
  };
}
