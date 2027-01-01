
import { awakeNow, awakeTimeout } from './awake.ts';

export const WAITS = [4, 10, 30, 60, 120];
export const STALLED = 30;

export const recovery = { now: () => awakeNow() / 1000 };

export function watchdog(ms: number, late: () => void): () => void {
  if (typeof document !== 'undefined') return awakeTimeout(late, ms);
  const t = setTimeout(late, ms);
  (t as { unref?(): void }).unref?.();
  return () => clearTimeout(t);
}

export const waitAfter = (fails: number) => WAITS[Math.min(Math.max(fails, 1), WAITS.length) - 1];

export class Backoff {
  private fails = new Map<string, { n: number; at: number }>();
  get size() { return this.fails.size; }
  fail(key: string) { const n = (this.fails.get(key)?.n ?? 0) + 1; this.fails.set(key, { n, at: recovery.now() + waitAfter(n) }); }
  ok(key: string) { this.fails.delete(key); }
  count(key: string) { return this.fails.get(key)?.n ?? 0; }
  resting(key: string) { const f = this.fails.get(key); return !!f && recovery.now() < f.at; }
  due() { const now = recovery.now(), out: string[] = []; for (const [k, f] of this.fails) if (now >= f.at) out.push(k); return out; }
}

const told = new Set<string>();
export function contain(what: string, e: unknown) {
  if (told.has(what)) return;
  told.add(what);
  console.error(what, e);
  (globalThis as { game?: { errors?: string[] } }).game?.errors?.push(`${what.replace(/^\[([^\]]+)\] /, '$1: ')}: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
}

export const backoff = (n: number) => [3000, 12000, 48000, 180000][n] ?? 300000;

export const PATIENCE = 60000;

export function atMost(p: Promise<unknown>, ms: number, what: string): Promise<void> {
  if (ms === Infinity) return p as Promise<void>;
  let stop = () => {};
  return new Promise<void>((ok, no) => {
    stop = watchdog(ms, () => { contain(what, new Error(`still waiting after ${ms / 1000} s`)); ok(); });
    p.then(() => ok(), no);
  }).finally(() => stop());
}

export class WorkerWatch {
  private ms: number;
  constructor(ms: number) { this.ms = ms; }
  watch(late: () => void): () => void {
    const t0 = awakeNow();
    let stop = watchdog(this.ms, () => {
      stop = watchdog(1000, () => { this.ms = Math.min(this.ms * 2, 600000); late(); });
    });
    return () => {
      stop();
      this.ms = Math.max(this.ms, Math.min((awakeNow() - t0) * 10, 600000));
    };
  }
}
