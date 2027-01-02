
import '../core/peaceful.ts';
import type { Quality } from '../core/types.ts';
import { chosenQuality, parseQuality, probeDevice, type Device } from '../core/quality.ts';
import { FELL, RECORDERS, STARTING, learnedIf, route, stubbed, type AdapterLike, type Ask, type Client, type Route, type Settings } from './dual-route.ts';
import { over } from './dual-over.ts';

type Any = any;
interface Files { js: string; css: string[]; pre: string[] }
export interface Page { settings: Settings; box: [number, number, number, number] | null; old: Files; new: Files; pin?: Client; ship?: boolean }

export interface Dual extends Route {
  webgl: boolean;
  tiers: Quality[];
  leave(why: string, url?: URL): void;
  mark(why: string): boolean;
  up(): void;
  trial(query?: string, stored?: { chosen?: string; learned?: string }): Promise<Route>;
  fail(why: string): void;
}

const W = window as Any;
const store = (k: 'localStorage' | 'sessionStorage'): Storage | null => { try { return W[k] ?? null; } catch { return null; } };
const get = (s: Storage | null, k: string) => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const put = (s: Storage | null, k: string, v: string | null) => {
  try {
    if (!s) return false;
    if (v === null) s.removeItem(k); else s.setItem(k, v);
    return v === null || s.getItem(k) === v;
  } catch { return false; }
};

const said = (f: Any): string => String(f?.message ?? f?.why ?? f?.reason ?? f ?? 'unknown').slice(0, 200);

function tell(why: string) {
  const was = Object.getOwnPropertyDescriptor(W, 'game');
  if (was && (!was.configurable || !was.set)) return;
  let g: Any;
  const stamp = (v: Any) => { if (v && typeof v === 'object' && !v.fellBack) v.fellBack = why; return v; };
  Object.defineProperty(W, 'game', {
    configurable: true, enumerable: true,
    get: () => (was ? was.get!.call(W) : g),
    set: (v) => { if (was) was.set!.call(W, stamp(v)); else g = stamp(v); },
  });
}

function link(rel: string, href: string) {
  const l = document.createElement('link');
  l.rel = rel; l.crossOrigin = ''; l.href = href;
  const done = new Promise<void>((ok) => { l.onload = l.onerror = () => ok(); });
  document.head.appendChild(l);
  return done;
}

function start(f: Files, failed: () => void) {
  for (const h of f.pre) void link('modulepreload', h);
  const css = f.css.map((h) => link('stylesheet', h));
  if (css.length) void link('modulepreload', f.js);
  void Promise.all(css).then(() => {
    const s = document.createElement('script');
    s.type = 'module'; s.crossOrigin = ''; s.src = f.js;
    s.onerror = failed;
    document.head.appendChild(s);
  });
}

function broken() {
  W.game = { ready: false, errors: ['the game did not download'] };
  const b = document.getElementById('boot');
  if (b) b.textContent = "Couldn't load the game. Check your connection and reload.";
}

const compiles = () => { try { new Function(''); return true; } catch { return false; } };

export async function enter(page: Page) {
  const params = new URLSearchParams(location.search), S = page.settings;
  const local = store('localStorage'), session = store('sessionStorage');
  const gpu = (navigator as Any).gpu;
  if (page.pin && !params.has('client')) params.set('client', page.pin);
  const ua = navigator.userAgent;
  const ask: Ask = {
    params, settings: S, box: page.box, chosen: chosenQuality(), gpu: !!gpu,
    mobile: /android|iphone|ipad|mobile/i.test(ua) || (/mac/i.test(ua) && navigator.maxTouchPoints > 1),
    recorder: RECORDERS.some((k) => W[k] !== undefined),
    noCompile: !compiles(),
    unshipped: !!page.ship && !document.querySelector('meta[name="gc-ship"]'),
    local: (k) => get(local, k), session: (k) => get(session, k),
    over: (p) => over(p, session),
    adapter: () => new Promise<AdapterLike | null>((ok) => {
      const t = setTimeout(() => ok(null), S.patience);
      Promise.resolve().then(() => gpu.requestAdapter({ powerPreference: 'high-performance' })).then((a) => { clearTimeout(t); ok(a ?? null); }, () => { clearTimeout(t); ok(null); });
    }),
    stubbed: (a) => stubbed(a, W),
    device: () => probeDevice(!!gpu),
  };
  let r: Route;
  try {
    r = await route(ask);
  } catch (e) { r = { client: 'old', why: `routing failed: ${said(e)}` }; }

  const told = `${FELL}.told`;
  if (r.fell) {
    put(session, FELL, r.fell); put(session, STARTING, null);
    if (!get(session, told)) { put(session, told, '1'); tell(`cutover: ${r.fell}`); }
  }

  let gone = false;
  const mark = (why: string) => {
    put(session, STARTING, null); put(session, told, null);
    return put(session, FELL, said(why) || 'unknown');
  };
  const leave = (why: string, url = new URL(location.href)) => {
    if (gone || r.client !== 'new') return;
    gone = true;
    console.warn(`[gpu] falling back to the old client: ${why}`);
    if (!mark(why)) url.searchParams.set('client', 'old');
    W.game = { ready: false, reloading: true, fellBack: `cutover: ${why}`, errors: [] };
    try { history.replaceState(history.state, '', url.href); } catch {   }
    location.reload();
  };
  let seen: Promise<Device> | undefined;
  const trial = (query = '', stored: { chosen?: string; learned?: string } = {}) => {
    return route({ ...ask, params: new URLSearchParams(query), chosen: parseQuality(stored.chosen ?? null), recorder: false, local: () => null, session: () => null, learned: (q) => learnedIf(q, parseQuality(stored.learned ?? null)), device: () => (seen ??= probeDevice(!!gpu)) });
  };
  const d: Dual = { ...r, webgl: S.webgl, tiers: S.tiers, leave, mark, trial, up: () => put(session, STARTING, null), fail: (why) => leave(why) };
  W.__dual = d;
  document.documentElement.dataset.client = r.client;

  const client: Client = r.client;
  if (client === 'old') { start(page.old, broken); return; }

  put(session, STARTING, '1');
  addEventListener('pagehide', d.up);
  const watch = setInterval(() => { if (W.game) { clearInterval(watch); d.up(); } }, 1000);
  const fault = (e: Event) => d.fail(`shipped data: ${said(W.__shipFault ?? (e as CustomEvent).detail)}`);
  addEventListener('shipfault', fault);
  document.addEventListener('shipfault', fault);
  if (W.__shipFault) { leave(`shipped data: ${said(W.__shipFault)}`); return; }
  start(page.new, () => leave('the client did not download'));
}
