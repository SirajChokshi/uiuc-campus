
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { BuildOpts, Built } from '../build.ts';
import { buildSliced, type SlicedBuild, type SlicedOpts } from '../ewperf/inslice-build.ts';
import { orderPiecesSteps, shows, type Order, type Patch } from '../ewperf/inslice-rooms.ts';
import type { Library } from '../library.ts';
import type { Plan } from '../plan.ts';
import { bound, type Bound, type Chosen } from './walkin-big-entry.ts';

export const MODEL_MB = 1.3;
const EARLY = 12, LATER = 4;

type Shelf = Pick<Library, 'models' | 'broken' | 'chosen' | 'add' | 'resident'>;
type Inner = { left: Patch[]; order: Order | null; gone: boolean; reveal(): void };

const has = (lib: Shelf, k: string) => lib.models.has(k) || lib.broken.has(k) || !lib.chosen.has(k);

export async function fetchSome(lib: Shelf, keys: readonly string[], wide: number, stop: () => boolean, each?: () => void) {
  const todo = keys.filter((k) => !has(lib, k));
  const one = async () => {
    while (todo.length && !stop()) {
      await lib.add([todo.shift()!]).catch(() => {});
      if (!stop()) each?.();
    }
  };
  await Promise.all(Array.from({ length: Math.min(wide, todo.length) }, one));
}

export function cullFrom(built: Pick<Built, 'tiles'>, at: XZ, low: boolean) {
  const far = low ? 45 : 80;
  for (const t of built.tiles ?? []) t.g.visible = Math.hypot(t.x - at[0], t.z - at[1]) - t.r < far;
}

export class EntryFirst {
  chosen: Chosen | null = null;
  build: SlicedBuild | null = null;
  private lib: Shelf;
  private plan: Plan;
  private limit: () => Omit<Bound, 'cost'>;
  private eyes: XZ[];
  private look: XZ;
  private far: number;
  private low: boolean;
  private over = false;
  private choosing: Promise<Chosen | null> | null = null;

  constructor(lib: Shelf, plan: Plan, at: XZ, also: XZ[], yaw: number, low: boolean, limit: () => Omit<Bound, 'cost'>) {
    this.lib = lib; this.plan = plan; this.low = low; this.limit = limit; this.far = low ? 32 : 48;
    this.eyes = [at, ...also].map((p) => plan.frame.toLocal(p[0], p[1]));
    const [fx, fz] = yawForward(yaw), q = plan.frame.toLocal(at[0] + fx, at[1] + fz);
    this.look = [q[0] - this.eyes[0][0], q[1] - this.eyes[0][1]];
  }

  private choose(o: Order, eyes: XZ[], far: number) {
    return (this.chosen = bound(o, eyes, this.look, far, { ...this.limit(), cost: (k) => (this.lib.chosen.has(k) && !this.lib.broken.has(k) ? MODEL_MB : 0) }));
  }

  start(run: <T>(s: Generator<void, T>) => Promise<T>) {
    this.choosing ??= run(orderPiecesSteps(this.plan, this.plan.items, this.eyes, this.far)).then((o) => {
      if (this.over) return null;
      const c = this.chosen ?? this.choose(o, this.eyes, this.far);
      void fetchSome(this.lib, c.keys, EARLY, () => this.over);
      return c;
    }, () => null);
    return this.choosing;
  }

  make(o: BuildOpts, s: SlicedOpts): SlicedBuild {
    const b = (this.build = buildSliced(o, { ...s, trim: (order, eyes, far) => this.keep(order, eyes, far), keeps: (eye) => this.kept(eye) }));
    const draw = s.quick?.draw;
    if (s.quick && draw) s.quick.draw = (built, stop) => { cullFrom(built, s.at, this.low); return draw(built, stop); };
    void b.ready.then((built) => { if (!this.over) cullFrom(built, s.at, this.low); }, () => {});
    return b;
  }

  private kept(e: XZ): Set<string> {
    const c = this.chosen, keep = new Set(c?.keys ?? []);
    if (c) for (const p of c.rest) if (shows(c.lines, p, [e], 10)) for (const k of p.keys) keep.add(k);
    return keep;
  }

  private keep(o: Order, eyes: XZ[], far: number): Chosen {
    const c = this.chosen;
    if (!c) return this.choose(o, eyes, far);
    const keys = new Set(c.keys), later = new Set(c.later.map((p) => p.i));
    const fits = (p: Patch) => [...p.keys].every((k) => keys.has(k) || !this.lib.chosen.has(k));
    const entry = o.entry.filter(fits), left = o.entry.filter((p) => !fits(p)).sort((a, b) => +later.has(b.i) - +later.has(a.i));
    return (this.chosen = { ...c, lines: o.lines, of: o.of, entry, later: left, rest: [...left, ...o.rest] });
  }

  async topUp(room: () => number, stop: () => boolean) {
    const b = this.build as unknown as Inner | null, c = this.chosen;
    if (!b || !c) return;
    const keys: string[] = [];
    let left = room();
    for (const p of c.later) {
      if (!b.left.includes(p)) continue;
      const add = [...p.keys].filter((k) => !has(this.lib, k) && !keys.includes(k));
      if (add.length * MODEL_MB > left) continue;
      left -= add.length * MODEL_MB; keys.push(...add);
    }
    await fetchSome(this.lib, keys, LATER, () => this.over || b.gone || stop(), () => b.reveal());
  }

  covers(x: number, z: number, reach: number) {
    const b = this.build as unknown as Inner | null;
    if (!b?.order) return true;
    const e = this.plan.frame.toLocal(x, z);
    return !b.left.some((p) => shows(b.order!.lines, p, [e], reach));
  }
  async need(x: number, z: number, reach: number) {
    const b = this.build as unknown as Inner | null;
    if (!b?.order) return;
    const e = this.plan.frame.toLocal(x, z), keys = b.left.filter((p) => shows(b.order!.lines, p, [e], reach)).flatMap((p) => [...p.keys]);
    if (keys.length) { await this.lib.add(keys); b.reveal(); }
  }

  stop() { this.over = true; }
}
