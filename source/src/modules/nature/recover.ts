

export const TRIES = 3;

const statusOf = (e: unknown) => {
  const s = (e as { status?: unknown })?.status;
  return typeof s === 'number' ? s : Number(/: ([1-5]\d\d)$/.exec(String((e as Error)?.message ?? e))?.[1] ?? 0);
};

export function missing(e: unknown) {
  const s = statusOf(e);
  return s === 404 || s === 410 || /no packed asset/.test(String((e as Error)?.message ?? e));
}

export function passing(e: unknown) {
  const s = statusOf(e), name = (e as Error)?.name, text = String((e as Error)?.message ?? e);
  if (missing(e)) return false;
  return s >= 500 || s === 408 || s === 429 || s === 401 || s === 403 || name === 'AbortError' || name === 'TimeoutError' || name === 'StallError' || name === 'NetworkError'
    || /failed to fetch|networkerror|load failed|network error|network connection|worker lost|terminated|: short read$|: got a page$/i.test(text);
}

export class Patience {
  private fails = new Map<string, number>();
  private judged = new WeakMap<object, boolean>();
  again(key: string, e: unknown, attempt: object) {
    if (missing(e)) return false;
    if (passing(e)) return true;
    let v = this.judged.get(attempt);
    if (v === undefined) {
      const n = (this.fails.get(key) ?? 0) + 1;
      this.fails.set(key, n);
      this.judged.set(attempt, (v = n < TRIES));
    }
    return v;
  }
  done(key: string) { if (this.fails.size) this.fails.delete(key); }
}

export async function together<T>(work: Promise<T>[]): Promise<T[]> {
  const all = await Promise.allSettled(work);
  return all.map((r) => { if (r.status === 'rejected') throw r.reason; return r.value; });
}
