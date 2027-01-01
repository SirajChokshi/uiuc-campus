
import { hwAt, isShared, type Arm, type Layout, type Side, type Street } from '../../layout.ts';

const NONE: Side = { curb: false, verge: 0, walk: 0 };
const BEHIND = 1;
const LEAST = 1.5, STUB = 2.5;

const opened = new WeakMap<Layout, { metres: number; corners: number }>();
export const openedCurbs = (lay: Layout) => opened.get(lay) ?? { metres: 0, corners: 0 };

const isDrive = (st: Street) => st.e.cls === 'drive' && st.e.kind === 'service' && !st.e.hidden && !st.prof;
const bare = (s: Side) => !s.walk && !s.verge;

function lotAt(lay: Layout, x: number, z: number) {
  const q = lay.zones.has(x, z, 'parking');
  if (!q?.hard) return false;
  const top = lay.zones.at(x, z);
  return top === q || (!!top && top.hard && (top.s.key === 'asphalt' || top.s.key === 'concrete'));
}

export function openLotCurbs(lay: Layout) {
  const sum = { metres: 0, corners: 0 };
  for (const st of lay.streets) {
    if (!isDrive(st)) continue;
    const e = st.e, lo = st.end[0].trim, hi = e.line.len - st.end[1].trim;
    if (hi - lo < 0.2) continue;
    for (const si of [0, 1]) {
      const sd = st.side[si];
      if (!sd.curb || !bare(sd)) continue;
      const d = si ? 1 : -1;
      const hit = (s: number) => {
        const q = Math.min(hi - 0.05, Math.max(lo + 0.05, s)), [x, z] = e.line.pt(q, d * (hwAt(st, q) + BEHIND));
        return lotAt(lay, x, z);
      };
      const n = Math.max(1, Math.ceil(hi - lo)), runs: [number, number][] = [];
      let prev = hit(lo), from = lo, ps = lo;
      for (let i = 1; i <= n; i++) {
        const s = lo + ((hi - lo) * i) / n, cur = hit(s);
        if (cur !== prev) {
          let a = ps, b = s;
          for (let k = 0; k < 4; k++) { const m = (a + b) / 2; if (hit(m) === prev) a = m; else b = m; }
          if (cur) from = (a + b) / 2; else runs.push([from, (a + b) / 2]);
          prev = cur;
        }
        ps = s;
      }
      if (prev) runs.push([from, hi]);
      const kept: [number, number][] = [];
      for (const r of runs) {
        if (r[1] - r[0] < LEAST && hi - lo >= LEAST) continue;
        const last = kept[kept.length - 1];
        if (last && r[0] - last[1] < STUB) last[1] = r[1]; else kept.push(r);
      }
      for (const [a, b] of kept) {
        sum.metres += b - a;
        (st.shared ??= [[], []])[si].push([a - lo < STUB ? lo - 0.1 : a, hi - b < STUB ? hi + 0.1 : b]);
      }
    }
  }
  const openAt = (a: Arm, right: boolean) => {
    const st = a.st, si = (a.end === 0) === right ? 1 : 0, t = st.end[a.end].trim;
    return isShared(st, a.end ? st.e.line.len - t : t, si);
  };
  for (const j of lay.junctions) {
    if (j.y !== undefined) continue;
    for (const c of j.corners) {
      if ((!c.sa.curb && !c.sb.curb) || !bare(c.sa) || !bare(c.sb) || c.line.len < 0.05) continue;
      const da = isDrive(c.a.st), db = isDrive(c.b.st);
      if (!da && !db) continue;
      let hits = 0;
      for (const f of [0.2, 0.5, 0.8]) {
        const [x, z] = c.line.pt(c.line.len * f, -BEHIND);
        if (lotAt(lay, x, z)) hits++;
      }
      const loose = (!c.sa.curb || (da && openAt(c.a, true))) && (!c.sb.curb || (db && openAt(c.b, false)));
      if (hits >= 2 || loose) { c.sa = c.sb = NONE; sum.corners++; }
    }
  }
  opened.set(lay, sum);
}
