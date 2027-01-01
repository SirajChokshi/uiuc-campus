
export const RETRIES = 'commons-campus.gpu-retries';

const S = 1000, MIN = 60 * S;
export const STARTUP = 20 * S;
export const BURST = 10 * MIN, PER_BURST = 2;
export const WINDOW = 60 * MIN, PER_WINDOW = 4, PER_TAB = 8;
export const EARLY = 'commons-campus.gpu-early', STARVED = 'commons-campus.gpu-starved';
export const PATIENCE = 5 * S;
export const REFUSALS = 1.5 * S;
export const RETRIED = 'commons-campus.gpu-retried';

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const session = (): Store | null => { try { return sessionStorage ?? null; } catch { return null; } };

export function keep(store: Store | null, key: string, value: string) {
  try {
    if (!store) return false;
    store.setItem(key, value);
    return store.getItem(key) === value;
  } catch { return false; }
}

export const mayRecover = (params: URLSearchParams) => !params.has('capture') && !params.has('webgpu') && params.get('perf') !== 'manual';

export const outOfMemory = (text: string) => /out[\s_-]*of[\s_-]*(device[\s_-]*|host[\s_-]*|video[\s_-]*|gpu[\s_-]*)?memory|insufficient[\s_-]*memory|memory[\s_-]*(exhaust|pressure|limit)|E_OUTOFMEMORY|\bOOM\b|failed to allocate/i.test(text);

export function retries(store: Store | null): number[] | null {
  try {
    if (!store) return null;
    const raw = store.getItem(RETRIES);
    if (raw === null) return [];
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) && list.every((t) => typeof t === 'number' && Number.isFinite(t)) ? list : null;
  } catch { return null; }
}

export interface Loss {
  message: string;
  starved: boolean;
  live: number | null;
  now: number;
}

export type Verdict = { retry: true; history: number[]; once?: string } | { retry: false; why: string };

const lately = (store: Store | null, key: string, now: number) => {
  try { const t = Number(store?.getItem(key) || NaN); return Number.isFinite(t) && now - t < BURST; } catch { return true; }
};

export function judge(loss: Loss, store: Store | null): Verdict {
  const no = (why: string): Verdict => ({ retry: false, why });
  const early = loss.live === null || loss.live < STARTUP, starved = loss.starved || outOfMemory(loss.message);
  if (starved && (early || lately(store, STARVED, loss.now))) return no('out of memory');
  const past = retries(store);
  if (!past) return no('no storage to count retries');
  if (early && lately(store, EARLY, loss.now)) return no('during startup');
  if (past.length >= PER_TAB) return no('too many retries in this tab');
  if (past.filter((t) => loss.now - t < BURST).length >= PER_BURST || past.filter((t) => loss.now - t < WINDOW).length >= PER_WINDOW) return no('repeated losses');
  const once = starved ? STARVED : early ? EARLY : undefined;
  return { retry: true, history: [...past, loss.now], ...(once && { once }) };
}

export const spend = (store: Store | null, history: number[], once?: string) => keep(store, RETRIES, JSON.stringify(history)) && (!once || keep(store, once, String(history[history.length - 1])));

interface AdapterInfo { vendor?: string; architecture?: string; isFallbackAdapter?: boolean }
export interface Adapter { info?: AdapterInfo; isFallbackAdapter?: boolean }
export type AskAdapter = () => Promise<Adapter | null>;

export const software = (a: Adapter) => !!(a.info?.isFallbackAdapter ?? a.isFallbackAdapter) || /swiftshader/i.test(a.info?.architecture ?? '');

export interface Retried { reason: string; soft: boolean }

export const markRetry = (store: Store | null, r: Retried) => keep(store, RETRIED, JSON.stringify(r));

export function takeRetry(store: Store | null): Retried | null {
  try {
    const raw = store?.getItem(RETRIED);
    if (!raw) return null;
    store!.removeItem(RETRIED);
    const r = JSON.parse(raw) as Retried;
    return { reason: String(r.reason || 'device lost'), soft: r.soft === true };
  } catch { return { reason: 'device lost', soft: false }; }
}

export const usable = (a: Adapter | null, soft = false) => !!a && (soft || !software(a));

export function adapterBack(ask: AskAdapter, soft = false, patience = PATIENCE, gap = 250, again = 2000, refusals = REFUSALS): Promise<boolean> {
  return new Promise((done) => {
    let over = false, timer: ReturnType<typeof setTimeout> | undefined, refusedAt: number | null = null;
    const end = (ok: boolean) => { if (over) return; over = true; clearTimeout(timer); clearTimeout(limit); done(ok); };
    const limit = setTimeout(() => end(false), patience);
    const next = (ms: number) => { clearTimeout(timer); timer = setTimeout(tryOnce, ms); };
    function tryOnce() {
      if (over) return;
      next(again);
      const mine = timer;
      const refused = () => {
        if (over) return;
        refusedAt ??= Date.now();
        if (Date.now() - refusedAt >= refusals) end(false);
        else if (mine === timer) next(gap);
      };
      Promise.resolve().then(ask).then((a) => { if (usable(a, soft)) end(true); else refused(); }, refused);
    }
    tryOnce();
  });
}
