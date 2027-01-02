
import type { AssetEntry } from '../../core/assets.ts';
import { boundsOf, inPolygon, yawForward } from '../../core/geo.ts';
import type { EstateSpec, Storey } from './estate.ts';
import { toLocal2 } from './fit.ts';
import { obj, point } from './meta.ts';

type Room = EstateSpec['rooms'][number];

const CELL = 0.1;
const DEEP = 10, WIDE = 10;
const BACK = 1;
const LOOSE = /furniture|prop|plant|tree/;
const PATIO = 'Patio';

export interface Patio {
  s: Storey;
  room: Room;
  within: [number, number];
  area: number;
  has(x: number, z: number): boolean;
}

export function patioDoors(entry: Pick<AssetEntry, 'extra'>, spec: EstateSpec) {
  const list = obj(entry.extra).entrances, f = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 };
  return (Array.isArray(list) ? list.map(obj) : []).flatMap((e) => {
    const at = e.patio === true ? point(e.at) : null;
    if (!at) return [];
    const [x, z] = toLocal2(f, at[0], at[2]);
    return [{
      x, z, y: typeof e.y === 'number' ? e.y - spec.origin[1] : spec.spawn.p[1],
      yaw: (typeof e.yaw === 'number' ? e.yaw : 0) - spec.yaw, w: typeof e.width === 'number' && e.width > 0 ? Math.min(e.width, 6) : 2,
    }];
  });
}

export function findPatios(entry: Pick<AssetEntry, 'extra'>, spec: EstateSpec): Patio[] {
  return patioDoors(entry, spec).flatMap((d) => findPatio(spec, d) ?? []);
}

