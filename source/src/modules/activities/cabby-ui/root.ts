import type { Page, PageSpec } from '../../hud/phone-os/api.ts';
import { scrollNav } from './nav.ts';
import type { Tab } from './types.ts';

export function tabbed(tabs: Tab[], cls: string, first?: string): PageSpec {
  let cur = tabs.find((t) => t.id === first) ?? tabs[0], shown: Tab | undefined;
  const scroll = new Map<string, number>();
  const inner = (p: Page) => p.body.querySelector<HTMLElement>('[data-scroll]');
  let watched = false;
  const watch = (p: Page) => {
    if (watched) return;
    watched = true;
    p.body.addEventListener('scroll', (e) => { const s = inner(p); if (s && e.target === s && shown) scroll.set(shown.id, s.scrollTop); }, { capture: true, passive: true });
  };
  return {
    style: 'full', className: `cb-app ${cls}`,
    tabs: tabs.map((t) => ({ id: t.id, label: t.label, glyph: t.glyph, badge: t.badge })),
    tab: cur.id, hints: cur.hints, 
    live: () => `${cur.id}|${cur.live?.() ?? ''}`,
    build(p) {
      watch(p);
      const next = tabs.find((t) => t.id === p.tab) ?? tabs[0];
      if (shown && shown !== next && p.visible) { shown.onHide?.(p); shown = next; queueMicrotask(() => { if (p.visible && shown === next) next.onShow?.(p); }); }
      cur = next; shown = next;
      if (p.el.dataset.tab !== cur.id) { p.setChrome(undefined); p.setHints(cur.hints); }
      p.el.dataset.tab = cur.id;
      const at = scroll.get(cur.id) ?? 0;
      if (at) queueMicrotask(() => { const s = inner(p); if (s) s.scrollTop = at; });
      return cur.build(p);
    },
    frame(dt, p) { cur.frame?.(dt, p); },
    control(c, e, p) { if (e.repeat && (c === 'alt' || c === 'alt2')) return true;
      return cur.control?.(c, p) || scrollNav(c, p); },
    onShow(p) { cur.onShow?.(p); },
    onHide(p) { cur.onHide?.(p); },
  };
}
