import { peacefulService } from '../../peaceful-gigs/service.ts';
import type { PhoneService, WidgetSpec } from '../../../hud/phone-os/api.ts';
import type { CabbyService, GigsService } from '../../cabby-core/api.ts';
import { CABBY_ICON, CATEGORIES, GIGS_ICON } from '../kit/index.ts';
import { cabbyCard, DRIVE, gigsCard, RIDE } from './copy.ts';

export function cabbyWidget(cabby: CabbyService): WidgetSpec {
  let phone: PhoneService | undefined;
  const card = (p: PhoneService) => cabbyCard(cabby.drive.state(), cabby.drive.profile(), cabby.booking?.state() ?? null, p.fmt);
  return {
    size: 'small', order: 12,
    params: () => (!cabby.drive.state().online && (cabby.booking?.state().phase ?? 'idle') !== 'idle' ? RIDE : DRIVE),
    live: () => { if (!phone) return ''; const c = card(phone); return `${c.status}|${c.amount}|${c.label}|${c.foot ?? c.rating}`; },
    build(p) {
      phone = p;
      const ui = p.ui, c = card(p), fresh = c.rating === 'New';
      return ui.div(`cbl-w cbl-cabby cbl-${c.tone}`,
        ui.div('cbl-top', ui.appIcon(CABBY_ICON, 22), ui.div('cbl-status', ui.div('cbl-dot'), ui.div('cbl-cut', c.status))),
        ui.div('cbl-mid', ui.div(`cbl-big${c.amount.length > 6 ? ' cbl-long' : ''}`, c.amount), ui.div('cbl-sub cbl-cut', c.label)),
        c.foot ? ui.div('cbl-foot', ui.glyph('car'), ui.div('cbl-cut', c.foot)) : ui.div('cbl-foot', ui.glyph(fresh ? 'sparkle' : 'star-fill'), fresh ? 'New driver' : c.rating));
    },
  };
}

export function gigsWidget(gigs: GigsService): WidgetSpec {
  gigs = peacefulService(gigs);
  let phone: PhoneService | undefined;
  const card = (p: PhoneService) => { const a = gigs.active(); return gigsCard(a, a ? [] : gigs.list({ sort: 'best' }), p.fmt); };
  return {
    size: 'small', order: 14,
    params: () => { const c = !gigs.active() && phone ? card(phone) : null; return c?.gig ? { gig: c.gig.id } : undefined; },
    live: () => { if (!phone) return ''; const c = card(phone); return `${c.tag}|${c.title}|${c.pay}|${c.meta}`; },
    build(p) {
      phone = p;
      const ui = p.ui, c = card(p), cat = c.gig ? CATEGORIES[c.gig.category] ?? CATEGORIES.other : null;
      return ui.div('cbl-w cbl-gigs',
        ui.div('cbl-top', cat ? ui.icon(cat.glyph, cat.color, 22) : ui.appIcon(GIGS_ICON, 22), ui.div('cbl-tag cbl-cut', c.tag)),
        ui.div(`cbl-title${c.title.length > 24 ? ' cbl-long' : ''}`, c.title),
        ui.div('cbl-row', c.pay ? ui.div('cbl-pay', c.pay) : null, ui.div(`cbl-sub ${c.pay ? 'cbl-cut' : 'cbl-wrap'}`, c.meta)));
    },
  };
}
