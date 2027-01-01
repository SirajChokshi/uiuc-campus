
const TAU = Math.PI * 2;

export const REACH = 110;
const ENTER = 0.32, LEAVE = 0.22;
const PUSH = 0.45, EASE = 0.3;
const STICKY = 0.12;
const SCROLL_GAP = 0.07;

export const angleOf = (x: number, y: number) => (Math.atan2(x, -y) + TAU) % TAU;
export const middleOf = (i: number, n: number) => (i / n) * TAU;
export const turn = (a: number, b: number) => ((((b - a) % TAU) + TAU * 1.5) % TAU) - Math.PI;

export function sliceAt(angle: number, n: number, was = -1): number {
  if (n <= 0) return -1;
  const w = TAU / n;
  if (was >= 0 && was < n && Math.abs(turn(middleOf(was, n), angle)) <= w * (0.5 + STICKY)) return was;
  return Math.round(angle / w) % n;
}

export class Aim {
  at = -1;
  x = 0;
  y = 0;
  angle = 0;
  n = 0;
  private stick = false;
  private rest = 0;

  reset(n: number) {
    this.n = n; this.at = -1; this.x = this.y = 0; this.angle = 0; this.stick = false; this.rest = 0;
  }

  reflow(n: number) {
    const held = this.stick ? false : Math.hypot(this.x, this.y) >= ENTER;
    this.n = n;
    this.at = held ? sliceAt(this.angle, n) : -1;
    if (!held) { this.x = this.y = 0; this.stick = false; }
  }

  private settle(enter: number, leave: number) {
    const m = Math.hypot(this.x, this.y);
    if (m < (this.at >= 0 ? leave : enter)) { this.at = -1; return; }
    this.angle = angleOf(this.x, this.y);
    this.at = sliceAt(this.angle, this.n, this.at);
  }

  move(dx: number, dy: number) {
    if ((!dx && !dy) || !Number.isFinite(dx + dy)) return;
    this.stick = false;
    let x = this.x + dx / REACH, y = this.y + dy / REACH;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    this.x = x; this.y = y;
    this.settle(ENTER, LEAVE);
  }

  point(x: number, y: number) {
    this.stick = false;
    const m = Math.hypot(x, y), k = m > 1 ? 1 / m : 1;
    this.x = x * k; this.y = y * k;
    this.settle(ENTER, LEAVE);
  }

  tilt(sx: number, sy: number) {
    const m = Math.hypot(sx, sy);
    if (m < (this.stick && this.at >= 0 ? EASE : PUSH)) return;
    this.stick = true;
    this.x = sx; this.y = sy;
    this.angle = angleOf(sx, sy);
    this.at = sliceAt(this.angle, this.n, this.at);
  }

  put(i: number) {
    if (i < 0 || i >= this.n) { this.at = -1; this.x = this.y = 0; return; }
    this.at = i;
    this.angle = middleOf(i, this.n);
    this.x = Math.sin(this.angle) * 0.8; this.y = -Math.cos(this.angle) * 0.8;
  }

  step(d: number, from = -1) {
    if (!this.n || !d) return;
    const s = d > 0 ? 1 : -1;
    if (this.at < 0) this.put(from >= 0 && from < this.n ? from : s > 0 ? 0 : this.n - 1);
    else this.put((this.at + s + this.n) % this.n);
  }

  scroll(notches: number, dt: number, from = -1) {
    this.rest = Math.max(0, this.rest - dt);
    if (!notches || this.rest > 0) return;
    this.rest = SCROLL_GAP;
    this.step(notches, from);
  }
}

export function wrap(t: string, most: number): string[] {
  if (t.length <= most) return [t];
  const cut = (s: string) => (s.length > most + 2 ? `${s.slice(0, most).trimEnd()}…` : s);
  const words = t.split(/\s+/);
  let a = words.shift()!;
  while (words.length && a.length + 1 + words[0].length <= most) a += ` ${words.shift()}`;
  return words.length ? [cut(a), cut(words.join(' '))] : [cut(a)];
}
