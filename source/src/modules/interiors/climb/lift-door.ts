import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { onward } from '../gen/stairs.ts';
import { clamp, segDist } from '../geom.ts';
import { gap } from '../hero-spec.ts';
import { HALF, type PLink, type Plan, type PRoom } from '../plan.ts';
import { linkDoor, setLinkDoor } from '../v2/doors-plan.ts';
import { holdStand } from './clearway-stand.ts';
import { overWell } from './sidegrade-draw.ts';
import { onCoreLanding } from './staircore-plan.ts';
import { onWalk } from './walkstair-plan.ts';

const FACE = 1.8, LEAST = 1.4;
const NEAR = 3;
type Face = { x: number; z: number; n: XZ };
const kept = new WeakSet<PLink>();

export const keepsLiftDoor = (l: PLink) => kept.has(l) && !!linkDoor(l);

function faceNear(P: Plan, r: PRoom, at: XZ, need: number, ok: (k: number) => boolean, others: Face[]) {
  let best: (Face & { k: number; d: number }) | null = null;
  for (const w of r.walls) {
    if (w.len < need || w.gap) continue;
    const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF, n: XZ = [-w.dz * sg, w.dx * sg];
    const t0 = clamp(segDist(at[0], at[1], w.a, w.b).t * w.len, need / 2, w.len - need / 2);
    for (let i = 0; i * 0.2 <= w.len; i++) for (const e of i ? [1, -1] : [1]) {
      const t = t0 + e * i * 0.2;
      if (t < need / 2 - 1e-6 || t > w.len - need / 2 + 1e-6 || w.cuts.some((c) => c.t0 < t + need / 2 + 0.1 && c.t1 > t - need / 2 - 0.1)) continue;
      const x = w.a[0] + w.dx * t + n[0] * off, z = w.a[1] + w.dz * t + n[1] * off, d = Math.hypot(x - at[0], z - at[1]);
      if (best && d >= best.d) continue;
      if (others.some((o) => Math.hypot(o.x - x, o.z - z) < need + 0.4) || overWell(P, [x + n[0] * 0.3, z + n[1] * 0.3], need / 2)) continue;
      if ([-0.6, 0, 0.6].some((s) => P.roomAt(x + n[0] * 0.3 + w.dx * s, z + n[1] * 0.3 + w.dz * s) !== r.i)) continue;
      if ([-0.5, 0, 0.5].some((e) => P.block[P.grid.idx(x + n[0] * 0.55 + w.dx * e, z + n[1] * 0.55 + w.dz * e)] === 2)) continue;
      const k = P.nearest(x + n[0] * 0.8, z + n[1] * 0.8, 0.4, (q) => P.cellRoom[q] === r.i && ok(q));
      if (k < 0) continue;
      best = { x, z, n, k, d };
    }
  }
  return best;
}

export function liftDoors(P: Plan) {
  const lifts = P.links.filter((k) => k.kind === 'elevator' && P.rooms[k.room] && P.rooms[k.room].kind !== 'elevator');
  const faces: Face[] = [];
  const order = lifts.slice().sort((a, b) => +!!linkDoor(b) - +!!linkDoor(a));
  for (const l of order) {
    const had = linkDoor(l);
    if (had && gap([had.x, had.z], l.spot) < NEAR && !faces.some((o) => gap([o.x, o.z], [had.x, had.z]) < FACE)) { faces.push(had); kept.add(l); continue; }
    const r = P.rooms[l.room], ok = (k: number) => {
      if (!P.free(k) || !P.reach[k]) return false;
      const p = P.pt(k);
      return !onCoreLanding(P, p[0], p[1], 0.3) && !onWalk(P, p[0], p[1], 0.5) && !P.links.some((o) => o !== l && gap(o.spot, p) < 1.5);
    };
    const face = faceNear(P, r, l.spot, FACE, ok, faces) ?? faceNear(P, r, l.spot, LEAST, ok, faces)
      ?? faceNear(P, r, l.spot, LEAST, (k) => P.free(k) && !!P.reach[k], faces);
    if (!face) continue;
    faces.push(face);
    l.spot = P.pt(face.k); l.n = face.n;
    setLinkDoor(l, { x: face.x, z: face.z, n: face.n });
    kept.add(l);
    holdStand(l, [l.spot], l.spot, onward(P, l.spot, yawFromDir(l.n[0], l.n[1])));
  }
}
