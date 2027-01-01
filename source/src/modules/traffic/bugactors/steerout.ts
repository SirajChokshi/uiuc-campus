import type { Behavior } from '../behavior/behavior.ts';
import { runway } from '../behavior/lane.ts';
import type { Mood } from '../behavior/mood.ts';
import { overlap } from '../drivers/pilot.ts';
import { clamp, sample } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';


const LOCK = 1.9;
const ARM = 0.6;
const WIDEST = 0.6;
const EASY = 2.2;
const MARGIN = 0.12, FURTHEST = 4;
const STEP = 0.1;
const TRIES = [0.35, 0.5, 0.7, 1], BOXED = [1.4, 2, 3];

interface Steer {
  rear: number; th: number;
  k: number; wide: number;
  goal: number;
  wrote: number;
  back: number; bv: number; tried: Body | null;
  gave: Body | null;
  pace: number;
  since: number; checked: number;
  freed: boolean;
}

type Held = Mood & { steerOut?: Steer };
const held = (a: Agent) => (a.mood as Held | null)?.steerOut;
const P = sample();

function stateOf(a: Agent) {
  let s = held(a);
  if (!s) (a.mood as Held).steerOut = s = { rear: a.shift, th: 0, k: 0, wide: 0, goal: a.shiftGoal, wrote: a.shift, back: 0, bv: 0, tried: null, gave: null, pace: Infinity, since: 0, checked: 0, freed: false };
  if (Math.abs(s.wrote - a.shift) > 1e-6) { if (s.th && a.mood && !a.mood.sweepLen) a.mood.steer = 0; s.th = 0; s.rear = s.wrote = a.shift; s.k = 0; }
  return s;
}

const tightest = (a: Agent) => 1 / (LOCK * Math.max(2, a.hl));

function mine(a: Agent, m: Mood, now: number) {
  if (m.curb || m.act === 'rage' || a.pull > now || a.push > 0 || a.trip || a.parked) return false;
  const s = held(a);
  return !s || !(s.freed || (a.passing && s.gave === a.passing));
}

function roll(s: { rear: number; th: number }, goal: number, k: number, wide: number, h: number) {
  const rem = goal - s.rear, d = Math.abs(rem);
  const want = Math.sign(rem) * Math.min(wide, Math.acos(1 - Math.min(1, d * k * 0.85)), d * Math.sqrt(k) * 2.2);
  const most = (k * h) / Math.cos(s.th);
  const th = s.th + clamp(want - s.th, -most, most);
  s.rear += Math.tan((s.th + th) / 2) * h;
  s.th = th;
}

const O = { x: 0, z: 0, dx: 1, dz: 0, hl: 0, hw: 0 };
function frame(a: Agent, b: Body) {
  a.lane.path.at(a.s, P);
  const rx = b.x - P.x, rz = b.z - P.z;
  O.x = rx * P.dx + rz * P.dz; O.z = rz * P.dx - rx * P.dz;
  O.dx = b.dx * P.dx + b.dz * P.dz; O.dz = b.dz * P.dx - b.dx * P.dz;
  O.hl = b.hl; O.hw = b.hw;
  return O;
}
const reach = () => Math.abs(O.dx) * O.hl + Math.abs(O.dz) * O.hw;
const breadth = () => Math.abs(O.dz) * O.hl + Math.abs(O.dx) * O.hw;
const standing = (b: Body) => b.vx * b.vx + b.vz * b.vz < 1;

const T = { rear: 0, th: 0 };
function clears(a: Agent, s: Steer, from: number, k: number, wide: number, margin = MARGIN) {
  T.rear = s.rear; T.th = s.th;
  const arm = ARM * a.hl, end = O.x + reach() + a.hl;
  for (let x = from; x < end; x += 3 * STEP) {
    for (let i = 0; i < 3; i++) roll(T, a.shiftGoal, k, wide, STEP);
    const c = Math.cos(T.th), n = Math.sin(T.th);
    if (overlap(x + 3 * STEP + arm * (c - 1), T.rear + arm * n, c, n, a.hw + margin, a.hl + margin, O)) return false;
  }
  return true;
}

function across(a: Agent) {
  return O.x - reach() - a.hl > -1 && O.x < 40 && Math.abs(a.shift - O.z) < breadth() + a.hw + MARGIN;
}

