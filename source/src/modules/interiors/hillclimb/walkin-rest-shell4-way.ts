
import type { XZ } from '../../../core/data.ts';
import { BODY } from '../climb/clear-b-body.ts';
import { levelAt, wellAt, wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { depth, type Half, type Walker } from '../ewperf/inwalk-way.ts';
import { endOf, slopeAt } from '../ewperf/raised-steps-way.ts';
import type { Rect } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { MOST_TURN, STEP, floorOf, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';
import type { Aslant } from './walkin-rest-shell4-slant.ts';
import { Guide, type Lane } from './walkin-shells-way.ts';

const PACE = 3.6;
const PAST = 0.45, LEAST = 1.0;
const OFF = 0.3;
const EASE = 0.6;

interface End { reach: number;   lean: number; half: number; through: boolean }

export function endOver(w: Well, inn: Half): End | null {
  const own = (w as Partial<Aslant>).half;
  if (own !== undefined) return { reach: Math.max(w.run + PAST, LEAST), lean: 0, half: own, through: true };
  const d = w.exit.door, along = (x: number, z: number) => (x - d.at[0]) * d.n[0] + (z - d.at[1]) * d.n[1];
  const side = (x: number, z: number) => -(x - d.at[0]) * d.n[1] + (z - d.at[1]) * d.n[0];
  const span = (r: Rect) => { const a = side(r.x0, r.z0), b = side(r.x1, r.z1); return [Math.min(a, b), Math.max(a, b)]; };
  const e = endOf(w, inn);
  if (e && e.half >= 0.05) return { reach: e.reach, lean: 0, half: e.half, through: e.through };
  const spans = w.treads.map((t) => span(t.r)), lo = Math.max(...spans.map((s) => s[0])), hi = Math.min(...spans.map((s) => s[1]));
  if (w.run && (hi - lo) / 2 > BODY) return { reach: Math.max(w.run + PAST, LEAST), lean: (lo + hi) / 2, half: (hi - lo) / 2 - BODY, through: true };
  const pad = w.treads[0].r, [p0, p1] = span(pad), deep = Math.max(along(pad.x0, pad.z0), along(pad.x1, pad.z1));
  if (deep >= 0.9 && (p1 - p0) / 2 > BODY) return { reach: Math.min(1.2, deep - 0.35), lean: (p0 + p1) / 2, half: (p1 - p0) / 2 - BODY, through: false };
  return null;
}

const over = (w: Well, e: End, r: number) => (e.through ? slopeAt(w, Math.max(0, r)) : -w.drop);

class Stepped extends Guide {
  private climb: (t: number) => number;
  private sill: number;
  constructor(out: Lane, inn: Lane, sill: number, climb: (t: number) => number) {
    super(out, inn);
    this.sill = sill; this.climb = climb;
    this.way.b.y = climb(-inn.reach);
    this.way.m.y = this.height(0);
  }
  override height(t: number) {
    if (!this.climb) return super.height(t);
    if (t >= 0) return super.height(t);
    return this.climb(t) + (super.height(0) - this.sill) * Math.max(0, 1 + t / EASE);
  }
  override carry(b: Walker, dt: number) {
    const h = this.in.h, v = b.vel, vt = v.x * h.nx + v.z * h.nz;
    if (this.way.held && depth(h, b.feet.x, b.feet.z) < 0.5 && Math.abs(vt) > PACE) { const k = PACE / Math.abs(vt); v.x *= k; v.z *= k; }
    return super.carry(b, dt);
  }
}

export function followOver(d: Doorway, plan: Plan, y: number) {
  const w = wellOf(plan, d.exit);
  if (!w) return;
  const sill = y - w.drop, e = endOver(w, d.in), G = d.way.across, g = d.way.guide;
  if (G) {
    if (!e || Math.abs(d.out.y - sill) > OFF) return;
    const h: Half = { ...G.in.h, y: sill, reach: e.reach };
    delete h.lean;
    if (e.lean) h.lean = e.lean;
    const half = Math.max(0.05, Math.min(G.in.half, e.half));
    const n = new Stepped(G.out, { h, reach: e.reach, lean: e.lean, half, wide: Math.max(0.05, Math.min(G.in.wide, e.half)) }, sill, (t) => y + over(w, e, -t));
    d.way = n.way; d.turn = n.turn; d.in = { ...h, y: n.way.b.y };
    return;
  }
  if (!g) return;
  const [ax, az] = d.exit.door.at, [ix, iz] = d.exit.door.n, [x, z] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax + ix, az + iz);
  const nx = ox - x, nz = oz - z;
  if (e && (!g.in.floor || (w as Partial<Aslant>).own)) {
    const len = e.reach, seam = Math.min(0.35, len - 0.1), at = (r: number) => y + over(w, e, r);
    const leg: Leg = { x, y: sill, z, nx, nz, len, lean: -e.lean, endY: at(len), seam, land: Math.min(len, seam + 0.25), half: Math.max(0.05, Math.min(0.4, e.half)), keep: 0.2,
      floor: Array.from({ length: Math.ceil(len / STEP) + 1 }, (_, i) => at(i * STEP)) };
    if (Math.abs(turnOf(g.out, leg)) <= MOST_TURN) { g.in = leg; if (e.through) g.landing = null; d.way.b = onLeg(leg, len); d.way.in = len; d.in = { ...d.in, reach: len }; }
  }
  if (!g.in.floor) {
    const l = g.in, local = (r: number): XZ => { const p = onLeg(l, r); return plan.frame.toLocal(p.x, p.z); };
    const n = Math.max(1, Math.ceil(l.len / STEP)), raw = Array.from({ length: n + 1 }, (_, i) => { const [px, pz] = local(i * STEP); return i * STEP < 0.3 && !wellAt(plan, px, pz) ? sill : y + levelAt(plan, px, pz); });
    const floor = raw.map((v, i) => (i && i < n ? (raw[i - 1] + 2 * v + raw[i + 1]) / 4 : v));
    g.in = { ...l, y: floor[0], endY: floor[n], floor };
    d.way.b = onLeg(g.in, l.len);
  }
  d.way.m.y = floorOf(g.in, 0);
}
