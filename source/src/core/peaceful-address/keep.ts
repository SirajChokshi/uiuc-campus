import { marked } from './choice.ts';

const NAME = 'peaceful';

const keyOf = (part: string) => {
  const k = part.split('=')[0];
  try { return decodeURIComponent(k.replace(/\+/g, ' ')); } catch { return k; }
};
const pageOf = (u: URL) => u.pathname.replace(/index\.html?$/, '');

const game = (to: URL, from: URL) => to.origin === from.origin && pageOf(to) === pageOf(from);
const isGame = (href: string, here: string) => { try { return game(new URL(href, here), new URL(here)); } catch { return false; } };

export function keepIn(href: string, here: string, on: boolean, read: (search: string) => boolean, asked = '', bare = true, stays = false): string {
  let to: URL, from: URL;
  try { to = new URL(href, here); from = new URL(here); } catch { return href; }
  if (!game(to, from)) return href;
  const all = to.search.slice(1).split('&').filter(Boolean), parts = all.filter((p) => keyOf(p) !== NAME);
  if ((parts.length === all.length ? (stays ? bare : bare || !on) : read(to.search)) === on) return href;
  if (!on) parts.push(`${NAME}=false`);
  else if (!bare) parts.push(`${NAME}=true`);
  else if (asked) parts.push(asked);
  to.search = parts.length ? `?${parts.join('&')}` : '';
  return to.href;
}

export interface Remembered { saved(): boolean; hand(href: string | null, on: boolean): void }

interface NavEvent extends Event {
  cancelable: boolean;
  hashChange: boolean;
  downloadRequest?: string | null;
  formData?: unknown;
  navigationType: string;
  destination: { url: string; sameDocument: boolean };
}

export interface AddressHost {
  location: { href: string; search: string; assign(u: string): void; replace(u: string): void };
  history: History;
  document?: Document;
  navigation?: EventTarget;
  open?(u?: string | URL, t?: string, f?: string): unknown;
  addEventListener(t: string, f: (e: Event) => void, o?: boolean): void;
}

export const kept = { rewrites: 0, navigations: 0, links: 0, frames: 0, restored: 0 };

export function keepAddress(w: AddressHost, on: boolean, read: (search: string) => boolean, memory?: Remembered) {
  const asked = on ? w.location.search.slice(1).split('&').find((p) => p && keyOf(p) === NAME && read(`?${p}`)) ?? '' : '';
  const keep = (u: string) => keepIn(u, w.location.href, on, read, asked, memory ? memory.saved() : true);
  const opened = !!memory && !new URLSearchParams(w.location.search).has(NAME);
  const keepHere = (u: string) => (opened ? keepIn(u, w.location.href, on, read, asked, memory!.saved(), true) : keep(u));
  const H = w.history, replace = H.replaceState.bind(H), push = H.pushState.bind(H);
  const mark = (d: unknown) => (memory ? marked(d, on) : d);
  const fix = (u: string | URL | null | undefined) => {
    if (u === null || u === undefined) return u;
    const s = String(u), k = keepHere(s);
    if (k === s) return u;
    kept.rewrites++;
    return k;
  };
  H.replaceState = (d: unknown, t: string, u?: string | URL | null) => replace(mark(d), t, fix(u));
  H.pushState = (d: unknown, t: string, u?: string | URL | null) => push(mark(d), t, fix(u));
  const restore = () => {
    const k = keepHere(w.location.href), m = mark(H.state);
    const unmarked = !!memory && (H.state as { gcPeaceful?: boolean } | null)?.gcPeaceful !== on && m !== H.state;
    if (k === w.location.href && !unmarked) return;
    if (k !== w.location.href) kept.restored++;
    try { replace(m, '', k); } catch {   }
  };
  const hand = (u: string) => { if (memory && isGame(u, w.location.href)) memory.hand(new URL(u, w.location.href).href, on); };

  const open = w.open?.bind(w);
  if (open) w.open = (u, t, f) => {
    const k = u ? keep(String(u)) : u;
    if (k) hand(String(k));
    const r = open(k, t, f);
    memory?.hand(null, on);
    return r;
  };
  w.navigation?.addEventListener('navigate', (e) => {
    const n = e as NavEvent;
    if (n.navigationType === 'traverse' || n.navigationType === 'reload') { restore(); return; }
    if (!n.cancelable || n.downloadRequest != null || n.formData) return;
    const k = n.destination.sameDocument ? keepHere(n.destination.url) : keep(n.destination.url);
    if (k === n.destination.url) {
      if (!n.destination.sameDocument) {
        hand(k);
        setTimeout(() => { if (n.defaultPrevented) memory?.hand(null, on); });
      }
      return;
    }
    n.preventDefault();
    kept.navigations++;
    if (n.destination.sameDocument) { (n.navigationType === 'replace' ? replace : push)(mark(H.state), '', k); return; }
    hand(k);
    if (n.navigationType === 'replace') w.location.replace(k); else w.location.assign(k);
  });
  for (const t of ['popstate', 'pageshow', 'pagehide', 'beforeunload', 'visibilitychange']) w.addEventListener(t, restore, true);
  if (memory) for (const t of ['storage', 'focus']) w.addEventListener(t, restore, true);
  w.navigation?.addEventListener('currententrychange', restore);
  restore();

  const doc = w.document;
  if (doc) {
    const link = (a: Element) => {
      if (a.hasAttribute('download')) return;
      const s = a.getAttribute('href');
      if (s === null) return;
      const k = keep(s);
      if (k !== s) { kept.links++; a.setAttribute('href', k); }
    };
    const follow = (e: Event) => {
      for (const t of e.composedPath()) if ((t as Element).matches?.('a[href], area[href]')) {
        link(t as Element);
        const s = (t as Element).getAttribute('href');
        if (s !== null && (e.type === 'click' || e.type === 'auxclick') && !w.navigation) hand(s);
        return;
      }
    };
    for (const t of ['pointerdown', 'mousedown', 'click', 'auxclick', 'keydown', 'contextmenu', 'focusin']) doc.addEventListener(t, follow, true);
    const frame = (f: Element) => {
      const s = f.getAttribute('src');
      if (!s) return;
      const k = keep(s);
      if (k !== s) { kept.frames++; f.setAttribute('src', k); }
    };
    const scan = (n: Node) => {
      const e = n as Element;
      if (!e.matches) return;
      if (e.matches('iframe')) frame(e);
      for (const f of e.querySelectorAll('iframe')) frame(f);
    };
    if (typeof MutationObserver !== 'undefined') new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') { if ((m.target as Element).matches('iframe')) frame(m.target as Element); }
        else for (const n of m.addedNodes) scan(n);
      }
    }).observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    scan(doc.documentElement);
  }
  if (!memory || w.navigation) return keep;
  return (u: string) => { const k = keep(u); hand(k); return k; };
}
