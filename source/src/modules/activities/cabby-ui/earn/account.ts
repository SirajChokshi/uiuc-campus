import type { Page } from '../../../hud/phone-os/api.ts';
import type { DriverProfile, DriveState } from '../../cabby-core/api.ts';
import { rating, scroller } from '../kit/index.ts';
import type { CabbyApp, Tab } from '../types.ts';
import { carsSheet } from './cars.ts';
import { accountSig, carFor, condition, feeOf, lookOf, needsLine, nextRank, plural, rankOf, tierInfo, type Rank } from './model.ts';
import { dealerRow, garage, group, medal, quiet, tierChip, tierOf, tinted, where } from './parts.ts';
import { receiptPage } from './receipt.ts';

const CREST: Record<Rank, string> = { new: 'sparkle', brand: 'steering', blue: 'steering', silver: 'shield', gold: 'trophy', platinum: 'gem' };
const CROWN = { path: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z', fill: true };
const FEW = 6;

export function accountTab(c: CabbyApp): Tab {
  const { app } = c, d = c.cabby.drive, ui = app.ui, f = app.phone.fmt;
  let all = false;
  const cars = () => { app.sheet(carsSheet(c)); };
  const gilded = () => Number(app.ctx?.state?.flags?.['activities.gear.livery']) > 0;

  function header(p: DriverProfile, s: DriveState): HTMLElement {
    const rides = p.lifetime.rides, rank = rankOf(p.status, rides), gold = gilded(), next = nextRank(p.status, p.rating, rides);
    const cell = (value: string, label: string, run?: () => void) => {
      const e = ui.div('cbe-head-cell', ui.div(`cbe-head-v${value.length > 8 ? ' cbe-head-long' : ''}`, value), ui.div('cbe-head-l', label));
      return run ? ui.tap(e, run, { key: 'cbe-earned', label: 'See earnings' }) : e;
    };
    let climb: HTMLElement | null = null;
    if (next) {
      const fill = ui.el('i');
      fill.style.width = `${Math.max(3, next.share * 100)}%`;
      climb = ui.div('cbe-climb', ui.div('cbe-climb-top', ui.el('span', 'cbe-climb-name', `Next: ${next.name}`), ui.el('span', '', next.text)), ui.div('cbe-climb-track', fill));
    }
    return ui.div(`cbe-head cbe-rank-${rank}${gold ? ' cbe-gilded' : ''}`,
      ui.div('cbe-head-main',
        ui.div('cbe-me', ui.glyph('person-fill'), ui.div('cbe-crest', ui.glyph(gold ? CROWN : CREST[rank]))),
        ui.div('cbe-grow',
          ui.div('cbe-head-state', ui.el('i', s.online ? 'cbe-on' : ''), s.online ? 'Online now' : 'Offline'),
          ui.div('cbe-head-name', p.status || 'Cabby driver'),
          ui.div('cbe-rate', rides ? rating(ui, p.rating) : ui.el('span', 'cbe-head-note', 'Rated after your first trip'),
            gold ? ui.div('cbe-gold', ui.glyph(CROWN), 'Gold badge') : rides ? ui.el('span', 'cbe-head-note', 'Driver rating') : null))),
      climb,
      ui.div('cbe-head-cells',
        cell(rides.toLocaleString('en-US'), rides === 1 ? 'Trip' : 'Trips'),
        cell(f.money(p.lifetime.total), 'Earned', () => { app.top.tab = 'earnings'; }),
        cell(p.lifetime.metres > 0 ? f.dist(p.lifetime.metres) : '—', 'Driven')));
  }

  function form(p: DriverProfile): HTMLElement {
    const fresh = p.lifetime.rides <= p.legacy && p.acceptance >= 1;
    const acc = Math.max(0, Math.min(1, p.acceptance || 0));
    const tone = fresh ? 'gray' : acc >= 0.8 ? 'green' : acc >= 0.5 ? 'orange' : 'red';
    const lit = Math.min(4, p.streak), fill = ui.el('i');
    fill.style.width = `${fresh ? 0 : acc * 100}%`;
    return ui.div('cbe-form',
      tinted(ui, ui.div('cbe-card cbe-form-cell',
        ui.div('cbe-form-top', ui.div('cbe-form-v', fresh ? '—' : `${Math.round(acc * 100)}%`), ui.div('cbe-flame', ui.glyph('check'))),
        ui.div('cbe-strong', 'Acceptance'),
        ui.div('cbe-sub', fresh ? 'No offers yet' : 'Of recent offers'),
        ui.div('cbe-meter', fill)), tone),
      tinted(ui, ui.div(`cbe-card cbe-form-cell cbe-streak${p.streak ? ' cbe-hot' : ''}`,
        ui.div('cbe-form-top', ui.div('cbe-form-v', String(p.streak)), ui.div('cbe-flame', ui.glyph('flame'))),
        ui.div('cbe-strong', 'Streak'),
        ui.div('cbe-sub', p.streak ? '4★+ trips in a row' : 'Start with 4+ stars'),
        ui.div('cbe-pips', ...Array.from({ length: 4 }, (_, i) => ui.el('i', i < lit ? 'cbe-on' : '')))), p.streak ? 'orange' : 'gray'));
  }

  function praise(p: DriverProfile, page: Page): HTMLElement {
    const list = [...p.compliments].filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
    const total = list.reduce((a, x) => a + x.count, 0);
    const said = p.history.find((r) => r.review?.trim() && r.stars >= 5);
    if (!list.length && !said) return group(ui, 'Compliments', null, quiet(ui, 'thumb', 'No compliments yet', 'Earn 4 or 5 stars with smooth, timely driving and riders’ shout-outs collect here.'));
    const shown = all ? list : list.slice(0, FEW);
    return group(ui, 'Compliments', total ? `${total.toLocaleString('en-US')} received` : null,
      shown.length ? ui.div('cbe-praise', ...shown.map((x) => {
        const l = lookOf(x.name), m = medal(ui, l.glyph, l.color, 'cbe-medal-lg');
        return ui.div('cbe-praise-item', ui.div('cbe-praise-art', m, ui.div('cbe-count', x.count > 99 ? '99+' : String(x.count))), ui.div('cbe-praise-name', x.name));
      })) : null,
      list.length > FEW ? ui.button({ label: all ? 'Show fewer' : `Show all ${list.length}`, kind: 'plain', size: 'small', block: true, key: 'cbe-more', run: () => { all = !all; page.refresh(); } }) : null,
      said ? ui.tap(ui.div('cbe-said', ui.div('cbe-quote-text', `“${said.review.trim()}”`), ui.div('cbe-said-by', ui.stars(said.stars), ui.el('span', 'cbe-grow', said.rider || 'A rider'), ui.glyph('chevron', 'cbe-chev'))),
        () => app.push(receiptPage(c, said)), { key: 'cbe-said' }) : null);
  }

  function tiers(p: DriverProfile, s: DriveState): HTMLElement {
    return group(ui, 'Ride tiers', `${p.tiers.filter((t) => t.open).length} of ${p.tiers.length} open`, ui.div('cbe-list', ...p.tiers.map((t) => {
      const info = tierInfo(t.tier), other = t.open ? undefined : carFor(t.tier, t.needs, s);
      const swap = !t.open && (!!other || !s.car || /car/i.test(t.needs ?? 'car'));
      const row = ui.div(`cbe-tier${t.open ? '' : ' cbe-locked'}`,
        medal(ui, info.glyph, t.open ? (t.tier === 'standard' ? 'var(--cbe-accent)' : tierOf(t.tier).color) : 'gray', 'cbe-medal-sq'),
        ui.div('cbe-grow', ui.div('cbe-strong', t.name || tierOf(t.tier).name),
          ui.div('cbe-sub', t.open ? `${info.about}${info.more ? ` · ${info.more}% higher fares` : ''}` : needsLine(t.needs, t.tier)),
          other ? ui.div('cbe-tier-hint', `Switch to your ${/^[A-Z][a-z]/.test(other.name) ? other.name[0].toLowerCase() + other.name.slice(1) : other.name}`) : null),
        ui.div(t.open ? 'cbe-tier-ok' : 'cbe-tier-lock', ui.glyph(t.open ? 'check' : 'lock')));
      return swap ? ui.tap(row, cars, { key: `cbe-tier-${t.tier}` }) : row;
    })));
  }

  function garageGroup(s: DriveState): HTMLElement {
    const car = s.car;
    const h = car ? condition(car.health) : null, cost = car ? feeOf(car) : null;
    const mine = car && h ? ui.tap(ui.div('cbe-mine',
      ui.div('cbe-mine-top', garage(ui, car, 116), ui.div('cbe-grow', ui.div('cbe-car-name', car.name), ui.div('cbe-sub', where(car, f)),
        tinted(ui, ui.div('cbe-mine-health', ui.el('i'), car.blocked || `${h.pct ? `${h.word} · ${h.pct}%` : h.word}${cost?.fix && cost.value ? ` · ${f.money(cost.value)} fix` : ''}`), car.blocked ? 'red' : h.color))),
      ui.div('cbe-mine-foot', ui.div('cbe-chips cbe-grow', ...car.tiers.map((t) => tierChip(ui, t))), ui.div('cbe-switch', s.cars.length > 1 ? 'Switch' : 'Details', ui.glyph('chevron', 'cbe-chev')))),
    cars, { key: 'cbe-cars', label: `${car.name}. Choose a car` })
      : s.cars.length ? ui.tap(ui.div('cbe-link', medal(ui, 'car', 'blue', 'cbe-medal-sq'), ui.div('cbe-grow cbe-strong', 'Choose a car'), ui.glyph('chevron', 'cbe-chev')), cars, { key: 'cbe-cars' })
      : ui.div('cbe-quiet', ui.div('cbe-quiet-icon', ui.glyph('car')), ui.div('cbe-grow', ui.div('cbe-strong', 'No car yet'), ui.div('cbe-sub', 'Cabby drivers use their own car.')));
    return group(ui, 'Your cars', s.cars.length > 1 ? `${s.cars.length} owned` : null,
      ui.div('cbe-list', mine, dealerRow(app, d, s.cars.length ? 'Upgrade for higher-paying rides' : 'Get directions to the nearest dealer')));
  }

  return {
    id: 'account', label: 'Account', glyph: 'person-fill',
    live: () => `${accountSig(d.state(), d.profile())}:${gilded()}`,
    build(page) {
      const s = d.state(), p = d.profile();
      return scroller(ui, { title: 'Account', cls: 'cbe-account' }, header(p, s),
        p.legacy > 0 ? ui.div('cbe-legacy', ui.glyph('history'), ui.div('', `Includes ${plural(p.legacy, 'ride')} from before Cabby.`)) : null,
        form(p), praise(p, page), p.tiers.length ? tiers(p, s) : null, garageGroup(s));
    },
  };
}
