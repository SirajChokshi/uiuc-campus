import type { Agent } from '../agent.ts';
import { calm, type Crowd } from '../reactions/crowd.ts';
import { bumpLevel, mindOf } from '../reactions/mind.ts';

const SQUARE = 0.24;
const GRAZE = 0.38;
const CLEAR = 0.62;

const SKIP = new Set(['fight', 'shove', 'rise']);

export function missBy(dx: number, dz: number, vx: number, vz: number, ox: number, oz: number) {
  const sp = Math.hypot(vx, vz) || 1, ux = vx / sp, uz = vz / sp;
  const ahead = dx * ux + dz * uz, off = dz * ux - dx * uz;
  if (ahead <= 0) return Math.hypot(dx, dz);
  const t = ahead / Math.max(sp * 0.5, sp - (ox * ux + oz * uz));
  return Math.abs(off + 0.5 * (oz * ux - ox * uz) * t);
}

export function feltPace(sp: number, on: number, miss: number) {
  if (miss <= SQUARE) return sp;
  const k = 1 - 0.4 * Math.min(1, (miss - SQUARE) / (GRAZE - SQUARE));
  return Math.max(sp * k, Math.min(sp, 2.45 / (0.45 + 0.55 * on)));
}

export function felt(c: Crowd, a: Agent, dx: number, dz: number, sp: number, on: number) {
  const level = bumpLevel(sp, on);
  if (!level) return sp;
  const f = c.f, miss = missBy(dx, dz, f.vx, f.vz, a.velocity.x, a.velocity.z);
  if (miss < GRAZE) return feltPace(sp, on, miss);
  if (miss >= CLEAR) return 0;
  const k = a.mind?.act?.kind;
  if (!calm(a.state) || (k && SKIP.has(k))) return 0;
  const m = mindOf(a);
  if (c.now - m.bumped > 30) m.bumps = 0;
  if (m.bumps >= 1.5 && level !== 'brush' && a.state !== 'sit' && a.state !== 'cross') return 2.3 / (0.45 + 0.55 * on);
  m.bumped = c.now; m.bumps += 0.4;
  c.gaze(a, f, 1.2);
  if (a.state !== 'sit') c.cue(a, null, sp > 3 ? 0.35 : 0.2);
  if (sp > 3 && !k && c.rng() < 0.3 && c.every('graze', 8)) c.say(a, 'sorry', 'greet');
  return 0;
}
