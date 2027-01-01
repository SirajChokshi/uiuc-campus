import type { Stay } from './view.ts';

export class Crossed {
  private seen = 0;
  private held: { first: boolean; chosen: boolean } | null = null;

  note(stay: Stay, n: number) { if (n === this.seen && stay.on) this.held = { first: stay.first, chosen: stay.chosen }; }

  since(n: number) { return n !== this.seen && !!this.held; }

  keep(stay: Stay, n: number, on = false) {
    if (this.since(n)) { stay.first = this.held!.first; stay.chosen = this.held!.chosen; }
    if (on) return;
    this.seen = n;
    this.note(stay, n);
  }

  drop(n: number) { this.seen = n; this.held = null; }
}
