
import type { Ctx } from '../../../../core/types.ts';
import type { Takedown, TakedownService, Vehicle } from '../../../vehicles/api.ts';
import { bodyOf, gapBetween, type Body, type Bout } from '../../../vehicles/takedown/core.ts';
import type { Fair } from '../../../vehicles/takedown/damage-cost.ts';
import { judge, type Watch } from '../../../vehicles/takedown/hold-judge.ts';
import { Scan } from '../../../vehicles/takedown/hold-scan.ts';

interface Worn { start: number; stage: number; broken: Set<string>; fair: Fair }

export interface Carried { integrity: number; pace: number; at: number; worn: Worn | null }

function inside(svc: TakedownService, td: Takedown) {
  const list = (svc as unknown as { list?: unknown }).list;
  const b = list instanceof Map ? (list.get(td.target) as Bout | undefined) : undefined;
  const w = b?.handle === td ? (b.mem?.damage as Worn | undefined) : undefined;
  return b && w && typeof w.start === 'number' && w.broken instanceof Set && w.fair ? { b, w } : null;
}

export function carry(svc: TakedownService, td: Takedown, now: number): Carried {
  const i = inside(svc, td), out: Carried = { integrity: td.integrity, pace: td.pace, at: now, worn: null };
  if (i) {
    const { b, w } = i, f = w.fair;
    out.worn = { start: w.start, stage: w.stage, broken: new Set(w.broken), fair: { ...f, at: f.at - b.t, until: f.until - b.t } };
  }
  return out;
}

export function resume(svc: TakedownService, td: Takedown, k: Carried, now: number, toughness: number) {
  if (k.integrity >= 1) return;
  const i = inside(svc, td), w = k.worn;
  if (!i || !w) { td.hurt((1 - k.integrity) * toughness); return; }
  const shift = i.b.t - Math.max(0, now - k.at);
  i.b.integrity = k.integrity; i.b.pace = k.pace;
  i.w.start = w.start; i.w.stage = w.stage; i.w.broken = new Set(w.broken);
  i.w.fair = { ...w.fair, at: w.fair.at + shift, until: w.fair.until + shift };
}

export class PinProbe {
  private scan = new Scan();
  private me = {} as Body;
  private foe = {} as Body;
  private seen: Watch[] = [];
  private bout: Bout;
  private broken = false;

  constructor(ctx: Ctx) {
    this.bout = { ctx, foes: [this.foe], me: this.me, t: 100, opts: {}, mem: {} } as unknown as Bout;
  }

  holds(target: Vehicle, by: Vehicle) {
    if (this.broken) return false;
    try { return this.probe(target, by); } catch (e) { this.broken = true; console.warn('[police] pin probe', e); return false; }
  }

  private probe(target: Vehicle, by: Vehicle) {
    const b = this.bout, t = bodyOf(target, this.me), a = bodyOf(by, this.foe);
    t.vx = t.vz = t.speed = a.vx = a.vz = a.speed = 0;
    const dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.1) return false;
    a.fx = dx / d; a.fz = dz / d;
    const x0 = a.x, z0 = a.z;
    let lo = 0, hi = d;
    for (let i = 0; i < 12; i++) {
      const s = (lo + hi) / 2;
      a.x = x0 + a.fx * s; a.z = z0 + a.fz * s;
      if (gapBetween(a, t).gap > 0.1) lo = s; else hi = s;
    }
    a.x = x0 + a.fx * lo; a.z = z0 + a.fz * lo;
    b.target = target; b.t += 2;
    this.seen.length = 0;
    this.scan.look(b);
    return !!judge(b, this.scan, this.seen, { held: null, player: true, rolling: false });
  }
}
