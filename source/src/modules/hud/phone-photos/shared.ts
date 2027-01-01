import type { App } from '../app.ts';
import type { AppHost, AppIcon, Glyph, KeyHint, Kit, PageSpec, Photo } from '../phone-os/api.ts';
import type { OS } from '../phone-os/os.ts';
import type { Images } from './images.ts';
import type { Grouping, Scope } from './model.ts';

export interface Env {
  os: OS;
  hud: App;
  images: Images;
  prefs: { by: Grouping; cols: number };
  save(): void;
  last: string;
  viewer(app: AppHost, scope: Scope, id: string): PageSpec;
}

const PETALS = ['#ff9f0a', '#ffd60a', '#a6d930', '#34c759', '#32ade6', '#5e7cf2', '#b55ee6', '#ff375f'];
export const ICON: AppIcon = {
  bg: ['#ffffff', '#f1f1f4'],
  svg: `<g style="mix-blend-mode:multiply">${PETALS.map((c, i) => `<rect x="24.2" y="8.5" width="11.6" height="21" rx="5.8" fill="${c}" fill-opacity="0.82" transform="rotate(${i * 45} 30 30)"/>`).join('')}</g>`,
};

export const G = {
  library: { path: 'M6 7h12a3 3 0 013 3v8a3 3 0 01-3 3H6a3 3 0 01-3-3v-8a3 3 0 013-3zM6 3.5h12M3.5 18l5-5 4.5 4.5 3-3 4.5 4.5M15.5 11h.01' },
  selfie: { path: 'M7 3h10a4 4 0 014 4v10a4 4 0 01-4 4H7a4 4 0 01-4-4V7a4 4 0 014-4zM12 7.5a3 3 0 100 6 3 3 0 000-6zM6.5 20.5c.8-2.6 3-4 5.5-4s4.7 1.4 5.5 4' },
  infoFill: { path: 'M12 1.8a10.2 10.2 0 100 20.4 10.2 10.2 0 000-20.4zM12 6a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm-1.2 4.6h2.4v6.6a1.2 1.2 0 01-2.4 0z', fill: true },
  shrink: { path: 'M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5' },
  zoomIn: { path: 'M11 4a7 7 0 100 14 7 7 0 000-14zm5 12l5 5M11 8v6M8 11h6' },
  zoomOut: { path: 'M11 4a7 7 0 100 14 7 7 0 000-14zm5 12l5 5M8 11h6' },
  share: { path: 'M12 14V3m-3.5 3.5L12 3l3.5 3.5M8.5 10H7a2 2 0 00-2 2v7a2 2 0 002 2h10a2 2 0 002-2v-7a2 2 0 00-2-2h-1.5' },
  trash: { path: 'M4 6.5h16M9.5 6.5V5a1.5 1.5 0 011.5-1.5h2A1.5 1.5 0 0114.5 5v1.5M6 6.5l.8 12.6a2 2 0 002 1.9h6.4a2 2 0 002-1.9L18 6.5M10 10.5v6.5m4-6.5v6.5' },
  save: { path: 'M12 3v11m-4-4l4 4 4-4M4 15v3a3 3 0 003 3h10a3 3 0 003-3v-3' },
  pin: { path: 'M12 2a7.5 7.5 0 00-7.5 7.5c0 5.4 6.4 11.8 6.9 12.3a.9.9 0 001.2 0c.5-.5 6.9-6.9 6.9-12.3A7.5 7.5 0 0012 2zm0 4.8a2.7 2.7 0 110 5.4 2.7 2.7 0 010-5.4z', fill: true },
} satisfies Record<string, Glyph>;

export function tool(ui: Kit, g: Glyph, label: string, run: () => void, key: string, cls = '') {
  const e = ui.tap(ui.div(`photos-tool ${cls}`.trim(), ui.glyph(g)), run, { key, label });
  e.title = label;
  return e;
}
export function setTool(ui: Kit, e: HTMLElement, g: Glyph, label: string, on: boolean) {
  const s = `${label}:${on}`;
  if (e.dataset.s === s) return;
  e.dataset.s = s;
  e.replaceChildren(ui.glyph(g));
  e.setAttribute('aria-label', label); e.title = label;
  e.classList.toggle('on', on);
}

export function openCamera(app: AppHost) {
  const cam = app.phone.app('camera');
  if (!cam || (cam.available && !cam.available()) || !app.phone.open('camera')) app.toast('Camera isn’t available right now', 'camera');
}

export function directions(env: Env, app: AppHost, p: Photo, name: string) {
  app.leave(() => { app.phone.route(p.at, name); env.hud.toast(`Route set to ${name}`); });
}

export const hintOf = (keys: string | string[], pad: string[], label: string): KeyHint => ({ keys, pad, label });
