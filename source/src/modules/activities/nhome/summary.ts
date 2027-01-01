import type { Ctx } from '../../../core/types.ts';
import { confirmCard, expectCard, takeOutcome, type Outcome } from '../../hud/nhome/oneresult.ts';
import type { ResultView } from '../missions/cards.ts';

const CLOCK = /^(New best )?(\d+:\d\d(?::\d\d)?)$/;
const PLAIN = /^(Activity complete|Nailed it)$/;

export function watchWins(ctx: Ctx) {
  ctx.events.on('activity:end', (e) => { if (e?.success) expectCard(); });
  ctx.events.on('activity:result', (e) => confirmCard(e?.pay ?? 0));
}

export function merged(v: ResultView, o: Outcome | undefined = takeOutcome()): ResultView {
  if (!o) return v;
  const parts = o.sub.split(/\s+·\s+/).map((s) => s.trim()).filter((s) => s && s !== v.title && !/^\+\$[\d,]+$/.test(s));
  const rows: [string, string][] = [];
  const notes: string[] = [];
  for (const p of parts) {
    const t = CLOCK.exec(p);
    if (t) rows.splice(0, 1, [t[1] ? 'New best time' : 'Time', t[2]]);
    else notes.push(p);
  }
  const rest = v.rows.filter(([k]) => k !== 'Total earned');
  const pay = o.pay ?? 0;
  return {
    ...v,
    eyebrow: !v.medal && !PLAIN.test(o.title) ? o.title : v.eyebrow,
    summary: notes.join(' · '),
    earned: pay > 0 ? `+$${Math.round(pay).toLocaleString('en-US')}` : '',
    rows: [...rows, ...rest],
  };
}

export const SUMMARY_CSS = `
.gm-result .gm-row > div{flex:1;min-width:0}
.gm-eye span.gm-earned:last-child{color:#86eba9;font-size:1.3em;line-height:.92;letter-spacing:.02em;white-space:nowrap}
.gm-summary{margin-top:.3em;color:#dfe4eb;font-weight:600}
`;

export function dress(card: HTMLElement, v: ResultView) {
  const add = (tag: string, cls: string, text: string) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  if (v.earned) card.querySelector('.gm-eye')?.append(add('span', 'gm-earned', v.earned));
  if (v.summary) card.querySelector('.gm-row')?.after(add('div', 'gm-summary', v.summary));
}
