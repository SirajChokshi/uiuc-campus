
import { GROUP } from '../../../core/physics.ts';
import { BODY } from '../climb/clear-b-body.ts';
import { wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Plan } from '../plan.ts';
import type { Doorway, Probe } from './inwalk-door.ts';
import { depth, lay, middle, pointOn, turns, type Half, type Way } from './inwalk-way.ts';

interface Levels { from: number; y: number[] }
type Sided = Way & { levels?: { out: Levels; in?: Levels } };

const SAMPLE = 0.1, EVERY = 0.2, PACE = 3.6, GRADE = 0.8;
const PAST = 0.45, LEAST = 0.6;
const OFF = 0.25;

export function slopeAt(w: Well, r: number) {
  const land = w.run - (w.n - 1) * w.tread, r0 = land - w.tread / 2;
  return -w.drop * (1 - Math.min(1, Math.max(0, (r - r0) / (w.n * w.tread))));
}

export function endOf(w: Well, inn: Half) {
  const d = w.exit.door, along = (x: number, z: number) => (x - d.at[0]) * d.n[0] + (z - d.at[1]) * d.n[1];
  const side = (x: number, z: number) => -(x - d.at[0]) * d.n[1] + (z - d.at[1]) * d.n[0];
  const span = (r: Well['box']) => { const a = side(r.x0, r.z0), b = side(r.x1, r.z1); return Math.min(-Math.min(a, b), Math.max(a, b)); };
  const pad = w.treads[0].r, deep = Math.max(along(pad.x0, pad.z0), along(pad.x1, pad.z1));
  const half = Math.min(...w.treads.map((t) => span(t.r)));
  if (w.run && half > BODY) return { reach: Math.max(w.run + PAST, Math.min(inn.reach, 1.2)), half: half - BODY, y: 0, through: true };
  if (deep - 0.4 >= LEAST && span(pad) > BODY) return { reach: Math.min(1.2, deep - 0.4), half: span(pad) - BODY, y: -w.drop, through: false };
  return null;
}

function ease(y: number[], d: number) {
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] - d);
  for (let i = y.length - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - d);
  return y;
}

export function followSteps(d: Doorway, plan: Plan, body: Probe) {
  const w = wellOf(plan, d.exit);
  if (!w) return;
  const floor = d.in.y, sill = floor - w.drop, end = endOf(w, d.in);
  if (!end || Math.abs(d.out.y - sill) > OFF) return;
  const was: Sided = d.way, inn: Half = { ...d.in, reach: end.reach };
  delete inn.lean;
  const way: Sided = lay({ ...d.out, y: floor }, inn, d.half, floor);
  const inside = (t: number) => floor + (end.through ? slopeAt(w, -t) : end.y);
  way.halfIn = Math.max(0.05, Math.min(way.halfIn, end.half)); way.half = Math.min(way.half, way.halfIn); way.pace = Math.min(way.pace, PACE);
  way.a.y = was.a.y; way.m.y = sill; way.b.y = floor + end.y;

  if (was.levels) {
    const n = Math.max(1, Math.ceil((way.in - 0.2) / EVERY));
    way.levels = { out: was.levels.out, in: { from: -way.in, y: Array.from({ length: n + 1 }, (_, i) => inside(-way.in + i * EVERY)) } };
  } else {
    const wall = Math.max(0, depth(inn, d.out.x, d.out.z)), from = -way.in - 0.3, n = Math.ceil((way.out + 0.3 - from) / SAMPLE) + 1;
    const y = new Array<number>(n);
    let first = n;
    for (let i = 0; i < n; i++) { const t = from + i * SAMPLE; if (t > wall + 0.3) { first = i; break; } y[i] = inside(t); }
    first = Math.min(first, n - 2);
    const out = [sill];
    for (let i = first; i < n; i++) {
      const t = Math.min(way.out, from + i * SAMPLE), p = pointOn(way, t, middle(way, t)), g = out[out.length - 1];
      const f = body.floorAt(p.x, g + 0.5, p.z, 1.2, GROUP.ground | GROUP.static)?.y;
      out.push(f === undefined || Math.abs(f - g) > 0.45 ? g : f);
    }
    ease(out, GRADE * SAMPLE);
    for (let i = first; i < n; i++) y[i] = out[i - first + 1];
    way.floor = { from, step: SAMPLE, y };
    way.a.y = y[n - 1];
    Object.assign(way, { open: true, mouth: 0.6, catch: 0.5, headroom: 0.4, assist: true });
  }
  d.in = { ...inn, y: floor + end.y };
  d.way = way; d.turn = turns(d.out, way);
}
