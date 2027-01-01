import { takeOutcome } from '../../hud/nhome/oneresult.ts';
import type { Receipt } from '../cabby-core/api.ts';
import { CABBY_COLOR } from '../cabby-core/parts.ts';
import type { ResultView } from '../missions/cards.ts';
import type { Result } from '../missions/flow.ts';
import { merged } from '../nhome/summary.ts';
import type { PackHost } from '../packs.ts';
import type { Activity, Plan } from '../plan.ts';

interface Loop {
  idle?: number;
  gap?: number;
  lead?: unknown;
  cause?: [string, string];
  career?: { known?: number };
  talents?: { remind?: number; owed?: number };
  celebrating?: boolean;
  resultLife?: number;
  encore?: { drop(): void };
  cards?: { reveal(v: ResultView): void; age(t: number): void; resultS?: { e?: HTMLElement } };
  celebrate?(a: Activity, plan: Plan, res: Result, pay: number, time: number, again: boolean): void;
}
interface Inner { flow?: Loop; murmur?: { add(): void } }

export interface LoopLink {
  hold(): void;
  release(): void;
  ending(): { how: string; why: string } | null;
  readonly known: boolean;
  knownKinds(): number;
  finishing(plan: Plan, receipt: () => Receipt | null, lore: boolean): void;
  celebrating(): boolean;
  clear(): void;
}

const BREATH = 15;
export const CARD_FOR = 5;
const ROWS = 2;
const LITE = 'cb-lite';
const CSS = `
.gm-result.${LITE}{width:min(19em,100%);padding:.5em .8em .6em}
.gm-result.${LITE} .gm-row{gap:.6em}
.gm-result.${LITE} .gm-medal{width:2.2em;height:2.2em}
.gm-result.${LITE} .gm-title{margin-top:.15em;font-size:1.25em}
.gm-result.${LITE} .gm-summary{margin-top:.2em;font-size:.95em}
.gm-result.${LITE} .gm-list{margin-top:.3em;font-size:.95em}
.gm-result.${LITE} .gm-rank{margin-top:.45em;padding-top:.4em}
.gm-result.${LITE} .gm-rank-top em{font-size:1.15em}
.gm-result.${LITE} .gm-rank-top b{font-size:1.1em}
.gm-result.${LITE} .gm-rank .gm-bar{height:.25em;margin-top:.35em}
.gm-result.${LITE} .gm-rank small:empty{display:none}
`;

const OWN = new Set(['Fare', 'Tip', 'Bonus', 'Time']);

export function lightCard(v: ResultView, r: Receipt): ResultView {
  const k = Math.max(1, Math.min(5, Math.round(r.stars) || 3));
  const extra = v.rows.filter(([name]) => !OWN.has(name));
  const parts = [r.tip > 0 ? `$${r.tip} tip` : 'No tip', r.bonus > 0 ? `$${r.bonus} bonus` : ''].filter(Boolean);
  return {
    ...v, color: CABBY_COLOR, eyebrow: /Improved/.test(v.eyebrow) ? 'Ride done · Improved' : 'Ride done',
    title: r.rider, summary: [`${'★'.repeat(k)}${'☆'.repeat(5 - k)}`, ...parts].join(' · '),
    earned: v.earned || (r.total > 0 ? `+$${Math.round(r.total)}` : ''),
    rows: extra.slice(0, ROWS), note: '',
  };
}

export function linkLoop(h: PackHost): LoopLink {
  const inner = () => h.ctx.services.activities as unknown as Inner | undefined;
  const loop = () => inner()?.flow;
  const paced = (f: Loop | undefined): f is Loop & { idle: number; gap: number } => !!f && typeof f.idle === 'number' && typeof f.gap === 'number';

  let next: { plan: Plan; receipt: () => Receipt | null; lore: boolean } | null = null;
  let due: { receipt: Receipt; life: number } | null = null;
  let lit = false, hushed = false, styled = false;

  const hook = () => {
    const d = inner(), f = d?.flow, murmur = d?.murmur;
    if (murmur && typeof murmur.add === 'function') {
      const add = murmur.add.bind(murmur);
      murmur.add = () => { if (hushed) hushed = false; else add(); };
    }
    const cards = f?.cards;
    if (!f || !cards || typeof f.celebrate !== 'function' || typeof cards.reveal !== 'function') return;
    const celebrate = f.celebrate, reveal = cards.reveal;
    f.celebrate = function (a, plan, res, pay, time, again) {
      const mine = next?.plan === plan ? next : null;
      next = null; due = null; lit = false;
      if (mine) {
        hushed = !mine.lore;
        queueMicrotask(() => { hushed = false; });
        const receipt = mine.receipt(), t = f.talents;
        if (receipt && res.gain.after.level <= res.gain.before.level && !((t?.remind ?? 0) > 0 && t?.owed)) due = { receipt, life: 0 };
      }
      const mineDue = due;
      celebrate.call(f, a, plan, res, pay, time, again);
      if (mineDue && (due || lit) && (f.resultLife ?? 0) > CARD_FOR) { mineDue.life = f.resultLife!; f.resultLife = CARD_FOR; }
    };
    cards.reveal = function (v) {
      const s = due, e = cards.resultS?.e;
      due = null;
      lit = !!s && !v.up && !v.hints?.length;
      e?.classList?.toggle(LITE, lit);
      if (!s || !lit) { if (s?.life) f.resultLife = s.life; reveal.call(cards, v); return; }
      if (e && !styled && h.ctx.ui) { styled = true; const st = document.createElement('style'); st.textContent = CSS; h.ctx.ui.append(st); }
      reveal.call(cards, lightCard(merged(v, takeOutcome()), s.receipt));
    };
  };
  try { hook(); } catch (e) { console.warn('[cabby]', e); }

  let hushAt = 0;
  return {
    get known() { const f = loop(); return !!f && 'outcome' in f; },
    hold() {
      const f = loop();
      if (!paced(f)) return;
      if (f.lead) f.lead = undefined;
      if (h.ctx.services.phone && h.ctx.time >= hushAt) { hushAt = h.ctx.time + 10; f.idle = 0; f.gap = 30; }
      if (f.gap - f.idle < 2) f.idle = f.gap - 2;
    },
    release() {
      const f = loop();
      if (paced(f) && f.gap - f.idle < BREATH) f.idle = f.gap - BREATH;
    },
    ending() {
      const c = loop()?.cause;
      return c ? { how: c[0], why: c[1] } : null;
    },
    knownKinds() { return loop()?.career?.known ?? 0; },
    finishing(plan, receipt, lore) { next = { plan, receipt, lore }; },
    celebrating() { return !!loop()?.celebrating; },
    clear() {
      const f = loop();
      if (!f || !(lit || due)) return;
      lit = false; due = null;
      f.encore?.drop(); f.resultLife = 0; f.cards?.age(1);
    },
  };
}

export function unannounced(hud: { banner(title: string, sub?: string): void }, start: () => void) {
  const own = Object.hasOwn(hud, 'banner'), was = hud.banner;
  try { hud.banner = () => {}; } catch {   }
  try { start(); } finally { if (own) hud.banner = was; else delete (hud as Partial<typeof hud>).banner; }
}

export function unexcused(hud: { toast(text: string, secs?: number): void }) {
  const own = Object.hasOwn(hud, 'toast'), was = hud.toast;
  let on = true;
  const back = () => { if (!on) return; on = false; if (own) hud.toast = was; else delete (hud as Partial<typeof hud>).toast; };
  try { hud.toast = back; } catch { return; }
  queueMicrotask(back);
}
