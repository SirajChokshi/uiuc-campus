import type { Glyph, Kit } from '../../../hud/phone-os/api.ts';
import type { Gig, GigNeed } from '../../cabby-core/api.ts';
import { gigPage } from '../gigmore/index.ts';
import { needGlyph, tradeGlyph } from '../gigmore/view.ts';
import { CATEGORIES, GIG_BRAND } from '../kit/index.ts';
import type { GigsApp } from '../types.ts';
import { backdrop, scene, themeOf } from './art.ts';
import { blocks, catOf, isHere, metres, needsOf, span } from './model.ts';

const MEDAL = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' } as const;

export const look = (g: Gig) => CATEGORIES[catOf(g)] ?? CATEGORIES.other;
export const openGig = (g: GigsApp, id: string) => { g.app.push(gigPage(g, id)); };

export function branded<E extends HTMLElement>(e: E, color?: string): E {
  e.style.setProperty('--gb-brand', GIG_BRAND);
  if (color) e.style.setProperty('--gb-c', color);
  return e;
}

const bit = (ui: Kit, cls: string, glyph: Glyph | null, text: string) => ui.div(cls, glyph ? ui.glyph(glyph) : null, ui.el('span', 'gb-clip', text));

export const away = (g: GigsApp, gig: Gig) => (isHere(gig) ? 'Starts here' : g.app.phone.fmt.dist(metres(gig)));
export const clientOf = (gig: Gig) => gig.client || gig.where || gig.label || look(gig).name;

function facts(g: GigsApp, gig: Gig) {
  const ui = g.app.ui, t = span(gig.seconds);
  return ui.div('gb-facts', bit(ui, isHere(gig) ? 'gb-fact gb-here' : 'gb-fact', isHere(gig) ? 'nav-fill' : 'pin', away(g, gig)), t ? bit(ui, 'gb-fact', 'clock', t) : null);
}

function pay(g: GigsApp, gig: Gig) {
  const ui = g.app.ui;
  return ui.div('gb-pay', ui.div('gb-pay-v', g.app.phone.fmt.money(gig.pay)), gig.estimate ? ui.div('gb-pay-l', 'est.') : null);
}

function need(ui: Kit, n: GigNeed) {
  if (blocks(n)) return bit(ui, 'gb-need gb-unmet', 'lock', n.label);
  return bit(ui, n.kind === 'rank' ? 'gb-need gb-rank' : 'gb-need', needGlyph(n.kind, n.label), n.label);
}

function needs(ui: Kit, gig: Gig) {
  const { shown, more } = needsOf(gig);
  return [...shown.map((n) => need(ui, n)), more ? bit(ui, 'gb-need', null, `+${more}`) : null];
}

function done(ui: Kit, gig: Gig) {
  const n = Math.max(0, Math.floor(gig.completions || 0));
  if (!n && !gig.medal) return null;
  const medal = gig.medal && MEDAL[gig.medal] ? gig.medal : '';
  const e = bit(ui, `gb-done${medal ? ` gb-${medal}` : ''}`, medal ? 'trophy' : 'check', n > 1 ? `${n}×` : 'Done');
  e.title = `${n > 1 ? `Completed ${n} times` : 'Completed'}${medal ? ` · ${MEDAL[medal]}` : ''}`;
  return e;
}

function savedMark(ui: Kit) {
  const e = ui.div('gb-saved', ui.glyph('heart-fill'));
  e.title = 'Saved';
  return e;
}

function spoken(g: GigsApp, gig: Gig, saved: boolean) {
  return [gig.title, clientOf(gig), `${gig.estimate ? 'about ' : ''}${g.app.phone.fmt.money(gig.pay)}`, away(g, gig), span(gig.seconds),
    saved ? 'Saved' : '', gig.completions > 0 ? 'Completed' : '', gig.blocked ? `Unavailable: ${gig.blocked}` : ''].filter(Boolean).join(', ');
}

export const isSaved = (g: GigsApp, id: string) => g.gigs.saved().some((s) => s.id === id);

function whyNot(g: GigsApp, gig: Gig) {
  const why = gig.blocked ?? '';
  return /^Finish the current activity/i.test(why) && g.gigs.active() ? 'Finish or quit your current gig first' : why;
}

export function card(g: GigsApp, gig: Gig, saved = isSaved(g, gig.id), quiet = false): HTMLElement {
  const ui = g.app.ui, c = look(gig), mine = !!gig.blocked && g.gigs.active()?.gig.id === gig.id;
  const e = branded(ui.div(`gb-card${mine ? ' gb-mine' : gig.blocked ? ' gb-blocked' : ''}`,
    ui.div('gb-card-main',
      ui.div('gb-icon', ui.glyph(tradeGlyph(gig)), saved ? savedMark(ui) : null),
      ui.div('gb-card-text',
        ui.div('gb-card-top', ui.div('gb-card-id', ui.div('gb-title', gig.title), ui.div('gb-client', ui.el('span', 'gb-clip', clientOf(gig)))), pay(g, gig)),
        ui.div('gb-card-foot', facts(g, gig), done(ui, gig), ...needs(ui, gig)))),
    mine ? ui.div('gb-why', ui.glyph('play'), ui.div('gb-why-t', 'In progress'))
      : gig.blocked && !quiet ? ui.div('gb-why', ui.glyph('lock'), ui.div('gb-why-t', whyNot(g, gig))) : null,
  ), ui.color(c.color));
  e.dataset.gig = gig.id;
  return ui.tap(e, () => openGig(g, gig.id), { key: gig.id, label: spoken(g, gig, saved) });
}

export function hero(g: GigsApp, gig: Gig, saved: boolean): HTMLElement {
  const ui = g.app.ui, c = look(gig), cat = themeOf(gig), money = g.app.phone.fmt.money(gig.pay);
  const e = ui.div(`gb-hero gb-hero-${cat}`,
    ui.div('gb-hero-art', ui.div('gb-hero-glow'), backdrop(), scene(cat),
      ui.div('gb-hero-top', bit(ui, 'gb-hero-tag', tradeGlyph(gig), gig.label || c.name), saved ? savedMark(ui) : null),
      ui.div('gb-hero-pay', gig.estimate ? ui.div('gb-hero-est', 'Earn about') : ui.div('gb-hero-est', 'Earn'), ui.div(money.length > 5 ? 'gb-hero-v gb-long' : 'gb-hero-v', money))),
    ui.div('gb-hero-body',
      ui.div('gb-hero-title', gig.title),
      ui.div('gb-client', ui.el('span', 'gb-clip', clientOf(gig)), done(ui, gig)),
      ui.div('gb-hero-foot', facts(g, gig), ui.div('gb-hero-go', ui.glyph('arrow-right')))),
  );
  e.dataset.gig = gig.id;
  return ui.tap(e, () => openGig(g, gig.id), { key: `hero:${gig.id}`, label: `Featured: ${spoken(g, gig, saved)}` });
}
