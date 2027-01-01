import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { leavesAt } from '../v2/doors-leaves.ts';
import type { Trim } from '../arch.ts';
import type { Item } from '../furnish.ts';
import { inPoly } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Buf, Mat, Mesher } from '../mesher.ts';
import { HALF, type Plan, type PRoom } from '../plan.ts';

const BOX = 72;
const PASS = 1.3;
const NEAR = 6;

interface Box { buf: Buf; i: number; x: number; z: number; y: number }
interface Leaf { move(c: XZ, dir: XZ, turn: number, room: number): void; drop(): void }
interface Pose { h: XZ; dir: XZ; room: PRoom }

const cell = (x: number, z: number) => Math.round(x * 4) * 100003 + Math.round(z * 4);
const add = (p: XZ, d: XZ, k: number): XZ => [p[0] + d[0] * k, p[1] + d[1] * k];

function ray(p: XZ, d: XZ, a: XZ, b: XZ) {
  const ex = b[0] - a[0], ez = b[1] - a[1], den = d[0] * ez - d[1] * ex;
  if (Math.abs(den) < 1e-9) return Infinity;
  const t = ((a[0] - p[0]) * ez - (a[1] - p[1]) * ex) / den, u = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
  return t >= 0 && u >= 0 && u <= 1 ? t : Infinity;
}

function inItem(it: Item, x: number, z: number, pad: number) {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z;
  return Math.abs(dx * c - dz * s) < it.w / 2 + pad && Math.abs(dx * s + dz * c) < it.d / 2 + pad;
}

function boxes(M: Mesher) {
  const map = new Map<number, Box[]>();
  for (const m of ['wood', 'paint', 'metal', 'gloss'] as Mat[]) {
    const buf = M.bufs.get(m);
    if (!buf) continue;
    const P = buf.pos;
    for (let i = 0; i + BOX <= P.length; i += 12) {
      const top = P[i + 1], y = P[i + 13], h = top - y;
      const ok = (m === 'wood' || m === 'paint') ? Math.abs(y - 0.01) < 1e-6 && h > 1.2 : m === 'metal' ? Math.abs(y - 1) < 1e-6 && Math.abs(h - 0.03) < 1e-6 : Math.abs(y - 1.2) < 1e-6 && Math.abs(h - 0.7) < 1e-6;
      if (!ok || Math.abs(P[i + 7] - top) > 1e-6) continue;
      const b = { buf, i, x: (P[i] + P[i + 6]) / 2, z: (P[i + 2] + P[i + 8]) / 2, y }, k = cell(b.x, b.z), l = map.get(k);
      if (l) l.push(b); else map.set(k, [b]);
      i += BOX - 12;
    }
  }
  return (p: XZ, y: number) => {
    for (const dx of [-0.13, 0.13]) for (const dz of [-0.13, 0.13]) {
      const f = map.get(cell(p[0] + dx, p[1] + dz))?.find((b) => Math.abs(b.y - y) < 1e-6 && Math.hypot(b.x - p[0], b.z - p[1]) < 0.01);
      if (f) return f;
    }
    return undefined;
  };
}

function run(r: PRoom, p: XZ, d: XZ, most: number) {
  for (let t = 0.1; t < most; t += 0.15) if (!inPoly(r.poly, p[0] + d[0] * t, p[1] + d[1] * t)) return t;
  return most;
}

function headings(plan: Plan, p: XZ, ahead: number): number[] {
  const see = (a: number) => {
    const [fx, fz] = yawForward(a);
    for (let d = 0.4; d < 24; d += 0.4) { const k = plan.grid.idx(p[0] + fx * d, p[1] + fz * d); if (k < 0 || plan.cellRoom[k] < 0 || plan.block[k] === 1) return d; }
    return 24;
  };
  if (see(ahead) >= 4) return [ahead];
  let best = ahead, bl = 0;
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; if (Math.cos(a - ahead) < -0.1) continue; const d = see(a); if (d > bl) { bl = d; best = a; } }
  return [ahead, best];
}

