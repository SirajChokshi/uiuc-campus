import { PageError } from './pack-auth.ts';
import { signedOut } from './signin.ts';
import { StallError } from './stall.ts';

export const RETRY = {
  waits: [300, 1000],
  stalls: 1,
};

const broken = new WeakSet<object>();
const aborted = (e: unknown) => (e as Error)?.name === 'AbortError';

export function brokeOff(e: unknown): never {
  if (e instanceof Error && !(e instanceof PageError) && !aborted(e)) broken.add(e);
  throw e;
}

function passing(e: unknown) {
  if (!(e instanceof Error) || aborted(e)) return false;
  if (e instanceof StallError || broken.has(e)) return true;
  return /: (short read|500|50[5-9]|5[1-9]\d)$/.test(e.message);
}

export async function retryAfter(e: unknown, n: number, wanted: () => boolean) {
  const most = e instanceof StallError ? Math.min(RETRY.stalls, RETRY.waits.length) : RETRY.waits.length;
  const due = () => n < most && !signedOut() && wanted();
  if (!passing(e) || !due()) return false;
  await new Promise((r) => setTimeout(r, RETRY.waits[n] * (0.75 + Math.random() / 2)));
  return due();
}

export function packEnds(index: Record<string, readonly [number, number, number, ...unknown[]]>) {
  const ends: number[] = [];
  for (const k in index) { const [p, off, len] = index[k]; if (off + len > (ends[p] ?? 0)) ends[p] = off + len; }
  return ends;
}
