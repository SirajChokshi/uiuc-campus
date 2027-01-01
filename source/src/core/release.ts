

import { keepPeaceful } from './peaceful.ts';

export interface Release {
  id: string;
  library: string;
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']?([\\w.-]*)`, 'i').exec(tag)?.[1] ?? '';

export function releaseOf(html: string): Release | null {
  const tag = /<meta\b[^>]*\bname\s*=\s*["']?gc-release\b[^>]*>/i.exec(html)?.[0];
  const id = tag ? attr(tag, 'content') : '';
  if (tag && id) return { id, library: attr(tag, 'data-library') };
  return /<canvas\b[^>]*\bid\s*=\s*["']?viewport\b/i.test(html) && /<div\b[^>]*\bid\s*=\s*["']?boot\b/i.test(html) ? { id: '', library: '' } : null;
}

export function thisRelease(): Release | null {
  const m = typeof document === 'undefined' ? null : document.querySelector?.<HTMLMetaElement>('meta[name="gc-release"]');
  return m?.content ? { id: m.content, library: m.dataset.library ?? '' } : null;
}

export const EVERY = 120_000, SOONEST = 30_000;

export class ReleaseWatch {
  next: Release | null = null;
  private mine: Release;
  private url: string;
  private found: () => void;
  private last: number;
  private busy = false;

  constructor(mine: Release, url: string, found: () => void, now = Date.now()) {
    this.mine = mine; this.url = url; this.found = found; this.last = now;
  }

  async check(gap = 0, now = Date.now()) {
    if (this.busy || now - this.last < gap) return;
    this.busy = true; this.last = now;
    try {
      const r = await fetch(this.url, { cache: 'no-cache', signal: AbortSignal.timeout?.(15_000) });
      if (!r.ok) { r.body?.cancel().catch(() => {}); return; }
      const seen = releaseOf(await r.text());
      if (!seen || seen.id === this.mine.id || seen.id === this.next?.id) return;
      this.next = seen;
    } catch { return;   } finally { this.busy = false; }
    this.found();
  }
}

export const update: { ready: boolean; count: number; reload: () => void } = { ready: false, count: 0, reload: () => {} };

const HOUR = 3_600_000, TOLD = 'commons-campus.update-told';

export class NoticePace {
  private last = -Infinity;
  private store: Pick<Storage, 'getItem' | 'setItem'> | null;
  constructor(store: () => Pick<Storage, 'getItem' | 'setItem'> = () => sessionStorage) {
    try { this.store = store(); const t = Number(this.store.getItem(TOLD)); if (t > 0) this.last = t; } catch { this.store = null; }
  }
  due(now = Date.now()) { return now - this.last >= HOUR || now < this.last; }
  told(now = Date.now()) {
    this.last = now;
    try { this.store?.setItem(TOLD, String(now)); } catch {   }
  }
}

export function reloadUrl(href: string, kept: boolean, at: { x: number; z: number; yaw: number; y?: number } | null) {
  const u = new URL(href);
  u.searchParams.delete('at');
  if (!kept && at) u.searchParams.set('at', [at.x, at.z, at.yaw, ...(at.y === undefined ? [] : [at.y])].join(','));
  return keepPeaceful(u.href);
}

export function watchRelease(mine: Release, keep: () => string) {
  const page = new URL(location.href); page.hash = '';
  let leaving = false;
  const watch = new ReleaseWatch(mine, page.href, () => {
    update.ready = true; update.count++;
    update.reload = () => {
      if (leaving) return;
      leaving = true;
      try { history.replaceState(history.state, '', keep()); } catch {   }
      location.reload();
    };
  });
  const look = (gap: number) => { if (!document.hidden) void watch.check(gap); };
  const back = () => look(SOONEST);
  setInterval(() => look(EVERY - 1000), EVERY);
  document.addEventListener('visibilitychange', back);
  addEventListener('focus', back); addEventListener('online', back);
  return watch;
}
