
export interface PadLike { axes: readonly number[]; buttons: readonly ({ pressed: boolean; value: number } | undefined)[] }
export interface Target { x: number; y: number; w: number; h: number; label?: boolean; waypoint?: boolean; spot?: { id: string; stop?: unknown } }

const DEAD = 0.18;
const PAN = 780;
const REACH = 14, STOP_REACH = 4;
const DPAD: Record<string, number> = { ArrowUp: 12, ArrowDown: 13, ArrowLeft: 14, ArrowRight: 15 };

export function tilt(x = 0, y = 0): [number, number] {
  const m = Math.hypot(x, y);
  if (!(m > DEAD)) return [0, 0];
  const k = Math.min(1, (m - DEAD) / (0.95 - DEAD)) / m;
  return [x * k, y * k];
}

export const around = (i: number, d: number, n: number) => (n ? (((Math.max(0, i) + d) % n) + n) % n : -1);

export function aim<T extends Target>(hits: readonly T[], x: number, y: number): T | undefined {
  let best: T | undefined, least = Infinity;
  for (const t of hits) {
    if (t.label) continue;
    const dx = Math.abs(t.x - x), dy = Math.abs(t.y - y);
    const out = Math.hypot(Math.max(0, dx - t.w / 2), Math.max(0, dy - t.h / 2));
    if (out > (t.spot?.stop ? STOP_REACH : REACH)) continue;
    const d = Math.hypot(dx, dy) - (t.waypoint ? 12 : 0);
    if (d <= least) { least = d; best = t; }
  }
  if (best) return best;
  for (let i = hits.length - 1; i >= 0; i--) { const t = hits[i]; if (Math.abs(t.x - x) <= t.w / 2 && Math.abs(t.y - y) <= t.h / 2) return t; }
}

export class MapPad {
  private carried = false;
  private carriedLook = false;
  private zooming = 0;
  private centreHeld = false;
  private vx = 0;
  private vy = 0;

  open(p: PadLike | null | undefined) {
    this.carried = tilt(p?.axes[0], p?.axes[1]).some(Boolean);
    this.carriedLook = tilt(p?.axes[2], p?.axes[3]).some(Boolean);
    this.zooming = 0; this.vx = this.vy = 0;
    this.centreHeld = !!p?.buttons[11]?.pressed;
  }

  route(c: string, rep: boolean, p: PadLike | null | undefined): 'own' | 'list' | 'filter' | 'zoom' | null {
    if (!p) return null;
    if (c === 'PadLT' || c === 'PadRT') {
      const dir = c === 'PadRT' ? 1 : -1;
      if (!rep) { this.zooming = dir; return 'zoom'; }
      return this.zooming === dir ? 'own' : null;
    }
    const b = DPAD[c];
    if (b === undefined) return null;
    if (p.buttons[b]?.pressed) return b < 14 ? 'list' : 'filter';
    return 'own';
  }

  read(dt: number, p: PadLike | null | undefined) {
    const out = { x: 0, y: 0, zoom: 1, scroll: 0, centre: false };
    if (!p) { this.vx = this.vy = this.zooming = 0; return out; }
    let [x, y] = tilt(p.axes[0], p.axes[1]), [lx, ly] = tilt(p.axes[2], p.axes[3]);
    if (this.carried) { this.carried = !!(x || y); x = y = 0; }
    if (this.carriedLook) { this.carriedLook = !!(lx || ly); ly = 0; }
    const m = Math.hypot(x, y), k = PAN * (0.25 + 0.75 * m), ease = 1 - Math.exp(-dt * (m ? 14 : 22));
    this.vx += (x * k - this.vx) * ease; this.vy += (y * k - this.vy) * ease;
    if (!m && Math.hypot(this.vx, this.vy) < 8) this.vx = this.vy = 0;
    out.x = this.vx * dt; out.y = this.vy * dt;
    out.scroll = ly * 700 * dt;
    if (this.zooming) {
      const b = p.buttons[this.zooming > 0 ? 7 : 6], pull = b?.pressed ? Math.max(0.3, b.value || 1) : 0;
      if (pull) out.zoom = Math.exp(this.zooming * 1.5 * pull * dt); else this.zooming = 0;
    }
    const centre = !!p.buttons[11]?.pressed;
    out.centre = centre && !this.centreHeld;
    this.centreHeld = centre;
    return out;
  }
}
