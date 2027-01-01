import type { Quality } from '../../types.ts';
import { keep, type Store } from './glrecover-policy.ts';

const MIN = 60_000;
export const FELL = 'commons-campus.webgl';
export const SINCE = 'commons-campus.gpu-fallback';
export const OURS = 'fallback';
export const COOL = 5 * MIN, COOL_FAULT = 30 * MIN, COOL_MOST = 120 * MIN;
export const RETURNS = 3;
export const CAP: Quality = 'low';
export const BLOCK = 150_000;

export interface Fell {
  why: string;
  at: number;
  n: number;
  soft: boolean;
  over?: boolean;
}

const read = (store: Store | null, k: string) => { try { return store?.getItem(k) ?? null; } catch { return null; } };
const drop = (store: Store | null, k: string) => { try { store?.removeItem(k); } catch {   } };

function stored(store: Store | null): Fell | null {
  try {
    const f = JSON.parse(read(store, SINCE) ?? 'null') as Fell | null;
    if (!f || typeof f.why !== 'string' || !Number.isFinite(f.at)) return null;
    return { why: f.why, at: f.at, n: Number.isInteger(f.n) && f.n > 0 ? f.n : 0, soft: f.soft === true, ...(f.over === true && { over: true }) };
  } catch { return null; }
}

export function fell(store: Store | null, why: string, now: number, soft: boolean): Fell {
  const before = stored(store), f: Fell = { why: why.slice(0, 200), at: now, n: before ? before.n + 1 : 0, soft };
  keep(store, FELL, f.why);
  keep(store, SINCE, JSON.stringify(f));
  return f;
}

export function endFall(store: Store | null, f: Fell) {
  drop(store, FELL);
  keep(store, SINCE, JSON.stringify({ ...f, over: true }));
}

export function fallOf(params: URLSearchParams, store: Store | null): Fell | null {
  const asked = params.get('webgl'), why = read(store, FELL), f = stored(store);
  const old = !!why && !f;
  if (asked !== null && asked !== OURS && !(asked === '' && old)) return null;
  if (f && !f.over && why) return f;
  if (why || asked === OURS) return { why: why ?? 'unknown', at: 0, n: f?.n ?? 0, soft: f?.soft ?? false };
  return null;
}

const lostDevice = (why: string) => /device lost|no adapter/i.test(why);

export function dueAt(f: Fell) {
  return f.at && f.at + Math.min(COOL_MOST, (lostDevice(f.why) ? COOL : COOL_FAULT) * 2 ** Math.min(f.n, 8));
}

export const mayReturn = (f: Fell, now: number) => f.n < RETURNS && (now >= dueAt(f) || now < f.at - MIN);

const ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];
export const capped = (q: Quality): Quality => (ORDER.indexOf(q) > ORDER.indexOf(CAP) ? CAP : q);

export type Refusal = 'blocked' | 'off' | 'none';
export function refusal(message: string): Refusal {
  if (/caused context loss|was blocked/i.test(message)) return 'blocked';
  if (/GL_(VENDOR|RENDERER) = Disabled|GPU access .*disallowed|disabled/i.test(message)) return 'off';
  return 'none';
}

export const back: { ready: boolean; held: boolean; reload: () => void } = { ready: false, held: false, reload: () => {} };

export function heldNote(name: string, pick?: Quality | 'auto') {
  if (!back.held || (pick && pick !== 'auto' && capped(pick) === pick)) return '';
  return `Held at ${name} while compatibility graphics are on. Higher levels return with full graphics.`;
}

export async function outwait(first: Refusal | null, look: () => Promise<Refusal | null>, most = BLOCK, gap = 5000): Promise<Refusal | null> {
  const until = Date.now() + most;
  let now = first;
  while (now === 'blocked' && Date.now() < until) {
    await new Promise((ok) => setTimeout(ok, gap));
    now = await look();
  }
  return now;
}
