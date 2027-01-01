import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../api.ts';

export interface Chase { integrity: number; state: string; seized?: boolean; pace?: number; down?: boolean; hold?: number; cause?: string | null }
interface Service { of?(v: Vehicle): Chase | null; list?: Map<Vehicle, { opts?: { feedback?: boolean } }> }

const service = (ctx: Ctx | undefined) => (ctx?.services as { takedown?: Service } | undefined)?.takedown;

export const chaseOf = (ctx: Ctx | undefined, v: Vehicle): Chase | null => service(ctx)?.of?.(v) ?? null;

export const handled = (k: Chase) => !!k.seized || k.state === 'spinning' || k.state === 'held' || (k.hold ?? 0) > 0;

export function chaseSmokes(ctx: Ctx | undefined, v: Vehicle) {
  const s = service(ctx);
  if (!s?.of?.(v)) return false;
  return !(s.list instanceof Map && s.list.get(v)?.opts?.feedback === false);
}

export const chaseWear = (k: Chase) => (k.down && (k.cause === 'wreck' || k.cause === 'pit') ? Math.min(k.integrity, 0.1) : k.integrity);

export const LAST_SLIDE = 1.4;

interface Bus { on(name: string, fn: (e: { target: Vehicle }) => void): () => void }

export function followChases(ctx: Ctx, began: (v: Vehicle) => void, spun: (v: Vehicle) => void) {
  const bus = ctx.events as unknown as Bus;
  const a = bus.on('takedown:engaged', (e) => { if (e?.target) began(e.target); });
  const b = bus.on('takedown:pit', (e) => { if (e?.target) spun(e.target); });
  return () => { a?.(); b?.(); };
}
