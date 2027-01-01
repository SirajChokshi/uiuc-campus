
import type { Road } from '../../../core/data.ts';
import type { Router } from '../route.ts';
import { walkRouter } from './fzdrive-walk-net.ts';
import { RoadPacker, walkBuffers, type WalkNet } from './fzdrive-walk-pack.ts';

const WORTH = 2000, DELAY = 3000, CHUNK = 1500, GAP = 50;

export class WalkAhead {
  private source: () => Road[];
  private roads: Road[] | null = null;
  private count = 0;
  private net: WalkNet | null = null;
  private w: Worker | null = null;
  private over = false;

  constructor(source: () => Road[]) { this.source = source; }

  start() {
    if (this.over || typeof Worker === 'undefined') return;
    setTimeout(() => this.begin(), DELAY);
  }

  private stop() { this.w?.terminate(); this.w = null; }

  private begin() {
    const roads = this.source();
    if (this.over || !roads || roads.length < WORTH) return;
    this.roads = roads; this.count = roads.length;
    const pack = new RoadPacker(roads);
    const next = () => {
      if (this.over) return;
      try {
        if (!pack.step(CHUNK)) { setTimeout(next, GAP); return; }
        const w = (this.w = new Worker(new URL('./fzdrive-walk-worker.ts', import.meta.url), { type: 'module' }));
        w.onmessage = (e: MessageEvent<WalkNet | null>) => { if (!this.over) this.net = e.data; this.stop(); };
        w.onerror = (ev) => { ev.preventDefault(); this.stop(); };
        w.postMessage(pack.done, walkBuffers(pack.done));
      } catch { this.stop(); }
    };
    next();
  }

  take(): Router | undefined {
    const net = this.net, roads = this.source();
    this.over = true; this.net = null; this.stop();
    const same = net && roads === this.roads && roads.length === this.count;
    this.roads = null;
    if (!same) return undefined;
    try { return walkRouter(net, roads); } catch { return undefined; }
  }
}
