
import { keepObjective, resetObjective, roomKey, underPrompts, watchPrompts } from '../casey-objective/room.ts';

const GAP = 10;
const COMFY = 0.85;
const LEAST = 0.55;
const FEW = 3;

export function fitScale(need: number, room: number) {
  if (need <= room || need <= 0) return 1;
  return Math.max(LEAST, Math.floor((room / need) * 100) / 100);
}

export function keptRows(n: number, me: number, few = FEW): boolean[] {
  if (n <= few) return Array(n).fill(true);
  const keep = new Set([0]);
  const m = Math.max(0, me);
  for (let d = 0; keep.size < few && d < n; d++) for (const i of [m - d, m + d]) if (i >= 0 && i < n && keep.size < few) keep.add(i);
  return Array.from({ length: n }, (_, i) => keep.has(i));
}

const FOLD = 'data-folded';

export function fitColumn(hud: HTMLElement) {
  const col = hud.querySelector<HTMLElement>(':scope > .gc-tl'), low = hud.querySelector<HTMLElement>(':scope > .gc-bl');
  if (!col || !low || typeof ResizeObserver === 'undefined') return;
  const css = document.createElement('style');
  css.textContent = `.gc-tl [${FOLD}]{display:none!important}.gc-tl.gc-cut{overflow:hidden}`;
  hud.append(css);
  let seen = '', folded = false, held = 0, heldFor = '';
  const key = () => `${col.offsetHeight}|${low.offsetTop}|${low.offsetHeight}|${hud.clientHeight}|${hud.clientWidth}|${hud.parentElement?.style.getPropertyValue('--scale')}|${roomKey(hud, col)}`;
  const size = (k: number) => { col.style.fontSize = k < 1 ? `${(k * 100).toFixed(1)}%` : ''; };
  const fold = (on: boolean) => {
    const rows = [...col.querySelectorAll<HTMLElement>('.gcr-row')];
    const keep = on ? keptRows(rows.length, rows.findIndex((r) => r.classList.contains('me'))) : null;
    rows.forEach((r, i) => r.toggleAttribute(FOLD, !!keep && !keep[i]));
    folded = on && rows.length > FEW;
  };
  const fit = () => {
    if (!hud.clientHeight || key() === seen) return;
    col.classList.remove('gc-cut'); col.style.maxHeight = ''; size(1); resetObjective(col); fold(false);
    const turn = low.querySelector<HTMLElement>(':scope > .gc-turn'), owner = `${hud.clientHeight}|${hud.parentElement?.style.getPropertyValue('--scale')}|${col.querySelector('.gc-obj')?.firstElementChild?.textContent}`;
    if (owner !== heldFor) { heldFor = owner; held = 0; }
    if (turn && !turn.hidden) held = Math.max(held, turn.offsetHeight);
    const spare = turn?.hidden ? held : 0;
    const hang = (hud.parentElement?.parentElement ?? document).querySelector<HTMLElement>('.leave-hint')?.offsetHeight ?? 0;
    const room = underPrompts(hud, col, low.offsetHeight ? low.offsetTop - spare - col.offsetTop - GAP - (hang ? hang + 8 : 0) : Infinity);
    let need = col.offsetHeight;
    if (fitScale(need, room) < COMFY) { fold(true); need = col.offsetHeight; }
    let k = fitScale(need, room);
    size(k);
    for (let i = 0; i < 3 && k > LEAST && col.offsetHeight > room; i++) { k = Math.max(LEAST, Math.floor(k * (room / col.offsetHeight) * 100 - 0.5) / 100); size(k); }
    if (col.offsetHeight > room) { const cut = keepObjective(col, room); if (col.offsetHeight > cut) { col.style.maxHeight = `${Math.max(0, Math.ceil(cut))}px`; col.classList.add('gc-cut'); } }
    seen = key();
  };
  let due = 0;
  const ro = new ResizeObserver(() => { due ||= requestAnimationFrame(() => { due = 0; fit(); }); });
  for (const e of [col, low, hud]) ro.observe(e);
  watchPrompts(hud, ro, col, () => { due ||= requestAnimationFrame(() => { due = 0; fit(); }); });
  new MutationObserver((list) => { if (folded && list.some((m) => (m.target as HTMLElement).classList?.contains('gcr-row'))) fold(true); })
    .observe(col, { subtree: true, attributes: true, attributeFilter: ['class'] });
}
