import type { TerrainGrid } from '../../core/data.ts';
import { sampleTerrain } from '../../core/geo.ts';
import { contain, watchdog, WorkerWatch } from '../../core/recovery.ts';
import { pack, type Packed } from './pack.ts';
import { ALL } from './registry.ts';
import { buildModel, type PlaceArgs, type Placement } from './site.ts';
import { strays } from './strays.ts';
import { bakeLayer, type Baked, type LayerJob } from './textures.ts';

export type Request =
  | { kind: 'init'; terrain: TerrainGrid; scale: [number, number][];   copy?: boolean }
  | { kind: 'bake'; job: LayerJob }
  | { kind: 'build'; site: number; model: number; lod: number; args?: PlaceArgs };

interface Slot {
  w: Worker; job: Job | null; known: Set<number>; extra: boolean; ready: boolean; calm?: () => void;
  done: Set<string>;
  next?: Worker;
  swap?: () => void;
}
interface Job { key: string; pri: number; msg(s: Slot): Request; here(): unknown; done(v: never): void; fail(e: unknown): void }

const spawn = () => { try { return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { return null; } };
const SILENT = 30000;
export const IDLE = 2000;
export const WORN = 12;
function compact(t: TerrainGrid): TerrainGrid {
  const h = t.heights;
  if (!Array.isArray(h)) return t;
  const out = new Float64Array(h.length);
  for (let i = 0; i < h.length; i++) { if (typeof h[i] !== 'number') return t; out[i] = h[i]; }
  return { ...t, heights: out as unknown as number[] };
}
const kept = () => ((navigator.hardwareConcurrency || 4) > 4 ? 2 : 1);

let warm: Worker[] = [];
for (let i = 0; i < kept(); i++) {
  const w = spawn();
  if (!w) break;
  w.onerror = (e) => { e.preventDefault(); warm = warm.filter((q) => q !== w); };
  warm.push(w);
}

export const cool = () => { warm.forEach((w) => w.terminate()); warm = []; };

export class Builder {
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private ids = new Map<Placement, number>();
  private scale: [number, number][];
  private terrain: TerrainGrid;
  private slicing = false;
  private rest = false;
  private guard = new WorkerWatch(SILENT);
  private lull?: () => void;
  private ground: TerrainGrid | null = null;
  private script: string | null = null;
  private renew = true;

  constructor(terrain: TerrainGrid, scale: [number, number][]) {
    this.scale = scale; this.terrain = terrain;
    const keep = kept(), count = Math.max(keep, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
    for (let i = 0; i < count; i++) {
      const w = warm.shift() ?? spawn();
      if (!w) break;
      this.slots.push(this.hire(w, i >= keep, false));
      w.postMessage(this.init(i === 0 && !!import.meta.env?.PROD));
    }
    if (this.slots.length) this.ground = compact(terrain);
  }
  private init(copy = false): Request { return { kind: 'init', terrain: this.ground ?? this.terrain, scale: this.scale, ...(copy && { copy }) }; }

  private hire(w: Worker, extra: boolean, ready: boolean) {
    const s: Slot = { w, job: null, known: new Set(), done: new Set(), extra, ready };
    w.onmessage = (e: MessageEvent<{ out?: never; err?: string; ready?: number; script?: ArrayBuffer }>) => {
      if (e.data.script) {
        try { this.script ??= URL.createObjectURL(new Blob([e.data.script], { type: 'text/javascript' })); } catch {   }
        return;
      }
      s.calm?.();
      if (e.data.ready !== undefined) { if (e.data.ready !== ALL.length) this.lose(s, 'model list differs'); else { s.ready = true; this.pump(); } return; }
      const j = s.job;
      s.job = null;
      if (j) { if (e.data.out) j.done(e.data.out); else this.here(j); }
      s.swap?.();
      this.pump();
    };
    w.onerror = (e) => { e.preventDefault(); this.lose(s, e.message); };
    w.onmessageerror = () => this.lose(s, 'unreadable result');
    return s;
  }

  private replace(old: Slot) {
    if (old.next || !this.renew) return;
    let w: Worker | null = null, held = false;
    if (this.script) try { w = new Worker(this.script, { type: 'module' }); held = true; } catch { this.letGo(); }
    w ??= spawn();
    if (!w) { this.renew = false; return; }
    const fresh = (old.next = w);
    const fail = () => {
      fresh.terminate(); old.next = undefined;
      if (held) { this.letGo(); this.replace(old); } else this.renew = false;
    };
    fresh.onerror = (e) => { e.preventDefault(); fail(); };
    fresh.onmessageerror = fail;
    fresh.onmessage = (e: MessageEvent<{ ready?: number }>) => {
      if (e.data.ready !== ALL.length) return fail();
      old.swap = () => {
        const i = this.slots.indexOf(old);
        if (i < 0) return;
        this.slots[i] = this.hire(fresh, false, true);
        old.w.terminate();
      };
      if (!old.job) old.swap();
    };
    fresh.postMessage(this.init());
  }
  private letGo() { if (this.script) URL.revokeObjectURL(this.script); this.script = null; }

  now(pl: Placement, lod: number) {
    const out = pack(buildModel(pl, lod), this.scale, pl.origin);
    if (lod === 2) out.strays = strays(pl, (x, z) => sampleTerrain(this.terrain, x, z));
    return out;
  }

  build(pl: Placement, lod: number, pri: number): Promise<Packed> {
    let site = this.ids.get(pl);
    if (site === undefined) this.ids.set(pl, (site = this.ids.size));
    const id = site, model = ALL.indexOf(pl.site.model);
    return this.push<Packed>(`${id}:${lod}`, pri, (s) => {
      const args = s.known.has(id) ? undefined : pl.args;
      s.known.add(id); s.done.add(`${model}`);
      return { kind: 'build', site: id, model, lod, args };
    }, () => this.now(pl, lod));
  }

  bake(job: LayerJob, pri: number) { return this.push<Baked>(`bake${job.layer}`, pri, (s) => { s.done.add('bake'); return { kind: 'bake', job }; }, () => bakeLayer(job)); }

  cancel(pl: Placement, lod: number) {
    const key = `${this.ids.get(pl)}:${lod}`, i = this.queue.findIndex((q) => q.key === key);
    if (i < 0) return false;
    this.queue.splice(i, 1)[0].fail(null);
    return true;
  }

  async rush(below: number) {
    while (this.queue.length && this.queue[0].pri < below) {
      const t = performance.now();
      while (this.queue.length && this.queue[0].pri < below && performance.now() - t < 25) this.here(this.queue.shift()!);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  trim() { this.rest = true; this.pump(); }

  private push<T>(key: string, pri: number, msg: Job['msg'], here: () => T) {
    return new Promise<T>((done, fail) => {
      const j: Job = { key, pri, msg, here, done, fail }, i = this.queue.findIndex((q) => q.pri > pri);
      this.queue.splice(i < 0 ? this.queue.length : i, 0, j);
      this.pump();
    });
  }

  private here(j: Job) {
    let v: unknown;
    try { v = j.here(); } catch (e) { j.fail(e); return; }
    j.done(v as never);
  }

  private lose(s: Slot, why: string) {
    if (!this.slots.includes(s)) return;
    if (this.slots.length === 1) console.warn('[landmarks] workers unavailable, building on the main thread', why);
    if (s.job) this.queue.unshift(s.job);
    this.close(s);
    this.pump();
  }
  private close(s: Slot) { s.calm?.(); s.next?.terminate(); this.slots = this.slots.filter((q) => q !== s); s.w.terminate(); }
  private watch(s: Slot) {
    s.calm = this.guard.watch(() => { contain('[landmarks] worker stopped answering', new Error(s.job?.key ?? 'start')); this.lose(s, 'no answer'); });
  }

  private pump() {
    this.lull?.(); this.lull = undefined;
    for (const s of this.slots) {
      if (s.job || !s.ready) continue;
      if (s.extra && this.rest && (!this.queue.length || this.slots.some((q) => !q.extra && !q.job))) { this.close(s); continue; }
      let j: Job | undefined;
      while (!s.job && (j = this.queue.shift())) {
        try { s.w.postMessage(j.msg(s)); s.job = j; this.watch(s); } catch { s.known.clear(); this.here(j); }
      }
    }
    if (this.rest && this.renew && !this.queue.length && this.slots.every((s) => !s.job)) {
      for (const s of this.slots) if (s.done.size >= WORN) this.replace(s);
      if (this.slots.some((s) => s.done.size && !s.next)) this.lull = watchdog(IDLE, () => {
        this.lull = undefined;
        for (const s of this.slots) if (s.done.size) this.replace(s);
      });
    }
    if (!this.slots.length && this.queue.length && !this.slicing) {
      this.slicing = true;
      setTimeout(() => {
        this.slicing = false;
        const j = this.queue.shift();
        if (j) this.here(j);
        this.pump();
      }, 0);
    }
  }
}
