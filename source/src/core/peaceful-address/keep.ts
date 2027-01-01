
const NAME = 'peaceful';

const keyOf = (part: string) => {
  const k = part.split('=')[0];
  try { return decodeURIComponent(k.replace(/\+/g, ' ')); } catch { return k; }
};
const pageOf = (u: URL) => u.pathname.replace(/index\.html?$/, '');

export function keepIn(href: string, here: string, on: boolean, read: (search: string) => boolean, asked = ''): string {
  let to: URL, from: URL;
  try { to = new URL(href, here); from = new URL(here); } catch { return href; }
  if (to.origin !== from.origin || pageOf(to) !== pageOf(from)) return href;
  if (read(to.search) === on) return href;
  const parts = to.search.slice(1).split('&').filter((p) => p && keyOf(p) !== NAME);
  if (!on) parts.push(`${NAME}=false`);
  else if (asked) parts.push(asked);
  to.search = parts.length ? `?${parts.join('&')}` : '';
  return to.href;
}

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

export function keepAddress(w: AddressHost, on: boolean, read: (search: string) => boolean) {
  const asked = on ? w.location.search.slice(1).split('&').find((p) => p && keyOf(p) === NAME && read(`?${p}`)) ?? '' : '';
  const keep = (u: string) => keepIn(u, w.location.href, on, read, asked);
  const H = w.history, replace = H.replaceState.bind(H), push = H.pushState.bind(H);
  const fix = (u: string | URL | null | undefined) => {
    if (u === null || u === undefined) return u;
    const s = String(u), k = keep(s);
    if (k === s) return u;
    kept.rewrites++;
    return k;
  };
  H.replaceState = (d: unknown, t: string, u?: string | URL | null) => replace(d, t, fix(u));
  H.pushState = (d: unknown, t: string, u?: string | URL | null) => push(d, t, fix(u));
  const restore = () => {
    const k = keep(w.location.href);
    if (k === w.location.href) return;
    kept.restored++;
    try { replace(H.state, '', k); } catch {   }
  };

  const open = w.open?.bind(w);
  if (open) w.open = (u, t, f) => open(u ? keep(String(u)) : u, t, f);
  w.navigation?.addEventListener('navigate', (e) => {
    const n = e as NavEvent;
    if (!n.cancelable || n.downloadRequest != null || n.formData || n.navigationType === 'traverse' || n.navigationType === 'reload') return;
    const k = keep(n.destination.url);
    if (k === n.destination.url) return;
    n.preventDefault();
    kept.navigations++;
    if (n.destination.sameDocument) { (n.navigationType === 'replace' ? replace : push)(H.state, '', k); return; }
    if (n.navigationType === 'replace') w.location.replace(k); else w.location.assign(k);
  });
  for (const t of ['popstate', 'pageshow', 'pagehide', 'beforeunload', 'visibilitychange']) w.addEventListener(t, restore, true);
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
      for (const t of e.composedPath()) if ((t as Element).matches?.('a[href], area[href]')) { link(t as Element); return; }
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
  return keep;
}
