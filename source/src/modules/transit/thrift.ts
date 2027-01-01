interface Look { gap: number; v: number; ped: boolean }

export class Glance<W> {
  private left = 0;
  private s = 0;
  private trip: unknown = null;
  private who: W | null = null;
  private gap = Infinity;
  private v = 0;
  private ped = false;
  private out: Look = { gap: Infinity, v: 0, ped: false };
  jn = 0; jnTrip: unknown = null;
  yS = NaN; yF = 0; yR = 0; yTrip: unknown = null; yT = 0;
  bendS = NaN; bend = 0; bendTrip: unknown = null;

  again(trip: unknown, s: number, dt: number): Look | null {
    this.left -= dt;
    const d = s - this.s;
    if (this.left <= 0 || trip !== this.trip || d < 0 || d > 6) return null;
    this.s = s;
    this.gap += this.v * dt - d;
    if (this.gap < 0) this.gap = 0;
    const o = this.out;
    o.gap = this.gap; o.v = this.v; o.ped = this.ped;
    return o;
  }
  get blocker() { return this.who; }

  keep(look: Look, who: W | null, trip: unknown, s: number, every: boolean, close: boolean, speed: number, id: number) {
    this.who = who; this.gap = look.gap; this.v = look.v; this.ped = look.ped; this.trip = trip; this.s = s;
    this.left = every || (look.gap < 8 && speed > 1) ? 0 : (close ? 0.1 : 0.2) + (id % 4) * 0.01;
  }
}

export function nextJunction<J extends { s: number; back: number }>(list: readonly J[], g: { jn: number; jnTrip: unknown }, trip: unknown, s: number): J | undefined {
  let k = g.jnTrip === trip && g.jn < list.length ? g.jn : 0;
  while (k > 0 && list[k - 1].s + list[k - 1].back > s) k--;
  while (k < list.length && list[k].s + list[k].back <= s) k++;
  g.jn = k; g.jnTrip = trip;
  return list[k];
}
