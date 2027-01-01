import { opening } from '../../../activities/free-roam/api.ts';
import { leadHeading } from './opening-label.ts';
import type { ActivityInfo } from '../../../activities/api.ts';
import { say } from '../../dom.ts';
import type { Shortcut } from '../../gameplay.ts';
import type { Child, KeyHint, Page, PageSpec } from '../../phone-os/api.ts';
import { money, timer } from '../../util.ts';
import { cover, g, glyph, medalArt, rings, skyOf } from './art.ts';
import { about, enRoute, grouped, MEDALS, packReady, pitch, placeLinks, retryName, SHELF_LOOK, shelfOf, tally, type Board, type Shelf } from './model.ts';
import { ACCENT, bar, blocked, growing, head, HINTS, list, Live, longList, medalName, row, runCard, sorter, tinted, where, type Ctx } from './view.ts';

const TABS = [
  { id: 'today', label: 'Today', glyph: 'star-fill', title: 'Activities' },
  { id: 'browse', label: 'Browse', glyph: 'grid', title: 'Browse' },
  { id: 'awards', label: 'Awards', glyph: g('medal'), title: 'Awards' },
];
const ROOT_HINTS: KeyHint[] = [...HINTS, { keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Tab' }];
const look = (s: Shelf) => SHELF_LOOK[s.id] ?? SHELF_LOOK.more;

export function hero(c: Ctx, live: Live, a: ActivityInfo, eyebrow: string) {
  const { w, ui } = c, d = about(a), shelf = shelfOf(a.kind), ch = d.chapter;
  const card = ui.div('activities-hero', cover(shelf, a.id, ch?.n, 22),
    ui.div('activities-herotop', ui.div('activities-tag', eyebrow), ch ? ui.div('activities-tag dim', `Chapter ${ch.n} of ${ch.of}`) : null),
    ui.div('activities-herobody',
      ui.div('activities-herotitle', a.name),
      d.text ? ui.div('activities-herotext', say(pitch(d.text, 100))) : null,
      ui.div('activities-herofoot',
        ui.div('activities-herometa', a.reward > 0 ? ui.el('b', '', money(a.reward)) : null, live.text(ui.el('span'), () => where(w, a))),
        ui.div('activities-cta', a.kind === 'intro' ? (opening.saved() ? 'Resume' : 'Begin') : 'View', ui.glyph('chevron')))));
  card.style.background = skyOf(shelf, a.id, ch?.n)[4];
  return ui.tap(card, () => c.open(a), { key: `hero:${a.id}` });
}

function tile(c: Ctx, s: Shelf) {
  const { ui, app } = c, l = look(s), done = s.list.filter((a) => a.done).length;
  const e = ui.div('activities-tile', glyph(ui, l.glyph, 'activities-watermark'), glyph(ui, l.glyph, 'activities-tileicon'),
    ui.div('activities-tilename', s.name), ui.div('activities-tilecount', done ? `${done} of ${s.list.length} done` : `${s.list.length} ${s.list.length === 1 ? 'activity' : 'activities'}`));
  return ui.tap(tinted(e, l), () => app.push(shelfPage(c, s)), { key: `shelf:${s.id}` });
}
const tiles = (c: Ctx, b: Board) => c.ui.div('activities-tiles', ...b.shelves.map((s) => tile(c, s)));

function strip(c: Ctx, b: Board) {
  const { ui, app } = c, n = b.shelves.length;
  const e = ui.div('activities-strip', ...b.shelves.map((s) => {
    const l = look(s);
    return ui.tap(tinted(ui.div('activities-cat', ui.div('activities-catbox', glyph(ui, l.glyph)), ui.div('activities-catname', l.short)), l), () => app.push(shelfPage(c, s)), { key: `shelf:${s.id}`, label: `${s.name}, ${s.list.length}` });
  }));
  e.style.gridTemplateColumns = `repeat(${n > 5 ? 3 : n}, minmax(0, 1fr))`;
  return e;
}

function retryCard(c: Ctx, q: Shortcut) {
  const { ui, app } = c;
  return ui.tap(ui.div('activities-retry', ui.div('activities-round', ui.glyph('refresh')),
    ui.div('activities-main', ui.div('activities-eyebrow', 'Retry'), ui.div('activities-name', retryName(q)), ui.div('activities-meta', q.detail))),
  () => app.leave(q.run), { key: `link:${q.label}`, disabled: q.disabled });
}

function linkRow(c: Ctx, q: Shortcut) {
  const { ui, app, w } = c, r = /^Reputation/.test(q.label) ? w.A?.reputation : undefined;
  const o = { key: `link:${q.label}`, title: q.label, subtitle: q.detail, disabled: q.disabled, run: () => app.leave(q.run) };
  return ui.row({ ...o, glyph: q.icon, color: r ? ACCENT : q.color });
}

function gear(c: Ctx, rest: Shortcut[]) {
  const { w, ui } = c, A = w.A, rows = rest.map((q) => linkRow(c, q));
  if (A?.useItem && A.inventory) {
    const n = packReady(A), pack = w.phone.app('pack');
    if (pack || A.openBackpack) rows.push(ui.row({ key: 'pack', title: 'Backpack', subtitle: n ? `${n} ${n === 1 ? 'item' : 'items'} ready to use` : 'Items you buy are kept here', glyph: 'pack', color: 'brown',
      run: () => { if (pack) w.phone.open('pack'); else c.app.leave(() => A.openBackpack?.()); } }));
  }
  return rows.length ? [head(ui, 'Gear'), ui.section(null, rows)] : [];
}

const none = (c: Ctx) => c.ui.empty({ glyph: 'star', title: 'Nothing on right now', text: 'Explore campus and check back later.' });

function today(c: Ctx, live: Live, page: Page): Child[] {
  const { w, ui } = c, A = w.A, b = w.board(), links = placeLinks(w.links(), enRoute(A)), out: Child[] = [];
  if (A?.objective) out.push(runCard(c, live, links.ride));
  out.push(blocked(c), ...links.retry.map((q) => retryCard(c, q)));
  if (!b.list.length && !A?.objective) out.push(none(c));

  const lead = b.lead ?? (A?.objective || b.short ? undefined : b.picks[0]);
  if (lead) out.push(hero(c, live, lead, leadHeading(lead, !!b.lead)));
  const all = { label: 'See all', key: 'all', run: () => { page.tab = 'browse'; } };
  if (!b.short && b.shelves.length) out.push(...(lead ? [strip(c, b)] : [head(ui, 'Categories', all), tiles(c, b)]));
  const picks = b.picks.filter((a) => a !== lead);
  if (picks.length) out.push(head(ui, 'Suggested', all), list(ui, ...picks.map((a) => row(c, live, a, { rich: true }))));

  if (b.short) {
    for (const gr of grouped(b.list.filter((a) => a !== lead))) out.push(head(ui, gr.title), list(ui, ...gr.list.map((a) => row(c, live, a, { rich: true, grouped: true }))));
  }
  out.push(...gear(c, links.rest));
  return out;
}

function browse(c: Ctx, live: Live, page: Page): Child[] {
  const b = c.w.board();
  if (!b.list.length) return [none(c)];
  const [order, seg] = sorter(page, b.list);
  return [b.shelves.length > 1 ? tiles(c, b) : null, seg, longList(c, live, page, b.list, order)];
}

function awards(c: Ctx, live: Live, page: Page): Child[] {
  const { w, ui } = c, A = w.A, b = w.board(), t = tally(b.list, A?.list ?? []), col = A?.collectibles;
  const won = t.won.length, out: Child[] = [];
  const parts = [
    { label: 'Completed', v: t.total ? t.done / t.total : 0, text: `${t.done}`, of: `/${t.total}`, color: '#f0641a' },
    { label: 'Medals', v: t.total ? won / t.total : 0, text: `${won}`, of: '', color: '#f5b301' },
    ...(col?.total ? [{ label: 'Keepsakes', v: col.found / col.total, text: `${col.found}`, of: `/${col.total}`, color: '#17a67a' }] : []),
  ];
  out.push(ui.div('activities-summary', rings(parts, 112), ui.div('activities-legend', ...parts.map((p) => {
    const e = ui.div('', ui.div('activities-cap', p.label), ui.div('activities-fig', p.text, p.of ? ui.el('small', '', p.of) : null));
    e.style.setProperty('--r', p.color); return e;
  }))));
  if (won) out.push(ui.div('activities-ladder', ...MEDALS.map((m) => ui.div('activities-rung', medalArt(m, 30, !t.medals[m]), ui.div('activities-val', t.medals[m]), ui.div('activities-sub', medalName(m))))));

  const r = A?.reputation, rep = w.links().find((q) => /^Reputation/.test(q.label));
  if (r) {
    const v = r.next ? (r.points - r.from) / Math.max(1, r.next - r.from) : 1;
    const card = ui.div('activities-panel side', ui.div('activities-rank', r.level), ui.div('activities-main', ui.div('activities-name', r.title),
      ui.div('activities-meta', [r.next ? `${Math.max(0, Math.round(r.next - r.points))} rep to level ${r.level + 1}` : 'Top level', r.payBonus ? `+${Math.round(r.payBonus * 100)}% pay` : ''].filter(Boolean).join(' · ')), bar(ui, v)),
    rep ? ui.glyph('chevron', 'ph-chev') : null);
    out.push(head(ui, 'Reputation'), rep ? ui.tap(card, () => c.app.leave(rep.run), { key: 'rep', disabled: rep.disabled }) : card);
  }
  const hunt = b.list.find((a) => a.kind === 'collectibles');
  if (hunt && col?.total) out.push(head(ui, 'Keepsakes'), list(ui, row(c, live, hunt)));
  if (t.story.total) out.push(head(ui, 'Story'), ui.div('activities-panel', ui.div('activities-panelhead', ui.div('activities-name', 'Chapters finished'), ui.div('activities-aside', `${t.story.done} of ${t.story.total}`)), bar(ui, t.story.done / t.story.total)));

  if (won) out.push(head(ui, 'Medals earned', String(won)), longList(c, live, page, t.won, 'near', { bare: true }));
  const times = t.times.filter((a) => !a.medal);
  if (times.length) out.push(head(ui, 'Best times'), longList(c, live, page, times, 'near', { bare: true, row: (a) => ({ sub: `${a.completions || 1} ${a.completions && a.completions > 1 ? 'wins' : 'win'}`, trail: ui.div('activities-time', timer(a.bestTime!)) }) }));
  if (!won && !times.length) out.push(ui.div('activities-quiet', glyph(ui, 'medal'), ui.div('activities-name', 'Your first medal is waiting'), ui.div('activities-note', 'Finish races, games and jobs to collect medals and best times here.')));
  return out;
}

export function rootPage(c: Ctx, tab?: string): PageSpec {
  const live = new Live();
  return {
    title: 'Activities', className: 'activities activities-root', tabs: TABS, tab, hints: ROOT_HINTS,
    live: () => c.w.all(),
    build: (p) => {
      live.clear(); p.state.grow = [];
      p.setTitle(TABS.find((t) => t.id === p.tab)?.title ?? 'Activities');
      return p.tab === 'browse' ? browse(c, live, p) : p.tab === 'awards' ? awards(c, live, p) : today(c, live, p);
    },
    frame: live.frame,
    control: (k, _e, p) => { if (k === 'down' || k === 'zoomOut') growing(p); },
  };
}

export function shelfPage(c: Ctx, s: Shelf): PageSpec {
  const { w, ui } = c, live = new Live(), l = look(s), fig = (v: string, t: string) => ui.div('', ui.div('activities-bannertitle', v), ui.div('activities-tilecount', t));
  return {
    title: s.name, large: true, className: 'activities activities-shelf',
    live: () => w.all(),
    build: (p) => {
      live.clear(); p.state.grow = [];
      const items = w.board().list.filter((a) => shelfOf(a.kind) === s.id);
      if (!items.length) return none(c);
      const done = items.filter((a) => a.done).length, best = Math.max(0, ...items.map((a) => a.reward || 0));
      const [order, seg] = sorter(p, items);
      const top = tinted(ui.div('activities-banner', glyph(ui, l.glyph, 'activities-watermark'),
        ui.div('activities-figs', fig(String(items.length), items.length === 1 ? 'Activity' : 'Activities'), fig(String(done), 'Completed'), best ? fig(money(best), 'Top pay') : null),
        bar(ui, done / items.length, 'light')), l);
      return [top, seg, longList(c, live, p, items, order)];
    },
    frame: live.frame,
    control: (k, _e, p) => { if (k === 'down' || k === 'zoomOut') growing(p); },
  };
}
