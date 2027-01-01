import { awakeNow } from '../../../../core/awake.ts';
import { Gather, type Colours, type Heights, type Leaves } from '../../features/daybounce/gather.ts';
import type { Gatherer } from '../../features/gi/field.ts';
import { arrays, buffersOf, type Parcel } from './parcel.ts';

const PATIENCE = 5000;

export type Port = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'>;
interface Trip { at: number; back: Parcel | null }

export class AwayGather implements Gatherer {
  readonly low: Float32Array; readonly high: Float32Array; readonly up: Float32Array;
  private here: Gather;
  private from: Parcel;
  private open: (() => Port) | null;
  private port: Port | null = null;
  private spare: Parcel | null = null;
  private trip: Trip | null = null;

  constructor(city: Heights, surf: Colours, canopy: Leaves, open: (() => Port) | null) {
    const G = (this.here = new Gather(city, surf, canopy));
    this.low = G.low; this.high = G.high; this.up = G.up;
    this.from = { L: [], city, surf, canopy, maps: null };
    this.open = open;
  }

  *gather(L: readonly number[], later = false): Generator<void | 'wait', void, boolean> {
    const trip = later && !this.trip ? this.send(L) : null;
    while (trip) {
      const now = yield 'wait';
      const maps = trip.back?.maps;
      if (maps) { this.low.set(maps[0]); this.high.set(maps[1]); this.up.set(maps[2]); return; }
      if (this.port && awakeNow() - trip.at > PATIENCE) this.drop();
      if (now || !this.port) break;
    }
    yield* this.here.gather(L);
  }

  private send(L: readonly number[]) {
    if (!this.open) return null;
    try {
      const port = (this.port ??= this.connect(this.open()));
      const { city, surf, canopy } = this.from;
      const p: Parcel = this.spare ?? {
        L: [], maps: null,
        city: { top: city.top.slice(), floor: city.floor.slice(), solid: city.solid.slice(), owner: city.owner.slice() },
        surf: { floor: surf.floor.slice(), wall: surf.wall.slice() },
        canopy: { dense: canopy.dense.slice() },
      };
      if (this.spare) { const to = arrays(p), src = arrays(this.from); for (let i = 0; i < src.length; i++) to[i].set(src[i]); }
      p.L = [L[0], L[1], L[2]];
      this.spare = null;
      port.postMessage(p, buffersOf(p));
      const trip: Trip = { at: awakeNow(), back: null };
      return (this.trip = trip);
    } catch { this.drop(); return null; }
  }

  private connect(port: Port) {
    port.onmessage = (e: MessageEvent<Parcel>) => {
      if (this.port !== port || !this.trip) return;
      this.trip.back = this.spare = e.data;
      this.trip = null;
    };
    port.onerror = (e) => { e.preventDefault(); if (this.port === port) this.drop(); };
    port.onmessageerror = () => { if (this.port === port) this.drop(); };
    return port;
  }

  private drop() {
    this.port?.terminate();
    this.port = this.open = this.trip = this.spare = null;
  }
}

export const gatherAway = (city: Heights, surf: Colours, canopy: Leaves): Gatherer =>
  typeof Worker === 'undefined' ? new Gather(city, surf, canopy) : new AwayGather(city, surf, canopy, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
