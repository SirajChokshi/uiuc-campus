import type { Building, Polygon } from '../../../core/data.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Plan } from '../plan.ts';

export interface Both {
  hero: { spec: HeroSpec };
  live: { plan: Plan; y: number; R: { b: Building; L: { kind?: string } }; info: { level: number } };
  wells: { poly: Polygon; lo: number; hi: number }[];
  also?: { plan: Plan; y: number; R: { b: Building; L: { kind?: string } } };
}

let now: Both | null = null, turn = 0;
export const bothSides = () => now;
export const bothTurn = () => turn;
let beyond: Beyond | null = null;
export interface Beyond { live: Both['live']; wells: Both['wells'];   also?: Both['live'] }
export const beyondSide = () => beyond;
const turned = () => {
  turn++;
  const light = (globalThis as { __inlight?: { carved?: unknown } }).__inlight;
  if (light) light.carved = {};
};
export function setBoth(b: Both | null) {
  if (!b && !now) return;
  now = b;
  turned();
}
export function setBeyond(b: Beyond | null) {
  if (!b && !beyond) return;
  beyond = b;
  turned();
}
