
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { yawForward } from '../../../core/geo.ts';
import type { BuildAhead, Built } from '../build.ts';
import type { Order, Patch } from '../ewperf/inslice-rooms.ts';
import type { Slicer } from '../ewperf/inslice-pace.ts';
import type { Library } from '../library.ts';
import { furnitureOrder } from '../seamless/doors-load.ts';
import { goodsComing, goodsEarly } from './walkin-quick-goods.ts';
import { Ease, STAIRS } from './walkin-quick-ease.ts';
import { LightAhead, dressPeople } from './walkin-quick-light.ts';
import type { Plan } from '../plan.ts';
import { byModel, firstView } from './walkin-quick-near.ts';
import { Course, Frames, PRESSED, givesUp, sliceFor } from './walkin-quick-pace.ts';

type Shelf = { models: Map<string, unknown>; loading?: Map<string, Promise<void>>; pace?: { hurry<T>(p: Promise<T>): Promise<T> } | null };
interface Prep { run(root: THREE.Object3D, S: Slicer, most: () => number, stop?: () => boolean): Promise<void>; left: number; all: number; vital?: number }

export const DRAW = 250, SHELL = 1500, FURNISH = 80;
const DUE = 1.2;
const EARLY = 32;

const secs = () => performance.now() / 1000;

export interface Paced {
  slice(ms: number, waiting: boolean): number;
  left(): number;
  readonly rests: boolean;
}

export class Quick {
  readonly course = new Course(secs());
  readonly stats = { waited: 0, later: 0 };
  readonly light = new LightAhead();
  private lib: Shelf;
  private frames = new Frames();
  private eta = Infinity;
  private waiting = false;
  private over = false;
  private spent = 0;
  private end!: () => void;
  private ended = new Promise<void>((ok) => (this.end = ok));
  private rushed = false;
  private shell: Promise<void> | null = null;
  private shellOver = false;
  draw: ((built: Built, stop: () => boolean) => Promise<void>) | null = null;
  private call!: () => void;
  private due = new Promise<void>((ok) => (this.call = ok));

  paced: Paced | null = null;
  private ease: Ease;
  private dressing = false;

  constructor(lib: Library, beyond?: unknown) { this.lib = lib as unknown as Shelf; this.ease = new Ease(lib, beyond); }

  arrived(ctx: Ctx, plan: Plan) {
    this.ease.begin(() => {
      const p = ctx.services.player?.position;
      if (!p || !plan.links) return false;
      const [x, z] = plan.frame.toLocal(p.x, p.z);
      return plan.links.some((k) => Math.hypot(k.spot[0] - x, k.spot[1] - z) < STAIRS);
    });
  }
  inside(dt: number) { this.ease.tick(dt); }
  departed() { this.ease.end(); }

  get pressed() { return this.rushed && !this.paced?.rests; }
  get unpaced() { return this.paced ? this.waiting : this.rushed; }

  near(eta: number) { this.eta = eta; this.push(); }
  hurry() { this.waiting = true; this.push(); }
  private push() {
    if (this.over) return;
    if (this.waiting || this.eta < DUE) this.call();
    if (this.rushed || !(this.waiting || this.eta < PRESSED)) return;
    this.rushed = true;
    void this.lib.pace?.hurry(this.ended);
  }
  finish() { this.over = true; this.end(); }
  drop() { this.rushNow(); this.light.drop(); this.ease.end(); }

  pace(S: Slicer, stage: string, calm: number) {
    this.frames.note(performance.now(), S.stats.ms - this.spent);
    this.spent = S.stats.ms;
    this.course.at(stage, secs());
    if (this.over) return;
    if (this.paced) S.budget = this.paced.slice(this.pressed ? sliceFor(calm, this.frames.gap, this.eta, this.waiting) : 0, this.waiting);
    else if (this.pressed) S.budget = sliceFor(calm, this.frames.gap, this.eta, this.waiting);
  }

  get left() { const l = this.course.left(secs()); return this.paced && l > 0 ? Math.max(l, this.paced.left()) : l; }
  givesUp(t: number, engine = 0) { return givesUp(t, this.left, engine); }

  kept(mine: Set<string>, items: Parameters<typeof furnitureOrder>[0], at: XZ): string[] {
    const out: string[] = [];
    for (const k of this.lib.models.keys()) if (mine.has(k)) out.push(k);
    if (this.lib.loading?.size) for (const k of furnitureOrder(items, at).first.slice(0, EARLY)) if (this.lib.loading.has(k)) out.push(k);
    return out;
  }

