

export const START = 1.5;
export const STUCK = 8;
export const LIMIT = 15;

export class Choice {
  kept = false;
  private ready: number | undefined;
  private idle: number | undefined;

  givesUp(t: number, loading: boolean, loaded: boolean, _left: number | null = null, _held: number | null = null, sure = true) {
    if (loaded) {
      this.idle = undefined;
      this.ready ??= t;
      return t - this.ready > STUCK;
    }
    this.ready = undefined;
    if (!loading) { this.idle ??= t; return t - this.idle > START; }
    this.idle = undefined;
    if (t > LIMIT) return true;
    if (sure) this.kept = true;
    return false;
  }
}
