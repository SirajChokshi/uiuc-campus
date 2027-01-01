
import { CURB_W, hwAt, type Layout, type Street } from '../../layout.ts';

const SLACK = 0.3;
const MOST = 12;
const STEP = 0.25;
const pr = { s: 0, d: 0, off: 0 };

function depth(lay: Layout, x: number, z: number) {
  let best = -Infinity;
  const cs = lay.cover.at(x, z);
  for (let i = 0; i < cs.length; i++) {
    const o = cs[i].st, e = o.e;
    if (e.cls !== 'drive' || e.rank < 2 || o.prof || o.minor) continue;
    const { s, d, off } = e.line.probe(cs[i].k, x, z, pr);
    if (d - Math.abs(off) > 0.05 || s < o.end[0].trim || s > e.line.len - o.end[1].trim) continue;
    best = Math.max(best, hwAt(o, s) - d);
  }
  return best;
}

function curbDepth(lay: Layout, st: Street, s: number, si: number) {
  const g = si ? 1 : -1, hw = hwAt(st, s), a = st.e.line.pt(s, g * hw), b = st.e.line.pt(s, g * (hw + CURB_W));
  return Math.max(depth(lay, a[0], a[1]), depth(lay, b[0], b[1]));
}

export function trimSpurCurbs(lay: Layout) {
  for (const st of lay.streets) {
    const e = st.e;
    if (e.cls !== 'drive' || e.hidden || st.prof || (!st.end[0].spur && !st.end[1].spur)) continue;
    const lo = st.end[0].trim, hi = e.line.len - st.end[1].trim;
    if (hi - lo < 0.2) continue;
    for (const si of [0, 1]) {
      if (!st.side[si].curb) continue;
      for (const k of [0, 1]) {
        if (!st.end[k].spur) continue;
        const S = (q: number) => (k ? hi - q : lo + q), most = Math.min(MOST, hi - lo);
        if (curbDepth(lay, st, S(0), si) <= SLACK) continue;
        let a = 0, b = STEP;
        while (b < most && curbDepth(lay, st, S(b), si) > 0) { a = b; b += STEP; }
        if (b >= most && curbDepth(lay, st, S(most), si) > 0) b = most;
        else { b = Math.min(b, most); for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (curbDepth(lay, st, S(m), si) > 0) a = m; else b = m; } }
        if (hi - lo - b < 1) b = hi - lo + 0.1;
        const runs = (st.shared ??= [[], []])[si];
        runs.push(k ? [S(b), hi + 0.1] : [lo - 0.1, S(b)]);
      }
    }
  }
}

const MOUTH = 10, HELD = 4, DIP = 0.008;

export function mouthStops(st: Street): number[] {
  if (st.minor || st.prof) return [];
  const out: number[] = [], len = st.e.line.len;
  for (const q of [HELD, MOUTH]) {
    if (st.end[0].spur) out.push(st.end[0].trim + q);
    if (st.end[1].spur) out.push(len - st.end[1].trim - q);
  }
  return out;
}

export function mouthLift(st: Street, s: number, lift: number) {
  let d = Infinity;
  if (st.end[0].spur) d = s - st.end[0].trim;
  if (st.end[1].spur) d = Math.min(d, st.e.line.len - st.end[1].trim - s);
  return d >= MOUTH ? lift : lift - DIP * Math.min(1, (MOUTH - d) / (MOUTH - HELD));
}