function choose(a: Agent, s: Steer, now: number) {
  const top = tightest(a), by = Math.abs(a.shiftGoal - s.rear), b = a.passing;
  s.goal = a.shiftGoal; s.since = now; s.checked = -1;
  let k = Math.min(top, EASY / Math.max(16, a.v * a.v)), wide = clamp(0.5 - a.v * 0.03, 0.2, 0.45);
  if (b && standing(b)) {
    frame(a, b);
    if (across(a)) {
      for (const f of TRIES) {
        k = top * f; wide = f < 0.6 ? 0.4 : WIDEST;
        if (f === 1 || clears(a, s, 0, k, wide, 0.35)) break;
      }
    }
  } else if (!b) {
    const room = clamp(Math.min(runway(a, 40), a.v * 2), 5, 24);
    k = Math.min(top, Math.max(k, (6 * by) / (room * room)));
    wide = Math.max(wide, Math.min(WIDEST, (2.2 * by) / room));
  }
  s.k = k; s.wide = wide;
  s.pace = b ? Math.max(4, Math.sqrt(4 / k)) : Math.max(6, Math.sqrt(6 / k));
}

let free = 0, who: Agent | null = null;
const look = (o: Agent) => {
  const a = who!;
  if (o === a || o.dead || Math.abs(o.y - a.y) > 3) return;
  const rx = o.x - a.x, rz = o.z - a.z, lon = rx * a.dx + rz * a.dz;
  if (lon >= 0 || Math.abs(rz * a.dx - rx * a.dz) > a.hw + o.hw + 0.3) return;
  const g = -lon - a.hl - o.hl - 0.8 - Math.max(0, o.v) * 1.5;
  if (g < free) free = g;
};
function roomBehind(sim: Sim, a: Agent) {
  who = a;
  free = a.lane.src || a.held.length ? 0 : Math.min(FURTHEST + 1, a.s - a.hl - 1);
  if (free > 0) {
    sim.around(a.x - a.dx * 8, a.z - a.dz * 8, 20, look);
    for (const b of sim.bodies) {
      if (Math.abs(b.x - a.x) > 25 || Math.abs(b.z - a.z) > 25 || Math.abs((b.y ?? a.y) - a.y) > 3) continue;
      const rx = b.x - a.x, rz = b.z - a.z, lon = rx * a.dx + rz * a.dz;
      if (lon >= 0 || Math.abs(rz * a.dx - rx * a.dz) > a.hw + b.hw + 0.8) continue;
      const g = -lon - a.hl - b.hl - 1.2 - Math.hypot(b.vx, b.vz) * 2;
      if (g < free) free = g;
    }
  }
  who = null;
  return Math.max(0, free);
}

function centre(a: Agent, m: Mood, s: Steer, now: number) {
  if (m.nudge !== 0 && !m.quick) { a.shift += m.nudge; s.rear += m.nudge; s.wrote = a.shift; m.nudge = 0; m.nudgeV = 0; }
  if (m.nudge === 0) { m.nudgeGoal = 0; m.nudgeUntil = now + 1; }
}

function hold(life: Behavior) { life.gap = 0; life.wait = 'blocked'; }

function reverse(sim: Sim, a: Agent, s: Steer, span: number) {
  const room = roomBehind(sim, a);
  if (room <= 0.02) { s.back = 0; s.bv = 0; return; }
  s.bv = Math.min(1.6, s.bv + 1.8 * span, 0.4 + s.back * 1.5);
  const d = Math.min(s.back, room, s.bv * span);
  a.s -= d; s.back -= d;
  if (s.back < 0.01) { s.back = 0; s.bv = 0; }
  sim.pose(a, 0, span);
}

function makeRoom(sim: Sim, a: Agent, s: Steer, b: Body) {
  if (s.tried === b) return false;
  s.tried = b;
  const top = tightest(a);
  for (let d = 0.4; d <= FURTHEST; d += 0.4) {
    if (!clears(a, s, -d, top, WIDEST, 0.2)) continue;
    if (roomBehind(sim, a) < d + 0.3) return false;
    s.back = d + 0.3;
    return true;
  }
  return false;
}

