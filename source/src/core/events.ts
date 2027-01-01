import { blocked, calmed } from './peaceful-events/list.ts';
import type { GameEvents } from './types.ts';

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

const REPORTED = 3;

export class Events {
  private handlers = new Map<keyof GameEvents, Set<(p: never) => void>>();
  private report?: (name: keyof GameEvents, e: unknown) => void;
  private failed = new WeakSet<object>();
  private told = new Map<keyof GameEvents, number>();

  constructor(report?: (name: keyof GameEvents, e: unknown) => void) { this.report = report; }

  on<K extends keyof GameEvents>(name: K, fn: Handler<K>): () => void {
    let set = this.handlers.get(name);
    if (!set) this.handlers.set(name, (set = new Set()));
    set.add(fn as (p: never) => void);
    return () => set.delete(fn as (p: never) => void);
  }

  emit<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(name);
    if (!set || blocked(name as string, payload)) return;
    payload = calmed(name as string, payload);
    if (!this.report) { set.forEach((fn) => (fn as Handler<K>)(payload)); return; }
    for (const fn of set) {
      try { (fn as Handler<K>)(payload); } catch (e) {
        const n = this.told.get(name) ?? 0;
        if (n >= REPORTED || this.failed.has(fn)) continue;
        this.failed.add(fn); this.told.set(name, n + 1);
        this.report(name, e);
      }
    }
  }
}
