const ONSET = 0.22;

export class Onset {
  private t = 9;
  private first = 0;
  fresh = false;
  turn = 0;

  reset() { this.t = 9; this.first = 0; this.fresh = false; }

  hear(was: boolean, before: number, want: number, turn: number, dt: number) {
    this.fresh = false; this.turn = turn;
    if (want < 1.2) { this.t = 9; return; }
    if (!was && before < 1.2 && want < 2.4) { this.t = 0; this.first = turn; return; }
    this.t += dt;
    if (want < 2.4 || this.t > ONSET) return;
    this.t = 9; this.fresh = true;
    const wide = Math.abs(turn), first = Math.abs(this.first);
    if (this.first * turn <= 0) return;
    if (first > 2.07 && wide > 1.5 && wide <= 2.07) this.turn = Math.sign(turn) * 2.1;
    else if (first >= 1.1 && first <= 2.07 && wide > 0.4 && wide < 1.15) this.turn = Math.sign(turn) * 1.15;
  }
}
