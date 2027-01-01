
import type { XZ } from '../../../core/data.ts';
import { pt2 } from '../mesh.ts';
import type { Colonnade, Door, Model } from '../model.ts';
import { face, local } from './keep.ts';

export const PASS = 1;

export const laneOf = (o: Door) => Math.max(0.45, Math.min(o.w, 3) / 2) + 0.15;
export const reachOf = (o: Door) => 3 + Math.max(0, -(o.seat ?? 0)) + (o.kind === 'porch' || o.kind === 'portico' ? o.depth : 0) + o.rise * 2;

export function beforeDoor(o: Door, p: XZ, r: number, half = laneOf(o)) {
  const [s, d] = local(face(o), p);
  return d > -0.5 - r && d < reachOf(o) + r && Math.abs(s - o.s) < half + r;
}

export const blocksDoor = (m: Model, p: XZ, r: number) => (m.doors ?? []).some((o) => o.kind !== 'garage' && beforeDoor(o, p, r));

function thin(k: Colonnade, blocked: (s: number) => boolean) {
  const n = k.at.length, a = k.at[0], b = k.at[n - 1], len = b - a;
  if (n < 3 || len / (n - 1) - 2 * k.r >= PASS) return;
  const asked = typeof k.src.spacing === 'number' && k.src.spacing > 0 ? k.src.spacing : 0;
  const want = Math.max(2 * k.r + 1.6, Math.min(asked, 2 * k.r + Math.max(2.4, k.h * 0.5)));
  const bays = Math.max(1, Math.min(Math.round(len / want), Math.floor(len / (2 * k.r + PASS))));
  const even = (from: number, l: number, c: number) => Array.from({ length: c + 1 }, (_, i) => from + (l * i) / c);
  k.at = even(a, len, bays);
  if (!k.at.some(blocked)) return;
  for (let cut = 0.2; cut <= Math.min(3, len * 0.25); cut += 0.2) for (const c of [bays, bays - 1, bays + 1]) {
    if (c < 1 || (len - cut) / c - 2 * k.r < PASS) continue;
    const fit = [even(a, len - cut, c), even(a + cut, len - cut, c)].find((at) => !at.some(blocked));
    if (fit) { k.at = fit; return; }
  }
}

export function openRow(m: Model, k: Colonnade, s0: number, s1: number) {
  if (k.kind !== 'colonnade' || k.out < 1 || k.at.length < 2 || k.door || k.under || k.arc || k.path) return;
  const e = k.wall.e, r = k.r, blocked = (s: number) => blocksDoor(m, pt2(e, s, k.out), r + 0.05);
  thin(k, blocked);
  const at = [...k.at];
  if (!at.some(blocked)) return;
  const gap = (at[at.length - 1] - at[0]) / (at.length - 1), room = Math.max(2 * r + PASS, Math.min(gap * 0.5, 2 * r + 2));
  const lo = Math.min(at[0], s0 + r + 0.1), hi = Math.max(at[at.length - 1], s1 - r - 0.1), reach = Math.max(1.5, Math.min(4, gap * 0.6));
  for (let i = 0; i < at.length; i++) {
    const s = at[i];
    if (!blocked(s)) continue;
    const prev = at[i - 1] ?? -Infinity, next = at[i + 1] ?? Infinity, end = i === 0 || i === at.length - 1;
    let to: number | undefined;
    for (let d = 0.1; d <= reach && to === undefined; d += 0.1) {
      to = [s - d, s + d].find((t) => t >= lo && t <= hi && t - prev >= room && next - t >= room && !blocked(t));
    }
    if (to !== undefined) at[i] = to;
    else if (!end) at.splice(i--, 1);
  }
  k.at = at;
}
