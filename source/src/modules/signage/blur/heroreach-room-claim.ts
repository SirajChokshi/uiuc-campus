
import type { Fixtures } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import { roomDepth } from './heroreach-room.ts';

export interface Lent { fronts: { slot: number }[] }
type Lender = { shopGlassHost?: () => Lent | null };

function lender(): Lender | undefined {
  try { return Object.values(import.meta.glob<Lender>('../glass/fronts.ts', { eager: true }))[0]; } catch {
    return undefined;
  }
}
const lent = lender();

function declares(f: Frontage, list: Fixtures, shared: boolean) {
  if ((f.back ?? 0.1) >= 1 || f.style.scene === 'garage') return false;
  const pin = list.pins.get(f)?.find((p) => p.fx.kit?.type === 'storefront');
  if (pin) return roomDepth(pin.fx) > 0;
  return shared && !f.ctl?.wrap && [...list.uses(f, 0)].some((fx) => !fx.oneOff && roomDepth(fx) > 0);
}

export function claimRooms(fronts: readonly Frontage[], list: Fixtures, host: Lent | null | undefined = lent?.shopGlassHost?.()) {
  if (!host?.fronts || !list.all.some((fx) => roomDepth(fx) > 0)) return;
  const shared = list.all.some((fx) => !fx.oneOff && roomDepth(fx) > 0);
  host.fronts = host.fronts.filter((l) => { const f = fronts[l.slot - 1]; return !f || !declares(f, list, shared); });
}
