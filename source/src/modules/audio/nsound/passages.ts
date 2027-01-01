

const PATIENCE = 20;

export class Passages {
  private began = -Infinity;
  private between = false;

  heard(name: string, placed: boolean, inside: boolean, now: number) {
    if (inside && !placed && (name === 'door_metal' || name === 'elevator_ding')) { this.began = now; this.between = false; }
  }
  left(now: number) { this.between = now - this.began < PATIENCE; return this.between; }
  entered(now: number) { const was = this.between && now - this.began < PATIENCE; this.done(); return was; }
  moved() { if (!this.between) this.done(); }
  private done() { this.began = -Infinity; this.between = false; }
}
