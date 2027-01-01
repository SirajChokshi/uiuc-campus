import { shrinkTo } from './words.ts';

const GAP = 10;

export function promptsTop(hud: HTMLElement): number {
  const col = hud.querySelector<HTMLElement>(':scope > .gc-tl'), bc = hud.querySelector<HTMLElement>(':scope > .gc-bc');
  if (!col || !bc || !bc.offsetHeight || bc.offsetTop < col.offsetTop) return Infinity;
  const c = col.getBoundingClientRect(), b = bc.getBoundingClientRect();
  let top = Infinity;
  for (const e of bc.children) {
    const r = e.getBoundingClientRect();
    if (!r.height || !r.width || r.right <= c.left || r.left >= c.right) continue;
    if (getComputedStyle(e).visibility === 'hidden') continue;
    top = Math.min(top, bc.offsetTop + r.top - b.top);
  }
  return top;
}

export const underPrompts = (hud: HTMLElement, col: HTMLElement, room: number) => Math.min(room, promptsTop(hud) - col.offsetTop - GAP);

export function wordsKey(o: HTMLElement | null) {
  if (!o || o.hidden) return '';
  return [...o.children].map((e) => {
    if (e.classList.contains('gc-obj-meta')) return (e.children[1]?.textContent ?? '').replace(/\d+/g, '0');
    return (e as HTMLElement).hidden ? '' : (e.textContent ?? '').replace(/\d+/g, '0');
  }).join('|');
}

export function roomKey(hud: HTMLElement, col: HTMLElement) {
  const bc = hud.querySelector<HTMLElement>(':scope > .gc-bc');
  return `${wordsKey(col.querySelector<HTMLElement>(':scope > .gc-obj'))}|${bc?.offsetHeight ?? 0}|${bc?.querySelector('.gc-prompts')?.childElementCount ?? 0}`;
}

export function watchPrompts(hud: HTMLElement, ro: ResizeObserver, col: HTMLElement, refit: () => void) {
  const bc = hud.querySelector<HTMLElement>(':scope > .gc-bc'), o = col.querySelector<HTMLElement>(':scope > .gc-obj');
  if (bc) ro.observe(bc);
  if (!o) return;
  ro.observe(o);
  let was = wordsKey(o);
  new MutationObserver(() => {
    const now = wordsKey(o);
    if (now === was) return;
    was = now;
    refit();
  }).observe(o, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
}

export function keepObjective(col: HTMLElement, room: number): number {
  const o = col.querySelector<HTMLElement>(':scope > .gc-obj');
  if (!o || o.hidden) return room;
  if (o.offsetHeight <= room) return room;
  const tall = o.offsetHeight;
  let k = shrinkTo(tall, room, 0.6);
  for (let i = 0; i < 4; i++) {
    o.style.setProperty('zoom', String(k));
    const need = o.getBoundingClientRect().height;
    if (need <= room || k <= 0.6) break;
    k = Math.max(0.6, Math.floor(k * (room / need) * 100) / 100);
  }
  return Math.max(room, Math.ceil(o.getBoundingClientRect().height));
}

export function resetObjective(col: HTMLElement) { col.querySelector<HTMLElement>(':scope > .gc-obj')?.style.removeProperty('zoom'); }
