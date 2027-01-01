import { queueOf, runway } from '../behavior/lane.ts';
import { BIKE } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';

export type Verge = (ax: number, az: number, bx: number, bz: number, y: number) => number;
interface Watch { verge?: Verge; x: number; z: number; sent: number }

const P = sample(), Q = sample();
const from = new WeakMap<Agent, number>();
const waits = new WeakMap<Agent, { since: number; seen: number }>();
const watches = new WeakMap<Sim, Watch>();
const watchOf = (sim: Sim) => {
  let w = watches.get(sim);
  if (!w) watches.set(sim, (w = { x: 0, z: 0, sent: -99 }));
  return w;
};
export const watchVerge = (sim: Sim, verge: Verge) => { watchOf(sim).verge = verge; };

const moving = (b: Body) => b.vx * b.vx + b.vz * b.vz > 0.5;

export const rounding = (a: Agent, b: Body) => b.kind === 'player' && a.passing === b && !moving(b);

export function goRound(sim: Sim, a: Agent) {
  if (a.passing) { if (a.passing.kind === 'player') carryOn(sim, a, a.passing); return; }
  if (a.wait !== 'ped') return;
  const now = sim.time;
  let h = waits.get(a), b = a.blocker;
  if (h && (now - h.seen > 4 || now < h.seen)) h = undefined;
  if (b?.kind !== 'player') {
    if (!h && b) return;
    b = sim.bodies.find((o) => o.kind === 'player') ?? null;
  }
  if (!b || Math.abs(b.x - a.x) > 20 || Math.abs(b.z - a.z) > 20 || Math.abs((b.y ?? a.y) - a.y) > 4) return;
  const w = watchOf(sim);
  if (!h) waits.set(a, (h = { since: now - Math.min(a.still, 0.8), seen: now }));
  h.seen = now;
  const waited = now - h.since;
  const rider = a.cls === BIKE, m = a.mood;
  const known = now >= w.sent && now - w.sent < 25 && Math.hypot(b.x - w.x, b.z - w.z) < 1.5 ? 0.4 : 1;
  if (waited < known * (rider ? 0.8 + (1 - a.nerve) * 0.8 : 4 + (1 - a.nerve) * 3)) return;
  if (moving(b) || a.trip?.urgent || a.trip?.chase || a.parked || a.pull > now || a.halt > now || a.push > 0) return;
  if (m && (m.curb || m.sweepLen > 0 || (m.act !== 'none' && m.act !== 'gawk' && m.act !== 'makeWay'))) return;
  const l = a.lane, e = l.edge;
  if (l.src || a.held.length || a.glide !== 0 || e.internal || e.roundabout || a.queued || a.ox !== 0 || a.oz !== 0) return;

  sim.way.ahead(a, 0, P);
  const fwd = (b.x - P.x) * P.dx + (b.z - P.z) * P.dz;
  if (fwd < 0 || fwd > a.hl + 10) return;
  const end = fwd + a.hl + b.hl;
  if (runway(a, 40) < end + (rider ? 2 : 4)) return;
  sim.way.ahead(a, fwd, Q);
  if (Q.dx * P.dx + Q.dz * P.dz < 0.93) return;
  const lat = (b.z - Q.z) * Q.dx - (b.x - Q.x) * Q.dz;
  const gap = b.hw + a.hw + (rider ? 0.55 : 0.85 + Math.abs(m?.nudge ?? 0));
  const left = Math.min(0, lat - gap), right = Math.max(0, lat + gap);
  const path = rider && !(e.cls & ~BIKE);
  const edge = e.width / 2 - a.hw;
  let best = NaN, score = -Infinity;
  const tries = rider ? [left, right, Math.min(0, lat - gap + 0.2), Math.max(0, lat + gap - 0.2), left - 0.6, right + 0.6] : [left, right];
  for (const s of tries) {
    if (Math.abs(a.shift) > 0.4 && fwd < a.hl + 1.2 && (s - lat) * (a.shift - lat) < 0) continue;
    const off = l.lat + s, beyond = Math.abs(off) - edge;
    let k = -Math.abs(s) - (rider && Math.abs(s - lat) < gap - 0.1 ? 0.8 : 0) + (s < 0 ? (rider && path ? -0.3 : 0.6) : 0);
    if (beyond > (rider ? 0 : 0.1)) {
      if (!rider || beyond > (path ? 2.2 : 0.5) || e.road.bridge || e.road.tunnel) continue;
      const sx = Q.x - Q.dz * s, sz = Q.z + Q.dx * s;
      const open = w.verge ? w.verge(sx - Q.dx * 1.5, sz - Q.dz * 1.5, sx + Q.dx * 2, sz + Q.dz * 2, a.y) : 1;
      if (!open) continue;
      k += open > 1 ? 0.5 : -0.3;
    } else if (!rider && s > 0 && e.bike && !e.bike.shared && off + a.hw > e.bike.lat - 0.5) k -= 1.5;
    if (!e.oneway && !path && off < a.hw) k -= rider ? 0.6 : 0.2;
    if (rider) k -= passersBy(sim, a, s, end + 4);
    if (k <= score || !clear(sim, a, b, s, end + (rider ? 1 : 8), rider)) continue;
    best = s; score = k;
  }
  if (Number.isNaN(best)) return;
  a.passing = b; a.shiftGoal = best; a.intend = null; a.scanGap = Infinity; a.blocker = null;
  a.still = 0.01; waits.delete(a);
  from.set(a, lat); w.x = b.x; w.z = b.z; w.sent = now;
  if (!rider && Math.abs(best) > 0.8) { a.blink = best < 0 ? 'left' : 'right'; a.blinkUntil = now + 2.5; }
}

