import type { XZ } from '../../../core/data.ts';
import type { Dressing } from '../climb/sidegrade-draw.ts';
import type { Well } from '../climb/sidegrade-well.ts';
import { deckOf } from '../fix/garages-deck.ts';
import { itemRect } from '../furnish.ts';
import { inPoly, inset, overlaps, rCenter, rd, rw, type Rect } from '../geom.ts';
import { rgb, type Mat, type Mesher } from '../mesher.ts';
import type { Plan } from '../plan.ts';

type V = [number, number, number];
type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;
export type Owned = Well & { whole?: boolean; joins?: { pad: Rect; foot: XZ; steps: { r: Rect }[] }[]; own: { draw(D: Dressing, usual: () => void): void; solid?(put: Solid, deep: number): void } };

export const CONCRETE = 0xa4a29c, SIDE = 0x8e8c86, YELLOW = 0xc8a028, STEEL = 0x6a6c70;

export function face(M: Mesher, m: Mat, col: number, q: V[], n: V, k = 1) {
  const [a, b, , d] = q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  let N: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...N);
  if (l < 1e-9) return;
  N = [N[0] / l, N[1] / l, N[2] / l];
  const flip = N[0] * n[0] + N[1] * n[1] + N[2] * n[2] < 0;
  if (flip) N = [-N[0], -N[1], -N[2]];
  const B = M.buf(m), c = rgb(col), flat = Math.abs(N[1]) > 0.7, i = B.n;
  for (const p of q) M.vert(B, p[0], p[1], p[2], N[0], N[1], N[2], flat ? p[0] : Math.abs(N[0]) > Math.abs(N[2]) ? p[2] : p[0], flat ? -p[2] : p[1], c, k);
  if (flip) B.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
export const lid = (M: Mesher, m: Mat, col: number, r: Rect, y: number) => face(M, m, col, [[r.x0, y, r.z0], [r.x1, y, r.z0], [r.x1, y, r.z1], [r.x0, y, r.z1]], [0, 1, 0]);
export const upright = (M: Mesher, m: Mat, col: number, a: XZ, b: XZ, n: XZ, lo0: number, lo1: number, hi0: number, hi1: number, k = 0.9) => {
  if (hi0 - lo0 > 1e-3 || hi1 - lo1 > 1e-3) face(M, m, col, [[a[0], lo0, a[1]], [b[0], lo1, b[1]], [b[0], hi1, b[1]], [a[0], hi0, a[1]]], [n[0], 0, n[1]], k);
};

export function slabs(poly: XZ[][]): Rect[] {
  const cuts = (ax: number) => [...new Set(poly.flatMap((r) => r.map((p) => p[ax])))].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1e-4);
  const xs = cuts(0), zs = cuts(1), done: Rect[] = [];
  let open: Rect[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i], x1 = xs[i + 1], now: Rect[] = [];
    let j = 0;
    while (j + 1 < zs.length) {
      const on = (k: number) => inPoly(poly, (x0 + x1) / 2, (zs[k] + zs[k + 1]) / 2);
      if (!on(j)) { j++; continue; }
      const from = j;
      while (j + 1 < zs.length && on(j)) j++;
      const z0 = zs[from], z1 = zs[j], k = open.findIndex((o) => o.z0 === z0 && o.z1 === z1);
      if (k >= 0) { const o = open.splice(k, 1)[0]; o.x1 = x1; now.push(o); } else now.push({ x0, z0, x1, z1 });
    }
    done.push(...open);
    open = now;
  }
  return done.concat(open);
}

export function clearStalls(plan: Plan, room: number, taken: Rect[]) {
  const d = deckOf(plan, room);
  const hit = (r: Rect) => taken.some((t) => overlaps(t, inset(r, 0.05)));
  if (d) d.stalls = d.stalls.filter((s) => {
    const w = s.n[0] ? s.d : s.w, l = s.n[0] ? s.w : s.d;
    return !hit({ x0: s.x - w / 2, z0: s.z - l / 2, x1: s.x + w / 2, z1: s.z + l / 2 });
  });
  const gone = plan.items.filter((it) => it.room === room && it.y < 1.9 && !/pillar|column/.test(it.kind) && hit(itemRect(it)));
  if (!gone.length) return;
  plan.items = plan.items.filter((it) => !gone.includes(it));
  const freed = gone.filter((it) => it.solid).map((it) => inset(itemRect(it), -0.3 - plan.grid.cell));
  for (const r of freed) plan.grid.forRect(r, (k) => { if (plan.block[k] === 2) plan.block[k] = 0; });
  for (const it of plan.items) if (it.solid && freed.some((r) => overlaps(r, inset(itemRect(it), -0.3)))) plan.grid.forRect(inset(itemRect(it), -0.3), (k) => { if (!plan.block[k] && plan.cellRoom[k] >= 0 && !plan.lanes.has(k)) plan.block[k] = 2; });
  const now = plan.flood(plan.starts());
  for (let k = 0; k < now.length; k++) if (plan.reach[k] && plan.free(k)) now[k] = 1;
  plan.reach = now;
}

export const block = (M: Mesher, m: Mat, col: number, r: Rect, y0: number, y1: number) => { const [x, z] = rCenter(r); M.box(m, col, x, y0, z, rw(r), y1 - y0, rd(r), 'b'); };
