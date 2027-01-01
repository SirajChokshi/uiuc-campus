
import { awayRead, type AwayRef } from '../../pack-away.ts';

export interface Job { id: number; url: string; start: number; end: number; away?: AwayRef }
export type Order = { add: Job[] } | { first: number } | { hold: boolean } | { streams: number } | { end: true };

export class Queue {
  private waiting: Job[] = [];
  private urgent: Job[] = [];
  private live = 0;
  private streams = 3;
  private held = false;
  private done: (id: number, buf: ArrayBuffer | null) => void;
  private get: typeof fetch;

  constructor(done: (id: number, buf: ArrayBuffer | null) => void, get: typeof fetch = (u, i) => fetch(u, i)) { this.done = done; this.get = get; }

  take(o: Order) {
    if ('add' in o) this.waiting.push(...o.add);
    else if ('hold' in o) this.held = o.hold;
    else if ('streams' in o) this.streams = o.streams;
    else if ('end' in o) for (const j of this.waiting.splice(0)) this.done(j.id, null);
    else {
      const i = this.waiting.findIndex((j) => j.id === o.first);
      if (i >= 0) this.urgent.push(this.waiting.splice(i, 1)[0]);
    }
    this.pump();
  }

  private pump() {
    while (this.urgent.length && this.live < this.streams + 2) this.send(this.urgent.shift()!);
    while (!this.held && this.live < this.streams && this.waiting.length) this.send(this.waiting.shift()!);
  }

  private send(j: Job) {
    this.live++;
    const init = { headers: { Range: `bytes=${j.start}-${j.end - 1}` } };
    (j.away ? awayRead((u, o) => this.get(u, o), j.away, j.url, init) : this.get(j.url, init))
      .then((r) => { if (r.status === 206) return r.arrayBuffer(); r.body?.cancel().catch(() => {}); return null; })
      .catch(() => null)
      .then((buf) => {
        this.live--;
        const whole = buf && buf.byteLength === j.end - j.start ? buf : null;
        if (!whole) this.held = true;
        this.done(j.id, whole); this.pump();
      });
  }
}
