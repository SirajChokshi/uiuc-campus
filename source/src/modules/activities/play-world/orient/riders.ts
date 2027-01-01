import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance } from '../../../characters/api.ts';
import { dist, type Path } from '../../graph.ts';
import { settledLook, type Casters } from '../../play-uniforms/gender.ts';
import type { Stamped } from '../../persona.ts';
import { offered } from '../hooks.ts';
import type { Area, Keep, QuestSet, QuestWorld } from '../index.ts';
import { SCATTERED } from './grounds.ts';

export interface Kept {
  readonly at: XZ;
  readonly place: string;
  readonly waiting: boolean;
  readonly there: boolean;
  readonly look?: Stamped;
  rest(): void;
  idle(dt: number): boolean;
  clear(): void;
}

export const RIDERS_KEY = 'veo-rescue:riders';
export const DUE = 60;
const MOST = 2;

export const placeOf = (rolling: boolean, at: XZ) => `${rolling ? 'roll' : 'wait'}@${Math.round(at[0])},${Math.round(at[1])}`;

export const riderLook = (C: Casters | undefined, who: string, plain: Appearance) => settledLook(C, plain, { role: 'veo rider', name: who, id: `veo:${who}` });

interface Book { n: number; ids: Map<Kept, string>; going: Set<Kept> }

export class Riders {
  readonly set: QuestSet;
  private w: QuestWorld; private book: Book;
  constructor(w: QuestWorld) {
    this.w = w;
    this.set = w.take({ key: RIDERS_KEY, area: SCATTERED });
    this.book = this.set.data.book ??= { n: 0, ids: new Map(), going: new Set() };
    for (const [r, id] of [...this.book.ids]) {
      if (this.set.get(id) !== r) { this.book.ids.delete(r); continue; }
      this.set.keep(id, this.entry(r));
      this.set.release(id);
    }
  }

  private entry(r: Kept): Keep<Kept> {
    return {
      at: (q) => q.at, size: 2, blocks: false,
      build: () => r, alive: (q) => q.there, rest: (q) => q.rest(),
      idle: (q, dt) => { if (!q.idle(dt) && !this.book.going.has(q)) this.send(q); },
      drop: (q) => { this.book.ids.delete(q); this.book.going.delete(q); q.clear(); },
    };
  }

  find<T extends Kept>(place: string): T | undefined {
    for (const [r, id] of this.book.ids) if (r.place === place && !this.book.going.has(r) && r.waiting && r.there && this.set.get(id) === r) return r as T;
  }
  may(at: XZ, here: XZ, early = false) { return (!early && dist(at, here) < DUE) || !this.w.seen(at, 2); }
  hold(r: Kept) {
    let id = this.book.ids.get(r);
    if (!id) this.book.ids.set(r, (id = `rider${++this.book.n}`));
    this.set.keep(id, this.entry(r));
  }
  free(r: Kept) { const id = this.book.ids.get(r); if (id) this.set.release(id); }
  drop(r: Kept) { if (this.book.ids.has(r)) { this.set.keep(this.book.ids.get(r)!, this.entry(r)); this.send(r); } }
  private send(r: Kept) { const id = this.book.ids.get(r); if (id) { this.book.going.add(r); this.set.release(id, 'leave'); } }
  close() {
    const left = [...this.book.ids].filter(([r]) => r.waiting && r.there);
    for (const [r] of left.slice(0, Math.max(0, left.length - MOST))) this.send(r);
  }
}

export function thinAhead(ctx: Ctx, set: QuestSet, path: Path): boolean {
  if (!offered(ctx).traffic) return false;
  const pts: XZ[] = [];
  for (let s = 0; s < path.length + 40; s += 40) pts.push(path.sample(Math.min(s, path.length)).at);
  const area: Area = { path: pts, r: 16 };
  set.clear({ traffic: 0.4, stay: false }, area);
  return true;
}

export function carryOn(path: Path, route: (a: XZ, b: XZ) => Path, stops: readonly { at: XZ }[]): Path | null {
  const a = path.sample(path.length - 15).at, b = path.sample(path.length).at, l = dist(a, b) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
  let best: XZ | null = null, top = -Infinity;
  for (const { at } of stops) {
    const d = dist(at, b);
    if (d < 80 || d > 320) continue;
    const k = ((at[0] - b[0]) * dx + (at[1] - b[1]) * dz) / d - d / 600;
    if (k > top) { top = k; best = at; }
  }
  if (!best || top < 0) return null;
  const way = route(b, best);
  return way.length > 40 && way.length < dist(b, best) * 2 ? way : null;
}
