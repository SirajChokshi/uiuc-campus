import type { V3 } from '../../../core/physics.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import { driveHint } from '../keys-camera/words.ts';
import { clamp } from './math.ts';

const HOLD = 0.2;

export class HoldKey {
  private t = -1;
  looking = false;

  press() { this.t = 0; this.looking = false; }
  cancel() { this.t = -1; this.looking = false; }

  split(back: boolean, cancelled = false) {
    const tap = this.t >= 0 && !cancelled;
    this.t = -1;
    this.looking = back && !cancelled;
    return tap;
  }

  update(dt: number, down: boolean, cancelled = false) {
    if (this.t < 0) return false;
    if (cancelled) { this.cancel(); return false; }
    if (!down) { const tap = !this.looking; this.cancel(); return tap; }
    if ((this.t += dt) >= HOLD) this.looking = true;
    return false;
  }
}

const FLAT: Partial<Record<VehicleKind, boolean>> = { bus: true, firetruck: true, truck: true };

export function mount<T extends V3>(out: T, kind: VehicleKind, size: V3, seat: V3 | undefined, axle: number, ahead = true): T {
  const half = size.z / 2, seatY = seat?.y ?? size.y * 0.35, seatZ = seat?.z ?? 0;
  out.x = 0;
  if (kind === 'bike' || kind === 'scooter') {
    out.y = seatY + 0.68; out.z = ahead ? clamp(seatZ - 0.38, -half, half) : seatZ + 0.45;
  } else if (FLAT[kind]) {
    out.y = clamp(Math.max(seatY + 0.9, size.y * 0.62), 1.8, size.y - 0.5);
    out.z = ahead ? -half - 0.2 : half + 0.25;
  } else if (ahead) {
    const low = kind === 'sports' ? 0.08 : 0;
    out.y = clamp(seatY + (size.y - seatY) * 0.78 + low, size.y * 0.7, size.y - 0.02);
    out.z = clamp(Math.min(seatZ - 0.95, axle + 0.3), -half + 0.5, seatZ - 0.6);
  } else {
    out.y = clamp(size.y * 0.95, 1.1, 3);
    out.z = Math.min(half + 0.1, seatZ + (half - seatZ) * 0.85);
  }
  return out;
}

export const lookBackHint = (pad: boolean) => driveHint() || (pad ? 'Press the right stick to change camera. Hold it to look behind.' : 'C changes camera. Hold C to look behind.');
