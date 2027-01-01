import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';
import { UPPER } from './homes.ts';

const T: N = TSL;
const { If, abs, float, fract, min, select, step } = T;

const MULL = 0.9, SHARE = 0.07;

export function homeBars(fd: N, code: N, g: N, hw: N, fw: N, frame: N, across: N) {
  If(code.lessThan(-0.5), () => {
    const c = code.negate().add(0.5).floor().toVar(), upper = step(UPPER, c).toVar(), n = c.sub(upper.mul(UPPER)).toVar();
    const W = hw.mul(2), u = g.x.add(hw).div(W).toVar(), pitch = W.div(n);
    const off = abs(fract(u.mul(n).add(0.5)).sub(0.5)).mul(pitch);
    const mull = select(n.greaterThan(1.5), off.sub(min(fw.mul(MULL), pitch.mul(SHARE))), float(10));
    const bars = select(upper.mul(step(g.y, 0)).greaterThan(0.5), min(frame, across), fd);
    fd.assign(min(bars, mull));
  });
}
