import './wallet.css';
import type { AppHost, Child, Content, Kit, Page, PageSpec, PhoneService } from '../../phone-os/api.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { cardArt, ICON, MARK, WAVE } from './art.ts';
import { ago, clockOf, detailOf, factsOf, filtered, fit, glyphOf, KEEP, kindOf, Ledger, LOOK, shopKind, signed, titleOf, totals, type Entry, type Filter } from './ledger.ts';

const SHOWN = 6;
const NAME = 'Campus Cash';

const art = (ui: Kit, cls: string, svg: string) => { const e = ui.div(cls); e.innerHTML = svg; return e; };
const amount = (ui: Kit, cls: string, s: string) => ui.div(`${cls} wallet-fit-${fit(s)}`, s);

function badge(ui: Kit, e: Entry) {
  const b = ui.div('wallet-badge', ui.glyph(glyphOf(e)));
  b.style.setProperty('--c', ui.color(LOOK[kindOf(e)].color));
  return b;
}

export default plugin({
  install({ os }) {
    const { ctx, phone } = os, st = ctx.state;
    const book = new Ledger(phone);
    ctx.events.on('money:change', (e) => { if (e) book.add(Number(e.delta), e.reason, phone.played, phone.hour()); });
    ctx.events.on('shop:purchase', (e) => {
      const last = book.list[0];
      if (!e || !last) return;
      book.bought(e.price, shopKind(ctx.services.activities?.shops?.find((s) => s.id === e.businessId)?.kind, String(e.item ?? ''), last.why));
    });
    const balance = () => phone.fmt.money(st.money);
    const sig = () => { const t = totals(st.flags); return `${st.money}|${t.earned}|${t.spent}|${book.version}|${Math.floor(phone.played / 60)}`; };

    const rows = (app: AppHost, list: readonly Entry[]) => list.map((e, i) => app.ui.row({
      key: `tx${i}`, lead: badge(app.ui, e), title: titleOf(e), subtitle: detailOf(e, phone.played),
      trail: app.ui.div(`wallet-amt${e.cents > 0 ? ' wallet-in' : ''}`, signed(e.cents)), chevron: true,
      run: () => app.sheet(detail(e)),
    }));

    const detail = (e: Entry): PageSpec => ({
      title: kindOf(e) === 'other' ? 'Transaction' : LOOK[kindOf(e)].label, className: 'wallet-page wallet-sheet',
      build({ ui }) {
        const facts = factsOf(e);
        return [
          ui.div('wallet-hero', badge(ui, e), amount(ui, `wallet-hero-amt${e.cents > 0 ? ' wallet-in' : ''}`, signed(e.cents)), ui.div('wallet-hero-title', titleOf(e)), ui.div('wallet-hero-sub', `${clockOf(e)} · ${ago(e.at, phone.played)}`)),
          facts.length ? ui.section(null, facts.map(([title, value]) => ui.row({ title, value }))) : null,
        ];
      },
    });

    const empty = (ui: Kit, f: Filter, before: boolean) => ui.div('wallet-empty', ui.glyph('receipt'),
      ui.div('wallet-empty-title', f === 'in' ? 'No money in yet' : f === 'out' ? 'No spending yet' : 'No recent transactions'),
      ui.div('wallet-empty-text', before ? 'Payments you make or receive from now on show up here.' : 'Finish activities to earn cash. Purchases and payouts show up here.'));

    const all = (app: AppHost, first: Filter = 'all'): PageSpec => ({
      title: 'Transactions', className: 'wallet-page', live: sig,
      build(page) {
        const { ui } = page, f = (page.state.f as Filter | undefined) ?? first, list = filtered(book.list, f);
        return [
          ui.segmented<Filter>({ options: [['all', 'All'], ['in', 'Money In'], ['out', 'Money Out']], value: f, change: (v) => { page.state.f = v; page.refresh(); } }),
          list.length ? ui.section({ footer: `Your last ${KEEP} transactions are kept here.` }, rows(app, list)) : empty(ui, f, false),
        ];
      },
    });

    const tile = (app: AppHost, label: string, v: string, f: Filter) => {
      const { ui } = app, gain = f === 'in';
      return ui.tap(ui.div(`ph-card wallet-tile ${gain ? 'wallet-gain' : 'wallet-loss'}`,
        ui.div('wallet-tile-head', ui.div('wallet-tile-dot', ui.glyph(gain ? 'arrow-up' : 'arrow-down')), label),
        amount(ui, 'wallet-tile-v', v), ui.div('wallet-tile-sub', 'All time')), () => app.push(all(app, f)), { key: f });
    };

    const root = (app: AppHost): PageSpec => ({
      title: 'Wallet', className: 'wallet-page', live: sig,
      build(page: Page): Content {
        const { ui } = page, t = totals(st.flags), fresh = !page.state.seen && !os.still;
        page.state.seen = true;
        const card = ui.div(`wallet-card${fresh ? ' wallet-rise' : ''}`, art(ui, 'wallet-art', cardArt()),
          ui.div('wallet-card-top', ui.div('wallet-brand', art(ui, 'wallet-mark', MARK), NAME), art(ui, 'wallet-wave', WAVE)),
          ui.div('wallet-card-end', ui.div('wallet-card-label', 'Balance'), amount(ui, 'wallet-balance', balance())));
        const list = book.list, out: Child[] = [card, ui.div('wallet-tiles', tile(app, 'Earned', t.text.earned, 'in'), tile(app, 'Spent', t.text.spent, 'out'))];
        out.push(ui.div('wallet-head', ui.div('wallet-h', 'Latest Transactions'),
          list.length > SHOWN ? ui.tap(ui.div('wallet-more', 'See All'), () => app.push(all(app)), { key: 'all' }) : null));
        out.push(list.length ? ui.section(null, rows(app, list.slice(0, SHOWN))) : empty(ui, 'all', t.earned + t.spent > 0));
        return out;
      },
    });

    const widget = (p: PhoneService) => {
      const { ui } = p, last = book.list[0];
      return ui.div('ph-card wallet-w', art(ui, 'wallet-art', cardArt()),
        ui.div('wallet-w-top', art(ui, 'wallet-mark', MARK)),
        ui.div('wallet-w-end', ui.div('wallet-w-label', 'Balance'), amount(ui, 'wallet-w-v', balance()),
          ui.div('wallet-w-last', last ? `Last ${signed(last.cents)}` : NAME)));
    };

    return {
      id: 'wallet', name: 'Wallet', order: 35, icon: ICON, tint: 'blue', root,
      widget: { size: 'small', order: 20, build: widget, live: () => `${st.money}|${book.version}` },
    };
  },
});
