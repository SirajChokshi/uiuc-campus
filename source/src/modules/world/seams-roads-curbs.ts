
import { hwAt, isShared, type Arm, type Layout, type Side, type Street } from './layout.ts';
import { inRing, lerp } from './util.ts';

const NONE: Side = { curb: false, verge: 0, walk: 0 };
const BEHIND = 0.6, DEEP = 0.2;
const STEP = 0.5;
const LEAST = 1.5, STUB = 3;

const pr = { s: 0, d: 0, off: 0 };
const isDrive = (st: Street) => st.e.cls === 'drive' && st.e.rank <= 1 && !st.e.hidden && !st.prof && !st.e.bridge;
const bare = (s: Side) => s.curb && !s.walk && !s.verge;
const paved = (o: Street) => o.e.cls === 'drive' && !o.prof && !o.e.bridge && !o.ramp;

function other(lay: Layout, own: Street, also: Street | undefined, x: number, z: number) {
  const cs = lay.cover.at(x, z);
  for (let i = 0; i < cs.length; i++) {
    const o = cs[i].st, e = o.e;
    if (o === own || o === also || !paved(o)) continue;
    if (!also && (own.end[0].next?.st === o || own.end[1].next?.st === o)) continue;
    const p = e.line.probe(cs[i].k, x, z, pr);
    if (p.d > e.hw + 1 || p.s <= o.end[0].trim || p.s >= e.line.len - o.end[1].trim) continue;
    if (p.d < hwAt(o, p.s) - DEEP) return true;
  }
  for (const j of lay.jGrid.at(x, z)) {
    if (j.y !== undefined || (also && j.arms.some((a) => a.st === own || a.st === also))) continue;
    if (inRing(j.ring, x, z)) return true;
  }
  return false;
}

const openAt = (a: Arm, right: boolean) => {
  const st = a.st, t = st.end[a.end].trim;
  return isShared(st, a.end ? st.e.line.len - t : t, (a.end === 0) === right ? 1 : 0);
};

export interface Opened { metres: number; corners: number }

export function openDriveCurbs(lay: Layout): Opened {
  const sum: Opened = { metres: 0, corners: 0 };
  for (const st of lay.streets) {
    if (!isDrive(st) || !(bare(st.side[0]) || bare(st.side[1]))) continue;
    const Ln = st.e.line, lo = st.end[0].trim, hi = Ln.len - st.end[1].trim;
    if (hi - lo < 1) continue;
    for (const si of [0, 1]) {
      if (!bare(st.side[si])) continue;
      const d = si ? 1 : -1;
      const hit = (s: number) => {
        const q = Math.min(hi - 0.05, Math.max(lo + 0.05, s)), [x, z] = Ln.pt(q, d * (hwAt(st, q) + BEHIND));
        return other(lay, st, undefined, x, z);
      };
      const n = Math.ceil((hi - lo) / STEP), runs: [number, number][] = [];
      let prev = hit(lo), from = lo, ps = lo;
      for (let i = 1; i <= n; i++) {
        const s = lerp(lo, hi, i / n), cur = hit(s);
        if (cur !== prev) {
          let a = ps, b = s;
          for (let k = 0; k < 3; k++) { const m = (a + b) / 2; if (hit(m) === prev) a = m; else b = m; }
          if (cur) from = (a + b) / 2; else runs.push([from, (a + b) / 2]);
          prev = cur;
        }
        ps = s;
      }
      if (prev) runs.push([from, hi]);
      const kept: [number, number][] = [];
      for (const r of runs) {
        const last = kept[kept.length - 1];
        if (last && r[0] - last[1] < STUB) last[1] = r[1]; else kept.push(r);
      }
      for (const [a, b] of kept) {
        if (b - a < LEAST) continue;
        if (isShared(st, a + 0.1, si) && isShared(st, (a + b) / 2, si) && isShared(st, b - 0.1, si)) continue;
        const s0 = a - lo < STUB ? lo - 0.1 : a, s1 = hi - b < STUB ? hi + 0.1 : b;
        (st.shared ??= [[], []])[si].push([s0, s1]);
        sum.metres += b - a;
      }
    }
  }
  for (const j of lay.junctions) {
    if (j.y !== undefined) continue;
    for (const c of j.corners) {
      if (c.line.len < 0.05 || !(c.sa.curb || c.sb.curb) || c.sa.walk || c.sb.walk || c.sa.verge || c.sb.verge) continue;
      if (!isDrive(c.a.st) || !isDrive(c.b.st)) continue;
      const n = Math.max(3, Math.ceil(c.line.len / STEP));
      let over = 0;
      for (let i = 0; i < n; i++) {
        const [x, z] = c.line.pt(((i + 0.5) / n) * c.line.len, -BEHIND);
        if (other(lay, c.a.st, c.b.st, x, z)) over++;
      }
      const a = !c.sa.curb || openAt(c.a, true), b = !c.sb.curb || openAt(c.b, false);
      if (over * 2 > n || (a && b)) { c.sa = c.sb = NONE; sum.corners++; }
    }
  }
  return sum;
}
