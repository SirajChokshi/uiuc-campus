
import type { XZ } from '../../../core/data.ts';
import { levelAt as under, wellAt, wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Staged } from '../ewperf/inwalk-hold.ts';
import { levelAt } from '../ewperf/inwalk-level.ts';
import { depth, lay, turns, type Half } from '../ewperf/inwalk-way.ts';
import { clamp, rCenter } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';

const BODY = 0.3, SAMPLE = 0.1, GRADE = 0.8, DEEP = 1.5;

function landing(w: Well) {
  const { at, n } = w.exit.door, pad = w.treads[0].r, c = rCenter(pad);
  const along = (p: XZ) => (p[0] - at[0]) * n[0] + (p[1] - at[1]) * n[1], side = (p: XZ) => (p[0] - at[0]) * n[1] - (p[1] - at[1]) * n[0];
  const a: XZ = [pad.x0, pad.z0], b: XZ = [pad.x1, pad.z1];
  const deep = Math.max(along(a), along(b)), s0 = Math.min(side(a), side(b)), s1 = Math.max(side(a), side(b));
  const off = s1 - s0 > 2 * BODY ? clamp(0, s0 + BODY, s1 - BODY) : side(c);
  if (w.run) return { reach: w.run + 0.45, off, y: 0, through: true };
  const next = w.treads[1], turn = next && !next.flat ? along(rCenter(next.r)) : 1.2;
  return { reach: clamp(turn, Math.min(0.6, deep / 2 + 0.1), Math.max(0.6, deep - 0.35)), off, y: -w.drop, through: false };
}

function profile(plan: Plan, w: Well, off: number, reach: number, step: number) {
  const { at, n } = w.exit.door, m = Math.max(1, Math.ceil(reach / step)), y: number[] = [];
  for (let i = 0; i <= m; i++) {
    const r = Math.max(0.05, i * step), x = at[0] + n[0] * r + n[1] * off, z = at[1] + n[1] * r - n[0] * off;
    y.push(wellAt(plan, x, z) ? under(plan, x, z) : i ? 0 : -w.drop);
  }
  const d = GRADE * step;
  for (let i = 1; i <= m; i++) y[i] = Math.max(y[i], y[i - 1] - d);
  for (let i = m - 1; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - d);
  return y;
}

export function carryOver(d: Doorway, st: Staged) {
  const { plan, y: floor } = st, w = wellOf(plan, d.exit);
  if (!w || d.way.across) return;
  const g = d.way.guide, was = d.way;
  if (g ? !!g.in.floor && !!w.run : (!!was.floor || !!was.levels?.in) && Math.abs(w.drop) < DEEP) return;
  const end = landing(w), { at, n } = d.exit.door, sill = floor - w.drop;
  if (g) {
    const [x, z] = plan.frame.toWorld(at[0] + n[1] * end.off, at[1] - n[0] * end.off), [ox, oz] = plan.frame.toWorld(at[0] + n[0], at[1] + n[1]), [px, pz] = plan.frame.toWorld(at[0], at[1]);
    const len = end.reach, seam = Math.min(0.35, len - 0.1), f = profile(plan, w, end.off, len + STEP, STEP);
    const leg: Leg = { x, y: sill, z, nx: ox - px, nz: oz - pz, len, lean: 0, endY: floor + end.y, seam, land: Math.min(len, seam + 0.25), half: 0.08, keep: 0.2, floor: f.map((v) => floor + v) };
    if (Math.abs(turnOf(g.out, leg)) > MOST_TURN) return;
    g.in = leg;
    if (!end.through) {
      const carry = g.carry.bind(g);
      g.carry = (way, b, dt) => (!way.held && way.side < 0 && -(b.vel.x * leg.nx + b.vel.z * leg.nz) < 0.7 * Math.hypot(b.vel.x, b.vel.z) ? false : carry(way, b, dt));
    }
    was.b = onLeg(leg, len); was.in = len; was.m = { x, y: sill, z };
    d.in = { ...d.in, reach: len };
    return;
  }
  const inn: Half = { ...d.in, y: floor, reach: end.reach };
  delete inn.lean;
  if (Math.abs(end.off) > 0.01) inn.lean = end.off;
  const way = lay({ ...d.out, y: floor }, inn, Math.min(d.half, 0.15), floor), f = profile(plan, w, end.off, end.reach + 0.4, SAMPLE);
  const inside = (t: number) => floor + f[clamp(Math.round(-t / SAMPLE), 0, f.length - 1)];
  const from = -way.in - 0.3, m = Math.ceil((way.out + 0.3 - from) / SAMPLE) + 1, wall = Math.max(0, depth(inn, d.out.x, d.out.z));
  const outer = (t: number) => (was.levels ? levelAt(was.levels.out, t) : was.floor ? was.floor.y[clamp(Math.round((t - was.floor.from) / was.floor.step), 0, was.floor.y.length - 1)] : d.out.y + (was.a.y - d.out.y) * clamp(t / (way.out || 1), 0, 1));
  const y = Array.from({ length: m }, (_, i) => { const t = from + i * SAMPLE; return t > wall + 0.3 ? outer(Math.min(t, way.out)) : inside(t); });
  for (let i = 1; i < m; i++) y[i] = Math.max(y[i], y[i - 1] - GRADE * SAMPLE);
  for (let i = m - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - GRADE * SAMPLE);
  way.halfIn = 0.08; way.half = Math.min(way.half, 0.1); way.pace = 3.6;
  way.a.y = y[m - 1]; way.m.y = sill; way.b.y = floor + end.y;
  way.floor = { from, step: SAMPLE, y };
  Object.assign(way, { open: true, mouth: 0.6, catch: 0.5, headroom: 0.4, assist: true });
  d.in = { ...inn, y: floor + end.y };
  d.way = way; d.turn = turns(d.out, way);
}
