import type { ShelfId } from '../../catalog.ts';
import type { Medal } from '../../../activities/api.ts';
import type { Glyph, Kit } from '../../phone-os/api.ts';

const OWN: Record<string, string> = {
  skate: 'M2.5 10.5c.8 1.6 2 2.5 4 2.5h11c2 0 3.2-.9 4-2.5M7.5 15.5a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6zm9 0a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6z',
  run: 'M14 2.8a1.9 1.9 0 100 3.8 1.9 1.9 0 000-3.8zM6 11l3-3h4.5l2 3.5 3.5 1M12.5 8.5L10 14l4 2.5V21M10 14l-2 4H4',
  taxi: 'M5 15v-4l1.8-5h10.4L19 11v4zM5 11h14M7 15v2.5M17 15v2.5M8 13h.5M15.5 13h.5',
  medal: 'M12 10a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM8.5 11L5 3h4.5L12 8M15.5 11L19 3h-4.5L12 8',
};
export const g = (name: string): Glyph => (Object.hasOwn(OWN, name) ? { path: OWN[name] } : name);
export const glyph = (ui: Kit, name: string, cls?: string) => ui.glyph(g(name), cls);

export const ICON = `<circle cx="30" cy="30" r="19" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="4.5"/>
<path d="M30 11a19 19 0 1 1-17.2 10.9" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
<path d="M30 19.5l3.2 6.6 7.3 1-5.3 5.1 1.3 7.2-6.5-3.5-6.5 3.5 1.3-7.2-5.3-5.1 7.3-1z" fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`;

export function svg(view: string, inner: string, cls: string, fit = 'xMidYMid slice') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', view); s.setAttribute('class', cls); s.setAttribute('preserveAspectRatio', fit); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = inner;
  return s;
}

let seq = 0;
const hash = (s: string) => { let n = 7; for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0; return n; };

const SKIES: Record<string, [string, string, string, string, string]> = {
  dusk: ['#3b1f6e', '#ff7a3d', '#ffd27a', '#8a3560', '#2a1240'],
  dawn: ['#1d3f8f', '#f59a6b', '#ffe2a8', '#6a5a9a', '#1a1f4d'],
  ember: ['#7a1f3d', '#ff9a3c', '#ffe08a', '#b8443c', '#3d1024'],
  night: ['#0e1a4a', '#6b4fc8', '#f4f0ff', '#3a3590', '#141236'],
  grove: ['#0f4c5c', '#7fd1a0', '#fff1b8', '#2f8f7a', '#0b3a3a'],
  jobs: ['#16307a', '#4f9dff', '#e6f2ff', '#2c5fc4', '#0f1f52'],
  racing: ['#5c0f2e', '#ff6a4d', '#ffd9a0', '#b02a45', '#33081c'],
  games: ['#2e1470', '#b06bff', '#f3e0ff', '#6d3fc4', '#1d0c4a'],
  explore: ['#0b4a52', '#3fc79a', '#f0ffd9', '#1d8a78', '#07302f'],
  more: ['#252d40', '#8494ad', '#f2f5fa', '#55627a', '#1a2030'],
};
const STORY = ['dusk', 'dawn', 'ember', 'night', 'grove'];
export const skyOf = (shelf: ShelfId, seed: string, n?: number) => SKIES[shelf === 'story' ? STORY[((n ?? hash(seed) + 1) - 1 + 500) % STORY.length] : shelf] ?? SKIES.more;

const tree = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}"/><rect x="${x - r * 0.14}" y="${y}" width="${r * 0.28}" height="${r * 1.8}"/>`;

function campus(c: string, lit: string) {
  const win = [0, 1, 2, 3].map((i) => `<rect x="${196 + i * 16}" y="112" width="6" height="14" rx="3"/>`).join('');
  return `<g fill="${c}">
<path d="M92 150V70h-4l4-10h2V48l9-30 9 30v12h2l4 10h-4v80z"/>
<path d="M180 150v-46h-6l10-10h80l10 10h-6v46z"/><path d="M196 94a28 26 0 0156 0z"/><rect x="221" y="60" width="6" height="12"/>
<path d="M20 150v-34l22-14 22 14v34zM118 150v-26h56v26z"/>
${tree(76, 128, 13)}${tree(290, 124, 16)}${tree(318, 132, 12)}${tree(8, 134, 12)}
<rect x="0" y="146" width="340" height="300"/></g>
<g fill="${lit}" opacity=".85"><rect x="99" y="74" width="8" height="14" rx="4"/>${win}<rect x="38" y="122" width="8" height="10" rx="1"/></g>`;
}

