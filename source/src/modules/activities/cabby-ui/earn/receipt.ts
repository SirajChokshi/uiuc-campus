import type { Kit, PageSpec, PhoneService } from '../../../hud/phone-os/api.ts';
import type { Receipt } from '../../cabby-core/api.ts';
import { CABBY_ICON, face, legs, svg } from '../kit/index.ts';
import type { CabbyApp } from '../types.ts';
import { bonusNote, hash, indexOf, parts, span, verdict } from './model.ts';
import { badge, bigMoney, split, tierChip, tierOf } from './parts.ts';

type Fmt = PhoneService['fmt'];

function barcode(seed: string): SVGSVGElement {
  let n = hash(seed) || 1, x = 0, d = '';
  while (x < 196) {
    n = (n * 1103515245 + 12345) >>> 0;
    const w = 1 + ((n >>> 16) % 3);
    d += `M${x} 0h${w}v24h-${w}z`;
    x += w + 1 + ((n >>> 20) % 3);
  }
  const s = svg(`0 0 ${x} 24`, `<path d="${d}" fill="currentColor"/>`, 'cbe-barcode');
  s.setAttribute('preserveAspectRatio', 'none');
  return s;
}

const cut = (ui: Kit) => ui.div('cbe-cut');

function feedback(ui: Kit, r: Receipt, who: string): HTMLElement {
  const review = r.review?.trim(), badges = r.badges ?? [];
  return ui.div('cbe-slip-sec',
    ui.div('cbe-rider',
      face(ui, who, r.seed, 46, r),
      ui.div('cbe-grow', ui.div('cbe-rider-name', who), ui.div('cbe-stars', ui.stars(r.stars), ui.el('span', 'cbe-sub', verdict(r.stars))))),
    review ? ui.div('cbe-quote', ui.div('cbe-quote-mark', '“'), ui.div('cbe-quote-text', review)) : null,
    badges.length ? ui.div('cbe-badges', ...badges.map((b) => badge(ui, b))) : null,
    !review && !badges.length ? ui.div('cbe-sub cbe-noreview', `${who} didn’t leave a review.`) : null);
}

function route(ui: Kit, r: Receipt, f: Fmt): HTMLElement {
  return ui.div('cbe-slip-sec',
    ui.div('cbe-label', 'Route'),
    legs(ui, [
      { title: r.from || 'Pickup', detail: 'Pickup', kind: 'pickup' },
      ...(r.badges?.includes('Above and beyond') ? [{ title: 'Extra stop', detail: 'Made on the way', kind: 'via' as const }] : []),
      { title: r.to || 'Drop-off', detail: 'Drop-off', kind: 'dropoff' },
    ]),
    ui.div('cbe-facts',
      ui.div('cbe-fact', ui.glyph('road'), f.dist(r.metres)),
      ui.div('cbe-fact', ui.glyph('clock'), span(r.seconds))));
}

function pay(ui: Kit, r: Receipt, f: Fmt): HTMLElement {
  const list = parts(r.fare, r.tip, r.bonus, r.total, [r.tier === 'standard' ? 'Trip fare' : `${tierOf(r.tier).short} fare`, 'Tip', 'Bonus']);
  return ui.div('cbe-slip-sec',
    ui.div('cbe-label', 'Your pay'),
    split(ui, list),
    ...list.filter((p) => p.value || p.id !== 'bonus').map((p) => ui.div(`cbe-line cbe-k-${p.id}${p.value ? '' : ' cbe-line-zero'}`,
      ui.div('cbe-dot'),
      ui.div('cbe-grow', ui.div('', p.label), p.value && p.id === 'bonus' ? ui.div('cbe-line-note', bonusNote(r)) : null),
      ui.div('cbe-num', f.money(p.value)))),
    ui.div('cbe-line cbe-line-total', ui.div('cbe-grow', 'Total'), ui.div('cbe-num', f.money(r.total))));
}

export function receiptPage(c: CabbyApp, r: Receipt): PageSpec {
  const f = c.app.phone.fmt, who = r.rider || 'Your rider';
  const history = c.cabby.drive.profile().history, at = indexOf(history, r);
  let many = at >= 0 && history.length > 1;
  const flip = (d: number) => {
    const next = history[at + d];
    if (!next || !many) return;
    c.app.phone.sound('toggle');
    c.app.replace(receiptPage(c, next));
  };
  const step = (d: number) => c.app.ui.button({ label: d > 0 ? 'Earlier trip' : 'Later trip', glyph: d > 0 ? 'chevron-left' : 'chevron', kind: 'gray', size: 'medium', key: `cbe-flip${d}`, disabled: !history[at + d], run: () => flip(d) });

  return {
    title: 'Trip details', className: 'cb-app cbe-page cbe-receipt', focus: 'none',
    hints: many ? [{ keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'Other trips' }, { keys: '⌫', label: 'Back' }] : undefined,
    control(k, e) {
      if (!many) return false;
      const d = k === 'prev' || k === 'left' ? 1 : k === 'next' || k === 'right' ? -1 : 0;
      if (!d) return false;
      if (!e.repeat) flip(d);
      return true;
    },
    build({ ui, el }) {
      if (el.classList.contains('ph-sheet')) many = false;
      const older = step(1), newer = step(-1);
      newer.classList.add('cbe-flip-next');
      return [
        ui.div('cbe-slip-wrap', ui.div('cbe-slip',
          ui.div('cbe-slip-head',
            ui.div('cbe-slip-brand', ui.div('cbe-wordmark', ui.appIcon(CABBY_ICON, 24), 'Cabby'), ui.div('cbe-slip-when', r.tier !== 'standard' ? tierChip(ui, r.tier) : null, f.clock(r.hour))),
            ui.div('cbe-slip-eyebrow', 'You earned'),
            bigMoney(ui, f.money(r.total)),
            ui.div('cbe-paid', ui.glyph('check'), 'Paid to you')),
          cut(ui), pay(ui, r, f),
          cut(ui), feedback(ui, r, who),
          cut(ui), route(ui, r, f),
          ui.div('cbe-slip-foot', barcode(`${r.id}${r.seed}${r.total}${r.seconds}`), ui.div('cbe-slip-thanks', 'Thanks for driving with Cabby')))),
        many ? ui.div('cbe-flip', older, ui.div('cbe-flip-at', `${at + 1}/${history.length}`), newer) : null,
      ];
    },
  };
}
