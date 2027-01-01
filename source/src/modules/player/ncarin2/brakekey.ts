const MOVING = 0.5;
const GRACE = 1.2;

interface Driven { kind: string; speed: number; driver?: string }

export class BrakeKey {
  private braking = false;
  private left = 0;

  filter(f: number, r: number, v: Driven | null, pad: boolean, dt: number) {
    if (v) {
      this.left = 0;
      if (f >= 0 || pad || v.driver !== 'player' || v.kind === 'bike' || v.kind === 'scooter') this.braking = false;
      else if (v.speed > MOVING) this.braking = true;
      return f;
    }
    if (this.braking) { this.braking = false; this.left = GRACE; }
    if (this.left <= 0) return f;
    this.left -= dt;
    if (f >= 0 || r || pad) { this.left = 0; return f; }
    return 0;
  }
}
