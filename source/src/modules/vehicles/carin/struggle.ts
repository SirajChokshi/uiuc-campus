import { pressed } from '../entry-struggle/haste.ts';
import type { JackView } from './api.ts';
import { jacking, tell } from './state.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

const HOLD = 0.505;
const LATE = 0.7;
const PACE = 1.12;
const LONGEST = 1.5;
const PUSH = 1.35, MASH = 1.6, SHORTEST = 0.45;
const RISE = 0.14, FALL = 0.3;
const SWING = 0.26;
const TAP = 0.5, EBB = 1.6;
const LEAN = 0.3;
const GRACE = 0.4, GRACE_MAX = 1.2;
const NEAR = 0.6;

interface Fight {
  j: JackView;
  phase: 'wait' | 'on' | 'off' | 'done';
  len: number;
  u: number;
  ends: number[];
  most: number;
  peak: number;
  tugs: number;
  mash: number; lean: number;
  s0: number; w0: number; since: number;
  key?: () => void;
  grace: number;
  cut: boolean;
}
let now: Fight | null = null;

const ease = (x: number) => { const k = x < 0 ? 0 : x > 1 ? 1 : x; return k * k * (3 - 2 * k); };

const begin = (j: JackView): Fight => ({ j, phase: 'wait', len: 0, u: 0, ends: [], most: 1, peak: 1, tugs: 0, mash: 0, lean: 0, s0: 0, w0: 0, since: 0, grace: 0, cut: false });

type Climber = { climbAt?: number };

function aboard(j: JackView) {
  const P = j.ctx.services.player;
  return !!P && P.vehicle === j.v && !P.dead && (P.mode === undefined || P.mode === 'drive') && j.v.alive;
}

function broken(j: JackView) {
  return !aboard(j) || Math.abs(j.v.speed) > 1.5 || j.t > LATE;
}

function takesKey(f: Fight) {
  if (coverTheftOff()) return false;
  const j = f.j;
  if (now !== f || jacking() !== j || f.cut || !aboard(j)) return false;
  if (f.phase === 'on') return true;
  if (f.phase === 'wait') return j.plan.struggle > 0 && j.t <= LATE && ((j.ctx.services.player as Climber).climbAt ?? 0) > -NEAR;
  return f.grace > 0;
}

function takeKey(f: Fight) {
  if (coverTheftOff()) return;
  const I = f.j.ctx.interactions;
  if (f.key || !I?.add) return;
  const label = f.j.plan.style === 'pushed' ? 'Push driver out' : 'Pull driver out';
  f.key = I.add({
    action: 'vehicle', at: null, priority: 1,
    label: () => (f.phase === 'wait' || f.phase === 'on' ? label : ''),
    enabled: () => takesKey(f),
    run: () => {
      if (f.phase === 'on') f.mash = Math.min(1, f.mash + TAP);
      else if (f.phase === 'wait') f.mash = Math.min(TAP, f.mash + TAP);
      else f.grace = Math.min(GRACE, GRACE_MAX - f.since);
    },
  });
}

function giveKey(f: Fight) { f.key?.(); f.key = undefined; }

function start(f: Fight) {
  const j = f.j, len = (f.len = Math.min(LONGEST, j.plan.struggle));
  const hard = j.plan.temper === 'bold' ? 1 : j.plan.temper === 'wary' ? 0.75 : 0.6;
  f.peak = hard;
  f.most = Math.max(1, len / SHORTEST);
  const n = Math.max(1, Math.round(len / (2 * SWING)));
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) : 0, odd = 0.9 + 0.2 * ((len * 997 + i * 0.618) % 1);
    f.ends.push((0.45 + 0.3 * k) * odd * hard, -(0.85 - 0.4 * k) * odd * hard);
  }
  f.ends.push(1);
  f.phase = 'on';
  j.rate = 0; j.held = 0;
  takeKey(f);
  tell(j, 'struggle');
}

function drop(f: Fight) {
  f.j.rate = 1; f.j.struggle = 0; f.j.sway = 0;
  f.phase = 'done'; f.grace = 0;
  giveKey(f);
}

export function cutStruggle(j: JackView) {
  if (now?.j !== j) { j.plan.struggle = 0; return; }
  if (now.phase === 'on') free(now, true);
  else if (now.phase === 'wait') { j.plan.struggle = 0; drop(now); }
  else { now.grace = 0; giveKey(now); }
}

export function dropStruggle() { if (now) { drop(now); now = null; } }

function free(f: Fight, cut: boolean) {
  const j = f.j;
  j.rate = 1;
  f.phase = 'off'; f.s0 = j.struggle; f.w0 = j.sway; f.since = 0;
  f.cut = cut;
  if (cut) giveKey(f); else f.grace = GRACE;
  tell(j, 'freed');
}

function swayAt(ends: number[], u: number) {
  const x = Math.min(u, 1) * ends.length, i = Math.min(ends.length - 1, Math.floor(x));
  const a = i ? ends[i - 1] : 0, k = 0.5 - 0.5 * Math.cos(Math.PI * (x - i));
  return a + (ends[i] - a) * k;
}

export function struggle(j: JackView, dt: number) {
  if (coverTheftOff()) { dropStruggle(); return; }
  if (now?.j !== j) { dropStruggle(); now = begin(j); }
  const f = now;
  if (!(dt > 0)) { if (f.phase === 'on') j.rate = 0; return; }
  if (f.grace > 0) {
    f.since += dt; f.grace -= dt;
    if (f.grace <= 0 || !aboard(j)) { f.grace = 0; giveKey(f); }
  }
  if (f.phase === 'done') return;

  if (f.phase === 'wait') {
    if (!(j.plan.struggle > 0)) { giveKey(f); return; }
    const step = dt * PACE;
    if (j.t < HOLD - 0.005) {
      if (!f.key && aboard(j) && !pressed(j.ctx, j.v, false)) takeKey(f);
      j.rate = j.t > 0 && j.t + step > HOLD ? (HOLD - j.t) / step : 1;
      return;
    }
    if (broken(j) || pressed(j.ctx, j.v, false)) { j.plan.struggle = 0; drop(f); return; }
    start(f);
    return;
  }

  if (f.phase === 'on') {
    if (broken(j)) { free(f, true); return; }
    if (pressed(j.ctx, j.v, false)) { free(f, true); return; }
    j.rate = 0;
    const gas = Math.max(0, Math.min(1, j.ctx.input?.axis?.('back', 'forward') ?? 0));
    f.mash = Math.max(0, f.mash - EBB * dt);
    f.lean += (f.mash - f.lean) * (1 - Math.exp(-10 * dt));
    const gain = Math.min(f.most, 1 + Math.max((PUSH - 1) * gas, (MASH - 1) * f.mash));
    j.held += dt;
    f.u = Math.min(1, f.u + (dt * gain) / f.len);
    const w = swayAt(f.ends, f.u), rise = ease(j.held / RISE);
    j.sway = w + (1 - w) * LEAN * f.lean * rise;
    j.struggle = f.peak * rise;
    const due = Math.min((f.ends.length + 1) / 2, Math.floor((f.u * f.ends.length + 1.5) / 2));
    if (f.tugs < due) { f.tugs = due; tell(j, 'tug'); }
    if (f.u >= 1 - 1e-6) { j.sway = 1; free(f, false); }
    return;
  }

  if (f.cut) f.since += dt;
  const k = 1 - ease(f.since / FALL);
  j.struggle = f.s0 * k; j.sway = f.w0 * k;
  if (f.since >= FALL) { j.struggle = j.sway = 0; f.phase = 'done'; }
}
