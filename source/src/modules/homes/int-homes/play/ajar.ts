import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import { gap, open, type Fixture } from './fixture.ts';

export interface Swing { hinge: V3; edge: V3; swing: number; top: number }
export interface Beside { at: V3; yaw: number; from: V3; look: V3 }

const CLEAR = 0.34, BODY = 0.25;
const EDGE = 1.45;

const turn = ([x, z]: XZ, a: number): XZ => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function toSeg(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], u = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - dx * u, p[1] - a[1] - dz * u);
}
const cross = (a: XZ, b: XZ, c: XZ, d: XZ) => {
  const side = (p: XZ, q: XZ, r: XZ) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
};
const bearing = (c: XZ, p: XZ) => Math.atan2(p[1] - c[1], p[0] - c[0]);
const rel = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const apart = (a: number, b: number) => Math.abs(rel(a, b));

export function besideDoors(f: Fixture, leaves: Swing[]): Beside | null {
  const L = leaves.map((l) => {
    const h = f.L(l.hinge), e = f.L(l.edge), len = Math.hypot(e[0] - h[0], e[2] - h[2]);
    return { h: [h[0], h[2]] as XZ, u: [(e[0] - h[0]) / (len || 1), (e[2] - h[2]) / (len || 1)] as XZ, len, swing: l.swing, top: f.L({ ...l.hinge, y: l.top })[1] };
  }).filter((l) => l.len > 0.2).sort((a, b) => b.len - a.len);
  if (!L.length || !f.patch.count) return null;
  const tip = (l: (typeof L)[number], k: number): XZ => { const [x, z] = turn(l.u, l.swing * k); return [l.h[0] + x * l.len, l.h[1] + z * l.len]; };
  const swept = (p: XZ) => Math.min(...L.map((l) => Math.min(...[0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => toSeg(p, l.h, tip(l, k))))));

  const D = L[0], [ux, uz] = D.u, [nx, nz] = turn(D.u, Math.sign(D.swing) * Math.PI / 2);
  const at = (a: number, n: number): XZ => [D.h[0] + ux * a + nx * n, D.h[1] + uz * a + nz * n];
  const end = tip(D, 1), top = Math.max(...L.map((l) => l.top)), low = top < 1.1;
  const mouth = at(D.len / 2, 0.12), inside: XZ = [(D.h[0] + end[0]) / 2 + ux * 0.08, (D.h[1] + end[1]) / 2 + uz * 0.08];
  const marks: XZ[] = [at(0.1, 0.1), at(D.len - 0.05, 0.1), end], shown: XZ = [(mouth[0] + inside[0]) / 2, (mouth[1] + inside[1]) / 2];
  const P = f.patch, within = (p: XZ) => Math.abs(p[0]) < EDGE && Math.abs(p[1]) < EDGE;
  const free = (p: XZ) => {
    const [x, z] = p;
    if (!within(p) || swept(p) < CLEAR || !f.inRoom(x, z) || f.boxes.some((b) => gap(b, x, z) < BODY)) return false;
    for (let i = 0; i < 8; i++) {
      const dx = Math.cos(i * Math.PI / 4), dz = Math.sin(i * Math.PI / 4);
      if (P.top(x + dx * 0.2, z + dz * 0.2, 0.2, 1.8) !== null || P.reach(x, 1.2, z, dx, dz, BODY) < BODY) return false;
    }
    return true;
  };
  const clear = (c: XZ, p: XZ, y: number) => { const d = far(c, p); return P.reach(p[0], y, p[1], (c[0] - p[0]) / d, (c[1] - p[1]) / d, d) >= d - 0.01; };
  const seen = (c: XZ, p: XZ, y: number) => !L.some((l) => cross(c, p, l.h, tip(l, 1))) && clear(c, p, y);

  const cams: { c: XZ; deg: number }[] = [];
  for (const deg of [10, 20, 30, 40, 50, 60]) {
    const r = (deg * Math.PI) / 180, dx = nx * Math.cos(r) + ux * Math.sin(r), dz = nz * Math.cos(r) + uz * Math.sin(r);
    const room = Math.min(2.1, open(f, shown[0], 1.6, shown[1], dx, dz, 2.3) - 0.2);
    for (const d of new Set([room, Math.min(room, 1.6)])) if (d >= 1.25) cams.push({ c: [shown[0] + dx * d, shown[1] + dz * d], deg });
  }

  const found: { b: XZ; c: XZ; score: number }[] = [];
  for (let a = -0.3; a <= 0.95; a += 0.15) for (let n = 0.35; n <= 1.5; n += 0.15) {
    const b = at(D.len + a, n);
    if (!free(b)) continue;
    for (const { c, deg } of cams) {
      const db = far(c, b);
      if (db < 1.2) continue;
      const bb = bearing(c, b), half = Math.atan(0.3 / db);
      const off = Math.min(...[...marks, mouth, inside].map((m) => apart(bb, bearing(c, m)))) - half;
      const span = Math.max(...marks.map((m) => apart(bb, bearing(c, m)))) + half;
      if (off < -0.05 || span > 1.25) continue;
      const score = Math.min(off, 0.12) * 8 - Math.max(0, span - 0.9) * 2 + Math.min(db, 1.8) * 0.5 - Math.abs(deg - 35) * 0.012 - far(b, mouth) * 0.6;
      found.push({ b, c, score });
    }
  }
  found.sort((p, q) => q.score - p.score);
  const y = Math.min(1.0, top - 0.2);
  const pick = found.slice(0, 60).find(({ b, c }) => seen(c, b, 1.4) && seen(c, mouth, y) && clear(c, inside, y));
  if (!pick) return null;
  const { b, c } = pick, dc = far(b, c), dm = far(b, mouth);
  const bb = bearing(c, b), half = Math.atan(0.3 / dc), edges = [-half, half, ...marks.map((m) => rel(bearing(c, m), bb))];
  const to = bb + (Math.min(...edges) + Math.max(...edges)) / 2 - 0.06, d = far(c, shown);
  const aim: XZ = [c[0] + Math.cos(to) * d, c[1] + Math.sin(to) * d];
  const yaw = yawFromDir((c[0] - b[0]) / dc + ((mouth[0] - b[0]) / dm) * 0.6, (c[1] - b[1]) / dc + ((mouth[1] - b[1]) / dm) * 0.6);
  return { at: f.W(b[0], 0, b[1]), yaw: yaw + f.turn, from: f.W(c[0], low ? 1.65 : 1.6, c[1]), look: f.W(aim[0], low ? 0.95 : 1.2, aim[1]) };
}
