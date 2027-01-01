import { PROPS, heldIn, roomsIn, type Rooms } from '../../core/intrusion.ts';
import { intrudes, shareIn, type CutCorner, type Free } from '../../core/vacancy.ts';
import type { Buf, Kit, V3 } from './kit.ts';
import type { Item } from './site.ts';

const WHOLE = 4;
const MOST = 0.5;

export function leaves(v: Free | null, it: Item): boolean {
  const R = roomsIn(v);
  if (R) return leaves(R.held, it) || strays(R, it);
  if (!v || it.footing === 'flat' || (it.footing === 'free' && !it.collide.length)) return false;
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  let top = 1, spread = it.r > WHOLE || it.footing === 'overhead';
  for (const q of it.collide) {
    if (Math.hypot(q.x ?? 0, q.z ?? 0) + Math.max(q.w, q.d ?? q.w) / 2 > WHOLE) spread = true;
    top = Math.max(top, (q.y ?? 0) + q.h);
  }
  const boxes = it.collide.map((q) => {
    const x = q.x ?? 0, z = q.z ?? 0;
    return [it.x + x * c + z * s, it.y + (q.y ?? 0), it.z - x * s + z * c, q.w, q.h, q.d ?? q.w, it.yaw] as const;
  });
  if (spread) return v.holds(it.x, it.y, it.z, top) && boxes.length > 0 && boxes.reduce((n, b) => n + shareIn(v, ...b), 0) / boxes.length >= MOST;
  return v.holds(it.x, it.y, it.z, top) || boxes.some((b) => intrudes(v, ...b));
}

function strays(R: Rooms, it: Item) {
  if (it.footing === 'flat' || it.footing === 'overhead' || (it.footing === 'free' && !it.collide.length) || !R.near(it.x, it.y, it.z, 20, it.r + WHOLE)) return false;
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  let top = 1, hit = 0;
  for (const q of it.collide) {
    const x = q.x ?? 0, z = q.z ?? 0, y = q.y ?? 0;
    top = Math.max(top, y + q.h);
    if (R.intrudes(PROPS, it.x + x * c + z * s, it.y + y, it.z - x * s + z * c, q.w, q.h, q.d ?? q.w, it.yaw)) hit++;
  }
  if (it.r > WHOLE) return hit > 0 && hit >= MOST * it.collide.length && R.holds(it.x, it.y, it.z, top);
  return hit > 0 || R.holds(it.x, it.y, it.z, top);
}

const touched = new WeakMap<Rooms, WeakMap<readonly Item[], boolean>>();
export function among(v: Free | null, box: readonly number[], items: readonly Item[]) {
  const R = roomsIn(v);
  if (!R || !over(R, box)) return over(v, box);
  if (over(R.held, box)) return R;
  let m = touched.get(R);
  if (!m) touched.set(R, (m = new WeakMap()));
  let t = m.get(items);
  if (t === undefined) m.set(items, (t = items.some((it) => strays(R, it))));
  return t ? R : null;
}

export const over = (v: Free | null, [x0, z0, x1, z1]: readonly number[]) => (v && v.box[0] <= x1 + 30 && v.box[3] >= x0 - 30 && v.box[2] <= z1 + 30 && v.box[5] >= z0 - 30 ? v : null);

function cutBuf(b: Buf, v: Free) {
  const out: number[] = [], P = b.pos, I = b.idx, n = P.length / 3 || 1;
  const parts = ([[b.pos, 3], [b.nor, 3], [b.uv, 2], [b.col, 3], [b.srf, 3]] as [number[], number][]).filter(([a]) => a.length).map(([a, k]) => [a, Math.round(a.length / n) || k] as const);
  for (let i = 0; i + 2 < I.length; i += 3) {
    const A = I[i], B = I[i + 1], C = I[i + 2], left = v.cut(P, A, B, C);
    if (!left) { out.push(A, B, C); continue; }
    const add = ([, , , u, w]: CutCorner) => {
      for (const [a, k] of parts) for (let j = 0; j < k; j++) a.push(a[A * k + j] * (1 - u - w) + a[B * k + j] * u + a[C * k + j] * w);
      return P.length / 3 - 1;
    };
    for (const f of left) { const q = f.map(add); for (let j = 1; j + 1 < q.length; j++) out.push(q[0], q[j], q[j + 1]); }
  }
  b.idx = out;
}

const drop = <T>(l: T[], goes: (t: T) => boolean) => { for (let i = l.length - 1; i >= 0; i--) if (goes(l[i])) l.splice(i, 1); };
const mid = (p: V3[], k: number) => p.reduce((s, q) => s + q[k], 0) / p.length;

export function trim(k: Kit, all: Free) {
  const v = heldIn(all);
  if (!v) return;
  for (const b of k.bufs.values()) cutBuf(b, v);
  const card = ({ p }: { p: V3[] }) => v.has(mid(p, 0), mid(p, 1), mid(p, 2));
  drop(k.labels, card); drop(k.pictures, card);
  drop(k.models, ({ m }) => v.holds(m[12], m[13], m[14], 1));
}
