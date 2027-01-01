import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { SurveyItem } from '../../../interiors/api.ts';
import { toLocal2, toWorld2, type Frame2 } from '../../fit.ts';
import { obj, type P3 } from '../../meta.ts';

const HIGH = 0.58;
const TOP = 0.86;

interface Mark { p: P3; target: P3; yaw: number }
interface Box { c: P3; s: P3; yaw: number; kind: string }

const cell = (x: number, z: number, size: number) => Math.floor(x / size) * 65536 + Math.floor(z / size);
function bucket<T>(m: Map<number, T[]>, k: number, v: T) { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); }
function around<T>(m: Map<number, T[]>, x: number, z: number, size: number, f: (v: T) => void) {
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const v of m.get(cell(x + a * size, z + b * size, size)) ?? []) f(v);
}

export function seatNames(extra: unknown) {
  const raw = obj(extra).interactions, m = new Map<number, { x: number; z: number; name: string; i: number }[]>();
  (Array.isArray(raw) ? raw.map(obj) : []).forEach((it, i) => {
    if (it.act !== 'sit' || typeof it.item !== 'string' || !Array.isArray(it.target)) return;
    const x = Number(it.target[0]), z = Number(it.target[2]);
    bucket(m, cell(x, z, 1), { x, z, name: it.item, i });
  });
  return (x: number, z: number) => {
    let name = '', last = -1;
    around(m, x, z, 1, (n) => { if (n.i > last && Math.abs(n.x - x) < 0.01 && Math.abs(n.z - z) < 0.01) { name = n.name; last = n.i; } });
    return name;
  };
}

export function nearest(spots: XZ[], reach = 1.5) {
  const m = new Map<number, XZ[]>();
  for (const q of spots) bucket(m, cell(q[0], q[1], reach), q);
  return (p: XZ) => { let d = reach; around(m, p[0], p[1], reach, (q) => { d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); }); return d; };
}

const height = (m: Mark) => m.target[1] - m.p[1];
const top = (m: Mark) => Math.min(TOP, Math.max(0.3, height(m)));

export function pulledUp(m: Mark, b: Box, gap: number) {
  const [w, h, d] = b.s;
  if (gap < -0.2 || h < 0.68 || h > 1.1 || Math.max(w, d) < 0.7 || Math.min(w, d) < 0.45) return false;
  const dx = b.c[0] - m.target[0], dz = b.c[2] - m.target[2];
  return -Math.sin(m.yaw) * dx - Math.cos(m.yaw) * dz > 0;
}

export function looseBox(m: Mark, y: number): Box {
  const h = top(m);
  return { c: [m.target[0], y + h / 2, m.target[2]], s: [0.4, h, 0.4], yaw: m.yaw, kind: 'furniture' };
}

export function markedSeats(item: SurveyItem, o: Frame2, like: Mark, own: Mark[]): SurveyItem['seats'] {
  if (item.solid && height(like) <= HIGH) return undefined;
  if (!own.length) return [[0, top(like), 0, 0]];
  const f: Frame2 = { x: item.at[0], z: item.at[1], yaw: item.yaw, w: 0, d: 0 };
  return own.map((m) => {
    const [x, z] = toWorld2(o, m.target[0], m.target[2]), [right, back] = toLocal2(f, x, z);
    return [right, top(m), back, wrapAngle(m.yaw + o.yaw - item.yaw)];
  });
}

export function shareable(seats: { room: number }[], r: number, used: (i: number) => boolean) {
  let n = 0;
  for (let i = 0; i < seats.length; i++) if (seats[i].room === r && !used(i) && ++n > 1) return true;
  return false;
}
