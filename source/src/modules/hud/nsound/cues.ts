import type { App, Screen } from '../app.ts';

type Host = Pick<App, 'sound' | 'push' | 'close'>;

export const settingCue = (before: string | null | undefined, after: string | null, slide: boolean) =>
  before === undefined || before === after ? '' : slide ? 'slider' : 'toggle';

function watchSettings(el: HTMLElement, play: (cue: string) => void) {
  if (typeof MutationObserver === 'undefined') return () => {};
  const seen = new WeakMap<Element, string | null>();
  const read = () => {
    for (const v of el.querySelectorAll('.gc-setting .gc-val')) {
      const cue = settingCue(seen.get(v), v.textContent, !!v.parentElement?.querySelector('.gc-track'));
      seen.set(v, v.textContent);
      if (cue) play(cue);
    }
  };
  read();
  const o = new MutationObserver(read);
  o.observe(el, { childList: true, subtree: true });
  return () => o.disconnect();
}

export function voiceMenus(app: Host, phone: Screen, isPause: (s: Screen) => boolean) {
  const open = new Map<Screen, () => void>(), voiced = new WeakSet<Screen>();
  const { push, close, sound } = app;
  let clicked = false;
  app.sound = (name = 'click') => {
    if (name === 'click' && !clicked) { clicked = true; setTimeout(() => { clicked = false; }); }
    sound(name);
  };
  const setting = (cue: string) => { if (!(clicked && cue === 'toggle')) sound(cue); };

  app.push = (s) => {
    if (!open.has(s) && (s === phone || isPause(s))) {
      const back = s.back?.bind(s);
      if (back && !voiced.has(s)) {
        voiced.add(s);
        s.back = () => { const inside = s === phone || s.el.classList.contains('paged'); back(); if (inside && open.has(s)) sound('back'); };
      }
      open.set(s, s === phone ? () => {} : watchSettings(s.el, setting));
      if (s === phone) sound('phone_open');
    }
    push(s);
  };
  app.close = (s) => {
    const stop = open.get(s);
    if (stop) { stop(); open.delete(s); if (s === phone) sound('phone_close'); }
    close(s);
  };
}
