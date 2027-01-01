


export interface Mapped { names: string[]; slots?: string[]; sums?: string[]; away?: string[]; awayAt?: string }
type Get = (url: string, init?: RequestInit) => Promise<Response>;
export type Beneath = Get & { beneath?: (wrap: (get: Get) => Get) => Get };

const AWAY = 'https://uiuc-assets.chokshi.org/';
const NAME = /^p-[0-9a-f]{64}\.bin$/;
const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
const LOCAL_BASE = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})\/$/;
const RANGE = /^bytes=\d+-\d*$/;

const localBase = (at: unknown): at is string => {
  const m = typeof at === 'string' ? LOCAL_BASE.exec(at) : null;
  return !!m && +m[1] <= 65535;
};
const web = (u: URL) => u.protocol === 'http:' || u.protocol === 'https:';

function here(href: string | undefined) {
  try {
    const u = new URL(href ?? '');
    const o = u.protocol === 'blob:' ? new URL(u.origin) : u;
    return web(o) ? o : null;
  } catch { return null; }
}

export function awayBase(awayAt?: unknown, lib?: string, href: string | undefined = globalThis.location?.href) {
  const page = here(href), u = page ?? here(lib);
  if (u && LOCAL.includes(u.hostname)) return localBase(awayAt) ? awayAt : `${u.origin}/__away/`;
  if (!page && href === undefined) {
    if (localBase(awayAt)) return awayAt;
    throw new Error('away packs need a page or a loopback address');
  }
  return AWAY;
}

export const awayUrl = (name: string, awayAt?: unknown, lib?: string) => {
  if (!NAME.test(name)) throw new Error('not an away pack');
  return awayBase(awayAt, lib) + name;
};

export function awayInit(init?: RequestInit): RequestInit {
  const out: RequestInit = { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' };
  const range = init?.headers ? new Headers(init.headers).get('range') : null;
  if (range !== null) {
    if (!RANGE.test(range)) throw new TypeError('away packs are read one range at a time');
    out.headers = { range };
  }
  if (init?.signal) out.signal = init.signal;
  if (init?.cache && init.cache !== 'only-if-cached') out.cache = init.cache;
  if (init?.priority) out.priority = init.priority;
  return out;
}

export const awayFetch = (get: Get, to: string, init?: RequestInit) => {
  let o: RequestInit;
  try { o = awayInit(init); } catch (e) { return Promise.reject(e); }
  return get(to, o);
};

export class Away {
  readonly manifest: string;
  private lib: string;
  private abs: string;
  private map = new Map<string, string>();
  private at?: unknown;

  constructor(lib: string, p: Mapped) {
    this.lib = `${lib}/`;
    this.manifest = `${this.lib}manifest.json`;
    try { this.abs = new URL(this.lib, globalThis.location?.href).href; } catch { this.abs = this.lib; }
    this.set(p);
  }

  set(p: Mapped) {
    this.map.clear();
    this.at = p.awayAt;
    const away = p.away;
    if (!away?.some(Boolean)) return;
    const base = awayBase(this.at, this.abs);
    for (let i = 0; i < away.length; i++) if (away[i]) this.map.set(p.slots?.[i] ?? p.names[i], base + away[i]);
  }

  get empty() { return !this.map.size; }

  to(url: string) {
    const k = url.lastIndexOf('/') + 1, hit = this.map.get(url.slice(k));
    if (!hit) return undefined;
    const dir = url.slice(0, k);
    return dir === this.lib || dir === this.abs ? hit : undefined;
  }

  over(get: Beneath): Get {
    const wrap = (g: Get): Get => (url, init) => { const to = this.to(url); return to ? awayFetch(g, to, init) : g(url, init); };
    return get.beneath ? get.beneath(wrap) : wrap(get);
  }
}

export const awayOf = (lib: string, p: Mapped) => (p.away?.some(Boolean) ? new Away(lib, p) : undefined);

export type AwayRef = [string, string?];
export const awayRef = (p: Mapped, i: number): AwayRef | undefined => (p.away?.[i] ? (typeof p.awayAt === 'string' ? [p.away[i], p.awayAt] : [p.away[i]]) : undefined);
export const awayRead = (get: Get, ref: AwayRef, url: string, init?: RequestInit) => {
  let to: string;
  try { to = awayUrl(ref[0], ref[1], url); } catch (e) { return Promise.reject(e); }
  return awayFetch(get, to, init);
};
