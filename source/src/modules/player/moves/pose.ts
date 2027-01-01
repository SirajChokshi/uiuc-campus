import type { Anim, Character } from '../../characters/api.ts';

export class Pose {
  private c: Character;
  private on = false;
  constructor(c: Character) { this.c = c; }

  once(anim: Anim, seconds: number) {
    const ok = (this.c.oneShot?.(anim, { seconds, upper: false }) ?? 0) > 0;
    this.on ||= ok;
    return ok;
  }

  cancel() {
    if (this.on) this.c.oneShot?.(null);
    this.on = false;
  }
}
