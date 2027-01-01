import { signedOut } from './signin.ts';

export const OUTAGE = {
  probe: [3000, 10000],
  gap: 10000,
};

const listeners = new Set<() => void>();
let good: string | null = null, failures = 0, down: string | null = null, timer: ReturnType<typeof setTimeout> | undefined, gap = 0, told = -Infinity;

function tell() {
  const now = performance.now();
  if (now - told < OUTAGE.gap) return;
  told = now;
  for (const f of [...listeners]) try { f(); } catch (e) { console.warn('[assets]', e); }
}

function over() { down = null; clearTimeout(timer); timer = undefined; tell(); }

export function onRecovered(f: () => void) {
  if (!listeners.size) globalThis.addEventListener?.('online', over);
  listeners.add(f);
  return () => { listeners.delete(f); if (!listeners.size) globalThis.removeEventListener?.('online', over); };
}

export const downloadMark = () => failures;

export function downloadWorked(url: string, mark: number) { good = url; if (down !== null && mark === failures) over(); }

export function downloadFailed(url: string, e: unknown) {
  const err = e as Error | undefined;
  if (!listeners.size || err?.name === 'AbortError' || /: (404|410|416|pack replaced)$/.test(err?.message ?? '')) return;
  failures++;
  if (down !== null) return;
  down = good ?? url; gap = OUTAGE.probe[0];
  later();
}

function later() {
  timer = setTimeout(async () => {
    const url = down;
    if (url === null) return;
    if (!signedOut() && (await works(url))) { if (down !== null) over(); return; }
    if (down === null) return;
    gap = Math.min(gap * 2, OUTAGE.probe[1]);
    later();
  }, gap);
  (timer as { unref?: () => void } | undefined)?.unref?.();
}

async function works(url: string) {
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store', signal: AbortSignal.timeout?.(5000) });
    r.body?.cancel().catch(() => {});
    return r.ok;
  } catch { return false; }
}
