import { set, show } from '../dom.ts';
import { shownGoal } from '../peaceful-hud/block.ts';
import { COMPANY, installStyle } from './style.ts';
import { companyOf, shrinkTo, type Accompanied } from './words.ts';

type Run = { id?: string; kind?: string } | null | undefined;
const NS = 'http://www.w3.org/2000/svg';
const PERSON = 'M12 4a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM5 20a7 7 0 0114 0';

export function companyLine(): HTMLElement {
  installStyle();
  const e = document.createElement('div'), svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  e.className = COMPANY; e.hidden = true;
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PERSON); svg.append(p);
  e.append(svg, document.createElement('span'));
  return e;
}

export function setCompany(e: HTMLElement, o: Accompanied | null | undefined, a?: Run) {
  const t = companyOf(o, a).join('\n');
  show(e, !!t);
  set(e.lastElementChild as HTMLElement, t);
}

export function companyEl(o: Accompanied | null | undefined, a?: Run): HTMLElement | null {
  installStyle();
  if (!companyOf(o, a).length) return null;
  const e = companyLine();
  setCompany(e, o, a);
  return e;
}

export function syncCompany(after: HTMLElement, o: Accompanied | null | undefined, a?: Run) {
  installStyle();
  let e = after.nextElementSibling as HTMLElement | null;
  if (!e?.classList.contains(COMPANY)) {
    if (!o?.company) return;
    e = companyLine();
    after.after(e);
  }
  setCompany(e, o, a);
}

export function addCompany(row: HTMLElement, o: Accompanied | null | undefined, a?: Run) {
  const e = companyEl(o, a);
  if (e) (row.querySelector('.gc-row-main') ?? row).append(e);
}

interface Goal extends Accompanied { title?: string; text?: string }
interface Acts { active?: Run; objective?: Goal | null }
const cards = new WeakMap<HTMLElement, { card: HTMLElement; title: HTMLElement; text: HTMLElement; key: string }>();

export function syncMapCompany(list: HTMLElement, A: Acts | null | undefined, say: (t: string) => string, color: string): boolean {
  let c = cards.get(list);
  const o = shownGoal(A as Parameters<typeof shownGoal>[0]) as Goal | null | undefined;
  const lines = companyOf(o, A?.active), key = o ? `${o.title}|${o.text}|${lines.join('|')}|${color}` : '';
  if (!c) {
    if (!lines.length) return false;
    const card = document.createElement('div'), title = document.createElement('div'), text = document.createElement('p');
    card.className = 'gc-info gc-current gc-map-company';
    title.className = 'gc-eyebrow';
    card.append(title, text, companyLine());
    list.before(card);
    cards.set(list, (c = { card, title, text, key: '' }));
  }
  if (c.key === key) return false;
  c.key = key;
  show(c.card, lines.length > 0);
  if (lines.length) {
    c.card.style.setProperty('--c', color);
    set(c.title, o!.title ?? ''); set(c.text, say(o!.text ?? ''));
  }
  setCompany(c.card.lastElementChild as HTMLElement, o, A?.active);
  return true;
}

export function fitWidget(widget: HTMLElement, body: HTMLElement) {
  widget.classList.add('gc-whole');
  if (typeof ResizeObserver === 'undefined') return;
  const fit = () => {
    const room = widget.clientHeight;
    if (!room) return;
    const size = (k: number) => { body.style.setProperty('zoom', String(k)); body.style.minHeight = `${room / k}px`; };
    body.style.minHeight = '0';
    body.style.setProperty('zoom', '1');
    let k = shrinkTo(body.offsetHeight, room);
    for (let i = 0; i < 4; i++) {
      body.style.setProperty('zoom', String(k));
      const need = body.offsetHeight * k;
      if (need <= room || k <= 0.5) break;
      k = shrinkTo(need / k, room - 1);
    }
    size(k);
  };
  const ro = new ResizeObserver(() => { if (!widget.isConnected) { ro.disconnect(); return; } fit(); });
  ro.observe(widget);
  void document.fonts?.ready.then(() => { if (widget.isConnected) fit(); });
}
