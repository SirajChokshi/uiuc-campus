import type { XZ } from '../../../../core/data.ts';
import { raised } from '../../infra/bridges/furnish.ts';
import { Frame } from '../../infra/bridges/geo.ts';
import { Below, type Bridge, type EndPlan, type Wing } from '../../infra/bridges/survey.ts';
import type { InfraPlan } from '../../infra/plan.ts';
import type { Street } from '../../layout.ts';
import { clamp, dist, lerp, segDist } from '../../util.ts';

const ROOT = 0.5;
const STEEPEST = 0.8;
const LEAST = 2.5;
const GAP = 0.15;
const TRUNK = 1.2;

export const swept = new WeakSet<Wing>();

export function sweepWings(p: InfraPlan, b: Bridge) {
  if (b.cls !== 'rail' || b.ramp || b.wings.length === 4) return;
  const M = p.M, L = M.L, own = new Set<Street>([b.st, ...b.mates.map((m) => m.st)]);
  for (const st of [...own]) for (const n of [st.e.a, st.e.b]) for (const q of n.edges) if (!q.bridge) own.add(L.streets[q.i]);
  const below = new Below(M, own, b.deck(b.len / 2));
  const hit = (q: XZ) => below.hit(q[0], q[1], 0.2, 0) > 0 || M.F.inBuilding(q[0], q[1], 0.3);
  let trees: XZ[] | undefined;
  for (const en of b.ends) {
    if (!raised(b, en) || en.rise < 2) continue;
    for (const d of [-1, 1]) {
      if (b.wings.some((w) => w.end === en && w.d === d)) continue;
      const si = d > 0 ? 1 : 0, g = en.k ? -1 : 1, e0 = b.sides[si].out + 0.35;
      const { shift, toe, len } = fillBeside(p, b, en, d);
      const full = toe + 0.3 - e0;
      if (full < LEAST) continue;
      const at = (u: number, back: number) => b.A.xz(en.s - g * back, d * (e0 + u));
      const need: [number, number][] = [];
      for (let u = 0; u <= full + 1e-6; u += 0.25) {
        let back = 0;
        while (back <= ROOT + STEEPEST * u && (hit(at(u, back - GAP)) || hit(at(u, back + 0.5)))) back += 0.1;
        if (back > ROOT + STEEPEST * u) break;
        need.push([u, back]);
      }
      if (!need.length) continue;
      const reach = need[need.length - 1][0];
      if (reach < LEAST) continue;
      let root = 0, slope = Infinity;
      for (let r = need[0][1]; r <= ROOT + 1e-6; r += 0.1) {
        const k = Math.max(0, ...need.filter(([u]) => u > 0).map(([u, back]) => (back - r) / u));
        if (k < slope - 0.05) { root = r; slope = k; }
        if (k <= 0.35) break;
      }
      if (slope > STEEPEST || root + slope * reach > Math.min(5, len / 2)) continue;
      const a = at(-0.05, root), c = at(reach, root + slope * reach), top = b.deck(en.s);
      if (!trees) { const [mx, mz] = b.A.xz(b.len / 2), R = b.len / 2 + 30; trees = M.input.props.filter((t) => t?.at && t.kind === 'tree' && Math.abs(t.at[0] - mx) < R && Math.abs(t.at[1] - mz) < R).map((t) => t.at); }
      if (trees.some((t) => segDist(t[0], t[1], a, c) < TRUNK)) continue;
      const g0 = M.t.at(a[0], a[1]), g1 = M.t.at(c[0], c[1]);
      const fillTop = lerp(top + 0.05, g1 - 0.3, clamp((e0 + reach - shift - 2) / Math.max(0.1, toe - shift - 2), 0, 1));
      const top1 = reach < full - 0.25 ? g1 + 1 : Math.max(g1 + 0.55, fillTop + 0.15);
      const fr = Frame.between(a, c), into = b.A.at(en.s), face = -fr.az * into[2] * g + fr.ax * into[3] * g > 0 ? 1 : -1;
      const w: Wing = { end: en, d, a, b: c, top0: top + 0.1, top1, g0, g1, face };
      swept.add(w); b.wings.push(w);
      b.solids.push({ a: fr.xz(0, -face * 0.2), b: fr.xz(dist(a, c), -face * 0.2), t: 0.4, y0: Math.min(g0, g1) - 0.5, y1: top1 });
    }
  }
}

function fillBeside(p: InfraPlan, b: Bridge, en: EndPlan, d: number) {
  const L = p.M.L;
  let shift = 0, toe = en.toe[d > 0 ? 1 : 0], len = en.fill!.e.line.len;
  const m = [...b.mates].sort((u, v) => (v.o - u.o) * d)[0];
  if (m && m.o * d > 0) {
    const me = m.st.e, node = (me.line.at(0)[2] * b.A.at(0)[2] + me.line.at(0)[3] * b.A.at(0)[3] > 0) === (en.k === 1) ? me.b : me.a;
    const q = node.edges.map((x) => L.streets[x.i]).find((x) => !x.e.bridge && x.prof);
    if (q) {
      shift = m.o * d; len = q.e.line.len;
      const fs = q.e.a === node ? 0 : q.e.line.len, fd = ((q.e.a === node) === (en.k === 1) ? 1 : -1) * d;
      toe = shift + Math.max(...[0, 2, 4].map((a) => L.toe(q, clamp(fs ? fs - a : a, 0, q.e.line.len), fd)));
    }
  }
  return { shift, toe, len };
}
