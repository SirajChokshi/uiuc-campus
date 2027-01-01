import { TITLE } from '../../core/title.ts';

export const LOGO_LINES = TITLE.split(/(?<=-)|\s+/);

let pen: CanvasRenderingContext2D | null | undefined;

export function logo<T extends HTMLElement>(root: T, last: string): T {
  if (root.tagName !== 'H1') root.setAttribute('role', 'img');
  root.setAttribute('aria-label', TITLE);
  const lines = LOGO_LINES.map((s, i) => {
    const e = document.createElement('span');
    e.textContent = s;
    if (i === LOGO_LINES.length - 1) e.className = last;
    return e;
  });
  root.replaceChildren(...lines);
  const measure = (font: string) => {
    if (!(pen ??= document.createElement('canvas').getContext('2d'))) return;
    pen.font = font;
    const ems = LOGO_LINES.map((s) => pen!.measureText(s.toUpperCase()).width / 100);
    root.style.setProperty('--em-last', ems.pop()!.toFixed(3));
    root.style.setProperty('--em', Math.max(...ems).toFixed(3));
  };
  const watch = new ResizeObserver(([seen]) => {
    if (!seen.contentRect.width) return;
    watch.disconnect();
    const c = getComputedStyle(root), font = `${c.fontStyle} ${c.fontWeight} 100px ${c.fontFamily}`;
    measure(font);
    void document.fonts?.load(font).then(() => measure(font), () => {});
  });
  watch.observe(root);
  return root;
}
