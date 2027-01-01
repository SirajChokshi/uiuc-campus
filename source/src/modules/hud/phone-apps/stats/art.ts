import type { Medal } from '../../../activities/api.ts';
import type { AppIcon, Glyph } from '../../phone-os/api.ts';

export const RING: readonly [string, string][] = [['#fa114f', '#ff5c8a'], ['#7ee000', '#c4ff3a'], ['#00c8f0', '#5cf5e6']];
const METAL: Record<Medal, [string, string, string]> = {
  gold: ['#fff1b8', '#f5b921', '#b8740a'], silver: ['#ffffff', '#c3ccd8', '#7d8899'], bronze: ['#ffd9bd', '#d0844c', '#8a4a22'],
};

let seq = 0;
const uid = () => `stats-${++seq}`;

export const ICON: AppIcon = {
  bg: ['#232326', '#050506'],
  svg: `<g transform="rotate(-90 30 30)" fill="none" stroke-width="6.4" stroke-linecap="round">${[[20, 0.78, '#fa114f', '#4a0a1c'], [12.8, 0.68, '#a6ff00', '#2c4205'], [5.6, 0.6, '#00e5f0', '#06404a']].map(([r, v, c, t]) =>
    `<circle cx="30" cy="30" r="${r}" stroke="${t}"/><circle cx="30" cy="30" r="${r}" stroke="${c}" pathLength="100" stroke-dasharray="${Number(v) * 100} 100"/>`).join('')}</g>`,
};

export const RINGS_GLYPH: Glyph = { path: 'M12 3a9 9 0 109 9M12 7.5a4.5 4.5 0 104.5 4.5M12 12h.01' };

export function rings(fills: readonly number[], grow: boolean) {
  const id = uid(), w = 12, gap = 2;
  let defs = '', body = '';
  fills.forEach((f, i) => {
    const [a, b] = RING[i % RING.length], r = 60 - w / 2 - i * (w + gap), len = Math.max(0.01, f * 100);
    defs += `<linearGradient id="${id}-${i}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
    body += `<circle class="stats-track" cx="60" cy="60" r="${r}" stroke="${a}" stroke-width="${w}"/>`;
    body += f > 0
      ? `<circle class="stats-arc${grow ? ' stats-grow' : ''}" style="--len:${len};animation-delay:${i * 60}ms" cx="60" cy="60" r="${r}" stroke="url(#${id}-${i})" stroke-width="${w}" pathLength="100" stroke-dasharray="${len} 200"/>`
      : `<circle cx="60" cy="60" r="${r}" stroke="${a}" stroke-width="${w}" pathLength="100" stroke-dasharray="0.01 200"/>`;
  });
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><defs>${defs}</defs><g transform="rotate(-90 60 60)" fill="none" stroke-linecap="round">${body}</g></svg>`;
}

const poly = (sides: number, r: number, turn = 0) => Array.from({ length: sides }, (_, i) => {
  const t = turn + (i / sides) * Math.PI * 2 - Math.PI / 2;
  return `${(50 + r * Math.cos(t)).toFixed(1)},${(50 + r * Math.sin(t)).toFixed(1)}`;
}).join(' ');

export function medal(m: Medal) {
  const id = uid(), [hi, mid, lo] = METAL[m];
  const shape = (r: number, attrs: string) => m === 'silver' ? `<polygon points="${poly(6, r)}" stroke-linejoin="round" ${attrs}/>`
    : m === 'gold' ? `<polygon points="${Array.from({ length: 24 }, (_, i) => { const t = (i / 24) * Math.PI * 2, q = i % 2 ? r * 0.93 : r; return `${(50 + q * Math.cos(t)).toFixed(1)},${(50 + q * Math.sin(t)).toFixed(1)}`; }).join(' ')}" stroke-linejoin="round" ${attrs}/>`
    : `<circle cx="50" cy="50" r="${r}" ${attrs}/>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>
<linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient>
<linearGradient id="${id}b" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient>
<linearGradient id="${id}c" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
${shape(43, `fill="url(#${id}a)" stroke="url(#${id}a)" stroke-width="8"`)}
${shape(34, `fill="url(#${id}b)" stroke="${lo}" stroke-opacity=".35" stroke-width="1.5"`)}
${shape(34, `fill="url(#${id}c)"`)}</svg>`;
}
