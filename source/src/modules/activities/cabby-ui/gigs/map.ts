import type { XZ } from '../../../../core/data.ts';
import type { Child, LiveMap, Page } from '../../../hud/phone-os/api.ts';
import type { Gig } from '../../cabby-core/api.ts';
import { tradeGlyph } from '../gigmore/view.ts';
import { GIG_BRAND } from '../kit/index.ts';
import type { GigsApp } from '../types.ts';
import { branded, card, look, openGig } from './card.ts';
import { clusters, fit, isHere, placeOf, spread, type Inset } from './model.ts';

const PIN: [number, number] = [78, 36];

export interface GigMap {
  build(page: Page, list: readonly Gig[], saved: ReadonlySet<string>, empty: Child, quiet: boolean): HTMLElement;
  step(d: -1 | 1, page: Page): void;
  pin(): HTMLElement | undefined;
  preview(): HTMLElement | undefined;
  choose(id: string): void;
}

interface Spot { gigs: Gig[]; at: XZ; el: HTMLElement }

export function gigMap(g: GigsApp): GigMap {
  const { ui, phone } = g.app;
  let map: LiveMap | undefined, shown: Gig[] = [], spots: Spot[] = [], me: XZ = [0, 0], quiet = false;
  let chosen = '', saved: ReadonlySet<string> = new Set(), deck: HTMLElement | undefined, slot: HTMLElement | undefined, count: HTMLElement | undefined;
  let pad: Inset = { top: 34, right: 50, bottom: 200, left: 50 };

  const index = () => Math.max(0, shown.findIndex((x) => x.id === chosen));
  const spot = () => spots.find((s) => s.gigs.includes(shown[index()]));

  const place = () => {
    if (!map) return;
    const w = map.el.clientWidth || 360, h = map.el.clientHeight || 500;
    const pts = spots.map((s): [number, number] => { const [x, y] = map!.project(s.at); return [x, isHere(s.gigs[0]) ? y - 32 : y]; });
    spread(pts, PIN, { w, h }, { ...pad, top: pad.top - 6, bottom: pad.bottom - 6, left: 48, right: 48 }).forEach(([x, y], i) => {
      spots[i].el.style.left = `${Math.round(x)}px`; spots[i].el.style.top = `${Math.round(y)}px`;
    });
  };

  const aim = () => {
    if (!map) return;
    const w = map.el.clientWidth || 360, h = map.el.clientHeight || 500, s = spot();
    const view = fit([me, ...spots.map((q) => q.at)], w - pad.left - pad.right, h - pad.top - pad.bottom);
    map.update({ ...view, padding: pad, me: true, color: GIG_BRAND, route: s && !isHere(s.gigs[0]) ? { from: me, to: s.at, mode: 'drive' } : undefined });
    place();
  };

  const measure = () => {
    if (!deck?.isConnected) return;
    pad = { ...pad, bottom: Math.min(deck.offsetHeight + 40, (map?.el.clientHeight || 500) * 0.55) };
  };

  const paint = () => {
    const i = index(), gig = shown[i];
    if (!gig || !slot) return;
    chosen = gig.id;
    for (const s of spots) { const on = s.gigs.includes(gig); s.el.classList.toggle('gb-on', on); s.el.setAttribute('aria-pressed', String(on)); }
    const c = card(g, gig, saved.has(gig.id), quiet);
    c.dataset.key = 'gb-preview';
    slot.replaceChildren(c);
    if (count) count.textContent = `${i + 1} of ${shown.length}`;
  };

  const choose = (id: string) => {
    if (id === chosen) return;
    const was = spot();
    chosen = id; paint();
    if (spot() !== was) aim();
  };
  const step = (d: -1 | 1, page?: Page) => {
    if (shown.length < 2) return;
    const onPreview = !!page && !!slot && slot.contains(page.focused);
    choose(shown[(index() + d + shown.length) % shown.length].id);
    if (onPreview && slot?.firstElementChild) page!.focus(slot.firstElementChild as HTMLElement);
  };

  const pinOf = (gigs: Gig[]): Spot => {
    const x = gigs[0], many = gigs.length > 1, money = phone.fmt.money(x.pay), shut = gigs.every((q) => q.blocked);
    const e = branded(ui.div(`gb-pin${many ? ' gb-many' : ''}${shut ? ' gb-blocked' : ''}`,
      ui.div('gb-pin-i', ui.glyph(shut ? 'lock' : many ? 'nav-fill' : tradeGlyph(x))), ui.el('span', '', many ? `${gigs.length} here` : money)), ui.color(many ? GIG_BRAND : look(x).color));
    e.dataset.gig = x.id;
    const s: Spot = { gigs, at: placeOf(x, me), el: e };
    ui.tap(e, () => {
      const k = gigs.findIndex((q) => q.id === chosen);
      if (k < 0) choose(x.id);
      else if (many && !e.closest('.ph-keys')) choose(gigs[(k + 1) % gigs.length].id);
      else openGig(g, x.id);
    }, { key: `pin:${x.id}`, label: many ? `${gigs.length} gigs that start here` : `${x.title}, ${money}` });
    return s;
  };

  return {
    choose: (id) => { if (!spot()?.gigs.some((q) => q.id === id)) choose(id); },
    step,
    pin: () => spot()?.el,
    preview: () => (slot?.firstElementChild as HTMLElement | null) ?? undefined,
    build(page, list, marks, empty, hush) {
      if (!map) { map = ui.liveMap({ height: 'fill' }); map.onView(place); }
      me = phone.me(); saved = marks; quiet = hush;
      const groups = clusters(list);
      shown = groups.flat();
      spots = groups.map(pinOf);
      map.overlay.replaceChildren(...spots.map((s) => s.el));
      slot = shown.length ? ui.div('gb-deck-slot') : undefined;
      const arrow = (d: -1 | 1) => ui.tap(ui.div('gb-step', ui.glyph(d < 0 ? 'chevron-left' : 'chevron')), () => step(d), { key: `gb-step${d}`, label: d < 0 ? 'Previous gig' : 'Next gig' });
      count = shown.length > 1 ? ui.div('gb-count') : undefined;
      deck = ui.div('gb-deck', count ? ui.div('gb-pager', arrow(-1), count, arrow(1)) : null, slot ?? empty);
      const root = ui.div('gb-map', map.el, deck, list.length > shown.length ? ui.div('gb-map-note', `Top ${shown.length} of ${list.length}`) : null);
      paint(); aim();
      queueMicrotask(() => { if (root.isConnected && page.body.contains(root)) { measure(); aim(); } });
      return root;
    },
  };
}
