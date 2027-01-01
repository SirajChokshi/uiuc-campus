import { keep, mayRecover, outOfMemory, type Store } from '../core/hillclimb/gpuloss/glrecover-policy.ts';

const S = 1000;
export const GL_WINDOW = 30 * 60 * S;
export const GL_RETRIES = 'commons-campus.gl-retries';
export const GL_CAP = 'commons-campus.gl-cap';
export const NET_RETRY = 'commons-campus.engine-net';
export const ENGINE_PATIENCE = 180 * S;
export const BROKEN_FRAMES = 10;
export const GL_PER_WINDOW = 2;

export const TIERS = ['low', 'medium', 'high', 'ultra'] as const;
export type Tier = (typeof TIERS)[number];
const rank = (q: string | null | undefined) => TIERS.indexOf(q as Tier);

export interface Dual { client?: string; why?: string; fell?: unknown; webgl?: boolean }

export function guards(params: URLSearchParams, measured = false, dual?: Dual | null) {
  const asked = params.get('glplay');
  if (asked === 'on' || asked === '1') return true;
  if (asked === 'off' || asked === '0') return false;
  if (dual && dual.webgl !== true) return false;
  return !measured && mayRecover(params) && !params.has('perf') && !params.has('noguide');
}

export const text = (e: unknown) => String((e as Error)?.message ?? e);

export const networkFault = (m: string) => /failed to fetch|networkerror|network error|load failed|error loading dynamically imported|importing a module script failed|dynamically imported module|: (408|429|5\d\d)\b/i.test(m) && !outOfMemory(m);

export type StartVerdict = { act: 'retry' | 'fallback' | 'stay'; why: string };

export function judgeStart(message: string, installed: boolean, store: Store | null): StartVerdict {
  if (!installed) return { act: 'stay', why: 'no engine in this build' };
  if (networkFault(message)) {
    let tried = true;
    try { tried = !store || !!store.getItem(NET_RETRY); } catch {   }
    if (!tried && keep(store, NET_RETRY, '1')) return { act: 'retry', why: 'download failed' };
    return { act: 'fallback', why: 'download failed again' };
  }
  return { act: 'fallback', why: outOfMemory(message) ? 'out of memory' : 'engine failed' };
}

export class Streak {
  private n = 0;
  private limit: number;
  total = 0;
  constructor(limit = BROKEN_FRAMES) { this.limit = limit; }
  note(failed: boolean) {
    if (!failed) { this.n = 0; return false; }
    this.total++;
    return ++this.n >= this.limit;
  }
}

const lower = (q: Tier): Tier => TIERS[Math.max(0, rank(q) - 1)];

export function capAfter(q: string | undefined, reason: string, why = ''): Tier | null {
  if (rank(q) < 0) return null;
  const t = q as Tier, hard = why === 'out of memory' || outOfMemory(reason) || /soon after a retry|repeated losses|too many retries/.test(why);
  const top: Tier = t === 'ultra' ? 'high' : t;
  return hard ? (t === 'ultra' ? 'medium' : lower(t)) : top;
}

export function capOf(store: Store | null, chosen = ''): Tier | null {
  try {
    const [c, at = ''] = (store?.getItem(GL_CAP) ?? '').split(':');
    return rank(c) >= 0 && at === chosen ? (c as Tier) : null;
  } catch { return null; }
}

export function lowerCap(store: Store | null, cap: Tier | null, chosen = '') {
  if (!cap) return;
  const was = capOf(store, chosen);
  if (!was || rank(cap) < rank(was)) keep(store, GL_CAP, `${cap}:${chosen}`);
}

export const capped = <T extends string>(q: T, cap: Tier | null): T => (cap && rank(q) > rank(cap) ? (cap as string as T) : q);

export type GlVerdict = { reload: true; history: number[]; cap: Tier | null } | { reload: false; why: string };

export function judgeGlLoss(loss: { message: string; live: number | null; tier?: string; now: number }, store: Store | null): GlVerdict {
  let past: number[] | null = null;
  try {
    const raw = store ? store.getItem(GL_RETRIES) : undefined;
    const list: unknown = raw === undefined ? null : raw === null ? [] : JSON.parse(raw);
    if (Array.isArray(list) && list.every((t) => typeof t === 'number' && Number.isFinite(t))) past = list;
  } catch {   }
  if (!past) return { reload: false, why: 'no storage to count retries' };
  const recent = past.filter((t) => loss.now - t < GL_WINDOW);
  if (recent.length >= GL_PER_WINDOW) return { reload: false, why: 'repeated losses' };
  const hard = recent.length > 0 || loss.live === null || loss.live < 20 * S || outOfMemory(loss.message);
  return { reload: true, history: [...recent, loss.now], cap: hard && rank(loss.tier) >= 0 ? lower(loss.tier as Tier) : null };
}

export const spendGl = (store: Store | null, history: number[]) => keep(store, GL_RETRIES, JSON.stringify(history));

export function forgive(store: Store | null) {
  try { for (const k of [GL_RETRIES, GL_CAP, NET_RETRY]) store?.removeItem(k); } catch {   }
}