function scene(shelf: ShelfId, c: string, lit: string): string {
  switch (shelf) {
    case 'story': return campus(c, lit);
    case 'racing': return `<path d="M0 130h340v300H0z" fill="${c}"/><path d="M160 130h20l130 170H30z" fill="${lit}" opacity=".16"/><path d="M170 136v10m0 12v18m0 18v30" stroke="${lit}" stroke-width="5" opacity=".7"/>
<g fill="${c}"><rect x="250" y="70" width="4" height="64"/></g><path d="M254 72h40v26h-40z" fill="${lit}" opacity=".9"/><path d="M254 72h10v13h-10zm20 0h10v13h-10zm-10 13h10v13h-10zm20 0h10v13h-10z" fill="${c}"/>`;
    case 'games': return `<g stroke="${lit}" stroke-opacity=".28" stroke-width="3" fill="none"><circle cx="250" cy="110" r="46"/><circle cx="250" cy="110" r="80"/><path d="M0 110h340M250 0v300"/></g>
<path d="M0 150q170-40 340 0v300H0z" fill="${c}"/><path d="M40 60l60 80M300 50l-50 90" stroke="${lit}" stroke-opacity=".18" stroke-width="26"/>`;
    case 'explore': return `<path d="M0 140l70-70 50 46 60-66 80 80 40-30 40 30v300H0z" fill="${c}" opacity=".55"/><path d="M0 160l90-50 70 34 90-44 90 40v300H0z" fill="${c}"/>
<path d="M60 250c40-30 10-50 70-64s80-10 90-40" fill="none" stroke="${lit}" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round" opacity=".8"/>`;
    case 'jobs': return `<g fill="${c}"><path d="M0 150V96h40v-30h44v44h30V80h50v40h26V60h46v50h30V90h40v-20h34v340H0z"/></g>
<g fill="${lit}" opacity=".6">${[[50, 78], [66, 78], [50, 96], [126, 92], [142, 110], [202, 74], [218, 74], [202, 94], [316, 84]].map(([x, y]) => `<rect x="${x}" y="${y}" width="8" height="10"/>`).join('')}</g>`;
    case 'more': return `<g fill="none" stroke="${lit}" stroke-opacity=".25" stroke-width="2"><circle cx="240" cy="100" r="40"/><circle cx="240" cy="100" r="75"/><circle cx="240" cy="100" r="115"/></g><path d="M0 160q120-50 340-10v300H0z" fill="${c}"/>`;
    default: { const never: never = shelf; return never; }
  }
}

export function cover(shelf: ShelfId, seed: string, n?: number, lift = 0) {
  const [top, low, sun, far, near] = skyOf(shelf, seed, n), id = `act-c${++seq}`, h = hash(seed), sx = shelf === 'story' ? 150 + (h % 40) : 90 + (h % 160);
  const stars = [[30, 24], [70, 50], [140, 18], [210, 36], [262, 16], [310, 44], [180, 60]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1 : 1.6}"/>`).join('');
  return svg('0 0 340 300', `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="${150 - lift}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient>
<radialGradient id="${id}g"><stop offset="0" stop-color="${sun}" stop-opacity=".7"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient></defs>
<rect width="340" height="300" fill="url(#${id})"/><g fill="#fff" opacity=".55">${stars}</g>
<g transform="translate(0 ${-lift})"><circle cx="${sx}" cy="96" r="90" fill="url(#${id}g)"/><circle cx="${sx}" cy="96" r="28" fill="${sun}"/>
<path d="M0 120q60-36 120-12t120-8 100 6v200H0z" fill="${far}" opacity=".8"/>${scene(shelf, near, sun)}</g>`, 'activities-cover', 'xMidYMin slice');
}

const METAL: Record<Medal, [string, string, string]> = { gold: ['#ffe27a', '#f2a516', '#b86e00'], silver: ['#f4f7fb', '#b4bfcc', '#7d8896'], bronze: ['#f3b98a', '#c9793f', '#8f4a1e'] };
export function medalArt(m: Medal, size = 28, off = false) {
  const id = `act-m${++seq}`, [a, b, c] = METAL[m];
  const s = svg('0 0 40 48', off
    ? `<path d="M11 2h8l4 14h-8zM29 2h-8l-4 14h8z" fill="currentColor" opacity=".35"/><circle cx="20" cy="30" r="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="4 4"/>`
    : `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<path d="M9 1h9l6 18h-9z" fill="#e8502a"/><path d="M31 1h-9l-6 18h9z" fill="#1f3f8f"/>
<circle cx="20" cy="30" r="15.5" fill="${c}"/><circle cx="20" cy="29" r="14.5" fill="url(#${id})"/><circle cx="20" cy="29" r="10.5" fill="none" stroke="${c}" stroke-opacity=".55" stroke-width="1.5"/>
<path d="M20 22l2.1 4.4 4.8.6-3.5 3.3.9 4.8-4.3-2.3-4.3 2.3.9-4.8-3.5-3.3 4.8-.6z" fill="${c}" opacity=".8"/>`, `activities-medal${off ? ' off' : ''}`, 'xMidYMid meet');
  s.setAttribute('width', String(size)); s.setAttribute('height', String(size * 1.2));
  return s;
}

export function rings(list: { v: number; color: string }[], size: number) {
  const w = 11, gap = 3;
  const body = list.map((r, i) => {
    const rad = 50 - w / 2 - i * (w + gap), v = Math.max(0, Math.min(1, r.v || 0));
    const at = `cx="50" cy="50" r="${rad}" fill="none" stroke="${r.color}" stroke-width="${w}"`;
    return `<circle ${at} opacity=".26"/>${v > 0 ? `<circle ${at} pathLength="100" stroke-dasharray="${Math.max(1, v * 100)} 100" stroke-linecap="round" transform="rotate(-90 50 50)"/>` : ''}`;
  }).join('');
  const s = svg('0 0 100 100', body, 'activities-rings', 'xMidYMid meet');
  s.setAttribute('width', String(size)); s.setAttribute('height', String(size));
  return s;
}
