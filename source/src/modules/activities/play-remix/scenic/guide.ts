
import { clearOf } from '../../play-fix/roadtrips/outing.ts';

export const rowsIn = (room: number, pitch: number, pad: number) => Math.max(3, Math.floor((room - pad) / Math.max(1, pitch)));

export class Fit {
  rows = 6;
  private wait = 0;
  private low: Element | null | undefined;

  measure(box: HTMLElement | undefined, dt: number) {
    if (!box?.getBoundingClientRect || (this.wait -= dt) > 0) return;
    this.wait = 0.5;
    const b = box.getBoundingClientRect(), first = box.children[0] as HTMLElement | undefined;
    if (!first || !b.height) return;
    this.clear(box, b.right);
    if (this.low === undefined) this.low = box.ownerDocument.querySelector('.gc-mapbox');
    const map = this.low?.getBoundingClientRect();
    if (!map?.height || map.top < b.top) return;
    const em = parseFloat(getComputedStyle(box).fontSize) || 14, row = first.getBoundingClientRect().height, pitch = row + em * 0.25;
    this.rows = rowsIn(map.top - b.top - em * 3.2, pitch, em * 1.15);
  }
  private inset = 0;
  private clear(box: HTMLElement, edge: number) {
    const call = box.ownerDocument.querySelector<HTMLElement>('.rt-call'), width = call?.parentElement?.clientWidth;
    if (!call || !width) return;
    const inset = clearOf(edge, width);
    if (Math.abs(inset - this.inset) < 4) return;
    this.inset = inset;
    call.style.left = call.style.right = `${inset}px`;
  }
}

export class Cycle<T> {
  private order: T[] = [];
  next(now: T, all: T[], rank: (x: T) => number): T {
    if (this.order.length !== all.length || !all.every((x) => this.order.includes(x)) || !this.order.includes(now)) {
      this.order = all.map((x) => ({ x, k: x === now ? -Infinity : rank(x) })).sort((a, b) => a.k - b.k).map((q) => q.x);
    }
    return this.order[(this.order.indexOf(now) + 1) % this.order.length];
  }
  reset() { this.order = []; }
}