function carryOn(sim: Sim, a: Agent, b: Body) {
  sim.way.ahead(a, 0, P);
  const rx = b.x - P.x, rz = b.z - P.z, lon = rx * P.dx + rz * P.dz, lat = rz * P.dx - rx * P.dz;
  const gone = !sim.bodies.includes(b);
  const into = Math.abs(lat - a.shiftGoal) < a.hw + b.hw + 0.1 && lon > a.hl;
  const off = lon > a.hl + 1 && ((Math.abs(lat - (from.get(a) ?? lat)) > 2 && Math.abs(lat) > a.hw + b.hw + 1) || lon > a.hl + 14);
  const rider = a.cls === BIKE, past = rider && lon < -(a.hl + b.hl) && (a.still > 0.5 || lon < -(a.hl + b.hl + 0.5));
  const stuck = rider && a.still > 3 && lon > a.hl + 0.3;
  if (!(gone || into || off || past || stuck)) return;
  a.passing = null; a.shiftGoal = 0;
  queueOf(a.lane).sort((p, q) => q.s - p.s);
}

function passersBy(sim: Sim, a: Agent, s: number, span: number) {
  let n = 0;
  for (const o of sim.bodies) {
    if (o.kind !== 'ped' || !moving(o)) continue;
    const rx = o.x - P.x, rz = o.z - P.z, lon = rx * P.dx + rz * P.dz;
    if (lon > -2 && lon < span && Math.abs(rz * P.dx - rx * P.dz - s) < a.hw + 1.2) n++;
  }
  return n;
}

function clear(sim: Sim, a: Agent, b: Body, s: number, span: number, rider: boolean) {
  const own = queueOf(a.lane), look = rider ? 2.5 : 6;
  const inWay = (x: number, z: number, hw: number, hl: number, c: number, v: number, margin: number) => {
    const rx = x - P.x, rz = z - P.z;
    if (rx > 150 || rx < -150 || rz > 150 || rz < -150) return false;
    if (Math.abs(rz * P.dx - rx * P.dz - s) > hw + a.hw + margin) return false;
    const lon = rx * P.dx + rz * P.dz;
    const back = a.hl + hl + 0.5 + (c > 0.5 ? v * (rider ? 1.5 : 3) : 0), fore = span + hl + (c < -0.5 ? v * look : 0);
    return lon > -back && lon < fore;
  };
  for (const o of sim.agents) {
    if (o === a || o.dead || Math.abs(o.y - a.y) > 4) continue;
    if (o.leader === a || (queueOf(o.lane) === own && o.s < a.s && !o.passing)) continue;
    if (inWay(o.x, o.z, o.hw, o.hl, o.dx * P.dx + o.dz * P.dz, o.v, 0.3)) return false;
  }
  for (const o of sim.bodies) {
    if (o === b || Math.abs((o.y ?? a.y) - a.y) > 4) continue;
    const v = o.vx * P.dx + o.vz * P.dz;
    if (o.kind === 'ped') {
      if (!rider) { if (inWay(o.x, o.z, o.hw, o.hl, 0, 0, 0.4)) return false; continue; }
      const rx = o.x - P.x, rz = o.z - P.z, lon = rx * P.dx + rz * P.dz;
      if (lon > a.hl * 0.5 && lon < span + 3 && Math.abs(rz * P.dx - rx * P.dz - s) < o.hw + a.hw + 0.4 && !moving(o)) return false;
      continue;
    }
    const c = Math.abs(o.dx * P.dx + o.dz * P.dz), sn = Math.abs(o.dx * P.dz - o.dz * P.dx);
    if (inWay(o.x, o.z, c * o.hw + sn * o.hl, c * o.hl + sn * o.hw, Math.sign(v), Math.abs(v), 0.3)) return false;
  }
  return true;
}
