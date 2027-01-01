
import { bays } from '../controls.ts';
import type { Frontage } from '../layout.ts';

const REACH = 2.5;
const NUDGE = 1;

export function laterDoor(f: Frontage, us: number[], now: number, near: number): { u: number; k: number } | undefined {
  const list = bays(f.detail.openings), total = list.reduce((t, q) => t + q.w, 0), doors: number[] = [];
  let t = 0;
  for (const q of list) { if (/^d$/i.test(q.k)) doors.push(((t + q.w / 2) / total) * f.width); t += q.w; }
  if (!doors.length) return undefined;
  const off = (c: number) => Math.min(...us.map((u) => Math.abs(u - c)));
  if (doors.length === 1) {
    const u = us.reduce((m, v) => (Math.abs(v - now) < Math.abs(m - now) ? v : m)), d = Math.abs(u - now);
    return f.ctl?.laid && d > near && d <= NUDGE ? { u, k: 0 } : undefined;
  }
  let k = 0;
  for (let i = 1; i < doors.length; i++) if (off(doors[i]) < off(doors[k]) - near) k = i;
  if (!k || off(doors[k]) > REACH) return undefined;
  const u = us.reduce((m, v) => (Math.abs(v - doors[k]) < Math.abs(m - doors[k]) ? v : m));
  return Math.abs(u - now) > near ? { u, k } : undefined;
}

export function nthDoor(list: { k: string }[], n = 0) {
  let first = -1;
  for (let i = 0; i < list.length; i++) if (/^d$/i.test(list[i].k)) { if (first < 0) first = i; if (n-- === 0) return i; }
  return first;
}
