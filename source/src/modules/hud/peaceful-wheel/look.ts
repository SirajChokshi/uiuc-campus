import { peaceful } from '../../../core/peaceful.ts';

const NS = 'http://www.w3.org/2000/svg', TAU = Math.PI * 2;
const CSS = `
.gcw[data-pw-few] .gcw-cell:not(.sel, .on, .off) .gcw-fill { opacity: 0.2; stroke-opacity: 0.35; }
.gcw[data-pw-few] .gcw-cell:not(.sel, .off) .gcw-edge { opacity: 0.55; }
.gcw[data-pw-few] .gcw-cell:not(.off) .gcw-mark { opacity: 0.4; }
.gcw[data-pw-few] .gcw-cell.on .gcw-mark { opacity: 1; }
.gcw[data-pw-few] .gcw-cell:not(.off) .gcw-label { fill: #f2f5fa; }
.gcw .pw-ticks { fill: none; stroke: var(--c); stroke-width: 2.5; stroke-linecap: round; opacity: 0.5; }
.gcw .gcw-cell.off .pw-ticks { stroke: #7d8798; opacity: 0.3; }
.gcw .pw-disc { fill: rgba(255, 255, 255, 0.06); stroke: var(--c); stroke-opacity: 0.45; stroke-width: 1.5; }
.gcw .gcw-cell.sel .pw-disc { fill: rgba(255, 255, 255, 0.12); stroke: #fff; }
.gcw .gcw-cell.off .pw-disc { stroke: #7d8798; stroke-opacity: 0.3; }
`;
let styled = false;

export function ticks(mid: number, n: number, r0 = 236, r1 = 248) {
  const half = Math.PI / n, from = 0.24, step = 0.09;
  let d = '';
  for (let a = from; a < half - 0.05; a += step) for (const s of [-1, 1]) {
    const t = mid + s * a, x = Math.sin(t), y = -Math.cos(t), k = Math.round((a - from) / step) % 3 ? r0 + 6 : r0;
    d += `M${(x * k).toFixed(1)} ${(y * k).toFixed(1)}L${(x * r1).toFixed(1)} ${(y * r1).toFixed(1)}`;
  }
  return d;
}

export function dressRing(el: HTMLElement, ring: Element, n: number) {
  if (!peaceful()) return;
  if (n > 6) { el.removeAttribute('data-pw-few'); return; }
  if (!styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); }
  el.setAttribute('data-pw-few', '');
  [...ring.children].forEach((cell, i) => {
    const body = cell.firstElementChild, face = body?.lastElementChild;
    if (!body || !face) return;
    const t = document.createElementNS(NS, 'path');
    t.setAttribute('class', 'pw-ticks');
    t.setAttribute('d', ticks((i * TAU) / n, n));
    body.insertBefore(t, face);
    const g = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(face.firstElementChild?.getAttribute('transform') ?? '');
    if (!g) return;
    const r = 12 * +g[3], disc = document.createElementNS(NS, 'circle');
    disc.setAttribute('class', 'pw-disc');
    disc.setAttribute('cx', String(+g[1] + r));
    disc.setAttribute('cy', String(+g[2] + r));
    disc.setAttribute('r', String(r + 8));
    face.insertBefore(disc, face.firstElementChild);
  });
}
