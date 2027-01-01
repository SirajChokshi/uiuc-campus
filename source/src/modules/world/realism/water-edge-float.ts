import * as TSL from 'three/tsl';
import { duckweed, type WeedIn } from './water-edge-weed-leap.ts';

type N = any;
const { vec3, mix, max, smoothstep } = TSL as N;

export function floatOn(e: WeedIn & { foam: N; cover: N; top: N }) {
  const weed = duckweed({ ...e, amount: e.amount.mul(1.25) });
  const foam = e.foam.mul(0.7).toVar();
  e.top.assign(mix(weed.col.mul(vec3(0.95, 0.88, 0.95)), vec3(0.5, 0.49, 0.45), smoothstep(0, 0.5, e.foam)));
  e.cover.assign(max(weed.cover.mul(0.92), foam));
}
