import type { Control, Page } from '../../hud/phone-os/api.ts';

const STEP = 140;

export function scrollNav(c: Control | null, page: Page): boolean {
  if (c !== 'up' && c !== 'down') return false;
  const f = page.focused, s = f?.closest<HTMLElement>('[data-scroll]') ?? page.body.querySelector<HTMLElement>('[data-scroll]');
  if (!s || s === page.body || s.scrollHeight - s.clientHeight < 2) return false;
  const sign = c === 'down' ? 1 : -1, view = s.getBoundingClientRect(), k = view.height / (s.offsetHeight || 1) || 1;
  const room = sign > 0 ? s.scrollHeight - s.clientHeight - s.scrollTop : s.scrollTop;
  const go = () => { if (room <= 1) return false; s.scrollBy({ top: sign * Math.min(room, STEP), behavior: 'smooth' }); return true; };
  const items = [...s.querySelectorAll<HTMLElement>('[data-tap]')].filter((e) => e !== f && e.getClientRects().length && !e.closest('[hidden],[inert]'));
  if (!f) {
    const seen = items.find((e) => { const r = e.getBoundingClientRect(); return r.top >= view.top && r.bottom <= view.bottom; });
    if (seen) { page.focus(seen); return true; }
    return go();
  }
  const a = f.getBoundingClientRect(), cy = (r: DOMRect) => (r.top + r.bottom) / 2, cx = (r: DOMRect) => (r.left + r.right) / 2;
  let best: HTMLElement | undefined, low = Infinity, far = 0;
  for (const e of items) {
    const r = e.getBoundingClientRect(), along = (cy(r) - cy(a)) * sign, gap = sign > 0 ? r.top - a.bottom : a.top - r.bottom;
    if (along < 4 || (gap < -8 && along < a.height / 2)) continue;
    const score = Math.max(0, gap) + Math.max(0, r.left - a.right, a.left - r.right) * 3 + Math.abs(cx(r) - cx(a)) * 0.15;
    if (score < low) { low = score; best = e; far = (sign > 0 ? r.bottom - view.bottom : view.top - r.top) / k; }
  }
  if (!best) return go();
  if (far > STEP * 1.5 && go()) return true;
  page.focus(best);
  return true;
}
