import type { XZ } from '../../../../core/data.ts';
import { isDrivable } from '../../../../core/geo.ts';
import { curbSites } from '../../../world/sites-biz-curbs.ts';
import type { Kit, P2, V3 } from '../../kit.ts';
import type { Site } from '../../site.ts';
import { drum } from './pieces.ts';
import type { Planner } from './place.ts';
import { MIXED } from './plants.ts';
import { IRON, LIMESTONE, post, slab } from './shape.ts';

const FENCE = 1, BACK = 0.55, POT = 0.45;

function card(k: Kit, u0: number, y0: number, u1: number, y1: number) {
  const q: V3[] = [[u0, y0, 0], [u1, y0, 0], [u1, y1, 0], [u0, y1, 0]];
  k.face(IRON, q, { toward: [0, 0, 1] });
  k.face(IRON, q, { toward: [0, 0, -1] });
}
function picket(k: Kit, u: number, y0: number, y1: number, r: number) {
  const c = [0, 1, 2].map((i): P2 => [u + r * Math.cos(i * 2.094 + 0.5), r * Math.sin(i * 2.094 + 0.5)]);
  c.forEach(([x, z], i) => { const [a, b] = c[(i + 1) % 3]; k.face(IRON, [[x, y0, z], [a, y0, b], [a, y1, b], [x, y1, z]], { toward: [(x + a) / 2 - u, 0, (z + b) / 2] }); });
}

function pickets(k: Kit, len: number, rise: number) {
  const spans = Math.max(1, Math.round(len / 1.8)), sp = len / spans, G = (u: number) => (rise * (u + len / 2)) / len;
  for (let i = 0; i <= spans; i++) {
    const u = -len / 2 + i * sp, g = G(u);
    if (k.near) post(k, IRON, u, 0, g - 0.3, g + FENCE + 0.03, 0.06, true); else card(k, u - 0.04, g - 0.3, u + 0.04, g + FENCE + 0.03);
    if (i === spans) break;
    const y = G(u + sp / 2), n = Math.round(sp / (k.near ? 0.13 : 0.6));
    if (k.near) for (const [v, t] of [[FENCE - 0.04, 0.04], [FENCE - 0.2, 0.025], [0.1, 0.035]]) slab(k, IRON, u + sp / 2, y + v, 0, sp, t, 0.035, 'blr');
    else for (const v of [FENCE - 0.06, 0.1]) card(k, u, y + v, u + sp, y + v + 0.06);
    for (let j = 1; j < n; j++) {
      const m = u + (sp * j) / n;
      if (k.near) picket(k, m, y + 0.12, y + FENCE - 0.02, 0.013); else card(k, m - 0.03, y + 0.12, m + 0.03, y + FENCE - 0.04);
    }
  }
}

function behindCurb(s: Site, x: number, side: number, back: number): XZ | null {
  const hit = s.road(x, -310, 12, (r) => r.name === 'East Green Street' && isDrivable(r));
  if (!hit) return null;
  const dir = hit.dx >= 0 ? 1 : -1, nx = -hit.dz * dir * side, nz = hit.dx * dir * side;
  const at = (d: number): XZ => [hit.x + nx * d, hit.z + nz * d];
  const c = s.curb(hit.x, hit.z, nx, nz, hit.road);
  return at(Math.max(c, (hit.road.width || 10) / 2) + back);
}

export function bizCurb(p: Planner) {
  const s = p.s, cleared = s.services.heroes?.clearance;
  const why = (x: number, z: number, r: number): string | null => {
    if (cleared?.clears('props', x, z)) return 'cleared';
    for (const t of s.trees(x, z, 3)) if (Math.abs(t.x - x) < r + Math.max(0.9, t.trunk + 0.6) && Math.abs(t.z - z) < r + 1.3) return 'tree';
    for (const q of s.props(x, z, 6, /rack|bench/)) {
      const dx = x - q.x, dz = z - q.z, c = Math.cos(q.yaw), n = Math.sin(q.yaw);
      if (Math.abs(dx * c - dz * n) < r + (q.kind === 'bench' ? 1.2 : 2.2) && Math.abs(dx * n + dz * c) < r + 1.1) return `prop ${q.kind}`;
    }
    const hit = s.blocked(x, z, r, 'solid', { road: 0, door: 0.8, approach: 1.5, prop: 0.15 });
    return hit;
  };
  for (const { building, side, rails = [], pots = [] } of curbSites(s.ctx.data)) {
    if (!s.building(building)) continue;
    for (const [w, e] of rails) {
      const A = behindCurb(s, w, side, BACK), B = behindCurb(s, e, side, BACK);
      if (!A || !B || !s.inside(...A)) continue;
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.ceil(len / 0.25), yaw = -Math.atan2(B[1] - A[1], B[0] - A[0]);
      const P = (i: number): XZ => [A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n];
      let from = 0, made = 0, first: string | null = null;
      for (let i = 0; i <= n + 1; i++) {
        const hit = i <= n ? why(...P(i), 0.1) : 'end';
        if (!hit) continue;
        if (hit !== 'end') first ??= hit;
        const a = P(from), b = P(i - 1), l = ((i - 1 - from) * len) / n;
        from = i + 1;
        if (l < 1.2) continue;
        const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, ya = s.ground(...a), yb = s.ground(...b);
        if (p.free('curb-rail', x, z, yaw, (k) => pickets(k, l, yb - ya), { y: ya, r: 0.2, collide: { y: -0.3, w: l, d: 0.12, h: FENCE + 0.3 + Math.max(0, yb - ya) } })) made++;
      }
      if (!made && first) s.refused.push({ kind: 'curb-rail', x: A[0], z: A[1], why: first });
    }
    if (!p.low) for (const at of pots) {
      let no: string | null = null, done = false;
      for (const o of [0, 0.5, -0.5, 1, -1]) {
        const q = behindCurb(s, at + o, side, POT + 0.6);
        if (!q || !s.inside(...q)) break;
        no = why(...q, POT);
        if (no) continue;
        done = !!p.free('curb-pot', ...q, o + at, (k) => drum(k, POT, 0.62, MIXED, LIMESTONE), { r: POT, collide: { y: -0.2, w: POT * 2, h: 0.82, round: true } });
        if (done) break;
        no = s.refused.pop()?.why ?? 'blocked';
      }
      if (!done && no) s.refused.push({ kind: 'curb-pot', x: at, z: -310 + side * 6, why: no });
    }
  }
}
