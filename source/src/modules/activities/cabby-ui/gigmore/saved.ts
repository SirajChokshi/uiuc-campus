import type { Page } from '../../../hud/phone-os/api.ts';
import type { Gig } from '../../cabby-core/api.ts';
import { gigCard } from '../gigs/index.ts';
import { scroller } from '../kit/index.ts';
import type { GigsApp, Tab } from '../types.ts';
import { savedArt } from './art.ts';
import { plural } from './model.ts';
import { group, inner, inset, save, scrollStep, TAB_HINTS } from './view.ts';

function cardId(el: HTMLElement | null): string | undefined {
  return el?.closest<HTMLElement>('[data-gig]')?.dataset.gig;
}

export function savedTab(g: GigsApp): Tab {
  const { app, gigs } = g, ui = app.ui;
  const hint = (p: Page, what: string) => p.setHints?.([TAB_HINTS[0], ...(what ? [{ keys: 'E', pad: ['X'], label: what }] : []), ...TAB_HINTS.slice(1)]);
  const cards = (list: Gig[]) => ui.div('gm-ui-cards', ...list.map((x) => { const w = ui.div('gm-ui-slot', gigCard(g, x)); w.dataset.gig = x.id; return w; }));
  const browse = (p: Page) => { p.tab = 'browse'; };

  return {
    id: 'saved', label: 'Saved', glyph: 'heart',
    hints: TAB_HINTS,
    live: () => `${gigs.active()?.gig.id ?? ''}|${gigs.saved().map((x) => `${x.id}:${x.pay}:${x.blocked ?? ''}`).join()}`,
    build(p) {
      const list = gigs.saved(), active = gigs.active();
      if (!list.length) {
        const ideas = gigs.list().filter((x) => !x.blocked && x.id !== active?.gig.id).slice(0, 3);
        hint(p, ideas.length ? 'Save' : '');
        return inset(scroller(ui, { title: 'Saved', cls: 'gm-ui-tab' },
          ui.div(`gm-ui-empty${ideas.length ? ' gm-ui-snug' : ''}`, savedArt(),
            ui.div('gm-ui-empty-title', 'Keep the good ones'),
            ui.div('gm-ui-empty-text', 'Tap the heart on any gig and it’ll wait for you here until you’re ready.'),
            ui.button({ key: 'gm-ui-browse', label: 'Find gigs', glyph: 'search', size: 'medium', autofocus: true, run: () => browse(p) })),
          ideas.length ? group(ui, 'Worth a look', null, cards(ideas)) : null));
      }
      hint(p, 'Remove');
      const mine = list.filter((x) => x.id === active?.gig.id), rest = list.filter((x) => !mine.includes(x));
      const open = rest.filter((x) => !x.blocked), later = rest.filter((x) => !!x.blocked);
      const worth = open.reduce((t, x) => t + (x.pay || 0), 0);
      const sub = `${plural(list.length, 'gig')} saved${worth ? ` · ${app.phone.fmt.money(worth)} up for grabs` : ''}`;
      return inset(scroller(ui, { title: 'Saved', subtitle: sub, cls: 'gm-ui-tab' },
        mine.length ? group(ui, 'Under way', null, cards(mine)) : null,
        open.length ? (later.length || mine.length ? group(ui, 'Ready now', String(open.length), cards(open)) : cards(open)) : null,
        later.length ? group(ui, 'Not available now', String(later.length), cards(later)) : null,
        ui.div('gm-ui-more', ui.button({ key: 'gm-ui-browse', label: 'Find more gigs', glyph: 'plus', kind: 'tinted', size: 'medium', run: () => browse(p) }))));
    },
    control(c, p) {
      if (c === 'alt') {
        const id = cardId(p.focused);
        if (!id) return false;
        save(g, id); p.refresh();
        return true;
      }
      return scrollStep(p, inner(p), c);
    },
  };
}
