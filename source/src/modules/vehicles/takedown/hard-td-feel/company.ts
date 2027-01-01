import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../api.ts';
import type { HitKind, TakedownCause } from '../api.ts';
import type { Bout } from '../core.ts';

interface Bus { on(name: string, f: (e: any) => void): (() => void) | undefined }

export const SAME_BLOW = 0.25;
export const PATIENCE = 0.22;
export const HANDOVER = 1.8;

export const topsUp = (now: number, struck: number) => now - struck <= SAME_BLOW;

export const idleKnock = (b: Bout, kind: HitKind, damage: number) => kind !== 'pit' && !(damage >= 0.01) && (b.state === 'held' || b.state === 'spinning');

export function echoed(name: string, force: number) {
  const k = Math.min(1, Math.max(0, (force - 1.5) / 16));
  switch (name) {
    case 'hit_plastic': return k < 0.4;
    case 'hit_mass': return k > 0.2;
    case 'hit_debris': return k > 0.35;
    case 'hit_sideswipe': return true;
    default: return false;
  }
}

export const toldElsewhere = (b: Bout, cause: TakedownCause) => cause === 'surrender' && b.opts.tag === 'pursuit';

export const closingSpan = (b: Bout) => (b.opts.tag === 'pursuit' ? HANDOVER : 0);

export function searching(b: Bout) {
  if (b.opts.tag !== 'police') return false;
  const P = (b.ctx.services as { police?: { searching?: boolean; level?: number } }).police;
  return !!P && (!!P.searching || P.level === 0);
}

export class Company {
  private b: Bout;
  private off: (() => void)[] = [];
  private shed = -9;
  fled = false;

  constructor(b: Bout, fled: () => void, guard: (f: () => void) => void) {
    this.b = b;
    const bus = b.ctx.events as unknown as Bus;
    const on = (name: string, f: (e: any) => void) => { const off = bus.on(name, (e) => { if (e) guard(() => f(e)); }); if (typeof off === 'function') this.off.push(off); };
    on('vehicle:blow', (e: { vehicle: Vehicle; amount: number }) => { if (e.vehicle === b.target && e.amount >= 0.25) this.shed = b.ctx.time; });
    if (b.opts.tag === 'pursuit') on('pursuit:bail', (e: { vehicle: Vehicle }) => { if (e.vehicle === b.target) { this.fled = true; fled(); } });
  }

  get threw() { return this.b.ctx.time - this.shed < 0.5; }

  close() { for (const f of this.off) f(); this.off.length = 0; }
}

export function untilShiftEnds(ctx: Ctx, clear: () => void): () => void {
  const off = (ctx.events as unknown as Bus | undefined)?.on?.('pursuit:end', clear);
  return typeof off === 'function' ? off : () => {};
}
