
const KEY = 'hud.exits';
export const LESSONS = 3;
export const SHOWN = 6;

export class ExitLesson {
  private flags: Record<string, unknown>;
  private car: unknown = null;
  private left = SHOWN;
  constructor(flags: Record<string, unknown>) { this.flags = flags; }

  due(car: unknown, moving: boolean, dt: number) {
    const done = Number(this.flags[KEY]) || 0;
    if (car !== this.car) {
      if (this.car && done < LESSONS) this.flags[KEY] = done + 1;
      this.car = car || null; this.left = SHOWN;
    }
    if (!this.car || !moving || (Number(this.flags[KEY]) || 0) >= LESSONS || this.left <= 0) return false;
    this.left -= dt;
    return true;
  }
}
