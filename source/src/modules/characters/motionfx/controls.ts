import { Intent } from '../locoroot/intent.ts';
import { clamp } from './pose.ts';
import type { Riding } from './rider.ts';

export interface V3 { x: number; y: number; z: number }
type Target = V3 | (() => V3 | null | undefined);
const ok = (p: V3 | null | undefined): p is V3 => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const num = (v: number | undefined, d: number) => (v !== undefined && Number.isFinite(v) ? v : d);

export interface Happening { id: number; x: number; y: number; z: number; until: number; reach: number; alarm: boolean; follow?: V3; up?: number; hit?: { x: number; z: number; k: number } }
export const WORLD = {
  alive: false, time: 0, count: 0,
  rich: true,
  hero: null as V3 | null, heroSpeed: 0,
  scripted: false,
  hurt: null as Happening['hit'] | null,
  riding: null as Riding | null,
  happenings: [] as Happening[],
  refresh: () => {},
};

export class Controls {
  turn = 0; accel = 0;
  steered = 0;
  intent: Intent | null = null;
  look: Target | null = null;
  near = false;
  partner: V3 | null = null;
  blow: { x: number; z: number; k: number } | null = null;

  lean(turn: number, accel?: number) {
    this.turn = clamp(num(turn, 0), -1, 1); this.accel = clamp(num(accel, 0), -1, 1); this.steered = 0.3;
  }
  steer(speed: number | null, turn?: number) { (this.intent ??= new Intent()).steer(speed, turn); }
  lookAt(p: Target | null) { this.look = typeof p === 'function' ? p : ok(p) ? { x: p.x, y: p.y, z: p.z } : null; }
  target(): V3 | null {
    if (typeof this.look !== 'function') return this.look;
    const p = resolve(this.look);
    if (!p) this.look = null;
    return p;
  }
  impact(from: V3, strength?: number) {
    const k = clamp(num(strength, 0.6), 0, 1);
    if (Number.isFinite(from?.x) && Number.isFinite(from?.z) && k > 0) this.blow = { x: from.x, z: from.z, k: Math.max(k, this.blow?.k ?? 0) };
  }
}

export function resolve(get: () => V3 | null | undefined): V3 | null {
  try { const p = get(); return ok(p) ? p : null; } catch { return null; }
}
