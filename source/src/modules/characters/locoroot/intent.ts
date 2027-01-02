import { clamp } from '../motionfx/pose.ts';

const num = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? v : 0);

let source: (() => void) | null = null;
export function offerMoves(load: (() => void) | null) { source = load; }

export interface Overlaid {
  readonly aloft: boolean;
  readonly airborne: boolean;
  readonly landed: number;
}

export class Intent {
  left = 0;
  speed = 0; turn = 0;
  brace = 0;
  keepRun = false;

  steer(speed: number | null, turn?: number) {
    if (source) { const go = source; source = null; go(); }
    this.left = speed === null ? 0 : 0.25;
    this.speed = clamp(num(speed), 0, 15); this.turn = clamp(num(turn), -3.6, 3.6);
  }
}
