export type Vec = [number, number, number];
export interface Pane { c: Vec; n: Vec; u: Vec; v: Vec; w: number; h: number; area: number }

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

interface Group { n: Vec; u: Vec; v: Vec; d: number; parts: { u0: number; u1: number; v0: number; v1: number; area: number }[] }

export function findPanes(pos: ArrayLike<number>, idx: ArrayLike<number> | null, o: { min?: number; gap?: number; both?: boolean } = {}): Pane[] {
  const min = o.min ?? 0.05, gap = o.gap ?? 0.02, groups = new Map<string, Group>(), n = idx ? idx.length : pos.length / 3;
  const P = (i: number): Vec => { const k = (idx ? idx[i] : i) * 3; return [pos[k], pos[k + 1], pos[k + 2]]; };
  for (let t = 0; t + 2 < n; t += 3) {
    const a = P(t), b = P(t + 1), c = P(t + 2);
    const raw = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), area = Math.hypot(...raw) / 2;
    if (area < 1e-5) continue;
    let N = unit(raw);
    if (Math.abs(N[1]) > 0.98) N = [0, Math.sign(N[1]), 0]; else if (Math.abs(N[1]) < 0.1) N = unit([N[0], 0, N[2]]); else continue;
    if (o.both && (N[1] < 0 || N[0] < -1e-3 || (Math.abs(N[0]) <= 1e-3 && N[2] < 0))) N = [-N[0], -N[1], -N[2]];
    const d = dot(N, a), slab = o.both ? 0.08 : 0.01;
    const key = `${Math.round(Math.atan2(N[2], N[0]) * 30)},${N[1]},${Math.round(d / slab)}`;
    let g = groups.get(key);
    if (!g) {
      const u: Vec = N[1] ? [1, 0, 0] : unit(cross([0, 1, 0], N));
      groups.set(key, (g = { n: N, u, v: cross(N, u), d, parts: [] }));
    }
    const us = [dot(g.u, a), dot(g.u, b), dot(g.u, c)], vs = [dot(g.v, a), dot(g.v, b), dot(g.v, c)];
    g.parts.push({ u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs), area });
  }
  const out: Pane[] = [];
  for (const g of groups.values()) {
    const merged: Group['parts'] = [];
    for (const p of g.parts.sort((a, b) => a.u0 - b.u0)) {
      let q = p;
      for (let i = merged.length - 1; i >= 0; i--) {
        const m = merged[i];
        if (m.u1 < q.u0 - gap || m.u0 > q.u1 + gap || m.v1 < q.v0 - gap || m.v0 > q.v1 + gap) continue;
        q = { u0: Math.min(m.u0, q.u0), u1: Math.max(m.u1, q.u1), v0: Math.min(m.v0, q.v0), v1: Math.max(m.v1, q.v1), area: m.area + q.area };
        merged.splice(i, 1); i = merged.length;
      }
      merged.push(q);
    }
    for (const m of merged) {
      const w = m.u1 - m.u0, h = m.v1 - m.v0;
      if (m.area < min || Math.min(w, h) < 0.12) continue;
      const mu = (m.u0 + m.u1) / 2, mv = (m.v0 + m.v1) / 2;
      out.push({ c: [0, 1, 2].map((i) => g.n[i] * g.d + g.u[i] * mu + g.v[i] * mv) as Vec, n: g.n, u: g.u, v: g.v, w, h, area: Math.min(m.area, w * h) });
    }
  }
  return out;
}

export function frontFaces(panes: Pane[], clear: (p: Vec) => boolean): Pane[] {
  const ahead = (q: Pane, t: number): Vec => [q.c[0] + q.n[0] * t, q.c[1] + q.n[1] * t, q.c[2] + q.n[2] * t];
  const depth = (q: Pane) => [0.05, 0.1, 0.15, 0.25, 0.4].filter((t) => clear(ahead(q, t))).length;
  return panes.filter((q) => !panes.some((o) => o !== q && dot(o.n, q.n) < -0.99 && Math.hypot(o.c[0] - q.c[0], o.c[1] - q.c[1], o.c[2] - q.c[2]) < 0.1 && depth(o) > depth(q)));
}

export function leafInWay(yaw: number, len: number, cx: number, cz: number, px: number, pz: number, slack = 0.3) {
  const ux = Math.cos(yaw), uz = -Math.sin(yaw);
  const a = (cx * ux + cz * uz), b = (cx * uz - cz * ux);
  if (Math.hypot(a - Math.min(len, Math.max(0, a)), b) < slack) return true;
  const c = px * ux + pz * uz, d = px * uz - pz * ux;
  if (b * d >= 0) return false;
  const s = a + ((c - a) * b) / (b - d);
  return s > 0 && s < len;
}
