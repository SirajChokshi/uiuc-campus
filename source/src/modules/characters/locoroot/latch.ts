import { SPRINT_BUTTON } from '../../player/keys-fight/sprint.ts';

export const EARLY = 0.4;

interface Pad {
  usingPad: boolean; blocked: boolean;
  pad: { buttons: readonly { pressed: boolean }[] } | null;
  pressed(a: 'sprint'): boolean;
}

export class EarlySprint {
  private wait = 0;

  step(latched: boolean, input: Pad, moving: boolean, able: boolean, winded: boolean, dt: number): boolean {
    if (!input.usingPad || winded) { this.wait = 0; return false; }
    if (!able || input.blocked) this.wait = 0;
    const clicked = input.pressed('sprint');
    if (moving) {
      const kept = this.wait > 0;
      this.wait = 0;
      return latched || clicked || kept;
    }
    const early = clicked && able && !input.pad?.buttons[SPRINT_BUTTON]?.pressed;
    this.wait = early ? EARLY : Math.max(0, this.wait - dt);
    return false;
  }
}
