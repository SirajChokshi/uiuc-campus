import { peaceful } from '../../../core/peaceful.ts';
import type { Cards } from '../missions/cards.ts';
import { answerOk, meterCard, offerCard, popCard, resultCard, sliceOk } from './guard.ts';
import { here } from './rules.ts';
import { calm } from './words.ts';

type Proto = Pick<Cards, 'offer' | 'reveal' | 'meter' | 'pop'>;
interface Inside { result?: { summary?: string }; resultS: { e: HTMLElement } }

export function peacefulCards(p: Proto) {
  const { offer, reveal, meter, pop } = p;
  p.offer = function (v, left) { offer.call(this, offerCard(v), left); };
  p.reveal = function (v) {
    reveal.call(this, resultCard(v));
    const c = this as unknown as Inside;
    if (!peaceful() || !c.result?.summary) return;
    c.result.summary = calm(c.result.summary, here());
    const e = c.resultS.e.querySelector('.gm-summary');
    if (e) e.textContent = c.result.summary;
  };
  p.meter = function (v) { meter.call(this, meterCard(v)); };
  p.pop = function (t, parts) { const [a, b] = popCard(t, parts); pop.call(this, a, b); };
}

interface Way { slice(): { label: string; detail?: string } | null; run(): void }
export const peacefulWay = (a: string, w: Way): Way => ({
  slice() { const s = w.slice(); return s && sliceOk(a, s) ? s : null; },
  run() { if (answerOk(a)) w.run(); },
});

export function peacefulDesk(p: { answered(a: never): boolean }) {
  const was = p.answered;
  p.answered = function (a) { return answerOk(a) && was.call(this, a); };
}
