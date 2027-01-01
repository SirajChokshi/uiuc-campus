import type { Child, Control, KeyHint, Page, PageSpec } from '../../../hud/phone-os/api.ts';
import type { Gig, GigCategory, GigSort } from '../../cabby-core/api.ts';
import { activeCard, gigEarningsTab } from '../gigmore/index.ts';
import { CATEGORIES, scroller } from '../kit/index.ts';
import type { GigsApp, Tab } from '../types.ts';
import { emptyArt } from './art.ts';
import { branded, card, hero } from './card.ts';
import { gigMap, type GigMap } from './map.ts';
import { board, greeting, PAGE, plural, session, signature, SORTS, spent, type Board, type Filters } from './model.ts';
import { rail, reveal } from './rail.ts';

export function gigCard(g: GigsApp, gig: Gig): HTMLElement { return card(g, gig); }

const SORT_GLYPH = { path: 'M8 19V5m-4 4l4-4 4 4M16 5v14m-4-4l4 4 4-4' };
const SELECT: KeyHint = { keys: 'Enter', label: 'Select' }, BACK: KeyHint = { keys: '⌫', label: 'Back' }, TABS: KeyHint = { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Tabs' };
const SORT_HINT: KeyHint = { keys: 'E', pad: ['X'], label: 'Sort' };
const HINTS = {
  list: [SELECT, SORT_HINT, { keys: 'R', pad: ['Y'], label: 'Map' }, TABS, BACK],
  map: [SELECT, { keys: '←→', label: 'Browse' }, SORT_HINT, { keys: 'R', pad: ['Y'], label: 'List' }, TABS, BACK],
  one: [SELECT, SORT_HINT, { keys: 'R', pad: ['Y'], label: 'List' }, TABS, BACK],
  none: [SELECT, TABS, BACK],
} satisfies Record<string, KeyHint[]>;

const sortOf = (id: GigSort) => SORTS.find((s) => s.id === id) ?? SORTS[0];
const nameOf = (c: GigCategory) => (CATEGORIES[c] ?? CATEGORIES.other).name;

export function browseTab(g: GigsApp): Tab {
  const { app, gigs } = g, { ui, phone } = app;
  const f = session;
  if (gigs.active()) f.view = 'list';
  let busy = false, shown = PAGE, top = 0, chipX = -1, heroX = 0, settle = false, focusKey = '';
  let root: HTMLElement | undefined, seen: HTMLElement | null = null, map: GigMap | undefined, now: Board | undefined, onMap = false, earnTab = '';

  let stale = false, since = 1, drawn = '';
  const off = gigs.subscribe(() => { stale = true; });
  app.onEnd?.(off);

  const find = (key: string) => [...(root?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].find((e) => e.dataset.key === key);

  const change = (page: Page, next: Partial<Filters>) => {
    const view = next.view !== undefined && next.view !== f.view;
    Object.assign(f, next);
    shown = PAGE; heroX = 0; settle = true;
    if (view) top = 0;
    page.refresh();
  };
  const flip = (page: Page) => change(page, { view: f.view === 'map' ? 'list' : 'map' });

  const sortSheet = (page: Page): PageSpec => ({
    title: 'Sort gigs', className: 'cb-app gb-sheet',
    build: (s) => branded(ui.div('gb-sorts', ...SORTS.map((o) => {
      const on = o.id === f.sort;
      const e = ui.div(`gb-sort${on ? ' gb-on' : ''}`, ui.div('gb-sort-i', ui.glyph(o.glyph)),
        ui.div('gb-sort-t', ui.div('gb-sort-n', o.name), ui.div('gb-sort-a', o.about)), ui.div('gb-radio', on ? ui.glyph('check') : null));
      e.setAttribute('aria-checked', String(on));
      return ui.tap(e, () => { s.close(); if (!on) change(page, { sort: o.id }); }, { key: o.id, autofocus: on, label: o.name });
    }))),
  });
  const openSort = (page: Page) => { app.sheet(sortSheet(page)); };

  const earnings = (page: Page) => {
    const s = gigs.stats(), fresh = !s.done && !s.earned, time = spent(s.seconds);
    const recent = (s.history ?? []).filter((r) => r.pay > 0).slice(0, 7).reverse().map((r) => r.pay), peak = Math.max(1, ...recent);
    const spark = recent.length > 1 ? ui.div('gb-spark', ...recent.map((v) => { const i = ui.el('i'); i.style.height = `${Math.max(14, (v / peak) * 100)}%`; return i; })) : null;
    const e = ui.div('gb-earn', ui.div('gb-earn-i', ui.glyph('wallet')),
      ui.div('gb-earn-t', ui.div('gb-earn-v', phone.fmt.money(s.earned), ui.el('span', 'gb-earn-u', 'earned')),
        ui.div('gb-earn-l', fresh ? 'Your first payout lands here' : [`${plural(s.done, 'gig')} done`, time].filter(Boolean).join(' · '))),
      spark, ui.glyph('chevron', 'gb-earn-go'));
    return ui.tap(e, () => { earnTab ||= gigEarningsTab(g).id; page.tab = earnTab; }, { key: 'gb-earn', label: `Earnings: ${phone.fmt.money(s.earned)} from ${plural(s.done, 'gig')}` });
  };

  const header = (page: Page) => ui.div('gb-head',
    ui.div('gb-where', ui.glyph('nav-fill'), ui.el('span', 'gb-clip', phone.placeName() || 'Campus')),
    ui.div('gb-greet', greeting(phone.hour())),
    earnings(page));

  const chipRow = (page: Page, b: Board) => {
    const chip = (id: GigCategory | null, n: number) => {
      const on = f.category === id, c = id ? CATEGORIES[id] ?? CATEGORIES.other : null, name = id ? nameOf(id) : 'All';
      const e = branded(ui.div(`gb-chip${on ? ' gb-on' : ''}`, c ? ui.glyph(c.glyph) : null, ui.el('span', '', name), ui.el('span', 'gb-chip-n', n)), c ? ui.color(c.color) : undefined);
      e.setAttribute('aria-pressed', String(on));
      return ui.tap(e, () => change(page, { category: on ? null : id }), { key: `gb-cat:${id ?? 'all'}`, label: `${name}, ${plural(n, 'gig')}` });
    };
    const r = rail(ui, 'gb-chips', [chip(null, b.all.length), ...b.chips.map((c) => chip(c.id, c.count))], { at: Math.max(0, chipX), moved: (x) => { chipX = x; }, wheel: true });
    if (chipX < 0 || settle) queueMicrotask(() => { const on = r.querySelector<HTMLElement>('.gb-on'); if (on) reveal(r, on, 28, false); chipX = r.scrollLeft; });
    return r;
  };

  const tools = (page: Page) => {
    const s = sortOf(f.sort);
    const sort = ui.tap(ui.div(`gb-sortbtn${f.sort === 'best' ? '' : ' gb-set'}`, ui.glyph(SORT_GLYPH), f.sort === 'best' ? ui.el('span', 'gb-sortl', 'Sort:') : null, ui.el('span', '', s.name), ui.glyph('chevron-down', 'gb-caret')), () => openSort(page), { key: 'gb-sort', label: `Sort: ${s.name}` });
    const opt = (v: Filters['view'], glyph: string, label: string) => ui.div(`gb-view-o${f.view === v ? ' gb-on' : ''}`, ui.glyph(glyph), ui.el('span', '', label));
    const view = ui.tap(ui.div('gb-view', opt('list', 'list', 'List'), opt('map', 'map', 'Map')), () => flip(page), { key: 'gb-view', label: f.view === 'map' ? 'Show list' : 'Show map' });
    return ui.div('gb-tools', sort, view);
  };

  const empty = (title: string, text: string, act?: Child) => ui.div('gb-empty', emptyArt(), ui.div('gb-empty-h', title), ui.div('gb-empty-t', text), act);
  const action = (label: string, key: string, run: () => void) => ui.tap(ui.div('gb-act', label), run, { key });

  const none = (page: Page, b: Board) => {
    if (b.all.length && f.category) return empty(`Nothing in ${nameOf(f.category)} right now`, 'New work turns up through the day. Try another kind in the meantime.', action('Show all gigs', 'gb-clear', () => { focusKey = 'gb-cat:all'; change(page, { category: null }); }));
    if (gigs.active()) return empty('That’s everything for now', 'Finish the gig you have going and check back for more.');
    return empty('No gigs right now', 'It’s quiet around campus. New work turns up through the day, so check back soon.', action('Check again', 'gb-again', () => { page.refresh(); if (!now?.all.length) app.toast('Still quiet out there', 'clock'); }));
  };

  const heading = (t: string, extra?: Child) => ui.div('gb-h', ui.div('gb-h-t', t), extra);

  const feed = (page: Page, b: Board, saved: ReadonlySet<string>): Child[] => {
    const out: Child[] = [];
    if (b.held) out.push(ui.div('gb-held', ui.glyph('lock'), ui.div('gb-why-t', gigs.active() && /^Finish the current/i.test(b.held) ? 'Finish or quit your current gig to take another' : b.held)));
    if (b.heroes.length) {
      const cards = b.heroes.map((x) => hero(g, x, saved.has(x.id)));
      out.push(heading('Featured', ui.glyph('sparkle', 'gb-h-i')),
        cards.length > 1 ? rail(ui, 'gb-heroes', cards, { at: heroX, moved: (x) => { heroX = x; } }) : ui.div('gb-heroes gb-solo', cards[0]));
    }
    if (b.rest.length) {
      const title = f.category ? nameOf(f.category) : b.heroes.length ? 'More gigs' : 'All gigs';
      out.push(heading(title, ui.div('gb-h-n', b.rest.length)), ui.div('gb-list', ...b.rest.slice(0, shown).map((x) => card(g, x, saved.has(x.id), !!b.held))));
      const left = b.rest.length - shown;
      if (left > 0) out.push(ui.div('gb-more', ui.tap(ui.div('gb-morebtn', `Show ${Math.min(PAGE, left)} more`, ui.glyph('chevron-down')), () => {
        focusKey = b.rest[shown].id; shown += PAGE; page.refresh();
      }, { key: 'gb-more' }), ui.div('gb-more-n', `Showing ${shown} of ${b.rest.length}`)));
    }
    return out;
  };

  let stickAt = Infinity;
  const shade = (el: HTMLElement) => { el.classList.toggle('gb-scrolled', top > 4); el.classList.toggle('gb-stuck', top > 4 && top >= stickAt - 1); };

  const restore = (page: Page, el: HTMLElement, bar: HTMLElement | null) => {
    const fresh = settle, key = focusKey;
    settle = false; focusKey = '';
    queueMicrotask(() => {
      if (!el.isConnected) return;
      const mark = el.querySelector<HTMLElement>('.gb-mark');
      stickAt = Infinity;
      if (bar && mark && !onMap) {
        const cap = parseFloat(getComputedStyle(bar).top) || 0;
        stickAt = mark.offsetTop - cap;
        if (fresh) top = Math.min(top, Math.max(0, stickAt));
        el.dataset.inset = String(bar.offsetHeight + cap);
      } else if (!onMap) el.dataset.inset = '50';
      if (!onMap) { el.scrollTop = top; shade(el); }
      const t = key === 'gb-first' ? el.querySelector<HTMLElement>('[data-autofocus]') ?? undefined : key ? find(key) : undefined;
      if (t) page.focus(t);
      seen = page.focused;
    });
  };

  const build = (page: Page): Child => {
    stale = false; since = 0; drawn = signature(gigs);
    const b = (now = board(gigs, f));
    const saved = new Set(gigs.saved().map((x) => x.id));
    const live = activeCard(g);
    if (busy && !live && !focusKey) focusKey = 'gb-first';
    busy = !!live;
    const active = live ? ui.div('gb-active', live) : null;
    onMap = f.view === 'map' && b.all.length > 0;
    page.setHints(b.all.length ? HINTS[onMap ? (b.list.length > 1 ? 'map' : 'one') : 'list'] : HINTS.none);
    const bar = b.all.length ? ui.div('gb-bar', chipRow(page, b), tools(page)) : null;

    if (onMap) {
      map ??= gigMap(g);
      root = branded(ui.div('gb-root gb-mapview', bar, map.build(page, b.list, saved, b.list.length ? null : none(page, b), !!b.held)));
      (map.preview() ?? root.querySelector('.gb-act'))?.setAttribute('data-autofocus', '');
    } else {
      const el = (root = branded(scroller(ui, { cls: 'gb-root gb-feed' }, ui.div('gb-cap'), header(page), active, bar ? ui.div('gb-mark') : null, bar,
        ui.div('gb-results', ...(b.list.length ? feed(page, b, saved) : [none(page, b)])))));
      (active?.querySelector('[data-tap]') ?? el.querySelector('[data-gig]') ?? el.querySelector('.gb-act'))?.setAttribute('data-autofocus', '');
      el.addEventListener('scroll', () => { if (el.isConnected && root === el) { top = el.scrollTop; shade(el); } }, { passive: true });
    }
    restore(page, root, bar);
    return root;
  };

  const sideways = (d: -1 | 1, page: Page): boolean => {
    const el = page.focused;
    if (!el || !root?.contains(el)) return false;
    const r = el.closest<HTMLElement>('.gb-rail');
    if (r) {
      const all = [...r.querySelectorAll<HTMLElement>('[data-tap]')], n = all[all.indexOf(el) + d];
      if (n) { page.focus(n); reveal(r, n, 24); seen = n; phone.sound('move'); }
      return true;
    }
    if (onMap && map?.preview() && (el.closest('.gb-deck') || el.classList.contains('gb-pin'))) {
      const onPin = el.classList.contains('gb-pin');
      map.step(d, page); phone.sound('move');
      if (onPin) { const p = map.pin(); if (p) page.focus(p); }
      seen = page.focused;
      return true;
    }
    return false;
  };

  const jump = (el: HTMLElement | null | undefined, page: Page) => {
    if (!el) return false;
    page.focus(el); seen = el; phone.sound('move');
    const r = el.closest<HTMLElement>('.gb-rail');
    if (r) reveal(r, el, 24);
    return true;
  };

  const toTab = (page: Page) => {
    const t = page.el.querySelector<HTMLElement>('[data-key="tab:browse"]');
    if (t) { page.focus(t); seen = t; phone.sound('move'); }
    return true;
  };

  const rows = (el: HTMLElement): HTMLElement[][] => {
    const out: HTMLElement[][] = [];
    let last: Element | null = null, low = 0;
    for (const t of el.querySelectorAll<HTMLElement>('[data-tap]')) {
      const box = t.getBoundingClientRect(), group = t.closest('.gb-rail, .gb-heroes, .gb-tools') ?? t.parentElement;
      if (out.length && group === last && (box.top < low - 8 || t.closest('.gb-rail, .gb-heroes, .gb-tools'))) out[out.length - 1].push(t);
      else { out.push([t]); low = box.bottom; }
      last = group;
    }
    return out;
  };

  const land = (row: HTMLElement[], from: HTMLElement | null, page: Page) => {
    const el = root!, view = el.getBoundingClientRect();
    const mid = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return (r.left + r.right) / 2; };
    const x = from ? mid(from) : (view.left + view.right) / 2;
    const rail = row[0].closest('.gb-heroes');
    const pool = rail ? row.filter((e) => { const r = e.getBoundingClientRect(); return r.left >= view.left - 4 && r.right <= view.right + 4; }) : row;
    const pick = row.find((e) => e.classList.contains('gb-on')) ?? [...(pool.length ? pool : row)].sort((a, b) => Math.abs(mid(a) - x) - Math.abs(mid(b) - x))[0];
    if (pick.closest('.gb-bar')) {
      if (from?.closest('.gb-results') || !from) el.scrollTop = Math.min(el.scrollTop, Math.max(0, stickAt));
      const keep = el.scrollTop; jump(pick, page); el.scrollTop = keep;
    } else if (pick.closest('.gb-head')) { jump(pick, page); el.scrollTop = 0; }
    else jump(pick, page);
    top = el.scrollTop; shade(el);
    return true;
  };

  const walk = (d: -1 | 1, page: Page): boolean => {
    if (!root) return false;
    const all = rows(root), el = page.focused;
    if (!all.length) return false;
    const i = el ? all.findIndex((r) => r.includes(el)) : -1;
    if (i < 0) {
      if (d > 0 && el) return false;
      const view = root.getBoundingClientRect(), inset = (Number(root.dataset.inset) || 0) * (view.height / (root.offsetHeight || 1));
      const vis = all.filter((r) => { const b = r[0].getBoundingClientRect(); return b.top >= view.top + inset - 8 && b.bottom <= view.bottom + 8; });
      return land((d < 0 ? vis[vis.length - 1] ?? all[all.length - 1] : vis[0] ?? all[0]), null, page);
    }
    const next = all[i + d];
    if (next) return land(next, el, page);
    if (d > 0) return toTab(page);
    root.scrollTop = top = 0; shade(root);
    return true;
  };

  const vertical = (d: -1 | 1, page: Page): boolean => {
    if (!onMap) return walk(d, page);
    const el = page.focused;
    if (!el || !root?.contains(el)) return false;
    const chip = root.querySelector<HTMLElement>('.gb-chip.gb-on');
    if (d < 0 && el.closest('.gb-tools')) return jump(chip, page);
    if (d < 0 && el.closest('.gb-chips')) return true;
    if (d > 0 && el.closest('.gb-chips')) return jump(find('gb-sort'), page);
    if (!map) return false;
    const pin = map.pin(), card = map.preview();
    if (!pin || !card) return false;
    if (d > 0 && el === card) return toTab(page);
    if (el.classList.contains('gb-pin')) return jump(d < 0 ? find('gb-sort') : card, page);
    if (d > 0 && el.closest('.gb-tools')) return jump(pin, page);
    if (d < 0 && (el === card || el.classList.contains('gb-step'))) return jump(pin, page);
    if (d > 0 && el.classList.contains('gb-step')) return jump(card, page);
    return false;
  };

  return {
    id: 'browse', label: 'Find work', glyph: 'briefcase',
    live: () => signature(gigs),
    build,
    frame(dt, page) {
      since += dt;
      if (stale && since > 0.25 && !root?.querySelector('.gb-drag')) {
        stale = false; since = 0;
        if (signature(gigs) !== drawn) { page.refresh(); return; }
      }
      const el = page.focused;
      if (el === seen) return;
      seen = el;
      if (!el || !root?.contains(el)) return;
      const r = el.closest<HTMLElement>('.gb-rail');
      if (r) reveal(r, el, 24);
      if (onMap && el.classList.contains('gb-pin') && el.dataset.gig) map?.choose(el.dataset.gig);
    },
    onShow(page) {
      const el = page.focused;
      if (onMap || !root || !el || top <= 0 || !el.closest('.gb-results')) return;
      const box = root.getBoundingClientRect(), r = el.getBoundingClientRect(), inset = Number(root.dataset.inset) || 0;
      if (r.top >= box.top + inset - 4 && r.bottom <= box.bottom + 4) return;
      const seenNow = [...root.querySelectorAll<HTMLElement>('[data-gig]')].find((c) => c.getBoundingClientRect().top >= box.top + inset - 4);
      if (seenNow) { const keep = top; page.focus(seenNow); root.scrollTop = keep; seen = seenNow; }
    },
    control(c: Control | null, page) {
      if (c === 'left' || c === 'right') return sideways(c === 'left' ? -1 : 1, page);
      if (c === 'up' || c === 'down') return vertical(c === 'up' ? -1 : 1, page);
      if (!now?.all.length) return false;
      if (c === 'alt') { openSort(page); return true; }
      if (c === 'alt2') {
        phone.sound('toggle'); flip(page);
        const first = root?.querySelector<HTMLElement>('[data-autofocus]');
        if (first) { page.focus(first); seen = first; }
        return true;
      }
      return false;
    },
  };
}
