import type { HeroSpec } from '../hero-spec.ts';
import { climbed, offStair } from '../hero-stairs.ts';

const TAKEN = 0.12, ON = 0.5;

export function behindStair(spec: HeroSpec, was: number, to: number, toY: number, wasY: number, p: { x: number; y: number; z: number }) {
  let other = false;
  for (const k of spec.stairs) {
    const [from, end] = k.at.level === was ? [k.at, k.to] : [k.to, k.at];
    if (from.level !== was || offStair(spec, k, p.x, p.z) > ON) continue;
    const up = climbed(k, was, p.y), rise = Math.abs(end.y - from.y);
    if (up <= TAKEN || up > rise + 0.3) continue;
    if (end.level === to) return false;
    if ((end.y - from.y) * (toY - wasY) < 0 || (toY - end.y) * (end.y - from.y) > 0) other = true;
  }
  return other;
}
