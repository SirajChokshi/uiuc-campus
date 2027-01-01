import type { XZ } from '../../../core/data.ts';
import { outside, union } from '../carve.ts';
import { SURF, pt2, type P3 } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Model, type Wall } from '../model.ts';
import { obbLocal } from '../poly.ts';
import { wedges, type RoofPlan } from '../roof.ts';

type Span = [number, number];

function prismOf(R: RoofPlan) {
  if (R.shape !== 'gabled' || R.lopsided || R.skirt || R.withGable || R.flat.length || R.ridges.length !== 1 || (R.variant && R.variant !== 'gambrel')) return undefined;
  const { hw } = R.box, H = R.top - R.eave, knee = hw * 0.6, gambrel = R.variant === 'gambrel';
  if (H < 0.3 || hw < 1) return undefined;
  const rise = (b: number) => {
    const d = Math.abs(b);
    if (!gambrel) return H * Math.max(0, 1 - d / hw);
    return d > knee ? ((hw - d) / (hw - knee)) * 0.65 * H : (0.65 + 0.35 * (1 - d / knee)) * H;
  };
  const B = (p: XZ) => obbLocal(R.box, p)[1];
  if (!R.faces.every((f) => f.every((p) => Math.abs(p[1] - R.eave - rise(B([p[0], p[2]]))) < 0.01))) return undefined;
  const fall = gambrel ? (0.65 * H) / (hw - knee) : H / hw;
  const beyond = (b: number) => (Math.abs(b) <= hw ? rise(b) : -Math.min(0.3, (Math.abs(b) - hw) * fall));
  return { B, beyond, cuts: gambrel ? [-knee, 0, knee] : [0] };
}

export function prismEaves(m: Model, detail: Detail[], others: Model[]) {
  detail.forEach((d, qi) => {
    const R = d.roof, q = m.masses[qi], st = d.style;
    if (R.eaves.length || !R.faces.length || st.arch === 'canopy' || st.arch === 'greenhouse' || st.roof.s === SURF.glass || q.poly.length > 1) return;
    if (st.feat.has('crenellation') || st.feat.has('balustrade')) return;
    const depth = Math.min(st.overhang, 1);
    if (!Number.isFinite(q.roofIn.overhang) || depth < 0.1) return;
    const P = prismOf(R);
    if (!P) return;
    const H = (p: XZ) => R.eave + P.beyond(P.B(p));
    const near = (o: Mass) => o.box.maxX > q.box.minX - depth - 1 && o.box.minX < q.box.maxX + depth + 1 && o.box.maxZ > q.box.minZ - depth - 1 && o.box.minZ < q.box.maxZ + depth + 1;
    const beside: { o: Mass; top: (x: number, z: number) => number }[] = [];
    m.masses.forEach((o, j) => { if (j !== qi && near(o)) beside.push({ o, top: (x, z) => Math.max(o.y1 + (detail[j].roof.shape === 'flat' ? detail[j].style.parapet : 0), detail[j].roof.heightAt(x, z)) }); });
    for (const n of others) for (const o of n.masses) if (near(o)) beside.push({ o, top: () => o.y1 });
    const spans = (w: Wall): Span[] => {
      const e = w.e, f = w.fit, n = Math.max(1, Math.ceil(e.len / 0.5)), free: Span[] = [];
      for (let i = 0; i < n; i++) {
        const a = (e.len * i) / n, b = (e.len * (i + 1)) / n, s = (a + b) / 2, y = H(pt2(e, s));
        const r = w.runs.find((r) => s >= r.s0 && s <= r.s1);
        if (r && r.hide > y - 0.5) continue;
        if (beside.some(({ o, top }) => o.y0 < y && [0.3, 1].some((k) => { const [x, z] = pt2(e, s, depth * k); return inMass(o, x, z) && top(x, z) > y - 0.5; }))) continue;
        free.push([a, b]);
      }
      const cut = union(f ? [...f.crossings, ...f.crests.filter((g) => g.back > 0).map((g): Span => [g.s0, g.s1]), ...f.dormers.filter((g) => g.kind === 'wall').map((g): Span => [g.s0, g.s1])] : []);
      return union(free).flatMap(([a, b]) => outside(a, b, cut)).filter(([a, b]) => b - a > 0.3 || b - a > e.len - 0.01);
    };
    const ws = d.walls.filter((w) => !w.ring), mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const at = (p: XZ): P3 => [p[0], H(p), p[1]];
    R.eaves = wedges(ws.map((w) => w.e), depth, ws.map(spans)).flatMap(({ q: [a, b, c, o], e }) => {
      const b0 = P.B(a), b1 = P.B(b), ts = [0, 1];
      if (Math.abs(b1 - b0) > 1e-3) for (const k of P.cuts) { const t = (k - b0) / (b1 - b0); if (t > 0.01 && t < 0.99) ts.push(t); }
      ts.sort((u, v) => u - v);
      const rake = Math.abs(e.tx * R.box.ux + e.tz * R.box.uz) < 0.7;
      return ts.slice(1).map((t1, i) => ({ q: [at(mix(a, b, ts[i])), at(mix(a, b, t1)), at(mix(o, c, t1)), at(mix(o, c, ts[i]))], rake }));
    });
  });
}
