import * as TSL from 'three/tsl';
import { SLOT } from '../wreck/state.ts';
import type { Extra } from '../wreck/table.ts';

type N = any;
const { Continue, float, If, int, Loop, select, vec2, vec4 } = TSL as N;

export function eachBlow(extra: Extra, codes: [N, N, N, N], name: string, each: (t: N, code: N) => void) {
  const left = vec4(...codes).toVar();
  Loop({ start: int(0), end: int(4), type: 'int', condition: '<', name }, (o: N) => {
    const t = (extra.read as (k: N) => N)(float(o[name]).add(SLOT.blows)).toVar(), code = float(left.x).toVar();
    left.assign(left.yzwx);
    each(t, code);
  });
}

export function eachAround(name: string, each: (o: N) => void) {
  const o = vec2(-1, -1).toVar();
  Loop({ start: int(0), end: int(9), type: 'int', condition: '<', name }, () => {
    each(o);
    o.assign(select(o.x.greaterThan(0.5), vec2(-1, o.y.add(1)), vec2(o.x.add(1), o.y)));
  });
}

export function onlyIf(on: N, make: () => N[]): N[] {
  const out = vec4(0).toVar();
  If(on, () => { const v = make(); out.assign(vec4(v[0], v[1] ?? 0, v[2] ?? 0, v[3] ?? 0)); });
  return [out.x, out.y, out.z, out.w];
}

export function skipUnless(on: N) { If(on.not(), () => { Continue(); }); }
