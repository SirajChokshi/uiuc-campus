
export const GRACE = 6, THROWN = 9.5;
export const PLAY = 150;
export const BUDGET = 110;
export const HURRY = 15.5;
const TRIM = 0.1, TRIM_MAX = 8;
const RACING = 18;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Grit {
  banked = 0;
  lost = 0;
  given = 0;
  seen = 0;
  private t = 0;
  private over = 0;
  private peak = 0;

  watch(dt: number, gap: number, mine: number) {
    this.t += dt;
    mine = Math.max(0, mine);
    this.seen += (mine - this.seen) * Math.min(1, dt * (mine > this.seen ? 1.5 : 0.5));
    const idle = gap > -40 ? clamp(1 - (mine - 2) / 5, 0, 1) : 0;
    if (this.t > 1.5 || mine > 4) this.lost = Math.max(0, this.lost + (idle > 0 ? idle : -0.08) * dt);
    else if (idle > 0) this.lost += idle * dt * 0.5;
    let want = this.lost > GRACE ? clamp((this.lost - GRACE) / (THROWN - GRACE), 0, 1) * Math.min(90, 50 + (this.lost - GRACE) * 6) : 0;
    const extra = gap - PLAY;
    this.over = extra > 0 ? this.over + dt : 0;
    if (this.over > 1.5) want = Math.max(want, Math.min(80, 30 + extra * 0.5) * clamp(extra / 40, 0, 1));
    if (want > this.peak) { this.banked += want - this.peak; this.peak = want; }
  }
  get firm() { return this.banked >= 1; }
  hold(g: number) { return this.firm ? Math.max(g + this.banked, this.banked * 0.7) : g; }
  trim() { this.banked = Math.max(0, this.banked - Math.min(TRIM_MAX, this.banked * TRIM)); }
  spend(dt: number, v: number, c: number) { if (v < c && !this.firm) this.given += (c - v) * dt; }
  get spent() { return this.given >= BUDGET; }
  get slack() { return this.spent ? 0.85 : 0.7; }
  defend(v: number, gap: number, want: number) {
    if (!this.firm) return this.lost > 2.5 && this.seen < 6 ? Math.max(v, RACING) : v;
    const hold = Math.max(RACING, Math.min(this.seen, 26) + 1), need = Math.max(HURRY, hold + clamp((want - gap) * 0.3, -3, 10));
    return Math.max(v, v + (need - v) * clamp(this.banked / 12, 0, 1));
  }
}
