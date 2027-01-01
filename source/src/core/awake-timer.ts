import { awakeNow, awakeTimeout } from './awake.ts';

export function watchdog(ms: number, late: () => void): () => void {
  if (typeof document !== 'undefined') return awakeTimeout(late, ms);
  const t = setTimeout(late, ms);
  (t as { unref?(): void }).unref?.();
  return () => clearTimeout(t);
}
export const awakeSeconds = () => awakeNow() / 1000;
