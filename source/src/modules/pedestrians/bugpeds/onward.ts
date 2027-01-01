import type { Agent } from '../agent.ts';
import type { WEdge, WNode } from '../network.ts';
import type { Sample } from '../util.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const FAR = 10;

function along(e: WEdge, n: WNode) {
  let left = FAR;
  for (let hop = 0; hop < 4; hop++) {
    if (e.len >= left) return e.line.sample(e.a === n ? left : e.len - left, q);
    const m = e.a === n ? e.b : e.a;
    if (m.edges.length !== 2) break;
    left -= e.len; e = m.edges[0] === e ? m.edges[1] : m.edges[0]; n = m;
  }
  return e.line.sample(e.a === n ? e.len : 0, q);
}

export function onwardWeight(a: Agent, c: WEdge, n: WNode) {
  if (n.edges.length < 3 || a.mind?.errand) return 1;
  let p = along(a.edge!, n);
  const bx = p.x - n.x, bz = p.z - n.z;
  p = along(c, n);
  const fx = p.x - n.x, fz = p.z - n.z, back = (bx * fx + bz * fz) / (Math.hypot(bx, bz) * Math.hypot(fx, fz) || 1);
  return back > 0.6 ? 0.05 : back > 0.3 ? 0.3 : 1;
}

function passed(a: Agent, x: number, z: number) {
  const e = a.edge!, dx = x - a.position.x, dz = z - a.position.z;
  e.line.sample(a.dir > 0 ? a.s : e.len - a.s, q);
  const ahead = (dx * q.dx + dz * q.dz) * a.dir;
  return ahead < -2 && -ahead > 0.4 * Math.hypot(dx, dz);
}

export function skipPassed(a: Agent, x: number, z: number) {
  if (!passed(a, x, z)) return false;
  if (Math.abs(x - a.position.x) + Math.abs(z - a.position.z) < 14) a.timer = Math.min(a.timer, 8 + (a.id % 6));
  return true;
}
