const SPRINT = 5.2;
const CARRIED = 0.8;

export class Charge {
  private at = -9;

  tick(player: object, speed: number, still: boolean, now: number) {
    const p = player as { sprintLatch?: boolean; exhausted?: boolean };
    if (!still) this.at = -9;
    else if (p.sprintLatch && !p.exhausted && speed > SPRINT) this.at = now;
  }
  on(now: number) { return now - this.at < CARRIED; }
  spend() { this.at = -9; }
}