export interface Cleared { at: XZ; why: 'passage' | 'arrival'; did: 'fold' | 'reverse' | 'swap' | 'drop' }

export function clearViews(plan: Plan, M: Mesher, trim?: Trim, log?: Cleared[]) {
  if (plan.rooms.some((r) => r.kind === 'reserved')) return;
  const views: { p: XZ; rays: XZ[] }[] = [];
  for (const e of plan.exits) {
    const p = e.land ?? e.spot, ahead = yawFromDir(e.door.n[0], e.door.n[1]);
    views.push({ p, rays: headings(plan, p, ahead).flatMap((a) => [-0.35, -0.17, 0, 0.17, 0.35].map((o) => yawForward(a + o) as XZ)) });
  }
  const kit: { it: Item; list: Item[] }[] = [];
  for (const list of trim?.placed.values() ?? []) for (const it of list) if (it.y === 0.01 && it.h > 1.2) kit.push({ it, list });
  let find: ReturnType<typeof boxes> | undefined;
  const taken: [XZ, XZ][] = [];

  const seen = (a: XZ, b: XZ) => views.some(({ p, rays }) => Math.hypot(a[0] - p[0], a[1] - p[1]) < NEAR + 1.5 && rays.some((d) => {
    const t = ray(p, d, a, b);
    if (t > NEAR) return false;
    for (let s = 0.4; s < t - 0.3; s += 0.4) { const k = plan.grid.idx(p[0] + d[0] * s, p[1] + d[1] * s); if (k < 0 || plan.cellRoom[k] < 0 || plan.block[k] === 1) return false; }
    return true;
  }));
  const bars = (r: PRoom, h: XZ, dir: XZ, lw: number) => {
    const left = run(r, add(h, dir, lw), dir, PASS);
    if (left >= PASS) return false;
    const m = add(h, dir, lw + left / 2), side: XZ = [-dir[1], dir[0]];
    return isCirculation(r.kind) || (run(r, m, side, 6) + run(r, m, [-side[0], -side[1]], 6) > 7 && left + lw < 3.2);
  };

  for (const d of plan.doors) {
    if (leavesAt(plan, d)) continue;
    const A = plan.rooms[d.a], B = plan.rooms[d.b], w = d.wall;
    if (!A || !B || d.kind !== 'door' || A.kind === 'stairs' || A.kind === 'elevator') continue;
    const mid = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, c = w.cuts.find((q) => Math.abs((q.t0 + q.t1) / 2 - mid) < 0.05);
    if (!c) continue;
    const cw = c.t1 - c.t0, n = cw > 1.9 ? 2 : 1, lw = Math.min((cw - 0.12) / n, 1.1), sg = A.i === w.left ? 1 : -1;
    const u: XZ = [w.dx, w.dz], nrm: XZ = [-w.dz * sg, w.dx * sg], at = (t: number, o: number): XZ => [w.a[0] + w.dx * t + nrm[0] * o, w.a[1] + w.dz * t + nrm[1] * o];
    const jamb = (j: number) => (j ? c.t1 - 0.04 : c.t0 + 0.04);
    for (let i = 0; i < n; i++) {
      const h = at(jamb(i), HALF), tip = add(h, nrm, lw);
      const why = seen(h, tip) ? 'arrival' : bars(A, h, nrm, lw) ? 'passage' : '';
      if (!why) continue;
      const m = add(h, nrm, lw / 2), k = kit.find(({ it }) => it.room === A.i && Math.hypot(it.x - m[0], it.z - m[1]) < 0.08);
      let leaf: Leaf, off = 0.05;
      if (k) {
        off = Math.min(0.06, k.it.d / 2) + 0.03;
        leaf = {
          move: (q, dir, _t, room) => { k.it.x = q[0]; k.it.z = q[1]; k.it.yaw = Math.atan2(dir[1], -dir[0]); k.it.room = room; },
          drop: () => { k.list.splice(k.list.indexOf(k.it), 1); },
        };
      } else {
        find ??= boxes(M);
        const body = find(m, 0.01);
        if (!body) continue;
        const parts = [body, find(add(h, nrm, lw - 0.1), 1), find(m, 1.2)].filter((b): b is Box => !!b);
        leaf = {
          move: (q, _dir, turn) => {
            const cs = Math.cos(turn), sn = Math.sin(turn);
            for (const { buf, i: s } of parts) for (let v = s; v < s + BOX; v += 3) {
              const P = buf.pos, N = buf.nor, x = P[v] - m[0], z = P[v + 2] - m[1], nx = N[v], nz = N[v + 2];
              P[v] = q[0] + x * cs - z * sn; P[v + 2] = q[1] + x * sn + z * cs;
              N[v] = nx * cs - nz * sn; N[v + 2] = nx * sn + nz * cs;
            }
          },
          drop: () => { for (const { buf, i: s } of parts) { const P = buf.pos; for (let v = s; v < s + BOX; v += 3) { P[v] = m[0]; P[v + 1] = 0; P[v + 2] = m[1]; } } },
        };
      }
      const near = plan.items.filter((it) => it.h > 0.3 && it.y < 1.9 && Math.hypot(it.x - d.at[0], it.z - d.at[1]) < cw + 2 + Math.max(it.w, it.d) / 2);
      const free = (q: Pose) => {
        for (let t = 0.1; t <= lw + 0.01; t += 0.15) {
          const [x, z] = add(q.h, q.dir, t);
          if (!inPoly(q.room.poly, x, z) || near.some((it) => inItem(it, x, z, 0.06))) return false;
          if (plan.links.some((l) => Math.hypot(l.spot[0] - x, l.spot[1] - z) < 1.2)) return false;
          if (taken.some(([a, b]) => Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z) < lw * 0.6)) return false;
        }
        return true;
      };
      const other = 1 - i, sides = n === 1 ? [i, other] : [i];
      const back = (j: number): Pose | null => {
        const o = j ? 1 : -1, t0 = j ? c.t1 + 0.1 : c.t0 - 0.1, t1 = t0 + o * lw, lo = Math.min(t0, t1), hi = Math.max(t0, t1);
        if (lo < 0.1 || hi > w.len - 0.1 || w.cuts.some((q) => q !== c && q.t0 < hi + 0.1 && q.t1 > lo - 0.1)) return null;
        return { h: at(t0, HALF + off), dir: [u[0] * o, u[1] * o], room: A };
      };
      const swing = (j: number, g: number): Pose => ({ h: at(jamb(j) + (k ? (j ? -1 : 1) * Math.min(0.06, k.it.d / 2) : 0), g * HALF), dir: [nrm[0] * g, nrm[1] * g], room: g > 0 ? A : B });
      const open = (q: Pose) => free(q) && !seen(q.h, add(q.h, q.dir, lw)) && !bars(q.room, q.h, q.dir, lw) && q.room.kind !== 'stairs' && q.room.kind !== 'elevator';
      const tries: [Cleared['did'], Pose | null, boolean][] = [
        ...sides.map((j): [Cleared['did'], Pose | null, boolean] => ['fold', back(j), true]),
        ...sides.map((j): [Cleared['did'], Pose | null, boolean] => ['reverse', swing(j, -1), false]),
        ...(n === 1 ? [['swap', swing(other, 1), false] as [Cleared['did'], Pose | null, boolean]] : []),
      ];
      const got = tries.find(([, q, flat]) => q && (flat ? free(q) : open(q)));
      if (got) {
        const [did, q] = got as [Cleared['did'], Pose, boolean];
        const turn = Math.atan2(nrm[0] * q.dir[1] - nrm[1] * q.dir[0], nrm[0] * q.dir[0] + nrm[1] * q.dir[1]);
        leaf.move(add(q.h, q.dir, lw / 2), q.dir, turn, q.room.i);
        taken.push([q.h, add(q.h, q.dir, lw)]);
        log?.push({ at: m, why, did });
      } else { leaf.drop(); log?.push({ at: m, why, did: 'drop' }); }
    }
  }
}
