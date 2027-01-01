
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { damageReport, type DamageReport } from '../../vehicles/wreck/api.ts';
import { CAR } from '../graph.ts';
import { clamp } from '../path.ts';
import type { Agent } from '../sim.ts';

const CRAWL = 6;

type Harm = Pick<DamageReport, 'wheels' | 'tyres' | 'engine'>;
export interface Hobble { share: number; top: number; hazard: boolean }
interface Held extends Hobble { v: Vehicle; health: number; calls: number }

const held = new WeakMap<Agent, Held>();
let any = false;
const ramp = (x: number, a: number, b: number) => clamp((x - a) / (b - a), 0, 1);

export function hobbleOf(health: number, d: Harm | null): Hobble | null {
  let bent = 0, flat = 0;
  if (d) for (let i = 0; i < 4; i++) { bent = Math.max(bent, d.wheels[i] || 0); flat = Math.max(flat, d.tyres[i] || 0); }
  const ill = Math.max(ramp(health, 90, 62), ramp(bent, 0.1, 0.6), d ? ramp(d.engine || 0, 0.08, 0.35) : 0);
  const rim = ramp(flat, 0.3, 0.8);
  if (ill < 0.1 && rim <= 0) return null;
  return {
    share: 1 - Math.max(0.35 * ill, 0.4 * rim),
    top: Math.min(24 - 15 * ill, 24 - 17 * rim),
    hazard: Math.max(ill, rim) >= 0.5,
  };
}

export function hobble(ctx: Ctx, a: Agent, v: Vehicle) {
  if (a.cls !== CAR || v.kind === 'bus' || v.owner !== 'traffic' || a.cruising || a.siren) return;
  if ((ctx.services as { takedown?: { of?(v: Vehicle): unknown } }).takedown?.of?.(v)) return;
  const k = hobbleOf(v.health, damageReport(v));
  if (!k) return;
  held.set(a, { ...k, v, health: v.health, calls: 0 });
  any = true;
}

function current(a: Agent): Held | undefined {
  const k = held.get(a);
  if (!k) return;
  const { v } = k;
  if (v.health !== k.health || ++k.calls > 30) {
    k.calls = 0; k.health = v.health;
    const now = hobbleOf(v.health, damageReport(v));
    if (!now) { held.delete(a); return; }
    k.share = now.share; k.top = now.top; k.hazard = now.hazard;
  }
  return a.trip?.urgent || a.siren ? undefined : k;
}

export function hobbled(a: Agent, v: number) {
  if (!any) return v;
  const k = current(a);
  if (!k) return v;
  const pace = a.trip?.speed || a.lane.edge.speed * a.pace;
  return Math.min(v, Math.max(CRAWL, Math.min(pace * k.share, Math.max(k.top, pace * 0.5))));
}

export const hobbling = (a: Agent) => any && !!current(a)?.hazard;