  early(items: Parameters<typeof furnitureOrder>[0], at: XZ, kit: string[], usual: number) {
    if (!this.pressed || this.paced) return;
    const lib = this.lib as unknown as Library, keys = furnitureOrder(items, at, kit).first.slice(kit.length + usual, kit.length + EARLY);
    if (keys.length) void lib.add(kit).then(() => (this.over ? undefined : lib.add(keys))).catch(() => {});
  }

   
  planned(plan: Plan, S: Slicer) { if (plan.items) void goodsEarly(plan, (s) => S.all(s)).catch(() => {}); }

  async drive<T>(S: Slicer, steps: Generator<void, T>, ahead: BuildAhead, around?: <R>(fn: () => R) => R): Promise<T> {
    ahead.goods = (k) => { if (!S.now) ahead.wait = goodsComing(k); };
    function* leg(): Generator<void, { end?: { v: T } }> {
      for (;;) {
        const r = steps.next();
        if (r.done) return { end: { v: r.value } };
        if (ahead.wait) return {};
        yield;
      }
    }
    for (;;) {
      const { end } = await S.all(leg(), around);
      if (end) return end.v;
      const w = ahead.wait; ahead.wait = undefined;
      await Promise.race([w, this.hurried]);
    }
  }
  private rush!: () => void;
  private hurried = new Promise<void>((ok) => (this.rush = ok));
  rushNow() { this.rush(); this.finish(); }
  private view: ReturnType<typeof firstView> | null = null;
  private rest: string[] = [];

  async fetch(keys: string[], get: (keys: string[]) => Promise<void>) {
    const must = new Set(this.view?.must ?? []);
    if (!this.pressed || !must.size) return get(keys);
    await get(keys.filter((k) => must.has(k)));
    await get(keys.filter((k) => !must.has(k)));
  }

  order(o: Order, eye: XZ, look: XZ, has: (k: string) => boolean, room = -1): string[] {
    const v = (this.view = firstView(o.lines, o.entry, eye, look, has, room)), must = new Set(v.must), seen = new Set(v.ranked);
    const all = [...new Set(o.entry.flatMap((p) => [...p.keys]))];
    this.rest = [...v.ranked.filter((k) => !must.has(k) && !has(k)), ...all.filter((k) => !seen.has(k) && !must.has(k) && !has(k))];
    return [...v.must, ...this.rest];
  }

  async models(all: Promise<unknown>, load: (keys: string[]) => Promise<unknown>, has: (k: string) => boolean) {
    this.course.built(secs());
    const v = this.view;
    if (!v) { await all; return; }
    const keys = [...v.must, ...this.rest];
    let done = false;
    const whole = all.then(() => { done = true; }, () => { done = true; });
    await Promise.race([whole, this.due, this.ended]);
    if (done || this.over) return;
    const count = () => { this.course.models = v.must.length ? v.must.filter(has).length / v.must.length : 1; };
    count();
    this.stats.waited = v.must.length;
    await Promise.race([Promise.all(v.must.map((k) => load([k]).then(count, count))), this.ended]);
    this.stats.later = keys.filter((k) => !has(k)).length;
  }

  missing(o: Order, has: (k: string) => boolean): Patch[] {
    return byModel(o.entry.filter((p) => [...p.keys].some((k) => !has(k))), 100000).filter((p) => !has([...p.keys][0]));
  }

  built(b: Built) {
    if (!this.draw || this.shell) return;
    this.shell = this.draw(b, () => this.shellOver).catch(() => {});
  }

  get floods() { return !!this.stats.later && !this.paced; }

  defers(m: THREE.Object3D) { return m.parent?.name === 'trim-models'; }

  idle(ctx: Ctx, S: Slicer, stop: () => boolean) {
    if (this.dressing || this.waiting) return;
    this.dressing = true;
    void dressPeople(ctx, S, () => stop() || this.waiting).catch(() => {});
  }

  async prepare(P: Prep, root: THREE.Object3D, S: Slicer, most: () => number) {
    const t0 = performance.now();
    let since = -1;
    const limit = () => {
      if (!this.pressed) return most();
      if (since < 0) since = performance.now() - t0;
      return since + (P.vital ? SHELL : DRAW);
    };
    if (this.shell) {
      let over = false;
      void this.shell.then(() => (over = true));
      await Promise.resolve();
      while (!over && !S.dropped && performance.now() - t0 < limit()) await S.next();
      this.shellOver = true;
      await this.shell;
      if (S.dropped) return;
    }
    const spent = performance.now() - t0;
    await P.run(root, S, () => Math.max(this.pressed ? FURNISH : 0, limit() - spent));
  }
}

export function lookIn(frame: { toLocal(x: number, z: number): XZ }, at: XZ, yaw: number): XZ {
  const [fx, fz] = yawForward(yaw), a = frame.toLocal(at[0], at[1]), b = frame.toLocal(at[0] + fx, at[1] + fz), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
}
