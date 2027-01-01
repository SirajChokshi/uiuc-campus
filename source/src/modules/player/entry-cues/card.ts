import type { CueLayer } from './layer.ts';

const LEAST = 0.7;

export function fitCard(card: HTMLElement, hud: HTMLElement, L: CueLayer) {
  const col = card.parentElement;
  if (!col || col === hud) return;
  const was = +(card.dataset.fit ?? 1), r = col.getBoundingClientRect(), top = hud.getBoundingClientRect().top;
  const over = hud.querySelector<HTMLElement>(':scope > .gc-tr')?.getBoundingClientRect();
  const limit = Math.max(top + L.em, over && over.height ? over.bottom + L.em * 0.5 : 0);
  const now = card.getBoundingClientRect().height, own = now / was, rest = r.height - now;
  const k = Math.max(LEAST, Math.min(1, (r.bottom - limit - rest) / (own || 1)));
  if (Math.abs(k - was) < 0.04) return;
  card.dataset.fit = k.toFixed(2);
  card.style.zoom = k < 0.99 ? k.toFixed(2) : '';
}
