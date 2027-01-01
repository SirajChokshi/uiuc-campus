import type { Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { Win } from '../style.ts';
import { basementOn } from './basement.ts';

export interface GridSpan {
  e: Edge; wall: Wall; win: Win; a: number; bw: number; i0: number; i1: number; n: number; y0: number; y1: number; raised?: Raised;
}
export interface Raised {
  base: number;
  above: number; below: number;
}

export function followBasement<T extends GridSpan>(S: T, takes: (w: Win) => boolean): T[] {
  const B = basementOn(S.wall);
  if (!B || S.e !== B.e || S.y0 > B.y0 + 0.01 || S.y1 < B.top - 0.01) return [S];
  const st = S.wall.style, own = S.win === (st.ground ?? st).win, out: T[] = [];
  const at = (i: number) => { const mid = S.a + (i + 0.5) * S.bw; return B.stretches.find((t) => t.up && mid > t.s0 && mid < t.s1); };
  for (let i = S.i0; i < S.i1;) {
    const t = at(i);
    let j = i + 1;
    while (j < S.i1 && at(j) === t) j++;
    if (!t) out.push({ ...S, i0: i, i1: j });
    else {
      if (S.y1 > B.top + 0.01) out.push({ ...S, i0: i, i1: j, y0: B.top });
      const w = t.up!.win;
      const whole = (k: number) => S.a + k * S.bw > t.s0 - 0.01 && S.a + (k + 1) * S.bw < t.s1 + 0.01;
      let a = i, b = j;
      while (a < b && !whole(a)) a++;
      while (b > a && !whole(b - 1)) b--;
      if (own && a < b && takes(w)) {
        const more = S.y1 > B.top + 0.01;
        out.push({ ...S, i0: a, i1: b, win: w, y0: B.split, y1: B.top, raised: {
          base: B.y0,
          above: more ? B.top + S.win.sill : Infinity,
          below: B.y0 + t.low.sill + t.low.h,
        } });
      }
    }
    i = j;
  }
  return out;
}
