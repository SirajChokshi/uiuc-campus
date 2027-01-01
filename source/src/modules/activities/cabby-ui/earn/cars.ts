import type { Page, PageSpec } from '../../../hud/phone-os/api.ts';
import type { CabbyCar, DriveState } from '../../cabby-core/api.ts';
import type { CabbyApp } from '../types.ts';
import { carsSig, refusal } from './model.ts';
import { dealerRow, fee, findDealer, garage, health, tierChip, where } from './parts.ts';

export function carsSheet({ app, cabby }: CabbyApp): PageSpec {
  const d = cabby.drive, ui = app.ui, f = app.phone.fmt;

  function pick(c: CabbyCar, page: Page) {
    const s = d.state(), now = s.cars.find((x) => x.id === c.id);
    if (!now) { page.refresh(); return; }
    if (now.id === s.car?.id) { page.close(); return; }
    const no = refusal(now, s);
    if (no || !d.chooseCar(now.id)) {
      app.phone.sound('error');
      app.toast(no || 'Can’t switch cars right now', 'warning');
      return;
    }
    app.phone.sound('success');
    page.close();
    app.top?.refresh();
    app.toast(`${now.name} selected`, 'check');
  }

  function card(c: CabbyCar, s: DriveState, page: Page): HTMLElement {
    const on = c.id === s.car?.id, off = !!refusal(c, s);
    const e = ui.div(`cbe-car${on ? ' cbe-on' : ''}${off ? ' cbe-off' : ''}`,
      ui.div('cbe-car-top',
        garage(ui, c, 96),
        ui.div('cbe-grow', ui.div('cbe-car-name', c.name), ui.div('cbe-sub cbe-car-sub', ui.el('span', 'cbe-seats', ui.glyph('person-fill'), String(c.seats)), ui.el('span', '', where(c, f)))),
        ui.div('cbe-radio', on ? ui.glyph('check') : c.blocked ? ui.glyph('lock') : null)),
      health(ui, c),
      ui.div('cbe-car-mid', ui.div('cbe-chips cbe-grow', ...c.tiers.map((t) => tierChip(ui, t))), c.blocked ? null : fee(ui, c, f)),
      c.blocked ? ui.div('cbe-blocked', ui.glyph('warning'), ui.div('', c.blocked)) : null);
    if (off) e.setAttribute('aria-disabled', 'true');
    return ui.tap(e, () => pick(c, page), { key: `cbe-car-${c.id}`, autofocus: on, label: `${c.name}, ${c.seats} seats${on ? ', selected' : ''}${c.blocked ? `, ${c.blocked}` : ''}` });
  }

  return {
    title: 'Your cars', className: 'cb-app cbe-page cbe-cars',
    live: () => carsSig(d.state()),
    onShow(page) { if (page.focused) page.focus(page.focused); },
    build(page) {
      const s = d.state();
      if (!s.cars.length) return ui.div('cbe-nocars',
        ui.div('cbe-nocars-art', ui.glyph('car')),
        ui.div('cbe-empty-title', 'You need a car to drive'),
        ui.div('cbe-empty-text', 'Cabby drivers use their own car. Pick one up at a dealer and it will show up here.'),
        ui.button({ label: 'Find a car dealer', glyph: 'nav-fill', key: 'cbe-dealer', run: () => findDealer(app, d) }));
      return [
        s.ride ? ui.div('cbe-banner', ui.glyph('info'), ui.div('', 'Finish this trip to switch cars.')) : null,
        ui.div('cbe-carlist', ...s.cars.map((c) => card(c, s, page))),
        ui.div('cbe-list', dealerRow(app, d, 'Upgrade for higher-paying rides')),
      ];
    },
  };
}
