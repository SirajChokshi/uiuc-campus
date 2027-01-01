import type { Breakable } from '../../world/api.ts';

export const GAP = 1, LONGEST = 2.5;

export class Breaches {
  private began = -Infinity;
  private last = -Infinity;
  private most = 0;

  add(p: Pick<Breakable, 'panel'>, k: number, now: number) {
    if (!p.panel) return k;
    if (now - this.last > GAP || now - this.began > LONGEST || now < this.last) { this.began = now; this.most = 0; }
    this.last = now;
    const more = Math.max(0, k - this.most);
    this.most += more;
    return more;
  }
}
