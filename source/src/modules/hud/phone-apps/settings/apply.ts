import type { Page, PageSpec, PhonePrefs } from '../../phone-os/api.ts';
import { anim } from '../../phone-os/motion.ts';
import { wallpaper } from '../../phone-os/wallpaper.ts';

export function apply(page: Page, change: Partial<PhonePrefs>) {
  const phone = page.app.phone;
  phone.setPrefs(change);
  const look = phone.appearance, app = page.el.closest<HTMLElement>('.ph-app'), screen = page.el.closest<HTMLElement>('.ph-screen');
  if (app && app.dataset.look !== look) {
    crossfade(app);
    app.dataset.look = look;
  }
  if (screen) {
    screen.dataset.look = look;
    const wall = screen.querySelector<HTMLElement>(':scope > .ph-wall');
    if (wall && (change.wallpaper !== undefined || change.appearance !== undefined)) {
      try { const bg = wallpaper(phone.prefs.wallpaper, look); if (typeof bg === 'string') wall.style.background = bg; } catch {   }
    }
  }
  const spec = (page as Page & { spec?: PageSpec }).spec;
  if (spec) page.setHints(spec.hints);
}

function crossfade(app: HTMLElement) {
  const pages = [...app.querySelectorAll<HTMLElement>(':scope > .ph-page')].filter((p) => !p.hidden && !p.inert);
  const top = pages[pages.length - 1];
  if (!top || !app.animate) return;
  const ghost = document.createElement('div');
  ghost.className = 'ph-theme settings-ghost';
  ghost.dataset.look = app.dataset.look ?? 'light';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  const copy = top.cloneNode(true) as HTMLElement;
  ghost.append(copy);
  app.append(ghost);
  const from = top.querySelector('.ph-body'), to = copy.querySelector('.ph-body');
  if (from && to) to.scrollTop = from.scrollTop;
  anim(ghost, [{ opacity: 1 }, { opacity: 0 }], 280, 'ease-out', () => ghost.remove());
}
