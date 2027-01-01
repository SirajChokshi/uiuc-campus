import { queueOf, runway } from '../behavior/lane.ts';
import { sample } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';

const P = sample();

export function pullOut(sim: Sim, a: Agent, wrecks: readonly unknown[]): boolean {
  const l = a.lane, e = l.edge;
  if (a.passing || l.src || a.held.length || e.internal || e.roundabout || a.glide !== 0) return false;
  l.path.at(a.s, P);
  const x0 = P.x, z0 = P.z, fx = P.dx, fz = P.dz;
  let b: Body | null = null, lon = Infinity, lat = 0;
  for (const o of sim.bodies) {
    if (!wrecks.includes(o.ref)) continue;
    const rx = o.x - x0, rz = o.z - z0, d = rx * fx + rz * fz, side = rz * fx - rx * fz;
    if (d > 0 && d < a.hl + o.hl + 20 && d < lon && Math.abs(side) < a.hw + o.hl) { b = o; lon = d; lat = side; }
  }
  if (!b) return false;
  const c = Math.abs(b.dx * fx + b.dz * fz), sn = Math.abs(b.dx * fz - b.dz * fx), hw = sn * b.hl + c * b.hw, hl = c * b.hl + sn * b.hw;
  if (Math.abs(lat) > a.hw + hw + 0.2) return false;
  const end = lon + hl + a.hl;
  let straight: typeof a.plan | null = null;
  if (runway(a, 60) < lon + hl + 2) {
    const m = e.moves.find((q) => q.turn === 'straight' && q.to.lanes.length);
    const link = m && sim.g.link(l, m);
    if (!link?.legal || l.len - a.s < lon + hl - 1) return false;
    straight = [link];
  }
  const need = hw + a.hw + 0.5, own = queueOf(l);
  const sides = [lat - need, lat + need].sort((p, q) => Math.abs(p) - Math.abs(q));
  for (const s of sides) {
    if (Math.abs(s) > 4.5 || Math.abs(l.lat + s) + a.hw > e.width / 2 + 0.6) continue;
    const inWay = (x: number, z: number, w: number, h: number, more: number, back: number) => {
      const rx = x - x0, rz = z - z0, d = rx * fx + rz * fz;
      return d > -back - h && d < end + h + more && Math.abs(rz * fx - rx * fz - s) < w + a.hw + 0.3;
    };
    if (sim.agents.some((o) => {
      if (o === a || o.dead || Math.abs(o.x - x0) > 120 || Math.abs(o.z - z0) > 120 || (queueOf(o.lane) === own && o.s < a.s)) return false;
      const k = o.dx * fx + o.dz * fz;
      return inWay(o.x, o.z, o.hw, o.hl, k < -0.5 ? o.v * 6 + 8 : 4, k > 0.5 ? a.hl + o.v * 2 : a.hl);
    })) continue;
    if (sim.bodies.some((o) => {
      if (o === b || Math.abs(o.x - x0) > 120 || Math.abs(o.z - z0) > 120 || Math.abs((o.y ?? a.y) - a.y) > 4) return false;
      const v = o.vx * fx + o.vz * fz;
      return inWay(o.x, o.z, o.hw, o.hl, v < -0.5 ? -v * 6 + 4 : 2, v > 0.5 ? a.hl + v * 2 : a.hl * 0.5);
    })) continue;
    const side = a.oz * fx - a.ox * fz;
    a.ox += fz * side; a.oz -= fx * side; a.shift += side;
    if (Math.abs(a.ox) + Math.abs(a.oz) < 0.01) a.ox = a.oz = 0;
    if (straight) { a.plan = straight; sim.life.ops.extend(a); }
    a.passing = b; a.shiftGoal = s; a.intend = null;
    a.blink = s < 0 ? 'left' : 'right'; a.blinkUntil = sim.time + 3;
    return true;
  }
  return false;
}
