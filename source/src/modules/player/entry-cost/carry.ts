const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Carry {
  private rel: number | null = null;

  began(rel: number | null) { this.rel = rel; }
  watch(rel: number | null) { if (this.rel !== null && (rel === null || Math.abs(wrap(rel - this.rel)) > 0.5)) this.rel = null; }
  get on() { return this.rel !== null; }
}

export const relOf = ([wx, wz, ws]: readonly [number, number, number], view: number) => (ws > 0 ? wrap(Math.atan2(-wx, -wz) - view) : null);
