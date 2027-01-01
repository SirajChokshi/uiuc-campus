import type { Page } from '../../../hud/phone-os/api.ts';
import type { DriverProfile, DriveState, Receipt } from '../../cabby-core/api.ts';
import { bars, face, figure, scroller } from '../kit/index.ts';
import type { CabbyApp, Tab } from '../types.ts';
import { carried, earningsSig, firstRange, plural, span, view, type Range, type View } from './model.ts';
import { bigMoney, group, quiet, split } from './parts.ts';
import { receiptPage } from './receipt.ts';

const SLOTS = 6;

export function earningsTab(c: CabbyApp): Tab {
  const { app } = c, d = c.cabby.drive, ui = app.ui, f = app.phone.fmt;
  let range: Range | null = null, picked = -1, grew = false;

  const open = (r: Receipt) => app.push(receiptPage(c, r));
  const choose = (r: Range, page: Page) => { if (r === range) return; range = r; picked = -1; grew = true; page.refresh(); };

  function chart(v: View): HTMLElement {
    const list = v.chart, n = list.length;
    if (picked < 0 || picked >= n) picked = n - 1;
    const few = n < SLOTS;
    const plot = bars(ui, [...list.map((r) => r.total), ...Array<number>(few ? SLOTS - n : 0).fill(0)], { active: picked, color: 'var(--cbe-bar)', height: 88, format: (x) => f.money(x) });
    plot.setAttribute('aria-hidden', 'true');
    if (grew) plot.classList.add('cb-enter');
    const cols = [...plot.children];
    const amount = ui.div('cbe-pick-amount'), what = ui.div('cbe-pick-what');
    const paint = () => {
      const r = list[picked];
      cols.forEach((k, i) => k.classList.toggle('cb-bar-on', i === picked));
      amount.textContent = f.money(r.total);
      what.textContent = `${r.rider || 'Rider'} · ${r.to || 'Trip'}`;
    };
    paint();
    const box = ui.tap(ui.div('cbe-chart', ui.div('cbe-pick', amount, what, ui.glyph('chevron', 'cbe-chev')), ui.div('cbe-chart-plot', plot),
      ui.div('cbe-axis', ui.el('span', '', f.clock(list[0].hour)), v.paid > n && !few ? ui.el('span', '', `Last ${n} trips`) : null, ui.el('span', '', few ? 'Up next' : f.clock(list[n - 1].hour)))), () => open(list[picked]), {
      key: 'cbe-chart', label: 'Recent trips chart',
      adjust: (dir) => { picked = Math.max(0, Math.min(n - 1, picked + dir)); paint(); },
    });
    plot.addEventListener('click', (e) => {
      const b = plot.getBoundingClientRect(), i = Math.max(0, Math.min(cols.length - 1, Math.floor(((e.clientX - b.left) / (b.width || 1)) * cols.length)));
      if (i === picked) return;
      e.stopPropagation();
      if (i >= n) return;
      picked = i; paint(); app.phone.sound('toggle');
    });
    return box;
  }

  function hero(v: View, s: DriveState): HTMLElement {
    const tips = v.e.tips > 0 ? ` · ${f.money(v.e.tips)} in tips` : '';
    return ui.div('cbe-hero',
      ui.div('cbe-hero-top',
        ui.div('cbe-hero-eyebrow', v.range === 'session' ? (s.online ? 'Earned this session' : 'Earned last session') : 'Total earned'),
        v.range === 'session' && s.online ? ui.div('cbe-live', ui.el('i'), 'Online') : null),
      bigMoney(ui, f.money(v.e.total)),
      ui.div('cbe-hero-sub', `${plural(v.paid, 'trip')}${tips}`),
      v.chart.length ? chart(v) : null);
  }

  function breakdown(v: View): HTMLElement {
    const wide = v.parts.length > 3 || v.parts.some((p) => f.money(p.value).length > 6);
    return group(ui, 'Breakdown', null, ui.div('cbe-card',
      split(ui, v.parts),
      ui.div(`cbe-parts${wide ? ' cbe-parts-wide' : ''}`, ...v.parts.map((p) => ui.div(`cbe-part cbe-k-${p.id}`,
        ui.div('cbe-part-name', ui.div('cbe-dot'), p.label),
        ui.div('cbe-part-value', f.money(p.value)),
        ui.div('cbe-part-share', `${Math.round(p.share * 100)}%`))))));
  }

  function stats(v: View): HTMLElement {
    const cell = (glyph: string, value: string, label: string) => {
      const fig = figure(ui, value, label);
      fig.lastElementChild?.prepend(ui.glyph(glyph, 'cbe-stat-icon'));
      return ui.div('cbe-stat', fig);
    };
    return ui.div('cbe-stats',
      cell('car', v.paid.toLocaleString('en-US'), v.paid === 1 ? 'Trip' : 'Trips'),
      cell('cash', f.money(v.perTrip), 'Per trip'),
      cell('clock', span(v.e.seconds), 'Time driving'),
      cell('road', f.dist(v.e.metres), 'Distance'));
  }

  function trip(r: Receipt, i: number): HTMLElement {
    const who = r.rider || 'Rider';
    return ui.tap(ui.div('cbe-trip',
      face(ui, who, r.seed, 40, r),
      ui.div('cbe-grow',
        ui.div('cbe-trip-line', ui.div('cbe-trip-to cbe-grow', r.to || 'Trip'), ui.div('cbe-trip-pay', f.money(r.total))),
        ui.div('cbe-trip-line', ui.div('cbe-trip-sub cbe-grow', `${who} · ${f.clock(r.hour)}`),
          ui.div('cbe-trip-stars', r.tip > 0 ? ui.el('span', 'cbe-trip-tip', `${f.money(r.tip)} tip`) : null, ui.glyph('star-fill'), String(Math.round(r.stars * 10) / 10))))), () => open(r), { key: `cbe-trip-${i}-${r.id}`, label: `${who} to ${r.to}, ${f.money(r.total)}` });
  }

  function empty(v: View, s: DriveState, p: DriverProfile, page: Page): HTMLElement {
    const session = v.range === 'session', before = carried(p), earlier = session && p.lifetime.rides - before > 0;
    const title = earlier ? 'No trips this session' : s.online ? 'Your first fare is close' : before ? 'Welcome to Cabby' : 'Your earnings start here';
    const text = s.online ? 'You’re online. Each trip you finish shows up here with its fare, tip and bonuses.'
      : before && !earlier ? `Your ${plural(before, 'earlier ride')} count toward your profile. Pay for new Cabby trips shows up here.`
      : 'Go online and finish a trip. Fares, tips and bonuses add up here.';
    const ghost = ui.div('cbe-empty-art', ...[38, 62, 48, 84, 70, 100].map((h, i) => { const b = ui.div(`cbe-empty-bar${i === 5 ? ' cbe-on' : ''}`); b.style.height = `${h}%`; return b; }));
    const go = ui.button({ label: s.online ? 'Back to driving' : 'Start driving', glyph: 'steering', key: 'cbe-go', run: () => { page.tab = 'drive'; } });
    go.classList.add('cb-primary');
    const how = (k: string, name: string, why: string) => ui.div(`cbe-how cbe-k-${k}`, ui.div('cbe-part-name', ui.div('cbe-dot'), name), ui.div('cbe-sub', why));
    return ui.div('', ui.div('cbe-empty',
      ui.div('cbe-hero cbe-hero-empty',
        ui.div('cbe-hero-top', ui.div('cbe-hero-eyebrow', session ? 'Earned this session' : 'Earned all time'), s.online ? ui.div('cbe-live', ui.el('i'), 'Online') : null),
        bigMoney(ui, f.money(0)), ghost),
      ui.div('cbe-empty-body',
        ui.div('cbe-empty-title', title),
        ui.div('cbe-empty-text', text),
        go,
        earlier ? ui.button({ label: 'See all-time earnings', kind: 'plain', size: 'medium', block: true, key: 'cbe-all', run: () => choose('all', page) }) : null)),
      earlier && p.history.length ? group(ui, 'Recent trips', null, ui.div('cbe-list', ...p.history.slice(0, 3).map(trip)))
        : earlier ? null : group(ui, 'How you earn', null, ui.div('cbe-card cbe-hows',
        how('fare', 'Fares', 'For every trip'),
        how('tip', 'Tips', 'For great rides'),
        how('bonus', 'Bonuses', 'For streaks'))));
  }

  return {
    id: 'earnings', label: 'Earnings', glyph: 'chart',
    hints: [{ keys: 'Enter', label: 'Select' }, { keys: 'E', pad: ['X'], label: 'Session / All time' }, { keys: '⌫', label: 'Back' }],
    live: () => earningsSig(d.state(), d.profile()),
    control(k, page) {
      if (k === 'alt') { app.phone.sound('toggle'); choose(range === 'session' ? 'all' : 'session', page); return true; }
      return false;
    },
    build(page) {
      const s = d.state(), p = d.profile();
      range ??= firstRange(s, p);
      const v = view(range, s, p);
      const seg = ui.segmented<Range>({ options: [['session', 'This session'], ['all', 'All time']], value: range, change: (r) => choose(r, page) });
      seg.setAttribute('data-key', 'cbe-range');
      if (!v.paid && !v.e.total) return scroller(ui, { title: 'Earnings', cls: 'cbe-earnings' }, seg, empty(v, s, p, page));
      const more = v.paid > v.trips.length;
      const out = scroller(ui, { title: 'Earnings', cls: 'cbe-earnings' }, seg, hero(v, s), stats(v), breakdown(v),
        group(ui, 'Trip history', more ? `Latest ${v.trips.length}` : plural(v.trips.length, 'trip'),
          v.trips.length ? ui.div('cbe-list', ...v.trips.map(trip)) : quiet(ui, 'receipt', 'No receipts saved', 'Your totals are safe. New trips will list their receipts here.'),
          v.old ? ui.div('cbe-foot', `Plus ${plural(v.old, 'ride')} from before Cabby, with no receipts.`) : null));
      grew = false;
      return out;
    },
  };
}
