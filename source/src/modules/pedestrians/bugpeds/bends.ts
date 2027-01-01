import type { Agent } from '../agent.ts';
import { bandAt, type Band } from '../corridor.ts';
import type { WalkNet, WEdge } from '../network.ts';
import type { Obstacles } from '../obstacles.ts';
import { clamp, type Line, type Sample } from '../util.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, b: Band = { lo: 0, hi: 0, min: 0, max: 0 };
const SHARP = 0.7, REACH = 4;

function bend(l: Line, i: number) {
  const p = l.p, k = i * 2, l0 = l.c[i] - l.c[i - 1] || 1, l1 = l.c[i + 1] - l.c[i] || 1;
  return ((p[k] - p[k - 2]) * (p[k + 2] - p[k]) + (p[k + 1] - p[k - 1]) * (p[k + 3] - p[k + 1])) / (l0 * l1);
}

function beyond(l: Line, i: number, dir: number, x: number, z: number) {
  const p = l.p;
  let best = Infinity, out = 0;
  for (let j = i; ; j += dir) {
    const m = j + dir, ax = p[j * 2], az = p[j * 2 + 1], len = Math.abs(l.c[m] - l.c[j]) || 1e-6, done = Math.abs(l.c[j] - l.c[i]);
    const ux = (p[m * 2] - ax) / len, uz = (p[m * 2 + 1] - az) / len;
    const t = Math.max(0, Math.min(len, (x - ax) * ux + (z - az) * uz)), d = (ax + ux * t - x) ** 2 + (az + uz * t - z) ** 2;
    if (d < best) { best = d; out = done + t; }
    if (done + len > 6 || m === 0 || m === l.n - 1 || bend(l, m) < SHARP) break;
  }
  return Math.max(0.02, out);
}

export function roundBends(a: Agent, e: WEdge, s: number, obs: Obstacles, net: WalkNet, loose: boolean) {
  const l = e.line;
  if (l.n < 3) return s;
  const dir = a.dir, { x, z } = a.position, seg = l.seg(dir > 0 ? a.s : e.len - a.s);
  const at = (i: number) => (dir > 0 ? l.c[i] : e.len - l.c[i]);
  for (let i = dir > 0 ? seg : seg + 1; i > 0 && i < l.n - 1 && a.s - at(i) < REACH; i -= dir) {
    if (bend(l, i) >= SHARP) continue;
    if (s <= at(i)) s = at(i) + beyond(l, i, dir, x, z);
    break;
  }
  const look = s + 1.2 + Math.max(a.speed, a.pace) * 0.5;
  for (let i = dir > 0 ? seg + 1 : seg; i > 0 && i < l.n - 1 && at(i) < look; i += dir) {
    if (bend(l, i) >= SHARP || s > at(i)) continue;
    l.sample(l.c[i] - dir * 0.01, q);
    const hx = q.dx * dir, hz = q.dz * dir, m = a.berthT > 0 ? 1 : 0;
    bandAt(e, look, dir, b);
    const o = clamp(b.lo + (b.hi - b.lo) * a.lane + a.avoid, b.min - m, b.max + m);
    l.sample(dir > 0 ? look : e.len - look, q);
    const tx = q.x - q.dz * dir * o, tz = q.z + q.dx * dir * o;
    if ((tx - x) * hx + (tz - z) * hz > 0.7) break;
    if (!loose && (e.deck || !obs.clearLine(x, z, tx, tz, 0.25) || (e.kind !== 'crossing' && net.roadAt(tx, tz) && !net.roadAt(x, z) && !net.roadAt(q.x, q.z)))) break;
    s = at(i) + beyond(l, i, dir, x, z);
    break;
  }
  return Math.min(s, e.len);
}
