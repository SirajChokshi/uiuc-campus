import type { SoundDef } from './catalog.ts';
import { allows } from '../../core/peaceful.ts';
import { roughSound } from './peaceful-audio/sounds.ts';

const COSTLY: [group: string, from: number][] = [
  ['Vehicles', 0.45], ['Crash layers', 0.6], ['Driving', 0.5], ['Police', 1],
  ['Stingers', 0], ['Money', 0.4], ['Interface', 0.8], ['Movement', 0.5], ['Sports and crowds', 1.2],
];

export class Ahead {
  private todo: SoundDef[];
  private out = false;
  private spare = new Set<string>();

  readonly fetch?: (name: string) => Promise<unknown>;

  constructor(all: Iterable<SoundDef>, fetch?: (name: string) => Promise<unknown>) {
    this.fetch = fetch;
    const rank = new Map(COSTLY.map(([g, from], i) => [g, { i, from }]));
    this.todo = [...all].filter((d) => { const r = roughSound(d.name, d.group); return !r || allows(r); }).filter((d) => !d.loop && d.dur < 4 && d.dur >= (rank.get(d.group)?.from ?? Infinity))
      .sort((a, b) => rank.get(a.group)!.i - rank.get(b.group)!.i);
  }

  next(wanted: (d: SoundDef) => boolean): SoundDef | undefined {
    if (this.out) return undefined;
    while (this.todo.length) {
      const d = this.todo.shift()!;
      if (!wanted(d)) continue;
      this.out = true;
      return d;
    }
    return undefined;
  }

  done(d: SoundDef, synth = true) { this.out = false; if (synth && d.vars > 1) this.spare.add(d.name); }

  first(name: string) { return this.spare.size > 0 && this.spare.delete(name); }
}
