
export type Phase = 'whole' | 'glimpse' | 'shut';

export const HOLD = 1.2, AGAIN = 2;
const ONWARD = 0.4;
const LITTLE = 0.2;
export const LEAVING = 4, AT_DOOR = 2.2;
const DETAIL = 3.5;
const LEAD = 1.1;
const HEADING = 0.7;
export const FAR = 22;
const CLIMB = 4;
export const UNSEEN = 0.08;
export const DWELL = 1.2, PATIENCE = 0;
export const DOWN = 1.5, UP = 0.5;

export function reach(dx: number, dy: number, dz: number) {
  const flat = Math.hypot(dx, dz), up = Math.abs(dy);
  return up < 1.5 ? flat : flat + up * CLIMB;
}

export class Policy {
  phase: Phase = 'whole';
  detail = 1;
  age = 0;
  closing = 0;
  private hold = HOLD;
  private unseen = 0;
  private last = NaN;
  private armed = false;
  private easing = false;
  private spent = 0;

  reset() { this.phase = 'whole'; this.detail = 1; this.age = this.unseen = this.closing = 0; this.hold = HOLD; this.last = NaN; this.armed = this.easing = false; this.spent = 0; }

  get hidden() { return this.unseen > 0; }

  step(dt: number, d: number, seen: number): Phase {
    this.age += dt;
    if (dt > 0 && this.last === this.last) this.closing += (Math.max(-10, Math.min(10, (this.last - d) / dt)) - this.closing) * Math.min(1, dt * 6);
    this.last = d;
    const blind = seen <= UNSEEN;
    this.unseen = blind ? this.unseen + dt : 0;
    if (d > AT_DOOR + 1.5) this.armed = true;
    if (this.spent && d > this.spent + 1.5) this.spent = 0;

    if (this.phase === 'whole') {
      if (d < LEAVING && this.closing > HEADING && this.age < 6) this.hold = Math.max(this.hold, this.age + 1);
      if (this.age >= this.hold || (this.hold === HOLD && this.age > ONWARD && this.closing < -HEADING && (d > 2.5 || seen < LITTLE)) || (d > FAR && blind)) {
        const shut = this.unseen > DWELL;
        this.turn(shut ? 'shut' : 'glimpse'); this.armed = d > AT_DOOR + 1.5; this.easing = shut; this.spent = d < LEAVING ? d : 0;
      }
    } else if ((this.closing > HEADING && (d < LEAVING || (d < 9 && d - this.closing * LEAD < AT_DOOR)) && (!this.spent || d < this.spent - Math.min(1, this.spent * 0.25))) || (this.armed && d < AT_DOOR)) {
      this.turn('whole'); this.hold = AGAIN;
    } else if (this.phase === 'glimpse') {
      if (this.unseen > DWELL || (d > FAR && seen < 0.3 && this.age > DWELL)) this.turn('shut');
    } else if (!blind && (d <= FAR - 2 || seen >= 0.4)) this.turn('glimpse');

    if (this.phase === 'whole') { if (this.hold === HOLD || d < DETAIL || this.left(d) < UP + 0.2) this.detail = blind ? 1 : Math.min(1, this.detail + dt / Math.min(UP, this.left(d))); }
    else {
      if (this.unseen > DWELL / 2) this.detail = 0;
      else if (this.easing || this.age > PATIENCE || this.phase === 'shut') { this.easing = true; this.detail = Math.max(0, this.detail - (dt / DOWN) * (seen < LITTLE ? 4 : 1)); }
    }
    return this.phase;
  }

  left(d: number) { return Math.max(0.2, (d - 0.3) / Math.max(this.closing, 1.5) - 0.2); }

  private turn(p: Phase) { this.phase = p; this.age = 0; }
}
