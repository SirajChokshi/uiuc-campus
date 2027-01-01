import { INDOOR_JOG, JOG } from '../feel/drive.ts';

interface Runner { sprintLatch?: boolean; readonly exhausted?: boolean; readonly indoors?: boolean }
interface Fight { readonly fleeing: boolean; readonly target: unknown }

const CHARGE = -0.6;

function latched(player: object, pace: number) {
  const p = player as Runner;
  return !!p.sprintLatch && !p.exhausted && pace > (p.indoors ? INDOOR_JOG : JOG) + 0.05;
}

export const sprintsOn = (player: object, pace: number, guarding: boolean, fleeing: boolean, k: number) =>
  !guarding && (fleeing || k > CHARGE) && latched(player, pace);

export const runsOff = (player: object, pace: number, fight: Fight) => fight.fleeing && !fight.target && latched(player, pace);

const EARLY = 0.6;

export class Tapped {
  private on = false;
  private wait = 0;
  read(player: object, input: { usingPad?: boolean; pressed?(a: 'sprint'): boolean }, pace: number, guarding: boolean, dt: number) {
    const p = player as Runner;
    if (!guarding || !input.usingPad) { this.on = false; this.wait = 0; return false; }
    if (input.pressed?.('sprint')) { this.on = true; this.wait = pace > 0 ? 0 : EARLY; }
    if (!this.on) return false;
    if (this.wait > 0) {
      if (pace > 0) { this.wait = 0; if (!p.exhausted && p.sprintLatch === false) p.sprintLatch = true; return !p.exhausted; }
      if ((this.wait -= dt) <= 0) this.on = false;
      return false;
    }
    if (!p.sprintLatch) this.on = false;
    return this.on && latched(p, pace);
  }
}
