import { legacyText } from '../../../core/keys/legacy.ts';
import { now } from '../../../core/keys/prompt.ts';
import { peacefulCards } from '../peaceful-offers/hooks.ts';
import { inUnits } from '../../hud/move-guide/units.ts';
import { Cards, type Hint, type MeterView, type OfferView, type ResultView } from '../missions/cards.ts';
import type { Desk } from './desk.ts';
import { cardWords } from './words.ts';

interface Inside {
  pad: boolean; result?: ResultView; offerS: { e: HTMLElement }; resultS: { e: HTMLElement };
  mTip?: HTMLElement; mNote?: HTMLElement; hints(list: Hint[]): HTMLElement;
}
interface Seat { desk: Desk; asked?: Hint[]; note?: string; drawn: string; summary?: string }

const seats = new WeakMap<object, Seat>();
const proto = Cards.prototype;
const { offer, reveal, age, meter, pop } = proto;
const draw = (proto as unknown as Inside).hints;

const shaky = (t: string, pad: boolean) => pad && !!t && legacyText(t, now.context, true) !== t;
const own = (r: Element | null | undefined) => { if (r && !r.hasAttribute?.('data-keys-done')) r.setAttribute?.('data-keys-done', ''); };
const put = (e: Element | null | undefined, t: string) => { if (e && e.textContent !== t) e.textContent = t; };

function acts(c: Inside, list: Hint[]) {
  const e = draw.call(c, list);
  list.forEach((h, i) => put(e.children[i]?.firstElementChild, h.key));
  return e;
}

const settle = (s: Seat, which: 'offer' | 'result', list: Hint[] | undefined, pad: boolean) =>
  s.desk.show(which, list).map((h) => ({ ...h, text: cardWords(h.text, pad) }));

(proto as unknown as Inside).hints = function (list) { return seats.has(this) ? acts(this, list) : draw.call(this, list); };

proto.offer = function (v: OfferView | null, left?: number) {
  const s = seats.get(this), c = this as unknown as Inside;
  if (!s) return offer.call(this, v, left);
  const hints = settle(s, 'offer', v?.hints, c.pad);
  if (!v) return offer.call(this, v, left);
  const text = cardWords(v.text, c.pad);
  offer.call(this, { ...v, hints, text, meta: v.meta?.map((m) => cardWords(m, c.pad)) }, left);
  own(c.offerS?.e);
  if (shaky(text, c.pad)) put(c.offerS.e.querySelector('.gm-text'), text);
};

proto.reveal = function (v: ResultView) {
  const s = seats.get(this), c = this as unknown as Inside;
  if (!s) return reveal.call(this, v);
  const hints = settle(s, 'result', v.hints, c.pad), note = cardWords(v.note, c.pad);
  s.asked = v.hints; s.note = v.note; s.drawn = JSON.stringify([hints, c.pad]);
  reveal.call(this, { ...v, hints, note });
  const e = c.resultS.e;
  own(e);
  if (shaky(note, c.pad)) put(e.querySelector('.gm-rank small'), note);
  if (s.asked?.length && !hints.length) e.append(acts(c, []));
  s.summary = c.result?.summary || undefined;
  if (s.summary) put(e.querySelector('.gm-summary'), cardWords(s.summary, c.pad));
};

proto.age = function (t: number) {
  const s = seats.get(this), c = this as unknown as Inside, was = !!c.result;
  age.call(this, t);
  if (!s || !was) return;
  if (!c.result) { s.asked = undefined; s.desk.show('result', undefined); return; }
  if (!s.asked?.length) return;
  const hints = settle(s, 'result', s.asked, c.pad), k = JSON.stringify([hints, c.pad]);
  if (k === s.drawn) return;
  s.drawn = k;
  const e = c.resultS.e;
  e.querySelector('.gm-acts')?.replaceWith(acts(c, hints));
  put(e.querySelector('.gm-rank small'), cardWords(s.note ?? '', c.pad));
  if (s.summary) put(e.querySelector('.gm-summary'), cardWords(s.summary, c.pad));
};

proto.meter = function (v: MeterView | null) {
  const s = seats.get(this), c = this as unknown as Inside;
  if (!s || !v) return meter.call(this, v);
  const tip = cardWords(v.tip, c.pad), note = cardWords(v.note, c.pad);
  if (shaky(note, c.pad)) { meter.call(this, { ...v, tip, note: c.mNote?.textContent ?? '' }); put(c.mNote, inUnits(note)); own(c.mNote?.parentElement); return; }
  meter.call(this, { ...v, tip, note });
  own(c.mNote?.parentElement);
};

proto.pop = function (stars, parts) {
  const s = seats.get(this), c = this as unknown as Inside;
  return pop.call(this, stars, s && parts ? parts.map((p) => (typeof p === 'string' ? cardWords(p, c.pad) : p)) : parts);
};

peacefulCards(proto);

export function seatCards(cards: object, desk: Desk) {
  if (!(cards instanceof Cards)) return;
  seats.set(cards, { desk, drawn: '' });
}
