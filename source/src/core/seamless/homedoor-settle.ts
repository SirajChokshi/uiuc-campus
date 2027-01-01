
import { covered } from '../warmup.ts';

export const TURN_MS = 40;

let starting = false;
const awaited = new Map<string, number>();
const wakers = new Map<string, () => void>();

export function startForSettle<T>(start: () => T): T {
  const was = starting;
  starting = true;
  try { return start(); } finally { starting = was; }
}

export const startsForSettle = () => starting;

export function awaitBuild(layer: string, done: Promise<unknown>) {
  const wake = wakers.get(layer);
  if (!wake) return;
  const n = awaited.get(layer) ?? 0;
  awaited.set(layer, n + 1);
  const end = () => { const k = (awaited.get(layer) ?? 1) - 1; if (k > 0) awaited.set(layer, k); else awaited.delete(layer); };
  done.then(end, end);
  if (!n && covered()) wake();
}

export function pacedLayer(layer: string, wake: () => void): () => boolean {
  wakers.set(layer, wake);
  return () => awaited.has(layer) && covered();
}

let port: MessageChannel | null = null;
const turns: (() => void)[] = [];
export function nextTask(): Promise<void> {
  if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
  if (!port) {
    port = new MessageChannel();
    port.port1.onmessage = () => turns.shift()?.();
    (port.port1 as { unref?: () => void }).unref?.();
  }
  return new Promise((r) => { turns.push(r); port!.port2.postMessage(0); });
}

export function betweenBuilds(told: Promise<void> | void): Promise<void> | void {
  return told || !covered() ? told : nextTask();
}
