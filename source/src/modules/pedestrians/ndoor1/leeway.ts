import type { Agent } from '../agent.ts';
import type { PathCourtesy } from '../api.ts';
import { bandAt, type Band } from '../corridor.ts';
import { clamp, type Sample } from '../util.ts';

interface Ask { x: number; z: number; dx: number; dz: number; side: number; room: number; until: number; clock: { time: number } }
const asks = new WeakMap<Agent, Ask>();
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const band: Band = { lo: 0, hi: 0, min: 0, max: 0 };

const MOST = 1.2;
const TUCK = 0.5;

const strolling = (a: Agent) => a.alive && !a.npc && a.state === 'walk' && !a.goal && !!a.edge?.corridor && a.edge.kind !== 'crossing' && a.edge.kind !== 'steps' && a.dist < 58 && !a.mind?.act;

function leaderOf(who: unknown): Agent | null {
  const a = who as Agent | undefined;
  if (!a?.position || !strolling(a)) return null;
  const l = a.group ? a.group.leader : a;
  return l === a || strolling(l) ? l : null;
}

function frame(a: Agent) {
  const e = a.edge!;
  e.line.sample(a.dir > 0 ? a.s : e.len - a.s, q);
  if (a.dir < 0) { q.dx = -q.dx; q.dz = -q.dz; }
  return (a.position.z - q.z) * q.dx - (a.position.x - q.x) * q.dz;
}

function alongPath(who: unknown, dx: number, dz: number) {
  const a = who as Agent | undefined;
  if (!a?.position || a.state !== 'walk' || a.goal || !a.edge) return false;
  frame(a);
  return Math.abs(q.dx * dx + q.dz * dz) > 0.85;
}

function party(who: unknown, dx: number, dz: number): Agent | null {
  const a = leaderOf(who);
  if (!a) return null;
  frame(a);
  return Math.abs(q.dx * dx + q.dz * dz) > 0.85 ? a : null;
}

function leeway(who: unknown, dx: number, dz: number, k: number) {
  const a = leaderOf(who);
  if (!a) return 0;
  const here = frame(a), dot = q.dx * dx + q.dz * dz;
  if (Math.abs(dot) < 0.85) return 0;
  const b = bandAt(a.edge!, a.s + 2, a.dir, band), w = b.max - b.min;
  const left = a.group ? Math.min(a.group.members.length > 2 && w >= 1.9 ? 1.5 : 0.8, w * 0.7) : 0;
  const own = k * dot > 0 ? b.max - here : here - Math.min(b.max, b.min + left);
  const f = who as Agent, tuck = f !== a && k * dot > 0 ? Math.max(0, -f.formX) * TUCK : 0;
  return clamp(own, 0, MOST) + tuck;
}

function clearGround(who: unknown, x: number, z: number, dx: number, dz: number, o: { lo: number; hi: number }) {
  const a = leaderOf(who);
  if (!a) return;
  const e = a.edge!, s = e.line.project(x, z);
  if (s <= 0.5 || s >= e.len - 0.5) return;
  e.line.sample(s, q);
  const dot = q.dx * dx + q.dz * dz, at = (q.z - z) * dx - (q.x - x) * dz;
  if (Math.abs(dot) < 0.9 || Math.abs(at) > 2.5) return;
  const b = bandAt(e, s, 1, band);
  o.lo = Math.max(o.lo, at + (dot > 0 ? b.min : -b.max));
  o.hi = Math.min(o.hi, at + (dot > 0 ? b.max : -b.min));
}

function askRoom(who: unknown, x: number, z: number, dx: number, dz: number, side: number, room: number, clock: { time: number }) {
  const a = leaderOf(who);
  if (!a) return;
  let r = asks.get(a);
  if (!r) { asks.set(a, (r = { x, z, dx, dz, side, room, until: 0, clock })); a.think = 0; }
  r.x = x; r.z = z; r.dx = dx; r.dz = dz; r.side = side; r.room = room; r.clock = clock; r.until = clock.time + 1.2;
}

export const courtesy: PathCourtesy = { along: alongPath, party, leeway, ground: clearGround, ask: askRoom };

function asked(a: Agent) {
  const r = asks.get(a);
  if (r && r.clock.time > r.until) { asks.delete(a); return undefined; }
  return r;
}

export function heedRider(a: Agent, obs: number[], here: number, dx: number, dz: number) {
  const r = asked(a);
  if (!r) return;
  const dot = r.dx * dx + r.dz * dz;
  if (Math.abs(dot) < 0.7) return;
  const p = a.position, way = dot > 0 ? 1 : -1;
  const line = here - ((p.z - r.z) * r.dx - (p.x - r.x) * r.dz) * way, k = r.side * way;
  obs.push(line - k * 0.3, r.room + 0.3, 3, 0, 1, line - k * 2.3, r.room + 0.3, 3, 0, 1);
  a.passSide = k;
}

export function tuckIn(a: Agent, sx: number) {
  return asked(a.group!.leader) ? sx * (1 - TUCK) : sx;
}
export function dropBack(a: Agent, sz: number) {
  return a.slotX < -0.4 && asked(a.group!.leader) ? Math.min(sz, a.slotX < -1.2 ? -1.5 : -0.8) : sz;
}
