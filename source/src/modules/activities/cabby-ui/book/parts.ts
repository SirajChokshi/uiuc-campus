import type { Child, Glyph, Kit, TapOptions } from '../../../hud/phone-os/api.ts';
import type { BookingDriver, BookingPlace } from '../../cabby-core/api.ts';
import { carArt, face, rating } from '../kit/index.ts';
import { carKind, paintOf, placeLook, tripsText } from './logic.ts';

export const SKIP: Glyph = { path: 'M3 5.5v13a.8.8 0 001.3.6L12 13v5.5a.8.8 0 001.3.6l8-6.5a.8.8 0 000-1.2l-8-6.5a.8.8 0 00-1.3.6V11L4.3 4.9A.8.8 0 003 5.5z', fill: true };

export type Parts = ReturnType<typeof parts>;

export function parts(ui: Kit) {
  const d = (cls: string, ...kids: Child[]) => ui.div(cls, ...kids);

  const button = (label: Child, run: () => void, o: TapOptions & { kind?: 'primary' | 'brand' | 'gray' | 'danger'; glyph?: Glyph; small?: boolean } = {}) =>
    ui.tap(d(`cbb-btn cbb-btn-${o.kind ?? 'primary'}${o.small ? ' cbb-btn-small' : ''}`, o.glyph ? ui.glyph(o.glyph) : null, d('cbb-btn-label', label)), run, o);

  const round = (g: Glyph, label: string, run: () => void, key: string) => ui.tap(d('cbb-round', ui.glyph(g)), run, { label, key });

  const place = (p: BookingPlace, dist: string, run: () => void, o: TapOptions = {}) => {
    const look = placeLook(p), note = p.note && p.note.toLowerCase() !== p.name.toLowerCase() ? p.note : '';
    return ui.tap(d('cbb-place', d('cbb-place-icon', ui.glyph(look.glyph)),
      d('cbb-place-main', d('cbb-place-name', p.name), note ? d('cbb-place-note', note) : null),
      d('cbb-place-dist', dist)), run, { key: `place:${p.id}`, ...o });
  };

  const action = (g: Glyph, title: string, sub: Child, run: () => void, o: TapOptions & { trail?: Child } = {}) =>
    ui.tap(d('cbb-place cbb-action', d('cbb-place-icon', ui.glyph(g)), d('cbb-place-main', d('cbb-place-name', title), sub ? d('cbb-place-note', sub) : null),
      o.trail ?? ui.glyph('chevron', 'cbb-chev')), run, o);

  const portrait = (dr: BookingDriver, size: number) => d('cbb-face', face(ui, dr.name || 'Driver', dr.seed ?? 0, size, dr));
  const stars = (dr: BookingDriver) => (dr.rating > 0 ? rating(ui, dr.rating) : null);
  const art = (kind: string, paint: string, w: number) => { const e = d('cbb-carart', carArt(kind, paint, w)); e.style.setProperty('--cbb-paint', paint); return e; };
  const car = (dr: BookingDriver, w: number) => art(carKind(dr.car), paintOf(dr.paint), w);
  const plate = (dr: BookingDriver, small = false) => (dr.plate ? d(`cbb-plate${small ? ' cbb-plate-small' : ''}`, small ? null : d('cbb-plate-top', 'Illinois'), d('cbb-plate-no', dr.plate)) : null);

  const duo = (dr: BookingDriver) => d('cbb-duo', car(dr, 112), d('cbb-duo-face', portrait(dr, 54), dr.rating > 0 ? d('cbb-duo-rate', stars(dr)) : null));

  const driverLine = (dr: BookingDriver, trail?: Child) => d('cbb-driver', portrait(dr, 40),
    d('cbb-grow', d('cbb-driver-name', d('cbb-clip', dr.name || 'Your driver'), stars(dr)), d('cbb-sub cbb-clip', dr.car || tripsText(dr.trips))),
    trail ?? plate(dr, true));

  const head = (title: Child, sub?: Child, side?: Child) => d('cbb-head', d('cbb-grow', d('cbb-title', title), sub ? d('cbb-sub cbb-head-sub', sub) : null), side);

  const badge = (v: Child, unit: Child, tone = '') => d(tone ? `cbb-badge ${tone}` : 'cbb-badge', d('cbb-badge-v', v), unit ? d('cbb-badge-u', unit) : null);

  const note = (g: Glyph, text: Child, tone = 'orange') => d(`cbb-note cbb-tone-${tone}`, ui.glyph(g), d('cbb-grow', text));

  const busy = () => d('cbb-busy', d('cbb-busy-bar'));

  return { d, button, round, place, action, portrait, stars, art, car, plate, duo, driverLine, head, badge, note, busy };
}

export function liveText(ui: Kit, cls = '') {
  const el = ui.el('span', cls);
  let was: string | null = null;
  return { el, set(s: string) { if (s !== was) { was = s; el.textContent = s; } } };
}
