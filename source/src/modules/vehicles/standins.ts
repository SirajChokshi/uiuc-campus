import { awakeTimeout } from '../../core/awake.ts';
import type { VehicleKind } from './api.ts';
import { adopt, layout, type Drawn } from './decals.ts';
import { buildModel, unpack, type Model, type Packed } from './model.ts';
import { withShells } from './shell-ahead.ts';

export interface Answer { models: Packed[]; decals: Drawn }

const PATIENCE = 20000;

export class StandIns {
  readonly built = new Map<VehicleKind, Model>();
  private queue: Promise<void> = Promise.resolve();

  prepare(kinds: VehicleKind[]) {
    return (this.queue = this.queue.then(() => this.load(kinds.filter((k) => !this.built.has(k)))));
  }

  get(k: VehicleKind) {
    let m = this.built.get(k);
    if (!m) this.built.set(k, (m = buildModel(k)));
    return m;
  }

  private async load(kinds: VehicleKind[]) {
    if (!kinds.length) return;
    const from = layout(), got = await away(kinds, from);
    if (got && layout().rects.length === from.rects.length) {
      adopt(got.decals);
      for (const m of got.models) this.built.set(m.key as VehicleKind, unpack(m));
      await Promise.all(kinds.map((k) => withShells(this.get(k))));
      return;
    }
    for (const k of kinds) { this.get(k); await new Promise((r) => setTimeout(r, 0)); }
    await Promise.all(kinds.map((k) => withShells(this.get(k))));
  }
}

function away(kinds: VehicleKind[], from: ReturnType<typeof layout>) {
  return new Promise<Answer | null>((done) => {
    let w: Worker;
    try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { done(null); return; }
    const end = (a: Answer | null) => { timer(); w.terminate(); done(a); };
    const timer = awakeTimeout(() => end(null), PATIENCE);
    w.onmessage = (e: MessageEvent<Answer | null>) => end(e.data);
    w.onmessageerror = () => end(null);
    w.onerror = (e) => { e.preventDefault(); end(null); };
    w.postMessage({ kinds, from });
  });
}
