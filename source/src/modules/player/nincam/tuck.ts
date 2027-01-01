
const CRAMPED = 0.72, ROOMY = 1.0;
const PATIENCE = 0.12;
const HIDE = 0.6, SHOW = 0.68;
const INSIDE = 0.42;

export class Tuck {
  on = false;
  private wait = 0;
  private shown = true;

  update(room: number, dt: number, snap: boolean, allowed = true) {
    if (!allowed) { this.on = false; this.wait = 0; }
    else if (snap) { this.on = room < CRAMPED; this.wait = 0; }
    else if (this.on ? room < ROOMY : room >= CRAMPED) this.wait = 0;
    else if ((this.wait += dt) >= PATIENCE) { this.on = !this.on; this.wait = 0; }
    return this.on;
  }

  body(gap: number) {
    this.shown = !this.on && gap >= (this.shown ? HIDE : SHOW);
    return this.shown ? 1 : 0;
  }

  most(gap: number) { return gap < INSIDE ? 0 : 1; }
}