function findPatio(spec: EstateSpec, { x, y, z, yaw, w }: ReturnType<typeof patioDoors>[number]): Patio | null {
  const s = [...spec.floors].reverse().find((f) => y > f.y - 0.5);
  if (!s || y > s.y + s.h) return null;
  const rooms = spec.rooms.filter((r) => r.level === s.level).map((r) => ({ r, b: boundsOf(r.poly[0]) }));
  const roomAt = (px: number, pz: number) => rooms.find(({ r, b }) => px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ && inPolygon(r.poly, px, pz))?.r;
  let [fx, fz] = yawForward(yaw);
  const behind = () => [0.4, 0.8, 1.2].map((k) => roomAt(x - fx * k, z - fz * k)).find((r) => r);
  let room = behind();
  if (!room) { fx = -fx; fz = -fz; room = behind(); }
  if (!room?.home || roomAt(x + fx * 0.8, z + fz * 0.8)) return null;

  const nu = Math.round((2 * WIDE) / CELL), nv = Math.round((DEEP + BACK) / CELL);
  const U = (px: number, pz: number) => (px - x) * fz - (pz - z) * fx, V = (px: number, pz: number) => (px - x) * fx + (pz - z) * fz;
  const X = (i: number, j: number) => x + ((i + 0.5) * CELL - WIDE) * fz + ((j + 0.5) * CELL - BACK) * fx;
  const Z = (i: number, j: number) => z - ((i + 0.5) * CELL - WIDE) * fx + ((j + 0.5) * CELL - BACK) * fz;
  const I = (px: number, pz: number) => Math.floor((U(px, pz) + WIDE) / CELL), J = (px: number, pz: number) => Math.floor((V(px, pz) + BACK) / CELL);

  const shut = new Uint8Array(nu * nv);
  for (const { c, s: q, yaw: a, kind } of spec.boxes) {
    if (LOOSE.test(kind) || c[1] + q[1] / 2 < y + 0.8 || c[1] - q[1] / 2 > y + 1.2) continue;
    const R = Math.hypot(q[0], q[2]) / 2, cu = U(c[0], c[2]), cv = V(c[0], c[2]);
    if (cu + R < -WIDE || cu - R > WIDE || cv + R < -BACK || cv - R > DEEP) continue;
    const cs = Math.cos(a), sn = Math.sin(a);
    const hw = Math.max(q[0] / 2, CELL * 0.75), hd = Math.max(q[2] / 2, CELL * 0.75);
    const i0 = Math.max(0, Math.floor((cu - R + WIDE) / CELL) - 1), i1 = Math.min(nu - 1, Math.floor((cu + R + WIDE) / CELL) + 1);
    const j0 = Math.max(0, Math.floor((cv - R + BACK) / CELL) - 1), j1 = Math.min(nv - 1, Math.floor((cv + R + BACK) / CELL) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = X(i, j) - c[0], dz = Z(i, j) - c[2];
      if (Math.abs(dx * cs - dz * sn) <= hw && Math.abs(dx * sn + dz * cs) <= hd) shut[j * nu + i] = 1;
    }
  }
  const near = rooms.filter(({ b }) => b.maxX > x - 15 && b.minX < x + 15 && b.maxZ > z - 15 && b.minZ < z + 15);
  const indoors = (i: number, j: number) => { const px = X(i, j), pz = Z(i, j); return near.some(({ r, b }) => px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ && inPolygon(r.poly, px, pz)); };

  const seen = new Uint8Array(nu * nv), todo: number[] = [];
  for (let u = -w / 2 + 0.2; u <= w / 2 - 0.2 + 1e-6; u += 0.2) for (const v of [0.4, 0.7, 1]) {
    const i = Math.floor((u + WIDE) / CELL), j = Math.floor((v + BACK) / CELL), k = j * nu + i;
    if (!shut[k] && !indoors(i, j)) { if (!seen[k]) { seen[k] = 1; todo.push(k); } break; }
  }
  if (!todo.length) return null;
  let n = 0;
  while (todo.length) {
    const k = todo.pop()!, i = k % nu, j = (k - i) / nu;
    if (i === 0 || j === 0 || i === nu - 1 || j === nv - 1) return null;
    n++;
    for (const q of [k - 1, k + 1, k - nu, k + nu]) {
      if (seen[q] || shut[q]) continue;
      if (indoors(q % nu, Math.floor(q / nu))) { shut[q] = 1; continue; }
      seen[q] = 1; todo.push(q);
    }
  }
  for (const e of [...spec.entrances, spec.outside]) {
    if (Math.abs(e.p[1] - y) > 1.5) continue;
    const [ex, ez] = e === spec.outside ? [0, 0] : yawForward(e.yaw), px = e.p[0] + ex, pz = e.p[2] + ez, i = I(px, pz), j = J(px, pz);
    if (i >= 0 && j >= 0 && i < nu && j < nv && seen[j * nu + i]) return null;
  }
  const grown = seen.slice();
  for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
    const k = j * nu + i;
    if (!seen[k] && (seen[k - 1] || seen[k + 1] || seen[k - nu] || seen[k + nu])) grown[k] = 1;
  }
  const k = [1.2, 0.8, 0.4].find((k) => roomAt(x - fx * k, z - fz * k) === room)!;
  return {
    s, room, within: [x - fx * k, z - fz * k], area: n * CELL * CELL,
    has(px, pz) { const i = I(px, pz), j = J(px, pz); return i >= 0 && j >= 0 && i < nu && j < nv && grown[j * nu + i] === 1; },
  };
}

export class PatioLabel<R extends { id: string; name?: string }> {
  private was: R | null = null;
  private copy: R | null = null;
  set(inside: { room: R | null } | null | undefined, id: string | null) {
    if (this.copy && (!inside || inside.room !== this.copy || this.copy.id !== id)) {
      if (inside?.room === this.copy) inside.room = this.was;
      this.was = this.copy = null;
    }
    if (this.copy || !id || inside?.room?.id !== id) return;
    this.was = inside.room;
    inside.room = this.copy = { ...this.was, name: PATIO };
  }
}
