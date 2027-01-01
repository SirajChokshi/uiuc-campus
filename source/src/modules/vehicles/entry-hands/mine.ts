
import type { Object3D } from 'three';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { jacking } from '../carin/state.ts';
import { tornOff } from '../entry-cover/torn.ts';
import type { Car } from '../vehicle.ts';
import type { Grip, Leaf } from './grip.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

const KINDS = new Set(['sedan', 'hatchback', 'suv', 'sports', 'taxi', 'police', 'pickup', 'van']);
const HIGHEST = 1.15;
const AJAR_IN = 0.8, AJAR_OUT = 0.75;
const UNSEEN = 0.15;

interface Seq { readonly entering: boolean; readonly phase: string; readonly progress: number; readonly side: number; readonly hurry: boolean; readonly whole: number; readonly outside: { x: number; z: number } }

export interface Mine {
  ctx: Ctx; car: Car; seq: Seq; body: Object3D; leaf: Leaf; grip: Grip; follow: () => number;
  across: boolean;
  t: number; after: number;
  u: number;
  from: number; span: number; back: number; close: number;
  open: number; top: number; peak: number;
  shuts: boolean; rushed: boolean; posed: boolean;
  held: number; touched: number;
  kept: unknown;
}

let now: Mine | null = null;
let told: { ctx: Ctx; v: Car; seq: Seq; body: Object3D; across: boolean } | null = null;
let poser = false;
export const mineReady = () => { poser = true; };
export const mine = () => now;
export const worksDoor = (v: unknown) => now?.car === v;
export const worksLeaf = (l: unknown) => now?.leaf === l;

const travel = (o: number) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, o))) / 3);
const unit = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);

export function ownClimb(ctx: Ctx, v: Vehicle, seq: Seq, body: Object3D, across: boolean, own: boolean) {
  dropMine();
  if (!poser || own || !KINDS.has(v.kind) || seq.whole < 1 || seq.progress > 0.01) return;
  told = { ctx, v: v as Car, seq, body, across };
}

export function ownEnd() {
  told = null;
  const m = now;
  if (!m) return;
  if (m.seq.phase !== 'done' || Number.isNaN(m.from)) { release(m); return; }
  m.after = 0;
}

function dropMine() { if (now) release(now); now = null; told = null; }

function release(m: Mine) {
  if (now === m) now = null;
  const g = m.grip;
  if (g.over) return;
  g.keys[0] = -0.2; g.keys[1] = 0.16; g.keys[2] = 1; g.keys[3] = 1 + 0.36 / g.len;
  g.progress = m.follow;
}

export function takeMine(v: Car, stolen = false) {
  if (coverTheftOff()) stolen = false;
  const c = told;
  if (!c || c.v !== v || now) return;
  told = null;
  if (stolen || jacking()?.v === v) return;
  const seat = v.cabin?.seats[0]?.at;
  if (!seat || seat.y > HIGHEST || Math.abs(v.speed) > 1.5) return;
  const leaf = v.doors.of({ x: c.seq.side * Math.max(0.3, Math.abs(seat.x)), z: seat.z }) as Leaf | null;
  if (!leaf || leaf.plan.slide || !leaf.plan.angle || leaf.plan.side !== c.seq.side || leaf.plan.row || tornOff(v, leaf.id) || leaf.k > 0) return;
  const g = leaf.grips.find((q) => q.progress && !q.over && !q.body);
  if (!g || leaf.grips.length > 1) return;
  const m: Mine = { ctx: c.ctx, car: v, seq: c.seq, body: c.body, leaf, grip: g, follow: g.progress!, across: c.across, t: 0, after: NaN, u: c.seq.progress,
    from: NaN, span: 0.3, back: NaN, close: 0.4, open: 0, top: c.seq.entering ? AJAR_IN : AJAR_OUT, peak: 0, shuts: true, rushed: false, posed: false, held: 0, touched: 0, kept: null };
  now = m;
  g.keys[0] = 0; g.keys[1] = g.keys[2] = 0.4; g.keys[3] = 0.9;
  g.progress = () => {
    if (now !== m) return NaN;
    if (Number.isNaN(m.from)) return -0.01;
    if (Number.isNaN(m.back)) return 0.4 * Math.max(0.001, travel(m.open));
    return m.open <= 0 ? 0.95 : 0.4 + 0.5 * Math.min(0.999, 1 - travel(m.open));
  };
}

export function stepMine(dt: number) {
  const m = now;
  if (!m) return;
  const { car, seq, grip: g, ctx } = m, P = ctx.services.player;
  m.t += dt;
  if (!car.alive || jacking()?.v === car || !car.doors.leaves.includes(m.leaf as Car['doors']['leaves'][number]) || (g.over && Number.isNaN(m.back))) { dropMine(); return; }
  if (!m.posed && m.t > UNSEEN) { release(m); return; }
  const over = !Number.isNaN(m.after);
  if (over) m.after += dt;
  else m.u = seq.phase === 'walk' || seq.phase === 'clip' ? seq.progress : 1;
  if (seq.hurry) m.rushed = true;
  if (over && seq.entering && (Math.abs(car.speed) > 0.5 || Math.abs(ctx.input?.axis?.('back', 'forward') ?? 0) > 0.1)) m.rushed = true;
  if (over && (seq.entering ? P?.vehicle !== car : !!P?.vehicle)) { dropMine(); return; }
  const u = m.u, entering = seq.entering;

  if (Number.isNaN(m.from)) {
    const latest = entering ? 0.1 : 0.13, soonest = entering ? -0.16 : 0.07;
    if (!m.rushed && u < latest && !(u >= soonest && m.held > 0.02)) return;
    m.from = m.t;
    const by = entering ? 0.3 : 0.36;
    m.span = m.rushed ? 0.18 : Math.min(0.4, Math.max(0.26, (u < 0 ? -u : 0) + (by - Math.max(0, u)) * seq.whole));
  }
  if (Number.isNaN(m.back)) {
    const x = unit((m.t - m.from) / m.span);
    m.open = m.top * (0.75 * ease(x) + 0.25 * x);
    let due: boolean;
    if (entering && m.across) due = u >= 0.76;
    else if (entering) due = over && (!m.shuts || m.rushed || m.touched > 0.03 || m.after > 0.22);
    else due = m.rushed ? u >= 0.9 : !m.shuts ? over : (u >= 0.86 && m.touched > 0.03) || (over && m.after > 0.3);
    if (!due) return;
    m.back = m.t; m.peak = m.open;
    m.close = m.rushed || (entering && m.across) ? 0.3 : m.shuts ? 0.42 : 0.36;
  }
  const x = unit((m.t - m.back) / (m.rushed ? Math.min(m.close, 0.3) : m.close));
  m.open = x >= 1 ? 0 : m.peak * (1 - x * (0.55 + 0.45 * x));
  if (x >= 1 && m.t - m.back > m.close + 0.4) now = null;
}
