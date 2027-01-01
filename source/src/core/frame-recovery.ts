
import { keep, type Store } from './hillclimb/gpuloss/glrecover-policy.ts';

export const DRAW_PATIENCE = 3000, TICK_PATIENCE = 5000;
export const LEAST_FRAMES = 5;
const STEP = 1000;
const REPORTED = 5;

export class Streak {
  private patience: number;
  private report: (e: unknown) => void;
  private told = new Set<string>();
  private since = -1;
  private spent = 0;
  private count = 0;

  constructor(patience: number, report: (e: unknown) => void) { this.patience = patience; this.report = report; }

  get failing() { return this.count > 0; }

  ok() { this.count = 0; this.spent = 0; }

  failed(e: unknown, now: number): boolean {
    if (this.told.size < REPORTED) {
      const what = String((e as Error)?.message ?? e);
      if (!this.told.has(what)) { this.told.add(what); this.report(e); }
    }
    if (this.count++) this.spent += Math.min(Math.max(now - this.since, 0), STEP);
    this.since = now;
    return this.spent >= this.patience && this.count >= LEAST_FRAMES;
  }
}

type Tick = (dt: number, again?: boolean) => void;

const givenUp = (e: unknown) => (e as { givenUp?: unknown } | null)?.givenUp === true;

export function guardTick(tick: Tick, streak: Streak, broken: (e: unknown) => void, after?: () => void, clock = () => performance.now()): Tick {
  let bad = false;
  return (dt, again) => {
    if (again && bad) return;
    bad = false;
    try { tick(dt, again); } catch (e) {
      bad = true;
      try { after?.(); } catch {   }
      if (streak.failed(e, clock()) || givenUp(e)) broken(e);
      return;
    }
    if (streak.failing) streak.ok();
  };
}

export const RELOADS = 'commons-campus.frame-reloads';
export const RELOADED = 'commons-campus.frame-reloaded';
export const PER_WINDOW = 2, WINDOW = 30 * 60_000, PER_TAB = 4;

export interface Reloaded { reason: string; ask: boolean; graphics: boolean }

export function spendReload(store: Store | null, now: number): boolean {
  let past: number[];
  try {
    const list: unknown = JSON.parse(store?.getItem(RELOADS) ?? '[]');
    if (!Array.isArray(list) || !list.every(Number.isFinite)) return false;
    past = list;
  } catch { return false; }
  if (past.length >= PER_TAB || past.filter((t) => now - t < WINDOW).length >= PER_WINDOW) return false;
  return keep(store, RELOADS, JSON.stringify([...past, now]));
}

export const markReload = (store: Store | null, r: Reloaded) => keep(store, RELOADED, JSON.stringify({ ...r, reason: r.reason.slice(0, 200) }));

export function takeReload(store: Store | null): Reloaded | null {
  try {
    const raw = store?.getItem(RELOADED);
    if (!raw) return null;
    store!.removeItem(RELOADED);
    const r = JSON.parse(raw) as Reloaded;
    return { reason: String(r.reason || 'frames failed'), ask: r.ask === true, graphics: r.graphics !== false };
  } catch { return null; }
}

export function forgive(store: Store | null) { try { store?.removeItem(RELOADS); } catch {   } }
