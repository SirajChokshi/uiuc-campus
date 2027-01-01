
import { learnedQuality, rememberLower } from '../core/quality.ts';
import type { Quality } from '../core/types.ts';
import { core } from './dual-core.ts';

const SHARED = 'commons-campus.quality.v1';
export const ENGINE_KEY = core.ENGINE_KEY ?? 'commons-campus.quality.engine.v1';
const own = !!(core.ENGINE_KEY && core.engineLearned && core.rememberLower);

type G = { localStorage?: Storage };
const stored = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

function apart<T>(f: () => T, read: () => string | null, write: (v: string) => void = () => {}): T {
  const g = globalThis as G, was = Object.getOwnPropertyDescriptor(g, 'localStorage');
  const view = { getItem: (k: string) => (k === SHARED ? read() : null), setItem: (k: string, v: string) => { if (k === SHARED) write(v); }, removeItem: () => {} };
  Object.defineProperty(g, 'localStorage', { configurable: true, writable: true, value: view });
  try { return f(); } finally { if (was) Object.defineProperty(g, 'localStorage', was); else delete g.localStorage; }
}

export function engineLearned(q: Quality, raw?: string | null): Quality {
  if (own) return raw === undefined ? core.engineLearned!(q) : core.engineLearned!(q, raw);
  const r = raw === undefined ? stored(ENGINE_KEY) : raw;
  return apart(() => learnedQuality(q), () => r);
}

export function engineLower(q: Quality): void {
  if (own) { core.rememberLower!(q, Date.now(), ENGINE_KEY); return; }
  let r = stored(ENGINE_KEY), w = null as string | null;
  apart(() => rememberLower(q), () => r, (v) => { r = w = v; });
  if (w !== null) try { localStorage.setItem(ENGINE_KEY, w); } catch {   }
}
