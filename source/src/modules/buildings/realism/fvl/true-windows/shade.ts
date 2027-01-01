import * as TSL from 'three/tsl';
import { FLAT, LOW, SEGMENT } from './layout.ts';

type N = any;
const T: N = TSL;
const { If, float, abs, min, max, floor, fract, select } = T;

export function splitGlazing(s1: N) {
  const raw = max(s1.w.negate(), 0).toVar(), flat = raw.greaterThan(FLAT - 0.5);
  const code = float(select(flat, 0, raw)).toVar();
  s1.w.assign(select(flat, raw.sub(FLAT), select(code.greaterThan(0.5), select(code.greaterThan(4095.5), 1, 2), s1.w)));
  const span = float(select(flat, SEGMENT, 1)).toVar();
  const paint = (fd: N, g: N, hw: N, hh: N, fw: N, rim: N) => {
    If(code.greaterThan(0.5), () => {
      const digit = (k: number): N => { const v = floor(code.add(0.5).div(8 ** k)); return v.sub(floor(v.div(8)).mul(8)); };
      const wh = hh.mul(2), low = code.greaterThan(4095.5);
      const rail = float(select(low, min(wh.mul(LOW.share), LOW.most), hh)).toVar(), y = g.y.add(hh).toVar();
      const above = y.greaterThan(rail);
      const cols = float(select(above, digit(3), digit(1))).toVar(), rows = float(select(above, digit(2), digit(0))).toVar();
      const tall = select(above, wh.sub(rail), rail), from = select(above, y.sub(rail), y);
      const pw = hw.mul(2).div(cols).toVar(), ph = tall.div(rows).toVar();
      const lx = abs(fract(g.x.add(hw).div(pw).add(0.5)).sub(0.5)).mul(pw), ly = abs(fract(from.div(ph).add(0.5)).sub(0.5)).mul(ph);
      const bar = select(low, fw.mul(0.36), fw.mul(0.21));
      const bars = min(select(cols.greaterThan(1.5), lx.sub(bar), float(10)), select(rows.greaterThan(1.5), ly.sub(bar), float(10)));
      fd.assign(min(min(rim, bars), abs(y.sub(rail)).sub(fw.mul(0.7))));
    });
  };
  return Object.assign(paint, { rise: (hw: N, wh: N): N => min(hw.mul(span), wh.mul(0.45)) });
}
