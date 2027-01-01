import type { Gig, GigCategory } from '../../cabby-core/api.ts';
import { svg } from '../kit/index.ts';
import { catOf } from './model.ts';

export type Theme = GigCategory | 'fire' | 'medic' | 'bike';

export function themeOf(g: Gig): Theme {
  const k = `${g.kind ?? ''} ${g.label ?? ''}`.toLowerCase();
  return /fire/.test(k) ? 'fire' : /medic|ambulance|first aid/.test(k) ? 'medic' : /bike/.test(k) ? 'bike' : catOf(g);
}

let uid = 0;
const lin = (id: string, a: string, b: string, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const shadow = (cx: number, cy: number, rx: number) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="7" fill="#000" opacity=".22"/>`;
const star = (x: number, y: number, r: number, o = 0.8) => `<path transform="translate(${x} ${y}) scale(${r / 10})" d="M0-10C1-3 3-1 10 0 3 1 1 3 0 10-1 3-3 1-10 0-3-1-1-3 0-10z" fill="#fff" opacity="${o}"/>`;

type Scene = (id: (n: string) => string, u: (n: string) => string) => string;

const wheel = (x: number, y: number, r = 10) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1c2430"/><circle cx="${x}" cy="${y}" r="${r * 0.42}" fill="#dfe8ee"/>`;

const SCENES: Record<Theme, Scene> = {
  fire: (i, u) => `<defs>${lin(i('a'), '#ff5a4a', '#c81e1e')}${lin(i('b'), '#2a4a66', '#16304a')}</defs>
${shadow(98, 120, 52)}
<g stroke="#eef2f6" stroke-width="3.5" stroke-linecap="round"><path d="M50 58h62M50 66h62M58 58v8M68 58v8M78 58v8M88 58v8M98 58v8M108 58v8"/></g>
<path d="M64 66v6M100 66v6" stroke="#aab4c0" stroke-width="4"/>
<rect x="46" y="72" width="72" height="38" rx="6" fill="${u('a')}"/>
<path d="M116 66h18c4 0 7 2 9 6l7 16v17a5 5 0 01-5 5h-29z" fill="${u('a')}"/>
<path d="M123 72h10c2 0 3 1 4 3l5 12h-19z" fill="${u('b')}"/>
<rect x="124" y="59" width="12" height="7" rx="3" fill="#ffd34d"/>
<path d="M47 94h102" stroke="#fff" stroke-width="4"/>
<rect x="54" y="78" width="22" height="11" rx="2" fill="#fff" opacity=".35"/><rect x="82" y="78" width="26" height="11" rx="2" fill="#fff" opacity=".35"/>
${wheel(68, 110)}${wheel(130, 110)}
<path d="M132 14c3 9 12 12 12 23a12 12 0 01-24 0c0-6 4-8 4-13 3 2 5 5 5 7 2-5 3-10 3-17z" fill="#ffd34d"/>
<path d="M132 32c2 4 6 6 6 10a6 6 0 01-12 0c0-4 4-6 6-10z" fill="#fff3c4"/>
${star(60, 36, 7)}`,

  medic: (i, u) => `<defs>${lin(i('a'), '#ffffff', '#d5e4ee')}${lin(i('b'), '#2a4a66', '#16304a')}</defs>
${shadow(98, 120, 52)}
<rect x="46" y="56" width="70" height="54" rx="7" fill="${u('a')}"/>
<path d="M114 70h16c4 0 7 2 9 5l10 14c2 2 2 4 2 6v10a5 5 0 01-5 5h-32z" fill="${u('a')}"/>
<path d="M121 76h9c2 0 3 1 4 2l7 11h-20z" fill="${u('b')}"/>
<rect x="118" y="63" width="12" height="7" rx="3" fill="#ff5a5f"/>
<path d="M81 66v24M69 78h24" stroke="#f0444c" stroke-width="9"/>
<path d="M47 98h103" stroke="#f0444c" stroke-width="5"/>
${wheel(68, 110)}${wheel(130, 110)}
${star(128, 36, 8)}${star(56, 36, 5, 0.6)}`,

  bike: () => `
${shadow(98, 124, 50)}
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
<circle cx="66" cy="100" r="20" stroke="#1c2430" stroke-width="7"/><circle cx="130" cy="100" r="20" stroke="#1c2430" stroke-width="7"/>
<circle cx="66" cy="100" r="20" stroke="#fff" stroke-width="2.5" opacity=".5"/><circle cx="130" cy="100" r="20" stroke="#fff" stroke-width="2.5" opacity=".5"/>
<path d="M66 100l18-34 14 34zM98 100l22-36H84M130 100l-12-46h-10M84 66l-3-10" stroke="#f4fbf7" stroke-width="6"/>
<path d="M73 55h16" stroke="#1c2430" stroke-width="7"/></g>
<path d="M124 56h22l-4 18h-15z" fill="#ffd34d"/>
<circle cx="98" cy="100" r="6" fill="#ffd34d"/>
${star(54, 40, 8)}${star(100, 30, 5, 0.6)}`,

  delivery: (i, u) => `<defs>${lin(i('a'), '#fff4e0', '#f3c98f')}${lin(i('b'), '#e9b877', '#cf9450')}${lin(i('c'), '#ffffff', '#ffe3d3')}${lin(i('d'), '#ff5a5f', '#d92d45')}</defs>
${shadow(98, 124, 50)}
<path d="M76 48V38a16 16 0 0132 0v10" fill="none" stroke="#b97a3c" stroke-width="5" stroke-linecap="round"/>
<path d="M118 46l14 8 4 70h-16z" fill="${u('b')}"/>
<path d="M62 46h58l3 74a4 4 0 01-4 4H61a4 4 0 01-4-4z" fill="${u('a')}"/>
<path d="M62 46h58l.7 10H61.3z" fill="#d99c58" opacity=".55"/>
<circle cx="90" cy="86" r="17" fill="${u('d')}"/>
<path d="M84 77v7a3 3 0 006 0v-7M87 77v18M96 95V77c-3 2-4 6-4 11h4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
<g transform="rotate(8 132 100)"><path d="M134 70l5-16h8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M118 74h28l-4 48a3 3 0 01-3 3h-14a3 3 0 01-3-3z" fill="${u('c')}"/><path d="M119.3 90h25.4l-1.4 17h-22.6z" fill="${u('d')}"/>
<rect x="115" y="68" width="34" height="8" rx="4" fill="#fff"/></g>
${star(52, 34, 8)}${star(138, 30, 5, 0.6)}`,

  moving: (i, u) => `<defs>${lin(i('a'), '#f6c98a', '#d99a55')}${lin(i('b'), '#e8b070', '#c4823f')}</defs>
${shadow(96, 126, 52)}
<g transform="rotate(-7 100 110)">
<path d="M54 22h-10M54 22v96h84" fill="none" stroke="#3b2a22" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="62" y="70" width="72" height="44" rx="5" fill="${u('b')}"/><rect x="62" y="70" width="72" height="9" rx="4" fill="#000" opacity=".1"/>
<rect x="91" y="70" width="14" height="18" fill="#fff1d6" opacity=".85"/><rect x="70" y="98" width="18" height="9" rx="2" fill="#fff" opacity=".9"/>
<path d="M120 106V94m-4 4l4-4 4 4" fill="none" stroke="#7a4a22" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="70" y="34" width="54" height="36" rx="5" fill="${u('a')}"/><rect x="91" y="34" width="12" height="14" fill="#fff6e6" opacity=".9"/>
<path d="M78 58h12" stroke="#9a6230" stroke-width="3" stroke-linecap="round" opacity=".6"/>
</g>
<circle cx="64" cy="118" r="11" fill="#2b211c"/><circle cx="64" cy="118" r="4.5" fill="#e9dccb"/>
${star(30, 34, 7)}${star(150, 62, 5, 0.6)}`,

  errand: (i, u) => `<defs>${lin(i('a'), '#ffffff', '#dfeaff')}${lin(i('b'), '#ffd166', '#f4a62a')}${lin(i('c'), '#5ee0a0', '#1fae6c')}</defs>
${shadow(96, 126, 48)}
<g transform="rotate(-6 90 76)"><rect x="58" y="28" width="66" height="90" rx="10" fill="#1d3f8f" opacity=".55"/>
<rect x="64" y="36" width="54" height="76" rx="6" fill="${u('a')}"/><rect x="78" y="23" width="26" height="14" rx="5" fill="#c9d6ee"/>
${[52, 70, 88].map((y, n) => `<circle cx="76" cy="${y}" r="6" fill="${n < 2 ? u('c') : '#c9d6ee'}"/>${n < 2 ? `<path d="M73 ${y}l2.2 2.3 4-4.6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ''}<rect x="87" y="${y - 3}" width="${n === 1 ? 18 : 24}" height="6" rx="3" fill="#b7c7e6"/>`).join('')}</g>
<g transform="rotate(10 126 100)"><rect x="104" y="84" width="46" height="32" rx="6" fill="${u('b')}"/><path d="M107 88l20 15 20-15" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/></g>
${star(42, 44, 8)}${star(142, 48, 6, 0.65)}<circle cx="40" cy="96" r="3" fill="#fff" opacity=".5"/>`,

  driving: (i, u) => `<defs>${lin(i('a'), '#ffffff', '#cfeef2')}${lin(i('b'), '#2a4a66', '#16304a')}${lin(i('c'), '#ffcf4a', '#ff9f1c')}</defs>
${shadow(98, 116, 50)}
<path d="M50 100c0-9 4-13 14-15l12-16c3-4 7-6 12-6h22c6 0 10 3 13 7l10 14c10 2 15 6 15 15v7a5 5 0 01-5 5H55a5 5 0 01-5-5z" fill="${u('a')}"/>
<path d="M74 84l10-13c1.5-2 3-2.5 6-2.5h8V84zM104 84V68.5h6c3 0 5 1.5 7 4l9 11.5z" fill="${u('b')}"/>
<rect x="92" y="54" width="18" height="9" rx="3" fill="${u('c')}"/>
<path d="M52 98h94" stroke="#9cc9d2" stroke-width="3"/><rect x="138" y="90" width="10" height="6" rx="3" fill="#ffd34d"/><rect x="50" y="91" width="6" height="6" rx="2" fill="#ff5a5f"/>
<circle cx="74" cy="110" r="11" fill="#1c2430"/><circle cx="74" cy="110" r="4.5" fill="#dfe8ee"/><circle cx="126" cy="110" r="11" fill="#1c2430"/><circle cx="126" cy="110" r="4.5" fill="#dfe8ee"/>
<g transform="translate(132 34)"><path d="M0 16S-12 5-12-3a12 12 0 0124 0C12 5 0 16 0 16z" fill="${u('c')}"/><circle cy="-3" r="4.5" fill="#fff"/></g>
${star(56, 40, 7)}`,

  service: (i, u) => `<defs>${lin(i('a'), '#ffe58a', '#f2a516')}${lin(i('b'), '#ffffff', '#f6dfe3')}${lin(i('c'), '#ff8a80', '#e5303f')}</defs>
${shadow(96, 126, 44)}
<g stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"><path d="M96 14v-8M60 26l-6-6M132 26l6-6M46 62h-9M146 62h9"/></g>
<path d="M96 24l36 13v30c0 25-16 42-36 53-20-11-36-28-36-53V37z" fill="${u('b')}"/>
<path d="M96 34l27 10v23c0 19-12 32-27 41-15-9-27-22-27-41V44z" fill="${u('c')}"/>
<path d="M96 50l6.5 13.2 14.5 2.1-10.5 10.2 2.5 14.5L96 83.2 83 90l2.5-14.5L75 65.3l14.5-2.1z" fill="${u('a')}" stroke="#fff3c4" stroke-width="2" stroke-linejoin="round"/>
${star(40, 100, 7)}${star(146, 98, 5, 0.6)}`,

  other: (i, u) => `<defs>${lin(i('a'), '#ffd27a', '#f09a2a')}${lin(i('b'), '#e08a1e', '#b8650f')}</defs>
${shadow(98, 124, 48)}
<path d="M84 52V42a6 6 0 016-6h16a6 6 0 016 6v10" fill="none" stroke="#7a4410" stroke-width="6"/>
<rect x="54" y="52" width="88" height="66" rx="12" fill="${u('b')}"/><path d="M54 64a12 12 0 0112-12h64a12 12 0 0112 12v16c-28 12-60 12-88 0z" fill="${u('a')}"/>
<rect x="91" y="80" width="14" height="16" rx="4" fill="#fff6e0"/>
${star(40, 44, 8)}${star(148, 36, 5, 0.6)}`,
};

export function scene(c: Theme, cls = 'gb-scene'): SVGSVGElement {
  const n = ++uid, id = (s: string) => `gb${n}${s}`;
  return svg('0 0 160 140', SCENES[c](id, (s) => `url(#${id(s)})`), cls);
}

export function backdrop(): SVGSVGElement {
  const s = svg('0 0 300 140', `<g fill="#fff" opacity=".1"><path d="M0 140V96h18V80h16v60zM38 140V104h22v36zM150 140V70h20v-12h12v82zM186 140V88h26v52zM216 140V58l14-12 14 12v82zM248 140V84h20V72h14v68zM286 140V98h14v42z"/></g>
<path d="M120 150C150 110 150 70 200 62s70-30 110-40" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="1 8" stroke-linecap="round" opacity=".45"/>`, 'gb-backdrop');
  s.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  return s;
}

export function emptyArt(): SVGSVGElement {
  return svg('0 0 160 120', `<ellipse cx="80" cy="106" rx="46" ry="6" fill="currentColor" opacity=".1"/>
<circle cx="80" cy="60" r="50" fill="var(--gb-brand)" opacity=".12"/>
<path d="M66 46v-8a6 6 0 016-6h16a6 6 0 016 6v8" fill="none" stroke="var(--gb-brand)" stroke-width="5" stroke-linecap="round"/>
<rect x="42" y="46" width="76" height="54" rx="11" fill="var(--gb-brand)"/>
<path d="M42 57a11 11 0 0111-11h54a11 11 0 0111 11v12c-24 10-52 10-76 0z" fill="#fff" opacity=".22"/>
<rect x="73" y="69" width="14" height="14" rx="4" fill="#fff"/>
<g fill="var(--gb-brand)"><circle cx="30" cy="34" r="4" opacity=".6"/><circle cx="132" cy="44" r="3" opacity=".5"/><circle cx="126" cy="92" r="4.5" opacity=".35"/></g>
<path d="M122 16c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7z" fill="var(--gb-brand)" opacity=".8"/>`, 'gb-empty-art');
}
