const LEAST = 0.06;

export class LeastShown {
  private left = 0;
  begin() { this.left = LEAST; }
  holds(dt: number) {
    if (this.left <= 0) return false;
    this.left -= dt;
    return true;
  }
}
