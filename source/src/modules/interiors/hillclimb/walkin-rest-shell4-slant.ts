
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Dressing } from '../climb/sidegrade-draw.ts';
import { RISER, TREAD, cutOf } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { stairRect, type Stair } from '../furnish.ts';
import { inPoly, inset, overlaps, rectOf, type Rect } from '../geom.ts';
import { rgb, shade, type Buf, type Mat, type Mesher } from '../mesher.ts';
import type { Exit, Plan } from '../plan.ts';

type V = [number, number, number];
type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;

export type Aslant = Well & { half: number; own: { draw(D: Dressing): void; solid(put: Solid, deep: number): void } };

const LANDINGS = [1.3, 0.8, 0.6], RUN = 0.3;
const BEYOND = 0.6, STRIP = 0.1;

function clip(q: XZ[], f: (p: XZ) => number): XZ[] {
  const out: XZ[] = [];
  q.forEach((a, i) => {
    const b = q[(i + 1) % q.length], da = f(a), db = f(b);
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}

export function aslantWell(plan: Plan, exit: Exit, drop: number, width: number, stairs: readonly Stair[], others: readonly Well[]): Aslant | null {
  const cut = cutOf(exit), door = exit.door, room = plan.rooms[door.a];
  if (!cut || !room || drop <= 0 || drop > GUARDED) return null;
  const [ax, az] = door.at, [nx, nz] = door.n, tx = nz, tz = -nx;
  const P = (r: number, s: number): XZ => [ax + nx * r + tx * s, az + nz * r + tz * s];
  const along = (p: XZ) => (p[0] - ax) * nx + (p[1] - az) * nz, across = (p: XZ) => (p[0] - ax) * tx + (p[1] - az) * tz;
  const quad = (r0: number, r1: number, s0: number, s1: number): XZ[] => [P(r0, s0), P(r1, s0), P(r1, s1), P(r0, s1)];
  const n = Math.max(1, Math.ceil(drop / RISER - 1e-6)), rise = drop / n, tread = n > 1 ? RUN : TREAD, half = Math.max(width, door.w) / 2 + 0.1;
  const inside = (r: number, s: number) => inPoly(room.poly, ...P(r, s));
  for (const land of LANDINGS) {
    const run = land + (n - 1) * tread, box = rectOf(quad(0, run, -half, half));
    let ok = !stairs.some((q) => overlaps(stairRect(q, 0.2), box)) && !others.some((w) => overlaps(inset(w.box, -0.3), box));
    for (let r = 0.05; ok && r <= run + BEYOND; r += 0.15) for (let s = -half; ok && s <= half + 1e-6; s += half / 4) ok = inside(r, s * 0.98);
    if (ok) ok = !plan.doors.some((q) => q !== door && (q.a === room.i || q.b === room.i) && along(q.at) > -0.2 && along(q.at) < run + 0.3 + q.w / 2 && Math.abs(across(q.at)) < half + q.w / 2);
    if (!ok) continue;

    const steps = Array.from({ length: n }, (_, i) => ({ r0: i ? land + (i - 1) * tread : 0, r1: land + i * tread, y: -drop + i * rise }));
    const treads: Tread[] = [];
    for (const t of steps) {
      const q = quad(t.r0, t.r1, -half, half), r = rectOf(q), k = Math.ceil((r.z1 - r.z0) / STRIP), dz = (r.z1 - r.z0) / k;
      for (let i = 0; i < k; i++) {
        const z = r.z0 + (i + 0.5) * dz, xs = q.flatMap((u, j) => { const v = q[(j + 1) % 4]; return (u[1] > z) !== (v[1] > z) ? [u[0] + ((v[0] - u[0]) * (z - u[1])) / (v[1] - u[1])] : []; });
        if (xs.length === 2 && Math.abs(xs[1] - xs[0]) > 0.02) treads.push({ r: { x0: Math.min(...xs), x1: Math.max(...xs), z0: z - dz / 2, z1: z + dz / 2 }, y: t.y, up: door.n, flat: !t.r0 });
      }
    }
    const yaw = Math.atan2(nx, nz), top = P(run + BEYOND, 0);
    const own: Aslant['own'] = {
      solid(put, deep) {
        const slab = (r0: number, r1: number, s0: number, s1: number, y: number) => { const [x, z] = P((r0 + r1) / 2, (s0 + s1) / 2); put(x, -deep, z, s1 - s0, y + deep, r1 - r0, yaw, GROUP.static, 'interior_floor'); };
        for (const t of steps) slab(t.r0, t.r1, -half, half, t.y);
        const m = Math.hypot(box.x1 - box.x0, box.z1 - box.z0);
        slab(run, run + m, -half - m, half + m, 0);
        slab(-m, 0, -half - m, half + m, 0);
        slab(0, run, half, half + m, 0);
        slab(0, run, -half - m, -half, 0);
      },
      draw(D) {
        const M = D.M, f = D.fin[room.i];
        M.place();
        for (const o of plan.rooms) if (o.poly?.[0]?.length > 2 && overlaps(o.box, box)) refill(M, o.poly, box, D.fin[o.i].floor, D.fin[o.i].fc, !!D.fin[o.i].turned, [(p) => along(p) - run, (p) => -along(p), (p) => across(p) - half, (p) => -half - across(p)]);
        const hard = f.floor !== 'floor_carpet', mat: Mat = hard ? f.floor : 'stone', col = hard ? f.fc : 0xc8c2b6, side = hard ? shade(f.fc, 0.82) : 0xa8a296;
        M.place(ax, 0, az, yaw);
        const wall = (m: Mat, c: number, p: V, e: V, h: number) => M.quad(m, c, p, e, [0, h, 0], undefined, 0.7, 0.95);
        for (const t of steps) {
          M.quad(mat, col, [-half, t.y, t.r1], [2 * half, 0, 0], [0, 0, t.r0 - t.r1], undefined, 0.96);
          wall(mat, side, [half, t.y, t.r1], [-2 * half, 0, 0], rise);
          wall(mat, side, [half, t.y, t.r0], [0, 0, t.r1 - t.r0], -t.y);
          wall(mat, side, [-half, t.y, t.r1], [0, 0, t.r0 - t.r1], -t.y);
          M.box(mat, col, 0, t.y + rise - 0.035, t.r1 + 0.015, 2 * half, 0.037, 0.07);
          M.box('paint', 0x5e5c58, 0, t.y + rise, t.r1 + 0.06, 2 * half - 0.12, 0.004, 0.035, 'b');
        }
        const u = D.under?.(room.i), edge = door.w / 2;
        for (const s of [-1, 1]) if (half - edge > 0.01) wall(u?.mat ?? f.wall, u?.col ?? f.wc, [s < 0 ? -half : edge, -drop, 0], [half - edge, 0, 0], drop);
        const rug = Math.min(1.1, land - 0.35);
        if (rug > 0.4) M.box('fabric', 0x3e3c3a, 0, -drop, 0.12 + rug / 2, door.w - 0.1, 0.012, rug, 'b');
        M.place();
      },
    };
    return { exit, cut, room: room.i, drop, rise, n, tread, width: 2 * half, head: cut.y1 - drop, run, lands: false, treads, legs: [box], rims: [], box, stand: top, face: door.n, top, path: [P(land / 2, 0), top], half: half - 0.3, own };
  }
  return null;
}

function refill(M: Mesher, poly: XZ[][], box: Rect, mat: Mat, col: number, turned: boolean, sides: ((p: XZ) => number)[]) {
  const rings = poly.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), tris = THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1)), pts = rings.flat();
  const b: Buf = M.buf(mat), c = rgb(col);
  const vert = ([x, z]: XZ) => M.vert(b, x, 0, z, 0, 1, 0, turned ? (x + z) * 0.7071 : x, turned ? (x - z) * 0.7071 : -z, c);
  for (const t of tris) {
    let q: XZ[] = t.map((i) => [pts[i].x, pts[i].y]);
    if (!overlaps(rectOf(q), box)) continue;
    for (const f of [(p: XZ) => p[0] - box.x0, (p: XZ) => box.x1 - p[0], (p: XZ) => p[1] - box.z0, (p: XZ) => box.z1 - p[1]]) q = clip(q, f);
    for (const f of sides) {
      if (q.length < 3) break;
      const o = clip(q, f);
      if (o.length > 2) {
        const i = b.n, up = (o[1][0] - o[0][0]) * (o[2][1] - o[0][1]) - (o[1][1] - o[0][1]) * (o[2][0] - o[0][0]) < 0;
        o.forEach(vert);
        for (let j = 1; j + 1 < o.length; j++) if (up) b.idx.push(i, i + j, i + j + 1); else b.idx.push(i, i + j + 1, i + j);
      }
      q = clip(q, (p) => -f(p));
    }
  }
}
