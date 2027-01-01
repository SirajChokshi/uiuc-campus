import type { V3 } from '../../../core/physics.ts';
import { BLOWS, strikeOf, type Strike } from '../entry-attack/blows.ts';
import { holdOf } from '../entry-struggle/control.ts';
import { MOVES, VARIANTS, type Move } from '../melee/rules.ts';
import type { Probe } from './probe.ts';

export interface Elbows { left: number; right: number }
const LOOK = 1.8;

export function elbows(P: Probe, from: V3, to: V3, low = false): Elbows {
  const d = Math.hypot(to.x - from.x, to.z - from.z) || 1, dx = (to.x - from.x) / d, dz = (to.z - from.z) / d;
  const back = Math.max(0, d - 0.9), at = { x: from.x + dx * back, y: from.y, z: from.z + dz * back };
  const mid = { x: at.x + dx * 0.4, y: from.y, z: at.z + dz * 0.4 };
  const side = (s: number) => {
    const rx = -dz * s, rz = dx * s;
    let r = Math.min(P.free(at, rx, rz, LOOK, 1.35), P.free(mid, rx, rz, LOOK, 1.35));
    if (low) r = Math.min(r, P.free(mid, rx, rz, LOOK, 1.0));
    else { const t = P.free(at, rx, rz, 1.2, 0.7); if (t < 1.2) r = Math.min(r, t + 0.4); }
    return r;
  };
  return { right: side(1), left: side(-1) };
}

function cramped(m: Move, e: Elbows) {
  if (Math.abs(m.across) < 0.3) return false;
  const from = m.across > 0 ? e.left : e.right, into = m.across > 0 ? e.right : e.left;
  const big = m.name === 'haymaker' ? 1.2 : m.heavy ? 1.05 : m.zone === 'body' ? 0.75 : 1;
  return from < 1.1 * big || into < 0.7 * big || e.left + e.right < 2.7 * big;
}

const [QUICK] = VARIANTS;
const DRIVE: Move = { ...MOVES.cross, windup: 0.08, impact: 0.2, chain: 0.5, recover: 0.46, total: 0.7, damage: MOVES.uppercut.damage, poise: MOVES.uppercut.poise, force: 0.9, stop: 0.12, push: 0.8, heavy: true };

export function mine(m: Move, e: Elbows, last: Move | null, r: number): Move {
  if (!cramped(m, e)) return m;
  if (m.name === 'haymaker') return m;
  if (r > (m.zone === 'body' ? 0.7 : 0.93)) return m;
  if (m.heavy) return last?.clip === 'cross' || r < 0.3 ? MOVES.uppercut : DRIVE;
  const left = last ? last.clip !== 'jab' : m.across > 0;
  const s = left ? MOVES.jab : r < 0.45 ? MOVES.cross : QUICK;
  return { ...s, damage: m.damage, poise: m.poise, force: Math.max(s.force, m.force), push: Math.max(s.push, m.push) };
}

export function theirs(m: Move, e: Elbows, last: Move | null, counter: boolean, r: number): Move {
  const was = strikeOf(m);
  if (!was || holdOf(m) || was.kind === 'breaker' || !cramped(m, e)) return m;
  if (r > (m.zone === 'body' ? 0.7 : 0.93)) return m;
  let b: Strike;
  if (was.kind === 'haymaker') b = BLOWS.uppercut;
  else if (counter) b = BLOWS.counter;
  else if (m.heavy) b = BLOWS.uppercut;
  else if (last?.clip === 'enemy_jab' && was.kind !== 'body' && !cramped(BLOWS.body, e) && r < 0.5) b = BLOWS.body;
  else b = BLOWS.straight;
  const out: Strike = { ...b, damage: m.damage * 0.97, force: Math.max(b.force, m.force * 0.9), pace: Math.max(b.pace, was.pace * (was.kind === 'haymaker' ? 0.85 : 0.95)) };
  return out;
}
