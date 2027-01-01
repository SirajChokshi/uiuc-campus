import type { AppIcon } from '../../phone-os/api.ts';

export const ICON: AppIcon = {
  bg: ['#2c2c2e', '#0c0c0e'],
  svg: `<rect x="10" y="14" width="40" height="32" rx="5" fill="#2f8cff"/><rect x="10" y="19.5" width="40" height="22" fill="#ffb21e"/><rect x="10" y="25" width="40" height="17" fill="#3ccf5a"/><rect x="10" y="30.5" width="40" height="12" fill="#ff4b3e"/>
<path d="M10 35.5h12c2.6 0 3 4.2 8 4.2s5.4-4.2 8-4.2h12V41a5 5 0 01-5 5H15a5 5 0 01-5-5z" fill="#e9e2d6"/>`,
};

let n = 0;
export function cardArt() {
  const i = `wallet-a${++n % 1000}`;
  return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><defs>
<linearGradient id="${i}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d2f7a"/><stop offset=".6" stop-color="#151c52"/><stop offset="1" stop-color="#0e1236"/></linearGradient>
<linearGradient id="${i}o" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ff4d2e"/><stop offset=".55" stop-color="#ff7a1a"/><stop offset="1" stop-color="#ffb340"/></linearGradient>
<linearGradient id="${i}p" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#5b3df5"/><stop offset="1" stop-color="#c04bd8"/></linearGradient>
<linearGradient id="${i}c" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#2a4be0"/><stop offset="1" stop-color="#3fa2ff"/></linearGradient>
</defs>
<rect width="320" height="200" fill="url(#${i}b)"/>
<g transform="translate(24 0)"><path d="M70 210C150 170 170 60 330 10V210z" fill="url(#${i}c)" opacity=".8"/>
<path d="M120 210C190 170 205 95 330 55V210z" fill="url(#${i}p)" opacity=".9"/>
<path d="M175 210C225 180 240 130 330 105V210z" fill="url(#${i}o)"/>
<g transform="translate(24 0)"><path d="M70 210C150 170 170 60 330 10" fill="none" stroke="#fff" stroke-opacity=".3"/></g>
</svg>`;
}

export const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v4h-2.5v8H17v4H7v-4h2.5V8H7z"/></svg>';

export const WAVE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5a4 4 0 010 5M10 7a8 8 0 010 10M14 4.5a12 12 0 010 15"/></svg>';
