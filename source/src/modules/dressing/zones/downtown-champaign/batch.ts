import { Buf, Kit } from '../../kit.ts';
import type { Item } from '../../site.ts';

const CELL = 80;
const cellOf = (v: number) => Math.floor(v / CELL);

function append(k: Kit, key: string, b: Buf, plain: boolean) {
  let to = k.bufs.get(key);
  if (!to) { to = new Buf(); to.both = b.both; k.bufs.set(key, to); }
  const base = to.pos.length / 3;
  for (const v of b.pos) to.pos.push(v);
  for (const v of b.nor) to.nor.push(v);
  for (const v of b.uv) to.uv.push(v);
  for (let i = 0; i < b.idx.length; i++) to.idx.push(base + b.idx[i]);
  if (!plain) {
    for (const v of b.col) to.col.push(v);
    for (const v of b.srf) to.srf.push(v);
    return;
  }
  for (let i = 0; i < b.col.length; i += 3) {
    const f = b.col[i + 1];
    if (b.col[i] < 0) to.col.push(0.3 * f, 0.1 * f, 0.065 * f); else to.col.push(b.col[i], f, b.col[i + 2]);
    to.srf.push(0.85, 0, 0);
  }
}

export function flatten(k: Kit) {
  for (const [key, b] of k.bufs) if (!key.startsWith('@')) { k.bufs.delete(key); append(k, '@solid', b, true); }
}

export function simple(k: Kit, it: Item, draw: (k: Kit) => void, shift: [number, number]) {
  const far = new Kit(1);
  far.begin(it.x, it.y, it.z, it.yaw, it.id);
  far.at(shift[0], 0, shift[1], 0, () => draw(far));
  for (const [key, b] of far.bufs) append(k, key, b, false);
  k.labels.push(...far.labels); k.pictures.push(...far.pictures);
}

export function together(items: Item[], shifts: Map<Item, [number, number]>) {
  const free = items.filter((i) => !i.host), votes = new Map<string, number>();
  for (const i of free) { const key = `${cellOf(i.x)},${cellOf(i.z)}`; votes.set(key, (votes.get(key) ?? 0) + 1); }
  if (votes.size < 2) return;
  const [ci, cj] = [...votes].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
  const clamp = (v: number, c: number) => Math.min((c + 1) * CELL - 0.5, Math.max(c * CELL + 0.5, v));
  for (const i of free) {
    if (cellOf(i.x) === ci && cellOf(i.z) === cj) continue;
    const X = clamp(i.x, ci), Z = clamp(i.z, cj), dx = i.x - X, dz = i.z - Z, far = Math.hypot(dx, dz);
    if (far > 45) continue;
    const c = Math.cos(i.yaw), s = Math.sin(i.yaw), u = dx * c - dz * s, v = dx * s + dz * c;
    shifts.set(i, [u, v]);
    i.collide = i.collide.map((q) => ({ ...q, x: (q.x ?? 0) + u, z: (q.z ?? 0) + v }));
    i.lamps = i.lamps.map((l) => ({ ...l, at: [l.at[0] + u, l.at[1], l.at[2] + v] }));
    i.r += far;
    i.x = X; i.z = Z;
  }
}