export function steerPace(life: Behavior, a: Agent, m: Mood, span: number, v0: number) {
  let s = held(a);
  if (!s && a.shift === a.shiftGoal) return v0;
  if (s) { stateOf(a); if (a.shift === a.shiftGoal || a.shiftGoal !== s.goal) s.freed = false; }
  const sim = life.sim, now = sim.time;
  if (!mine(a, m, now)) { if (s) s.back = s.bv = 0; return v0; }
  if (m.sweepLen > 0 && a.passing && !m.rider && (1.5 * Math.abs(m.sweepTo - m.sweepFrom)) / m.sweepLen > 0.45) m.sweepLen = 0;
  if (m.sweepLen > 0) { if (s?.th) { s.th = 0; s.rear = a.shift; s.k = 0; } return v0; }
  if (a.shift === a.shiftGoal && !(s && s.th)) return v0;
  s = stateOf(a);
  const b = a.passing;
  if (s.back === 0 && s.k > 0 && a.still > 4 && now - s.since > 4 && Math.abs(a.shiftGoal - a.shift) > 0.3) { s.freed = true; return v0; }
  if (b) centre(a, m, s, now);
  if (s.back > 0) {
    if (!b || b !== s.tried || !standing(b)) { s.back = s.bv = 0; }
    else {
      hold(life);
      if (a.v < 0.3) reverse(sim, a, s, span);
      if (s.back === 0) { s.k = 0; a.still = Math.min(a.still, 2); }
      return v0;
    }
  }
  if (s.k === 0 || s.goal !== a.shiftGoal) choose(a, s, sim.time);
  if (b && standing(b) && !m.rider) {
    frame(a, b);
    if (across(a)) {
      const due = now - s.checked > 0.25;
      if (due) s.checked = now;
      if (due && !clears(a, s, 0, s.k, s.wide, s.k > tightest(a) ? -0.05 : 0.03)) {
        const top = tightest(a);
        if (clears(a, s, 0, top, WIDEST, 0.05)) { s.k = top; s.wide = WIDEST; s.pace = 4; }
        else if (makeRoom(sim, a, s, b)) { hold(life); return v0; }
        else {
          const f = BOXED.find((q) => clears(a, s, 0, top * q, 0.8, 0));
          if (!f) { s.gave = b; return v0; }
          s.k = top * f; s.wide = 0.8; s.pace = 3;
        }
      }
      if (life.gap === 0 && life.wait === 'blocked') { life.gap = Infinity; life.wait = 'none'; }
    }
  }
  return Math.min(v0, s.pace);
}

export function steerAcross(sim: Sim, a: Agent, ds: number, blocked: (a: Agent, by: number) => boolean) {
  const m = a.mood;
  if (!m) return false;
  let s = held(a);
  if (a.shift === a.shiftGoal && !(s && s.th)) return false;
  if (!mine(a, m, sim.time)) {
    if (s && s.th) { s.th = 0; s.rear = a.shift; s.k = 0; m.steer = 0; }
    return false;
  }
  s = stateOf(a);
  if (s.k === 0 || s.goal !== a.shiftGoal) choose(a, s, sim.time);
  a.shiftV = 0;
  if (ds <= 0) { m.steer = -s.th; return true; }
  const arm = ARM * a.hl, was = s.th;
  let goal = a.shiftGoal;
  const dir = Math.sign(goal - a.shift);
  if (dir && blocked(a, dir * 0.01)) goal = s.rear + (Math.sign(s.th) * (1 - Math.cos(s.th))) / s.k;
  const n = Math.ceil(ds / STEP), h = ds / n;
  for (let i = 0; i < n; i++) roll(s, goal, s.k, s.wide, h);
  const swing = arm * (Math.cos(s.th) - Math.cos(was));
  if (a.s + swing > 0 && a.s + swing < a.lane.len) a.s += swing;
  if (goal === a.shiftGoal && Math.abs(goal - s.rear) < 0.02 && Math.abs(s.th) < 0.01) { s.rear = goal; s.th = 0; s.k = 0; }
  a.shift = s.wrote = s.rear + arm * Math.sin(s.th);
  a.yawBody -= s.th - was;
  m.steer = -s.th;
  return true;
}
