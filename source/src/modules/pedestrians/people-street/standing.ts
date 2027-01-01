import type { Agent } from '../agent.ts';
import { sweep } from '../footing/sweep.ts';
import type { Sim } from '../sim.ts';
import { clamp } from '../util.ts';

export interface Standing { v: unknown; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number }

const ROOM = 0.4;
const LOOK = 2.5;

const kept = new WeakMap<Agent, { v: unknown; side: number; until: number }>();
const out = { side: 0, slow: 1 };

function meets(o: number, p: number, u: number, w: number, hl: number, hw: number) {
  let t0 = 0, t1 = Infinity;
  if (Math.abs(u) < 1e-6) { if (Math.abs(o) >= hl) return Infinity; }
  else { const a = (-hl - o) / u, b = (hl - o) / u; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  if (Math.abs(w) < 1e-6) { if (Math.abs(p) >= hw) return Infinity; }
  else { const a = (-hw - p) / w, b = (hw - p) / w; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  return t0 < t1 ? t0 : Infinity;
}

export const strolls = (a: Agent) => !a.mind?.act && (a.state === 'walk' || a.state === 'cross' || a.state === 'wait');

export function pastStanding(sim: Sim, a: Agent, list: readonly Standing[], dx: number, dz: number, l: number) {
  out.side = 0; out.slow = 1;
  const p = a.position, reach = Math.min(LOOK, l + 0.2);
  let hit: Standing | undefined, at = reach, o = 0, q = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i], ox = p.x - c.x, oz = p.z - c.z;
    if (Math.abs(ox) > c.hl + LOOK + 1 || Math.abs(oz) > c.hl + LOOK + 1 || Math.abs(c.y - p.y) > 2.5) continue;
    const co = ox * c.fx + oz * c.fz, cq = oz * c.fx - ox * c.fz;
    const u = dx * c.fx + dz * c.fz, w = dz * c.fx - dx * c.fz;
    const go = Math.abs(co) - c.hl, gq = Math.abs(cq) - c.hw;
    if (go < ROOM && gq < ROOM && (go > gq ? u * Math.sign(co) : w * Math.sign(cq)) > -0.1) continue;
    const t = meets(co, cq, u, w, c.hl + ROOM, c.hw + ROOM);
    if (t < at) { at = t; hit = c; o = co; q = cq; }
  }
  if (!hit) return out;
  const c = hit, hl = c.hl + ROOM + 0.15, hw = c.hw + ROOM + 0.15;
  let right = -Infinity, left = Infinity, rx = 0, rz = 0, lx = 0, lz = 0;
  for (let k = 0; k < 4; k++) {
    const f = (k & 1 ? hl : -hl) - o, r = (k & 2 ? hw : -hw) - q;
    const wx = c.fx * f - c.fz * r, wz = c.fz * f + c.fx * r, ahead = wx * dx + wz * dz, lat = wz * dx - wx * dz;
    if (ahead < -0.2) continue;
    const turn = Math.atan2(lat, Math.max(ahead, 0));
    if (turn > right) { right = turn; rx = wx; rz = wz; }
    if (turn < left) { left = turn; lx = wx; lz = wz; }
  }
  if (right === -Infinity) return out;
  const now = sim.time, was = kept.get(a);
  let side: number;
  if (was && was.v === c.v && was.until > now) { side = was.side; was.until = now + 1; }
  else {
    const cost = (turn: number, x: number, z: number) => {
      const d = Math.hypot(x, z) || 1, k = Math.min(d, 4) / d, ex = p.x + x * k, ez = p.z + z * k;
      return turn + (sweep(sim.obs, p.x, p.z, ex, ez, 0.25) ? 3 : 0) + (a.state === 'walk' && sim.footing.lanes.on(ex, ez) && !sim.footing.lanes.on(p.x, p.z) ? 1.5 : 0);
    };
    side = cost(Math.max(0, right), rx, rz) <= cost(Math.max(0, -left), lx, lz) ? 1 : -1;
    kept.set(a, { v: c.v, side, until: now + 1 });
  }
  const turn = clamp(side > 0 ? right : -left, 0, 1.45);
  out.side = (side * Math.tan(turn)) / 0.7;
  out.slow = 0.9;
  return out;
}

export function heedStanding(a: Agent, list: readonly Standing[], obs: number[], here: number, dx: number, dz: number, lo: number, hi: number) {
  const p = a.position;
  for (let i = 0; i < list.length; i++) {
    const c = list[i], ox = c.x - p.x, oz = c.z - p.z;
    if (Math.abs(ox) > c.hl + 6 || Math.abs(oz) > c.hl + 6 || Math.abs(c.y - p.y) > 2.5) continue;
    const along = Math.abs(c.fx * dx + c.fz * dz), across = Math.abs(c.fz * dx - c.fx * dz);
    const deep = c.hl * along + c.hw * across, wide = c.hl * across + c.hw * along;
    const mid = ox * dx + oz * dz, ahead = Math.max(0, mid - deep), at = here + oz * dx - ox * dz;
    if (mid + deep < 0 || ahead > 5 || at + wide + ROOM < lo || at - wide - ROOM > hi) continue;
    if (at - wide - ROOM < lo && at + wide + ROOM > hi) continue;
    const n = Math.min(6, Math.ceil(wide / 0.5));
    for (let k = -n; k <= n; k++) obs.push(at + (n ? (k / n) * wide : 0), ROOM + 0.15, ahead, 0, 1.4);
  }
}
