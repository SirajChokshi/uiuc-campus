
import type { Load } from '../hero.ts';
import { MB } from './walkin-ahead-cap.ts';
import type { Doorway, Open, WalkIn } from './walkin-api.ts';
import { intentOf } from './walkin-intent.ts';

export const LARGE = 250 * MB;
export const EARLY = 32;
const RATE = 150 * MB, REST = 0.12;
const SOON = 1.5;

interface Run { ready: boolean; hurry: boolean; due: number; paused: boolean; within?: boolean; step(lights: unknown, clip: unknown): void }
interface Shell { prep?: { run: Run; load: Load; inside?: boolean } | null; rehearse?(d: Doorway, load: Load): Run | null }
interface Core { shells?: { s: Shell }[]; rowFits?: Map<Doorway, Fit>; fitted?(d: Doorway): Fit | null }
interface Fit { key: Doorway; door: Doorway; load: Load; ok: boolean }

export function spread(run: Run, memory: { total: number } | undefined, now = () => performance.now() / 1000) {
  if (!memory) return;
  const step = run.step.bind(run);
  let until = 0;
  run.step = (lights, clip) => {
    const calm = !run.hurry && !run.within && !run.paused && run.due > (run.ready ? SOON : SOON * 2), t = now();
    if (calm && t < until) return;
    const was = memory.total;
    step(lights, clip);
    const sent = memory.total - was;
    until = calm && sent > 0 ? t + Math.min(REST, sent / (RATE * Math.max(1, 5 / run.due))) : 0;
  };
}

export class Early {
  private w: WalkIn;
  private C: Core;
  private spreadOn = new WeakSet<Run>();
  private asked = new WeakMap<Load, Doorway>();
  private prepare: ((d: Doorway, l: Load) => Promise<unknown>) | undefined;
  constructor(w: WalkIn, prepare?: (d: Doorway, l: Load) => Promise<unknown>) { this.w = w; this.C = w as unknown as Core; this.prepare = prepare; }

  private get shell() { return this.C.shells?.find((q) => typeof q.s?.rehearse === 'function')?.s; }

  private fitOf(d: Doorway, load: Load) {
    const f = this.C.rowFits?.get(d);
    if (f?.load === load) return f;
    for (const q of this.C.rowFits?.values() ?? []) if (q.load === load && (q.door === d || (q.ok && q.door.exit === d.exit))) return q;
    return undefined;
  }

  begin(d: Doorway, load: Load) {
    const S = this.shell, aim = intentOf(this.w), O = this.w.owner;
    if (!S || !aim || O.hero || O.inside) return;
    const now = aim.door;
    if (now && now.hero !== d.hero) return;
    const f = this.fitOf(d, load);
    if (f) {
      if (!f.ok) return;
      aim.expect(now ?? f.door, EARLY);
      const run = S.prep?.load === load ? S.prep.run : null;
      if (run && !this.spreadOn.has(run)) { this.spreadOn.add(run); spread(run, (this.w.ctx.renderer as unknown as { info?: { memory?: { total: number } } })?.info?.memory); }
      return;
    }
    if (this.asked.get(load) === d) return;
    this.asked.set(load, d);
    const go = () => {
      const h: Open = d.hero;
      if (h.got !== load || O.hero || O.inside || O.transit || O.fading) return;
      try { this.C.fitted?.(d); } catch (e) { console.warn('[walkin]', e); }
    };
    if (this.prepare) void this.prepare(d, load).catch(() => null).then(go); else go();
  }
}
