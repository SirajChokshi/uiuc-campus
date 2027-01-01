import type { Page, PageSpec } from '../../../hud/phone-os/api.ts';
import type { GigCategory, GigRecord } from '../../cabby-core/api.ts';
import { scroller } from '../kit/index.ts';
import type { GigsApp, Tab } from '../types.ts';
import { earnedArt } from './art.ts';
import { categoryOf, findGig, medalName, medalOf, plural, spent, summaryOf, type Summary } from './model.ts';
import { gigPage } from './page.ts';
import { cat, catIcon, group, inner, inset, medalChip, outcome, scrollStep, TAB_HINTS, tint } from './view.ts';

function receipt(g: GigsApp, r: GigRecord): PageSpec {
  const { app, gigs } = g, ui = app.ui, f = app.phone.fmt, k = cat(r.category), m = r.won ? medalOf(r.medal) : undefined;
  const line = (a: string, b: string) => ui.div('gm-ui-row gm-ui-line', ui.div('gm-ui-main gm-ui-line-k', a), ui.div('gm-ui-line-v', b));
  return {
    title: 'Gig receipt', className: 'cb-app gm-ui-receipt',
    build: () => [
      ui.div('gm-ui-receipt-head', catIcon(ui, r.category, 52),
        ui.div('gm-ui-receipt-title', r.title || k.name),
        ui.div(`gm-ui-receipt-pay${r.pay > 0 ? '' : ' gm-ui-none'}`, f.money(r.pay)),
        m ? medalChip(ui, m, `${medalName(m)} medal`) : ui.div(`gm-ui-chip ${r.won ? 'gm-ui-won' : 'gm-ui-lost'}`, ui.glyph(r.won ? 'check' : 'close'), r.won ? 'Completed' : 'Not finished')),
      ui.div('gm-ui-list', line('Outcome', r.won ? 'Completed' : 'Not finished'), line('Category', k.name),
        r.seconds > 0 ? line('Time spent', f.timer(r.seconds)) : null, line('Ended at', f.clock(r.hour))),
    ],
    footer: () => (findGig(gigs, r.id) ? ui.button({ key: 'gm-ui-again', label: r.won ? 'Work this gig again' : 'Try this gig again', autofocus: true, run: () => app.push(gigPage(g, r.id)) }) : null),
  };
}

export function gigEarningsTab(g: GigsApp): Tab {
  const { app, gigs } = g, ui = app.ui, f = app.phone.fmt;
  let only: GigCategory | null = null;

  const hero = (s: Summary, history: GigRecord[]) => {
    const recent = history.slice(0, 10).reverse(), most = Math.max(1, ...recent.map((r) => r.pay));
    const chart = recent.length > 1 ? ui.div('gm-ui-bars', ...recent.map((r) => {
      const b = ui.el('i', r.won ? '' : 'gm-ui-lost');
      b.style.height = `${Math.max(7, (r.pay / most) * 100)}%`;
      return b;
    })) : null;
    return ui.div('gm-ui-hero',
      ui.div('gm-ui-hero-l', ui.glyph('wallet'), 'Total earned'),
      ui.div(`gm-ui-hero-v${s.earned >= 100000 ? ' gm-ui-long' : ''}`, f.money(s.earned)),
      ui.div('gm-ui-hero-sub', s.done ? `From ${plural(s.done, 'gig')} completed` : 'Finish a gig to get paid'),
      chart ? ui.div('gm-ui-chart', chart, ui.div('gm-ui-chart-l', ui.el('span', '', `Last ${recent.length} gigs`), ui.el('span', '', 'Latest'))) : null);
  };

  const stat = (glyph: string, color: string, value: string, label: string) =>
    tint(ui, ui.div('gm-ui-stat', ui.div('gm-ui-stat-l', ui.glyph(glyph), label), ui.div('gm-ui-stat-v', value)), color);

  const split = (p: Page, s: Summary, history: GigRecord[]) => {
    const bar = ui.div('gm-ui-split', ...s.shares.filter((c) => c.share > 0).map((c) => {
      const e = tint(ui, ui.el('i', only && only !== c.id ? 'gm-ui-dim' : ''), cat(c.id).color);
      e.style.flexGrow = String(Math.max(0.02, c.share));
      return e;
    }));
    const rows = s.shares.map((c) => {
      const k = cat(c.id), pct = c.share > 0 && c.share < 0.01 ? '<1%' : `${Math.round(c.share * 100)}%`;
      const e = ui.div(`gm-ui-row gm-ui-share${only === c.id ? ' gm-ui-on' : ''}`, catIcon(ui, c.id, 32),
        ui.div('gm-ui-main', ui.div('gm-ui-row-title', k.name), ui.div('gm-ui-row-sub', `${plural(c.done, 'gig')} · ${pct}`)),
        ui.div('gm-ui-money', f.money(c.earned)));
      if (s.shares.length < 2 || !history.some((r) => categoryOf(r.category) === c.id)) return e;
      return ui.tap(e, () => { only = only === c.id ? null : c.id; p.refresh(); }, { key: `gm-ui-share-${c.id}`, label: `${k.name}, ${f.money(c.earned)}. Filter history` });
    });
    return group(ui, 'By category', null, ui.div('gm-ui-list', ui.div('gm-ui-split-wrap', bar), ...rows));
  };

  return {
    id: 'earned', label: 'Earnings', glyph: 'wallet', hints: TAB_HINTS,
    live() { const s = gigs.stats(), h = s.history[0]; return `${s.earned}|${s.done}|${s.seconds}|${s.history.length}|${h ? `${h.id}${h.hour}${h.pay}` : ''}`; },
    build(p) {
      const st = gigs.stats(), s = summaryOf(st), history = st.history;
      if (!s.earned && !s.done && !history.length) return inset(scroller(ui, { title: 'Earnings', cls: 'gm-ui-tab' },
        ui.div('gm-ui-empty', earnedArt(), ui.div('gm-ui-empty-title', 'Your first payday awaits'),
          ui.div('gm-ui-empty-text', 'Finish a gig and watch your earnings add up here, with every payout and medal.'),
          ui.button({ key: 'gm-ui-browse', label: 'Find your first gig', glyph: 'search', size: 'medium', autofocus: true, run: () => { p.tab = 'browse'; } }))));
      if (only && !history.some((r) => categoryOf(r.category) === only)) only = null;
      const shown = history.map((r, i) => ({ r, i })).filter(({ r }) => !only || categoryOf(r.category) === only);
      const clear = only ? ui.tap(ui.div('gm-ui-filter', cat(only).name, ui.glyph('close')), () => { only = null; p.refresh(); }, { key: 'gm-ui-clear', label: 'Show all history' }) : null;
      return inset(scroller(ui, { title: 'Earnings', cls: 'gm-ui-tab' },
        hero(s, history),
        ui.div('gm-ui-stats',
          stat('check', 'green', String(s.done), 'Gigs done'),
          stat('clock', 'blue', s.seconds ? spent(s.seconds) : '–', 'Time worked'),
          stat('cash', 'orange', s.done ? f.money(s.average) : '–', 'Avg per gig'),
          stat('target', 'purple', s.rate === null ? '–' : `${Math.round(s.rate * 100)}%`, history.length >= 20 ? 'Recent success' : 'Success rate')),
        s.shares.length ? split(p, s, history) : null,
        history.length ? group(ui, 'History', clear, ui.div('gm-ui-list', ...shown.map(({ r, i }) => outcome(app, r, { key: `gm-ui-h-${i}`, run: () => app.sheet(receipt(g, r)) })))) : null));
    },
    control: (c, p) => scrollStep(p, inner(p), c),
  };
}
