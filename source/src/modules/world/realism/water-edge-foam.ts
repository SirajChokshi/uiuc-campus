import * as TSL from 'three/tsl';

type N = any;
const { mix, smoothstep, saturate } = TSL as N;

export function shoreFoam(e: { wind: N; amount: N; off: N; lap: N; macro: N; mid: N }): N {
  const { wind, amount, off, lap, macro, mid } = e;
  const band = mix(0.12, 0.4, saturate(wind.mul(amount))).mul(mid.x.mul(1.1).add(0.35)).mul(lap.mul(0.3).add(1));
  const edge = smoothstep(0, band, off).oneMinus();
  const gather = smoothstep(0.5, 0.9, macro.y.add(mid.y.mul(0.35)));
  return edge.mul(amount).mul(wind.mul(0.4).add(0.25)).mul(gather);
}
